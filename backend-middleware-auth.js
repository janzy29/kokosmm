const jwt = require("jsonwebtoken");
const config = require("./config.js");
const prisma = require("./backend-db.js");

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: "AUTH_REQUIRED" });
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) return res.status(401).json({ error: "INVALID_ACCOUNT" });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: "INVALID_TOKEN" });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || !["ADMIN", "OWNER"].includes(req.user.role)) {
    return res.status(403).json({ error: "ADMIN_ONLY" });
  }
  next();
}
function requireOwner(req, res, next) {
  if (!req.user || req.user.role !== "OWNER") return res.status(403).json({ error: "OWNER_ONLY" });
  next();
}
module.exports = { requireAuth, requireAdmin, requireOwner };
