const router = require("express").Router();
const prisma = require("./backend-db.js");

// Katalog publik: hanya layanan aktif DAN terverifikasi No Drop.
router.get("/", async (req, res, next) => {
  try {
    const { q, category } = req.query;
    const services = await prisma.service.findMany({
      where: {
        isActive: true, noDropVerified: true,
        ...(category ? { category: String(category) } : {}),
        ...(q ? { name: { contains: String(q), mode: "insensitive" } } : {})
      },
      select: { id: true, code: true, name: true, category: true, description: true,
        pricePer1000: true, minQuantity: true, maxQuantity: true },
      orderBy: [{ category: "asc" }, { name: "asc" }]
    });
    res.json({ services });
  } catch (err) { next(err); }
});

router.get("/categories", async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true, services: { some: { isActive: true, noDropVerified: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, icon: true } });
    res.json({ categories });
  } catch (err) { next(err); }
});
// Statistik pesanan per layanan (untuk panel info di form pesan).
router.get("/:id/stats", async (req, res, next) => {
  try {
    const svc = await prisma.service.findFirst({ where: { id: req.params.id, isActive: true, noDropVerified: true }, select: { id: true } });
    if (!svc) return res.status(404).json({ error: "SERVICE_NOT_FOUND" });
    const [groups, done] = await Promise.all([
      prisma.order.groupBy({ by: ["status"], where: { serviceId: svc.id }, _count: { _all: true } }),
      prisma.order.findMany({ where: { serviceId: svc.id, status: "COMPLETED" }, orderBy: { updatedAt: "desc" }, take: 30,
        select: { createdAt: true, updatedAt: true, quantity: true } })
    ]);
    const counts = Object.fromEntries(groups.map(g => [g.status, g._count._all]));
    const mins = done.map(o => Math.max(1, Math.round((o.updatedAt - o.createdAt) / 60000)));
    res.json({ counts, total: groups.reduce((a, g) => a + g._count._all, 0),
      avgMinutes: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
      recent: done.slice(0, 3).map((o, i) => ({ minutes: mins[i], finishedAt: o.updatedAt, quantity: o.quantity })) });
  } catch (err) { next(err); }
});
module.exports = router;
