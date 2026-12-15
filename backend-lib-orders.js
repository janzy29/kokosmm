const prisma = require("./backend-db.js");
const { ceil2, httpError } = require("./backend-lib-money.js");

function validLink(raw) {
  try { const u = new URL(raw); return ["http:", "https:"].includes(u.protocol) && String(raw).length <= 2048; } catch { return false; }
}

// Satu-satunya jalur pembuatan order (website, bot, dan API v2): saldo dipotong atomik, idempotent per user.
async function createOrder({ user, serviceId, serviceCode, targetUrl, quantity, idempotencyKey }) {
  if (!validLink(targetUrl)) throw httpError(400, "INVALID_LINK");
  if (!Number.isInteger(quantity) || quantity <= 0) throw httpError(400, "QUANTITY_OUT_OF_RANGE");
  const previous = await prisma.order.findUnique({ where: { idempotencyKey } });
  if (previous) {
    if (previous.userId !== user.id) throw httpError(409, "IDEMPOTENCY_KEY_IN_USE");
    return { order: previous, replayed: true };
  }
  const service = await prisma.service.findFirst({
    where: { ...(serviceId ? { id: serviceId } : { code: serviceCode }), isActive: true, noDropVerified: true } });
  if (!service) throw httpError(404, "SERVICE_NOT_FOUND");
  if (quantity < service.minQuantity || quantity > service.maxQuantity)
    throw httpError(400, "QUANTITY_OUT_OF_RANGE", { min: service.minQuantity, max: service.maxQuantity });
  const charge = ceil2(Number(service.pricePer1000) * quantity / 1000);
  if (!Number.isFinite(charge) || charge <= 0) throw httpError(400, "INVALID_CHARGE");

  const order = await prisma.$transaction(async tx => {
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (!current || !current.isActive || Number(current.balance) < charge) throw httpError(400, "INSUFFICIENT_BALANCE");
    await tx.user.update({ where: { id: user.id }, data: { balance: { decrement: charge } } });
    const o = await tx.order.create({ data: { userId: user.id, serviceId: service.id, targetUrl, quantity, charge, idempotencyKey } });
    await tx.ledgerEntry.create({ data: { userId: user.id, type: "ORDER", amount: -charge, reference: `order:${o.id}`, description: `Order ${o.code ?? o.id}` } });
    return o;
  }, { isolationLevel: "Serializable" });
  return { order, replayed: false };
}
module.exports = { createOrder, validLink };
