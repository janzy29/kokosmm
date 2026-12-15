const test = require("node:test");
const assert = require("node:assert/strict");
process.env.DATABASE_URL = "postgresql://x"; process.env.JWT_SECRET = "x".repeat(40); process.env.GATEWAY_WEBHOOK_SECRET = "whsec";
const Module = require("node:module"); const origLoad = Module._load;
Module._load = function (req, ...a) { return req === "dotenv" ? { config() {} } : origLoad.call(this, req, ...a); };

function setup() {
  const crypto = require("node:crypto"); const sha = k => crypto.createHash("sha256").update(k).digest("hex");
  const KEY = "sk_" + "a".repeat(48);
  const db = { users: { u1: { id: "u1", isActive: true, balance: 100000, apiKeyHash: sha(KEY), name: "Budi", email: "b@x.id", referralCode: "REF1", telegramId: "9" }, u2: { id: "u2", isActive: true, balance: 0, apiKeyHash: sha("sk_" + "b".repeat(48)) } },
    services: [{ id: "s1", code: 101, name: "IG No Drop", category: "Instagram", pricePer1000: 28500, minQuantity: 100, maxQuantity: 10000, isActive: true, noDropVerified: true },
               { id: "s2", code: 102, name: "Hidden", category: "X", pricePer1000: 1, minQuantity: 1, maxQuantity: 10, isActive: true, noDropVerified: false }],
    orders: [], ledger: [], deposits: [], tickets: [] };
  const tx = {
    user: { findUnique: async ({ where }) => db.users[where.id], update: async ({ where, data }) => { if (data.balance?.decrement) db.users[where.id].balance -= data.balance.decrement; } },
    order: { create: async ({ data }) => { const o = { id: "o" + (db.orders.length + 1), code: 5000 + db.orders.length, status: "PENDING", remains: null, ...data }; db.orders.push(o); return o; } },
    ledgerEntry: { create: async ({ data }) => { db.ledger.push(data); } }
  };
  const exportsDb = {
    user: { findUnique: async ({ where }) => where.apiKeyHash ? (Object.values(db.users).find(u => u.apiKeyHash === where.apiKeyHash) || null) : db.users[where.id], update: tx.user.update },
    service: { findMany: async ({ where }) => db.services.filter(s => s.isActive === where.isActive && s.noDropVerified === where.noDropVerified && (!where.category || s.category === where.category)),
               findFirst: async ({ where }) => db.services.find(s => (where.code ? s.code === where.code : s.id === where.id) && s.isActive && s.noDropVerified) || null },
    order: { findUnique: async ({ where }) => db.orders.find(o => o.idempotencyKey === where.idempotencyKey) || null,
             findMany: async ({ where, take = 100, skip = 0 }) => db.orders.filter(o => o.userId === where.userId && (!where.code || where.code.in.includes(o.code)) && (!where.status || where.status.in.includes(o.status)))
               .slice(skip, skip + take).map(o => ({ ...o, service: { code: 101, name: "IG No Drop" } })), create: tx.order.create },
    category: { findMany: async () => [{ name: "Instagram" }] },
    deposit: { findUnique: async ({ where }) => db.deposits.find(d => d.idempotencyKey === where.idempotencyKey) || null,
               count: async () => db.deposits.filter(d => d.status === "PENDING").length,
               create: async ({ data }) => { const d = { id: "dp" + (db.deposits.length + 1), status: "PENDING", paidAt: null, ...data }; db.deposits.push(d); return d; },
               findFirst: async ({ where }) => db.deposits.find(d => d.id === where.id && d.userId === where.userId) || null },
    ticket: { count: async () => db.tickets.length, create: async ({ data }) => { const t = { id: "tk" + (db.tickets.length + 1), updatedAt: new Date(), status: "OPEN", ...data }; db.tickets.push(t); return t; },
              findMany: async () => db.tickets },
    ledgerEntry: tx.ledgerEntry, $transaction: async fn => fn(tx)
  };
  const d = require.resolve("./backend-db"); require.cache[d] = { id: d, filename: d, loaded: true, exports: exportsDb };
  for (const m of ["lib/orders", "lib/deposits", "lib/apiv2"]) delete require.cache[require.resolve("./backend-" + m)];
  return { db, KEY, api: require("./backend-lib-apiv2.js") };
}

