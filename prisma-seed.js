require("dotenv").config();
const bcrypt = require("bcryptjs");
const prisma = require("./backend-db.js");
(async () => {
  const email = (process.env.OWNER_EMAIL || "").toLowerCase(), password = process.env.OWNER_PASSWORD || "";
  if (!email || password.length < 10) throw new Error("Isi OWNER_EMAIL dan OWNER_PASSWORD (min 10 karakter) di .env");
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({ where: { email }, update: { role: "OWNER" }, create: { name: "Owner", email, passwordHash, role: "OWNER" } });
  const cats = [["Instagram", "IG"], ["TikTok", "TT"], ["Telegram", "TG"], ["YouTube", "YT"], ["Facebook", "FB"], ["Lainnya", "+"]];
  for (const [i, [name, icon]] of cats.entries())
    await prisma.category.upsert({ where: { name }, update: {}, create: { name, icon, sortOrder: (i + 1) * 10 } });
  console.log("Seed selesai. Login owner:", email);
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
