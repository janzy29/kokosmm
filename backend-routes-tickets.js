const router = require("express").Router();
const { z } = require("zod");
const prisma = require("./backend-db.js");
const { requireAuth } = require("./backend-middleware-auth.js");
const { notifyAdmins } = require("./backend-lib-notify.js");
router.use(requireAuth);

router.get("/", async (req, res, next) => {
  try {
    const tickets = await prisma.ticket.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: "desc" }, take: 50 });
    res.json({ tickets });
  } catch (err) { next(err); }
});

router.post("/", async (req, res, next) => {
  try {
    const input = z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(3).max(3000) }).parse(req.body);
    const open = await prisma.ticket.count({ where: { userId: req.user.id, status: { not: "CLOSED" } } });
    if (open >= 10) return res.status(429).json({ error: "TOO_MANY_OPEN_TICKETS" });
    const ticket = await prisma.ticket.create({ data: { userId: req.user.id, subject: input.subject,
      messages: { create: { userId: req.user.id, body: input.body } } } });
    notifyAdmins(`Tiket baru dari ${req.user.email}: ${input.subject}`);
    res.status(201).json({ ticket });
  } catch (err) { next(err); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, userId: req.user.id },
      include: { messages: { orderBy: { createdAt: "asc" } } } });
    if (!ticket) return res.status(404).json({ error: "TICKET_NOT_FOUND" });
    res.json({ ticket });
  } catch (err) { next(err); }
});

router.post("/:id/reply", async (req, res, next) => {
  try {
    const { body } = z.object({ body: z.string().trim().min(1).max(3000) }).parse(req.body);
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!ticket) return res.status(404).json({ error: "TICKET_NOT_FOUND" });
    if (ticket.status === "CLOSED") return res.status(409).json({ error: "TICKET_CLOSED" });
    await prisma.$transaction([
      prisma.ticketMessage.create({ data: { ticketId: ticket.id, userId: req.user.id, body } }),
      prisma.ticket.update({ where: { id: ticket.id }, data: { status: "OPEN" } })]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});
module.exports = router;
