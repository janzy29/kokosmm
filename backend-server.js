const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const path = require("path");
const config = require("./config.js");
const authRoutes = require("./backend-routes-auth.js");
const serviceRoutes = require("./backend-routes-services.js");
const orderRoutes = require("./backend-routes-orders.js");
const adminRoutes = require("./backend-routes-admin.js");
const meRoutes = require("./backend-routes-me.js");
const depositRoutes = require("./backend-routes-deposits.js");
const ticketRoutes = require("./backend-routes-tickets.js");
const apiV2Routes = require("./backend-routes-apiv2.js");
const worker = require("./backend-jobs-worker.js");
const telegram = require("./backend-jobs-telegram.js");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1); // di belakang Nginx/Cloudflare
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigin.split(",").map(x => x.trim()), credentials: false }));
app.use(express.json({ limit: "100kb", verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use("/api/v2", apiV2Routes);   // API reseller punya limit sendiri (per key)
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

app.get("/api/health", (_req, res) => res.json({ ok: true, name: config.appName }));
app.get("/api/stats", async (_req, res, next) => {
  try {
    const prisma = require("./backend-db.js");
    const [users, orders, services] = await Promise.all([prisma.user.count(), prisma.order.count(),
      prisma.service.count({ where: { isActive: true, noDropVerified: true } })]);
    res.json({ users, orders, services, contact: { whatsapp: config.contactWhatsapp, telegram: config.contactTelegram } });
  } catch (err) { next(err); }
});
app.use("/api/auth", authRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/me", meRoutes);
app.use("/api/deposits", depositRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "NOT_FOUND" }));
app.use(express.static(path.join(__dirname, "frontend-public")));
app.use((_req, res) => res.sendFile(path.join(__dirname, "frontend-public-index.html")));

app.use((err, _req, res, _next) => {
  if (err.name === "ZodError") return res.status(400).json({ error: "VALIDATION_ERROR", details: err.issues });
  if (err.code === "P2002") return res.status(409).json({ error: "DUPLICATE_VALUE" });
  if (err.code === "P2025") return res.status(404).json({ error: "NOT_FOUND" });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "INTERNAL_SERVER_ERROR" : err.message });
});

app.listen(config.port, () => { console.log(`${config.appName} berjalan di port ${config.port}`); worker.start(); if (process.env.ENABLE_BOT !== "false") telegram.startManager(); });
