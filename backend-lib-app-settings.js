const crypto = require("node:crypto");
const prisma = require("./backend-db.js");
const config = require("./config.js");

const KEY = crypto.createHash("sha256").update(config.jwtSecret).digest();
function encrypt(value) {
  if (!value) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const data = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}
function decrypt(value) {
  if (!value) return "";
  try {
    const [iv, tag, data] = String(value).split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch { throw new Error("PAYMENT_SECRET_DECRYPT_FAILED"); }
}
async function getSetting(key, fallback = null) {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row ? row.value : fallback;
}
async function setSetting(key, value) {
  return prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
async function getPaymentSettings() {
  const raw = await getSetting("payment", {});
  return {
    manualEnabled: raw.manualEnabled !== false,
    autoEnabled: !!raw.autoEnabled,
    instructions: typeof raw.instructions === "string" ? raw.instructions : config.paymentInstructions,
    depositMin: Number(raw.depositMin || config.depositMin),
    depositMax: Number(raw.depositMax || 100000000),
    provider: "PAKASIR",
    project: raw.project || "",
    apiKeyEncrypted: raw.apiKeyEncrypted || "",
    webhookSecretEncrypted: raw.webhookSecretEncrypted || "",
    method: raw.method || "qris",
    qrisOnly: raw.qrisOnly !== false,
    apiKey: decrypt(raw.apiKeyEncrypted || ""),
    webhookSecret: decrypt(raw.webhookSecretEncrypted || "")
  };
}
// Pengaturan bot Telegram: diatur dari Owner Panel (tab Bot Telegram). Bila belum pernah disimpan,
// memakai TELEGRAM_BOT_TOKEN / TELEGRAM_ADMIN_IDS dari .env agar instalasi lama tetap jalan.
async function getTelegramSettings() {
  const raw = await getSetting("telegram", null);
  const envToken = config.telegramBotToken, envAdmins = config.telegramAdminIds;
  if (!raw) return { configured: false, enabled: !!envToken, token: envToken, adminIds: envAdmins, welcomeText: "", notifyAdmins: true, source: envToken ? "env" : "none" };
  const panelToken = decrypt(raw.tokenEncrypted || "");
  const token = panelToken || envToken;
  return { configured: true, enabled: !!raw.enabled, token, adminIds: Array.isArray(raw.adminIds) ? raw.adminIds.map(String) : envAdmins,
    welcomeText: typeof raw.welcomeText === "string" ? raw.welcomeText : "", notifyAdmins: raw.notifyAdmins !== false, source: panelToken ? "panel" : (envToken ? "env" : "none") };
}
module.exports = { getSetting, setSetting, getPaymentSettings, getTelegramSettings, encrypt, decrypt };
