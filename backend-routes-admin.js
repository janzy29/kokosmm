const router = require("express").Router();
const crypto = require("node:crypto");
const { z } = require("zod");
const prisma = require("./backend-db.js");
const { requireAuth, requireAdmin, requireOwner } = require("./backend-middleware-auth.js");
const { classify } = require("./backend-lib-nodrop.js");
const { approveDeposit, finalizeOrder } = require("./backend-lib-wallet.js");
const { syncProvider } = require("./backend-lib-sync.js");
const provider = require("./backend-lib-provider.js");
const { ceil2, round2, httpError } = require("./backend-lib-money.js");
const { notifyUser, send: tgSend } = require("./backend-lib-notify.js");
const telegramBot = require("./backend-jobs-telegram.js");
const { startBroadcast, isBroadcasting } = require("./backend-lib-broadcast.js");
const { getSetting, setSetting, getPaymentSettings, getTelegramSettings, encrypt } = require("./backend-lib-app-settings.js");

router.use(requireAuth, requireAdmin);
const h = fn => (req, res, next) => fn(req, res).catch(next);
const page = q => ({ take: Math.min(Number(q.limit) || 50, 200), skip: Math.max(Number(q.offset) || 0, 0) });

// ---------- Ringkasan ----------
router.get("/overview", h(async (_req, res) => {
  const [users, orders, services, pendingOrders, pendingDeposits, openTickets, verified, revenue] = await Promise.all([
    prisma.user.count(), prisma.order.count(), prisma.service.count(), prisma.order.count({ where: { status: "PENDING" } }),
    prisma.deposit.count({ where: { status: "PENDING" } }), prisma.ticket.count({ where: { status: { not: "CLOSED" } } }),
    prisma.service.count({ where: { isActive: true, noDropVerified: true } }),
    prisma.order.aggregate({ where: { status: { in: ["PROCESSING", "COMPLETED", "PARTIAL"] } }, _sum: { charge: true } })
  ]);
  res.json({ users, orders, services, pendingOrders, pendingDeposits, openTickets, liveServices: verified, revenue: revenue._sum.charge || 0 });
}));

// ---------- Kategori ----------
router.get("/categories", h(async (_req, res) => {
  res.json({ categories: await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { services: true } } } }) });
}));
const catFields = { name: z.string().trim().min(2).max(60), icon: z.string().max(8), sortOrder: z.number().int(), isActive: z.boolean() };
const catCreate = z.object({ name: catFields.name, icon: catFields.icon.optional(), sortOrder: catFields.sortOrder.optional(), isActive: catFields.isActive.optional() });
const catPatch = z.object(catFields).partial();
router.post("/categories", h(async (req, res) => {
  const c = await prisma.category.create({ data: catCreate.parse(req.body) });
  res.status(201).json({ category: c });
}));
router.patch("/categories/:id", h(async (req, res) => {
  const data = catPatch.parse(req.body);
  const c = await prisma.category.update({ where: { id: req.params.id }, data });
  if (data.name) await prisma.service.updateMany({ where: { categoryId: c.id }, data: { category: c.name } });
  res.json({ category: c });
}));

// ---------- Layanan ----------
router.get("/services", h(async (req, res) => {
  const { q, category, status } = req.query;
  const services = await prisma.service.findMany({
    where: { ...(category ? { category: String(category) } : {}), ...(q ? { name: { contains: String(q), mode: "insensitive" } } : {}),
      ...(status === "unverified" ? { noDropVerified: false } : {}), ...(status === "active" ? { isActive: true } : {}) },
    include: { provider: { select: { name: true } } }, orderBy: [{ category: "asc" }, { name: "asc" }], ...page(req.query) });
  res.json({ services });
}));

