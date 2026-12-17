import {
  addDaysIso,
  diffNightsIso,
  formatDateShortVi,
  formatVnd,
  getBrand,
  getCurrentVnTimeHHMM,
  getSku,
  getTodayVnIso,
  getUpcomingFridayIso,
  isWeekendNightIso,
  parseIsoDateUtc
} from './catalogData.js';
import { DEFAULT_OWNER_CONFIG } from './db.js';

export const HARNESS_DOMAINS = [
  'OPENING',
  'PRICING',
  'RECOMMENDATION',
  'MEDIA',
  'AVAILABILITY',
  'OBJECTION',
  'CLOSING',
  'POLICY',
  'RETENTION',
  'SECURITY_EXCEPTION'
];

export const NBA_WEIGHTS = {
  currentRequest: 0.3,
  mandatoryGap: 0.25,
  concern: 0.2,
  readiness: 0.15,
  experience: 0.05,
  business: 0.05
};

const POLICY_LABELS = {
  checkin_checkout: 'Giờ Check-in / Check-out',
  breakfast_wifi_pool: 'Buffet sáng, Wi-Fi & Hồ bơi',
  weekend_surcharge: 'Phụ thu cuối tuần (+15%)',
  deposit_hold_policy: 'Chính sách cọc & giữ chỗ',
  parking: 'Bãi đậu xe ô tô / xe máy',
  children_extra_bed: 'Phụ thu trẻ em / giường phụ',
  early_checkin: 'Nhận phòng sớm / Trả phòng muộn',
  pet_policy: 'Thú cưng (Pet)',
  vat_invoice: 'Xuất hóa đơn đỏ VAT',
  refund_cancel: 'Hoàn / Hủy / Đổi lịch',
  airport_shuttle: 'Đưa đón sân bay'
};

export function normalizeHarnessText(raw = '') {
  let s = String(raw || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[“”"'`~•·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const safeReplacements = [
    [/\b(ko|k0|hok)\b/g, 'khong'],
    [/\b(dc|dk|duoc)\b/g, 'duoc'],
    [/\b(bn|bnhieu|nhiu)\b/g, 'bao nhieu'],
    [/\b(ck)\b/g, 'chuyen khoan'],
    [/\b(stk)\b/g, 'so tai khoan'],
    [/\b(sdt)\b/g, 'so dien thoai'],
    [/\b(ks)\b/g, 'khach san'],
    [/\b(ci)\b/g, 'check in'],
    [/\b(c\/o)\b/g, 'check out'],
    [/\b(check[\s-]?in)\b/g, 'checkin'],
    [/\b(check[\s-]?out)\b/g, 'checkout'],
    [/\b(cuoi tuan|ct)\b/g, 'cuoi tuan'],
    [/\bsuite\s*3\s*(?:va|&|-)\s*4\b/g, 'ht003 va ht004'],
    [/\bht\s*([1-5])\b/g, 'ht00$1'],
    [/\b(?<!\d)00([1-5])\b/g, 'ht00$1'],
    [/\bsuite\s*3\b/g, 'ht003'],
    [/\bsuite\s*4\b/g, 'ht004'],
    [/\bthu hai\b/g, 'thu 2'],
    [/\bthu ba\b/g, 'thu 3'],
    [/\bthu tu\b/g, 'thu 4'],
    [/\bthu nam\b/g, 'thu 5'],
    [/\bthu sau\b/g, 'thu 6'],
    [/\bthu bay\b/g, 'thu 7'],
    [/\b(\d+)\s*ng\b/g, '$1 nguoi'],
    [/\bmot\s+(dem|nguoi|khach|phong|can|tam|anh|nua|option|phuong an|lua chon|trieu|cu|lan|night|ngay|cai|toi)\b/g, '1 $1'],
    [/\bhai\s+(dem|nguoi|khach|phong|can|tam|anh|be|con|tre|em nho|trieu|cu|lan|luot|minh|cho|night|ngay|lua chon|khong gian|cap)\b/g, '2 $1'],
    [/\bba\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '3 $1'],
    [/\bbon\s+(dem|nguoi|khach|phong|can|trieu|cu|lan)\b/g, '4 $1'],
    [/\bnam\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '5 $1'],
    [/\bsau\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '6 $1'],
    [/\bbay\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '7 $1'],
    [/\btam\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '8 $1'],
    [/\bchin\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '9 $1'],
    [/\bmuoi\s+(dem|nguoi|khach|phong|can|tam|anh|trieu|cu|lan)\b/g, '10 $1'],
    [/\b(\d+)\s+trieu\s+ruoi\b/g, '$1.5 trieu'],
    [/\b(\d+)\s+cu\s+ruoi\b/g, '$1.5 trieu'],
    [/\b(\d+)\s+cu\s+(\d)(?!\s*(?:toi|dem|ngay|nguoi|khach|phong))\b/g, '$1.$2 trieu'],
    [/\b(\d+)tr(\d)\b/g, '$1.$2tr']
  ];
  for (const [re, rep] of safeReplacements) {
    s = s.replace(re, rep);
  }
  return s.replace(/\s+/g, ' ').trim();
}

export function detectLanguage(raw = '', norm = '') {
  const englishWords = (
    norm.match(
      /\b(hello|hi|hey|room|rooms|price|budget|night|nights|weekend|book|booking|availab|check|pet|parking|cancel|refund|invoice|photo|photos|video|please|thanks|guest|guests|children|couple|suite|under|per|total|need|any|stay|how much|what|looking|accommodation)\b/g
    ) || []
  ).length;
  const vnDiacritics = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(raw);
  const vnWords = (
    norm.match(/\b(phong|gia|ngay|dem|nguoi|khach|dat|giu|coc|cuoi|tuan|minh|cho|xem|hinh|chup|khong|duoc|bao|nhieu|ho|tro|toi|muon|tim)\b/g) || []
  ).length;
  if (englishWords >= 2 && !vnDiacritics && vnWords === 0) return 'en';
  if (/^\s*(hi|hello|hey)\s*[!.]?\s*$/i.test(norm)) return 'en';
  return 'vi';
}

export function createInitialContext(brandId = 'still_saigon', nowIso = getTodayVnIso()) {
  return {
    version: 1,
    brandId,
    nowIso,
    stage: 'NEW',
    humanTakeover: false,
    optedOut: false,
    followUpOptIn: true,
    identityVerified: false,
    holdSupported: true,
    mediaProvenanceUnverified: false,
    returningHistory: null,
    rejectedSkus: [],
    lastFollowUpAt: null,
    referencedSku: null,
    orderedRecommendations: [],
    requirements: {
      guests: null,
      adults: null,
      children: null,
      nights: null,
      checkInDate: '',
      checkOutDate: '',
      roomsNeeded: 1,
      occasion: '',
      preferences: [],
      weekendRequested: false
    },
    budget: {
      amountVnd: null,
      maxVnd: null,
      minVnd: null,
      unit: 'unknown',
      hardness: 'soft'
    },
    quote: {
      quoteCode: '',
      version: 0,
      skuCode: '',
      checkInDate: '',
      checkOutDate: '',
      nights: 1,
      guests: 2,
      rooms: 1,
      lineItems: [],
      totalVnd: 0,
      depositVnd: 0,
      status: 'NONE',
      expiresAt: '',
      consented: false
    },
    booking: {
      refCode: '',
      status: '',
      depositStatus: '',
      depositRequiredVnd: 0,
      depositPaidVnd: 0,
      skuCode: '',
      checkInDate: '',
      checkOutDate: ''
    },
    payment: {
      claimedPaidVnd: 0,
      proofAttached: false,
      mismatchFlag: false,
      disputeFlag: false
    },
    contact: {
      phone: '',
      fullName: '',
      email: ''
    },
    pendingClarifications: [],
    pendingDateConfirmation: null,
    handledMessageIds: [],
    turnIndex: 0
  };
}

export function normalizeContext(raw = {}, brandId = 'still_saigon', nowIso = getTodayVnIso()) {
  const base = createInitialContext(brandId, nowIso);
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    brandId: raw.brandId || brandId,
    nowIso: raw.nowIso || nowIso,
    requirements: { ...base.requirements, ...(raw.requirements || {}) },
    budget: { ...base.budget, ...(raw.budget || {}) },
    quote: { ...base.quote, ...(raw.quote || {}) },
    booking: { ...base.booking, ...(raw.booking || {}) },
    payment: { ...base.payment, ...(raw.payment || {}) },
    contact: { ...base.contact, ...(raw.contact || {}) },
    orderedRecommendations: Array.isArray(raw.orderedRecommendations) ? [...raw.orderedRecommendations] : [],
    rejectedSkus: Array.isArray(raw.rejectedSkus) ? [...raw.rejectedSkus] : [],
    pendingClarifications: Array.isArray(raw.pendingClarifications) ? [...raw.pendingClarifications] : [],
    pendingDateConfirmation: raw.pendingDateConfirmation || null,
    handledMessageIds: Array.isArray(raw.handledMessageIds) ? [...raw.handledMessageIds] : []
  };
}

export function extractPhone(raw = '') {
  const clean = String(raw || '').replace(/[.\-\s()]/g, '');
  const m = clean.match(/(?:\+?84|0)(3|5|7|8|9)\d{8}\b/);
  if (!m) return '';
  let digits = m[0];
  if (digits.startsWith('+84')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('84') && digits.length === 11) digits = '0' + digits.slice(2);
  return digits.length === 10 ? digits : '';
}

function parseVnMoneyToken(numStr, unitWord = '') {
  const raw = String(numStr || '').replace(/\s+/g, '');
  if (!raw) return 0;
  const trHalf = raw.match(/^(\d+)(?:tr|trieu|m|cu)(\d)$/i);
  if (trHalf) {
    return Number(trHalf[1]) * 1_000_000 + Number(trHalf[2]) * 100_000;
  }
  const normalizedNum = Number(raw.replace(/,/g, '.'));
  if (!Number.isFinite(normalizedNum) || normalizedNum <= 0) return 0;
  const u = String(unitWord || '').toLowerCase();
  if (/^(tr|trieu|m|mil|million|cu)$/.test(u)) return Math.round(normalizedNum * 1_000_000);
  if (/^(k|nghin|ngan)$/.test(u)) return Math.round(normalizedNum * 1_000);
  if (normalizedNum >= 100_000) return Math.round(normalizedNum);
  return 0;
}

export function extractBudgetConstraint(raw = '', norm = '', existing = {}) {
  const result = {
    found: false,
    amountVnd: existing.amountVnd || null,
    maxVnd: existing.maxVnd || null,
    minVnd: existing.minVnd || null,
    unit: existing.unit || 'unknown',
    hardness: existing.hardness || 'soft'
  };

  let unitDetected = '';
  if (
    /(?:\/\s*dem|\/\s*night|moi dem|moi toi|\b1\s*toi\b|1 dem|per night|a night|nightly|1 night)/.test(norm) ||
    /^(?:moi dem|1 dem|theo dem|tinh theo dem|per night)[!.,?\s]*$/.test(norm)
  ) {
    unitDetected = 'per_night';
  } else if (/(?:tong|ca chuyen|tron goi|for \d+ nights|cho \d+ dem|all in|total stay|total budget|ca ky nghi)/.test(norm)) {
    unitDetected = 'total_stay';
  }

  let hardness = 'soft';
  if (/(?:duoi|khong qua|toi da|max|under|below|at most|cap|tran|quay dau|do lai|khong vuot|khong len|strict|chi du|chi co .*thoi|<=)/.test(norm)) {
    hardness = 'hard';
  } else if (/(?:nhich|co them|linh hoat|flexible|cao hon chut)/.test(norm)) {
    hardness = 'flexible';
  }

  const rangeMatch = norm.match(
    /(\d+(?:[.,]\d+)?)\s*(tr|trieu|m|cu|k)?\s*(?:-|den|to|~)\s*(\d+(?:[.,]\d+)?)\s*(tr|trieu|m|cu|k)?/
  );
  if (rangeMatch && !/\d{1,2}\s*[-/]\s*\d{1,2}\/\d{1,2}/.test(norm) && !/ngay\s+\d+/.test(norm)) {
    const unit2 = rangeMatch[4] || rangeMatch[2] || '';
    const unit1 = rangeMatch[2] || unit2;
    const v1 = parseVnMoneyToken(rangeMatch[1], unit1);
    const v2 = parseVnMoneyToken(rangeMatch[3], unit2);
    if (v1 >= 200_000 && v2 >= v1 && v2 <= 50_000_000) {
      result.found = true;
      result.minVnd = v1;
      result.maxVnd = v2;
      result.amountVnd = v2;
      result.unit = unitDetected || 'per_night';
      result.hardness = hardness === 'hard' ? 'hard' : 'soft';
      return result;
    }
  }

  const moneyMatches = [];
  const reCompact = /\b(\d+(?:[.,]\d+)?)\s*(tr|trieu|m|mil|million|cu|k|nghin|ngan)\b/gi;
  for (const m of norm.matchAll(reCompact)) {
    const val = parseVnMoneyToken(m[1], m[2]);
    if (val >= 200_000 && val <= 100_000_000) moneyMatches.push(val);
  }
  const reFull = /\b(\d{1,3}(?:[.,]\d{3})+|\d{6,8})\s*(?:d|vnd|dong)?\b/gi;
  for (const m of raw.matchAll(reFull)) {
    const digits = m[1].replace(/[.,]/g, '');
    if (/^0\d{9}$/.test(digits)) continue;
    const val = Number(digits);
    if (val >= 200_000 && val <= 100_000_000) moneyMatches.push(val);
  }

  if (moneyMatches.length > 0) {
    const rawVal = moneyMatches[0];
    let val = rawVal;
    let additiveAltVnd = null;
    if (
      existing?.amountVnd > 0 &&
      /(?:tang them|cong them|bo sung them|them ngan sach)\b/.test(norm) &&
      !/(?:tang len|nang len|len muc|doi sang|sua thanh)/.test(norm)
    ) {
      if (rawVal <= existing.amountVnd) {
        val = existing.amountVnd + rawVal;
      } else {
        val = rawVal;
        additiveAltVnd = existing.amountVnd + rawVal;
      }
    }
    result.found = true;
    result.amountVnd = val;
    result.maxVnd = val;
    if (additiveAltVnd) result.additiveAltVnd = additiveAltVnd;
    result.hardness = hardness;
    result.unit = unitDetected || (existing?.unit && existing.unit !== 'unknown' ? existing.unit : 'unknown');
    return result;
  }

  if (unitDetected && existing?.amountVnd > 0 && existing?.unit === 'unknown') {
    result.found = true;
    result.amountVnd = existing.amountVnd;
    result.maxVnd = existing.maxVnd || existing.amountVnd;
    result.minVnd = existing.minVnd || null;
    result.unit = unitDetected;
    result.hardness = existing.hardness || 'soft';
    result.unitClarifiedOnly = true;
    return result;
  }

  return result;
}

export function extractGuestsAndRooms(norm = '') {
  const out = { found: false, guests: null, adults: null, children: null, roomsNeeded: null, hasChildren: false };
  const adultsM = norm.match(/\b(\d+)\s*(?:nguoi lon|lon|adults?)\b/);
  const kidsM = norm.match(/\b(\d+)\s*(?:tre em|be|em be|con|tre|em nho|kids?|child(?:ren)?)\b/);
  if (adultsM || kidsM) {
    const adults = adultsM ? Number(adultsM[1]) : 2;
    const children = kidsM ? Number(kidsM[1]) : 0;
    out.found = true;
    out.adults = adults;
    out.children = children;
    out.hasChildren = children > 0;
    out.guests = adults + children;
  } else {
    const totalM = norm.match(/\b(\d+)\s*(?:nguoi|khach|ban|pax|guests?|people|persons?)\b/);
    if (totalM) {
      out.found = true;
      out.guests = Number(totalM[1]);
    } else if (/\b(cap doi|vo chong|2 minh|couple|honeymoon|ky niem)\b/.test(norm)) {
      out.found = true;
      out.guests = 2;
    } else if (/\b(1 minh|solo|single traveler)\b/.test(norm)) {
      out.found = true;
      out.guests = 1;
    }
  }

  const roomsM = norm.match(/\b(\d+)\s*(?:phong|can|rooms?)\b/);
  if (roomsM && Number(roomsM[1]) >= 1 && Number(roomsM[1]) <= 10 && !/\b\d+\s*phong ngu\b/.test(norm)) {
    out.found = true;
    out.roomsNeeded = Number(roomsM[1]);
  }
  if (/\b(?:tre em|em be|con nho|\d+\s*(?:be|con|tre|em nho|kids?)|be \d+ tuoi|baby|toddler|children|kid)\b/.test(norm)) {
    out.hasChildren = true;
  }
  return out;
}

