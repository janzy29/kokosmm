const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const provider = require("./backend-lib-provider.js");
const STATUS = { PENDING: "Pending", PROCESSING: "In progress", COMPLETED: "Completed", PARTIAL: "Partial", CANCELED: "Canceled", FAILED: "Canceled" };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Kirim notifikasi perubahan status order ke webhook milik user (untuk bot). Maks 3 percobaan, tanda tangan HMAC-SHA256.
async function sendOrderWebhook(orderId) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { user: { select: { webhookUrl: true, webhookSecret: true } } } });
  const hook = o && o.user;
  if (!hook || !hook.webhookUrl || !hook.webhookSecret) return false;
  const url = provider.assertSafeUrl(hook.webhookUrl);
  const body = JSON.stringify({ event: "order.updated", order: o.code, status: STATUS[o.status] || "Pending", remains: o.remains ?? 0,
    charge: Number(o.charge).toFixed(2), currency: "IDR", timestamp: new Date().toISOString() });
  const signature = crypto.createHmac("sha256", hook.webhookSecret).update(body).digest("hex");
  for (const delay of [0, 2000, 10000]) {
    if (delay) await sleep(delay);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Signature": signature, "User-Agent": "PROJECT-SUNTIK-Webhook" },
        body, signal: AbortSignal.timeout(8000), redirect: "error" });
      if (r.ok) return true;
    } catch {}
  }
  return false;
}
module.exports = { sendOrderWebhook };
