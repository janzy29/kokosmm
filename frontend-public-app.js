"use strict";
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = n => "Rp" + Number(n || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const dt = d => new Date(d).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });
const TOKEN_KEY = "project_suntik_token";
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const S = { token: sessionStorage.getItem(TOKEN_KEY), user: null, services: [], keys: {}, favs: lsGet("suntik_favs", []), contact: {} };
$("#year").textContent = new Date().getFullYear();
const refParam = new URLSearchParams(location.search).get("ref");
if (refParam) sessionStorage.setItem("suntik_ref", refParam);

async function api(path, opts = {}) {
  const res = await fetch("/api" + path, { method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(S.token ? { Authorization: "Bearer " + S.token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  let data = {}; try { data = await res.json(); } catch {}
  if (res.status === 401 && S.token) logout(true);
  if (!res.ok) throw new Error(errText(data));
  return data;
}
const ERR = { INVALID_CREDENTIALS: "Email atau password salah.", EMAIL_ALREADY_REGISTERED: "Email sudah terdaftar.", INSUFFICIENT_BALANCE: "Saldo tidak cukup. Silakan deposit.",
  QUANTITY_OUT_OF_RANGE: "Jumlah di luar batas layanan.", AUTH_REQUIRED: "Silakan masuk dulu.", NODROP_NOT_VERIFIED: "Layanan belum terverifikasi No Drop.",
  AMOUNT_BELOW_MINIMUM: "Nominal di bawah minimum deposit.", AUTO_DEPOSIT_NOT_CONFIGURED: "Deposit otomatis belum aktif.", VALIDATION_ERROR: "Data tidak valid, periksa isian.",
  DEPOSIT_NOT_PENDING: "Deposit sudah diproses.", TOO_MANY_PENDING_DEPOSITS: "Terlalu banyak deposit pending.", OWNER_ONLY: "Khusus owner.", WRONG_PASSWORD: "Password lama salah.", INVALID_LINK: "Link target tidak valid.", INVALID_AMOUNT: "Nominal tidak valid.", IDEMPOTENCY_KEY_IN_USE: "Kunci permintaan sudah dipakai.", SERVICE_NOT_FOUND: "Layanan tidak ditemukan.", TELEGRAM_TOKEN_FORMAT: "Format token bot salah (contoh 123456789:AA...).", TELEGRAM_TOKEN_REQUIRED: "Token bot wajib diisi untuk mengaktifkan bot.", TELEGRAM_TOKEN_REJECTED: "Token ditolak Telegram. Periksa token dari @BotFather.", TELEGRAM_NOT_ENABLED: "Aktifkan bot dulu sebelum broadcast.", BROADCAST_RUNNING: "Broadcast sebelumnya masih berjalan." };
const errText = d => ERR[d.error] || d.error || "Terjadi kesalahan.";
const setMsg = (el, t, kind = "") => { el.textContent = t; el.className = "msg " + kind; if (t && (kind === "ok" || kind === "err")) toast(t, kind); };
const key = name => (S.keys[name] ||= crypto.randomUUID());

// ---------- Ikon, toast, tema ----------
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  cart: '<circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/>',
  clip: '<path d="M9 3h6a1 1 0 0 1 1 1v2H8V4a1 1 0 0 1 1-1z"/><path d="M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><path d="M8 12h8M8 16h5"/>',
  wallet: '<rect x="2" y="6" width="20" height="14" rx="3"/><path d="M2 10h20M16 15h2"/>',
  receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  swap: '<path d="M17 3l4 4-4 4M3 11V9a2 2 0 0 1 2-2h16M7 21l-4-4 4-4M21 13v2a2 2 0 0 1-2 2H3"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21l1.2-6.9-5-4.9 6.9-1z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M22 21a6 6 0 0 0-4-5.6"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
  code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', plus: '<path d="M12 5v14M5 12h14"/>'
};
const ico = (n, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ""}</svg>`;
const PLAT = { Instagram: ["#e1306c", "IG"], TikTok: ["#111827", "TT"], Telegram: ["#229ed9", "TG"], YouTube: ["#ff0000", "YT"], Facebook: ["#1877f2", "FB"], "Twitter / X": ["#0f1419", "X"], Shopee: ["#ee4d2d", "SP"], Spotify: ["#1db954", "SF"], Lainnya: ["#2563eb", "+"] };
const pbadge = c => { const [col, t] = PLAT[c] || PLAT.Lainnya; return `<span class="pf" style="--c:${col}">${t}</span>`; };
function toast(text, kind = "ok") {
  const box = $("#toasts"); if (!box) return; const el = document.createElement("div"); el.className = "toast " + kind;
  el.innerHTML = ico(kind === "ok" ? "check" : "info") + `<span>${esc(text)}</span>`; box.appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 3200);
}
const themeNow = () => document.documentElement.dataset.theme === "dark" ? "dark" : "light";
function toggleTheme() { const t = themeNow() === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; lsSet("suntik_theme", t); try { localStorage.setItem("suntik_theme", t); } catch {} renderNav(); }
const themeBtn = () => `<button class="icon-btn" id="theme" aria-label="Ganti tema">${ico(themeNow() === "dark" ? "sun" : "moon")}</button>`;

const isStaff = () => S.user && ["ADMIN", "OWNER"].includes(S.user.role);
const shortId = id => id.slice(-6).toUpperCase();
const sid = s => (s.code != null ? s.code : shortId(s.id));
const st = s => `<span class="st ${esc(s)}">${esc(s)}</span>`;
const table = (heads, rows) => `<div class="tbl-wrap"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.join("") : `<tr><td colspan="${heads.length}" class="empty">Belum ada data.</td></tr>`}</tbody></table></div>`;

function logout(silent) { S.token = null; S.user = null; sessionStorage.removeItem(TOKEN_KEY); renderNav(); if (!silent) location.hash = "#/"; route(); }
async function loadMe() { if (!S.token) return; try { S.user = (await api("/me")).user; } catch { S.user = null; } }

// ---------- Navigasi (sidebar saat login, navbar saat tamu) ----------
const MENU = [["MENU", [["dashboard", "Dasbor", "grid"], ["order", "Buat Pesanan", "cart"], ["orders", "Riwayat Pemesanan", "clip"], ["deposit", "Deposit", "wallet"], ["deposits", "Riwayat Deposit", "receipt"], ["tickets", "Tiket", "chat"], ["layanan", "Layanan", "list"], ["api", "Dokumentasi API", "code"]]],
  ["AKUN", [["account", "Pengaturan", "cog"], ["ledger", "Mutasi Saldo", "swap"]]]];
const curPath = () => (location.hash.replace(/^#/, "") || "/").split("?")[0];
function renderNav() {
  document.body.classList.toggle("shell", !!S.user); document.body.classList.toggle("guest", !S.user);
  const cur = curPath();
  if (S.user) {
    const groups = MENU.map(([g, items]) => [g, items.slice()]);
    if (isStaff()) groups.push(["ADMIN", [["owner", "Owner Panel", "star"]]]);
    $("#side-menu").innerHTML = groups.map(([g, items]) => `<div class="mg">${g}</div>` + items.map(([k, t, i]) =>
      `<a class="mi ${cur === "/" + k ? "active" : ""}" href="#/${k}">${ico(i)}<span>${t}</span></a>`).join("")).join("") + `<div class="side-foot">© ${new Date().getFullYear()} PROJECT SUNTIK</div>`;
    $("#top-right").innerHTML = `<span class="pill bal">${ico("wallet")}${rp(S.user.balance)}</span>${themeBtn()}<button class="btn sm" id="logout" aria-label="Keluar">${ico("logout")}<span class="lbl">Keluar</span></button><span class="avatar" title="${esc(S.user.email)}">${esc((S.user.name || "?")[0].toUpperCase())}</span>`;
    $("#logout").onclick = () => logout();
    const dock = [["dashboard", "Dasbor", "grid"], ["order", "Pesan", "cart"], ["orders", "Riwayat", "clip"], ["deposit", "Deposit", "wallet"]];
    $("#dock").innerHTML = dock.map(([k, t, i]) => `<a href="#/${k}" class="${cur === "/" + k ? "active" : ""}">${ico(i)}<span>${t}</span></a>`).join("") + `<button id="dock-menu">${ico("menu")}<span>Menu</span></button>`;
    $("#dock-menu").onclick = () => document.body.classList.toggle("side-open");
  } else {
    const links = [["#/", "Utama"], ["#/layanan", "Layanan"], ["#/api", "API"], ["#/kontak", "Kontak"]];
    $("#guest-nav").innerHTML = links.map(([h, t]) => `<a href="${h}" class="${"#" + cur === h || (h === "#/" && cur === "/") ? "active" : ""}">${t}</a>`).join("");
    $("#top-right").innerHTML = `${themeBtn()}<button class="btn sm" id="open-auth">Masuk</button><button class="btn primary sm" id="open-reg">Register</button>`;
    $("#open-auth").onclick = () => openAuth("login"); $("#open-reg").onclick = () => openAuth("register");
  }
}
$("#burger").innerHTML = ico("menu");
$("#burger").onclick = () => document.body.classList.toggle("side-open");
document.addEventListener("click", e => { if (e.target.closest("#theme")) toggleTheme(); });
$("#side-scrim").onclick = () => document.body.classList.remove("side-open");
$("#side-menu").onclick = e => { if (e.target.closest("a")) document.body.classList.remove("side-open"); };

// ---------- Auth ----------
document.addEventListener("click", e => { if (e.target.matches("[data-close]")) e.target.closest("dialog").close(); });
document.addEventListener("click", e => {
  const eye = e.target.closest("[data-eye]"); if (eye) { const i = eye.parentElement.querySelector("input"); i.type = i.type === "password" ? "text" : "password"; eye.classList.toggle("on", i.type === "text"); return; }
  const go = e.target.closest("#auth-dialog [data-go]"); if (go) { e.preventDefault(); document.querySelector(`#auth-dialog [data-tab="${go.dataset.go}"]`).click(); }
});
function openAuth(tab) { $("#auth-dialog").showModal(); document.querySelector(`#auth-dialog [data-tab="${tab}"]`).click(); setTimeout(() => { const i = document.querySelector(`#${tab}-form input`); if (i) i.focus(); }, 30); }
document.querySelectorAll("#auth-dialog .tabs button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll("#auth-dialog .tabs button").forEach(x => x.classList.toggle("active", x === b));
  $("#login-form").hidden = b.dataset.tab !== "login"; $("#register-form").hidden = b.dataset.tab !== "register";
}));
$("#register-form").elements.referralCode.value = sessionStorage.getItem("suntik_ref") || "";
async function doLogin(email, password) {
  const r = await api("/auth/login", { method: "POST", body: { email, password } });
  S.token = r.token; sessionStorage.setItem(TOKEN_KEY, r.token); S.user = r.user; await loadMe();
  if (curPath() === "/") location.hash = "#/dashboard";
}
$("#login-form").addEventListener("submit", async e => {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), m = $("#auth-message"); setMsg(m, "Memeriksa akun...");
  try { await doLogin(f.email, f.password); $("#auth-dialog").close(); setMsg(m, ""); route(); } catch (err) { setMsg(m, err.message, "err"); }
});
$("#register-form").addEventListener("submit", async e => {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), m = $("#auth-message"); if (!f.referralCode) delete f.referralCode; setMsg(m, "Membuat akun...");
  try { await api("/auth/register", { method: "POST", body: f }); await doLogin(f.email, f.password); $("#auth-dialog").close(); setMsg(m, ""); route(); } catch (err) { setMsg(m, err.message, "err"); }
});

// ---------- Router ----------
const PUBLIC = ["/", "/layanan", "/api", "/kontak", "/ketentuan", "/status", "/nodrop"];
const VIEWS = { "/": landing, "/dashboard": dashboard, "/order": order, "/orders": orders, "/deposit": deposit, "/deposits": depositHistory, "/tickets": tickets,
  "/layanan": layanan, "/api": apiDocs, "/account": account, "/ledger": ledger, "/owner": owner, "/kontak": kontak, "/ketentuan": info, "/status": info, "/nodrop": info };