const serviceBase = z.object({
  name: z.string().min(2).max(160), category: z.string().min(2).max(80),
  description: z.string().max(2000).optional(), pricePer1000: z.number().positive(),
  minQuantity: z.number().int().positive(), maxQuantity: z.number().int().positive(),
  providerId: z.string().optional(), providerServiceId: z.string().optional(),
  ownerConfirmNoDrop: z.string().min(5).max(300).optional()   // catatan bukti No Drop (hanya OWNER)
});
router.post("/services", h(async (req, res) => {
  const input = serviceBase.refine(v => v.maxQuantity >= v.minQuantity).parse(req.body);
  const { ownerConfirmNoDrop, ...data } = input;
  const verdict = classify({ name: data.name, category: data.category, description: data.description });
  let noDropVerified = verdict.ok, noDropSource = verdict.ok ? "FILTER" : null, noDropNote = verdict.reason;
  if (!verdict.ok && ownerConfirmNoDrop) {
    if (req.user.role !== "OWNER") throw httpError(403, "OWNER_ONLY_NODROP_OVERRIDE");
    noDropVerified = true; noDropSource = "OWNER"; noDropNote = ownerConfirmNoDrop;
  }
  const cat = await prisma.category.upsert({ where: { name: data.category }, update: {}, create: { name: data.category } });
  const service = await prisma.service.create({ data: { ...data, categoryId: cat.id, noDropVerified, noDropSource, noDropNote, isActive: noDropVerified } });
  res.status(201).json({ service, note: noDropVerified ? undefined : "Layanan disimpan NONAKTIF: bukti No Drop belum ada." });
}));

router.patch("/services/:id", h(async (req, res) => {
  const data = z.object({ name: z.string().min(2).max(160), category: z.string().min(2).max(80), description: z.string().max(2000),
    pricePer1000: z.number().positive(), priceLocked: z.boolean(), minQuantity: z.number().int().positive(),
    maxQuantity: z.number().int().positive(), isActive: z.boolean() }).partial().parse(req.body);
  const current = await prisma.service.findUnique({ where: { id: req.params.id } });
  if (!current) throw httpError(404, "SERVICE_NOT_FOUND");
  if (data.isActive && !current.noDropVerified) throw httpError(409, "NODROP_NOT_VERIFIED");
  if ((data.maxQuantity ?? current.maxQuantity) < (data.minQuantity ?? current.minQuantity)) throw httpError(400, "QUANTITY_RANGE_INVALID");
  if (data.pricePer1000 !== undefined) data.priceLocked = data.priceLocked ?? true;
  if (data.category) { const c = await prisma.category.upsert({ where: { name: data.category }, update: {}, create: { name: data.category } }); data.categoryId = c.id; }
  res.json({ service: await prisma.service.update({ where: { id: current.id }, data }) });
}));

router.post("/services/:id/verify", requireOwner, h(async (req, res) => {
  const { note } = z.object({ note: z.string().min(5).max(300) }).parse(req.body);
  const service = await prisma.service.update({ where: { id: req.params.id }, data: { noDropVerified: true, noDropSource: "OWNER", noDropNote: note } });
  res.json({ service });
}));

// ---------- Provider (owner) ----------
const safeProvider = p => ({ ...p, apiKey: p.apiKey ? `••••${p.apiKey.slice(-4)}` : "" });
router.get("/providers", requireOwner, h(async (_req, res) => {
  const providers = await prisma.provider.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { services: true } } } });
  res.json({ providers: providers.map(safeProvider) });
}));
const provFields = { name: z.string().min(2).max(60), apiUrl: z.string().url().max(500), apiKey: z.string().min(4).max(300),
  markupPercent: z.number().min(0).max(1000), rateMultiplier: z.number().positive(), isActive: z.boolean() };
