const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });
router.use(authLimiter);
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const prisma = require("./backend-db.js");
const config = require("./config.js");
const { registerSchema, loginSchema } = require("./backend-validators-auth.js");

router.post("/register", async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const email = input.email.toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) return res.status(409).json({ error: "EMAIL_ALREADY_REGISTERED" });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const referrer = input.referralCode
      ? await prisma.user.findUnique({ where: { referralCode: input.referralCode }, select: { id: true } }) : null;
    const user = await prisma.user.create({
      data: { name: input.name, email, passwordHash, referredById: referrer ? referrer.id : null },
      select: { id: true, name: true, email: true, role: true, balance: true, referralCode: true }
    });
    res.status(201).json({ user });
  } catch (err) { next(err); }
});

router.post("/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.passwordHash))) {
      return res.status(401).json({ error: "INVALID_CREDENTIALS" });
    }
    const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: "12h" });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, balance: user.balance, referralCode: user.referralCode }
    });
  } catch (err) { next(err); }
});
module.exports = router;
