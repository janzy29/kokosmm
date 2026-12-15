// Adapter generik untuk panel SMM berformat "API v2" (action=services|add|status|balance).
const net = require("node:net");

class ProviderError extends Error {
  constructor(message, definitive) { super(message); this.definitive = definitive; }
}

function assertSafeUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new ProviderError("URL provider tidak valid", true); }
  if (u.protocol !== "https:") throw new ProviderError("URL provider wajib https", true);
  const host = u.hostname.toLowerCase();
  const privateV4 = /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/;
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") ||
      (net.isIP(host) && (privateV4.test(host) || host === "::1" || host.startsWith("fc") || host.startsWith("fd")))) {
    throw new ProviderError("Host provider tidak diizinkan", true);
  }
  return u.toString();
}

async function call(provider, params) {
  const url = assertSafeUrl(provider.apiUrl);
  let data;
  try {
    const res = await fetch(url, {
      method: "POST",
      body: new URLSearchParams({ key: provider.apiKey, ...params }),
      signal: AbortSignal.timeout(20000),
      redirect: "error"
    });
    data = await res.json();
  } catch (err) {
    throw new ProviderError(`Provider tidak dapat dihubungi: ${err.message}`, false);
  }
  if (data && data.error) throw new ProviderError(String(data.error), true);
  return data;
}

module.exports = {
  ProviderError,
  assertSafeUrl,
  listServices: p => call(p, { action: "services" }),
  balance: p => call(p, { action: "balance" }),
  addOrder: (p, { service, link, quantity }) => call(p, { action: "add", service, link, quantity }),
  orderStatus: (p, id) => call(p, { action: "status", order: id })
};