const provCreate = z.object({ ...provFields, markupPercent: provFields.markupPercent.default(30), rateMultiplier: provFields.rateMultiplier.default(1), isActive: provFields.isActive.default(true) });
const provPatch = z.object(provFields).partial();
router.post("/providers", requireOwner, h(async (req, res) => {
  const data = provCreate.parse(req.body); provider.assertSafeUrl(data.apiUrl);
  res.status(201).json({ provider: safeProvider(await prisma.provider.create({ data })) });
}));
router.patch("/providers/:id", requireOwner, h(async (req, res) => {
  const { reprice, ...rest } = req.body || {};
  const data = provPatch.parse(rest); if (data.apiUrl) provider.assertSafeUrl(data.apiUrl);
  const p = await prisma.provider.update({ where: { id: req.params.id }, data });
  if (reprice) {
    const svcs = await prisma.service.findMany({ where: { providerId: p.id, priceLocked: false, providerRate: { not: null } } });
    for (const s of svcs) await prisma.service.update({ where: { id: s.id }, data: { pricePer1000: ceil2(Number(s.providerRate) * (1 + Number(p.markupPercent) / 100)) } });
  }
  if (data.isActive === false) await prisma.service.updateMany({ where: { providerId: p.id }, data: { isActive: false } });
  res.json({ provider: safeProvider(p) });
}));
router.post("/providers/:id/test", requireOwner, h(async (req, res) => {
  const p = await prisma.provider.findUnique({ where: { id: req.params.id } });
  if (!p) throw httpError(404, "PROVIDER_NOT_FOUND");
  try { res.json({ ok: true, balance: await provider.balance(p) }); } catch (e) { res.status(502).json({ ok: false, error: e.message }); }
}));
router.post("/providers/:id/sync", requireOwner, h(async (req, res) => {
  const p = await prisma.provider.findUnique({ where: { id: req.params.id } });
  if (!p || !p.isActive) throw httpError(404, "PROVIDER_NOT_FOUND_OR_INACTIVE");
  try { res.json({ ok: true, ...(await syncProvider(p)) }); } catch (e) { res.status(502).json({ ok: false, error: e.message }); }
}));

// ---------- Member ----------
router.get("/members", h(async (req, res) => {
  const q = req.query.q ? String(req.query.q) : null;
  const members = await prisma.user.findMany({ where: q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {},
    select: { id: true, name: true, email: true, role: true, balance: true, isActive: true, createdAt: true, _count: { select: { orders: true } } },
    orderBy: { createdAt: "desc" }, ...page(req.query) });
  res.json({ members });
}));
router.patch("/members/:id", h(async (req, res) => {
  const data = z.object({ isActive: z.boolean(), role: z.enum(["CUSTOMER", "ADMIN", "OWNER"]) }).partial().parse(req.body);
  if (data.role && req.user.role !== "OWNER") throw httpError(403, "OWNER_ONLY");
  if (req.params.id === req.user.id && (data.isActive === false || data.role)) throw httpError(400, "CANNOT_CHANGE_SELF");
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw httpError(404, "USER_NOT_FOUND");
  if (target.role === "OWNER" && req.user.role !== "OWNER") throw httpError(403, "OWNER_ONLY");
  res.json({ member: await prisma.user.update({ where: { id: target.id }, data, select: { id: true, name: true, email: true, role: true, isActive: true } }) });
}));
router.post("/members/:id/adjust-balance", requireOwner, h(async (req, res) => {
  const { amount, reason } = z.object({ amount: z.number().refine(v => v !== 0 && Math.abs(v) <= 100_000_000), reason: z.string().min(3).max(200) }).parse(req.body);
  const user = await prisma.$transaction(async tx => {
    const u = await tx.user.findUnique({ where: { id: req.params.id } });
    if (!u) throw httpError(404, "USER_NOT_FOUND");
    if (Number(u.balance) + amount < 0) throw httpError(400, "BALANCE_WOULD_BE_NEGATIVE");
    await tx.ledgerEntry.create({ data: { userId: u.id, type: "ADJUSTMENT", amount: round2(amount), reference: `adjust:${crypto.randomUUID()}`, description: `${reason} (oleh ${req.user.email})` } });
    return tx.user.update({ where: { id: u.id }, data: { balance: { increment: round2(amount) } }, select: { id: true, balance: true } });
  });
  res.json({ user });
}));

