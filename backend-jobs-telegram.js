const TelegramBot = require("node-telegram-bot-api");
const config = require("./config.js");
const prisma = require("./backend-db.js");
const { approveDeposit } = require("./backend-lib-wallet.js");
const { getTelegramSettings, setSetting } = require("./backend-lib-app-settings.js");

// Bot Telegram yang tertanam di server web (jalan satu proses dengan website) dan dikendalikan dari
// Owner Panel > Bot Telegram. Pengaturan diperiksa tiap 15 detik dan langsung diterapkan saat panel menyimpan.
// Matikan dengan ENABLE_BOT=false bila bot dijalankan terpisah (npm run bot). Jangan dua-duanya sekaligus.
let bot = null, running = null, cfg = { adminIds: [], welcomeText: "" }, me = null;
const rp = n => "Rp" + Number(n).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const isAdmin = msg => cfg.adminIds.includes(String(msg.from.id));
const userOf = msg => prisma.user.findUnique({ where: { telegramId: String(msg.from.id) } });
const reply = (msg, text) => bot.sendMessage(msg.chat.id, text);
const safe = fn => async (msg, match) => { try { await fn(msg, match); } catch (e) { console.error(e); reply(msg, "Terjadi kesalahan. Coba lagi nanti."); } };

function register(b) {
  const on = (re, fn) => b.onText(re, safe(fn));
  const ui = require("./backend-jobs-telegram-ui.js").register(b, () => cfg); // /start, /menu, menu tombol, order, deposit, Owner Menu
  on(/^\/help/, msg => reply(msg,
    "/menu - buka menu utama\n/link KODE - tautkan akun website\n/saldo - cek saldo\n/pesanan - 5 pesanan terakhir\n/layanan - kategori tersedia\n/status - status bot" +
    (isAdmin(msg) ? "\n\nAdmin:\n/ringkasan\n/deposit - deposit pending\n/approve ID_DEPOSIT" : "")));
  on(/^\/status/, msg => reply(msg, "PROJECT SUNTIK: bot aktif."));
  on(/^\/link\s+(\w{6,16})/, async (msg, m) => {
    const u = await prisma.user.findFirst({ where: { telegramLinkCode: m[1].toUpperCase(), telegramLinkExpiry: { gt: new Date() } } });
    if (!u) return reply(msg, "Kode tidak valid atau kedaluwarsa.");
    await prisma.user.update({ where: { id: u.id }, data: { telegramId: String(msg.from.id), telegramLinkCode: null, telegramLinkExpiry: null } });
    await reply(msg, `Akun ${u.email} berhasil ditautkan.`);
    ui.sendHome(msg.chat.id, msg.from).catch(() => {});
  });
  on(/^\/saldo/, async msg => {
    const u = await userOf(msg); if (!u) return reply(msg, "Akun belum ditautkan. Gunakan /link KODE.");
    reply(msg, `Saldo: ${rp(u.balance)}`);
  });
  on(/^\/pesanan/, async msg => {
    const u = await userOf(msg); if (!u) return reply(msg, "Akun belum ditautkan. Gunakan /link KODE.");
    const orders = await prisma.order.findMany({ where: { userId: u.id }, include: { service: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5 });
    reply(msg, orders.length ? orders.map(o => `#${o.id.slice(-6)} ${o.service.name}\n${o.quantity} - ${rp(o.charge)} - ${o.status}`).join("\n\n") : "Belum ada pesanan.");
  });
  on(/^\/layanan/, async msg => {
    const cats = await prisma.category.findMany({ where: { isActive: true, services: { some: { isActive: true, noDropVerified: true } } }, orderBy: { sortOrder: "asc" } });
    reply(msg, cats.length ? "Kategori (semua No Drop):\n" + cats.map(c => `- ${c.name}`).join("\n") + `\n\nPesan lewat ${config.publicBaseUrl}` : "Katalog belum tersedia.");
  });
  on(/^\/ringkasan/, async msg => {
    if (!isAdmin(msg)) return reply(msg, "Akses ditolak. Perintah ini khusus admin.");
    const [users, pending, deposits, tickets] = await Promise.all([prisma.user.count(), prisma.order.count({ where: { status: "PENDING" } }),
      prisma.deposit.count({ where: { status: "PENDING" } }), prisma.ticket.count({ where: { status: { not: "CLOSED" } } })]);
    reply(msg, `Member: ${users}\nOrder pending: ${pending}\nDeposit pending: ${deposits}\nTiket terbuka: ${tickets}`);
  });
  on(/^\/deposit/, async msg => {
    if (!isAdmin(msg)) return reply(msg, "Akses ditolak. Perintah ini khusus admin.");
    const list = await prisma.deposit.findMany({ where: { status: "PENDING" }, include: { user: { select: { email: true } } }, orderBy: { createdAt: "asc" }, take: 10 });
    reply(msg, list.length ? list.map(d => `${d.id}\n${d.user.email} - ${rp(d.amount)} (${d.method})`).join("\n\n") + "\n\n/approve ID" : "Tidak ada deposit pending.");
  });
  on(/^\/approve\s+(\S+)/, async (msg, m) => {
    if (!isAdmin(msg)) return reply(msg, "Akses ditolak. Perintah ini khusus admin.");
    try { const { deposit } = await approveDeposit(m[1], null); reply(msg, `Deposit disetujui: ${rp(deposit.amount)}`); }
    catch (e) { reply(msg, `Gagal: ${e.message}`); }
  });
  b.on("polling_error", err => console.error("Telegram polling error:", err.message));
}

async function stop() { if (bot) { const b = bot; bot = null; running = null; me = null; await b.stopPolling().catch(() => {}); } }
async function start(token) {
  const b = new TelegramBot(token, { polling: true });
  me = await b.getMe();            // gagal bila token salah -> ditangkap oleh tick()
  register(b); bot = b; running = token;
  console.log(`PROJECT SUNTIK Telegram bot aktif sebagai @${me.username}.`);
}
let mode = "embedded", timer = null, busy = false;
async function heartbeat(error = "") {
  await setSetting("telegram_status", { running: !!bot, username: me?.username || "", lastSeen: new Date().toISOString(), error, mode }).catch(() => {});
}
async function tick(force = false) {
  if (busy) return; busy = true; let error = "";
  try {
    const s = await getTelegramSettings();
    cfg = { adminIds: s.adminIds, welcomeText: s.welcomeText };
    if (!s.enabled || !s.token) await stop();
    else if (force || running !== s.token) { await stop(); await start(s.token); }
  } catch (e) {
    await stop();
    error = e.message === "PAYMENT_SECRET_DECRYPT_FAILED" ? "Token tidak bisa dibaca (JWT_SECRET berubah?). Isi ulang token." : "Gagal menjalankan bot: " + String(e.message).slice(0, 120);
    console.error(error);
  }
  await heartbeat(error); busy = false;
}
// Dipanggil server web / bot/index.js. Aman dipanggil berkali-kali.
function startManager(opts = {}) { if (timer) return; mode = opts.mode || "embedded"; tick(); timer = setInterval(tick, 15_000); timer.unref?.(); }
// Terapkan pengaturan sekarang juga (dipakai saat Owner menyimpan / menekan Mulai ulang). No-op bila manager tidak jalan di proses ini.
async function refresh(force = false) { if (timer) await tick(force); }
async function shutdown() { clearInterval(timer); timer = null; await stop(); await setSetting("telegram_status", { running: false, lastSeen: new Date().toISOString(), mode }).catch(() => {}); }
module.exports = { startManager, refresh, shutdown, isRunning: () => !!bot };
