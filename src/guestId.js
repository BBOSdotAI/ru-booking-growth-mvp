// CCCD / booker-name parsing for lodging check-in. Pure functions, no DB.

// 12 digits, contiguous or grouped 3-3-3-3 (so "0903123456 22" is not read as an ID).
const ID_LIKE = /(?<!\d)(?:\d{12}|\d{3}([ .-])\d{3}\1\d{3}\1\d{3})(?!\d)/g;
// Province 001–096, then gender/century digit 0–3, then birth year + 6 digits.
const CCCD = /^0(?:0[1-9]|[1-8]\d|9[0-6])[0-3]\d{8}$/;

export function extractCccd(text = '') {
  for (const m of String(text).matchAll(ID_LIKE)) {
    const digits = m[0].replace(/\D/g, '');
    if (CCCD.test(digits)) return digits;
  }
  return '';
}

export function maskCccd(id = '') {
  return id ? `${id.slice(0, 3)}${'*'.repeat(id.length - 5)}${id.slice(-2)}` : '';
}

// Masks every 12-digit run, valid or not. `strict` (while asking for the ID) also masks mistyped lengths.
export function redactIdNumbers(text = '', { strict = false } = {}) {
  const out = String(text).replace(ID_LIKE, (m) => maskCccd(m.replace(/\D/g, '')));
  return strict ? out.replace(/(?<![\d+])\d{9,}/g, maskCccd) : out;
}

// 2–6 letter words. Without a "tên" label or an ID alongside, every word must be capitalised.
export function extractGuestName(text = '', { trusted = false } = {}) {
  let s = String(text).normalize('NFC');
  const hasId = ID_LIKE.test(s);
  ID_LIKE.lastIndex = 0;
  s = s.replace(ID_LIKE, ' ').replace(/(?:số\s+)?(?:cccd|căn cước(?: công dân)?)(?:\s+số)?/gi, ' ').trim();
  const label = s.match(/^(?:(?:mình|tôi|em|anh|chị)\s+)?(?:họ\s*(?:và\s*)?tên|tên)(?:\s+là)?(?![\p{L}])/iu);
  if (label) s = s.slice(label[0].length);
  const words = s.replace(/[,.:;\-|/]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 6 || !words.every((w) => /^[\p{L}']+$/u.test(w))) return '';
  if (!trusted && !hasId && !label && !words.every((w) => w[0] === w[0].toUpperCase())) return '';
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}