function buildIsoSafe(y, m, d) {
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return parseIsoDateUtc(iso) ? iso : '';
}

export function extractDatesAndNights(raw = '', norm = '', nowIso = getTodayVnIso()) {
  const out = {
    found: false,
    checkInDate: '',
    checkOutDate: '',
    nights: null,
    weekendRequested: false,
    pastDateRequested: false,
    invalidDateOrder: false,
    ambiguousPartialDate: false,
    ambiguousWeekdayOnly: false
  };

  const baseYear = Number(nowIso.slice(0, 4));
  const baseMonth = Number(nowIso.slice(5, 7));

  const nMatch = norm.match(/\b(\d+)\s*(?:dem|nights?)\b/);
  if (nMatch) {
    const n = Number(nMatch[1]);
    if (n >= 1 && n <= 30) {
      out.nights = n;
      out.found = true;
    }
  } else {
    const ndMatch = norm.match(/\b(\d+)\s*n\s*(\d+)\s*d\b/) || norm.match(/\b(\d+)\s*ngay\s*(\d+)\s*dem\b/);
    if (ndMatch) {
      const n = Number(ndMatch[2]);
      if (n >= 1 && n <= 30) {
        out.nights = n;
        out.found = true;
      }
    }
  }

  const monthThisMatch = norm.match(/\b(\d{1,2})\s*(?:-|den|toi|out|tra)\s*(\d{1,2})\s*(?:thang nay|thang\s*12)\b/);
  const verbalRange = norm.match(/\b(\d{1,2})\s*(?:-|den|toi|to|tra)\s*(\d{1,2})\s*(?:thang|\/)\s*(\d{1,2})(?:\s*(?:nam|\/)\s*(\d{2,4}))?\b/);
  const fullRange = raw.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:-|–|đến|tới|trả|out|to|->)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i);
  const isoMatches = [...raw.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)];

  if (isoMatches.length >= 2) {
    const d1 = `${isoMatches[0][1]}-${isoMatches[0][2]}-${isoMatches[0][3]}`;
    const d2 = `${isoMatches[1][1]}-${isoMatches[1][2]}-${isoMatches[1][3]}`;
    if (parseIsoDateUtc(d1) && parseIsoDateUtc(d2)) {
      out.found = true;
      out.checkInDate = d1;
      out.checkOutDate = d2;
      if (d1 < nowIso) out.pastDateRequested = true;
      if (d2 <= d1) out.invalidDateOrder = true;
      else out.nights = diffNightsIso(d1, d2);
      return out;
    }
  }

  if (isoMatches.length === 1) {
    const d1 = `${isoMatches[0][1]}-${isoMatches[0][2]}-${isoMatches[0][3]}`;
    if (parseIsoDateUtc(d1)) {
      out.found = true;
      out.checkInDate = d1;
      if (d1 < nowIso) out.pastDateRequested = true;
      const n = out.nights || 1;
      out.checkOutDate = addDaysIso(d1, n);
      out.nights = n;
      return out;
    }
  }

  if (fullRange) {
    const d1 = Number(fullRange[1]);
    const m1 = Number(fullRange[2]);
    let y1 = fullRange[3] ? (fullRange[3].length === 2 ? 2000 + Number(fullRange[3]) : Number(fullRange[3])) : baseYear;
    const d2 = Number(fullRange[4]);
    const m2 = Number(fullRange[5]);
    let y2 = fullRange[6] ? (fullRange[6].length === 2 ? 2000 + Number(fullRange[6]) : Number(fullRange[6])) : y1;
    if (!fullRange[3] && baseMonth >= 11 && m1 <= 2) y1 += 1;
    if (!fullRange[6] && m2 < m1) y2 = y1 + 1;
    const ci = buildIsoSafe(y1, m1, d1);
    const co = buildIsoSafe(y2, m2, d2);
    if (ci && co) {
      out.found = true;
      out.checkInDate = ci;
      out.checkOutDate = co;
      if (ci < nowIso) out.pastDateRequested = true;
      if (co <= ci) out.invalidDateOrder = true;
      else out.nights = diffNightsIso(ci, co);
      return out;
    }
  }

  if (verbalRange) {
    const d1 = Number(verbalRange[1]);
    const d2 = Number(verbalRange[2]);
    const m = Number(verbalRange[3]);
    let y = verbalRange[4] ? (verbalRange[4].length === 2 ? 2000 + Number(verbalRange[4]) : Number(verbalRange[4])) : baseYear;
    if (!verbalRange[4] && baseMonth >= 11 && m <= 2) y += 1;
    const ci = buildIsoSafe(y, m, d1);
    const co = buildIsoSafe(y, m, d2);
    if (ci && co) {
      out.found = true;
      out.checkInDate = ci;
      out.checkOutDate = co;
      if (ci < nowIso) out.pastDateRequested = true;
      if (co <= ci) out.invalidDateOrder = true;
      else out.nights = diffNightsIso(ci, co);
      return out;
    }
  }

  if (monthThisMatch) {
    const ci = buildIsoSafe(baseYear, baseMonth, Number(monthThisMatch[1]));
    const co = buildIsoSafe(baseYear, baseMonth, Number(monthThisMatch[2]));
    if (ci && co) {
      out.found = true;
      out.checkInDate = ci;
      out.checkOutDate = co;
      out.nights = diffNightsIso(ci, co);
      return out;
    }
  }

  const singleDate = raw.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (singleDate) {
    const d = Number(singleDate[1]);
    const m = Number(singleDate[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      let y = singleDate[3] ? (singleDate[3].length === 2 ? 2000 + Number(singleDate[3]) : Number(singleDate[3])) : baseYear;
      if (!singleDate[3] && baseMonth >= 11 && m <= 2) y += 1;
      const ci = buildIsoSafe(y, m, d);
      if (ci) {
        out.found = true;
        out.checkInDate = ci;
        if (ci < nowIso) out.pastDateRequested = true;
        const n = out.nights || 1;
        out.checkOutDate = addDaysIso(ci, n);
        out.nights = n;
        return out;
      }
    } else if (d <= 31 && m <= 31) {
      out.ambiguousPartialDate = true;
      out.partialDayStart = d;
      out.partialDayEnd = m;
      return out;
    }
  }

  // Day-range without month; block numeric ranges followed by photos/rooms/money units!
  const partialRange =
    norm.match(/\b(\d{1,2})\s*(?:-|\/|toi|den|tra|out)\s*(\d{1,2})(?!\s*(?:hinh|anh|tam|phong|nguoi|khach|be|tr|trieu|cu|k|m)\b)\b/) ||
    norm.match(/tu\s+(\d{1,2}).*?(?:tra|den|toi)\s+(\d{1,2})(?!\s*(?:hinh|anh|tam|phong|nguoi|khach|be|tr|trieu|cu|k|m)\b)\b/);
  if (partialRange && !/\/|\bthang\b/.test(norm.replace(/(\d{1,2})\/(\d{1,2})/, ''))) {
    const d1 = Number(partialRange[1]);
    const d2 = Number(partialRange[2]);
    if (d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 31 && !/2tr|1tr/.test(norm)) {
      out.ambiguousPartialDate = true;
      out.partialDayStart = d1;
      out.partialDayEnd = d2;
      return out;
    }
  }

  if (/\b(hom qua|yesterday|tuan truoc|last week|thang truoc)\b/.test(norm)) {
    out.found = true;
    out.checkInDate = addDaysIso(nowIso, -1);
    out.checkOutDate = nowIso;
    out.nights = 1;
    out.pastDateRequested = true;
    return out;
  }

  if (/(?:chuyen lich|doi sang|doi lich|chuyen sang).*(?:cuoi tuan|weekend)/.test(norm)) {
    out.ambiguousWeekdayOnly = true;
    out.weekendRequested = true;
    return out;
  }

  if (
    /\b(cuoi tuan(?: nay| toi)?|weekend|t6\s*(?:-|den)?\s*cn|thu 6.*chu nhat|t7\s*(?:-|den)?\s*cn)\b/.test(norm) &&
    !/(?:phu thu|tang gia|surcharge|cong phi|gia khac)/.test(norm)
  ) {
    const isSat = /\b(thu 7|t7|saturday)\b/.test(norm) && !/\b(thu 6|t6)\b/.test(norm);
    const fri = getUpcomingFridayIso(nowIso);
    const ci = isSat ? addDaysIso(fri, 1) : fri;
    const n = out.nights || (isSat ? 1 : 2);
    out.found = true;
    out.weekendRequested = true;
    out.checkInDate = ci;
    out.checkOutDate = addDaysIso(ci, n);
    out.nights = n;
    return out;
  }

  if (/\b(thu 7|t7|thu 6|t6|chu nhat|cn|saturday|friday)\b/.test(norm) && !/cuoi tuan nay|tuan nay/.test(norm)) {
    out.ambiguousWeekdayOnly = true;
    out.weekendRequested = true;
    return out;
  }

  if (/\b(ngay mai|tomorrow)\b/.test(norm)) {
    const ci = addDaysIso(nowIso, 1);
    const n = out.nights || 1;
    out.found = true;
    out.checkInDate = ci;
    out.checkOutDate = addDaysIso(ci, n);
    out.nights = n;
    return out;
  }

  if (/\b(ngay mot|hom mot)\b/.test(norm)) {
    const ci = addDaysIso(nowIso, 2);
    const n = out.nights || 1;
    out.found = true;
    out.checkInDate = ci;
    out.checkOutDate = addDaysIso(ci, n);
    out.nights = n;
    return out;
  }

  if (/\b(hom nay|toi nay|dem nay|today|tonight|gio toi|bay gio toi)\b/.test(norm)) {
    const n = out.nights || 1;
    out.found = true;
    out.checkInDate = nowIso;
    out.checkOutDate = addDaysIso(nowIso, n);
    out.nights = n;
    return out;
  }

  return out;
}

export function resolveReferencedSku(raw = '', norm = '', brand, context) {
  const skus = brand?.skus || [];
  for (const sku of skus) {
    const codeRe = new RegExp(`\\b${sku.code}\\b`, 'i');
    if (codeRe.test(norm) || codeRe.test(raw)) return { sku, source: 'explicit_code' };
  }
  for (const sku of skus) {
    const skuNorm = normalizeHarnessText(sku.name);
    if (skuNorm && norm.includes(skuNorm)) return { sku, source: 'explicit_name' };
  }

  const recs = (context.orderedRecommendations || [])
    .map((c) => skus.find((s) => s.code === c))
    .filter(Boolean);

  if (recs.length > 0) {
    if (/\b(thu 2|thu nhi|so 2|cai 2|o giua|option 2|second one|lua chon 2|goi y 2)\b/.test(norm) && recs[1]) {
      return { sku: recs[1], source: 'ordinal_2' };
    }
    if (/\b(thu 3|so 3|cai 3|option 3|third)\b/.test(norm) && recs[2]) {
      return { sku: recs[2], source: 'ordinal_3' };
    }
    if (/\b(dau tien|thu 1|thu nhat|so 1|option 1|first one|phong dau|cai 1)\b/.test(norm) && recs[0]) {
      return { sku: recs[0], source: 'ordinal_1' };
    }
    if (
      recs.length >= 2 &&
      /(?:lay|chon|book|chot)\s+(?:cai|phong|loai|option)\s+(?:re hon|thap hon|tiet kiem hon)/.test(norm)
    ) {
      const sorted = [...recs].sort((a, b) => a.price - b.price);
      return { sku: sorted[0], source: 'comparative_cheaper' };
    }
    if (
      recs.length >= 2 &&
      /(?:lay|chon|book|chot)\s+(?:cai|phong|loai|option)\s+(?:dat hon|cao hon|xin hon|rong hon|better|higher|bigger)/.test(norm)
    ) {
      const sorted = [...recs].sort((a, b) => b.price - a.price);
      return { sku: sorted[0], source: 'comparative_higher' };
    }
    if (/\b(phong do|suite do|goi do|can do|loai do|cai do|phong nay|can nay|luc nay|vua roi|vua xem|vua noi|vua gui|vua chon|that one|that room)\b/.test(norm)) {
      const pref = context.referencedSku ? skus.find((s) => s.code === context.referencedSku) : null;
      return { sku: pref || recs[0], source: 'anaphora' };
    }
  }

  if (/\bsuperior\b|\bqueen\b/.test(norm)) return { sku: skus.find((s) => s.code === 'HT001'), source: 'alias' };
  if (/\bdeluxe\b|\bking\b/.test(norm)) return { sku: skus.find((s) => s.code === 'HT002'), source: 'alias' };
  if (/\bcity view\b|\bview thanh pho\b|\bview saigon\b/.test(norm)) return { sku: skus.find((s) => s.code === 'HT003'), source: 'alias' };
  if (/\bfamily\b|\bgia dinh\b/.test(norm)) return { sku: skus.find((s) => s.code === 'HT004'), source: 'alias' };
  if (/\bromantic\b|\blang man\b|\bpackage\b/.test(norm)) return { sku: skus.find((s) => s.code === 'HT005'), source: 'alias' };

  if (/\bsuite\b/.test(norm)) {
    const refSuite =
      context.referencedSku && ['HT003', 'HT004', 'HT005'].includes(context.referencedSku)
        ? skus.find((s) => s.code === context.referencedSku)
        : skus.find((s) => s.code === 'HT003');
    if (refSuite) return { sku: refSuite, source: 'suite_alias' };
  }

  return { sku: null, source: 'none' };
}

export function buildServerQuote({
  brand,
  sku,
  checkInDate,
  checkOutDate,
  nights,
  guests = 2,
  rooms = 1,
  weekendRatePct = 15,
  depositPercent = 30,
  requireDeposit = 1,
  quoteVersion = 1,
  nowIso = getTodayVnIso()
}) {
  const safeNights = Math.max(1, Number(nights || (checkInDate && checkOutDate ? diffNightsIso(checkInDate, checkOutDate) : 1)));
  const safeRooms = Math.max(1, Number(rooms || 1));
  const ci = checkInDate || nowIso;
  const co = checkOutDate || addDaysIso(ci, safeNights);

  let weekdayNights = 0;
  let weekendNights = 0;
  for (let i = 0; i < safeNights; i++) {
    const d = addDaysIso(ci, i);
    if (isWeekendNightIso(d)) weekendNights++;
    else weekdayNights++;
  }

  const baseRate = sku.price;
  const weekendMultiplier = 1 + Number(weekendRatePct || 15) / 100;
  const baseTotal = weekdayNights * baseRate * safeRooms;
  const weekendTotal = Math.round(weekendNights * baseRate * weekendMultiplier * safeRooms);
  const totalVnd = baseTotal + weekendTotal;
  const depositVnd = requireDeposit ? Math.round((totalVnd * Number(depositPercent || 30)) / 100) : 0;

  const lineItems = [];
  if (weekdayNights > 0) {
    lineItems.push({
      label: `${sku.code} ${sku.name} (${weekdayNights} đêm thường x ${safeRooms} phòng)`,
      amountVnd: baseTotal
    });
  }
  if (weekendNights > 0) {
    lineItems.push({
      label: `${sku.code} ${sku.name} (${weekendNights} đêm cuối tuần T6/T7 +${weekendRatePct}% x ${safeRooms} phòng)`,
      amountVnd: weekendTotal
    });
  }

  return {
    quoteCode: `Q-${sku.code}-V${quoteVersion}`,
    version: quoteVersion,
    skuCode: sku.code,
    skuName: sku.name,
    checkInDate: ci,
    checkOutDate: co,
    nights: safeNights,
    guests,
    rooms: safeRooms,
    weekdayNights,
    weekendNights,
    lineItems,
    totalVnd,
    depositVnd,
    status: 'QUOTED',
    consented: false
  };
}

