const { getPaymentSettings } = require("./backend-lib-app-settings.js");
const BASE = "https://app.pakasir.com/api/v2";
async function request(url, options = {}) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(15000), redirect: "error" });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.error || `PAKASIR_HTTP_${r.status}`);
  return data;
}
async function createTransaction(orderId, amount) {
  const s = await getPaymentSettings();
  if (!s.autoEnabled || !s.project || !s.apiKey) throw new Error("AUTO_DEPOSIT_NOT_CONFIGURED");
  const method = "payment_link";
  const data = await request(`${BASE}/create-transaction/${encodeURIComponent(s.project)}/${encodeURIComponent(orderId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": s.apiKey },
    body: JSON.stringify({ method, amount })
  });
  let paymentUrl = data.payment_link || null;
  if (paymentUrl && s.qrisOnly) paymentUrl += (paymentUrl.includes("?") ? "&" : "?") + "qris_only=1";
  return { ...data, paymentUrl };
}
async function getTransactionStatus(txnId) {
  const s = await getPaymentSettings();
  if (!s.project || !s.apiKey) throw new Error("PAKASIR_NOT_CONFIGURED");
  return request(`${BASE}/transaction-status/${encodeURIComponent(s.project)}/${encodeURIComponent(txnId)}`, {
    headers: { "X-Api-Key": s.apiKey }
  });
}
module.exports = { createTransaction, getTransactionStatus };