// ---------- Deposit ----------
router.get("/deposits", h(async (req, res) => {
  const status = ["PENDING", "PAID", "REJECTED", "EXPIRED"].includes(req.query.status) ? req.query.status : undefined;
  const deposits = await prisma.deposit.findMany({ where: status ? { status } : {}, include: { user: { select: { email: true, name: true } } }, orderBy: { createdAt: "desc" }, ...page(req.query) });
  res.json({ deposits });
}));
router.post("/deposits/:id/approve", h(async (req, res) => {
  const { deposit, user } = await approveDeposit(req.params.id, req.user.id);
  notifyUser(user, `Deposit Rp${Number(deposit.amount).toLocaleString("id-ID")} disetujui. Saldo masuk.`);
  res.json({ deposit });
}));
router.post("/deposits/:id/reject", h(async (req, res) => {
  const r = await prisma.deposit.updateMany({ where: { id: req.params.id, status: "PENDING" }, data: { status: "REJECTED", approvedById: req.user.id } });
  if (r.count !== 1) throw httpError(409, "DEPOSIT_NOT_PENDING");
  res.json({ ok: true });
}));

// ---------- Transaksi & order ----------
router.get("/transactions", h(async (req, res) => {
  const type = ["DEPOSIT", "ORDER", "REFUND", "ADJUSTMENT", "REFERRAL"].includes(req.query.type) ? req.query.type : undefined;
  const entries = await prisma.ledgerEntry.findMany({ where: type ? { type } : {}, include: { user: { select: { email: true } } }, orderBy: { createdAt: "desc" }, ...page(req.query) });
  res.json({ entries });
}));
router.get("/orders", h(async (req, res) => {
  const status = ["PENDING", "PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED"].includes(req.query.status) ? req.query.status : undefined;
  const orders = await prisma.order.findMany({ where: status ? { status } : {}, include: { user: { select: { email: true } }, service: { select: { name: true, providerId: true } } }, orderBy: { createdAt: "desc" }, ...page(req.query) });
  res.json({ orders });
}));
router.patch("/orders/:id/status", h(async (req, res) => {
  const { status } = z.object({ status: z.enum(["PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED"]) }).parse(req.body);
  if (status === "PARTIAL") throw httpError(400, "PARTIAL_REQUIRES_REMAINS");
  res.json({ order: await finalizeOrder(req.params.id, status, { errorMessage: `Diubah manual oleh ${req.user.email}` }) });
}));

// ---------- Tiket ----------
router.get("/tickets", h(async (req, res) => {
  const tickets = await prisma.ticket.findMany({ where: ["OPEN", "ANSWERED", "CLOSED"].includes(req.query.status) ? { status: req.query.status } : { status: { not: "CLOSED" } },
    include: { user: { select: { email: true } } }, orderBy: { updatedAt: "desc" }, ...page(req.query) });
  res.json({ tickets });
}));
router.get("/tickets/:id", h(async (req, res) => {
  const ticket = await prisma.ticket.findUnique({ where: { id: req.params.id }, include: { messages: { orderBy: { createdAt: "asc" } }, user: { select: { email: true } } } });
  if (!ticket) throw httpError(404, "TICKET_NOT_FOUND");
  res.json({ ticket });
}));
router.post("/tickets/:id/reply", h(async (req, res) => {
  const { body } = z.object({ body: z.string().trim().min(1).max(3000) }).parse(req.body);
  const t = await prisma.ticket.findUnique({ where: { id: req.params.id }, include: { user: true } });
  if (!t) throw httpError(404, "TICKET_NOT_FOUND");
  await prisma.$transaction([prisma.ticketMessage.create({ data: { ticketId: t.id, userId: req.user.id, isStaff: true, body } }),
    prisma.ticket.update({ where: { id: t.id }, data: { status: "ANSWERED" } })]);
  notifyUser(t.user, `Tiket "${t.subject}" dibalas admin.`);
  res.json({ ok: true });
}));
router.post("/tickets/:id/close", h(async (req, res) => {
  await prisma.ticket.update({ where: { id: req.params.id }, data: { status: "CLOSED" } });
  res.json({ ok: true });
}));