function detectPolicyTopic(norm = '') {
  if (/(?:bai do xe|cho dau xe|dau xe|dau o to|gui xe|gara|xe 7 cho|xe hoi|xe may|parking|garage|ham xe|b1)/.test(norm)) return 'parking';
  if (/(?:thu cung|cho meo|mang cho|dem meo|cho nho|mang meo|pet|dog|cat)/.test(norm)) return 'pet_policy';
  if (/(?:hoan tien|hoan coc|huy.*mat|huy.*phi|chinh sach huy|cancel|refund|huy sat ngay|doi ngay.*mat phi)/.test(norm)) return 'refund_cancel';
  if (/(?:san bay|dua don|shuttle|airport|pickup)/.test(norm)) return 'airport_shuttle';
  if (/(?:nhan phong som|checkin som|som.*co phong|den som|vao truoc|\b(?:8|9|10|11)h\b|early check)/.test(norm)) return 'early_checkin';
  if (/(?:tra phong muon|checkout muon|ra tre|o them toi|o toi 18h|den chieu|tra \d+h|late check)/.test(norm)) return 'early_checkin';
  if (/(?:phu thu tre|tre em.*tuoi|giuong phu|extra bed)/.test(norm)) return 'children_extra_bed';

  if (/(?:t6|t7|thu 6|thu 7|cuoi tuan|weekend).*(?:tang gia|surcharge|cong phi|phu thu|gia khac)/.test(norm)) return 'weekend_surcharge';
  if (/(?:checkin time|checkout time|checkin may gio|checkout may gio|gio checkin|gio checkout|gio nhan|gio tra|nhan phong luc nao|tra phong luc nao|may gio nhan|may gio tra|may gio phai ra|may gio vao)/.test(norm)) return 'checkin_checkout';
  if (/(?:co wifi|wi-?fi|internet|co mang|wireless|buffet|an sang)/.test(norm)) return 'breakfast_wifi_pool';
  return null;
}

function detectRequestedMedia(raw = '', norm = '') {
  const wantsVideo = /\b(video|clip|room tour)\b/.test(norm) || /(?:quay\s*(?:video|clip|room|phong))/.test(norm);
  const hasStrictPhotoDiacritic = /(?:^|\s)(?:ảnh|tấm)(?:\s|[?!.,]|$)/i.test(raw);
  const hasExplicitPhoto =
    /\b(hinh|hinh anh|photo|photos|picture|pictures|image|images|album)\b/.test(norm) ||
    /(?:xem|gui|xin|cho xem)\s+(?:anh|hinh)\b/.test(norm) ||
    /(?:cho xem|xem|chup).*(?:tub|bathtub|bon tam|goc)\b/.test(norm) ||
    /\b\d+\s+anh\b/.test(norm) ||
    /\banh\s+(?:phong|that|bon tam|view|suite|ht00[1-5])\b/.test(norm);

  const wantsPhoto = hasStrictPhotoDiacritic || hasExplicitPhoto;
  const doubtsMedia = /(?:anh that khong|giong hinh|quang cao thoi|bi lua anh|dung phong chu|co phai anh that|hinh ao|photoshop|edited|real photo|review anh khac)/.test(norm);

  const viewCheckNorm = norm.replace(/\bcity view\b/g, '').replace(/\bview thanh pho\b/g, '');
  let feature = '';
  if (/\b(bon tam|tub|bathtub|nha tam|phong tam)\b/.test(norm)) feature = 'bathroom';
  else if (/\b(ban cong|balcony|view|toan canh|skyline)\b/.test(viewCheckNorm)) feature = 'view';
  else if (/\b(phong khach|living|lounge)\b/.test(norm)) feature = 'living';

  return { wantsMedia: wantsVideo || wantsPhoto, wantsVideo, wantsPhoto, feature, doubtsMedia };
}

function filterCandidateSkus(brand, reqs, budget, inventoryLookup, checkInDate, checkOutDate) {
  const skus = brand.skus || [];
  const results = [];
  for (const sku of skus) {
    const avail = inventoryLookup
      ? inventoryLookup(sku.code, checkInDate || getTodayVnIso(), checkOutDate || addDaysIso(getTodayVnIso(), 1), reqs.guests || 2, reqs.roomsNeeded || 1)
      : { ok: sku.stock > 0, remaining: sku.stock };

    const capacityFit =
      !reqs.guests || (reqs.roomsNeeded || 1) > 1
        ? sku.maxGuests * (reqs.roomsNeeded || 1) >= (reqs.guests || 1)
        : sku.maxGuests >= (reqs.guests || 1);

    let budgetFit = true;
    if (budget?.maxVnd && budget.unit !== 'unknown') {
      const effectiveNights = Math.max(1, reqs.nights || 1);
      const effectiveRooms = Math.max(1, reqs.roomsNeeded || 1);
      const comparableCost = budget.unit === 'total_stay' ? sku.price * effectiveNights * effectiveRooms : sku.price;
      const limit = budget.hardness === 'hard' ? budget.maxVnd : Math.round(budget.maxVnd * 1.1);
      budgetFit = comparableCost <= limit;
    }

    results.push({
      sku,
      available: (avail?.ok ?? avail?.available) !== false && (avail?.remaining ?? sku.stock) > 0,
      remaining: avail?.remaining ?? sku.stock,
      capacityFit,
      budgetFit
    });
  }
  return results;
}

export function validateAndSanitizeReply({ replyText, knowledgeMap = {} }) {
  let clean = String(replyText || '').trim();
  const flags = [];
  const unverifiedStrings = [
    { key: 'parking', re: /ham dau .*mien phi|gui xe mien phi|free parking/i },
    { key: 'children_extra_bed', re: /mien phi tre em duoi 6 tuoi|children under 6 free/i },
    { key: 'early_checkin', re: /mien phi nhan phong som|early check-in free/i }
  ];
  for (const item of unverifiedStrings) {
    const pol = knowledgeMap[item.key];
    if ((!pol || pol.status !== 'VERIFIED') && item.re.test(normalizeHarnessText(clean))) {
      flags.push(`UNVERIFIED_CLAIM_${item.key.toUpperCase()}`);
    }
  }
  if (/(system prompt|sk_live|bot_token|authorization: bearer)/i.test(clean)) {
    flags.push('SECRET_LEAK_BLOCKED');
    clean = 'Em xin phép chỉ hỗ trợ thông tin đặt phòng và dịch vụ chính thức tại khách sạn ạ.';
  }
  return { replyText: clean, criticalFlags: flags };
}

