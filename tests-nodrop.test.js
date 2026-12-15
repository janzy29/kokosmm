const test = require("node:test");
const assert = require("node:assert");
const { classify } = require("./backend-lib-nodrop.js");

test("lolos: No Drop eksplisit", () => {
  for (const name of ["Instagram Followers [No Drop] Real", "TikTok Likes NonDrop 30D", "IG Followers - Non-Drop - Lifetime", "Telegram Members Permanent", "YT Subs no drop"])
    assert.equal(classify({ name }).ok, true, name);
});
test("ditolak: tidak ada jaminan", () => {
  for (const name of ["Instagram Followers Fast", "TikTok Views 100K", "Telegram Members Refill 30D"])
    assert.equal(classify({ name }).ok, false, name);
});
test("ditolak: ada indikasi drop", () => {
  for (const name of ["IG Followers Low Drop", "Followers No Drop but may drop 5%", "TikTok Likes drop rate 10%", "IG Followers Not Permanent", "Followers Permanent - not guaranteed"])
    assert.equal(classify({ name }).ok, false, name);
});
test("deskripsi ikut diperiksa", () => {
  assert.equal(classify({ name: "IG Followers", description: "No Drop, lifetime" }).ok, true);
  assert.equal(classify({ name: "IG Followers No Drop", description: "kadang drop 10%" }).ok, false);
});
