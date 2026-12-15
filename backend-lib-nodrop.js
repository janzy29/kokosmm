// Filter No Drop: layanan hanya lolos jika teksnya eksplisit menyatakan No Drop / Permanen
// DAN tidak ada kata "drop" lain yang menandakan risiko (mis. "low drop", "may drop").
const POSITIVE_DROP = /\b(?:no|non|zero|anti|without)[\s_-]*drop(?:s|ped|ping)?\b|\bnodrop\b|\bnon[\s_-]?drop\b/gi;
const PERMANENT = /\b(?:permanent|permanen|lifetime|seumur hidup)\b/i;
const RISK_WORDS = /\b(?:drop|drops|dropped|dropping|unstable|not guaranteed|no guarantee|tanpa garansi|bisa turun|might|may fall)\b/i;
const NEGATED_PERMANENT = /\b(?:not|bukan|tidak|non)[\s_-]*(?:permanent|permanen|lifetime)\b/i;

function classify({ name = "", category = "", description = "" } = {}) {
  const text = `${name} ${category} ${description}`.toLowerCase();
  const hasNoDrop = new RegExp(POSITIVE_DROP.source, "i").test(text);
  const hasPermanent = PERMANENT.test(text) && !NEGATED_PERMANENT.test(text);
  if (!hasNoDrop && !hasPermanent) {
    return { ok: false, reason: "Tidak ada jaminan No Drop/Permanen pada nama atau deskripsi." };
  }
  const stripped = text.replace(POSITIVE_DROP, " ");
  if (RISK_WORDS.test(stripped)) {
    return { ok: false, reason: "Ada indikasi drop/tanpa garansi pada teks layanan." };
  }
  if (NEGATED_PERMANENT.test(text)) {
    return { ok: false, reason: "Teks menyatakan layanan bukan permanen." };
  }
  return { ok: true, reason: hasNoDrop ? "Terdeteksi No Drop." : "Terdeteksi Permanen." };
}
module.exports = { classify };