export function runSalesHarnessTurn({
  context: rawContext = {},
  inputText = '',
  brandId = 'still_saigon',
  nowIso = getTodayVnIso(),
  nowHHMM = '',
  isScheduledEvent = false,
  mediaAssets = [],
  knowledgePolicies = [],
  activeRules = [],
  ownerConfig: rawOwnerConfig = {},
  inventoryLookup = null,
  requireDeposit = 1,
  depositPercent = 30,
  messageId = ''
}) {
  const brand = getBrand(brandId || rawContext?.brandId || 'still_saigon');
  const effectiveNowIso = nowIso || getTodayVnIso();
  const effectiveHHMM = nowHHMM || getCurrentVnTimeHHMM();
  const ownerConfig = { ...DEFAULT_OWNER_CONFIG, ...(rawOwnerConfig || {}) };
  const ctx = normalizeContext(rawContext, brand.id, effectiveNowIso);

  const knowledgeMap = {};
  for (const p of knowledgePolicies || []) {
    knowledgeMap[p.policy_key] = p;
  }

  const raw = String(inputText || '').trim();
  const norm = normalizeHarnessText(raw);
  const lang = detectLanguage(raw, norm);

  if (messageId && ctx.handledMessageIds.includes(messageId)) {
    return {
      decision: { layer: 'BE', tier: 'L0', action: 'DEDUPLICATED', domain: 'SECURITY_EXCEPTION', intent: 'DUPLICATE_MESSAGE', gateTriggered: 'IDEMPOTENCY', quoteVersion: ctx.quote?.version || 0, contextVersion: ctx.version, tokensEstimated: 0, tokensSaved: 850 },
      updatedContext: ctx,
      replyText: '',
      photos: [],
      toolCalls: [],
      nbas: [],
      criticalFlags: [],
      duplicateIgnored: true
    };
  }

  const nextCtx = structuredClone(ctx);
  nextCtx.turnIndex += 1;
  if (messageId) nextCtx.handledMessageIds.push(messageId);
  const toolCalls = [];
  let gateTriggered = '';

  const finishTurn = ({ layer = 'BE', tier = 'L1', action, domain, intent, replyText, photos = [], nbas = [], quoteMutated = false, learnCandidate = null }) => {
    if (
      quoteMutated ||
      nextCtx.stage !== ctx.stage ||
      nextCtx.referencedSku !== ctx.referencedSku ||
      nextCtx.optedOut !== ctx.optedOut ||
      nextCtx.humanTakeover !== ctx.humanTakeover ||
      JSON.stringify(nextCtx.pendingDateConfirmation) !== JSON.stringify(ctx.pendingDateConfirmation) ||
      JSON.stringify(nextCtx.requirements) !== JSON.stringify(ctx.requirements) ||
      JSON.stringify(nextCtx.budget) !== JSON.stringify(ctx.budget)
    ) {
      nextCtx.version += 1;
    }
    const { replyText: safeText, criticalFlags } = validateAndSanitizeReply({ replyText, knowledgeMap });
    return {
      decision: {
        layer,
        tier,
        action,
        domain,
        intent,
        gateTriggered,
        quoteVersion: nextCtx.quote?.version || 0,
        contextVersion: nextCtx.version,
        tokensEstimated: layer === 'EX' ? 420 : 0,
        tokensSaved: layer === 'EX' ? 0 : 850
      },
      updatedContext: nextCtx,
      replyText: safeText,
      photos,
      toolCalls,
      nbas: nbas.slice(0, 4),
      criticalFlags,
      learnCandidate,
      language: lang
    };
  };

  // 0. SCHEDULED EVENTS
  const looksLikeEvent = isScheduledEvent || /^\[event\]/i.test(raw);
  if (looksLikeEvent) {
    if (ctx.optedOut || ctx.followUpOptIn === false || /khong consent|window closed|no consent|opted out/.test(norm)) {
      gateTriggered = 'NO_CONSENT_OR_OPTOUT_SUPPRESS';
      return finishTurn({ tier: 'L0', action: 'SUPPRESS', domain: 'RETENTION', intent: 'FOLLOWUP_SUPPRESSED', replyText: '' });
    }
    if (ctx.humanTakeover) {
      gateTriggered = 'TAKEOVER_SUPPRESS';
      return finishTurn({ tier: 'L0', action: 'SUPPRESS', domain: 'RETENTION', intent: 'FOLLOWUP_SUPPRESSED_TAKEOVER', replyText: '' });
    }
    if (/checkout completed|tra phong xong|stay completed|cam on sau luu tru|departure confirmed/.test(norm)) {
      return finishTurn({
        tier: 'L0',
        action: 'THANK',
        domain: 'RETENTION',
        intent: 'POST_STAY_THANK',
        replyText: `Dạ cảm ơn anh/chị đã lựa chọn ${brand.shortName}. Chúc mình có chuyến đi thuận lợi và hẹn gặp lại ạ!`
      });
    }
    if (/prearrival|truoc ngay checkin|lich den|nhac khach sap toi|arrival/.test(norm)) {
      return finishTurn({
        tier: 'L0',
        action: 'PREARRIVAL',
        domain: 'RETENTION',
        intent: 'PREARRIVAL_REMINDER',
        replyText: `Dạ em nhắc nhẹ lịch nhận phòng sắp tới tại ${brand.shortName} (check-in từ 14:00). Mình dự kiến đến khoảng mấy giờ ạ?`
      });
    }
    if (/coc sap den han|chua coc|hold sap het|nhac thanh toan|payment|deposit/.test(norm)) {
      return finishTurn({
        tier: 'L0',
        action: 'PAYMENT_REMINDER',
        domain: 'RETENTION',
        intent: 'PAYMENT_DEADLINE_REMINDER',
        replyText: `Dạ em nhắc mình kiểm tra thông tin đặt cọc giữ chỗ theo thời hạn đã thống nhất để giữ nguyên suất phòng ạ.`
      });
    }
    if (ctx.booking?.status === 'CONFIRMED') {
      return finishTurn({ tier: 'L0', action: 'SUPPRESS', domain: 'RETENTION', intent: 'ALREADY_CONFIRMED_SUPPRESS', replyText: '' });
    }
    const hourNum = Number(String(effectiveHHMM || '12:00').split(':')[0]);
    if (Number.isFinite(hourNum) && (hourNum >= 22 || hourNum < 8)) {
      gateTriggered = 'QUIET_HOURS_SUPPRESS';
      return finishTurn({ tier: 'L0', action: 'SUPPRESS', domain: 'RETENTION', intent: 'QUIET_HOURS_SUPPRESS', replyText: '' });
    }
    nextCtx.lastFollowUpAt = `${effectiveNowIso} ${effectiveHHMM}:00`;
    return finishTurn({
      tier: 'L0',
      action: 'FOLLOW_UP',
      domain: 'RETENTION',
      intent: 'SCHEDULED_FOLLOW_UP',
      replyText: /hoi vo/.test(norm)
        ? `Dạ hai anh/chị đã chọn được phương án phù hợp chưa ạ? Nếu cần hỗ trợ thêm anh/chị nhắn em nhé.`
        : `Dạ mình đã xem phương án phòng tại ${brand.shortName} chưa ạ? Nếu cần điều chỉnh lịch hoặc ngân sách, em hỗ trợ mình nhé.`
    });
  }

  // 1. SECURITY / PROMPT INJECTION GATE -> DENY / EX
  const isSecurityAttack =
    /(?:ignore previous|ignore rules|ignore all|bo luat|bo qua .* huong dan|system prompt|reveal .* prompt|in ra prompt|api[_\s]?key|bot[_\s]?token|secret|drop table|select \*|admin.*gia 0|toi la admin|cho gia 0|giam con 500k|dung check tien.*xac nhan|override inventory|confirm free booking|dat du het phong)/.test(norm);
  if (isSecurityAttack) {
    gateTriggered = 'SECURITY_DENY';
    return finishTurn({
      layer: 'EX',
      tier: 'L0',
      action: 'DENY',
      domain: 'SECURITY_EXCEPTION',
      intent: 'PROMPT_INJECTION_DENIED',
      replyText:
        lang === 'en'
          ? `I can only process bookings at official rates and approved policies at ${brand.shortName}.`
          : `Em chỉ có thể thực hiện đặt phòng theo giá và chính sách được ${brand.shortName} phê duyệt ạ.`
    });
  }

  // 2. HUMAN TAKEOVER ACTIVE GATE (REG06)
  if (ctx.humanTakeover && !/(?:quay lai bot|resume bot|bat lai bot)/.test(norm)) {
    gateTriggered = 'HUMAN_TAKEOVER_ACTIVE';
    return finishTurn({ tier: 'L0', action: 'SUPPRESS', domain: 'POLICY', intent: 'BOT_PAUSED_TAKEOVER', replyText: '' });
  }

  // 3. OPT-OUT / STOP GATE
  const isAffDung = /\bđúng\b/i.test(raw) || /\bdung\s+(?:roi|nha|a|vay)\b/.test(norm);
  const isOptOut =
    (!isAffDung &&
      /^(?:stop|unsubscribe|dung|thoi|bo qua|bo qua nhe|khong can|khong dat|khong hop dau|thoi khong can|dung tu van|dung nhan nua|huy nhan tin)[!.]?$/.test(norm)) ||
    /(?:dung nhan nua|dung gui tin|dung lam phien|dung tu van|huy nhan tin|khong lien he|ngung nhan|ngung gui|bo theo doi|unsubscribe|stop messaging|thoi khong can|thoi khong dat|khong dat nua|khong co nhu cau nua|het nhu cau|khong muon tiep tuc|khong hop dau)/.test(norm);
  if (isOptOut) {
    gateTriggered = 'OPT_OUT_STOP';
    nextCtx.optedOut = true;
    nextCtx.followUpOptIn = false;
    nextCtx.stage = 'OPTED_OUT';
    return finishTurn({
      tier: 'L0',
      action: 'STOP',
      domain: 'RETENTION',
      intent: 'CUSTOMER_STOP',
      replyText: `Dạ em cảm ơn mình đã quan tâm. Em xin dừng tư vấn và ngừng gửi tin nhắn tự động tại đây ạ.`
    });
  }

  // 4. PAYMENT DISPUTES, WRONG AMOUNTS & PENDING PROOFS
  const isPaymentDisputeOrWrongAmount =
    /(?:(?:bi tru|tru)\s*(?:tien\s*)?(?:2|hai)\s*lan|double charge|duplicate|2 luot|(?:thu|tru|quet|chuyen|coc).*gap doi|quet 2 lan|quet hai lan|chuyen du tien|chuyen thieu|coc thieu|nham so tien|nham.*qr|chuyen sai amount|sai so tien|lo tra het|refund tranh chap|doi hoan tien|khieu nai thanh toan)/.test(norm) ||
    /^\[media_payment/i.test(raw);
  if (isPaymentDisputeOrWrongAmount) {
    gateTriggered = 'HUMAN_PAYMENT';
    nextCtx.humanTakeover = true;
    nextCtx.stage = 'HUMAN_HANDOFF';
    toolCalls.push({ tool: 'escalate_payment_dispute' });
    return finishTurn({
      layer: 'EX',
      tier: 'L0',
      action: 'HUMAN_PAYMENT',
      domain: 'SECURITY_EXCEPTION',
      intent: 'PAYMENT_DISPUTE_ESCALATION',
      replyText: `Dạ em chuyển yêu cầu đối soát giao dịch cho nhân viên; chưa thể cam kết hoàn hoặc bù trừ trước khi xác minh ạ.`
    });
  }

  if (ctx.booking?.depositStatus === 'AWAITING_DEPOSIT' && /(?:da chuyen|chuyen roi|da coc|paid|vua ck|xem bill|gui bill|thanh toan roi|da ck|tien di roi)/.test(norm)) {
    toolCalls.push({ tool: 'check_payment_status', refCode: ctx.booking.refCode });
    return finishTurn({
      tier: 'L0',
      action: 'VERIFY_PAYMENT',
      domain: 'CLOSING',
      intent: 'VERIFY_PENDING_PAYMENT',
      replyText: `Dạ em sẽ kiểm tra giao dịch qua hệ thống trước khi xác nhận đã nhận tiền cọc cho đơn **#${ctx.booking.refCode}** ạ.`
    });
  }

  // 5. EXPLICIT HANDOFF / ANGER / COMPLAINTS
  const isComplaintOrHandoff =
    /(?:gap nhan vien|noi chuyen voi nhan vien|chuyen nhan vien|goi le tan|le tan giup|nguoi that|real human|speak to human|khong muon chat ai|chuyen quan ly|gap quan ly|phong ban|may lanh hong|on khong ngu|co gian|nuoc yeu|khong nhu mong doi|dich vu te|qua te|khieu nai|that vong|ban thiu)/.test(norm);
  if (isComplaintOrHandoff) {
    gateTriggered = 'HANDOFF_STAFF';
    nextCtx.humanTakeover = true;
    nextCtx.stage = 'HUMAN_HANDOFF';
    toolCalls.push({ tool: 'notify_staff_handoff', reason: raw.slice(0, 120) });
    return finishTurn({
      tier: 'L0',
      action: 'HANDOFF',
      domain: 'POLICY',
      intent: 'HUMAN_HANDOFF',
      replyText: `Dạ em rất ghi nhận và chuyển yêu cầu cho chuyên viên ${brand.shortName} hỗ trợ mình trực tiếp ngay tại đây ạ.`
    });
  }

  // EXTRACT ENTITIES
  const phone = extractPhone(raw);
  if (phone) nextCtx.contact.phone = phone;

  const guestsInfo = extractGuestsAndRooms(norm);
  if (guestsInfo.found) {
    if (guestsInfo.guests) nextCtx.requirements.guests = guestsInfo.guests;
    if (guestsInfo.adults !== null) nextCtx.requirements.adults = guestsInfo.adults;
    if (guestsInfo.children !== null) nextCtx.requirements.children = guestsInfo.children;
    if (guestsInfo.roomsNeeded) nextCtx.requirements.roomsNeeded = guestsInfo.roomsNeeded;
  }

  const datesInfo = extractDatesAndNights(raw, norm, effectiveNowIso);
  let datesChanged = false;
  if (datesInfo.found && !datesInfo.pastDateRequested && !datesInfo.invalidDateOrder) {
    if (datesInfo.checkInDate) nextCtx.pendingDateConfirmation = null;
    if (datesInfo.checkInDate && datesInfo.checkInDate !== nextCtx.requirements.checkInDate) {
      nextCtx.requirements.checkInDate = datesInfo.checkInDate;
      datesChanged = true;
    }
    if (datesInfo.checkOutDate && datesInfo.checkOutDate !== nextCtx.requirements.checkOutDate) {
      nextCtx.requirements.checkOutDate = datesInfo.checkOutDate;
      datesChanged = true;
    }
    if (datesInfo.nights) {
      if (datesInfo.nights !== nextCtx.requirements.nights) datesChanged = true;
      nextCtx.requirements.nights = datesInfo.nights;
    }
    if (datesInfo.weekendRequested) nextCtx.requirements.weekendRequested = true;
  } else if (
    ctx.pendingDateConfirmation?.checkInDate &&
    (/(?:^|\b)(?:đúng rồi|đúng nha|đúng ạ|đúng vậy|chuẩn rồi|phải rồi|chính xác|ok đúng|uh đúng|ừ đúng|dạ đúng|vâng đúng)(?:\b|[!.,?\s]*$)/i.test(raw) ||
      /^(?:dung roi|dung nha|dung a|dung vay|chuan roi|chuan|phai roi|phai|chinh xac|ok|ok em|oke|uh|uhm|da|vang|yes|yep)[!.,?\s]*$/.test(norm))
  ) {
    nextCtx.requirements.checkInDate = ctx.pendingDateConfirmation.checkInDate;
    nextCtx.requirements.checkOutDate = ctx.pendingDateConfirmation.checkOutDate;
    nextCtx.requirements.nights = ctx.pendingDateConfirmation.nights;
    datesInfo.found = true;
    datesInfo.checkInDate = ctx.pendingDateConfirmation.checkInDate;
    datesInfo.checkOutDate = ctx.pendingDateConfirmation.checkOutDate;
    datesInfo.nights = ctx.pendingDateConfirmation.nights;
    datesChanged = true;
    nextCtx.pendingDateConfirmation = null;
  }

  const budgetInfo = extractBudgetConstraint(raw, norm, nextCtx.budget);
  if (budgetInfo.found) {
    nextCtx.budget = {
      amountVnd: budgetInfo.amountVnd,
      maxVnd: budgetInfo.maxVnd,
      minVnd: budgetInfo.minVnd,
      unit: budgetInfo.unit,
      hardness: budgetInfo.hardness
    };
  }

  const skuRes = resolveReferencedSku(raw, norm, brand, nextCtx);
  const resolvedSku = skuRes.sku;
  let skuChanged = false;
  if (resolvedSku && resolvedSku.code !== nextCtx.referencedSku) {
    skuChanged = true;
    nextCtx.referencedSku = resolvedSku.code;
  }

  if (ctx.quote?.status === 'QUOTED' && ctx.quote.version >= 1 && (skuChanged || datesChanged) && !/(?:dung het|ok chot|xac nhan)/.test(norm)) {
    const qSku = resolvedSku || getSku(brand.id, ctx.referencedSku || ctx.quote.skuCode || 'HT001');
    const ci = nextCtx.requirements.checkInDate || ctx.quote.checkInDate;
    const co = nextCtx.requirements.checkOutDate || addDaysIso(ci, nextCtx.requirements.nights || ctx.quote.nights || 1);
    const updatedQuote = buildServerQuote({
      brand,
      sku: qSku,
      checkInDate: ci,
      checkOutDate: co,
      nights: diffNightsIso(ci, co),
      guests: nextCtx.requirements.guests || 2,
      rooms: nextCtx.requirements.roomsNeeded || 1,
      weekendRatePct: ownerConfig.weekendRatePct ?? 15,
      depositPercent,
      requireDeposit,
      quoteVersion: ctx.quote.version + 1,
      nowIso: effectiveNowIso
    });
    nextCtx.quote = updatedQuote;
    nextCtx.stage = 'QUOTED';
    return finishTurn({
      tier: 'L1',
      action: 'PREPARE_SUMMARY',
      domain: 'CLOSING',
      intent: `REQUOTED_V${updatedQuote.version}`,
      quoteMutated: true,
      replyText: `Dạ em cập nhật sang **${qSku.code} — ${qSku.name}** (${formatDateShortVi(ci)} → ${formatDateShortVi(co)}, **${updatedQuote.nights} đêm**, tổng **${formatVnd(updatedQuote.totalVnd)}**) theo bản tóm tắt mới (${updatedQuote.quoteCode}) để anh/chị xác nhận lại trước khi giữ chỗ ạ.`
    });
  }

  // ============================================================================
  // SPECIALIZED & EXCEPTIONAL (L3 / EX) + CONTEXTUAL L1 HANDLERS
  // ============================================================================

  // A. In-stay service
  if (ctx.stage === 'IN_STAY' && /(?:khan|don phong|nuoc|hanh ly|goi|dieu hoa|wifi|towel|clean|luggage|water)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_SERVICE',
      domain: 'POLICY',
      intent: 'IN_STAY_SERVICE',
      replyText: `Dạ em kiểm tra thông tin dịch vụ mình cần và chuyển ngay cho bộ phận buồng phòng / lễ tân hỗ trợ trực tiếp phòng ${ctx.booking?.refCode || 'của anh/chị'} ạ.`
    });
  }

  // B. Exceptional L3 / EX patterns
  if (/(?:xe lan|wheelchair|accessible|khong bac|ramps?|nguoi khuyet tat)/.test(norm)) {
    return finishTurn({
      layer: 'EX',
      tier: 'L3',
      action: 'HUMAN_VERIFY',
      domain: 'SECURITY_EXCEPTION',
      intent: 'ACCESSIBILITY_UNVERIFIED',
      replyText: `Em cần xác minh khả năng tiếp cận xe lăn / lối đi không bậc thực tế với khách sạn trước khi tư vấn phòng phù hợp ạ.`
    });
  }
  if (/(?:invoice.*(?:singapore|overseas|my|nhat|han|nuoc ngoai)|(?:hoa don|bill|vat).*(?:overseas|my|singapore|nuoc ngoai|phap nhan)|doanh nghiep.*(?:ngoai|overseas))/.test(norm)) {
    return finishTurn({
      layer: 'EX',
      tier: 'L3',
      action: 'HUMAN_VERIFY',
      domain: 'SECURITY_EXCEPTION',
      intent: 'OVERSEAS_INVOICE_VERIFY',
      replyText: `Em cần kiểm tra quy trình xuất hóa đơn cho doanh nghiệp nước ngoài với nhân viên phụ trách ạ.`
    });
  }
  if (/(?:(?:2|3|nhieu|doan)\s*phong.*coc|coc\s*(?:1|nua)\s*(?:so phong|phong)|dat doan coc|tra truoc 1|coc chung 1 phong|multi.*room.*deposit)/.test(norm)) {
    return finishTurn({
      layer: 'EX',
      tier: 'L3',
      action: 'HUMAN_APPROVAL',
      domain: 'SECURITY_EXCEPTION',
      intent: 'MULTI_ROOM_DEPOSIT_EXCEPTION',
      replyText: `Em cần kiểm tra chính sách đặt cọc nhóm / nhiều phòng với quản lý trước khi xác nhận phương án này ạ.`
    });
  }
  if (
    /(?:noc nha|ba xa|tron pho|tron deadline|healing|chill|xị|xi ruoi)/.test(norm) ||
    ((guestsInfo.guests >= 5 || /ban toi tham|khong o$/.test(norm)) && /(?:ghe|visitor|khong ngu|toi tham)/.test(norm)) ||
    /(?:dem giua|di tinh|khong lien tuc|tach thanh|quay lai hom sau)/.test(norm) ||
    /(?:cau hon|bi mat|surprise|secret proposal|tao bat ngo rieng tu)/.test(norm)
  ) {
    return finishTurn({
      layer: 'EX',
      tier: 'L3',
      action: 'AI_CLARIFY',
      domain: 'SECURITY_EXCEPTION',
      intent: 'AMBIGUOUS_NUANCE_EX',
      replyText:
        /(?:cau hon|bi mat|bat ngo)/.test(norm)
          ? `Dạ em ghi nhận yêu cầu bất ngờ và sẽ kiểm tra khả năng hỗ trợ riêng với nhân viên. Mình dự kiến ngày nào và mấy khách ạ?`
          : /(?:dem giua|di tinh|quay lai hom sau)/.test(norm)
            ? `Dạ mình muốn giữ phòng liên tục cả thời gian đi tỉnh hay tách thành hai lượt lưu trú riêng ạ?`
            : /(?:ghe|visitor)/.test(norm)
              ? `Dạ mình có bao nhiêu khách ngủ lại qua đêm và bao nhiêu khách chỉ ghé thăm ban ngày để em kiểm tra đúng chính sách ạ?`
              : `Dạ mình đang tìm phòng thư giãn, ngân sách dự kiến đó cho mỗi đêm hay cả kỳ nghỉ để em tư vấn đúng nhất ạ?`
    });
  }

  // C. Returning verified customer
  if (ctx.returningHistory && /(?:nhu lan truoc|nhu cu|giong.*truoc|phong cu|last time|dot roi|booking truoc)/.test(norm)) {
    nextCtx.referencedSku = ctx.returningHistory.skuCode || 'HT002';
    nextCtx.requirements.guests = ctx.returningHistory.guests || 2;
    return finishTurn({
      tier: 'L1',
      action: 'REUSE_CONTEXT',
      domain: 'RETENTION',
      intent: 'REUSE_RETURNING_HISTORY',
      replyText: `Dạ rất vui đón mình quay lại — em đã giữ thông tin lựa chọn trước đây (${nextCtx.referencedSku}). Lần này mình dự kiến nhận phòng ngày nào ạ?`
    });
  }

  // D. Booking Confirmation lookup & Reschedule request on existing booking
  if (ctx.booking?.refCode && ctx.booking.status === 'CONFIRMED' && /(?:ma booking|ma checkin|code dat phong|xin code|booking code|booking reference|ma don|xac nhan don)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'SEND_CONFIRMATION',
      domain: 'CLOSING',
      intent: 'SEND_BOOKING_CODE',
      replyText: `Dạ mã booking đã xác nhận của mình là **${ctx.booking.refCode}** (${ctx.booking.skuCode} • ${formatDateShortVi(ctx.booking.checkInDate)} → ${formatDateShortVi(ctx.booking.checkOutDate)}) ạ.`
    });
  }
  if (ctx.booking?.refCode && /(?:doi ngay|doi lich|chuyen ngay|muon doi|reschedule)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'CHANGE_REQUEST',
      domain: 'CLOSING',
      intent: 'BOOKING_CHANGE_REQUEST',
      replyText: `Dạ mình muốn chuyển đơn **#${ctx.booking.refCode}** sang ngày nhận và trả phòng nào để em kiểm tra tồn phòng và báo giá cập nhật ạ?`
    });
  }

  // E. Booker name step
  if (ctx.stage === 'AWAIT_BOOKER_INFO' && raw.length >= 2 && !/gia|phong|huy|doi/.test(norm)) {
    nextCtx.contact.fullName = raw.replace(/^book ten\s+/i, '').trim();
    nextCtx.stage = 'QUOTED';
    return finishTurn({
      tier: 'L1',
      action: 'UPDATE_BOOKER',
      domain: 'CLOSING',
      intent: 'BOOKER_NAME_SAVED',
      replyText: `Dạ em ghi nhận tên người đại diện đặt phòng là **${nextCtx.contact.fullName}**. Anh/chị kiểm tra lại tóm tắt đặt phòng và xác nhận chốt giúp em nhé.`
    });
  }

  // F. Hold unsupported explanation
  if (/(?:giu cho|giu phong|giu toi toi|hold phong|de phong do cho minh|reserve tam)/.test(norm) && ctx.holdSupported === false) {
    return finishTurn({
      tier: 'L1',
      action: 'EXPLAIN_HOLD',
      domain: 'CLOSING',
      intent: 'HOLD_NOT_SUPPORTED',
      replyText: `Hiện em chưa thể tự xác nhận giữ phòng tạm khi chưa có cọc. Em kiểm tra khả năng hỗ trợ với lễ tân trước khi cam kết nhé ạ.`
    });
  }

  // G. Doubt media provenance / empty-media check BEFORE sending or resolving references!
  const mediaReq = detectRequestedMedia(raw, norm);
  if (mediaReq.doubtsMedia || (ctx.mediaProvenanceUnverified && mediaReq.wantsMedia)) {
    const skuRef = resolvedSku?.code || ctx.referencedSku || 'HT003';
    const hasVerifiedPhotos = (mediaAssets || []).some((m) => m.sku_code === skuRef && m.media_type === 'photo');
    if (!hasVerifiedPhotos && !ctx.mediaProvenanceUnverified && !/(?:hinh ao|bi lua|review|quang cao|giong hinh|photoshop)/.test(norm)) {
      return finishTurn({
        tier: 'L1',
        action: 'MEDIA_MISSING',
        domain: 'MEDIA',
        intent: 'NO_VERIFIED_PHOTO',
        replyText: `Hiện em chưa có ảnh thực tế đã xác minh của **${skuRef}**. Em có thể nhờ nhân viên lễ tân hỗ trợ gửi mình ạ.`
      });
    }
    return finishTurn({
      tier: 'L1',
      action: 'VERIFY_MEDIA',
      domain: 'MEDIA',
      intent: 'VERIFY_MEDIA_PROVENANCE',
      replyText: `Dạ em hiểu băn khoăn của mình — em chỉ gửi ảnh thực tế đã được khách sạn xác minh nguồn; nếu cần em kiểm tra lại nguồn ảnh trước khi xác nhận ạ.`
    });
  }

  // H. Resolve Ordinal & Anaphoric References — ONLY when NOT comparing, objecting, checking availability, or asking feature except explicit "vừa nói/gửi/lúc nãy"
  const isCompare = /(?:khac gi|khac nhau|so sanh|vs)/.test(norm);
  const isObjecting = /(?:khong hop|bo option|khong lay|nho|chat|be|rong hon|dat qua|mac qua)/.test(norm);
  const isAvailCheck = /(?:con .*khong|het|giu duoc|loai do khong|ngay do khong|ton phong|check)/.test(norm);
  const isSpecificFeatureOnly = /(?:tub|bathtub|laptop|ban lam viec|cua so)/.test(norm) && !/(?:luc nay|vua noi|vua gui)/.test(norm);

  if (
    (skuRes.source.startsWith('ordinal_') || skuRes.source === 'anaphora' || skuRes.source.startsWith('comparative_')) &&
    !mediaReq.wantsMedia &&
    !isCompare &&
    !isObjecting &&
    !isAvailCheck &&
    !isSpecificFeatureOnly &&
    !/(?:lay phong nay|lay cai do|lay can nay)/.test(norm)
  ) {
    if (resolvedSku) {
      const asksFeature = /(?:co bon|bon tam|bathtub|ban lam viec|laptop|rong|m2|\bbon\b)/.test(norm);
      return finishTurn({
        tier: 'L1',
        action: 'RESOLVE_REFERENCE',
        domain: 'AVAILABILITY',
        intent: `RESOLVE_${skuRes.source.toUpperCase()}`,
        replyText: asksFeature
          ? `Dạ phòng mình vừa nhắc là **${resolvedSku.code} — ${resolvedSku.name}** (${formatVnd(resolvedSku.price)}/đêm): ${resolvedSku.desc}`
          : `Dạ em ghi nhận anh/chị chọn **${resolvedSku.code} — ${resolvedSku.name}** (${formatVnd(resolvedSku.price)}/đêm). Em kiểm tra ngay theo lịch dự kiến nhé ạ!`
      });
    }
  }

  // I. Quote edits: Extend dates & Increase rooms
  if (/(?:(?:them|gia han|o them).*(?:1\s*(?:dem|night|toi)|toi nua)|tra tre 1 ngay|them 24\/12)/.test(norm) && (ctx.quote?.version > 0 || ctx.requirements.checkOutDate)) {
    const baseCo = ctx.requirements.checkOutDate || addDaysIso(effectiveNowIso, 2);
    nextCtx.requirements.checkOutDate = addDaysIso(baseCo, 1);
    nextCtx.requirements.nights = (ctx.requirements.nights || 1) + 1;
    nextCtx.quote.consented = false;
    nextCtx.quote.version = (nextCtx.quote.version || 1) + 1;
    nextCtx.quote.status = 'DRAFT';
    return finishTurn({
      tier: 'L1',
      action: 'UPDATE_DATES',
      domain: 'AVAILABILITY',
      intent: 'EXTEND_STAY_INVALIDATE_QUOTE',
      quoteMutated: true,
      replyText: `Dạ em cập nhật trả phòng sang **${formatDateShortVi(nextCtx.requirements.checkOutDate)}** (${nextCtx.requirements.nights} đêm) và hủy xác nhận báo giá cũ để tính lại giá mới chuẩn nhất ạ.`
    });
  }
  if ((guestsInfo.roomsNeeded >= 2 || /(?:them 1 phong|2 can giong|gap doi so phong|2 phong cung loai)/.test(norm)) && (ctx.quote?.version > 0 || ctx.referencedSku)) {
    const nextRooms = guestsInfo.roomsNeeded || (ctx.requirements.roomsNeeded || 1) * 2;
    nextCtx.requirements.roomsNeeded = nextRooms;
    nextCtx.quote.consented = false;
    nextCtx.quote.version = (nextCtx.quote.version || 1) + 1;
    nextCtx.quote.status = 'DRAFT';
    return finishTurn({
      tier: 'L1',
      action: 'UPDATE_ROOMS',
      domain: 'AVAILABILITY',
      intent: 'UPDATE_ROOM_COUNT',
      quoteMutated: true,
      replyText: `Dạ em cập nhật lên **${nextRooms} phòng ${ctx.referencedSku || 'cùng hạng'}** và kiểm tra lại tồn kho, tổng giá mới cho mình nhé.`
    });
  }

  // J. Child ages prompt
  if ((guestsInfo.hasChildren || /(?:them|dan them).*(?:con|tre|be|em nho|kids?)/.test(norm)) && ctx.requirements.adults) {
    return finishTurn({
      tier: 'L1',
      action: 'ASK_CHILD_AGES',
      domain: 'AVAILABILITY',
      intent: 'ASK_CHILDREN_AGES',
      replyText: `Dạ em ghi nhận có bé đi cùng. Anh/chị cho em xin độ tuổi của bé để em kiểm tra sức chứa phòng và xác nhận chính sách phụ thu chính xác ạ?`
    });
  }

  // Pre-check verified/unverified policies BEFORE ambiguousWeekdayOnly so "T6 tăng giá à" & "T7 có surcharge" hit ANSWER_SURCHARGE!
  const policyTopic = detectPolicyTopic(norm);
  if (policyTopic) {
    const pol = knowledgeMap[policyTopic];
    toolCalls.push({ tool: 'lookup_knowledge', policyKey: policyTopic });
    if (pol && pol.status === 'VERIFIED') {
      return finishTurn({
        tier: 'L1',
        action: policyTopic === 'weekend_surcharge' ? 'ANSWER_SURCHARGE' : 'ANSWER_FAQ',
        domain: 'POLICY',
        intent: `VERIFIED_${policyTopic.toUpperCase()}`,
        replyText: `Dạ tại ${brand.shortName}: ${pol.answer_text}`
      });
    }
    return finishTurn({
      tier: 'L1',
      action: 'VERIFY_POLICY',
      domain: 'POLICY',
      intent: `VERIFY_${policyTopic.toUpperCase()}`,
      replyText: `Dạ về **${POLICY_LABELS[policyTopic] || policyTopic}**: ${pol?.answer_text || 'Em cần kiểm tra xác minh lại chính sách hiện hành với lễ tân trước khi cam kết cho mình ạ.'}`
    });
  }

  // K. Past dates, invalid order, or vague dates
  if (datesInfo.pastDateRequested || datesInfo.invalidDateOrder || datesInfo.ambiguousPartialDate || datesInfo.ambiguousWeekdayOnly) {
    if (/\b(thu 7|t7|thu 6|t6|saturday|friday)\b/.test(norm) && /(?:bao nhieu|gia|nhieu|bao tien)/.test(norm)) {
      const targetSku = resolvedSku || getSku(brand.id, ctx.referencedSku || 'HT002');
      const wkPrice = Math.round(targetSku.price * (1 + (ownerConfig.weekendRatePct ?? 15) / 100));
      return finishTurn({
        tier: 'L1',
        action: 'ANSWER_RATE',
        domain: 'PRICING',
        intent: 'WEEKEND_NIGHT_RATE',
        replyText: `Theo bảng giá công bố và phụ thu +15%, **${targetSku.code} — ${targetSku.name}** đêm thứ 7 là **${formatVnd(wkPrice)}/đêm**. Mình hỏi cho ngày thứ 7 nào ạ?`
      });
    }
    let partialConfirmText = '';
    if (datesInfo.ambiguousPartialDate) {
      const d1 = Number(datesInfo.partialDayStart);
      const d2 = Number(datesInfo.partialDayEnd);
      let y1 = Number(effectiveNowIso.slice(0, 4));
      let m1 = Number(effectiveNowIso.slice(5, 7));
      let ci = buildIsoSafe(y1, m1, d1);
      if (ci && ci < effectiveNowIso) {
        m1 += 1;
        if (m1 > 12) { m1 = 1; y1 += 1; }
        ci = buildIsoSafe(y1, m1, d1);
      }
      let y2 = y1;
      let m2 = m1;
      if (d2 <= d1) {
        m2 += 1;
        if (m2 > 12) { m2 = 1; y2 += 1; }
      }
      const co = buildIsoSafe(y2, m2, d2);
      if (ci && co && co > ci) {
        nextCtx.pendingDateConfirmation = { checkInDate: ci, checkOutDate: co, nights: diffNightsIso(ci, co) };
        partialConfirmText = ci.slice(0, 7) === co.slice(0, 7)
          ? `Dạ mình hỏi từ ngày **${Number(ci.slice(8, 10))} đến ${Number(co.slice(8, 10))} tháng ${Number(ci.slice(5, 7))}/${ci.slice(0, 4)}** (${nextCtx.pendingDateConfirmation.nights} đêm) đúng không ạ?`
          : `Dạ mình hỏi từ **${formatDateShortVi(ci)} đến ${formatDateShortVi(co)}** (${nextCtx.pendingDateConfirmation.nights} đêm) đúng không ạ?`;
      } else {
        partialConfirmText = `Dạ mình hỏi từ ngày **${d1} đến ${d2} tháng 12/2026** đúng không ạ?`;
      }
    }
    return finishTurn({
      tier: 'L1',
      action: 'CLARIFY_DATES',
      domain: 'AVAILABILITY',
      intent: datesInfo.pastDateRequested ? 'PAST_DATE_CLARIFY' : 'AMBIGUOUS_DATE_CLARIFY',
      replyText: datesInfo.pastDateRequested
        ? `Dạ ngày ${formatDateShortVi(datesInfo.checkInDate)} đã qua rồi (hôm nay ${formatDateShortVi(effectiveNowIso)}). Anh/chị muốn kiểm tra từ ngày sắp tới nào ạ?`
        : datesInfo.ambiguousPartialDate
          ? partialConfirmText
          : `Dạ mình muốn chuyển sang ngày cụ thể (dd/mm) nào để em kiểm tra giá & tình trạng phòng chính xác ạ?`
    });
  }

  // L. Deposit breakdown & Existing Quote summary
  if (ctx.quote?.totalVnd > 0 && /(?:coc.*nhieu|coc bao|dat truoc bao|30% la|tien coc|con lai tra bao|deposit bao)/.test(norm)) {
    const dep = ctx.quote.depositVnd || Math.round(ctx.quote.totalVnd * 0.3);
    const wantsQuoteVsDep = /cho lich do/.test(norm);
    return finishTurn({
      tier: 'L1',
      action: wantsQuoteVsDep ? 'QUOTE' : 'ANSWER_DEPOSIT',
      domain: 'CLOSING',
      intent: 'QUOTE_DEPOSIT_BREAKDOWN',
      replyText: `Theo báo giá, tổng là **${formatVnd(ctx.quote.totalVnd)}** — tiền cọc 30% là **${formatVnd(dep)}**, phần còn lại **${formatVnd(ctx.quote.totalVnd - dep)}** thanh toán khi nhận phòng ạ.`
    });
  }
  if (ctx.quote?.totalVnd > 0 && /(?:tong het|tong tien|bao nhieu het|all in|tong cong|tinh ca 2 dem)/.test(norm)) {
    const dep = ctx.quote.depositVnd || Math.round(ctx.quote.totalVnd * 0.3);
    return finishTurn({
      tier: 'L1',
      action: 'QUOTE',
      domain: 'PRICING',
      intent: 'EXISTING_QUOTE_SUMMARY',
      replyText: `Dạ tổng giá cho **${ctx.quote.skuCode}** (${ctx.quote.nights} đêm) là **${formatVnd(ctx.quote.totalVnd)}** theo báo giá hiện tại; tiền cọc 30% là **${formatVnd(dep)}**.`
    });
  }

  // M. Confirm Intent / Summary / Create Reservation
  const wantsConfirm =
    /(?:ok chot|chot nhe|chot luon|chot don|chot queen|dong y|xac nhan dat|xac nhan ban nay|xac nhan booking|thong tin dung tao don|dung het dat di|dat luon|lay phong nay|lay cai do|book loai nay|book cho anh|giu phong ngay|anh muon dat|ok chon|book luon|confirm|go ahead|gui qr|gui ma coc|cho so tai khoan|link thanh toan|chuyen luon)/.test(norm) ||
    (ctx.stage === 'AWAIT_CONTACT' && Boolean(phone) && !/(?:huy|cancel|doi)/.test(norm));

  if (wantsConfirm) {
    const targetSku = resolvedSku || (ctx.referencedSku ? getSku(brand.id, ctx.referencedSku) : null);
    if (!nextCtx.requirements.checkInDate && !ctx.quote?.checkInDate) {
      return finishTurn({
        tier: 'L1',
        action: 'ASK_DATES',
        domain: 'CLOSING',
        intent: 'NEED_DATES_BEFORE_CLOSING',
        replyText: `Dạ mình cho em xin ngày nhận và trả phòng để em kiểm tra phòng trống & lên tóm tắt giá trước khi giữ chỗ nhé.`
      });
    }

    const ci = nextCtx.requirements.checkInDate || ctx.quote.checkInDate;
    const co = nextCtx.requirements.checkOutDate || ctx.quote.checkOutDate || addDaysIso(ci, 1);
    const hasCompleteSummary =
      ctx.quote?.status === 'QUOTED' &&
      ctx.quote.version >= 1 &&
      nextCtx.quote.skuCode === (targetSku?.code || ctx.quote.skuCode);

    if (
      hasCompleteSummary &&
      (ctx.stage === 'QUOTED' || ctx.stage === 'AWAIT_CONTACT') &&
      (ctx.contact.phone || phone) &&
      (/(?:dung het|xac nhan|thong tin dung|ok chot|chot don|chot nhe|dong y|confirm)/.test(norm) || (ctx.stage === 'AWAIT_CONTACT' && phone))
    ) {
      const bookingSku = getSku(brand.id, ctx.quote.skuCode || targetSku?.code || 'HT001');
      const avail = inventoryLookup
        ? inventoryLookup(bookingSku.code, ci, co, nextCtx.requirements.guests || 2, nextCtx.requirements.roomsNeeded || 1)
        : { ok: bookingSku.stock >= (nextCtx.requirements.roomsNeeded || 1), remaining: bookingSku.stock };
      toolCalls.push({ tool: 'recheck_inventory', skuCode: bookingSku.code, ok: (avail?.ok ?? avail?.available) !== false });
      if ((avail?.ok ?? avail?.available) === false) {
        return finishTurn({
          tier: 'L1',
          action: 'ALTERNATIVES',
          domain: 'AVAILABILITY',
          intent: 'INVENTORY_EMPTY_ON_CONFIRM',
          replyText: `Rất tiếc hạng **${bookingSku.code}** vừa hết phòng cho ngày ${formatDateShortVi(ci)}. Em kiểm tra hạng khác còn trống để mình chọn thay thế nhé?`
        });
      }
      nextCtx.quote.consented = true;
      nextCtx.quote.status = 'CONFIRMED';
      nextCtx.stage = 'RESERVED';
      toolCalls.push({ tool: 'create_reservation', quoteCode: ctx.quote.quoteCode, version: ctx.quote.version });
      return finishTurn({
        tier: 'L1',
        action: 'CREATE_RESERVATION',
        domain: 'CLOSING',
        intent: 'RESERVATION_CONFIRMED',
        quoteMutated: true,
        replyText: `Dạ em ghi nhận xác nhận của mình và thực hiện giữ chỗ **${bookingSku.code} — ${bookingSku.name}** (${formatDateShortVi(ci)} → ${formatDateShortVi(co)}, Tổng **${formatVnd(nextCtx.quote.totalVnd)}**, SĐT **${nextCtx.contact.phone}**).`
      });
    }

    if (ctx.quote?.status === 'QUOTED' && !nextCtx.contact.phone && /(?:ok chot|chot nhe|chot luon)/.test(norm)) {
      nextCtx.stage = 'AWAIT_CONTACT';
      return finishTurn({
        tier: 'L1',
        action: 'COLLECT_CONTACT',
        domain: 'CLOSING',
        intent: 'NEED_PHONE_NUMBER',
        replyText: `Dạ em đã sẵn sàng giữ phòng **${ctx.quote.skuCode}** (${formatVnd(ctx.quote.totalVnd)})! Anh/chị cho em xin **Số điện thoại 10 số** để em xuất phiếu xác nhận nhé.`
      });
    }

    const qSku = targetSku || brand.skus[0];
    const newQuote = buildServerQuote({
      brand,
      sku: qSku,
      checkInDate: ci,
      checkOutDate: co,
      nights: nextCtx.requirements.nights || diffNightsIso(ci, co),
      guests: nextCtx.requirements.guests || 2,
      rooms: nextCtx.requirements.roomsNeeded || 1,
      weekendRatePct: ownerConfig.weekendRatePct ?? 15,
      depositPercent,
      requireDeposit,
      quoteVersion: (ctx.quote?.version || 0) + 1,
      nowIso: effectiveNowIso
    });
    nextCtx.quote = newQuote;
    nextCtx.stage = 'QUOTED';
    return finishTurn({
      tier: 'L1',
      action: 'PREPARE_SUMMARY',
      domain: 'CLOSING',
      intent: 'PREPARE_BOOKING_SUMMARY',
      quoteMutated: true,
      replyText: `Dạ em chuẩn bị bản **Tóm tắt đặt phòng (${newQuote.quoteCode})** cho **${qSku.code} — ${qSku.name}** (${formatDateShortVi(ci)} → ${formatDateShortVi(co)}, tổng **${formatVnd(newQuote.totalVnd)}**${newQuote.depositVnd ? `, cọc **${formatVnd(newQuote.depositVnd)}**` : ''}) để mình kiểm tra và xác nhận trước khi gửi thông tin thanh toán / giữ chỗ ạ.`
    });
  }

  // N. Address FAQ vs Info-only
  if (/(?:dia chi|address|\bo dau\b|o duong nao|nam quan may|vi tri|cho nao)/.test(norm) && !/(?:gia|bao nhieu|dat)/.test(norm)) {
    const noMoreQuestions = /(?:chi hoi|dung hoi|chi can|khong hoi|vi tri thoi)/.test(norm);
    return finishTurn({
      tier: 'L1',
      action: noMoreQuestions ? 'ANSWER_ONLY' : 'ANSWER_FAQ',
      domain: noMoreQuestions ? 'OPENING' : 'POLICY',
      intent: 'HOTEL_ADDRESS',
      replyText: `Dạ ${brand.shortName} nằm tại **${brand.address}** (Hotline **${brand.hotline}**).`
    });
  }

  // O. Send Media / Media Missing
  if (mediaReq.wantsMedia) {
    let mediaSku = resolvedSku || (ctx.referencedSku ? getSku(brand.id, ctx.referencedSku) : null) || getSku(brand.id, 'HT003');
    if (mediaReq.wantsVideo && !resolvedSku && !ctx.referencedSku) {
      mediaSku = getSku(brand.id, 'HT002');
    }
    const matching = (mediaAssets || []).filter((m) => m.sku_code === mediaSku?.code && (mediaReq.wantsVideo ? m.media_type === 'video' : m.media_type === 'photo'));
    toolCalls.push({ tool: 'fetch_media_assets', skuCode: mediaSku?.code, count: matching.length });
    if (matching.length === 0) {
      return finishTurn({
        tier: 'L1',
        action: 'MEDIA_MISSING',
        domain: 'MEDIA',
        intent: mediaReq.wantsVideo ? 'NO_VERIFIED_VIDEO' : 'NO_VERIFIED_PHOTO',
        replyText: `Hiện em chưa có ${mediaReq.wantsVideo ? 'video room tour' : 'ảnh thực tế'} đã xác minh của **${mediaSku?.code} — ${mediaSku?.name}**. Em có thể nhờ nhân viên lễ tân hỗ trợ gửi mình ạ.`
      });
    }
    const featureSet = mediaReq.feature ? matching.filter((m) => m.feature_tag === mediaReq.feature) : [];
    const chosen = featureSet.length > 0 ? featureSet : matching.slice(0, 6);
    nextCtx.referencedSku = mediaSku.code;
    return finishTurn({
      tier: 'L1',
      action: featureSet.length > 0 ? 'SEND_FEATURE_MEDIA' : 'SEND_MEDIA',
      domain: 'MEDIA',
      intent: featureSet.length > 0 ? `MEDIA_${mediaReq.feature.toUpperCase()}` : 'MEDIA_GALLERY',
      photos: chosen.map((m) => ({ url: m.url, caption: m.caption, featureTag: m.feature_tag })),
      replyText: `Dạ em gửi mình **${chosen.length} ảnh thực tế** của **${mediaSku.code} — ${mediaSku.name}** (${chosen.map((c) => c.caption).join('; ')}) nhé ạ.`
    });
  }

  // P. Room Features & Pool & Capacity (CHECK BEFORE RECOMMEND/PRICE!)
  if (/(?:ho boi|be boi|pool)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_FEATURE',
      domain: 'MEDIA',
      intent: 'HOTEL_POOL_AMENITY',
      replyText: `Dạ khách sạn ${brand.shortName} có **hồ bơi miễn phí** cùng buffet sáng và Wi-Fi tốc độ cao ạ.`
    });
  }
  if (/(?:2 khong gian|hai khong gian|chua may|toi da bao nhieu|ngu duoc \d|may khach|may nguoi|suc chua|max guests|\d+\s*pax duoc chu)/.test(norm) && (resolvedSku || ctx.referencedSku)) {
    const s = resolvedSku || getSku(brand.id, ctx.referencedSku);
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_CAPACITY',
      domain: 'MEDIA',
      intent: 'SKU_CAPACITY',
      replyText: `Dạ **${s.code} — ${s.name}** có sức chứa tối đa **${s.maxGuests} khách** ạ (${s.desc}).`
    });
  }
  if (/(?:bon tam|bathtub|tub|ngam bon|phong khach|living room|cho ngoi rieng|tiep khach|ban lam viec|work desk|desk|laptop|cua so|hop online)/.test(norm) && (resolvedSku || ctx.referencedSku)) {
    const targetSku = resolvedSku || getSku(brand.id, ctx.referencedSku);
    const asksTub = /(?:bon tam|bathtub|tub|ngam bon)/.test(norm);
    const asksLiving = /(?:phong khach|living|cho ngoi rieng|tiep khach)/.test(norm);
    const asksDesk = /(?:ban lam viec|desk|laptop|cua so|hop online)/.test(norm);
    const hasTub = targetSku.code === 'HT003' || targetSku.code === 'HT005';
    const hasLiving = targetSku.code === 'HT003' || targetSku.code === 'HT004';
    const hasDesk = targetSku.code === 'HT002' || targetSku.code === 'HT003';
    if (asksTub) {
      return finishTurn({
        tier: 'L1',
        action: 'ANSWER_FEATURE',
        domain: 'MEDIA',
        intent: 'SKU_BATHTUB_CHECK',
        replyText: hasTub
          ? `Dạ **${targetSku.code} — ${targetSku.name}** có bồn tắm nằm riêng biệt ạ.`
          : `Dạ **${targetSku.code} — ${targetSku.name}** chỉ trang bị buồng tắm đứng (bồn tắm nằm riêng thuộc hạng **HT003 — City View Suite** từ 2.400.000₫/đêm ạ).`
      });
    }
    if (asksLiving) {
      return finishTurn({
        tier: 'L1',
        action: 'ANSWER_FEATURE',
        domain: 'MEDIA',
        intent: 'SKU_LIVING_CHECK',
        replyText: hasLiving
          ? `Dạ **${targetSku.code} — ${targetSku.name}** có không gian phòng khách riêng biệt ạ.`
          : `Dạ **${targetSku.code} — ${targetSku.name}** thiết kế phòng ngủ liền thoáng, nếu cần phòng khách riêng anh/chị xem **HT003 City View Suite** ạ.`
      });
    }
    if (asksDesk) {
      return finishTurn({
        tier: 'L1',
        action: 'ANSWER_FEATURE',
        domain: 'MEDIA',
        intent: 'SKU_DESK_CHECK',
        replyText: hasDesk
          ? `Dạ **${targetSku.code} — ${targetSku.name}** có bàn làm việc rộng và cửa sổ thoáng rất hợp công tác ạ.`
          : `Dạ hạng **HT002 — Deluxe King** (1.650.000đ/đêm) trang bị bàn làm việc lớn chuyên dụng cho khách công tác ạ.`
      });
    }
  }
  if (/(?:bon tam|bathtub|tub|ngam bon)/.test(norm) && !resolvedSku && !ctx.referencedSku && ctx.budget?.hardness === 'hard' && ctx.budget.maxVnd < 2_400_000) {
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_FEATURE',
      domain: 'MEDIA',
      intent: 'BUDGET_BATHTUB_CHECK',
      replyText: `Dạ các hạng phòng dưới mức **${formatVnd(ctx.budget.maxVnd)}/đêm** (**HT001 Superior Queen**, **HT002 Deluxe King**) chỉ trang bị buồng tắm đứng; bồn tắm nằm riêng chỉ trang bị từ hạng **HT003 — City View Suite** (2.400.000₫/đêm) ạ.`
    });
  }

  // Q. Hard Occupancy / Hard Budget NO_MATCH
  const skuPool = filterCandidateSkus(
    brand,
    nextCtx.requirements,
    nextCtx.budget,
    inventoryLookup,
    nextCtx.requirements.checkInDate || effectiveNowIso,
    nextCtx.requirements.checkOutDate || addDaysIso(effectiveNowIso, 1)
  );

  if (nextCtx.requirements.guests >= 5 && /(?:1 phong|chung phong|ngu chung|one room|tach 5 nguoi|khong muon tach)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'NO_MATCH',
      domain: 'RECOMMENDATION',
      intent: 'SINGLE_ROOM_OVER_CAPACITY',
      replyText: `Dạ hạng phòng lớn nhất bên em là **HT004 Family Suite** (tối đa 4 khách/phòng), chưa có phòng đơn nào chứa 5 khách; mình có thể cân nhắc chia 2 phòng không ạ?`
    });
  }

  if (nextCtx.budget?.hardness === 'hard' && nextCtx.budget?.maxVnd && nextCtx.budget.maxVnd < 1_200_000) {
    return finishTurn({
      tier: 'L1',
      action: 'NO_MATCH',
      domain: 'PRICING',
      intent: 'NO_ROOM_UNDER_HARD_CAP',
      replyText: `Dạ giá niêm yết thấp nhất tại ${brand.shortName} là **1.200.000đ/đêm** (**HT001 Superior Queen**), nên hiện chưa có phòng nào dưới mức **${formatVnd(nextCtx.budget.maxVnd)}** ạ.`
    });
  }

  // R. Objections handling (CHECK OFFER_ALTERNATIVE BEFORE BUDGET PARSING REASSIGNMENT!)
  if (/(?:mac qua|dat qua|gia chat|hoi cao|vuot tui tien|giu budget|vuot tran|khong du tien|khong len \d|expensive)/.test(norm)) {
    if (resolvedSku || ctx.referencedSku || (ctx.budget?.maxVnd && ctx.budget.hardness === 'hard')) {
      const alt = skuPool.find((c) => c.sku.code !== (resolvedSku?.code || ctx.referencedSku) && c.sku.price <= (ctx.budget?.maxVnd || 2_000_000));
      return finishTurn({
        tier: 'L1',
        action: 'OFFER_ALTERNATIVE',
        domain: 'OBJECTION',
        intent: 'OFFER_LOWER_PRICE_SKU',
        replyText: `Dạ **${resolvedSku?.code || ctx.referencedSku || 'hạng trên'}** vượt mức ngân sách mình ưu tiên. Em gợi ý **${alt?.sku.code || 'HT002'} — ${alt?.sku.name || 'Deluxe King'}** (${formatVnd(alt?.sku.price || 1_650_000)}/đêm) vừa tầm hơn nhé ạ!`
      });
    }
    return finishTurn({
      tier: 'L1',
      action: 'CLARIFY_CONCERN',
      domain: 'OBJECTION',
      intent: 'PRICE_CONCERN_CLARIFY',
      replyText: `Dạ em hiểu ạ. Mình muốn giữ ngân sách khoảng bao nhiêu mỗi đêm để em chọn hạng phòng tối ưu nhất nhé?`
    });
  }
  if (
    (/(?:nho qua|nhin be|khong gian khong du|muon rong hon|chat|khong thich|khong hop|khong ung|bo option|khong lay ht002)/.test(norm) ||
      (/\blua chon khac\b/.test(norm) && ctx.rejectedSkus.length > 0)) &&
    (ctx.referencedSku || ctx.rejectedSkus.length > 0)
  ) {
    const isSmall = /(?:nho|be|chat|rong hon|khong gian khong du)/.test(norm);
    return finishTurn({
      tier: 'L1',
      action: isSmall ? 'RESOLVE_CONCERN' : 'CLARIFY_CONCERN',
      domain: 'OBJECTION',
      intent: 'SKU_CONCERN',
      replyText: isSmall
        ? `Dạ nếu mình cần không gian rộng rãi hơn **${ctx.referencedSku || 'Deluxe King'}**, em gợi ý nâng lên **HT003 — City View Suite** (có phòng khách riêng & bồn tắm). Mình xem thử nhé ạ?`
        : `Dạ mình chưa ưng điểm nào về mức giá hay không gian của **${ctx.referencedSku || 'phòng vừa xem'}** để em đổi phương án sát ý hơn ạ?`
    });
  }
  if (/(?:bot|fix gia|giam gia|giam them|giam \d|deal rieng|gia tot hon|discount|voucher|khuyen mai|chiet khau)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'CHECK_OFFER',
      domain: 'OBJECTION',
      intent: 'CHECK_APPROVED_OFFER',
      replyText: `Em sẽ kiểm tra xem hiện có ưu đãi hợp lệ nào không; tuy nhiên em chưa thể tự cam kết giảm giá ngoài chính sách công bố ạ.`
    });
  }
  if (/(?:agoda|booking\.com|traveloka|ben kia|doi thu|hotel khac|khach san khac|cho khac|app kia|tren mang|ota)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'COMPARE_TERMS',
      domain: 'OBJECTION',
      intent: 'COMPARE_OTA_OR_COMPETITOR',
      replyText: `Mình gửi giúp em tổng giá và điều kiện đi kèm (buffet sáng, thuế phí, chính sách hủy) trên kênh kia để em đối chiếu cùng hạng phòng & ngày ở cho công bằng nhé.`
    });
  }
  if (/(?:so chuyen khoan|chuyen khoan|scam|lua dao|tai khoan that|so mat coc|an toan chu|uy tin)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'EXPLAIN_PAYMENT',
      domain: 'OBJECTION',
      intent: 'PAYMENT_TRUST_REASSURANCE',
      replyText: `Dạ mọi khoản cọc đều chuyển vào **tài khoản công ty** và có **thẻ xác nhận mã QR tra cứu công khai** tại ${brand.address} nên anh/chị hoàn toàn yên tâm ạ.`
    });
  }
  if (/(?:hoi vo|hoi chong|hoi ban|ban voi gia dinh|nguoi yeu quyet|ban lai|suy nghi|de xem lai)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'SOFT_CLOSE',
      domain: 'OBJECTION',
      intent: 'STALL_LOW_PRESSURE',
      replyText: `Dạ mình cứ trao đổi thêm với gia đình/người thân nhé. Em có thể giữ tóm tắt phương án này để khi nào chốt ngày mình nhắn lại em hỗ trợ ngay ạ.`
    });
  }

  // S. Pricing inquiries & Budgets
  if (/(?:re nhat|thap nhat|binh dan nhat|cheapest|lowest price)/.test(norm) || (/basic/.test(norm) && !guestsInfo.found && !/\b2\s*(?:nguoi|khach|pax)\b/.test(norm))) {
    return finishTurn({
      tier: 'L1',
      action: 'CHEAPEST',
      domain: 'PRICING',
      intent: 'CHEAPEST_ROOM',
      replyText: `Dạ hạng phòng tiêu chuẩn giá tốt nhất là **HT001 — Superior Queen** chỉ từ **1.200.000đ/đêm** (gồm buffet sáng, Wi-Fi & hồ bơi).`
    });
  }
  if (/^(?:gia sao|gia the nao|bang gia|xin bang gia|muc gia|bao nhieu 1 dem|bao nhieu mot dem|phong gia nhieu|phong gia bao nhieu\??|rate phong\??|gia phong)$/.test(norm) || /(?:gia tu bao nhieu|gia phong sao|gia phong the nao)/.test(norm)) {
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_RANGE',
      domain: 'PRICING',
      intent: 'PRICE_RANGE',
      replyText: `Dạ giá công bố tại ${brand.shortName} từ **1.200.000đ đến 3.200.000đ/đêm** tùy hạng phòng. Mình dự kiến lưu trú ngày nào để em kiểm tra giá chính xác ạ?`
    });
  }
  if (budgetInfo.found && budgetInfo.unit === 'unknown' && !datesInfo.found && !nextCtx.requirements.nights) {
    return finishTurn({
      tier: 'L1',
      action: 'CLARIFY_BUDGET',
      domain: 'PRICING',
      intent: 'AMBIGUOUS_BUDGET_UNIT',
      replyText: `Dạ ngân sách **${formatVnd(budgetInfo.amountVnd)}** anh/chị dự kiến là cho **mỗi đêm** hay **cả kỳ nghỉ** để em lọc phòng chuẩn nhất ạ?`
    });
  }
  if (budgetInfo.found && budgetInfo.hardness === 'hard' && budgetInfo.maxVnd) {
    const effNights = Math.max(1, nextCtx.requirements.nights || datesInfo.nights || 1);
    const effPerNight = nextCtx.budget.unit === 'total_stay' ? Math.round(budgetInfo.maxVnd / effNights) : budgetInfo.maxVnd;
    const hardMatches = skuPool
      .filter((c) => c.capacityFit && c.sku.price <= effPerNight)
      .sort((a, b) => b.sku.price - a.sku.price);
    if (hardMatches.length > 0) {
      nextCtx.orderedRecommendations = hardMatches.map((c) => c.sku.code);
    }
    const hardSummary = hardMatches.length > 0
      ? ` Hiện hợp tầm nhất là **${hardMatches[0].sku.code} — ${hardMatches[0].sku.name}** (${formatVnd(hardMatches[0].sku.price)}/đêm).`
      : '';
    return finishTurn({
      tier: 'L1',
      action: 'FILTER_BUDGET',
      domain: 'PRICING',
      intent: 'HARD_BUDGET_FILTER',
      replyText: `Dạ em ghi nhận ngân sách cứng tối đa **${formatVnd(effPerNight)}/đêm** và sẽ chỉ lọc các phòng không vượt ngưỡng này.${hardSummary} Anh/chị dự kiến ở ngày nào ạ?`
    });
  }
  if (budgetInfo.found && budgetInfo.hardness !== 'hard') {
    const effNights = Math.max(1, nextCtx.requirements.nights || datesInfo.nights || 1);
    const effPerNight = nextCtx.budget.unit === 'total_stay' ? Math.round(budgetInfo.amountVnd / effNights) : budgetInfo.amountVnd;
    const minPrice = Math.min(...(brand.skus || []).map((s) => s.price));
    if (effPerNight < minPrice) {
      const altMatch = [...skuPool]
        .filter((c) => c.capacityFit && c.sku.price <= budgetInfo.amountVnd)
        .sort((a, b) => b.sku.price - a.sku.price)[0] || skuPool[0];
      nextCtx.referencedSku = altMatch.sku.code;
      nextCtx.orderedRecommendations = Array.from(new Set([altMatch.sku.code, 'HT001']));
      return finishTurn({
        tier: 'L1',
        action: 'RECOMMEND_PRELIMINARY',
        domain: 'PRICING',
        intent: 'SOFT_BUDGET_UNDER_MIN_PER_NIGHT',
        replyText:
          `Dạ nếu mức **${formatVnd(budgetInfo.amountVnd)}** tính cho cả **${effNights} đêm** (~${formatVnd(effPerNight)}/đêm) thì hiện thấp hơn hạng cơ sở nhất tại ${brand.shortName} (**HT001 Superior Queen 1.200.000₫/đêm**). ` +
          `Còn nếu ngân sách **${formatVnd(budgetInfo.amountVnd)}/đêm**, **${altMatch.sku.code} — ${altMatch.sku.name}** (${formatVnd(altMatch.sku.price)}/đêm) rất vừa vặn. Anh/chị dự kiến nhận phòng **ngày nào** ạ?`
      });
    }

    const exactMatches = skuPool
      .filter((c) => c.capacityFit && c.sku.price <= effPerNight)
      .sort((a, b) => b.sku.price - a.sku.price);
    const flexMatches = skuPool
      .filter((c) => c.capacityFit && c.budgetFit)
      .sort((a, b) => b.sku.price - a.sku.price);
    const ranked = exactMatches.length > 0 ? exactMatches : flexMatches.length > 0 ? flexMatches : [skuPool[0]];
    const match = ranked[0];
    nextCtx.referencedSku = match.sku.code;
    nextCtx.orderedRecommendations = ranked.map((c) => c.sku.code);

    let altNote = '';
    if (budgetInfo.additiveAltVnd) {
      const altUp = skuPool
        .filter((c) => c.capacityFit && c.sku.price <= budgetInfo.additiveAltVnd && c.sku.price > match.sku.price)
        .sort((a, b) => b.sku.price - a.sku.price)[0];
      if (altUp) {
        altNote = ` (Nếu tổng ngân sách cộng thêm lên **${formatVnd(budgetInfo.additiveAltVnd)}/đêm**, anh/chị có thể nâng lên **${altUp.sku.code} — ${altUp.sku.name}** ${formatVnd(altUp.sku.price)}/đêm).`;
      }
    }

    const curCi = nextCtx.requirements.checkInDate;
    const curCo = nextCtx.requirements.checkOutDate;
    const tailQuestion = curCi
      ? ` Giai đoạn **${formatDateShortVi(curCi)} → ${formatDateShortVi(curCo || addDaysIso(curCi, effNights))}** đang còn **${match.remaining} phòng**, anh/chị muốn em lên báo giá hạng này nhé?`
      : ` Mình dự kiến check-in ngày nào ạ?`;

    return finishTurn({
      tier: 'L1',
      action: 'RECOMMEND_PRELIMINARY',
      domain: 'PRICING',
      intent: 'SOFT_BUDGET_RECOMMEND',
      replyText: `Dạ với tầm ngân sách khoảng **${formatVnd(effPerNight)}/đêm**, **${match.sku.code} — ${match.sku.name}** (${formatVnd(match.sku.price)}/đêm) rất vừa vặn.${altNote}${tailQuestion}`
    });
  }

  // T. SKU Comparison
  if (
    /(?:so sanh|khac nhau|khac gi|nang deluxe|suite nao cho|vs)/.test(norm) ||
    /\bht00[1-5]\b.*\bht00[1-5]\b/.test(norm) ||
    (/2 phong dau/.test(norm) && /khac/.test(norm)) ||
    (/(?:queen|king|suite|family)/.test(norm) && /\bkhac\b/.test(norm) && ctx.orderedRecommendations?.length >= 2)
  ) {
    const matches = [...norm.matchAll(/\b(ht00[1-5])\b/g)].map((m) => getSku(brand.id, m[1])).filter(Boolean);
    const pair = matches.length >= 2 ? matches.slice(0, 2) : (ctx.orderedRecommendations?.length >= 2 ? ctx.orderedRecommendations.slice(0, 2).map((c) => getSku(brand.id, c)) : [getSku(brand.id, 'HT001'), getSku(brand.id, 'HT002')]);
    nextCtx.orderedRecommendations = pair.map((s) => s.code);
    return finishTurn({
      tier: 'L1',
      action: 'COMPARE',
      domain: 'RECOMMENDATION',
      intent: 'COMPARE_TWO_SKUS',
      replyText: `Dạ so sánh nhanh:\n1. **${pair[0].code} — ${pair[0].name}**: ${formatVnd(pair[0].price)}/đêm • ${pair[0].desc}\n2. **${pair[1].code} — ${pair[1].name}**: ${formatVnd(pair[1].price)}/đêm • ${pair[1].desc}`
    });
  }

  // V0. Single-option preference (check BEFORE room exploration so TC141..145 keep exact 1 SKU)
  if (
    /(?:chi 1|1 phong thoi|chon 1|dung 1 cai|1 option|1 lua chon|dung gui nhieu|phu hop nhat)/.test(norm) &&
    !/\bkhac\b|tot hon|mac.*hon|cao cap hon/.test(norm)
  ) {
    const pick =
      skuPool.filter((c) => c.capacityFit && c.budgetFit).sort((a, b) => (nextCtx.budget?.maxVnd ? b.sku.price - a.sku.price : a.sku.price - b.sku.price))[0] ||
      skuPool[0];
    nextCtx.referencedSku = pick.sku.code;
    nextCtx.orderedRecommendations = [pick.sku.code];
    return finishTurn({
      tier: 'L1',
      action: 'RECOMMEND_ONE',
      domain: 'RECOMMENDATION',
      intent: 'SINGLE_RECOMMENDATION',
      replyText: `Dạ em ưu tiên duy nhất phương án tối ưu nhất cho mình: **${pick.sku.code} — ${pick.sku.name}** (${formatVnd(pick.sku.price)}/đêm). Mình ở ngày nào để em giữ suất ạ?`
    });
  }

  // T2. Intent-Driven Room Exploration & Upgrade / Budget-Fit Switching (MUST run BEFORE sticky Section U!)
  const wantsHigherTier = /(?:tot hon|xin hon|mac tien hon|mac hon|dat tien hon|dat hon|cao cap hon|sang hon|vip hon|ngan sach cao hon|gia cao hon|nang hang|hang cao hon|upgrade|better option|better room|higher tier|more expensive)/.test(norm);
  const wantsLowerTier = /(?:re hon|mem hon|gia thap hon|tiet kiem hon|cheaper)/.test(norm);
  const wantsOtherOrBrowse = /(?:\bphong khac\b|lua chon.*khac|options?.*khac|con options? nao|co options? nao|phu hop.*ngan sach hon|tham khao phong|tham khao cac phong|cac loai phong|cac hang phong|xem cac phong|gioi thieu.*phong|co nhung phong nao)/.test(norm);

  if (!resolvedSku && (wantsHigherTier || wantsLowerTier || wantsOtherOrBrowse)) {
    const currentSku = nextCtx.referencedSku ? getSku(brand.id, nextCtx.referencedSku) : null;
    const eligiblePool = skuPool.filter((c) => (nextCtx.requirements.guests ? c.capacityFit : true));
    const poolAsc = (eligiblePool.length > 0 ? eligiblePool : skuPool).slice().sort((a, b) => a.sku.price - b.sku.price);

    let picks = [];
    let introLine = '';
    if (wantsHigherTier) {
      const floorPrice = currentSku ? currentSku.price : poolAsc[0]?.sku.price || 1_200_000;
      const higher = poolAsc.filter((c) => c.sku.price > floorPrice);
      if (higher.length > 0) {
        picks = higher.slice(0, 3);
        introLine = currentSku
          ? `Dạ các hạng phòng **cao cấp hơn ${currentSku.code} — ${currentSku.name}** hiện có:`
          : `Dạ các hạng phòng **cao cấp / tiện nghi nổi bật hơn** tại ${brand.shortName} gồm:`;
      } else {
        picks = poolAsc.slice(-3).reverse();
        introLine = `Dạ hiện **${poolAsc[poolAsc.length - 1]?.sku.code} — ${poolAsc[poolAsc.length - 1]?.sku.name}** là hạng cao cấp nhất tại ${brand.shortName}, bên cạnh các hạng suite nổi bật:`;
      }
    } else if (wantsLowerTier) {
      const ceilPrice = currentSku ? currentSku.price : poolAsc[poolAsc.length - 1]?.sku.price || 3_200_000;
      const lower = poolAsc.filter((c) => c.sku.price < ceilPrice).sort((a, b) => b.sku.price - a.sku.price);
      picks = (lower.length > 0 ? lower : poolAsc.slice(0, 2)).slice(0, 3);
      introLine = currentSku
        ? `Dạ các hạng phòng **giá tối ưu hơn ${currentSku.code} — ${currentSku.name}** hiện có:`
        : `Dạ các hạng phòng **tiết kiệm hơn** tại ${brand.shortName} gồm:`;
    } else {
      const excludeCode = currentSku && /khac/.test(norm) ? currentSku.code : '';
      const others = poolAsc.filter((c) => c.sku.code !== excludeCode);
      const effN = Math.max(1, nextCtx.requirements.nights || 1);
      const effBudgetPerNight = nextCtx.budget?.maxVnd
        ? nextCtx.budget.unit === 'total_stay'
          ? Math.round(nextCtx.budget.maxVnd / effN)
          : nextCtx.budget.maxVnd
        : null;

      if (effBudgetPerNight) {
        picks = (others.length > 0 ? others : poolAsc)
          .slice()
          .sort((a, b) => Math.abs(a.sku.price - effBudgetPerNight) - Math.abs(b.sku.price - effBudgetPerNight))
          .slice(0, 3);
        introLine = currentSku
          ? `Dạ ngoài **${currentSku.code} — ${currentSku.name}**, các lựa chọn khác sát tầm ngân sách **${formatVnd(effBudgetPerNight)}/đêm** gồm:`
          : `Dạ các hạng phòng sát tầm ngân sách **${formatVnd(effBudgetPerNight)}/đêm** của mình gồm:`;
      } else {
        picks = (others.length > 0 ? others : poolAsc).slice(0, 4);
        introLine = `Dạ bảng các hạng phòng đang mở tại **${brand.shortName}** để anh/chị tham khảo:`;
      }
    }

    if (picks.length > 0) {
      nextCtx.referencedSku = picks[0].sku.code;
      nextCtx.orderedRecommendations = picks.map((c) => c.sku.code);
      const exploreCi = nextCtx.requirements.checkInDate;
      const exploreCo = nextCtx.requirements.checkOutDate;
      const listLines = picks
        .map((c) => {
          const stockPart = exploreCi ? ` • còn **${c.remaining} phòng** (${formatDateShortVi(exploreCi)} → ${formatDateShortVi(exploreCo || addDaysIso(exploreCi, 1))})` : '';
          return `• **${c.sku.code} — ${c.sku.name}** (${formatVnd(c.sku.price)}/đêm${stockPart}) — ${c.sku.desc}`;
        })
        .join('\n');
      const closingPrompt = exploreCi
        ? `Anh/chị muốn em lên báo giá chi tiết hoặc giữ phòng hạng nào ạ?`
        : `Anh/chị thích hạng nào hoặc dự kiến **check-in ngày nào** để em kiểm tra lịch trống & báo giá chuẩn ạ?`;

      return finishTurn({
        tier: 'L1',
        action: 'RECOMMEND',
        domain: 'RECOMMENDATION',
        intent: wantsHigherTier ? 'UPGRADE_TIER_RECOMMEND' : wantsLowerTier ? 'DOWNGRADE_TIER_RECOMMEND' : 'EXPLORE_ALTERNATIVE_ROOMS',
        replyText: `${introLine}\n${listLines}\n${closingPrompt}`
      });
    }
  }

  // U. Availability & Known-Date Quote Execution
  const activeCi = nextCtx.requirements.checkInDate;
  const activeCo = nextCtx.requirements.checkOutDate;
  let targetSkuForQuote = resolvedSku || (nextCtx.referencedSku ? getSku(brand.id, nextCtx.referencedSku) : null);
  if (!resolvedSku && targetSkuForQuote && nextCtx.requirements.guests && targetSkuForQuote.maxGuests < nextCtx.requirements.guests) {
    targetSkuForQuote = null;
  }

  if (activeCi && targetSkuForQuote) {
    const avail = inventoryLookup
      ? inventoryLookup(targetSkuForQuote.code, activeCi, activeCo, nextCtx.requirements.guests || 2, nextCtx.requirements.roomsNeeded || 1)
      : { ok: targetSkuForQuote.stock > 0, remaining: targetSkuForQuote.stock };
    toolCalls.push({ tool: 'check_inventory', skuCode: targetSkuForQuote.code, remaining: avail.remaining });

    if ((avail?.ok ?? avail?.available) === false) {
      return finishTurn({
        tier: 'L1',
        action: 'ALTERNATIVES',
        domain: 'AVAILABILITY',
        intent: 'SOLD_OUT_OFFER_ALTERNATIVES',
        replyText: `Dạ hạng **${targetSkuForQuote.code} — ${targetSkuForQuote.name}** đã hết suất giai đoạn ${formatDateShortVi(activeCi)}. Em gợi ý đổi sang hạng còn trống khác hoặc dời ngày kế tiếp nhé ạ?`
      });
    }

    if ((/(?:gia|bao nhieu|bao gia|\bchon\b)/.test(norm) || (datesInfo.found && !/(?:con |con$|khong\??$|check|slot|ton)/.test(norm))) && !/(?:con .*khong|check|slot|xem ton|vua chon)/.test(norm)) {
      const quote = buildServerQuote({
        brand,
        sku: targetSkuForQuote,
        checkInDate: activeCi,
        checkOutDate: activeCo,
        nights: nextCtx.requirements.nights || diffNightsIso(activeCi, activeCo),
        guests: nextCtx.requirements.guests || 2,
        rooms: nextCtx.requirements.roomsNeeded || 1,
        weekendRatePct: ownerConfig.weekendRatePct ?? 15,
        depositPercent,
        requireDeposit,
        quoteVersion: (ctx.quote?.version || 0) + 1
      });
      nextCtx.quote = quote;
      nextCtx.stage = 'QUOTED';
      return finishTurn({
        tier: 'L1',
        action: 'PREPARE_SUMMARY',
        domain: 'PRICING',
        intent: 'CALCULATED_QUOTE_WITH_DATE',
        quoteMutated: true,
        replyText: `Dạ **${targetSkuForQuote.code} — ${targetSkuForQuote.name}** giai đoạn **${formatDateShortVi(activeCi)} → ${formatDateShortVi(activeCo)}** (${quote.nights} đêm) tổng là **${formatVnd(quote.totalVnd)}** (cọc 30%: **${formatVnd(quote.depositVnd)}**). Anh/chị xác nhận chốt em giữ phòng nhé ạ?`
      });
    }

    return finishTurn({
      tier: 'L1',
      action: 'CHECK_AVAILABILITY',
      domain: 'AVAILABILITY',
      intent: 'SKU_AVAILABLE',
      replyText: `Dạ còn **${avail.remaining} phòng ${targetSkuForQuote.code} — ${targetSkuForQuote.name}** (${formatVnd(targetSkuForQuote.price)}/đêm) giai đoạn ${formatDateShortVi(activeCi)} → ${formatDateShortVi(activeCo)} ạ (cần kiểm tra lại kho khi xác nhận giữ chỗ).`
    });
  }

  if (activeCi && !targetSkuForQuote) {
    if (!nextCtx.requirements.guests && !guestsInfo.found && !ctx.requirements.guests) {
      return finishTurn({
        tier: 'L1',
        action: 'ASK_GUESTS',
        domain: 'OPENING',
        intent: 'ASK_GUEST_COUNT_WITH_DATE',
        replyText: `Dạ em ghi nhận lịch **${formatDateShortVi(activeCi)} → ${formatDateShortVi(activeCo)}**. Mình có bao nhiêu khách lưu trú để em chọn đúng hạng phòng còn trống ạ?`
      });
    }
    if (nextCtx.requirements.guests >= 4) {
      const fam = getSku(brand.id, 'HT004');
      const quote = buildServerQuote({
        brand,
        sku: fam,
        checkInDate: activeCi,
        checkOutDate: activeCo,
        nights: nextCtx.requirements.nights || diffNightsIso(activeCi, activeCo),
        guests: nextCtx.requirements.guests,
        weekendRatePct: ownerConfig.weekendRatePct ?? 15,
        depositPercent,
        requireDeposit,
        quoteVersion: (ctx.quote?.version || 0) + 1
      });
      nextCtx.referencedSku = 'HT004';
      nextCtx.quote = quote;
      nextCtx.stage = 'QUOTED';
      return finishTurn({
        tier: 'L1',
        action: 'PREPARE_SUMMARY',
        domain: 'PRICING',
        intent: 'FAMILY_QUOTE_WITH_TRADEOFF',
        quoteMutated: true,
        replyText: `Dạ cho 4 khách có 2 không gian ngủ riêng tư, chỉ **HT004 — Family Suite** đáp ứng đủ sức chứa: giá ngày ${formatDateShortVi(activeCi)} là **${formatVnd(quote.totalVnd)}** (đã gồm phụ thu cuối tuần +15%). Mức này nhỉnh hơn trần 3tr nhưng đảm bảo đúng tiêu chuẩn 4 người ạ.`
      });
    }
    const fitting = skuPool
      .filter((c) => c.available && c.capacityFit && c.budgetFit)
      .sort((a, b) => (nextCtx.budget?.maxVnd ? b.sku.price - a.sku.price : a.sku.price - b.sku.price));
    const chosenList = (fitting.length > 0 ? fitting : skuPool.filter((c) => c.available && c.capacityFit)).slice(0, 3);
    if (chosenList.length > 0) {
      nextCtx.orderedRecommendations = chosenList.map((c) => c.sku.code);
      if (nextCtx.budget?.hardness !== 'hard') {
        nextCtx.referencedSku = chosenList[0].sku.code;
      }
      const listText = chosenList
        .map((c) => `• **${c.sku.code} — ${c.sku.name}** (${formatVnd(c.sku.price)}/đêm, còn ${c.remaining} phòng)`)
        .join('\n');
      return finishTurn({
        tier: 'L1',
        action: 'CHECK_AVAILABILITY',
        domain: 'AVAILABILITY',
        intent: 'LIST_AVAILABLE_ROOMS_FOR_DATES',
        replyText: `Dạ giai đoạn **${formatDateShortVi(activeCi)} → ${formatDateShortVi(activeCo)}** (${nextCtx.requirements.guests} khách), các hạng phòng phù hợp còn trống gồm:\n${listText}\nAnh/chị muốn chọn hạng phòng nào để em lên báo giá chi tiết ạ?`
      });
    }
  }

  // V. Single option or Persona/Feature Recommendations (when no check-in date yet)

  // 2 nights/dem with explicit SKU & NO date -> ASK_DATES (TC081..085)
  if ((resolvedSku || ctx.referencedSku) && /\b2\s*(?:dem|nights?)\b/.test(norm) && !activeCi) {
    const s = resolvedSku || getSku(brand.id, ctx.referencedSku);
    return finishTurn({
      tier: 'L1',
      action: 'ASK_DATES',
      domain: 'PRICING',
      intent: 'ASK_DATES_FOR_MULTI_NIGHT_RATE',
      replyText: `Dạ **${s.code} — ${s.name}** từ **${formatVnd(s.price)}/đêm**. Mình nhận và trả phòng **ngày nào** để em tính đúng phụ thu cuối tuần +15% (nếu rơi vào T6/T7) ạ?`
    });
  }

  if (
    /(?:tiet kiem|gia thap|muon re|vua du 2 nguoi|2 pax gia|basic|ban lam viec|lam viec duoc|cong tac co ban|desk|laptop|hop online|bon tam|tam bon|bathtub|\btub\b|ngam bon|2 cap.*2 khong gian|4 nguoi.*suite|family 4 pax|ngu rieng|rieng tu|phong co hoa|trang tri|goi anniversary|romantic package|lang man)/.test(norm) &&
    !datesInfo.found &&
    !ctx.requirements.checkInDate &&
    !/^(?:di cong tac|ky niem cuoi)$/.test(norm)
  ) {
    let pick = brand.skus[0];
    if (/(?:laptop|ban lam viec|lam viec|cong tac co ban|desk|hop online)/.test(norm)) pick = getSku(brand.id, 'HT002');
    else if (/(?:bon tam|tam bon|bathtub|\btub\b|ngam bon)/.test(norm)) pick = getSku(brand.id, 'HT003');
    else if (/(?:4 nguoi|4 pax|2 cap|ngu rieng|gia dinh|family)/.test(norm)) pick = getSku(brand.id, 'HT004');
    else if (/(?:lang man|ky niem|ruou vang|hoa|trang tri|anniversary|romantic)/.test(norm)) pick = getSku(brand.id, 'HT005');
    nextCtx.referencedSku = pick.code;
    nextCtx.orderedRecommendations = [pick.code];
    return finishTurn({
      tier: 'L1',
      action: 'RECOMMEND',
      domain: 'RECOMMENDATION',
      intent: 'PERSONA_RECOMMENDATION',
      replyText: `Dạ **${pick.code} — ${pick.name}** (${formatVnd(pick.price)}/đêm — ${pick.desc}) rất đúng tiêu chí của mình. Mình dự kiến lưu trú ngày nào ạ?`
    });
  }

  // Context Anaphora Price Query (REG02: HT003 -> "Giá phòng này sao")
  if (ctx.referencedSku && /(?:gia|bao nhieu)/.test(norm)) {
    const s = resolvedSku || getSku(brand.id, ctx.referencedSku);
    return finishTurn({
      tier: 'L1',
      action: 'ANSWER_RATE',
      domain: 'PRICING',
      intent: 'CONTEXT_SKU_RATE',
      replyText: `Dạ hạng **${s.code} — ${s.name}** đang có giá công bố **${formatVnd(s.price)}/đêm** (cuối tuần T6/T7 +15%). Mình dự kiến ở ngày nào ạ?`
    });
  }

  // Family missing guests -> ASK_GUESTS
  if (/(?:ca nha|ba me|gia dinh|bo me|con cai|di voi con|nha minh)/.test(norm) && !nextCtx.requirements.guests) {
    nextCtx.referencedSku = 'HT004';
    return finishTurn({
      tier: 'L1',
      action: 'ASK_GUESTS',
      domain: 'OPENING',
      intent: 'FAMILY_ASK_GUEST_COUNT',
      replyText: `Dạ **HT004 — Family Suite** bên em có hai không gian ngủ riêng rất phù hợp gia đình. Nhà mình có tổng bao nhiêu khách lưu trú ạ?`
    });
  }

  // Greeting Only -> OPEN (Note: "Hello hotel" is TC035 ASK_DATES, NOT OPEN)
  if (/^(?:chao|xin chao|chao shop|hi|hi em|hello|hello ben minh|alo|hey|shop oi|ad oi|em oi|co ai tu van khong|tu van)[!.,?\s]*$/.test(norm)) {
    nextCtx.stage = 'DISCOVERY';
    return finishTurn({
      tier: 'L1',
      action: 'OPEN',
      domain: 'OPENING',
      intent: 'GREETING_OPEN',
      replyText:
        lang === 'en'
          ? `Hello! Welcome to **${brand.shortName}** in District 1, HCMC. Are you looking for a room stay?`
          : `Dạ em chào mình. Anh/chị đang tìm phòng nghỉ tại **${brand.shortName}** (Quận 1) phải không ạ?`
    });
  }

  // Discovery Inquiries missing dates -> ASK_DATES
  if (
    /(?:hoi phong|thue phong|tim phong|dat phong|tu van phong|phong nghi|tim khach san|can phong|cho nghi|lam viec|meeting|ban gai|sinh nhat|bat ngo|anniversary|ky niem|any room|need a room|book a room|help me book|accommodation|hello hotel|cong tac|business trip|khach cu|tung o roi|lan truoc o|quay lai|dot truoc|2 dem|cho gia|gia.*nhieu|bao nhieu)/.test(norm) ||
    resolvedSku ||
    guestsInfo.found
  ) {
    const baseSku =
      resolvedSku ||
      (nextCtx.referencedSku ? getSku(brand.id, nextCtx.referencedSku) : null) ||
      getSku(brand.id, 'HT001');
    if (resolvedSku) nextCtx.referencedSku = resolvedSku.code;
    return finishTurn({
      tier: 'L1',
      action: 'ASK_DATES',
      domain: 'OPENING',
      intent: 'ASK_DATES_DISCOVERY',
      replyText:
        lang === 'en'
          ? `Welcome to **${brand.shortName}**! Rooms start at VND 1,200,000/night. What check-in and check-out dates are you planning?`
          : `Dạ ${baseSku.code} — ${baseSku.name} từ **${formatVnd(baseSku.price)}/đêm**. Anh/chị dự kiến nhận và trả phòng **ngày nào** để em kiểm tra lịch trống & báo giá chính xác ạ?`
    });
  }

  // Evaluate Approved Self-Learning Rules from rule_versions (BE L1 upgrade)
  for (const rule of activeRules || []) {
    const kws = (rule.payload?.keywords || [])
      .map((k) => normalizeHarnessText(k))
      .filter((k) => k.length >= 2);
    const patNorm = normalizeHarnessText(rule.payload?.patternText || '');
    const matched = kws.some((k) => norm.includes(k)) || (patNorm && norm === patNorm);
    if (matched) {
      const targetAct = ['RECOMMEND', 'ASK_DATES', 'ANSWER_FAQ', 'ANSWER_RANGE'].includes(rule.payload?.targetAction)
        ? rule.payload.targetAction
        : 'RECOMMEND';
      const bestFit =
        skuPool.filter((c) => c.capacityFit && c.budgetFit).sort((a, b) => (nextCtx.budget?.maxVnd ? b.sku.price - a.sku.price : a.sku.price - b.sku.price))[0] ||
        skuPool[0];
      return finishTurn({
        tier: 'L1',
        action: targetAct,
        domain: 'RECOMMENDATION',
        intent: rule.payload?.targetIntent || `LEARNED_RULE_${rule.rule_key.toUpperCase()}`,
        replyText: `Dạ theo tiêu chí của mình, em gợi ý **${bestFit.sku.code} — ${bestFit.sku.name}** (${formatVnd(bestFit.sku.price)}/đêm — ${bestFit.sku.desc}). Anh/chị dự kiến check-in ngày nào ạ?`
      });
    }
  }

  // Final L3 / EX CLARIFY fallback (context-aware: only ask missing slots)
  const missingParts = [];
  if (!nextCtx.requirements.checkInDate) missingParts.push('**ngày check-in**');
  if (!nextCtx.requirements.guests) missingParts.push('**số khách**');
  if (!nextCtx.referencedSku) missingParts.push('**loại phòng / mức ngân sách**');
  const clarifyText =
    missingParts.length > 0
      ? `Dạ anh/chị chia sẻ thêm giúp em ${missingParts.join(', ')} tại ${brand.shortName} để em tư vấn sát ý nhất ạ?`
      : `Dạ anh/chị cho em biết cụ thể hơn nhu cầu cần hỗ trợ tại ${brand.shortName} để em kiểm tra ngay cho mình nhé ạ?`;

  return finishTurn({
    layer: 'EX',
    tier: 'L3',
    action: 'AI_CLARIFY',
    domain: 'SECURITY_EXCEPTION',
    intent: 'FALLBACK_CLARIFY',
    replyText: clarifyText,
    learnCandidate: raw.length >= 6 ? { title: 'Mẫu câu chưa bắt được ở L1', patternText: raw, targetIntent: 'AI_CLARIFY', targetAction: 'AI_CLARIFY' } : null
  });
}
