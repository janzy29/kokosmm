const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const ceil2 = n => Math.ceil(Number(n) * 100 - 1e-9) / 100;
function httpError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}
module.exports = { round2, ceil2, httpError };
