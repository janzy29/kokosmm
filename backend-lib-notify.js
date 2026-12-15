const { getTelegramSettings } = require("./backend-lib-app-settings.js");
const send = (token, chatId, text) => fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ chat_id: chatId, text }), signal: AbortSignal.timeout(8000)
});
// Kirim notifikasi ke admin Telegram (opsional, gagal diam-diam). Mengikuti pengaturan Owner Panel > Bot Telegram.
async function notifyAdmins(text) {
  const s = await getTelegramSettings().catch(() => null);
  if (!s || !s.enabled || !s.token || !s.notifyAdmins) return;
  await Promise.all(s.adminIds.map(id => send(s.token, id, text).catch(() => {})));
}
async function notifyUser(user, text) {
  if (!user?.telegramId) return;
  const s = await getTelegramSettings().catch(() => null);
  if (!s || !s.enabled || !s.token) return;
  await send(s.token, user.telegramId, text).catch(() => {});
}
module.exports = { notifyAdmins, notifyUser, send };
