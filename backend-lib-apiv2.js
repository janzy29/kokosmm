// API reseller kompatibel format panel SMM "v2": POST key + action = services | add | status | balance
const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const { createOrder } = require("./backend-lib-orders.js");
const { createDeposit } = require("./backend-lib-deposits.js");
const config = require("./config.js");
const { httpError } = require("./backend-lib-money.js");

const sha = k => crypto.createHash("sha256").update(String(k)).digest("hex");
const STATUS = { PENDING: "Pending", PROCESSING: "In progress", COMPLETED: "Completed", PARTIAL: "Partial", CANCELED: "Canceled", FAILED: "Canceled" };
const MESSAGES = { INSUFFICIENT_BALANCE: "Not enough funds on balance", SERVICE_NOT_FOUND: "Incorrect service ID",
  QUANTITY_OUT_OF_RANGE: "Incorrect quantity", INVALID_LINK: "Incorrect link", IDEMPOTENCY_KEY_IN_USE: "Duplicate request key",
  INVALID_AMOUNT: "Incorrect amount", INVALID_METHOD: "Incorrect method", AMOUNT_BELOW_MINIMUM: "Amount below minimum deposit",
  TOO_MANY_PENDING_DEPOSITS: "Too many pending deposits", AUTO_DEPOSIT_NOT_CONFIGURED: "Auto deposit is not available",
  TOO_MANY_OPEN_TICKETS: "Too many open tickets", INVALID_TICKET: "Incorrect subject or message" };
const idemKey = (user, p) => p.idempotency_key ? `api:${user.id}:${String(p.idempotency_key).slice(0, 60)}` : `api:${crypto.randomUUID()}`;
const iso = d => (d ? new Date(d).toISOString() : null);
const money = n => Number(n).toFixed(2);

async function authKey(key) {
  if (typeof key !== "string" || key.length < 16 || key.length > 100) throw httpError(401, "Invalid API key");
  const user = await prisma.user.findUnique({ where: { apiKeyHash: sha(key) } });
  if (!user || !user.isActive) throw httpError(401, "Invalid API key");
  return user;
}
const statusRow = o => ({ charge: money(o.charge), start_count: null, status: STATUS[o.status] || "Pending", remains: o.remains ?? 0, currency: "IDR" });

async function handle(p = {}) {
  const user = await authKey(p.key);
  switch (String(p.action)) {
    case "services": {
      const list = await prisma.service.findMany({ where: { isActive: true, noDropVerified: true, ...(p.category ? { category: String(p.category) } : {}) }, orderBy: { code: "asc" } });
      return list.map(s => ({ service: s.code, name: s.name, type: "Default", category: s.category, rate: money(s.pricePer1000),
        min: s.minQuantity, max: s.maxQuantity, refill: false, cancel: false, no_drop: true }));
    }
    case "add": {
      const { order } = await createOrder({ user, serviceCode: Number(p.service), targetUrl: String(p.link || ""), quantity: Number(p.quantity),
        idempotencyKey: idemKey(user, p) });
      return { order: order.code };
    }
    case "status": {
      const codes = String(p.orders ?? p.order ?? "").split(",").map(x => Number(x.trim())).filter(Number.isInteger);
      if (!codes.length || codes.length > 100) throw httpError(400, "Incorrect order ID");
      const rows = await prisma.order.findMany({ where: { userId: user.id, code: { in: codes } } });
      if (p.orders === undefined) return rows[0] ? statusRow(rows[0]) : (() => { throw httpError(404, "Incorrect order ID"); })();
      return Object.fromEntries(codes.map(c => { const o = rows.find(r => r.code === c); return [c, o ? statusRow(o) : { error: "Incorrect order ID" }]; }));
    }
    case "categories": {
      const cats = await prisma.category.findMany({ where: { isActive: true, services: { some: { isActive: true, noDropVerified: true } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
      return cats.map(c => ({ category: c.name }));
    }
    case "history": {
      const take = Math.min(Math.max(parseInt(p.limit, 10) || 20, 1), 100), skip = Math.max(parseInt(p.offset, 10) || 0, 0);
      const wanted = p.status ? Object.keys(STATUS).filter(k => STATUS[k].toLowerCase() === String(p.status).toLowerCase()) : null;
      if (wanted && !wanted.length) throw httpError(400, "Incorrect status");
      const rows = await prisma.order.findMany({ where: { userId: user.id, ...(wanted ? { status: { in: wanted } } : {}) },
        include: { service: { select: { code: true, name: true } } }, orderBy: { createdAt: "desc" }, take, skip });
      return rows.map(o => ({ order: o.code, service: o.service.code, service_name: o.service.name, link: o.targetUrl, quantity: o.quantity, ...statusRow(o), created_at: iso(o.createdAt) }));
    }
    case "profile": return { name: user.name, email: user.email, balance: money(user.balance), currency: "IDR", referral_code: user.referralCode, telegram_linked: !!user.telegramId };
    case "deposit": {
      const { deposit } = await createDeposit({ user, amount: Number(p.amount), method: String(p.method || "MANUAL").toUpperCase(), note: p.note || "", idempotencyKey: idemKey(user, p) });
      return { deposit: deposit.id, amount: money(deposit.amount), method: deposit.method, status: deposit.status, payment_ref: deposit.paymentRef, expires_at: iso(deposit.expiresAt), instructions: config.paymentInstructions };
    }
    case "deposit_status": {
      const d = await prisma.deposit.findFirst({ where: { id: String(p.deposit || ""), userId: user.id } });
      if (!d) throw httpError(404, "Incorrect deposit ID");
      return { deposit: d.id, amount: money(d.amount), method: d.method, status: d.status, payment_ref: d.paymentRef, paid_at: iso(d.paidAt) };
    }
    case "ticket_create": {
      const subject = String(p.subject || "").trim(), message = String(p.message || "").trim();
      if (subject.length < 3 || subject.length > 120 || message.length < 3 || message.length > 3000) throw httpError(400, "INVALID_TICKET");
      if ((await prisma.ticket.count({ where: { userId: user.id, status: { not: "CLOSED" } } })) >= 10) throw httpError(429, "TOO_MANY_OPEN_TICKETS");
      const t = await prisma.ticket.create({ data: { userId: user.id, subject, messages: { create: { userId: user.id, body: message } } } });
      return { ticket: t.id };
    }
    case "ticket_list": {
      const rows = await prisma.ticket.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, take: 20 });
      return rows.map(t => ({ ticket: t.id, subject: t.subject, status: t.status, updated_at: iso(t.updatedAt) }));
    }
    case "balance": return { balance: money(user.balance), currency: "IDR" };
    default: throw httpError(400, "Incorrect action");
  }
}
module.exports = { handle, sha, MESSAGES };
