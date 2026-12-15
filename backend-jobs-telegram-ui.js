// Tampilan bot Telegram (menu tombol inline) mengikuti desain NUMERO: Dashboard, Order, Cek Status,
// Riwayat, Deposit, Profil, Panduan, dan Owner Menu. Semua aksi memakai jalur backend yang sama dengan website.
const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const config = require("./config.js");
const { createOrder, validLink } = require("./backend-lib-orders.js");
const { createDeposit } = require("./backend-lib-deposits.js");
const { approveDeposit } = require("./backend-lib-wallet.js");
const { getPaymentSettings, getSetting } = require("./backend-lib-app-settings.js");
const { notifyUser } = require("./backend-lib-notify.js");
const { startBroadcast } = require("./backend-lib-broadcast.js");

// ---------- Helper tampilan ----------
const esc = s => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const rp = n => "Rp" + Number(n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const num = n => Number(n || 0).toLocaleString("id-ID");
const dt = d => new Date(d).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" });
const btn = (text, data) => ({ text, callback_data: data });
const LINE = "━━━━━━━━━━━━━━━━";
const title = (t, sub) => `<b>${t}</b>\n<code>AUTO ORDER PROJECT SUNTIK • ${sub}</code>\n${LINE}`;
const card = (rows, heading) => (heading ? `<b>${heading}</b>\n` : "") + rows.map(([l, v]) => `▸ <b>${l}</b> : ${v}`).join("\n");
const STATUS = { PENDING: "⏳ Menunggu", PROCESSING: "🔄 Diproses", COMPLETED: "✅ Selesai", PARTIAL: "🟠 Sebagian", CANCELED: "❌ Dibatalkan", FAILED: "❌ Gagal" };
const ERR = {
  INSUFFICIENT_BALANCE: "Saldo tidak cukup. Silakan deposit.", QUANTITY_OUT_OF_RANGE: "Jumlah di luar batas layanan.", INVALID_LINK: "Link target tidak valid.",
  SERVICE_NOT_FOUND: "Layanan tidak ditemukan / tidak aktif.", AMOUNT_BELOW_MINIMUM: "Nominal di bawah minimum deposit.", AMOUNT_ABOVE_MAXIMUM: "Nominal di atas maksimum deposit.",
  MANUAL_DEPOSIT_DISABLED: "Deposit manual sedang nonaktif.", AUTO_DEPOSIT_NOT_CONFIGURED: "Deposit otomatis belum aktif.", TOO_MANY_PENDING_DEPOSITS: "Terlalu banyak deposit pending (maks 5).",
  INVALID_AMOUNT: "Nominal tidak valid.", DEPOSIT_NOT_PENDING: "Deposit sudah diproses.", DEPOSIT_NOT_FOUND: "Deposit tidak ditemukan.", BROADCAST_RUNNING: "Broadcast sebelumnya masih berjalan."
};
const errText = e => ERR[e.message] || (String(e.message).startsWith("PAKASIR_CREATE_FAILED") ? "Gagal membuat pembayaran otomatis. Coba lagi atau pilih metode manual." : "Terjadi kesalahan. Coba lagi nanti.");
const kb = rows => ({ inline_keyboard: rows });
const httpsUrl = u => /^https:\/\/[^\s/]+/i.test(String(u || ""));

// ---------- Sesi percakapan (menunggu input teks) ----------
const sessions = new Map();
const SESSION_TTL = 10 * 60_000;
const setSession = (id, data) => sessions.set(String(id), { ...data, at: Date.now() });
const getSession = id => { const s = sessions.get(String(id)); if (s && Date.now() - s.at > SESSION_TTL) { sessions.delete(String(id)); return null; } return s || null; };
const clearSession = id => sessions.delete(String(id));

async function show(b, chatId, messageId, text, keys) {
  const opts = { parse_mode: "HTML", disable_web_page_preview: true, reply_markup: keys };
  if (messageId) {
    try { return await b.editMessageText(text, { ...opts, chat_id: chatId, message_id: messageId }); }
    catch (e) { if (/not modified/i.test(String(e.message))) return null; }
  }
  return b.sendMessage(chatId, text, opts);
}

function register(b, getCfg) {
  const adminIds = () => getCfg().adminIds || [];
  const userOf = from => prisma.user.findUnique({ where: { telegramId: String(from.id) } });
  const roles = (from, user) => {
    const byId = adminIds().includes(String(from.id));
    return { owner: byId || user?.role === "OWNER", staff: byId || ["OWNER", "ADMIN"].includes(user?.role) };
  };

  // ----- Layar utama -----
  async function homeScreen(from, user) {
    const { staff } = roles(from, user);
    if (!user) {
      const rows = [[btn("📚 PANDUAN", "guide")]];
      if (httpsUrl(config.publicBaseUrl)) rows.unshift([{ text: "🌐 BUKA WEBSITE", url: config.publicBaseUrl }]);
      if (staff) rows.push([btn("👑 OWNER MENU", "admin")]);
      return { text: `${title("💎 AUTO ORDER PROJECT SUNTIK", "SELAMAT DATANG")}\n${esc(getCfg().welcomeText) || "Semua layanan <b>NO DROP / PERMANEN</b>."}\n\n🔗 <b>Tautkan akun dulu</b>\nBuka website › Akun › Hubungkan Telegram, lalu kirim <code>/link KODE</code> di sini.`, keys: kb(rows) };
    }
    const cnt = st => prisma.order.count({ where: { userId: user.id, status: { in: st } } });
    const [run, ok, bad, members] = await Promise.all([cnt(["PENDING", "PROCESSING"]), cnt(["COMPLETED", "PARTIAL"]), cnt(["CANCELED", "FAILED"]), prisma.user.count()]);
    const uname = from.username ? "@" + esc(from.username) : esc(user.name);
    const intro = getCfg().welcomeText ? esc(getCfg().welcomeText) : "⚡ Pilih layanan, masukkan target, lalu pantau pesanan dari bot.";
    const text = `${title("💎 AUTO ORDER PROJECT SUNTIK", "DASHBOARD")}\nHalo, <b>${uname}</b> 👋\n${intro}\n\n` + card([
      ["USERNAME", uname], ["ID TELE", `<code>${from.id}</code>`], ["SALDO", `<b>${rp(user.balance)}</b>`],
      ["PESANAN BERJALAN", num(run)], ["PESANAN SUKSES", num(ok)], ["PESANAN GAGAL", num(bad)], ["TOTAL MEMBER", num(members)]], "📊 RINGKASAN AKUN");
    const rows = [[btn("🛒 ORDER LAYANAN NO DROP 🛒", "order")], [btn("🔎 CEK STATUS", "check"), btn("📦 RIWAYAT ORDER", "hist:0")],
      [btn("💳 DEPOSIT SALDO", "deposit"), btn("👤 PROFIL", "profile")], [btn("📚 PANDUAN", "guide")]];
    if (staff) rows.push([btn("👑 OWNER MENU", "admin")]);
    return { text, keys: kb(rows) };
  }
  async function sendHome(chatId, from, messageId) {
    const user = await userOf(from); const s = await homeScreen(from, user);
    return show(b, chatId, messageId, s.text, s.keys);
  }

  // ----- Order -----
  const liveWhere = { isActive: true, noDropVerified: true };
  const categories = async () => (await prisma.service.groupBy({ by: ["category"], where: liveWhere, _count: { _all: true } })).sort((a, c) => a.category.localeCompare(c.category));
  const PAGE = 6;
  async function orderCategories() {
    const cats = await categories();
    if (!cats.length) return { text: `${title("🛒 ORDER LAYANAN", "KATALOG")}\nKatalog belum tersedia.`, keys: kb([[btn("🏠 MENU UTAMA", "home")]]) };
    const rows = []; cats.forEach((c, i) => { const bt = btn(`${c.category} (${c._count._all})`, `oc:${i}:0`); i % 2 ? rows[rows.length - 1].push(bt) : rows.push([bt]); });
    rows.push([btn("🏠 MENU UTAMA", "home")]);
    return { text: `${title("🛒 ORDER LAYANAN", "PILIH KATEGORI")}\nSemua layanan di katalog sudah lolos filter <b>No Drop / Permanen</b>.\nPilih kategori:`, keys: kb(rows) };
  }
  async function orderServices(ci, page) {
    const cats = await categories(); const cat = cats[ci]; if (!cat) return orderCategories();
    const total = cat._count._all, pages = Math.max(1, Math.ceil(total / PAGE)); page = Math.min(Math.max(page, 0), pages - 1);
    const list = await prisma.service.findMany({ where: { ...liveWhere, category: cat.category }, orderBy: { code: "asc" }, skip: page * PAGE, take: PAGE });
    const body = list.map(s => `<b>${esc(s.name.slice(0, 70))}</b>\n   <code>ID ${s.code}</code> • <b>${rp(s.pricePer1000)}</b>/1.000 • Min ${num(s.minQuantity)} • Max ${num(s.maxQuantity)}`).join("\n\n");
    const rows = list.map(s => [btn(`Pilih ID ${s.code} — ${s.name}`.slice(0, 60), `os:${s.code}:${ci}`)]);
    const nav = []; if (page > 0) nav.push(btn("⬅️", `oc:${ci}:${page - 1}`)); nav.push(btn(`${page + 1}/${pages}`, "noop")); if (page < pages - 1) nav.push(btn("➡️", `oc:${ci}:${page + 1}`));
    rows.push(nav, [btn("⬅️ KATEGORI", "order"), btn("🏠 MENU UTAMA", "home")]);
    return { text: `${title(`🛒 ${esc(cat.category).toUpperCase()}`, "DAFTAR LAYANAN")}\n${body}`, keys: kb(rows) };
  }
  async function serviceDetail(code, ci) {
    const s = await prisma.service.findFirst({ where: { code, ...liveWhere } });
    if (!s) return { text: "Layanan tidak ditemukan / tidak aktif.", keys: kb([[btn("⬅️ KATEGORI", "order")]]) };
    return { text: `${title("🧩 DETAIL LAYANAN", `ID ${s.code}`)}\n` + card([["NAMA", esc(s.name)], ["KATEGORI", esc(s.category)], ["HARGA", `<b>${rp(s.pricePer1000)}</b> / 1.000`], ["MINIMUM", num(s.minQuantity)], ["MAKSIMUM", num(s.maxQuantity)], ["JAMINAN", "✅ No Drop / Permanen"]]) + (s.description ? `\n\n${esc(s.description.slice(0, 400))}` : ""),
      keys: kb([[btn("🛒 PESAN SEKARANG", `ob:${s.code}`)], [btn("⬅️ KEMBALI", `oc:${ci}:0`), btn("🏠 MENU UTAMA", "home")]]) };
  }
  const cancelRow = [btn("❌ BATAL", "home")];

  // ----- Order detail / riwayat -----
  function orderDetail(o) {
    return `${title("🔎 STATUS PESANAN", `#${o.code}`)}\n` + card([["LAYANAN", esc(o.service.name.slice(0, 80))], ["TARGET", `<code>${esc(o.targetUrl.slice(0, 120))}</code>`], ["JUMLAH", num(o.quantity)], ["BIAYA", rp(o.charge)],
      ["STATUS", STATUS[o.status] || o.status], ...(o.remains != null ? [["SISA", num(o.remains)]] : []), ["DIBUAT", dt(o.createdAt)]]) + (o.errorMessage ? `\n\n⚠️ ${esc(o.errorMessage.slice(0, 200))}` : "");
  }
  async function history(user, page) {
    const total = await prisma.order.count({ where: { userId: user.id } }), pages = Math.max(1, Math.ceil(total / 5)); page = Math.min(Math.max(page, 0), pages - 1);
    const list = await prisma.order.findMany({ where: { userId: user.id }, include: { service: { select: { name: true } } }, orderBy: { createdAt: "desc" }, skip: page * 5, take: 5 });
    const body = list.length ? list.map(o => `<b>#${o.code}</b> ${STATUS[o.status] || o.status}\n${esc(o.service.name.slice(0, 50))}\n${num(o.quantity)} • ${rp(o.charge)} • ${dt(o.createdAt)}`).join("\n\n") : "Belum ada pesanan.";
    const rows = []; if (list.length) rows.push(list.map(o => btn(`🔎 #${o.code}`, `st:${o.code}`)));
    const nav = []; if (page > 0) nav.push(btn("⬅️", `hist:${page - 1}`)); nav.push(btn(`${page + 1}/${pages}`, "noop")); if (page < pages - 1) nav.push(btn("➡️", `hist:${page + 1}`));
    rows.push(nav, [btn("🏠 MENU UTAMA", "home")]);
    return { text: `${title("📦 RIWAYAT ORDER", `TOTAL ${num(total)}`)}\n${body}`, keys: kb(rows) };
  }

  // ----- Deposit -----
  async function depositScreen() {
    const p = await getPaymentSettings();
    if (!p.manualEnabled && !p.autoEnabled) return { text: `${title("💳 DEPOSIT SALDO", "NONAKTIF")}\nDeposit sedang dinonaktifkan. Hubungi admin.`, keys: kb([[btn("🏠 MENU UTAMA", "home")]]) };
    const amounts = [10000, 25000, 50000, 100000, 250000, 500000].filter(a => a >= p.depositMin && a <= p.depositMax);
    const rows = []; amounts.forEach((a, i) => { const bt = btn(rp(a), `dp:${a}`); i % 3 ? rows[rows.length - 1].push(bt) : rows.push([bt]); });
    rows.push([btn("✏️ NOMINAL LAIN", "dpc")], [btn("🏠 MENU UTAMA", "home")]);
    return { text: `${title("💳 DEPOSIT SALDO", "PILIH NOMINAL")}\n` + card([["MINIMUM", rp(p.depositMin)], ["MAKSIMUM", rp(p.depositMax)], ["METODE", [p.manualEnabled && "Manual (konfirmasi admin)", p.autoEnabled && "Otomatis (Pakasir)"].filter(Boolean).join(" • ")]]) + "\n\nPilih nominal atau ketik nominal sendiri:", keys: kb(rows) };
  }
  async function chooseMethod(amount) {
    const p = await getPaymentSettings(); const rows = [];
    if (p.manualEnabled) rows.push([btn("🏦 MANUAL (TRANSFER)", `dm:MANUAL:${amount}`)]);
    if (p.autoEnabled) rows.push([btn("⚡ OTOMATIS (QRIS)", `dm:AUTO:${amount}`)]);
    rows.push([btn("⬅️ UBAH NOMINAL", "deposit")]);
    return { text: `${title("💳 DEPOSIT SALDO", "PILIH METODE")}\nNominal: <b>${rp(amount)}</b>\nPilih metode pembayaran:`, keys: kb(rows), single: rows.length === 2 ? (p.manualEnabled ? "MANUAL" : "AUTO") : null };
  }
  async function makeDeposit(user, amount, method) {
    const { deposit } = await createDeposit({ user, amount, method, note: "Via Telegram", idempotencyKey: `tg-dep-${user.id}-${crypto.randomUUID()}` });
    const rows = [];
    let body;
    if (method === "AUTO") {
      if (httpsUrl(deposit.paymentUrl)) rows.push([{ text: "💳 BAYAR SEKARANG", url: deposit.paymentUrl }]);
      body = card([["ID DEPOSIT", `<code>${deposit.id}</code>`], ["NOMINAL", rp(deposit.amount)], ["TOTAL BAYAR", `<b>${rp(deposit.paymentTotal ?? deposit.amount)}</b>`], ["BERLAKU S/D", deposit.expiresAt ? dt(deposit.expiresAt) : "-"]]) +
        `\n\nSaldo masuk <b>otomatis</b> setelah pembayaran terkonfirmasi.${httpsUrl(deposit.paymentUrl) ? "" : `\nLink bayar: ${esc(deposit.paymentUrl || "-")}`}`;
    } else {
      const p = await getPaymentSettings();
      body = card([["ID DEPOSIT", `<code>${deposit.id}</code>`], ["NOMINAL", `<b>${rp(deposit.amount)}</b>`], ["STATUS", "⏳ Menunggu konfirmasi admin"]]) + `\n\n<b>Instruksi pembayaran</b>\n${esc(p.instructions)}\n\nSetelah transfer, admin akan memverifikasi dan saldo masuk.`;
    }
    rows.push([btn("👤 PROFIL", "profile"), btn("🏠 MENU UTAMA", "home")]);
    return { text: `${title("✅ DEPOSIT DIBUAT", method === "AUTO" ? "OTOMATIS" : "MANUAL")}\n${body}`, keys: kb(rows) };
  }

  const guideScreen = () => ({ text: `${title("📚 PANDUAN", "CARA PAKAI")}\n<b>1.</b> Tautkan akun: website › Akun › Hubungkan Telegram, kirim <code>/link KODE</code>.\n<b>2.</b> <b>Deposit</b> saldo lewat menu 💳 DEPOSIT SALDO.\n<b>3.</b> <b>Order</b>: pilih kategori › layanan › kirim link target › jumlah › konfirmasi.\n<b>4.</b> Pantau lewat 🔎 CEK STATUS atau 📦 RIWAYAT ORDER.\n\n✅ Semua layanan No Drop / Permanen (klaim provider).\n⚠️ Target harus publik dan link benar. Pesanan yang sudah diproses tidak bisa dibatalkan; refund otomatis bila gagal/partial.\nButuh bantuan? Buat tiket di website.`, keys: kb([[btn("🏠 MENU UTAMA", "home")]]) });

  // ----- Owner Menu -----
  const ownerBack = [btn("⬅️ OWNER MENU", "admin"), btn("🏠 MENU UTAMA", "home")];
  async function adminScreen() {
    const [users, orders, pendingOrders, pendingDeposits, openTickets, live, total, rev] = await Promise.all([prisma.user.count(), prisma.order.count(), prisma.order.count({ where: { status: "PENDING" } }),
      prisma.deposit.count({ where: { status: "PENDING" } }), prisma.ticket.count({ where: { status: { not: "CLOSED" } } }), prisma.service.count({ where: liveWhere }), prisma.service.count(),
      prisma.order.aggregate({ where: { status: { in: ["PROCESSING", "COMPLETED", "PARTIAL"] } }, _sum: { charge: true } })]);
    return { text: `${title("👑 OWNER DASHBOARD", "PUSAT KONTROL")}\n` + card([["MEMBER", num(users)], ["TOTAL ORDER", num(orders)], ["ORDER PENDING", num(pendingOrders)], ["DEPOSIT PENDING", num(pendingDeposits)], ["TIKET TERBUKA", num(openTickets)], ["LAYANAN LIVE", `${num(live)} / ${num(total)}`], ["OMZET ORDER", `<b>${rp(rev._sum.charge || 0)}</b>`]]),
      keys: kb([[btn("📊 STATISTIK", "own:stats"), btn("👥 MEMBER", "own:users")], [btn(`📥 DEPOSIT PENDING (${pendingDeposits})`, "own:dep")], [btn("🧾 TRANSAKSI", "own:tx"), btn("🧩 LAYANAN", "own:svc")],
        [btn("📣 BROADCAST", "own:bc"), btn("🤖 STATUS BOT", "own:bot")], [btn("🔄 REFRESH", "admin"), btn("🏠 MENU UTAMA", "home")]]) };
  }
  async function ownerView(key) {
    if (key === "stats") {
      const g = await prisma.order.groupBy({ by: ["status"], _count: { _all: true }, _sum: { charge: true } });
      const dep = await prisma.deposit.aggregate({ where: { status: "PAID" }, _sum: { amount: true }, _count: { _all: true } });
      return { text: `${title("📊 STATISTIK", "RINGKAS")}\n` + card(g.map(x => [STATUS[x.status] || x.status, `${num(x._count._all)} • ${rp(x._sum.charge || 0)}`]), "ORDER PER STATUS") + "\n\n" + card([["DEPOSIT SUKSES", `${num(dep._count._all)} • ${rp(dep._sum.amount || 0)}`]], "DEPOSIT"), keys: kb([ownerBack]) };
    }
    if (key === "users") {
      const [total, active, linked, latest] = await Promise.all([prisma.user.count(), prisma.user.count({ where: { isActive: true } }), prisma.user.count({ where: { telegramId: { not: null } } }), prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 5 })]);
      return { text: `${title("👥 MEMBER", "RINGKAS")}\n` + card([["TOTAL", num(total)], ["AKTIF", num(active)], ["TERHUBUNG TELEGRAM", num(linked)]]) + "\n\n<b>5 member terbaru</b>\n" + latest.map(u => `• ${esc(u.name)} — ${esc(u.email)} (${rp(u.balance)})`).join("\n") + "\n\nKelola blokir/saldo/role di Owner Panel website.", keys: kb([ownerBack]) };
    }
    if (key === "tx") {
      const list = await prisma.ledgerEntry.findMany({ orderBy: { createdAt: "desc" }, take: 10, include: { user: { select: { email: true } } } });
      return { text: `${title("🧾 TRANSAKSI", "10 TERAKHIR")}\n` + (list.length ? list.map(x => `${dt(x.createdAt)} • <b>${x.type}</b> ${rp(x.amount)}\n   ${esc(x.user.email)} — ${esc(x.description.slice(0, 50))}`).join("\n") : "Belum ada transaksi."), keys: kb([ownerBack]) };
    }
    if (key === "svc") {
      const all = await prisma.service.groupBy({ by: ["category"], _count: { _all: true } }), live = await prisma.service.groupBy({ by: ["category"], where: liveWhere, _count: { _all: true } });
      const lm = Object.fromEntries(live.map(x => [x.category, x._count._all]));
      return { text: `${title("🧩 LAYANAN", "PER KATEGORI")}\n` + (all.map(x => `• <b>${esc(x.category)}</b>: ${num(lm[x.category] || 0)} live / ${num(x._count._all)}`).join("\n") || "Belum ada layanan.") + "\n\nSync provider &amp; atur harga di Owner Panel website.", keys: kb([ownerBack]) };
    }
    if (key === "bot") {
      const st = await getSetting("telegram_status", {}), linked = await prisma.user.count({ where: { telegramId: { not: null } } });
      return { text: `${title("🤖 STATUS BOT", "TERHUBUNG WEB")}\n` + card([["STATUS", "🟢 Online"], ["BOT", st.username ? "@" + esc(st.username) : "-"], ["MODE", st.mode === "standalone" ? "Proses terpisah" : "Tertanam di server web"], ["ADMIN TERDAFTAR", num(adminIds().length)], ["MEMBER TERHUBUNG", num(linked)]]) + "\n\nToken, admin, dan teks sambutan diatur di Owner Panel › Bot Telegram.", keys: kb([ownerBack]) };
    }
  }
  async function pendingDeposits() {
    const list = await prisma.deposit.findMany({ where: { status: "PENDING" }, include: { user: { select: { email: true } } }, orderBy: { createdAt: "asc" }, take: 8 });
    const rows = list.map(d => [btn(`✅ ${rp(d.amount)}`, `own:da:${d.id}`), btn("❌ TOLAK", `own:dr:${d.id}`)]);
    rows.push([btn("🔄 REFRESH", "own:dep")], ownerBack);
    return { text: `${title("📥 DEPOSIT PENDING", `${list.length} MENUNGGU`)}\n` + (list.length ? list.map(d => `<b>${rp(d.amount)}</b> • ${d.method}\n${esc(d.user.email)} • ${dt(d.createdAt)}\n<code>${d.id}</code>`).join("\n\n") : "Tidak ada deposit pending."), keys: kb(rows) };
  }

  // ---------- Router tombol ----------
  b.on("callback_query", async q => {
    const chatId = q.message?.chat.id, mid = q.message?.message_id, data = q.data || "", from = q.from;
    const answer = (text, alert = false) => b.answerCallbackQuery(q.id, text ? { text, show_alert: alert } : {}).catch(() => {});
    if (!chatId) return answer();
    try {
      if (data === "noop") return answer();
      const user = await userOf(from); const r = roles(from, user);
      const go = async (s, a) => { await answer(a); return show(b, chatId, mid, s.text, s.keys); };
      if (data === "home") { clearSession(from.id); return go(await homeScreen(from, user)); }
      if (data === "guide") return go(guideScreen());
      if (data.startsWith("own:") || data === "admin") {
        if (!r.staff) return answer("⛔ Akses khusus admin/owner.", true);
        if (data === "admin") { clearSession(from.id); return go(await adminScreen()); }
        const [, key, id] = data.split(":");
        if (key === "dep") return go(await pendingDeposits());
        if (key === "da") {
          try { const { deposit, user: u } = await approveDeposit(id, user?.id ?? null); notifyUser(u, `Deposit ${rp(deposit.amount)} disetujui. Saldo masuk.`); await answer("✅ Deposit disetujui"); }
          catch (e) { await answer(errText(e), true); }
          const s = await pendingDeposits(); return show(b, chatId, mid, s.text, s.keys);
        }
        if (key === "dr") {
          const x = await prisma.deposit.updateMany({ where: { id, status: "PENDING" }, data: { status: "REJECTED", approvedById: user?.id ?? null } });
          await answer(x.count ? "❌ Deposit ditolak" : "Deposit sudah diproses", !x.count);
          const s = await pendingDeposits(); return show(b, chatId, mid, s.text, s.keys);
        }
        if (key === "bc") {
          if (!r.owner) return answer("⛔ Broadcast khusus owner.", true);
          setSession(from.id, { step: "broadcast_text" });
          return go({ text: `${title("📣 BROADCAST", "TULIS PESAN")}\nKirim teks pengumuman (maks 1000 karakter). Dikirim ke semua member yang menautkan Telegram.`, keys: kb([[btn("❌ BATAL", "admin")]]) });
        }
        if (key === "bcok") {
          if (!r.owner) return answer("⛔ Broadcast khusus owner.", true);
          const s = getSession(from.id); if (!s || s.step !== "broadcast_confirm") return answer("Sesi berakhir. Ulangi dari Owner Menu.", true);
          clearSession(from.id);
          try { const { queued } = await startBroadcast(s.text); return go({ text: `${title("📣 BROADCAST", "DIMULAI")}\nPesan dikirim bertahap ke <b>${num(queued)}</b> member.`, keys: kb([ownerBack]) }); }
          catch (e) { return go({ text: `❌ ${errText(e)}`, keys: kb([ownerBack]) }); }
        }
        const v = await ownerView(key); if (v) return go(v);
        return answer();
      }
      // Menu member: wajib akun tertaut
      if (!user) return answer("Tautkan akun dulu: kirim /link KODE.", true);
      if (!user.isActive) return answer("Akun dinonaktifkan.", true);
      if (data === "profile") return go({ text: `${title("👤 PROFIL MEMBER", "ACCOUNT OVERVIEW")}\n` + card([["NAMA", esc(user.name)], ["EMAIL", esc(user.email)], ["TELEGRAM ID", `<code>${from.id}</code>`], ["SALDO", `<b>${rp(user.balance)}</b>`], ["TOTAL ORDER", num(await prisma.order.count({ where: { userId: user.id } }))], ["TERDAFTAR", dt(user.createdAt)]]), keys: kb([[btn("💰 TOP UP SALDO", "deposit")], [btn("🏠 MENU UTAMA", "home")]]) });
      if (data === "order") return go(await orderCategories());
      let m;
      if ((m = data.match(/^oc:(\d+):(\d+)$/))) return go(await orderServices(+m[1], +m[2]));
      if ((m = data.match(/^os:(\d+):(\d+)$/))) return go(await serviceDetail(+m[1], +m[2]));
      if ((m = data.match(/^ob:(\d+)$/))) {
        const s = await prisma.service.findFirst({ where: { code: +m[1], ...liveWhere } }); if (!s) return answer("Layanan tidak tersedia.", true);
        setSession(from.id, { step: "order_target", code: s.code });
        return go({ text: `${title("🛒 BUAT PESANAN", "LANGKAH 1/3")}\n<b>${esc(s.name)}</b>\n\nKirim <b>link target</b> (http/https). Pastikan akun/postingan <b>publik</b>.`, keys: kb([cancelRow]) });
      }
      if ((m = data.match(/^ok:(\w+)$/))) {
        const s = getSession(from.id); if (!s || s.step !== "order_confirm" || s.token !== m[1]) return answer("Sesi berakhir. Ulangi pesanan dari menu.", true);
        clearSession(from.id); await answer("Memproses...");
        try {
          const { order, replayed } = await createOrder({ user, serviceCode: s.code, targetUrl: s.target, quantity: s.qty, idempotencyKey: `tg-${s.token}` });
          return show(b, chatId, mid, `${title(replayed ? "ℹ️ PESANAN SUDAH ADA" : "✅ PESANAN DIBUAT", `#${order.code}`)}\n` + card([["KODE ORDER", `<b>#${order.code}</b>`], ["JUMLAH", num(order.quantity)], ["BIAYA", rp(order.charge)], ["STATUS", STATUS[order.status]]]) + "\n\nPesanan diproses otomatis. Anda akan diberi tahu bila ada perubahan status.",
            kb([[btn("🔎 CEK STATUS", `st:${order.code}`), btn("📦 RIWAYAT", "hist:0")], [btn("🏠 MENU UTAMA", "home")]]));
        } catch (e) {
          return show(b, chatId, mid, `${title("❌ PESANAN GAGAL", "TIDAK DIPROSES")}\n${errText(e)}`, kb([[btn("💳 DEPOSIT", "deposit"), btn("🏠 MENU UTAMA", "home")]]));
        }
      }
      if (data === "check") { setSession(from.id, { step: "check_code" }); return go({ text: `${title("🔎 CEK STATUS", "MASUKKAN KODE")}\nKirim <b>kode order</b> (angka), contoh <code>5000</code>.`, keys: kb([cancelRow]) }); }
      if ((m = data.match(/^st:(\d+)$/))) {
        const o = await prisma.order.findFirst({ where: { code: +m[1], userId: user.id }, include: { service: { select: { name: true } } } });
        return go({ text: o ? orderDetail(o) : "Order tidak ditemukan.", keys: kb([[btn("📦 RIWAYAT", "hist:0"), btn("🏠 MENU UTAMA", "home")]]) });
      }
      if ((m = data.match(/^hist:(\d+)$/))) return go(await history(user, +m[1]));
      if (data === "deposit") return go(await depositScreen());
      if (data === "dpc") { setSession(from.id, { step: "deposit_amount" }); return go({ text: `${title("💳 DEPOSIT SALDO", "NOMINAL LAIN")}\nKetik nominal dalam Rupiah (angka saja), contoh <code>75000</code>.`, keys: kb([[btn("⬅️ KEMBALI", "deposit")]]) }); }
      if ((m = data.match(/^dp:(\d+)$/))) {
        const s = await chooseMethod(+m[1]);
        if (s.single) { await answer("Membuat deposit..."); try { const d = await makeDeposit(user, +m[1], s.single); return show(b, chatId, mid, d.text, d.keys); } catch (e) { return show(b, chatId, mid, `❌ ${errText(e)}`, kb([[btn("⬅️ KEMBALI", "deposit")]])); } }
        return go(s);
      }
      if ((m = data.match(/^dm:(MANUAL|AUTO):(\d+)$/))) {
        await answer("Membuat deposit...");
        try { const d = await makeDeposit(user, +m[2], m[1]); return show(b, chatId, mid, d.text, d.keys); } catch (e) { return show(b, chatId, mid, `❌ ${errText(e)}`, kb([[btn("⬅️ KEMBALI", "deposit")]])); }
      }
      return answer();
    } catch (e) { console.error("callback error:", e); answer("Terjadi kesalahan. Coba lagi.", true); }
  });

  // ---------- Input teks sesi ----------
  b.on("message", async msg => {
    if (!msg.text || msg.text.startsWith("/") || !msg.from) return;
    const s = getSession(msg.from.id); if (!s) return;
    const chatId = msg.chat.id, text = msg.text.trim();
    const say = (t, keys) => b.sendMessage(chatId, t, { parse_mode: "HTML", disable_web_page_preview: true, reply_markup: keys });
    try {
      const user = await userOf(msg.from); const r = roles(msg.from, user);
      if (s.step === "broadcast_text") {
        if (!r.owner) return clearSession(msg.from.id);
        if (text.length < 3 || text.length > 1000) return say("Teks 3–1000 karakter. Kirim ulang.");
        setSession(msg.from.id, { step: "broadcast_confirm", text });
        return say(`${title("📣 BROADCAST", "KONFIRMASI")}\n${esc(text)}\n\nKirim ke semua member yang menautkan Telegram?`, kb([[btn("✅ KIRIM", "own:bcok"), btn("❌ BATAL", "admin")]]));
      }
      if (!user) return;
      if (s.step === "order_target") {
        if (!validLink(text)) return say("❌ Link tidak valid. Kirim URL lengkap diawali http:// atau https://.", kb([cancelRow]));
        const sv = await prisma.service.findFirst({ where: { code: s.code, ...liveWhere } }); if (!sv) { clearSession(msg.from.id); return say("Layanan tidak tersedia."); }
        setSession(msg.from.id, { step: "order_qty", code: s.code, target: text });
        return say(`${title("🛒 BUAT PESANAN", "LANGKAH 2/3")}\nTarget: <code>${esc(text.slice(0, 120))}</code>\n\nKirim <b>jumlah</b> (${num(sv.minQuantity)} – ${num(sv.maxQuantity)}).`, kb([cancelRow]));
      }
      if (s.step === "order_qty") {
        const qty = Number(text.replace(/[.,\s]/g, "")); const sv = await prisma.service.findFirst({ where: { code: s.code, ...liveWhere } });
        if (!sv) { clearSession(msg.from.id); return say("Layanan tidak tersedia."); }
        if (!Number.isInteger(qty) || qty < sv.minQuantity || qty > sv.maxQuantity) return say(`❌ Jumlah harus ${num(sv.minQuantity)} – ${num(sv.maxQuantity)}.`, kb([cancelRow]));
        const charge = Math.ceil(Number(sv.pricePer1000) * qty / 1000 * 100) / 100, token = crypto.randomBytes(6).toString("hex");
        setSession(msg.from.id, { step: "order_confirm", code: s.code, target: s.target, qty, token });
        return say(`${title("🛒 KONFIRMASI PESANAN", "LANGKAH 3/3")}\n` + card([["LAYANAN", esc(sv.name)], ["TARGET", `<code>${esc(s.target.slice(0, 120))}</code>`], ["JUMLAH", num(qty)], ["TOTAL", `<b>${rp(charge)}</b>`], ["SALDO", rp(user.balance)]]) + (Number(user.balance) < charge ? "\n\n⚠️ Saldo belum cukup. Lakukan deposit dulu." : ""),
          kb([[btn("✅ KONFIRMASI", `ok:${token}`)], [btn("💳 DEPOSIT", "deposit"), btn("❌ BATAL", "home")]]));
      }
      if (s.step === "check_code") {
        clearSession(msg.from.id); const code = Number(text.replace(/\D/g, ""));
        const o = Number.isInteger(code) && code > 0 ? await prisma.order.findFirst({ where: { code, userId: user.id }, include: { service: { select: { name: true } } } }) : null;
        return say(o ? orderDetail(o) : "❌ Order tidak ditemukan.", kb([[btn("🔎 CEK LAGI", "check"), btn("🏠 MENU UTAMA", "home")]]));
      }
      if (s.step === "deposit_amount") {
        const amount = Number(text.replace(/[.,\s]|rp/gi, ""));
        if (!Number.isInteger(amount) || amount <= 0) return say("❌ Nominal tidak valid. Ketik angka saja.", kb([[btn("⬅️ KEMBALI", "deposit")]]));
        clearSession(msg.from.id);
        const p = await getPaymentSettings();
        if (amount < p.depositMin || amount > p.depositMax) return say(`❌ Nominal harus ${rp(p.depositMin)} – ${rp(p.depositMax)}.`, kb([[btn("⬅️ KEMBALI", "deposit")]]));
        const c = await chooseMethod(amount);
        if (c.single) { try { const d = await makeDeposit(user, amount, c.single); return say(d.text, d.keys); } catch (e) { return say(`❌ ${errText(e)}`, kb([[btn("⬅️ KEMBALI", "deposit")]])); } }
        return say(c.text, c.keys);
      }
    } catch (e) { console.error("session error:", e); say("Terjadi kesalahan. Coba lagi nanti."); }
  });

  b.onText(/^\/(start|menu)\b/, msg => { clearSession(msg.from.id); sendHome(msg.chat.id, msg.from).catch(e => console.error(e)); });
  return { sendHome };
}
module.exports = { register };
