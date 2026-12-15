const prisma = require("./backend-db.js");
const { httpError } = require("./backend-lib-money.js");
const { getTelegramSettings, setSetting } = require("./backend-lib-app-settings.js");
const { send } = require("./backend-lib-notify.js");

let running = false;
const isBroadcasting = () => running;
// Dipakai bersama oleh Owner Panel (web) dan Owner Menu (bot Telegram). Berjalan di latar belakang.
async function startBroadcast(text) {
  const s = await getTelegramSettings();
  if (!s.enabled || !s.token) throw httpError(400, "TELEGRAM_NOT_ENABLED");
  if (running) throw httpError(409, "BROADCAST_RUNNING");
  const users = await prisma.user.findMany({ where: { telegramId: { not: null }, isActive: true }, select: { telegramId: true }, take: 5000 });
  running = true;
  (async () => {
    let sent = 0, failed = 0;
    for (const u of users) {
      try { const r = await send(s.token, u.telegramId, text); (await r.json()).ok ? sent++ : failed++; } catch { failed++; }
      await new Promise(r => setTimeout(r, 60)); // jaga di bawah batas ±30 pesan/detik Telegram
    }
    await setSetting("telegram_broadcast_last", { at: new Date().toISOString(), total: users.length, sent, failed }).catch(() => {});
  })().finally(() => { running = false; });
  return { queued: users.length };
}
module.exports = { startBroadcast, isBroadcasting };