async function route() {
  const path = curPath(); renderNav();
  if (S.user && path === "/") { location.hash = "#/dashboard"; return; }
  if (!PUBLIC.includes(path) && !S.user) { $("#view").innerHTML = `<div class="empty"><p>Masuk untuk melanjutkan.</p><button class="btn primary" id="need-login">Masuk / Daftar</button></div>`; $("#need-login").onclick = () => openAuth("login"); return; }
  if (path === "/owner" && !isStaff()) { $("#view").innerHTML = `<div class="empty">Akses khusus admin/owner.</div>`; return; }
  $("#view").innerHTML = `<div class="skel"></div><div class="skel s2"></div><div class="skel s3"></div>`;
  try { await (VIEWS[path] || landing)(); } catch (err) { $("#view").innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- Landing (susunan mengikuti pola situs SMM panel populer) ----------
const FAQ = [
  ["Apa itu PROJECT SUNTIK?", "Platform layanan social media marketing dengan katalog yang hanya berisi layanan No Drop / Permanen. Cocok untuk pemilik akun maupun reseller."],
  ["Bagaimana cara mendaftar? Apakah ada biaya?", "Klik Register, isi nama, email, dan password. Pendaftaran gratis."],
  ["Bagaimana cara membuat pesanan?", "Masuk ke akun, pilih layanan di halaman Layanan, isi link target dan jumlah, lalu klik Pesan. Saldo dipotong otomatis dan pesanan diproses."],
  ["Bagaimana cara deposit / isi saldo?", "Buka menu Deposit, pilih manual (transfer + konfirmasi admin) atau otomatis (kode unik), lalu ikuti instruksi pembayaran."],
  ["Apa maksud layanan No Drop?", "Layanan yang dinyatakan penyedianya tidak berkurang setelah selesai. Kami hanya menampilkan layanan yang menyebut jaminan ini. Lihat penjelasan lengkap di footer."]
];
async function landing() {
  const st = await fetch("/api/stats").then(r => r.json()).catch(() => ({ users: 0, orders: 0, services: 0 }));
  const n = v => Number(v || 0).toLocaleString("id-ID");
  $("#view").innerHTML = `
  <section class="lp-hero"><div><span class="badge">✔ SEMUA LAYANAN NO DROP / PERMANEN</span>
    <h1>Pusat SMM Panel Indonesia <span class="grad">Tanpa Drop</span></h1>
    <p>Followers, Likes, Views, Subscribe untuk Instagram, TikTok, Telegram, YouTube, Facebook, dan lainnya. Order otomatis 24 jam.</p>
    <div class="row"><button class="btn primary" id="h-login">Masuk</button><button class="btn" id="h-reg">Register</button></div></div>
    <div class="lp-art" aria-hidden="true"><div class="orb o1"></div><div class="orb o2"></div>
      <div class="fcard f1"><span class="pf" style="--c:#e1306c">IG</span><div><b>Followers</b><small>No Drop ✔</small></div></div>
      <div class="fcard f2"><span class="pf" style="--c:#229ed9">TG</span><div><b>Members</b><small>Permanen ✔</small></div></div>
      <div class="fcard f3"><span class="pf" style="--c:#111827">TT</span><div><b>Likes</b><small>Selesai 8 mnt</small></div></div>
      <div class="fcard f4">${ico("shield")}<div><b>100% No Drop</b><small>Disaring otomatis</small></div></div></div></section>
  <div class="plats">${["Instagram", "TikTok", "Telegram", "YouTube", "Facebook"].map(n => `<span class="plat">${pbadge(n)}${n}</span>`).join("")}</div>
  <section class="stats lp-stats"><div class="stat"><span class="si">${ico("users")}</span><b data-count="${Number(st.users) || 0}">0</b><span>Pengguna Aktif</span></div><div class="stat"><span class="si">${ico("bolt")}</span><b data-count="${Number(st.orders) || 0}">0</b><span>Pesanan Dikerjakan</span></div><div class="stat"><span class="si">${ico("shield")}</span><b data-count="${Number(st.services) || 0}">0</b><span>Layanan No Drop</span></div></section>
  <section><h2 style="text-align:center">Cara Kerja</h2><div class="how steps">
    <div class="card step"><span class="num">1</span><h3>Daftar & Masuk</h3><p class="muted">Buat akun gratis dalam hitungan detik.</p></div>
    <div class="card step"><span class="num">2</span><h3>Isi Saldo</h3><p class="muted">Deposit manual atau otomatis, saldo masuk cepat.</p></div>
    <div class="card step"><span class="num">3</span><h3>Pesan & Pantau</h3><p class="muted">Pilih layanan No Drop, kirim link, pantau statusnya.</p></div></div></section>
  <section class="lp-about card"><div><h2>PROJECT SUNTIK</h2><p class="muted">Platform bisnis yang menyediakan layanan social media marketing. Bergabung sebagai pengguna atau reseller dan jual jasa penambah Followers, Likes, Views, Comment, Subscribe untuk platform terpopuler.</p>
    <a class="btn primary" href="#/kontak">Kontak Kami</a></div></section>
  <section><h2 style="text-align:center">Kenapa Harus PROJECT SUNTIK?</h2><div class="how">
    <div class="card"><h3>Layanan Berkualitas</h3><p class="muted">Filter otomatis memastikan hanya layanan No Drop / Permanen yang masuk katalog.</p></div>
    <div class="card"><h3>Pelayanan Bantuan</h3><p class="muted">Tiket bantuan dan bot Telegram siap membantu bila ada kendala pesanan.</p></div>
    <div class="card"><h3>Order & Deposit Otomatis</h3><p class="muted">Pesanan diproses otomatis, refund otomatis bila gagal, deposit manual maupun otomatis.</p></div></div></section>
  <section class="cta-band"><div><h2>Mulai pesan layanan No Drop hari ini</h2><p>Daftar gratis, isi saldo, lalu pesanan diproses otomatis 24 jam.</p></div><div class="row"><button class="btn" id="c-reg">Daftar Gratis</button><button class="btn ghost" id="c-login">Masuk</button></div></section>
  <section class="lp-faq"><h2 style="text-align:center">Pertanyaan Umum</h2>${FAQ.map(([q, a]) => `<details class="card"><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join("")}</section>
  <section class="lp-links"><a href="#/kontak">Kontak</a><a href="#/ketentuan">Ketentuan Layanan</a><a href="#/status">Penjelasan Status</a><a href="#/nodrop">Penjelasan Layanan No Drop</a></section>`;
  $("#h-login").onclick = () => openAuth("login"); $("#h-reg").onclick = () => openAuth("register"); $("#c-reg").onclick = () => openAuth("register"); $("#c-login").onclick = () => openAuth("login"); countUp();
}
async function kontak() {
  const st = await fetch("/api/stats").then(r => r.json()).catch(() => ({ contact: {} })); const c = st.contact || {};
  $("#view").innerHTML = `<h2 class="pt">Kontak</h2><div class="cols"><div class="card stack sm"><b>Hubungi Kami</b>
    ${c.whatsapp ? `<span>WhatsApp: ${esc(c.whatsapp)}</span>` : ""}${c.telegram ? `<span>Telegram: ${esc(c.telegram)}</span>` : ""}
    ${!c.whatsapp && !c.telegram ? `<span class="muted">Kontak belum diatur (isi CONTACT_WHATSAPP / CONTACT_TELEGRAM di .env).</span>` : ""}
    <span class="muted">Atau buat tiket bantuan setelah masuk.</span></div></div>`;
}
const PAGES = {
  "/ketentuan": ["Ketentuan Layanan", ["Pesanan yang sudah diproses tidak dapat dibatalkan oleh pelanggan.", "Pastikan target berstatus publik (tidak private) dan link benar sebelum memesan.", "Jangan membuat lebih dari satu pesanan untuk target yang sama sebelum pesanan sebelumnya selesai.", "Saldo yang sudah masuk tidak dapat ditarik kembali; refund otomatis hanya untuk pesanan gagal/partial.", "Pengguna bertanggung jawab atas kepatuhan terhadap aturan platform sosial media terkait."]],
  "/status": ["Penjelasan Status", ["PENDING: pesanan diterima, menunggu diproses.", "PROCESSING: sedang dikerjakan provider.", "COMPLETED: selesai.", "PARTIAL: sebagian selesai, sisa dikembalikan ke saldo.", "CANCELED / FAILED: gagal atau dibatalkan, saldo dikembalikan otomatis."]],
  "/nodrop": ["Penjelasan Layanan No Drop", ["No Drop / Permanen berarti penyedia layanan menyatakan jumlah tidak berkurang setelah pesanan selesai.", "Katalog kami disaring otomatis: layanan tanpa pernyataan No Drop, atau yang menyebut drop, tidak ditampilkan.", "Jaminan bersumber dari provider; bila terjadi masalah, buat tiket bantuan dengan ID pesanan."]]
};
function info() { const path = location.hash.replace(/^#/, ""); const [t, items] = PAGES[path] || ["", []];
  $("#view").innerHTML = `<h2 class="pt">${esc(t)}</h2><div class="card"><ul class="muted" style="line-height:2">${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>`; }

// ---------- Tiket ----------
async function tickets() {
  const { tickets } = await api("/tickets");
  $("#view").innerHTML = `<h2 class="pt">Tiket Bantuan</h2><div class="cols"><form class="card stack" id="tk-form"><b>Buat tiket baru</b>
    <input name="subject" placeholder="Subjek" required minlength="3" maxlength="120"><textarea name="body" rows="4" placeholder="Jelaskan masalah Anda (sertakan ID pesanan)" required></textarea>
    <button class="btn primary">Kirim</button><p class="msg" id="tk-msg"></p></form><div class="card stack sm" id="tk-list">${tickets.length ? tickets.map(t =>
      `<a class="row between" href="#/tickets" data-t="${esc(t.id)}"><span>${esc(t.subject)}</span>${st(t.status)}</a>`).join("") : `<span class="muted">Belum ada tiket.</span>`}</div></div><div id="tk-thread"></div>`;
  $("#tk-form").onsubmit = async e => { e.preventDefault(); const f = e.target.elements;
    try { await api("/tickets", { method: "POST", body: { subject: f.subject.value, body: f.body.value } }); tickets_reload(); } catch (err) { setMsg($("#tk-msg"), err.message, "err"); } };
  $("#tk-list").onclick = e => { const a = e.target.closest("[data-t]"); if (a) { e.preventDefault(); openThread(a.dataset.t, false); } };
}
const tickets_reload = () => tickets();
async function openThread(id, staff) {
  const { ticket } = await api((staff ? "/admin" : "") + "/tickets/" + id);
  const box = $(staff ? "#ow-thread" : "#tk-thread");
  box.innerHTML = `<div class="card" style="margin-top:16px"><b>${esc(ticket.subject)}</b> ${st(ticket.status)}<div class="thread">${ticket.messages.map(m =>
    `<div class="bubble ${m.isStaff ? "staff" : ""}">${esc(m.body)}<div class="muted">${m.isStaff ? "Admin" : "Pelanggan"} · ${dt(m.createdAt)}</div></div>`).join("")}</div>
    ${ticket.status === "CLOSED" ? "" : `<form class="row" id="reply-form"><input name="body" placeholder="Balas..." required style="flex:1"><button class="btn primary sm">Kirim</button>${staff ? `<button type="button" class="btn sm danger" id="tk-close">Tutup</button>` : ""}</form>`}</div>`;
  $("#reply-form")?.addEventListener("submit", async e => { e.preventDefault();
    await api((staff ? "/admin" : "") + `/tickets/${id}/reply`, { method: "POST", body: { body: e.target.elements.body.value } }).catch(er => alert(er.message)); openThread(id, staff); });
  $("#tk-close")?.addEventListener("click", async () => { await api(`/admin/tickets/${id}/close`, { method: "POST" }); ownerTab("tickets"); });
}



// ---------- Dokumentasi API (untuk bot & reseller) ----------
const API_ACTIONS = [
  { a: "balance", d: "Cek saldo akun.", p: [], ex: {}, r: '{\n  "balance": "125000.00",\n  "currency": "IDR"\n}' },
  { a: "services", d: "Daftar layanan aktif. Semua layanan sudah lolos filter No Drop. Pakai nilai `service` sebagai kode saat memesan.", p: [["category", "opsional", "Filter berdasarkan nama kategori"]], ex: { category: "Instagram" },
    r: '[\n  {\n    "service": 101,\n    "name": "Instagram Followers [No Drop]",\n    "type": "Default",\n    "category": "Instagram",\n    "rate": "28500.00",\n    "min": 100,\n    "max": 10000,\n    "refill": false,\n    "cancel": false,\n    "no_drop": true\n  }\n]' },
  { a: "categories", d: "Daftar kategori yang punya layanan aktif.", p: [], ex: {}, r: '[\n  { "category": "Instagram" },\n  { "category": "Telegram" }\n]' },
  { a: "add", d: "Buat pesanan. Saldo dipotong otomatis sebesar rate × jumlah / 1000. Kirim idempotency_key agar aman bila diulang.", p: [["service", "wajib", "Kode layanan (dari action=services)"], ["link", "wajib", "URL target, http atau https"], ["quantity", "wajib", "Jumlah; harus di antara min dan max layanan"], ["idempotency_key", "opsional", "Kunci unik. Permintaan ulang dengan kunci sama tidak membuat order ganda"]],
    ex: { service: 101, link: "https://instagram.com/akun_anda", quantity: 1000, idempotency_key: "order-0001" }, r: '{\n  "order": 5000\n}' },
  { a: "status", d: "Status satu pesanan (order) atau banyak pesanan (orders, dipisah koma, maks 100).", p: [["order", "wajib*", "Kode order. Dipakai untuk satu pesanan"], ["orders", "wajib*", "Beberapa kode dipisah koma, mis. 5000,5001"]], ex: { order: 5000 },
    r: '{\n  "charge": "28500.00",\n  "start_count": null,\n  "status": "In progress",\n  "remains": 0,\n  "currency": "IDR"\n}', r2: ['Banyak order (orders=5000,5001,9999)', '{\n  "5000": { "charge": "28500.00", "start_count": null, "status": "Completed", "remains": 0, "currency": "IDR" },\n  "5001": { "charge": "14250.00", "start_count": null, "status": "Pending", "remains": 0, "currency": "IDR" },\n  "9999": { "error": "Incorrect order ID" }\n}'] },
  { a: "history", d: "Riwayat pesanan terbaru milik Anda.", p: [["limit", "opsional", "1–100 (default 20)"], ["offset", "opsional", "Lewati sejumlah data"], ["status", "opsional", "Pending, In progress, Completed, Partial, Canceled"]], ex: { limit: 5, status: "Completed" },
    r: '[\n  {\n    "order": 5000,\n    "service": 101,\n    "service_name": "Instagram Followers [No Drop]",\n    "link": "https://instagram.com/akun_anda",\n    "quantity": 1000,\n    "charge": "28500.00",\n    "status": "Completed",\n    "remains": 0,\n    "currency": "IDR",\n    "created_at": "2026-12-06T02:14:00.000Z"\n  }\n]' },
  { a: "profile", d: "Profil akun.", p: [], ex: {}, r: '{\n  "name": "Budi",\n  "email": "budi@mail.com",\n  "balance": "125000.00",\n  "currency": "IDR",\n  "referral_code": "abc123",\n  "telegram_linked": true\n}' },
  { a: "deposit", d: "Buat deposit. Dengan method=AUTO nominal diberi kode unik; bayar TEPAT sesuai amount agar terdeteksi otomatis.", p: [["amount", "wajib", "Nominal bulat dalam Rupiah (min. sesuai pengaturan)"], ["method", "opsional", "MANUAL (default) atau AUTO"], ["note", "opsional", "Catatan / nama pengirim"], ["idempotency_key", "opsional", "Kunci unik anti-ganda"]], ex: { amount: 50000, method: "AUTO", idempotency_key: "dep-0001" },
    r: '{\n  "deposit": "cm9x2k1ab0001",\n  "amount": "50317.00",\n  "method": "AUTO",\n  "status": "PENDING",\n  "payment_ref": "DEP-9A7C21BE04",\n  "expires_at": "2026-12-06T03:14:00.000Z",\n  "instructions": "Transfer ke ..."\n}' },
  { a: "deposit_status", d: "Cek status deposit (PENDING, PAID, REJECTED, EXPIRED).", p: [["deposit", "wajib", "ID deposit dari action=deposit"]], ex: { deposit: "cm9x2k1ab0001" },
    r: '{\n  "deposit": "cm9x2k1ab0001",\n  "amount": "50317.00",\n  "method": "AUTO",\n  "status": "PAID",\n  "payment_ref": "DEP-9A7C21BE04",\n  "paid_at": "2026-12-06T02:20:00.000Z"\n}' },
  { a: "ticket_create", d: "Buat tiket bantuan.", p: [["subject", "wajib", "3–120 karakter"], ["message", "wajib", "3–3000 karakter"]], ex: { subject: "Order 5000 lambat", message: "Mohon dicek order 5000" }, r: '{\n  "ticket": "cm9y3z8cd0002"\n}' },
  { a: "ticket_list", d: "20 tiket terbaru.", p: [], ex: {}, r: '[\n  {\n    "ticket": "cm9y3z8cd0002",\n    "subject": "Order 5000 lambat",\n    "status": "OPEN",\n    "updated_at": "2026-12-06T02:14:00.000Z"\n  }\n]' }
];
const ERRORS = [[401, "Invalid API key", "Key salah, sudah dicabut, atau akun diblokir"], [400, "Not enough funds on balance", "Saldo kurang. Lakukan deposit"], [404, "Incorrect service ID", "Kode layanan tidak ada atau tidak aktif"],
  [400, "Incorrect quantity", "Jumlah di luar batas min/max layanan"], [400, "Incorrect link", "Link bukan URL http/https yang valid"], [404, "Incorrect order ID", "Order tidak ada atau bukan milik Anda"],
  [400, "Incorrect action", "Nilai action tidak dikenal"], [409, "Duplicate request key", "idempotency_key dipakai akun lain"], [400, "Amount below minimum deposit", "Nominal di bawah minimum deposit"],
  [429, "Too many pending deposits", "Terlalu banyak deposit PENDING (maks 5)"], [429, "Too many requests", "Melewati 60 permintaan/menit"], [503, "Auto deposit is not available", "Deposit otomatis belum diaktifkan admin"], [500, "Server error", "Gangguan server, coba lagi"]];
const ORDER_STATUS = [["Pending", "yellow", "Diterima, menunggu diproses"], ["In progress", "teal", "Sedang dikerjakan"], ["Completed", "green", "Selesai"], ["Partial", "grey", "Sebagian selesai; sisa dikembalikan ke saldo"], ["Canceled", "red", "Dibatalkan/gagal; saldo dikembalikan penuh"]];

// pewarna JSON sederhana (satu lintasan agar tidak saling menimpa)
const hl = txt => esc(txt).replace(/(&quot;(?:(?!&quot;).)*&quot;)(\s*:)?|\b(true|false)\b|\bnull\b|-?\b\d+(?:\.\d+)?\b/g, (m, str, colon, bool) =>
  str ? (colon ? `<span class="jk">${str}</span>${colon}` : `<span class="js">${str}</span>`) : bool ? `<span class="jb">${m}</span>` : m === "null" ? `<span class="jz">${m}</span>` : `<span class="jn">${m}</span>`);
const codeBlock = (txt, id, lang = "", pretty = false) => `<div class="cb"><div class="cb-h"><span>${lang}</span><button class="btn sm cp" data-cp="${id}">${ico("copy")}Salin</button></div><pre class="codeblock" id="${id}"><code>${pretty ? hl(txt) : esc(txt)}</code></pre></div>`;

const KEYTXT = "API_KEY_ANDA";
function reqSnippet(lang, action, ex, url) {
  const all = { action, ...ex }, ent = Object.entries(all), num = v => typeof v === "number" ? v : JSON.stringify(String(v));
  if (lang === "curl") return `curl -X POST ${url} \\\n  -d "key=${KEYTXT}"` + ent.map(([k, v]) => ` \\\n  -d "${k}=${v}"`).join("");
  if (lang === "python") return `import requests\n\nres = requests.post("${url}", data={\n    "key": "${KEYTXT}",\n${ent.map(([k, v]) => `    "${k}": ${num(v)},`).join("\n")}\n}, timeout=20)\nprint(res.status_code, res.json())`;
  if (lang === "node") return `const res = await fetch("${url}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({\n    key: "${KEYTXT}",\n${ent.map(([k, v]) => `    ${k}: ${num(v)},`).join("\n")}\n  }),\n});\nconsole.log(res.status, await res.json());`;
  return `<?php\n$ch = curl_init("${url}");\ncurl_setopt_array($ch, [\n  CURLOPT_POST => true,\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_POSTFIELDS => http_build_query([\n    "key" => "${KEYTXT}",\n${ent.map(([k, v]) => `    "${k}" => ${typeof v === "number" ? v : JSON.stringify(String(v))},`).join("\n")}\n  ]),\n]);\n$data = json_decode(curl_exec($ch), true);\nprint_r($data);`;
}
const LANGS = [["curl", "cURL"], ["python", "Python"], ["node", "Node.js"], ["php", "PHP"]];
function botSample(url) {
  return `# Bot Telegram sederhana (python-telegram-bot v20+): /saldo dan /pesan\nimport requests\nfrom telegram import Update\nfrom telegram.ext import ApplicationBuilder, CommandHandler, ContextTypes\n\nAPI_URL, API_KEY = "${url}", "${KEYTXT}"\n\ndef api(action, **params):\n    data = requests.post(API_URL, data={"key": API_KEY, "action": action, **params}, timeout=20).json()\n    if isinstance(data, dict) and "error" in data:\n        raise RuntimeError(data["error"])\n    return data\n\nasync def saldo(update: Update, ctx: ContextTypes.DEFAULT_TYPE):\n    await update.message.reply_text("Saldo: Rp" + api("balance")["balance"])\n\nasync def pesan(update: Update, ctx: ContextTypes.DEFAULT_TYPE):\n    # contoh: /pesan 101 https://instagram.com/akun 1000\n    try:\n        service, link, qty = ctx.args\n        o = api("add", service=service, link=link, quantity=qty,\n                idempotency_key=f"tg-{update.message.message_id}")\n        await update.message.reply_text(f"Order #{o['order']} dibuat")\n    except Exception as e:\n        await update.message.reply_text(f"Gagal: {e}")\n\napp = ApplicationBuilder().token("TOKEN_BOT_ANDA").build()\napp.add_handler(CommandHandler("saldo", saldo))\napp.add_handler(CommandHandler("pesan", pesan))\napp.run_polling()`;
}
const rq = (a, ex, url, id) => `<div class="rq" data-id="${id}"><div class="mini-tabs">${LANGS.map(([k, t], i) => `<button data-lang="${k}" class="${i ? "" : "active"}">${t}</button>`).join("")}</div>` +
  LANGS.map(([k], i) => `<div class="rq-b" data-lang="${k}" ${i ? "hidden" : ""}>${codeBlock(reqSnippet(k, a, ex, url), `${id}-${k}`, k)}</div>`).join("") + `</div>`;

async function apiDocs() {
  const url = location.origin + "/api/v2";
  let key = { hasKey: false }, hook = { url: null };
  if (S.user) { [key, hook] = await Promise.all([api("/me/api-key"), api("/me/webhook")]); }
  const mgmt = S.user ? `<div class="cols"><div class="card stack sm"><div class="card-h"><h3>${ico("key")} API Key</h3></div>
      <div id="key-state">${key.hasKey ? `<span class="muted">Key aktif: <code class="k">${esc(key.prefix)}••••••••</code></span>` : `<span class="muted">Belum ada API key.</span>`}</div>
      <div id="key-new"></div><div class="row"><button class="btn primary" id="key-make">${key.hasKey ? "Buat ulang key" : "Buat API key"}</button>${key.hasKey ? `<button class="btn danger" id="key-del">Cabut</button>` : ""}</div>
      <p class="muted">Key hanya ditampilkan <b>sekali</b> saat dibuat. Membuat ulang akan mencabut key lama.</p></div>
    <div class="card stack sm"><div class="card-h"><h3>${ico("bolt")} Webhook Status Order</h3></div>
      <span class="muted">${hook.url ? "Aktif: " + esc(hook.url) : "Belum diatur. Bot Anda akan dikabari saat order selesai/partial/dibatalkan."}</span>
      <input id="hook-url" type="url" placeholder="https://bot-anda.com/webhook" value="${esc(hook.url || "")}"><div id="hook-new"></div>
      <div class="row"><button class="btn primary" id="hook-save">Simpan webhook</button>${hook.url ? `<button class="btn danger" id="hook-del">Nonaktifkan</button>` : ""}</div></div></div>`
    : `<div class="card"><b>Masuk untuk membuat API key.</b> <button class="btn primary sm" id="doc-login">Masuk / Daftar</button></div>`;
  const step = (n, t, d, body) => `<div class="tl-i"><span class="tl-n">${n}</span><div class="tl-c"><h3>${t}</h3><p class="muted">${d}</p>${body}</div></div>`;
  const qs = [
    step(1, "Buat API key", "Buat key di bagian <b>API Key</b> di bawah. Key hanya tampil sekali, simpan di tempat aman.", ""),
    step(2, "Cek saldo", "Tes koneksi sekaligus memastikan key benar.", codeBlock(reqSnippet("curl", "balance", {}, url), "qs-2", "cURL") + codeBlock('{\n  "balance": "125000.00",\n  "currency": "IDR"\n}', "qs-2r", "Respons", true)),
    step(3, "Lihat layanan & ambil kodenya", "Nilai <code class=\"k\">service</code> adalah kode yang dipakai untuk memesan.", codeBlock(reqSnippet("curl", "services", { category: "Instagram" }, url), "qs-3", "cURL")),
    step(4, "Buat pesanan", "Saldo dipotong otomatis. Simpan nilai <code class=\"k\">order</code> untuk memantau status.", codeBlock(reqSnippet("curl", "add", API_ACTIONS[3].ex, url), "qs-4", "cURL") + codeBlock('{\n  "order": 5000\n}', "qs-4r", "Respons", true)),
    step(5, "Pantau status", "Atau pasang webhook agar bot dikabari otomatis.", codeBlock(reqSnippet("curl", "status", { order: 5000 }, url), "qs-5", "cURL") + codeBlock(API_ACTIONS[4].r, "qs-5r", "Respons", true))].join("");
  $("#view").innerHTML = `<div class="doc-hero"><div><span class="badge">${ico("shield")} Semua layanan No Drop</span><h2>API Reseller & Bot</h2>
      <p>Pesan layanan, cek status, dan kelola saldo langsung dari bot atau aplikasi Anda. Format kompatibel panel SMM standar.</p>
      <div class="chips"><span>REST · JSON</span><span>Anti pesanan ganda</span><span>Webhook</span><span>60 req/menit</span></div></div>
      <div class="urlbox"><small>Base URL · POST</small><code id="base-url">${esc(url)}</code><button class="btn sm" data-cp="base-url">${ico("copy")}Salin</button></div></div>
    <div class="toc" id="toc">${[["sec-qs", "Mulai Cepat"], ["sec-key", "API Key"], ["sec-act", "Daftar Aksi"], ["sec-play", "Coba Langsung"], ["sec-hook", "Webhook"], ["sec-err", "Error & Status"], ["sec-code", "Contoh Bot"]].map(([i, t]) => `<button data-go="${i}">${t}</button>`).join("")}</div>
    <section id="sec-qs"><h3 class="sh">Mulai Cepat — 5 langkah</h3><div class="tl">${qs}</div></section>
    <section id="sec-key"><h3 class="sh">API Key & Webhook</h3>${mgmt}</section>
    <section id="sec-act"><h3 class="sh">Daftar Aksi</h3>
      <div class="card"><table class="kv"><tr><td>Method</td><td><span class="mb">POST</span></td></tr><tr><td>Format</td><td><code class="k">application/x-www-form-urlencoded</code> atau JSON</td></tr><tr><td>Autentikasi</td><td>Parameter <code class="k">key</code> di setiap permintaan</td></tr><tr><td>Mata uang</td><td>IDR</td></tr></table></div>
      <div class="stack" style="margin-top:16px">${API_ACTIONS.map(x => `<div class="card act" id="act-${x.a}"><div class="act-h"><span class="mb">POST</span><code class="k big">action=${x.a}</code></div><p>${x.d.replace(/`([^`]+)`/g, "<code class=\"k\">$1</code>")}</p>
        ${x.p.length ? `<div class="tbl-wrap"><table><thead><tr><th>Parameter</th><th>Wajib?</th><th>Keterangan</th></tr></thead><tbody>${x.p.map(([n, w, t]) => `<tr><td><code class="k">${n}</code></td><td><span class="rb ${w.startsWith("wajib") ? "req" : "opt"}">${w}</span></td><td class="wrap">${esc(t)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Tanpa parameter tambahan selain <code class="k">key</code> dan <code class="k">action</code>.</p>`}
        <h4 class="sub">Contoh permintaan</h4>${rq(x.a, x.ex, url, "rq-" + x.a)}<h4 class="sub">Contoh respons</h4>${codeBlock(x.r, "rs-" + x.a, "JSON · 200", true)}
        ${x.r2 ? `<h4 class="sub">${esc(x.r2[0])}</h4>${codeBlock(x.r2[1], "rs2-" + x.a, "JSON · 200", true)}` : ""}</div>`).join("")}</div></section>
    <section id="sec-play"><h3 class="sh">Coba Langsung</h3><div class="card"><p class="muted">Kirim permintaan sungguhan ke API dari halaman ini. Key hanya dipakai untuk permintaan ini dan tidak disimpan. <b>Aksi “add” dan “deposit” benar-benar membuat data.</b></p>
      <div class="cols"><div class="stack sm"><label style="margin:0">API Key</label><input id="pg-key" type="password" placeholder="sk_..." autocomplete="off"><label style="margin:8px 0 0">Aksi</label><select id="pg-action">${API_ACTIONS.map(x => `<option>${x.a}</option>`).join("")}</select><div id="pg-fields" class="stack sm"></div>
        <div class="row"><button class="btn primary" id="pg-send">Kirim permintaan</button></div></div>
      <div><div class="pg-bar"><span id="pg-meta">Belum ada permintaan</span></div><pre class="codeblock pg-out" id="pg-out"><code>// hasil akan tampil di sini</code></pre></div></div></div></section>
    <section id="sec-hook"><h3 class="sh">Webhook</h3><div class="card"><p class="muted">Setiap order selesai/partial/dibatalkan, kami mengirim <code class="k">POST</code> JSON ke URL webhook Anda (maks 3 percobaan). Balas HTTP 2xx agar dianggap berhasil. Verifikasi header <code class="k">X-Signature</code> = HMAC-SHA256(body mentah, secret webhook) heksadesimal.</p>
      <h4 class="sub">Isi pengiriman</h4>${codeBlock('{\n  "event": "order.updated",\n  "order": 5000,\n  "status": "Completed",\n  "remains": 0,\n  "charge": "28500.00",\n  "currency": "IDR",\n  "timestamp": "2026-12-06T02:20:00.000Z"\n}', "ex-hook", "JSON", true)}
      <h4 class="sub">Verifikasi tanda tangan</h4>${codeBlock(`# Python (Flask)\nimport hmac, hashlib\n\n@app.post("/webhook")\ndef webhook():\n    sig = request.headers.get("X-Signature", "")\n    expected = hmac.new(SECRET.encode(), request.get_data(), hashlib.sha256).hexdigest()\n    if not hmac.compare_digest(sig, expected):\n        abort(401)\n    data = request.get_json()\n    print("Order", data["order"], "->", data["status"])\n    return "ok"`, "ex-hooksig", "python")}</div></section>
    <section id="sec-err"><h3 class="sh">Error & Status</h3><div class="cols"><div><h4 class="sub" style="margin-top:0">Kode error</h4><div class="tbl-wrap"><table><thead><tr><th>HTTP</th><th>Pesan</th><th>Arti</th></tr></thead><tbody>${ERRORS.map(([c, m, d]) => `<tr><td><span class="st ${c >= 500 ? "FAILED" : c === 429 ? "PENDING" : "CANCELED"}">${c}</span></td><td><code class="k">${esc(m)}</code></td><td class="wrap">${esc(d)}</td></tr>`).join("")}</tbody></table></div>
      ${codeBlock('{\n  "error": "Not enough funds on balance"\n}', "ex-err", "JSON · 400", true)}</div>
      <div><h4 class="sub" style="margin-top:0">Status pesanan</h4><div class="card stack sm">${ORDER_STATUS.map(([n, c, d]) => `<div class="stline"><span class="pill ${c}">${n}</span><span class="muted">${d}</span></div>`).join("")}</div></div></div></section>
    <section id="sec-code"><h3 class="sh">Contoh Bot Telegram</h3><div class="card"><p class="muted">Bot lengkap yang bisa langsung dijalankan: <code class="k">/saldo</code> dan <code class="k">/pesan 101 https://link 1000</code>. Ganti <code class="k">${KEYTXT}</code> dan token bot.</p>${codeBlock(botSample(url), "bot-code", "python")}</div></section>`;
  // interaksi
  const body = $("#view");
  body.onclick = async e => {
    const cp = e.target.closest("[data-cp]"); if (cp) { try { await navigator.clipboard.writeText($("#" + cp.dataset.cp).innerText); toast("Disalin"); } catch { toast("Gagal menyalin", "err"); } return; }
    const go = e.target.closest("[data-go]"); if (go) { $("#" + go.dataset.go).scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    const lb = e.target.closest(".rq [data-lang]"); if (lb && lb.tagName === "BUTTON") { const r = lb.closest(".rq"); r.querySelectorAll(".mini-tabs button").forEach(b => b.classList.toggle("active", b === lb)); r.querySelectorAll(".rq-b").forEach(b => (b.hidden = b.dataset.lang !== lb.dataset.lang)); }
  };
  const fields = () => { const x = API_ACTIONS.find(a => a.a === $("#pg-action").value);
    $("#pg-fields").innerHTML = x.p.length ? x.p.map(([n, w]) => `<div><label style="margin:6px 0 4px">${n} <span class="rb ${w.startsWith("wajib") ? "req" : "opt"}">${w}</span></label><input data-f="${n}" value="${esc(x.ex[n] ?? "")}"></div>`).join("") : `<span class="muted">Tanpa parameter tambahan.</span>`; };
  fields(); $("#pg-action").onchange = fields;
  $("#pg-send").onclick = async () => {
    const payload = { key: $("#pg-key").value.trim(), action: $("#pg-action").value }; document.querySelectorAll("#pg-fields [data-f]").forEach(i => { if (i.value !== "") payload[i.dataset.f] = i.value; });
    if (!payload.key) return toast("Isi API key dulu", "err");
    if (["add", "deposit"].includes(payload.action) && !confirm(`Aksi "${payload.action}" akan membuat data sungguhan. Lanjutkan?`)) return;
    $("#pg-meta").textContent = "Mengirim..."; const t0 = performance.now();
    try { const res = await fetch("/api/v2", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); const text = await res.text(); let pretty = text; try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch {}
      $("#pg-meta").innerHTML = `<span class="st ${res.ok ? "COMPLETED" : "FAILED"}">HTTP ${res.status}</span> ${Math.round(performance.now() - t0)} ms`; $("#pg-out").innerHTML = `<code>${hl(pretty)}</code>`; }
    catch (err) { $("#pg-meta").textContent = "Gagal terhubung"; $("#pg-out").innerHTML = `<code>${esc(err.message)}</code>`; }
  };
  $("#doc-login")?.addEventListener("click", () => openAuth("login"));
  const reveal = (box, label, val) => { box.innerHTML = `<div class="notice" style="margin:8px 0"><b>${label} (simpan sekarang, tidak ditampilkan lagi):</b><br><code class="k" id="rv" style="word-break:break-all">${esc(val)}</code> <button class="btn sm" data-cp="rv">${ico("copy")}Salin</button></div>`; };
  $("#key-make")?.addEventListener("click", async () => { if (key.hasKey && !confirm("Key lama akan dicabut. Lanjutkan?")) return; try { const r = await api("/me/api-key", { method: "POST" }); reveal($("#key-new"), "API key baru", r.key); toast("API key dibuat"); $("#key-state").innerHTML = `<span class="muted">Key aktif: <code class="k">${esc(r.prefix)}••••••••</code></span>`; } catch (err) { toast(err.message, "err"); } });
  $("#key-del")?.addEventListener("click", async () => { if (!confirm("Cabut API key? Bot yang memakainya akan berhenti.")) return; await api("/me/api-key", { method: "DELETE" }); toast("API key dicabut"); apiDocs(); });
  $("#hook-save")?.addEventListener("click", async () => { try { const r = await api("/me/webhook", { method: "PUT", body: { url: $("#hook-url").value } }); reveal($("#hook-new"), "Secret webhook", r.secret); toast("Webhook disimpan"); } catch (err) { toast(err.message, "err"); } });
  $("#hook-del")?.addEventListener("click", async () => { await api("/me/webhook", { method: "DELETE" }); toast("Webhook dinonaktifkan"); apiDocs(); });
}

// ---------- Layanan (daftar harga) ----------
async function layanan() {
  const [{ categories }, { services }] = await Promise.all([api("/services/categories"), api("/services")]);
  let cat = "", q = "";
  $("#view").innerHTML = `<h2 class="pt">Daftar Layanan <span class="badge">✔ Semua No Drop / Permanen</span></h2>
    <div class="card" style="margin-bottom:16px"><div class="row"><input id="q" placeholder="Cari layanan..." style="flex:2;min-width:200px"><select id="cat" style="flex:1;min-width:180px"><option value="">Semua kategori</option>${categories.map(c => `<option>${esc(c.name)}</option>`).join("")}</select></div></div><div id="lst"></div>`;
  const paint = () => { const list = services.filter(s => (!cat || s.category === cat) && (!q || (s.name + sid(s)).toLowerCase().includes(q.toLowerCase())));
    $("#lst").innerHTML = table(["ID", "Layanan", "Kategori", "Harga / 1000", "Min", "Max", ""], list.map(s => `<tr><td>${sid(s)}</td><td class="wrap">${esc(s.name)}</td><td><span class="catc">${pbadge(s.category)}${esc(s.category)}</span></td><td><b>${rp(s.pricePer1000)}</b></td><td>${s.minQuantity.toLocaleString("id-ID")}</td><td>${s.maxQuantity.toLocaleString("id-ID")}</td>
      <td><a class="btn primary sm" href="#/order?s=${esc(s.id)}" data-need>Pesan</a></td></tr>`)); };
  paint(); $("#q").oninput = e => { q = e.target.value; paint(); }; $("#cat").onchange = e => { cat = e.target.value; paint(); };
  $("#lst").onclick = e => { if (e.target.closest("[data-need]") && !S.user) { e.preventDefault(); openAuth("login"); } };
}

// ---------- Buat Pesanan ----------
async function order() {
  const [{ categories }, { services }] = await Promise.all([api("/services/categories"), api("/services")]);
  S.services = services; let sel = null; const by = id => services.find(s => s.id === id);
  $("#view").innerHTML = `<div class="notice"><b>${ico("info")}PENTING!</b><br>Halo ${esc(S.user.name)}, sebelum membuat pesanan baca <b>Informasi</b> di bagian bawah form. Pastikan link target <b>publik</b> (tidak di-private) dan benar.</div>
  <a class="btn grey" href="#/nodrop" style="display:inline-block;margin-bottom:16px">Penjelasan layanan No Drop</a>
  <div class="card"><div class="card-h"><h3>${ico("cart")} Buat Pesanan</h3><a class="btn primary sm" href="#/layanan">${ico("list")} Kategori</a></div>
    <div class="otabs" id="tabs"><button class="active" data-t="umum">${ico("grid")} Umum</button><button data-t="fav">${ico("star")} Favorit</button><button data-t="id">${ico("list")} Cari ID</button></div>
    <div id="p-umum"><label>Kategori <span class="req">*</span></label><select id="cat"><option value="">Pilih...</option>${categories.map(c => `<option>${esc(c.name)}</option>`).join("")}</select>
      <label>Layanan <span class="req">*</span> <button type="button" class="btn sm" id="favbtn" hidden>☆ Favoritkan</button></label><select id="svc"><option value="">Pilih kategori dahulu...</option></select></div>
    <div id="p-fav" hidden></div>
    <div id="p-id" hidden><label>Cari berdasarkan ID atau nama</label><input id="idq" placeholder="mis. A81F2C atau Instagram"><div id="idres" class="stack sm" style="margin-top:10px"></div></div>
    <div id="info"></div>
    <label>Target <span class="req">*</span> <a href="#/nodrop" style="color:var(--blue)">ⓘ Contoh target pesanan</a></label><input id="target" type="url" placeholder="https://...">
    <label>Jumlah Pesanan <span class="pill" id="mn">Min : 0</span> <span class="pill" id="mx">Max : 0</span> <span class="req">*</span></label><input id="qty" type="number" min="1">
    <label>Total Harga</label><div class="addon"><span>Rp</span><input id="total" value="0" readonly></div>
    <div class="row end"><button class="btn coral" id="reset">Ulangi</button><button class="btn primary" id="go">Pesan</button></div><p class="msg" id="omsg" role="status"></p></div>
  <div class="card" style="margin-top:18px"><div class="card-h"><h3>${ico("info")} Informasi</h3></div><ul class="muted" style="line-height:2;margin:0;padding-left:20px">
    <li>Semua layanan di katalog bersertifikat <b>No Drop / Permanen</b> menurut penyedia. Bila jumlah turun, buat tiket dengan ID pesanan.</li>
    <li>Jangan membuat pesanan baru untuk target yang sama sebelum pesanan sebelumnya selesai.</li>
    <li>Akun target harus publik sampai pesanan selesai.</li>
    <li>Pesanan gagal atau partial otomatis dikembalikan ke saldo.</li></ul></div>`;
  const fillSvc = c => { $("#svc").innerHTML = `<option value="">Pilih...</option>` + services.filter(s => s.category === c).map(s => `<option value="${esc(s.id)}">${sid(s)} - ${esc(s.name)}</option>`).join(""); };
  const calc = () => { const v = Number($("#qty").value || 0); $("#total").value = sel ? (Math.ceil(Number(sel.pricePer1000) * v / 10) / 100).toLocaleString("id-ID") : "0"; };
  const favRefresh = () => { if (sel) $("#favbtn").textContent = S.favs.includes(sel.id) ? "★ Favorit" : "☆ Favoritkan"; };
  async function pick(svc) {
    sel = svc; if (!svc) { $("#info").innerHTML = ""; $("#favbtn").hidden = true; $("#mn").textContent = "Min : 0"; $("#mx").textContent = "Max : 0"; return calc(); }
    $("#cat").value = svc.category; if ($("#svc").dataset.c !== svc.category) { fillSvc(svc.category); $("#svc").dataset.c = svc.category; } $("#svc").value = svc.id;
    $("#favbtn").hidden = false; favRefresh(); $("#mn").textContent = "Min : " + svc.minQuantity; $("#mx").textContent = "Max : " + svc.maxQuantity; $("#qty").min = svc.minQuantity; $("#qty").max = svc.maxQuantity; calc();
    $("#info").innerHTML = `<div class="infobox"><b>${esc(svc.name)}</b><br><b>Harga : ${rp(svc.pricePer1000)}</b> <span class="muted">/ 1000</span><hr><b>Deskripsi :</b><p>${esc(svc.description || "-")}</p><span class="badge">✔ No Drop / Permanen</span><hr><div class="muted">Memuat statistik...</div></div>`;
    try {
      const t = await api(`/services/${svc.id}/stats`); if (!sel || sel.id !== svc.id) return;
      const c = t.counts, tot = t.total || 0, pc = n => tot ? (Math.round(n / tot * 10000) / 100) : 0;
      const row = (cls, label, n) => `<div class="stline"><span class="pill ${cls}">${label}</span><span>${pc(n)}% (${n} pesanan)</span></div>`;
      $("#info").innerHTML = `<div class="infobox"><b>${esc(svc.name)}</b><br><b>Harga : ${rp(svc.pricePer1000)}</b> <span class="muted">/ 1000</span><hr><b>Deskripsi :</b><p>${esc(svc.description || "-")}</p><span class="badge">✔ No Drop / Permanen</span><hr>
        <b>Waktu rata-rata :</b><div>${t.avgMinutes ? t.avgMinutes + " menit" : "-"}</div><b>Statistik Pesanan</b>
        <div class="stline"><span class="pill">Total Pesanan</span><span>${tot} pesanan</span></div>
        ${row("yellow", "Pending", c.PENDING || 0)}${row("teal", "Processing", c.PROCESSING || 0)}${row("green", "Success", c.COMPLETED || 0)}${row("grey", "Partial", c.PARTIAL || 0)}${row("red", "Error", (c.FAILED || 0) + (c.CANCELED || 0))}<hr>
        <b>Pesanan Terakhir</b><ul>${t.recent.length ? t.recent.map(r => `<li>Selesai dalam waktu ${r.minutes} menit, ${dt(r.finishedAt)} (Jumlah Pesanan: ${r.quantity.toLocaleString("en-US")})</li>`).join("") : `<li class="muted">Belum ada data</li>`}</ul></div>`;
    } catch {}
  }
  $("#cat").onchange = e => { $("#svc").dataset.c = e.target.value; fillSvc(e.target.value); pick(null); };
  $("#svc").onchange = e => pick(by(e.target.value) || null);
  $("#qty").oninput = calc;
  $("#favbtn").onclick = () => { if (!sel) return; S.favs = S.favs.includes(sel.id) ? S.favs.filter(x => x !== sel.id) : [...S.favs, sel.id]; lsSet("suntik_favs", S.favs); favRefresh(); };
  const listBtns = list => list.map(s => `<a href="#" class="card" style="padding:12px 16px;display:block" data-p="${esc(s.id)}"><b>${sid(s)}</b> · ${esc(s.name)}<br><span class="muted">${rp(s.pricePer1000)} / 1000</span></a>`).join("") || `<span class="muted">Tidak ada.</span>`;
  const pickFrom = e => { const a = e.target.closest("[data-p]"); if (!a) return; e.preventDefault(); tab("umum"); pick(by(a.dataset.p)); };
  $("#p-fav").onclick = pickFrom; $("#idres").onclick = pickFrom;
  $("#idq").oninput = e => { const q = e.target.value.trim().toLowerCase(); $("#idres").innerHTML = q.length < 2 ? "" : listBtns(services.filter(s => (sid(s) + s.name).toLowerCase().includes(q)).slice(0, 10)); };
  function tab(t) { document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.t === t));
    $("#p-umum").hidden = t !== "umum"; $("#p-fav").hidden = t !== "fav"; $("#p-id").hidden = t !== "id";
    if (t === "fav") $("#p-fav").innerHTML = `<div class="stack sm" style="margin-top:12px">${listBtns(S.favs.map(by).filter(Boolean))}</div>`; }
  $("#tabs").onclick = e => { const b = e.target.closest("button"); if (b) tab(b.dataset.t); };
  $("#reset").onclick = () => { S.keys.order = null; $("#target").value = ""; $("#qty").value = ""; $("#cat").value = ""; $("#svc").innerHTML = `<option value="">Pilih kategori dahulu...</option>`; pick(null); setMsg($("#omsg"), ""); };
  $("#go").onclick = async () => {
    const m = $("#omsg"); if (!sel) return setMsg(m, "Pilih layanan dulu.", "err"); if (!$("#target").value || !$("#qty").value) return setMsg(m, "Isi target dan jumlah.", "err");
    $("#go").disabled = true; setMsg(m, "Memproses...");
    try { await api("/orders", { method: "POST", body: { serviceId: sel.id, targetUrl: $("#target").value, quantity: Number($("#qty").value), idempotencyKey: key("order") } });
      S.keys.order = null; await loadMe(); renderNav(); setMsg(m, "Pesanan berhasil dibuat! Lihat di Riwayat Pemesanan.", "ok"); $("#target").value = ""; $("#qty").value = ""; calc(); }
    catch (err) { setMsg(m, err.message, "err"); } finally { $("#go").disabled = false; }
  };
  const pre = new URLSearchParams(location.hash.split("?")[1] || "").get("s"); if (pre && by(pre)) pick(by(pre));
}

// ---------- Dasbor ----------
async function dashboard() {
  const [{ orders }, me] = await Promise.all([api("/orders/mine"), api("/me")]);
  const cnt = f => orders.filter(f).length, spent = orders.filter(o => !["FAILED", "CANCELED"].includes(o.status)).reduce((a, o) => a + Number(o.charge), 0);
  $("#view").innerHTML = `<h2 class="pt">Halo, ${esc(S.user.name)} 👋</h2>
    <div class="stats"><div class="stat hl"><span class="si">${ico("wallet")}</span><b>${rp(me.user.balance)}</b><span>Saldo</span></div><div class="stat"><span class="si">${ico("clip")}</span><b>${orders.length}</b><span>Pesanan (100 terakhir)</span></div>
      <div class="stat"><span class="si">${ico("bolt")}</span><b>${cnt(o => ["PENDING", "PROCESSING"].includes(o.status))}</b><span>Sedang diproses</span></div><div class="stat"><span class="si">${ico("swap")}</span><b>${rp(spent)}</b><span>Pengeluaran (100 terakhir)</span></div></div>
    <div class="row" style="margin-bottom:20px"><a class="btn primary" href="#/order">${ico("cart")} Buat Pesanan</a><a class="btn" href="#/deposit">${ico("plus")} Deposit</a><a class="btn" href="#/tickets">${ico("chat")} Bantuan</a></div>
    <h3 style="margin-bottom:10px">Pesanan Terakhir</h3>` + table(["ID", "Layanan", "Jumlah", "Biaya", "Status", "Waktu"],
    orders.slice(0, 5).map(o => `<tr><td>#${esc(o.code ?? o.id.slice(-6))}</td><td class="wrap">${esc(o.service.name)}</td><td>${o.quantity.toLocaleString("id-ID")}</td><td>${rp(o.charge)}</td><td>${st(o.status)}</td><td>${dt(o.createdAt)}</td></tr>`))
    + `<div class="card" style="margin-top:20px"><b>Referral ${me.referral.percent}%</b> · teman terdaftar ${me.referral.count} · bonus ${rp(me.referral.earned)}<br><code class="k">${esc(me.referral.link)}</code></div>`;
}

// ---------- Riwayat pesanan / deposit / mutasi / pengaturan ----------
const OST = { PENDING: ["Menunggu", 8, "wait"], PROCESSING: ["Diproses", 55, "run"], COMPLETED: ["Selesai", 100, "ok"], PARTIAL: ["Sebagian", 100, "part"], FAILED: ["Gagal", 100, "bad"], CANCELED: ["Dibatalkan", 100, "bad"] };
const platOf = o => { const t = `${o.service?.category || ""} ${o.service?.name || ""}`.toLowerCase(); return Object.keys(PLAT).find(k => k !== "Lainnya" && t.includes(k.toLowerCase().split(" ")[0])) || "Lainnya"; };
async function orders() {
  const { orders: all } = await api("/orders/mine");
  const FILTERS = [["ALL", "Semua"], ["PENDING", "Menunggu"], ["PROCESSING", "Diproses"], ["COMPLETED", "Selesai"], ["PARTIAL", "Sebagian"], ["FAILED", "Gagal"]];
  const cnt = k => k === "ALL" ? all.length : all.filter(o => o.status === k || (k === "FAILED" && o.status === "CANCELED")).length;
  const spent = all.filter(o => !["FAILED", "CANCELED"].includes(o.status)).reduce((x, o) => x + Number(o.charge), 0);
  let flt = "ALL", q = "", shown = 12;
  $("#view").innerHTML = `<div class="oh-head"><div><h2 class="pt">Riwayat Pemesanan</h2><p class="oh-sub">${all.length} pesanan · total belanja <b>${rp(spent)}</b></p></div><a class="btn primary" href="#/order">${ico("cart")} Pesan Baru</a></div>
  <div class="oh-tools"><label class="oh-search">${ico("search") || ""}<input id="oh-q" placeholder="Cari ID, layanan, atau link target..." autocomplete="off"></label>
  <div class="oh-chips" id="oh-chips">${FILTERS.map(([k, l]) => `<button class="oh-chip${k === "ALL" ? " on" : ""}" data-f="${k}">${l}<i>${cnt(k)}</i></button>`).join("")}</div></div>
  <div id="oh-list" class="oh-list"></div><div class="oh-more" id="oh-more"></div>`;
  const card = o => {
    const [lab, pct, tone] = OST[o.status] || [o.status, 50, "run"], p = platOf(o), [c, ab] = PLAT[p], id = esc(o.code ?? o.id.slice(-6));
    return `<article class="oc ${tone}"><div class="oc-top"><span class="pf" style="--c:${c}">${ab}</span>
      <div class="oc-main"><h3>${esc(o.service?.name || "-")}</h3><div class="oc-meta"><span class="oc-id">#${id}</span><span>${dt(o.createdAt)}</span></div></div>
      <span class="oc-st ${tone}"><i></i>${lab}</span></div>
      <div class="oc-target"><span class="oc-link" title="${esc(o.targetUrl)}">${esc(o.targetUrl)}</span><button class="oc-copy" data-copy="${esc(o.targetUrl)}" aria-label="Salin link">Salin</button></div>
      <div class="oc-bar"><i style="width:${pct}%"></i></div>
      <div class="oc-foot"><div><small>Jumlah</small><b>${Number(o.quantity).toLocaleString("id-ID")}</b></div><div><small>Biaya</small><b>${rp(o.charge)}</b></div><div><small>Platform</small><b>${esc(p)}</b></div></div></article>`;
  };
  const draw = () => {
    const ql = q.trim().toLowerCase();
    const list = all.filter(o => (flt === "ALL" || o.status === flt || (flt === "FAILED" && o.status === "CANCELED")) && (!ql || `${o.code ?? o.id} ${o.service?.name} ${o.targetUrl}`.toLowerCase().includes(ql)));
    $("#oh-list").innerHTML = list.length ? list.slice(0, shown).map(card).join("") : `<div class="empty oh-empty"><div class="oh-ei">${ico("clip")}</div><b>${all.length ? "Tidak ada pesanan yang cocok" : "Belum ada pesanan"}</b><p>${all.length ? "Coba ganti filter atau kata kunci pencarian." : "Pesanan pertamamu akan muncul di sini."}</p>${all.length ? "" : `<a class="btn primary" href="#/order">Buat Pesanan</a>`}</div>`;
    $("#oh-more").innerHTML = list.length > shown ? `<button class="btn" id="oh-more-btn">Tampilkan lebih banyak (${list.length - shown})</button>` : "";
    const mb = $("#oh-more-btn"); if (mb) mb.onclick = () => { shown += 12; draw(); };
  };
  $("#oh-chips").onclick = e => { const b = e.target.closest("[data-f]"); if (!b) return; flt = b.dataset.f; shown = 12; document.querySelectorAll("#oh-chips .oh-chip").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  $("#oh-q").oninput = e => { q = e.target.value; shown = 12; draw(); };
  $("#oh-list").onclick = async e => { const b = e.target.closest("[data-copy]"); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copy); toast("Link disalin"); } catch { toast("Gagal menyalin", "err"); } };
  draw();
}
async function deposit() {
  const d = await api("/deposits/mine");
  $("#view").innerHTML = `<h2 class="pt">Deposit Saldo</h2><div class="cols"><form class="card" id="dep-form"><div class="card-h"><h3>Buat Deposit</h3><span class="pill">${rp(S.user.balance)}</span></div>
    <label>Nominal <span class="req">*</span></label><input name="amount" type="number" min="${d.min}" step="1" placeholder="Min. ${rp(d.min)}" required>
    <label>Metode</label><select name="method">${d.manualEnabled ? `<option value="MANUAL">Manual (transfer + konfirmasi admin)</option>` : ""}${d.autoEnabled ? `<option value="AUTO">Otomatis (Pakasir)</option>` : ""}</select>
    <label>Catatan / nama pengirim</label><input name="note" maxlength="500"><div class="row end"><button class="btn primary">Buat Deposit</button></div><p class="msg" id="dep-msg"></p></form>
    <div class="card"><div class="card-h"><h3>Cara Bayar</h3></div><p class="muted">${esc(d.instructions)}</p><a class="btn" href="#/deposits">Lihat Riwayat Deposit</a></div></div>`;
  $("#dep-form").onsubmit = async e => { e.preventDefault(); const f = e.target.elements, m = $("#dep-msg"); setMsg(m, "Membuat...");
    try { const r = await api("/deposits", { method: "POST", body: { amount: Number(f.amount.value), method: f.method.value, note: f.note.value, idempotencyKey: key("dep") } });
      S.keys.dep = null; if (r.deposit.method === "AUTO" && r.deposit.paymentUrl) {
        setMsg(m, `Deposit dibuat. Total pembayaran: ${rp(r.deposit.paymentTotal || r.deposit.amount)}.`, "ok");
        const pay = document.createElement("a"); pay.className="btn primary"; pay.href=r.deposit.paymentUrl; pay.target="_blank"; pay.rel="noopener"; pay.textContent="Bayar via Pakasir"; m.after(pay);
      } else { setMsg(m, `Deposit dibuat. Bayar tepat ${rp(r.deposit.amount)} sesuai instruksi.`, "ok"); } } catch (err) { setMsg(m, err.message, "err"); } };
}
async function depositHistory() {
  const d = await api("/deposits/mine");
  $("#view").innerHTML = `<h2 class="pt">Riwayat Deposit</h2>` + table(["ID", "Metode", "Nominal", "Ref", "Status", "Waktu"],
    d.deposits.map(x => `<tr><td>#${esc(x.id.slice(-6))}</td><td>${x.method}</td><td>${rp(x.amount)}</td><td>${esc(x.paymentRef || "-")}</td><td>${st(x.status)}</td><td>${dt(x.createdAt)}</td></tr>`));
}
async function ledger() {
  const led = await api("/me/ledger");
  $("#view").innerHTML = `<h2 class="pt">Mutasi Saldo</h2>` + table(["Waktu", "Jenis", "Jumlah", "Keterangan"], led.entries.map(x => `<tr><td>${dt(x.createdAt)}</td><td>${st(x.type)}</td><td>${rp(x.amount)}</td><td class="wrap">${esc(x.description)}</td></tr>`));
}
async function account() {
  const me = await api("/me"), r = me.referral;
  $("#view").innerHTML = `<h2 class="pt">Pengaturan</h2><div class="cols">
    <div class="card stack sm"><div class="card-h"><h3>Profil</h3></div><b>${esc(me.user.name)}</b><span class="muted">${esc(me.user.email)} · ${esc(me.user.role)}</span><div style="font-size:24px;font-weight:700;color:var(--head)">${rp(me.user.balance)}</div></div>
    <form class="card" id="pw-form"><div class="card-h"><h3>Ganti Password</h3></div><input name="current" type="password" placeholder="Password lama" required autocomplete="current-password"><label style="margin:12px 0 0"></label><input name="next" type="password" placeholder="Password baru (min. 10 karakter)" required minlength="10" autocomplete="new-password"><div class="row end"><button class="btn primary">Simpan</button></div><p class="msg" id="pw-msg"></p></form>
    <div class="card stack sm"><div class="card-h"><h3>Referral ${r.percent}%</h3></div><span class="muted">Teman terdaftar: ${r.count} · Bonus diterima: ${rp(r.earned)}</span><code class="k">${esc(r.link)}</code></div>
    <div class="card stack sm"><div class="card-h"><h3>Hubungkan Telegram</h3></div>${me.user.telegramLinked ? `<span class="muted">✔ Sudah terhubung</span>` : `<button class="btn" id="tg-code">Buat kode tautan</button><span id="tg-out" class="muted">Lalu kirim <code class="k">/link KODE</code> ke bot.</span>`}</div></div>`;
  $("#tg-code")?.addEventListener("click", async () => { const c = await api("/me/telegram-code", { method: "POST" }); $("#tg-out").innerHTML = `Kirim ke bot: <code class="k">/link ${esc(c.code)}</code> (berlaku ${c.expiresInMinutes} menit)`; });
  $("#pw-form").onsubmit = async e => { e.preventDefault(); const f = e.target.elements, m = $("#pw-msg");
    try { await api("/me/password", { method: "POST", body: { current: f.current.value, next: f.next.value } }); setMsg(m, "Password diperbarui.", "ok"); e.target.reset(); } catch (err) { setMsg(m, err.message, "err"); } };
}
// ---------- Owner Panel ----------
const TABS = [["overview", "Ringkasan"], ["services", "Layanan"], ["categories", "Kategori"], ["providers", "Provider"], ["members", "Member"], ["deposits", "Deposit"], ["transactions", "Transaksi"], ["orders", "Order"], ["tickets", "Tiket"], ["payment", "Atur Payment"], ["bot", "Bot Telegram"], ["features", "Feature Manager"], ["backup", "Backup"]];
let curTab = "overview";
async function owner() {
  $("#view").innerHTML = `<h2 class="pt">Owner Panel</h2><div class="tabs" id="ow-tabs">${TABS.filter(([k]) => !["providers","payment","bot","features","backup"].includes(k) || S.user.role === "OWNER").map(([k, t]) => `<button data-k="${k}">${t}</button>`).join("")}</div><div id="ow-body"></div><div id="ow-thread"></div>`;
  $("#ow-tabs").onclick = e => { const b = e.target.closest("button"); if (b) ownerTab(b.dataset.k); };
  ownerTab(curTab);
}
const act = (a, id, label, cls = "") => `<button class="btn sm ${cls}" data-a="${a}" data-id="${esc(id)}">${label}</button>`;
async function ownerTab(k) {
  curTab = k; document.querySelectorAll("#ow-tabs button").forEach(b => b.classList.toggle("active", b.dataset.k === k));
  const body = $("#ow-body"); $("#ow-thread").innerHTML = ""; body.innerHTML = `<div class="empty">Memuat...</div>`;
  const R = await TAB[k](); body.innerHTML = R.html; R.bind?.(body);
}
const post = (p, b) => api("/admin" + p, { method: "POST", body: b });
const patch = (p, b) => api("/admin" + p, { method: "PATCH", body: b });
const ask = (t, d = "") => prompt(t, d);
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { alert(e.message); } };

const TAB = {
  async overview() {
    const o = await api("/admin/overview");
    const c = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
    return { html: `<div class="stats">${c(o.users, "Member")}${c(o.orders, "Total order")}${c(o.pendingOrders, "Order pending")}${c(o.pendingDeposits, "Deposit pending")}${c(o.openTickets, "Tiket terbuka")}${c(o.liveServices + " / " + o.services, "Layanan live (No Drop) / total")}${c(rp(o.revenue), "Omzet order")}</div>` };
  },
  async services() {
    const { services } = await api("/admin/services?limit=200");
    return { html: `${S.user.role === "OWNER" ? `<form class="card stack sm" id="bulk-price"><b>Penyesuaian harga massal (Owner)</b><div class="row"><select name="mode"><option value="PERCENT">Markup persen (%)</option><option value="FIXED">Tambah nominal (Rp)</option></select><input name="value" type="number" min="0.01" step="0.01" placeholder="Nilai" required><input name="category" placeholder="Kategori (opsional)"></div><button class="btn">Terapkan ke harga yang tidak dikunci</button></form><br>` : ""}<form class="card stack sm" id="sv-add"><b>Tambah layanan manual</b><div class="row"><input name="name" placeholder="Nama (cantumkan 'No Drop')" required style="flex:2"><input name="category" placeholder="Kategori" required style="flex:1"></div>
      <div class="row"><input name="pricePer1000" type="number" step="0.01" placeholder="Harga/1000" required><input name="minQuantity" type="number" placeholder="Min" required><input name="maxQuantity" type="number" placeholder="Max" required></div>
      <input name="ownerConfirmNoDrop" placeholder="Bukti No Drop dari provider (wajib jika nama tidak menyebut No Drop; hanya owner)"><button class="btn primary">Simpan</button></form><br>`
      + table(["Nama", "Kategori", "Harga/1000", "Min–Max", "No Drop", "Sumber", "Aktif", "Aksi"], services.map(s => `<tr><td>${esc(s.name.slice(0, 50))}</td><td>${esc(s.category)}</td><td>${rp(s.pricePer1000)}${s.priceLocked ? " 🔒" : ""}</td><td>${s.minQuantity}–${s.maxQuantity}</td>
      <td>${s.noDropVerified ? "✔" : "✘"}</td><td>${esc(s.provider?.name || "manual")}</td><td>${s.isActive ? "Ya" : "Tidak"}</td><td>${act("price", s.id, "Harga")} ${act("toggle", s.id + "|" + s.isActive, s.isActive ? "Nonaktifkan" : "Aktifkan")}</td></tr>`)),
      bind(b) {
        if ($("#bulk-price")) $("#bulk-price").onsubmit = guard(async e => { e.preventDefault(); const f=e.target.elements; if(!confirm("Terapkan perubahan harga massal?")) return;
          const r=await post("/services/bulk-price",{mode:f.mode.value,value:Number(f.value.value),category:f.category.value.trim()||undefined});
          alert(`Berhasil memperbarui ${r.updated} layanan. ${r.skippedLocked} harga terkunci dilewati.`); ownerTab("services"); });
        $("#sv-add").onsubmit = guard(async e => { e.preventDefault(); const f = e.target.elements;
          const body = { name: f.name.value, category: f.category.value, pricePer1000: Number(f.pricePer1000.value), minQuantity: Number(f.minQuantity.value), maxQuantity: Number(f.maxQuantity.value) };
          if (f.ownerConfirmNoDrop.value) body.ownerConfirmNoDrop = f.ownerConfirmNoDrop.value;
          const r = await post("/services", body); if (r.note) alert(r.note); ownerTab("services"); });
        b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return; const [id, cur] = t.dataset.id.split("|");
          if (t.dataset.a === "price") { const v = ask("Harga baru per 1000 (Rp):"); if (v) { await patch("/services/" + id, { pricePer1000: Number(v) }); ownerTab("services"); } }
          if (t.dataset.a === "toggle") { await patch("/services/" + id, { isActive: cur !== "true" }); ownerTab("services"); } });
      } };
  },
  async categories() {
    const { categories } = await api("/admin/categories");
    return { html: `<form class="card row" id="ct-add"><input name="name" placeholder="Nama kategori" required style="flex:2"><input name="icon" placeholder="Ikon (2 huruf)" style="flex:1"><button class="btn primary">Tambah</button></form><br>`
      + table(["Nama", "Ikon", "Urutan", "Layanan", "Aktif", "Aksi"], categories.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.icon)}</td><td>${c.sortOrder}</td><td>${c._count.services}</td><td>${c.isActive ? "Ya" : "Tidak"}</td><td>${act("rename", c.id + "|" + c.name, "Ubah nama")} ${act("toggle", c.id + "|" + c.isActive, c.isActive ? "Sembunyikan" : "Tampilkan")}</td></tr>`)),
      bind(b) { $("#ct-add").onsubmit = guard(async e => { e.preventDefault(); const f = e.target.elements; await post("/categories", { name: f.name.value, icon: f.icon.value }); ownerTab("categories"); });
        b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return; const [id, v] = t.dataset.id.split("|");
          if (t.dataset.a === "rename") { const n = ask("Nama baru:", v); if (n) { await patch("/categories/" + id, { name: n }); ownerTab("categories"); } }
          if (t.dataset.a === "toggle") { await patch("/categories/" + id, { isActive: v !== "true" }); ownerTab("categories"); } }); } };
  },
  async providers() {
    const { providers } = await api("/admin/providers");
    return { html: `<form class="card stack sm" id="pv-add"><b>Tambah provider (API panel SMM v2)</b><div class="row"><input name="name" placeholder="Nama" required><input name="apiUrl" type="url" placeholder="https://panel.com/api/v2" required style="flex:2"></div>
      <div class="row"><input name="apiKey" type="password" placeholder="API key" required><input name="markupPercent" type="number" step="0.1" value="30" title="Markup %"><input name="rateMultiplier" type="number" step="0.0001" value="1" title="Pengali kurs (mis. USD→IDR)"></div><button class="btn primary">Simpan</button>
      <span class="muted">Hanya layanan yang lolos filter No Drop yang diimpor ke katalog.</span></form><br>`
      + table(["Nama", "URL", "Key", "Markup", "Kurs", "Layanan", "Sync terakhir", "Aksi"], providers.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.apiUrl.slice(0, 40))}</td><td>${esc(p.apiKey)}</td><td>${p.markupPercent}%</td><td>${p.rateMultiplier}</td><td>${p._count.services}</td><td>${p.lastSyncAt ? dt(p.lastSyncAt) : "-"}</td>
      <td>${act("test", p.id, "Tes saldo")} ${act("sync", p.id, "Sync & Filter")} ${act("markup", p.id, "Markup")}</td></tr>`)),
      bind(b) { $("#pv-add").onsubmit = guard(async e => { e.preventDefault(); const f = e.target.elements;
          await post("/providers", { name: f.name.value, apiUrl: f.apiUrl.value, apiKey: f.apiKey.value, markupPercent: Number(f.markupPercent.value), rateMultiplier: Number(f.rateMultiplier.value) }); ownerTab("providers"); });
        b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return; const id = t.dataset.id;
          if (t.dataset.a === "test") { const r = await post(`/providers/${id}/test`); alert("Saldo provider: " + JSON.stringify(r.balance)); }
          if (t.dataset.a === "sync") { t.disabled = true; const r = await post(`/providers/${id}/sync`); alert(`Total ${r.total}\nMasuk katalog (No Drop): ${r.accepted}\nDitolak: ${r.rejected}\nDinonaktifkan: ${r.deactivated}\n\nContoh ditolak:\n` + r.rejectedSamples.map(x => `- ${x.name}`).join("\n")); ownerTab("providers"); }
          if (t.dataset.a === "markup") { const v = ask("Markup % baru:"); if (v) { await patch("/providers/" + id, { markupPercent: Number(v), reprice: true }); alert("Harga layanan (yang tidak dikunci) dihitung ulang."); ownerTab("providers"); } } }); } };
  },
  async members() {
    const { members } = await api("/admin/members?limit=200");
    return { html: table(["Nama", "Email", "Role", "Saldo", "Order", "Aktif", "Aksi"], members.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${m.role}</td><td>${rp(m.balance)}</td><td>${m._count.orders}</td><td>${m.isActive ? "Ya" : "Tidak"}</td>
      <td>${act("toggle", m.id + "|" + m.isActive, m.isActive ? "Blokir" : "Aktifkan", m.isActive ? "danger" : "")} ${S.user.role === "OWNER" ? act("adjust", m.id, "Saldo") + " " + act("role", m.id, "Role") : ""}</td></tr>`)),
      bind(b) { b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return; const [id, cur] = t.dataset.id.split("|");
        if (t.dataset.a === "toggle") { await patch("/members/" + id, { isActive: cur !== "true" }); ownerTab("members"); }
        if (t.dataset.a === "adjust") { const a = ask("Jumlah penyesuaian (+/-):"), r = a && ask("Alasan:"); if (a && r) { await post(`/members/${id}/adjust-balance`, { amount: Number(a), reason: r }); ownerTab("members"); } }
        if (t.dataset.a === "role") { const r = ask("Role (CUSTOMER / ADMIN / OWNER):"); if (r) { await patch("/members/" + id, { role: r.toUpperCase() }); ownerTab("members"); } } }); } };
  },
  async deposits() {
    const { deposits } = await api("/admin/deposits?limit=100");
    return { html: table(["Waktu", "Member", "Nominal", "Metode", "Catatan", "Status", "Aksi"], deposits.map(d => `<tr><td>${dt(d.createdAt)}</td><td>${esc(d.user.email)}</td><td>${rp(d.amount)}</td><td>${d.method}</td><td>${esc(d.note.slice(0, 40))}</td><td>${st(d.status)}</td>
      <td>${d.status === "PENDING" ? act("ok", d.id, "Setujui") + " " + act("no", d.id, "Tolak", "danger") : ""}</td></tr>`)),
      bind(b) { b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return;
        await post(`/deposits/${t.dataset.id}/${t.dataset.a === "ok" ? "approve" : "reject"}`); ownerTab("deposits"); }); } };
  },
  async payment() {
    const { settings: x } = await api("/admin/payment-settings");
    return { html: `<div class="card stack sm"><div class="card-h"><h3>Payment Gateway — Pakasir</h3><span class="pill">API V2</span></div>
      <form id="pay-settings" class="stack sm">
        <label><input type="checkbox" name="manualEnabled" ${x.manualEnabled ? "checked" : ""}> Aktifkan deposit manual</label>
        <label><input type="checkbox" name="autoEnabled" ${x.autoEnabled ? "checked" : ""}> Aktifkan deposit otomatis Pakasir</label>
        <label>Instruksi pembayaran manual<textarea name="instructions" rows="3">${esc(x.instructions || "")}</textarea></label>
        <div class="row"><label style="flex:1">Minimum deposit<input name="depositMin" type="number" min="500" value="${x.depositMin}" required></label><label style="flex:1">Maksimum deposit<input name="depositMax" type="number" min="500" value="${x.depositMax}" required></label></div>
        <label>Project slug Pakasir<input name="project" value="${esc(x.project)}" placeholder="project-slug"></label>
        <label>API Key Pakasir <small class="muted">${x.apiKeyConfigured ? "Tersimpan: "+esc(x.apiKeyMasked)+" (kosongkan jika tidak diganti)" : "Belum diatur"}</small><input name="apiKey" type="password" autocomplete="new-password" placeholder="Masukkan API Key"></label>
        <label>Webhook Secret Pakasir <small class="muted">${x.webhookSecretConfigured ? "Sudah tersimpan (kosongkan jika tidak diganti)" : "Belum diatur"}</small><input name="webhookSecret" type="password" autocomplete="new-password" placeholder="X-Secret dari dashboard Pakasir"></label>
        <p class="muted">Checkout menggunakan halaman pembayaran Pakasir. Pembeli dapat memilih metode di halaman Pakasir; opsi QRIS Only akan mengunci pembayaran ke QRIS.</p>
        <label><input type="checkbox" name="qrisOnly" ${x.qrisOnly ? "checked" : ""}> QRIS Only</label>
        <button class="btn primary">Simpan Pengaturan Payment</button><p class="msg" id="pay-msg"></p>
      </form>
      <div class="notice"><b>Webhook URL:</b><code class="k">${esc(location.origin)}/api/deposits/pakasir-webhook</code><p class="muted">Pasang URL ini pada detail proyek Pakasir. Simpan X-Secret yang sama di atas. Jangan bagikan API Key / Secret.</p></div>
    </div>`,
    bind(b) { $("#pay-settings").onsubmit = guard(async e => { e.preventDefault(); const f=e.target.elements;
      const body={manualEnabled:f.manualEnabled.checked,autoEnabled:f.autoEnabled.checked,instructions:f.instructions.value,
        depositMin:Number(f.depositMin.value),depositMax:Number(f.depositMax.value),project:f.project.value.trim(),
        apiKey:f.apiKey.value,webhookSecret:f.webhookSecret.value,method:"qris",qrisOnly:f.qrisOnly.checked};
      const r=await api("/admin/payment-settings",{method:"PUT",body}); setMsg($("#pay-msg"),r.message,"ok"); ownerTab("payment");
    }); } };
  },
  async bot() {
    const { settings: x, status: st0, linkedUsers, broadcastLast: bl, broadcastRunning: br } = await api("/admin/telegram-settings");
    const pill = st0.online ? `<span class="pill tg-on">● Online${st0.username ? " @" + esc(st0.username) : ""}</span>` : `<span class="pill tg-off">● Offline</span>`;
    return { html: `<div class="cols tg-cols"><div class="card stack sm"><div class="card-h"><h3>Bot Telegram</h3>${pill}</div>
      <p class="muted">${st0.online ? "Bot berjalan terhubung ke website" + (st0.mode === "standalone" ? " (proses terpisah)." : ".") : "Bot belum berjalan. Isi token, centang Aktifkan bot, lalu Simpan. Jika tetap offline, pastikan server web memakai ENABLE_BOT=true."} ${st0.lastSeen ? `<br>Terakhir aktif: ${dt(st0.lastSeen)}` : ""}${st0.error ? `<br><b style="color:var(--red)">${esc(st0.error)}</b>` : ""}</p>
      <form id="tg-form" class="stack sm">
        <label class="chk"><input type="checkbox" name="enabled" ${x.enabled ? "checked" : ""}><span>Aktifkan bot</span></label>
        <label>Token bot <small class="muted">${x.tokenConfigured ? "Tersimpan: " + esc(x.tokenMasked) + (x.source === "env" ? " (dari .env)" : "") + " — kosongkan jika tidak diganti" : "Belum diatur (ambil dari @BotFather)"}</small>
          <input name="token" type="password" autocomplete="new-password" placeholder="123456789:AA..."></label>
        <label>ID Telegram admin <small class="muted">satu per baris atau pisah koma; cek ID lewat @userinfobot</small>
          <textarea name="adminIds" rows="3" placeholder="123456789">${esc(x.adminIds.join("\n"))}</textarea></label>
        <label>Teks sambutan /start <small class="muted">kosongkan untuk teks bawaan</small><textarea name="welcomeText" rows="3" maxlength="1000">${esc(x.welcomeText)}</textarea></label>
        <label class="chk"><input type="checkbox" name="notifyAdmins" ${x.notifyAdmins ? "checked" : ""}><span>Kirim notifikasi ke admin (deposit baru, tiket baru, order bermasalah)</span></label>
        <div class="row"><button class="btn primary">Simpan</button><button type="button" class="btn" id="tg-test">Tes koneksi</button><button type="button" class="btn" id="tg-restart">Mulai ulang bot</button></div><p class="msg" id="tg-msg"></p>
      </form></div>
      <div class="stack"><div class="stats" style="margin:0"><div class="stat"><b>${linkedUsers}</b><span>Member terhubung Telegram</span></div></div>
      <div class="card stack sm"><h3>Broadcast</h3><p class="muted">Kirim pesan ke semua member yang sudah menautkan Telegram. Dikirim bertahap di latar belakang.</p>
        <form id="tg-bc" class="stack sm"><textarea name="text" rows="4" maxlength="1000" placeholder="Isi pengumuman (maks 1000 karakter)" required></textarea><button class="btn primary" ${br ? "disabled" : ""}>${br ? "Sedang mengirim..." : "Kirim ke " + linkedUsers + " member"}</button></form>
        ${bl ? `<p class="muted">Terakhir: ${dt(bl.at)} — terkirim ${bl.sent}/${bl.total}${bl.failed ? `, gagal ${bl.failed}` : ""}</p>` : ""}</div>
      <div class="card stack sm"><h3>Perintah bot</h3><p class="muted"><b>Member:</b> /start /help /link /saldo /pesanan /layanan /status<br><b>Admin:</b> /ringkasan /deposit /approve ID</p></div></div></div>`,
      bind() {
        $("#tg-form").onsubmit = guard(async e => { e.preventDefault(); const f = e.target.elements;
          const adminIds = f.adminIds.value.split(/[\s,]+/).filter(Boolean);
          const r = await api("/admin/telegram-settings", { method: "PUT", body: { enabled: f.enabled.checked, token: f.token.value.trim() || undefined, adminIds, welcomeText: f.welcomeText.value, notifyAdmins: f.notifyAdmins.checked } });
          toast(r.message); ownerTab("bot"); });
        $("#tg-test").onclick = guard(async () => { const m = $("#tg-msg"); setMsg(m, "Menguji...");
          try { const r = await api("/admin/telegram/test", { method: "POST" }); const ok = r.results.filter(x => x.ok).length;
            setMsg(m, `Token valid: @${r.bot.username}. Pesan tes terkirim ke ${ok}/${r.results.length} admin.`, ok === r.results.length ? "ok" : "err"); } catch (err) { setMsg(m, err.message, "err"); } });
        $("#tg-restart").onclick = guard(async () => { const r = await api("/admin/telegram/restart", { method: "POST" }); toast(r.embedded ? "Bot dimulai ulang." : "Bot tidak berjalan di server ini (nonaktif atau mode terpisah)."); ownerTab("bot"); });
        $("#tg-bc").onsubmit = guard(async e => { e.preventDefault(); const t = e.target.elements.text.value;
          if (!confirm(`Kirim pesan ini ke ${linkedUsers} member?\n\n${t}`)) return;
          const r = await api("/admin/telegram/broadcast", { method: "POST", body: { text: t } }); toast(`Broadcast dimulai (${r.queued} penerima).`); ownerTab("bot"); });
      } };
  },
  async features() {
    const { features } = await api("/admin/features");
    const rows = features.map((f,i)=>`<tr><td>${esc(f.name)}</td><td>${esc(f.description||"-")}</td><td>${f.enabled?"Aktif":"Nonaktif"}</td><td>${act("toggle",String(i),f.enabled?"Nonaktifkan":"Aktifkan")}</td></tr>`);
    return { html:`<div class="card stack sm"><h3>Feature Manager</h3><p class="muted">Kelola daftar fitur khusus yang dicatat di konfigurasi Owner Panel.</p>
      <form id="feature-add" class="stack sm"><input name="name" placeholder="Nama fitur baru" required maxlength="80"><input name="description" placeholder="Deskripsi fitur (opsional)" maxlength="240"><button class="btn primary">Tambah Fitur</button></form>
      ${table(["Fitur","Deskripsi","Status","Aksi"],rows)}</div>`,
      bind(b){ let list=features.slice(); const save=async()=>{await api("/admin/features",{method:"PUT",body:{features:list}});ownerTab("features");};
        $("#feature-add").onsubmit=guard(async e=>{e.preventDefault();const f=e.target.elements;list.push({id:"custom_"+crypto.randomUUID().slice(0,8),name:f.name.value.trim(),description:f.description.value.trim(),enabled:true});await save();});
        b.onclick=guard(async e=>{const t=e.target.closest("[data-a]");if(!t)return;const i=Number(t.dataset.id);list[i].enabled=!list[i].enabled;await save();});
      }};
  },
  async backup() {
    return { html:`<div class="card stack sm"><div class="card-h"><h3>Database Backup</h3><span class="pill">OWNER ONLY</span></div>
      <p class="muted">Unduh snapshot JSON database untuk arsip dan pemulihan manual. File backup berisi data akun, transaksi, konfigurasi, dan data provider; simpan secara privat.</p>
      <div class="notice">Sebelum melakukan perubahan besar, buat backup terbaru. File ini mengandung data sensitif termasuk hash password dan kredensial provider.</div>
      <button class="btn primary" id="backup-download">Unduh Full Backup (.json)</button><p class="msg" id="backup-msg"></p></div>`,
      bind(b){$("#backup-download").onclick=guard(async()=>{const r=await fetch("/api/admin/backup",{headers:{Authorization:"Bearer "+S.token}});if(!r.ok)throw new Error("BACKUP_FAILED");const blob=await r.blob();const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="project-suntik-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();URL.revokeObjectURL(url);setMsg($("#backup-msg"),"Backup berhasil diunduh.","ok");});}
    };
  },
  async transactions() {
    const { entries } = await api("/admin/transactions?limit=200");
    return { html: table(["Waktu", "Member", "Jenis", "Jumlah", "Keterangan"], entries.map(x => `<tr><td>${dt(x.createdAt)}</td><td>${esc(x.user.email)}</td><td>${st(x.type)}</td><td>${rp(x.amount)}</td><td>${esc(x.description)}</td></tr>`)) };
  },
  async orders() {
    const { orders } = await api("/admin/orders?limit=100");
    return { html: table(["Waktu", "Member", "Layanan", "Target", "Jml", "Biaya", "Status", "Aksi"], orders.map(o => `<tr><td>${dt(o.createdAt)}</td><td>${esc(o.user.email)}</td><td>${esc(o.service.name.slice(0, 35))}</td><td>${esc(o.targetUrl.slice(0, 30))}</td><td>${o.quantity}</td><td>${rp(o.charge)}</td><td>${st(o.status)}${o.errorMessage ? `<div class="muted">${esc(o.errorMessage.slice(0, 50))}</div>` : ""}</td>
      <td>${["PENDING", "PROCESSING"].includes(o.status) ? act("COMPLETED", o.id, "Selesai") + " " + act("CANCELED", o.id, "Batal+Refund", "danger") : ""}</td></tr>`)),
      bind(b) { b.onclick = guard(async e => { const t = e.target.closest("[data-a]"); if (!t) return; if (!confirm("Yakin ubah status order?")) return; await patch(`/orders/${t.dataset.id}/status`, { status: t.dataset.a }); ownerTab("orders"); }); } };
  },
  async tickets() {
    const { tickets } = await api("/admin/tickets");
    return { html: table(["Waktu", "Member", "Subjek", "Status", "Aksi"], tickets.map(t => `<tr><td>${dt(t.updatedAt)}</td><td>${esc(t.user.email)}</td><td>${esc(t.subject)}</td><td>${st(t.status)}</td><td>${act("open", t.id, "Buka")}</td></tr>`)),
      bind(b) { b.onclick = e => { const t = e.target.closest("[data-a]"); if (t) openThread(t.dataset.id, true); }; } };
  }
};


(async () => {
  await loadMe();
  fetch("/api/stats").then(r => r.json()).then(s => { S.contact = s.contact || {}; const w = String(S.contact.whatsapp || "").replace(/\D/g, "");
    if (w) { $("#wa-link").href = "https://wa.me/" + w; $("#wa").hidden = false; } }).catch(() => {});
  route();
})();

// Beri label kolom pada setiap sel agar tabel tampil sebagai kartu di layar kecil
new MutationObserver(() => requestAnimationFrame(() => document.querySelectorAll(".tbl-wrap table").forEach(t => {
  const heads = t.tHead ? [...t.tHead.rows[0].cells].map(c => c.textContent.trim()) : [];
  t.querySelectorAll("tbody tr").forEach(r => [...r.cells].forEach((c, i) => { if (!c.dataset.label && heads[i]) c.dataset.label = heads[i]; }));
}))).observe($("#view"), { childList: true, subtree: true });
function countUp() { document.querySelectorAll("[data-count]").forEach(el => { const end = Number(el.dataset.count) || 0, t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))).toLocaleString("id-ID") + "+"; if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }); }
