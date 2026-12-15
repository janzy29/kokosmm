const prisma = require("./backend-db.js");
const provider = require("./backend-lib-provider.js");
const { finalizeOrder } = require("./backend-lib-wallet.js");
const { notifyAdmins } = require("./backend-lib-notify.js");
const config = require("./config.js");

const STATUS_MAP = { completed: "COMPLETED", success: "COMPLETED", partial: "PARTIAL", canceled: "CANCELED",
  cancelled: "CANCELED", failed: "FAILED", refunded: "CANCELED", pending: "PROCESSING",
  processing: "PROCESSING", "in progress": "PROCESSING" };

async function submitPending() {
  const orders = await prisma.order.findMany({
    where: { status: "PENDING", service: { providerId: { not: null }, isActive: true, noDropVerified: true } },
    include: { service: { include: { provider: true } } }, take: 20, orderBy: { createdAt: "asc" } });
  for (const o of orders) {
    // klaim agar tidak terkirim ganda oleh proses lain
    const claim = await prisma.order.updateMany({ where: { id: o.id, status: "PENDING" }, data: { status: "PROCESSING" } });
    if (claim.count !== 1) continue;
    try {
      if (!o.service.provider?.isActive) throw new provider.ProviderError("Provider nonaktif", true);
      const r = await provider.addOrder(o.service.provider, { service: o.service.providerServiceId, link: o.targetUrl, quantity: o.quantity });
      await prisma.order.update({ where: { id: o.id }, data: { providerOrderId: String(r.order), errorMessage: null } });
    } catch (err) {
      if (err.definitive) await finalizeOrder(o.id, "FAILED", { errorMessage: err.message });
      else { // timeout/jaringan: mungkin sudah diterima provider, jangan kirim ulang otomatis
        await prisma.order.update({ where: { id: o.id }, data: { errorMessage: `Perlu cek manual: ${err.message}` } });
        notifyAdmins(`Order ${o.id} perlu cek manual (provider tidak merespons).`);
      }
    }
  }
}

async function syncStatuses() {
  const orders = await prisma.order.findMany({
    where: { status: "PROCESSING", providerOrderId: { not: null } },
    include: { service: { include: { provider: true } } }, take: 50, orderBy: { lastSyncedAt: { sort: "asc", nulls: "first" } } });
  for (const o of orders) {
    try {
      const r = await provider.orderStatus(o.service.provider, o.providerOrderId);
      const next = STATUS_MAP[String(r.status || "").toLowerCase()];
      if (!next || next === "PROCESSING") { await prisma.order.update({ where: { id: o.id }, data: { lastSyncedAt: new Date() } }); continue; }
      await finalizeOrder(o.id, next, { remains: r.remains != null ? parseInt(r.remains, 10) : null });
    } catch (err) { console.error("sync status", o.id, err.message); }
  }
}

async function expireDeposits() {
  await prisma.deposit.updateMany({ where: { status: "PENDING", method: "AUTO", expiresAt: { lt: new Date() } }, data: { status: "EXPIRED" } });
}

function start() {
  if (!config.enableWorker) return;
  let busy = false;
  setInterval(async () => {
    if (busy) return; busy = true;
    try { await submitPending(); await syncStatuses(); await expireDeposits(); }
    catch (err) { console.error("worker:", err.message); }
    finally { busy = false; }
  }, 20_000).unref();
}
module.exports = { start, submitPending, syncStatuses };
