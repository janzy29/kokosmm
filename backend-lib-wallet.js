const prisma = require("./backend-db.js");
const config = require("./config.js");
const { round2, httpError } = require("./backend-lib-money.js");

// Setujui deposit: klaim atomik PENDING->PAID agar tidak bisa dikreditkan dua kali.
async function approveDeposit(depositId, actorId = null) {
  return prisma.$transaction(async tx => {
    const claimed = await tx.deposit.updateMany({
      where: { id: depositId, status: "PENDING" },
      data: { status: "PAID", approvedById: actorId, paidAt: new Date() }
    });
    if (claimed.count !== 1) {
      const exists = await tx.deposit.findUnique({ where: { id: depositId } });
      throw httpError(exists ? 409 : 404, exists ? "DEPOSIT_NOT_PENDING" : "DEPOSIT_NOT_FOUND");
    }
    const dep = await tx.deposit.findUnique({ where: { id: depositId } });
    const user = await tx.user.update({ where: { id: dep.userId }, data: { balance: { increment: dep.amount } } });
    await tx.ledgerEntry.create({ data: {
      userId: dep.userId, type: "DEPOSIT", amount: dep.amount,
      reference: `deposit:${dep.id}`, description: `Deposit ${dep.method}` } });
    if (user.referredById && config.referralPercent > 0) {
      const paidBefore = await tx.deposit.count({ where: { userId: dep.userId, status: "PAID", id: { not: dep.id } } });
      if (paidBefore === 0) {
        const bonus = round2(Number(dep.amount) * config.referralPercent / 100);
        if (bonus > 0) {
          await tx.user.update({ where: { id: user.referredById }, data: { balance: { increment: bonus } } });
          await tx.ledgerEntry.create({ data: {
            userId: user.referredById, type: "REFERRAL", amount: bonus,
            reference: `referral:${dep.id}`, description: `Bonus referral dari ${user.name}` } });
        }
      }
    }
    return { deposit: dep, user };
  });
}

// Ubah status order dan kembalikan saldo (penuh/sebagian) tepat satu kali.
async function finalizeOrder(orderId, status, { remains = null, errorMessage = null } = {}) {
  return prisma.$transaction(async tx => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) throw httpError(404, "ORDER_NOT_FOUND");
    if (order.refundedAt && ["FAILED", "CANCELED", "PARTIAL"].includes(status)) return order;
    let refund = 0;
    if (status === "FAILED" || status === "CANCELED") refund = Number(order.charge);
    if (status === "PARTIAL" && remains > 0) refund = round2(Number(order.charge) * Math.min(remains, order.quantity) / order.quantity);
    const data = { status, remains, errorMessage, lastSyncedAt: new Date() };
    if (refund > 0) {
      const claimed = await tx.order.updateMany({ where: { id: orderId, refundedAt: null }, data: { ...data, refundedAt: new Date() } });
      if (claimed.count === 1) {
        await tx.user.update({ where: { id: order.userId }, data: { balance: { increment: refund } } });
        await tx.ledgerEntry.create({ data: { userId: order.userId, type: "REFUND", amount: refund,
          reference: `refund:${order.id}`, description: `Refund order ${order.id}` } });
      }
    } else {
      await tx.order.update({ where: { id: orderId }, data });
    }
    return tx.order.findUnique({ where: { id: orderId } });
  }).then(result => {
    if (["COMPLETED", "PARTIAL", "CANCELED", "FAILED"].includes(status))
      require("./backend-lib-webhook.js").sendOrderWebhook(orderId).catch(() => {});   // dorong status ke bot (tidak menahan proses)
    return result;
  });
}
module.exports = { approveDeposit, finalizeOrder };
