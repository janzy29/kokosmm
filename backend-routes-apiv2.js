const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { handle, sha, MESSAGES } = require("./backend-lib-apiv2.js");

// batas per API key (60 permintaan/menit); tanpa key dihitung per IP
const limiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => (req.body && typeof req.body.key === "string" && req.body.key) ? "k:" + sha(req.body.key) : rateLimit.ipKeyGenerator ? rateLimit.ipKeyGenerator(req.ip) : String(req.ip),
  handler: (_req, res) => res.status(429).json({ error: "Too many requests" }) });
router.use(limiter);

router.post("/", async (req, res) => {
  try { res.json(await handle(req.body || {})); }
  catch (e) {
    const status = e.status || 500; if (status >= 500) console.error(e);
    res.status(status).json({ error: status >= 500 ? "Server error" : (MESSAGES[e.message] || e.message) });
  }
});
module.exports = router;
