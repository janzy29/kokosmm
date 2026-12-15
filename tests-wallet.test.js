const test = require("node:test");
const assert = require("node:assert/strict");
process.env.DATABASE_URL = "postgresql://x"; process.env.JWT_SECRET = "x".repeat(40);
const Module = require("node:module"); const origLoad = Module._load;
Module._load = function (req, ...a) { return req === "dotenv" ? { config() {} } : origLoad.call(this, req, ...a); };

// Prisma tiruan di memori (hanya operasi yang dipakai wallet.js)
function makeDb() {
  const db = { users: {}, deposits: {}, orders: {}, ledger: [] };
  const match = (row, where = {}) => Object.entries(where).every(([k, v]) =>
    v && typeof v === "object" && !(v instanceof Date) ? ("not" in v ? row[k] !== v.not : true) : row[k] === v);
  const apply = (row, data) => { for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === "object" && "increment" in v ? Number(row[k]) + Number(v.increment) : v; return row; };
  const tx = {
    deposit: {
      updateMany: async ({ where, data }) => { const r = Object.values(db.deposits).filter(d => match(d, where)); r.forEach(d => apply(d, data)); return { count: r.length }; },
      findUnique: async ({ where }) => db.deposits[where.id] ? { ...db.deposits[where.id] } : null,
      count: async ({ where }) => Object.values(db.deposits).filter(d => match(d, where)).length
    },
    user: { update: async ({ where, data }) => ({ ...apply(db.users[where.id], data) }) },
    ledgerEntry: { create: async ({ data }) => { if (db.ledger.some(l => l.reference === data.reference)) throw new Error("unique"); db.ledger.push(data); } },
    order: {
      findUnique: async ({ where }) => db.orders[where.id] ? { ...db.orders[where.id] } : null,
      updateMany: async ({ where, data }) => { const r = Object.values(db.orders).filter(o => match(o, where)); r.forEach(o => apply(o, data)); return { count: r.length }; },
      update: async ({ where, data }) => ({ ...apply(db.orders[where.id], data) })
    }
  };
  db.client = { ...tx, $transaction: async fn => fn(tx) };
  return db;
}
function load(db) {
  const dbPath = require.resolve("./backend-db");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db.client };
  delete require.cache[require.resolve("./backend-lib/wallet")];
  return require("./backend-lib-wallet.js");
}

test("deposit disetujui sekali saja, saldo + ledger benar", async () => {
  const db = makeDb(); db.users.u1 = { id: "u1", name: "A", balance: 0, referredById: null };
  db.deposits.d1 = { id: "d1", userId: "u1", amount: 50000, method: "MANUAL", status: "PENDING" };
  const w = load(db);
  await w.approveDeposit("d1", "admin");
  assert.equal(db.users.u1.balance, 50000);
  await assert.rejects(() => w.approveDeposit("d1", "admin"), e => e.message === "DEPOSIT_NOT_PENDING");
  assert.equal(db.users.u1.balance, 50000);
  assert.equal(db.ledger.length, 1);
});
test("deposit tidak ada -> 404", async () => {
  const w = load(makeDb());
  await assert.rejects(() => w.approveDeposit("x"), e => e.status === 404);
});
test("referral: bonus hanya dari deposit PERTAMA", async () => {
  const db = makeDb(); db.users.ref = { id: "ref", name: "R", balance: 0 }; db.users.u1 = { id: "u1", name: "A", balance: 0, referredById: "ref" };
  db.deposits.d1 = { id: "d1", userId: "u1", amount: 100000, method: "MANUAL", status: "PENDING" };
  db.deposits.d2 = { id: "d2", userId: "u1", amount: 100000, method: "MANUAL", status: "PENDING" };
  const w = load(db);
  await w.approveDeposit("d1"); await w.approveDeposit("d2");
  assert.equal(db.users.ref.balance, 5000);               // 5% dari 100.000, sekali
  assert.equal(db.ledger.filter(l => l.type === "REFERRAL").length, 1);
  assert.equal(db.users.u1.balance, 200000);
});
test("refund: FAILED dikembalikan penuh, tepat sekali", async () => {
  const db = makeDb(); db.users.u1 = { id: "u1", balance: 0 };
  db.orders.o1 = { id: "o1", userId: "u1", charge: 28500, quantity: 1000, status: "PROCESSING", refundedAt: null };
  const w = load(db);
  await w.finalizeOrder("o1", "FAILED", { errorMessage: "x" });
  await w.finalizeOrder("o1", "FAILED", {}); await w.finalizeOrder("o1", "CANCELED", {});
  assert.equal(db.users.u1.balance, 28500);
  assert.equal(db.ledger.filter(l => l.type === "REFUND").length, 1);
  assert.equal(db.orders.o1.status, "FAILED");
});
test("refund PARTIAL proporsional dari sisa", async () => {
  const db = makeDb(); db.users.u1 = { id: "u1", balance: 0 };
  db.orders.o1 = { id: "o1", userId: "u1", charge: 40000, quantity: 2000, status: "PROCESSING", refundedAt: null };
  const w = load(db);
  await w.finalizeOrder("o1", "PARTIAL", { remains: 500 });
  assert.equal(db.users.u1.balance, 10000);
  assert.equal(db.orders.o1.status, "PARTIAL");
});
test("COMPLETED tidak me-refund", async () => {
  const db = makeDb(); db.users.u1 = { id: "u1", balance: 0 };
  db.orders.o1 = { id: "o1", userId: "u1", charge: 1000, quantity: 100, status: "PROCESSING", refundedAt: null };
  const w = load(db);
  await w.finalizeOrder("o1", "COMPLETED", {});
  assert.equal(db.users.u1.balance, 0); assert.equal(db.orders.o1.status, "COMPLETED");
});
