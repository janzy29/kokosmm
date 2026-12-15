const test = require("node:test");
const assert = require("node:assert/strict");
process.env.DATABASE_URL = "postgresql://x"; process.env.JWT_SECRET = "x".repeat(40);

function setup(providerList, existing = []) {
  const services = existing.map((s, i) => ({ id: "s" + i, ...s }));
  const cats = {};
  const fake = {
    service: {
      findUnique: async ({ where }) => { const k = where.providerId_providerServiceId; return services.find(s => s.providerId === k.providerId && s.providerServiceId === k.providerServiceId) || null; },
      create: async ({ data }) => { services.push({ id: "n" + services.length, ...data }); },
      update: async ({ where, data }) => Object.assign(services.find(s => s.id === where.id), data)
    },
    category: { upsert: async ({ where, create }) => (cats[where.name] ||= { id: "c" + where.name, ...create }) },
    provider: { update: async () => ({}) }
  };
  const mod = n => require.resolve(n);
  require.cache[mod("./backend-db")] = { id: mod("./backend-db"), filename: mod("./backend-db"), loaded: true, exports: fake };
  require.cache[mod("./backend-lib/provider")] = { id: mod("./backend-lib/provider"), filename: mod("./backend-lib/provider"), loaded: true, exports: { listServices: async () => providerList } };
  delete require.cache[mod("./backend-lib/sync")];
  return { services, sync: require("./backend-lib-sync.js") };
}
const prov = { id: "p1", markupPercent: 30, rateMultiplier: 1 };

test("hanya layanan No Drop yang masuk katalog, harga = rate x markup", async () => {
  const { services, sync } = setup([
    { service: 1, name: "Instagram Followers [No Drop]", category: "Instagram", rate: "10", min: "10", max: "1000" },
    { service: 2, name: "Instagram Followers Fast", category: "Instagram", rate: "5", min: "10", max: "1000" },
    { service: 3, name: "TikTok Likes Non Drop Lifetime", category: "TikTok", rate: "2.5", min: "50", max: "5000" },
    { service: 4, name: "YT Subs Low Drop", category: "YouTube", rate: "20", min: "10", max: "100" }
  ]);
  const r = await sync.syncProvider(prov);
  assert.deepEqual([r.total, r.accepted, r.rejected], [4, 2, 2]);
  assert.equal(services.length, 2);
  assert.ok(services.every(s => s.noDropVerified && s.isActive));
  assert.equal(services.find(s => s.providerServiceId === "1").pricePer1000, 13);
  assert.equal(services.find(s => s.providerServiceId === "3").category, "TikTok");
});
test("layanan lolos lalu berubah jadi tidak No Drop -> dinonaktifkan", async () => {
  const { services, sync } = setup([{ service: 1, name: "Instagram Followers (some drop)", category: "Instagram", rate: "10", min: "10", max: "100" }],
    [{ providerId: "p1", providerServiceId: "1", isActive: true, noDropVerified: true, noDropSource: "FILTER" }]);
  const r = await sync.syncProvider(prov);
  assert.equal(r.deactivated, 1); assert.equal(services[0].isActive, false); assert.equal(services[0].noDropVerified, false);
});
test("harga terkunci tidak ditimpa saat sync", async () => {
  const { services, sync } = setup([{ service: 1, name: "IG No Drop", category: "Instagram", rate: "10", min: "10", max: "100" }],
    [{ providerId: "p1", providerServiceId: "1", isActive: true, noDropVerified: true, noDropSource: "FILTER", priceLocked: true, pricePer1000: 99999 }]);
  await sync.syncProvider(prov);
  assert.equal(services[0].pricePer1000, 99999);
});
test("override owner tidak dinonaktifkan oleh filter", async () => {
  const { services, sync } = setup([{ service: 1, name: "IG Followers", category: "Instagram", rate: "10", min: "10", max: "100" }],
    [{ providerId: "p1", providerServiceId: "1", isActive: true, noDropVerified: true, noDropSource: "OWNER" }]);
  const r = await sync.syncProvider(prov);
  assert.equal(r.deactivated, 0); assert.equal(services[0].isActive, true);
});
