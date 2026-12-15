require("dotenv").config();

const config = {
  appName: "PROJECT SUNTIK",
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "",
  telegramAdminIds: (process.env.TELEGRAM_ADMIN_IDS || "")
    .split(",").map(v => v.trim()).filter(Boolean),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:3000",
  publicBaseUrl: process.env.PUBLIC_BASE_URL || "http://localhost:3000",
  depositMin: Number(process.env.DEPOSIT_MIN || 10000),
  referralPercent: Number(process.env.REFERRAL_PERCENT || 5),
  paymentInstructions: process.env.PAYMENT_INSTRUCTIONS || "Hubungi admin untuk instruksi pembayaran.",
  gatewayWebhookSecret: process.env.GATEWAY_WEBHOOK_SECRET || "",
  autoDepositExpireMinutes: Number(process.env.AUTO_DEPOSIT_EXPIRE_MINUTES || 60),
  contactWhatsapp: process.env.CONTACT_WHATSAPP || "",
  contactTelegram: process.env.CONTACT_TELEGRAM || "",
  enableWorker: process.env.ENABLE_WORKER !== "false"
};

if (!config.databaseUrl) throw new Error("DATABASE_URL belum diatur.");
if (!config.jwtSecret || config.jwtSecret.length < 32) {
  throw new Error("JWT_SECRET wajib diisi dengan minimal 32 karakter.");
}
module.exports = Object.freeze(config);
