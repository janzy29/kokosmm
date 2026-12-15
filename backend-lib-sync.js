const prisma = require("./backend-db.js");
const provider = require("./backend-lib-provider.js");
const { classify } = require("./backend-lib-nodrop.js");
const { ceil2 } = require("./backend-lib-money.js");

const PLATFORMS = [["Instagram", /insta|\big\b/i], ["TikTok", /tik\s?tok/i], ["Telegram", /telegram/i],
  ["YouTube", /you\s?tube|\byt\b/i], ["Facebook", /face\s?book|\bfb\b/i], ["Twitter / X", /twitter|\bx\b\s|x\.com/i],
  ["Shopee", /shopee/i], ["Spotify", /spotify/i]];
const platformOf = text => (PLATFORMS.find(([, re]) => re.test(text)) || ["Lainnya"])[0];

// Impor layanan provider; HANYA yang lolos filter No Drop yang masuk katalog.
async function syncProvider(prov) {
  const list = await provider.listServices(prov);
  if (!Array.isArray(list)) throw new Error("Respons layanan provider tidak valid");
  const stats = { total: list.length, accepted: 0, rejected: 0, deactivated: 0, rejectedSamples: [] };
  const mult = Number(prov.rateMultiplier), markup = Number(prov.markupPercent);
  for (const item of list) {
    const providerServiceId = String(item.service);
    const verdict = classify({ name: item.name, category: item.category, description: item.desc || item.description });
    const existing = await prisma.service.findUnique({
      where: { providerId_providerServiceId: { providerId: prov.id, providerServiceId } } });
    if (!verdict.ok) {
      stats.rejected++;
      if (stats.rejectedSamples.length < 15) stats.rejectedSamples.push({ name: item.name, reason: verdict.reason });
      if (existing && existing.noDropSource === "FILTER" && (existing.isActive || existing.noDropVerified)) {
        await prisma.service.update({ where: { id: existing.id }, data: { isActive: false, noDropVerified: false, noDropNote: verdict.reason } });
        stats.deactivated++;
      }
      continue;
    }
    const rate = Number(item.rate) * mult;
    const sell = ceil2(rate * (1 + markup / 100));
    const platform = platformOf(`${item.category} ${item.name}`);
    const cat = await prisma.category.upsert({ where: { name: platform }, update: {}, create: { name: platform } });
    const min = Math.max(1, parseInt(item.min, 10) || 1), max = Math.max(min, parseInt(item.max, 10) || min);
    const common = { name: String(item.name).slice(0, 160), category: platform, categoryId: cat.id,
      description: String(item.desc || item.description || item.category || "").slice(0, 2000),
      minQuantity: min, maxQuantity: max, providerRate: rate, noDropVerified: true, noDropSource: "FILTER", noDropNote: verdict.reason };
    if (existing) {
      await prisma.service.update({ where: { id: existing.id }, data: { ...common,
        ...(existing.priceLocked ? {} : { pricePer1000: sell }) } });
    } else {
      await prisma.service.create({ data: { ...common, pricePer1000: sell, providerId: prov.id, providerServiceId, isActive: true } });
    }
    stats.accepted++;
  }
  await prisma.provider.update({ where: { id: prov.id }, data: { lastSyncAt: new Date() } });
  return stats;
}
module.exports = { syncProvider, platformOf };
