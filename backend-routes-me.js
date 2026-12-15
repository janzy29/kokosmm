const router = require("express").Router();
const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const config = require("./config.js");
const { requireAuth } = require("./backend-middleware-auth.js");
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const u = req.user;
    const [referralCount, earned] = await Promise.all([
      prisma.user.count({ where: { referredById: u.id } }),
      prisma.ledgerEntry.aggregate({ where: { userId: u.id, type: "REFERRAL" }, _sum: { amount: true } })
    ]);
    res.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role, balance: u.balance,
      referralCode: u.referralCode, telegramLinked: !!u.telegramId },
      referral: { code: u.referralCode, count: referralCount, earned: earned._sum.amount || 0,
        percent: config.referralPercent, link: `${config.publicBaseUrl}/?ref=${u.referralCode}` } });
  } catch (err) { next(err); }
});

router.post("/telegram-code", async (req, res, next) => {
  try {
    const code = crypto.randomBytes(4).toString("hex").toUpperCase();
    await prisma.user.update({ where: { id: req.user.id },
      data: { telegramLinkCode: code, telegramLinkExpiry: new Date(Date.now() + 10 * 60_000) } });
    res.json({ code, expiresInMinutes: 10 });
  } catch (err) { next(err); }
});

router.get("/api-key", (req, res) => res.json({ hasKey: !!req.user.apiKeyHash, prefix: req.user.apiKeyPrefix, createdAt: req.user.apiKeyCreatedAt }));
router.post("/api-key", async (req, res, next) => {
  try {
    const key = "sk_" + crypto.randomBytes(24).toString("hex");   // ditampilkan SEKALI; yang disimpan hanya hash
    await prisma.user.update({ where: { id: req.user.id }, data: { apiKeyHash: require("./backend-lib-apiv2.js").sha(key), apiKeyPrefix: key.slice(0, 9), apiKeyCreatedAt: new Date() } });
    res.status(201).json({ key, prefix: key.slice(0, 9) });
  } catch (err) { next(err); }
});
router.delete("/api-key", async (req, res, next) => {
  try { await prisma.user.update({ where: { id: req.user.id }, data: { apiKeyHash: null, apiKeyPrefix: null, apiKeyCreatedAt: null } }); res.json({ ok: true }); }
  catch (err) { next(err); }
});

router.get("/webhook", (req, res) => res.json({ url: req.user.webhookUrl, enabled: !!req.user.webhookUrl }));
router.put("/webhook", async (req, res, next) => {
  try {
    const { url } = z.object({ url: z.string().url().max(500) }).parse(req.body);
    require("./backend-lib-provider.js").assertSafeUrl(url);
    const secret = "whsec_" + crypto.randomBytes(24).toString("hex");   // ditampilkan sekali untuk verifikasi X-Signature
    await prisma.user.update({ where: { id: req.user.id }, data: { webhookUrl: url, webhookSecret: secret } });
    res.json({ url, secret });
  } catch (err) { if (err.definitive !== undefined) err.status = 400; next(err); }
});
router.delete("/webhook", async (req, res, next) => {
  try { await prisma.user.update({ where: { id: req.user.id }, data: { webhookUrl: null, webhookSecret: null } }); res.json({ ok: true }); } catch (err) { next(err); }
});

router.post("/password", async (req, res, next) => {
  try {
    const { current, next: nw } = z.object({ current: z.string().min(1).max(128), next: z.string().min(10).max(128) }).parse(req.body);
    if (!(await bcrypt.compare(current, req.user.passwordHash))) return res.status(400).json({ error: "WRONG_PASSWORD" });
    await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(nw, 12) } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/ledger", async (req, res, next) => {
  try {
    const entries = await prisma.ledgerEntry.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ entries });
  } catch (err) { next(err); }
});
module.exports = router;