test("key salah / kosong ditolak 401", async () => {
  const { api } = setup();
  for (const key of [undefined, "", "pendek", "sk_" + "z".repeat(48)]) await assert.rejects(() => api.handle({ key, action: "balance" }), e => e.status === 401);
});
test("services hanya yang No Drop terverifikasi", async () => {
  const { api, KEY } = setup(); const r = await api.handle({ key: KEY, action: "services" });
  assert.equal(r.length, 1); assert.equal(r[0].service, 101); assert.equal(r[0].rate, "28500.00"); assert.equal(r[0].no_drop, true);
});
test("add: saldo dipotong, order tercatat, kode dikembalikan", async () => {
  const { api, KEY, db } = setup();
  const r = await api.handle({ key: KEY, action: "add", service: "101", link: "https://instagram.com/x", quantity: "1000" });
  assert.equal(r.order, 5000); assert.equal(db.users.u1.balance, 100000 - 28500); assert.equal(db.ledger.length, 1);
});
test("add: saldo kurang / jumlah di luar batas / layanan tak ada / link jelek", async () => {
  const { api, KEY } = setup();
  await assert.rejects(() => api.handle({ key: "sk_" + "b".repeat(48), action: "add", service: 101, link: "https://a.b/x", quantity: 1000 }), e => e.message === "INSUFFICIENT_BALANCE");
  await assert.rejects(() => api.handle({ key: KEY, action: "add", service: 101, link: "https://a.b/x", quantity: 5 }), e => e.message === "QUANTITY_OUT_OF_RANGE");
  await assert.rejects(() => api.handle({ key: KEY, action: "add", service: 102, link: "https://a.b/x", quantity: 5 }), e => e.message === "SERVICE_NOT_FOUND");
  await assert.rejects(() => api.handle({ key: KEY, action: "add", service: 101, link: "javascript:alert(1)", quantity: 1000 }), e => e.message === "INVALID_LINK");
});
test("add dengan idempotency_key yang sama tidak memotong saldo dua kali", async () => {
  const { api, KEY, db } = setup();
  const a = await api.handle({ key: KEY, action: "add", service: 101, link: "https://a.b/x", quantity: 1000, idempotency_key: "abc" });
  const b = await api.handle({ key: KEY, action: "add", service: 101, link: "https://a.b/x", quantity: 1000, idempotency_key: "abc" });
  assert.equal(a.order, b.order); assert.equal(db.users.u1.balance, 100000 - 28500); assert.equal(db.orders.length, 1);
});
test("status: satu, banyak, dan hanya milik sendiri", async () => {
  const { api, KEY, db } = setup();
  await api.handle({ key: KEY, action: "add", service: 101, link: "https://a.b/x", quantity: 1000 });
  db.orders[0].status = "PARTIAL"; db.orders[0].remains = 200;
  const one = await api.handle({ key: KEY, action: "status", order: 5000 });
  assert.deepEqual([one.status, one.remains, one.charge], ["Partial", 200, "28500.00"]);
  const many = await api.handle({ key: KEY, action: "status", orders: "5000,9999" });
  assert.equal(many[5000].status, "Partial"); assert.equal(many[9999].error, "Incorrect order ID");
  await assert.rejects(() => api.handle({ key: "sk_" + "b".repeat(48), action: "status", order: 5000 }), e => e.status === 404);
});
test("balance dan action tak dikenal", async () => {
  const { api, KEY } = setup();
  assert.deepEqual(await api.handle({ key: KEY, action: "balance" }), { balance: "100000.00", currency: "IDR" });
  await assert.rejects(() => api.handle({ key: KEY, action: "hack" }), e => e.status === 400);
});
test("idempotency key milik user lain tidak bocor", async () => {
  const { api, KEY, db } = setup();
  db.orders.push({ id: "ox", code: 1, userId: "u2", idempotencyKey: "same-key-1234567890" });
  const { createOrder } = require("./backend-lib-orders.js");
  await assert.rejects(() => createOrder({ user: { id: "u1" }, serviceCode: 101, targetUrl: "https://a.b", quantity: 1000, idempotencyKey: "same-key-1234567890" }), e => e.status === 409);
});

test("categories, profile, history (filter status), services per kategori", async () => {
  const { api, KEY, db } = setup();
  assert.deepEqual(await api.handle({ key: KEY, action: "categories" }), [{ category: "Instagram" }]);
  const pr = await api.handle({ key: KEY, action: "profile" });
  assert.deepEqual([pr.name, pr.balance, pr.referral_code, pr.telegram_linked], ["Budi", "100000.00", "REF1", true]);
  await api.handle({ key: KEY, action: "add", service: 101, link: "https://a.b/x", quantity: 1000 });
  db.orders[0].status = "COMPLETED";
  assert.equal((await api.handle({ key: KEY, action: "history" })).length, 1);
  assert.equal((await api.handle({ key: KEY, action: "history", status: "Completed" }))[0].status, "Completed");
  assert.equal((await api.handle({ key: KEY, action: "history", status: "pending" })).length, 0);
  await assert.rejects(() => api.handle({ key: KEY, action: "history", status: "bogus" }), e => e.status === 400);
  assert.equal((await api.handle({ key: KEY, action: "services", category: "Telegram" })).length, 0);
});
test("deposit via API: manual, otomatis (kode unik), validasi, idempotent, status", async () => {
  const { api, KEY } = setup();
  const m = await api.handle({ key: KEY, action: "deposit", amount: 50000, method: "manual", idempotency_key: "d1" });
  assert.equal(m.status, "PENDING"); assert.equal(m.amount, "50000.00");
  const again = await api.handle({ key: KEY, action: "deposit", amount: 50000, method: "manual", idempotency_key: "d1" });
  assert.equal(again.deposit, m.deposit);
  const a = await api.handle({ key: KEY, action: "deposit", amount: 50000, method: "auto" });
  assert.ok(Number(a.amount) > 50000 && Number(a.amount) <= 51000); assert.match(a.payment_ref, /^DEP-/); assert.ok(a.expires_at);
  await assert.rejects(() => api.handle({ key: KEY, action: "deposit", amount: 100, method: "manual" }), e => e.message === "AMOUNT_BELOW_MINIMUM");
  await assert.rejects(() => api.handle({ key: KEY, action: "deposit", amount: 50000, method: "crypto" }), e => e.message === "INVALID_METHOD");
  assert.equal((await api.handle({ key: KEY, action: "deposit_status", deposit: m.deposit })).status, "PENDING");
  await assert.rejects(() => api.handle({ key: KEY, action: "deposit_status", deposit: "nope" }), e => e.status === 404);
});
test("tiket via API: buat, validasi, daftar", async () => {
  const { api, KEY } = setup();
  const t = await api.handle({ key: KEY, action: "ticket_create", subject: "Order lambat", message: "tolong cek order 5000" });
  assert.ok(t.ticket);
  await assert.rejects(() => api.handle({ key: KEY, action: "ticket_create", subject: "x", message: "y" }), e => e.message === "INVALID_TICKET");
  assert.equal((await api.handle({ key: KEY, action: "ticket_list" }))[0].subject, "Order lambat");
});
