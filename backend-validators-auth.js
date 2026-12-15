const { z } = require("zod");

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().max(190),
  password: z.string().min(10).max(128),
  referralCode: z.string().trim().max(60).optional()
});

const loginSchema = z.object({
  email: z.email().max(190),
  password: z.string().min(1).max(128)
});
module.exports = { registerSchema, loginSchema };
