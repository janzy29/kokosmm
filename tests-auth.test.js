const test = require("node:test");
const assert = require("node:assert/strict");

test("email validation contract rejects malformed email", () => {
  const { loginSchema } = require("./backend-validators-auth.js");
  assert.equal(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success, false);
});

test("registration requires a sufficiently long password", () => {
  const { registerSchema } = require("./backend-validators-auth.js");
  assert.equal(registerSchema.safeParse({
    name: "Test User", email: "test@example.com", password: "short"
  }).success, false);
});
