const router = require("express").Router();
const crypto = require("node:crypto");
const { z } = require("zod");
const prisma = require("./backend-db.js");
const config = require("./config.js");
const { requireAuth } = require("./backend-middleware-auth.js");
const { approveDeposit } = require("./backend-lib-wallet.js");
const { createDeposit } = require("./backend-lib-deposits.js");
const { getPaymentSettings } = require("./backend-lib-app-settings.js");
const pakasir = require("./backend-lib-pakasir.js");

const createSchema = z.object({
  amount: z.number().int().positive().max(100_000_000),
  method: z.enum(["MANUAL", "AUTO"]).default("MANUAL"),
  note: z.string().trim().max(500).default(""),
  idempotencyKey: z.string().min(16).max(100)
});

router.post("/", requireAuth, async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const { deposit, replayed } = await createDeposit({ user: req.user, ...input });
    const settings = await getPaymentSettings();
    res.status(replayed ? 200 : 201).json({ deposit, instructions: settings.instructions, ...(replayed ? { replayed: true } : {}) });
  } catch (err) { next(err); }
});

router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    const deposits = await prisma.deposit.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" }, take: 50 });
    const settings = await getPaymentSettings();
    res.json({ deposits, instructions: settings.instructions, min: settings.depositMin,
      max: settings.depositMax, manualEnabled: settings.manualEnabled, autoEnabled: settings.autoEnabled });
  } catch (err) { next(err); }
});

// Pakasir V2 webhook: X-Secret plus authoritative transaction-status lookup.
router.post("/pakasir-webhook", async (req, res, next) => {
  try {
    const settings = await getPaymentSettings();
    if (!settings.autoEnabled || !settings.webhookSecret) return res.status(503).json({ error: "NOT_CONFIGURED" });
    const supplied = String(req.headers["x-secret"] || "");
    const a = Buffer.from(supplied), b = Buffer.from(settings.webhookSecret);
    if (!a.length || a.length !== b.length || !crypto.timingSafeEqual(a, b))
      return res.status(401).json({ error: "BAD_SECRET" });
    const body = z.object({ txn_id: z.string().min(1), order_id: z.string().min(1),
      amount: z.number().int().positive(), status: z.string() }).parse(req.body);
    if (body.status !== "completed") return res.json({ ok: true, ignored: true });
    const dep = await prisma.deposit.findFirst({ where: { paymentRef: body.order_id, method: "AUTO" } });
    if (!dep) return res.status(404).json({ error: "DEPOSIT_NOT_FOUND" });
    if (Number(dep.amount) !== body.amount || (dep.paymentTxnId && dep.paymentTxnId !== body.txn_id))
      return res.status(409).json({ error: "PAYMENT_MISMATCH" });
    if (dep.status === "PAID") return res.json({ ok: true, replayed: true });
    const verified = await pakasir.getTransactionStatus(body.txn_id);
    if (verified.status !== "completed" || verified.order_id !== dep.paymentRef || Number(verified.amount) !== Number(dep.amount))
      return res.status(409).json({ error: "PAKASIR_STATUS_NOT_VERIFIED" });
    await approveDeposit(dep.id, null);
    res.json({ ok: true });
  } catch (err) { next(err); }
});
module.exports = router;
