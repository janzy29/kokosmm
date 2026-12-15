const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const config = require("./config.js");
const { httpError } = require("./backend-lib-money.js");
const { notifyAdmins } = require("./backend-lib-notify.js");
const { getPaymentSettings } = require("./backend-lib-app-settings.js");
const pakasir = require("./backend-lib-pakasir.js");

// Pembuatan deposit dipakai bersama oleh website dan API v2.
async function createDeposit({ user, amount, method = "MANUAL", note = "", idempotencyKey }) {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000_000) throw httpError(400, "INVALID_AMOUNT");
  if (!["MANUAL", "AUTO"].includes(method)) throw httpError(400, "INVALID_METHOD");
  const payment = await getPaymentSettings();
  if (amount < payment.depositMin) throw httpError(400, "AMOUNT_BELOW_MINIMUM", { min: payment.depositMin });
  if (amount > payment.depositMax) throw httpError(400, "AMOUNT_ABOVE_MAXIMUM", { max: payment.depositMax });
  if (method === "MANUAL" && !payment.manualEnabled) throw httpError(403, "MANUAL_DEPOSIT_DISABLED");
  if (method === "AUTO" && !payment.autoEnabled) throw httpError(503, "AUTO_DEPOSIT_NOT_CONFIGURED");
  const prev = await prisma.deposit.findUnique({ where: { idempotencyKey } });
  if (prev) {
    if (prev.userId !== user.id) throw httpError(409, "IDEMPOTENCY_KEY_IN_USE");
    return { deposit: prev, replayed: true };
  }
  if ((await prisma.deposit.count({ where: { userId: user.id, status: "PENDING" } })) >= 5) throw httpError(429, "TOO_MANY_PENDING_DEPOSITS");
  const paymentRef = method === "AUTO" ? `PS-${crypto.randomBytes(9).toString("hex").toUpperCase()}` : null;
  const expiresAt = method === "AUTO" ? new Date(Date.now() + 30 * 60_000) : null;
  let deposit = await prisma.deposit.create({ data: {
    userId: user.id, amount, method, note: String(note).slice(0, 500),
    paymentRef, expiresAt, idempotencyKey
  }});
  if (method === "AUTO") {
    try {
      const tx = await pakasir.createTransaction(paymentRef, amount);
      if (!tx.paymentUrl && !tx.qr_string && !tx.va_number) throw new Error("PAKASIR_PAYMENT_DATA_MISSING");
      deposit = await prisma.deposit.update({ where: { id: deposit.id }, data: {
        paymentTxnId: tx.txn_id || null, paymentUrl: tx.paymentUrl,
        paymentMethod: tx.payment_method || payment.method,
        paymentTotal: tx.total_payment ?? amount,
        expiresAt: tx.expired_at ? new Date(tx.expired_at) : expiresAt
      }});
    } catch (e) {
      await prisma.deposit.update({ where: { id: deposit.id }, data: { status: "EXPIRED" } });
      throw httpError(502, `PAKASIR_CREATE_FAILED: ${e.message}`);
    }
  }
  notifyAdmins(`Deposit ${method} baru Rp${Number(deposit.amount).toLocaleString("id-ID")} dari ${user.email} (${deposit.id})`);
  return { deposit, replayed: false };
}
module.exports = { createDeposit };