// ---------- Owner Special: Payment Gateway & Feature Manager ----------
router.get("/payment-settings", requireOwner, h(async (_req, res) => {
  const s = await getPaymentSettings();
  res.json({ settings: {
    manualEnabled: s.manualEnabled, autoEnabled: s.autoEnabled, instructions: s.instructions,
    depositMin: s.depositMin, depositMax: s.depositMax, provider: "PAKASIR",
    project: s.project, apiKeyConfigured: !!s.apiKey, apiKeyMasked: s.apiKey ? `••••${s.apiKey.slice(-4)}` : "",
    webhookSecretConfigured: !!s.webhookSecret, method: s.method, qrisOnly: s.qrisOnly
  }});
}));
router.put("/payment-settings", requireOwner, h(async (req, res) => {
  const input = z.object({
    manualEnabled: z.boolean(), autoEnabled: z.boolean(),
    instructions: z.string().max(3000), depositMin: z.number().int().min(500).max(100000000),
    depositMax: z.number().int().min(500).max(100000000),
    project: z.string().trim().max(100).default(""),
    apiKey: z.string().max(300).optional(), webhookSecret: z.string().max(300).optional(),
    method: z.enum(["qris","payment_link","bri_va","bni_va","cimb_niaga_va","danamon_va","maybank_va","bnc_va","bsi_va","muamalat_va","ocbc_va"]),
    qrisOnly: z.boolean()
  }).parse(req.body);
  if (input.depositMax < input.depositMin) throw httpError(400, "DEPOSIT_LIMIT_INVALID");
  const previous = await getPaymentSettings();
  const apiKey = input.apiKey?.trim() || previous.apiKey;
  const webhookSecret = input.webhookSecret?.trim() || previous.webhookSecret;
  if (input.autoEnabled && (!input.project || !apiKey || !webhookSecret))
    throw httpError(400, "PAKASIR_CREDENTIALS_REQUIRED");
  const value = {
    manualEnabled: input.manualEnabled, autoEnabled: input.autoEnabled,
    instructions: input.instructions, depositMin: input.depositMin, depositMax: input.depositMax,
    project: input.project, apiKeyEncrypted: apiKey ? encrypt(apiKey) : "",
    webhookSecretEncrypted: webhookSecret ? encrypt(webhookSecret) : "",
    method: input.method, qrisOnly: input.qrisOnly
  };
  await setSetting("payment", value);
  res.json({ ok: true, message: "Pengaturan payment disimpan." });
}));

router.get("/features", requireOwner, h(async (_req, res) => {
  res.json({ features: await getSetting("owner_features", []) });
}));
router.put("/features", requireOwner, h(async (req, res) => {
  const { features } = z.object({ features: z.array(z.object({
    id: z.string().min(2).max(40), name: z.string().trim().min(2).max(80),
    description: z.string().max(240).default(""), enabled: z.boolean()
  })).max(50) }).parse(req.body);
  const ids = features.map(x => x.id);
  if (new Set(ids).size !== ids.length) throw httpError(400, "DUPLICATE_FEATURE_ID");
  await setSetting("owner_features", features);
  res.json({ ok: true, features });
}));

