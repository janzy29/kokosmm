const router = require("express").Router();
const { z } = require("zod");
const prisma = require("./backend-db.js");
const { requireAuth } = require("./backend-middleware-auth.js");
const { createOrder } = require("./backend-lib-orders.js");

const orderSchema = z.object({
  serviceId: z.string().min(1),
  targetUrl: z.string().max(2048),
  quantity: z.number().int().positive(),
  idempotencyKey: z.string().min(16).max(100)
});

router.post("/", requireAuth, async (req, res, next) => {
  try {
    const input = orderSchema.parse(req.body);
    const { order, replayed } = await createOrder({ user: req.user, ...input });
    res.status(replayed ? 200 : 201).json({ order, ...(replayed ? { replayed: true } : {}) });
  } catch (err) { next(err); }
});

router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.user.id },
      include: { service: { select: { name: true, category: true } } },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    res.json({ orders });
  } catch (err) { next(err); }
});
module.exports = router;