// ---------- Bot Telegram (Owner) ----------
const TOKEN_RE = /^\d{6,12}:[A-Za-z0-9_-]{30,60}$/;
const tgApi = async (token, method) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw httpError(400, "TELEGRAM_TOKEN_REJECTED");
  return j.result;
};
router.get("/telegram-settings", requireOwner, h(async (_req, res) => {
  const s = await getTelegramSettings();
  const [st, last, linked] = await Promise.all([getSetting("telegram_status", {}), getSetting("telegram_broadcast_last", null), prisma.user.count({ where: { telegramId: { not: null } } })]);
  const online = !!(st.running && st.lastSeen && Date.now() - new Date(st.lastSeen).getTime() < 60_000);
  res.json({ settings: { enabled: s.enabled, tokenConfigured: !!s.token, tokenMasked: s.token ? `${s.token.split(":")[0]}:••••${s.token.slice(-4)}` : "", source: s.source,
    adminIds: s.adminIds, welcomeText: s.welcomeText, notifyAdmins: s.notifyAdmins },
    status: { online, mode: st.mode || "", username: st.username || "", lastSeen: st.lastSeen || null, error: st.error || "" }, linkedUsers: linked, broadcastLast: last, broadcastRunning: isBroadcasting() });
}));
router.put("/telegram-settings", requireOwner, h(async (req, res) => {
  const input = z.object({
    enabled: z.boolean(), token: z.string().trim().max(100).optional(),
    adminIds: z.array(z.string().trim().regex(/^-?\d{5,20}$/)).max(20),
    welcomeText: z.string().max(1000).default(""), notifyAdmins: z.boolean()
  }).parse(req.body);
  const prev = await getTelegramSettings();
  const token = input.token || prev.token;
  if (input.token && !TOKEN_RE.test(input.token)) throw httpError(400, "TELEGRAM_TOKEN_FORMAT");
  if (input.enabled && !token) throw httpError(400, "TELEGRAM_TOKEN_REQUIRED");
  await setSetting("telegram", { enabled: input.enabled, tokenEncrypted: token ? encrypt(token) : "", adminIds: [...new Set(input.adminIds)],
    welcomeText: input.welcomeText, notifyAdmins: input.notifyAdmins });
  await telegramBot.refresh(true).catch(() => {});
  res.json({ ok: true, message: "Pengaturan bot disimpan dan diterapkan." });
}));
router.post("/telegram/restart", requireOwner, h(async (_req, res) => {
  await telegramBot.refresh(true);
  res.json({ ok: true, embedded: telegramBot.isRunning() });
}));
router.post("/telegram/test", requireOwner, h(async (_req, res) => {
  const s = await getTelegramSettings();
  if (!s.token) throw httpError(400, "TELEGRAM_TOKEN_REQUIRED");
  const me = await tgApi(s.token, "getMe");
  const results = await Promise.all(s.adminIds.map(async id => {
    try { const r = await tgSend(s.token, id, "Tes dari Owner Panel PROJECT SUNTIK: koneksi bot berhasil."); const j = await r.json(); return { id, ok: !!j.ok }; }
    catch { return { id, ok: false }; }
  }));
  res.json({ ok: true, bot: { username: me.username, name: me.first_name }, results });
}));
router.post("/telegram/broadcast", requireOwner, h(async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(3).max(1000) }).parse(req.body);
  const { queued } = await startBroadcast(text);
  res.status(202).json({ ok: true, queued });
}));

// Downloadable database snapshot. Owner-only; contains account and provider data.
router.get("/backup", requireOwner, h(async (_req, res) => {
  const models = ["user","category","provider","service","order","ledgerEntry","deposit","ticket","ticketMessage","appSetting"];
  const backup = { product: "PROJECT SUNTIK", formatVersion: 1, createdAt: new Date().toISOString(), data: {} };
  for (const model of models) backup.data[model] = await prisma[model].findMany();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="project-suntik-backup-${new Date().toISOString().slice(0,10)}.json"`);
  res.send(JSON.stringify(backup, null, 2));
}));

// Bulk price adjustment (only verified active catalog items are changed).
router.post("/services/bulk-price", requireOwner, h(async (req, res) => {
  const { mode, value, category } = z.object({
    mode: z.enum(["PERCENT","FIXED"]), value: z.number().positive().max(100000),
    category: z.string().max(80).optional()
  }).parse(req.body);
  const where = { noDropVerified: true, ...(category ? { category } : {}) };
  const rows = await prisma.service.findMany({ where, select: { id: true, pricePer1000: true, priceLocked: true } });
  let updated = 0;
  for (const row of rows) {
    if (row.priceLocked) continue;
    const old = Number(row.pricePer1000);
    const next = mode === "PERCENT" ? old * (1 + value / 100) : old + value;
    await prisma.service.update({ where: { id: row.id }, data: { pricePer1000: Math.max(0.01, ceil2(next)) } });
    updated++;
  }
  res.json({ ok: true, updated, skippedLocked: rows.length - updated });
}));

module.exports = router;
