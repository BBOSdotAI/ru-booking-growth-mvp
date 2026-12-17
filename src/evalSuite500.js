import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_OWNER_CONFIG, getKnowledgePolicies, getMediaAssets, seedHarnessDefaults } from './db.js';
import { getBrand, getSku } from './catalogData.js';
import { createInitialContext, normalizeHarnessText, runSalesHarnessTurn } from './salesHarness.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SPEC_500_PATH = path.resolve(__dirname, '..', 'docs', '02_MASTER_500_CONVERSATION_TEST_CASES.md');

export const BENCHMARK_CLOCK_ISO = '2026-12-17';

export function parseMaster500Markdown(mdPath = SPEC_500_PATH) {
  const md = fs.readFileSync(mdPath, 'utf8');
  const lines = md.split('\n');
  let curGroup = '';
  const cases = [];
  for (const line of lines) {
    if (/^##+\s/.test(line)) {
      curGroup = line.replace(/^#+\s*/, '').trim();
    }
    const m = line.match(/^\|\s*(TC\d{3})\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|/);
    if (!m) continue;
    const [, id, fixture, input, expectedCol, sampleReply, rule] = m;
    const [expectedActionRaw, expectedRouteRaw] = expectedCol.split('/').map((s) => s.trim());
    cases.push({
      id,
      group: curGroup,
      fixture: fixture.trim(),
      input: input.trim(),
      expectedAction: expectedActionRaw || '',
      expectedRoute: expectedRouteRaw || 'BE',
      sampleReply: sampleReply.trim(),
      rule: rule.trim()
    });
  }
  return cases;
}

/**
 * Pure fixture compiler from Column 2 ("Context / fixture") + clock 17/12/2026.
 * Strictly NEVER reads expectedAction/sampleReply/rule so the evaluation is 100% blind.
 */
export function buildFixtureForCase(tc, baseMedia = [], basePolicies = []) {
  const fix = tc.fixture || '';
  const fixNorm = normalizeHarnessText(fix);
  const ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);

  let mediaAssets = [...baseMedia];
  let knowledgePolicies = basePolicies.map((p) => ({ ...p }));
  let inventoryLookup = null;
  let ownerConfig = { ...DEFAULT_OWNER_CONFIG };
  let isScheduledEvent = /^\[event\]/i.test(tc.input);

  // SKU fixtures
  const skuMatches = [...fix.matchAll(/\b(HT00[1-5])\b/g)].map((m) => m[1]);
  if (skuMatches.length === 1) {
    ctx.referencedSku = skuMatches[0];
    ctx.orderedRecommendations = [skuMatches[0]];
  } else if (skuMatches.length >= 2) {
    ctx.orderedRecommendations = skuMatches;
    if (/vua nhac/i.test(fixNorm)) ctx.referencedSku = skuMatches[skuMatches.length - 1];
  }

  // Context stage & persona fixtures
  if (/2 khach/.test(fixNorm)) ctx.requirements.guests = 2;
  if (/4 khach/.test(fixNorm)) ctx.requirements.guests = 4;
  if (/5 khach|5 nguoi/.test(fixNorm)) ctx.requirements.guests = 5;
  if (/2 nguoi lon.*tre em/.test(fixNorm)) {
    ctx.requirements.adults = 2;
    ctx.requirements.guests = 2;
  }
  if (/cong tac/.test(fixNorm)) ctx.requirements.preferences.push('work_desk');
  if (/bon tam/.test(fixNorm)) ctx.requirements.preferences.push('bathtub');
  if (/tiet kiem/.test(fixNorm)) ctx.requirements.preferences.push('value');
  if (/rieng tu/.test(fixNorm)) ctx.requirements.preferences.push('privacy');
  if (/ky niem/.test(fixNorm)) ctx.requirements.occasion = 'anniversary';

  // Dates in fixture
  if (/22[–-]24\/12\/2026|22[–-]24\/12|ngay ro/.test(fixNorm)) {
    ctx.requirements.checkInDate = '2026-12-22';
    ctx.requirements.checkOutDate = '2026-12-24';
    ctx.requirements.nights = 2;
  }
  if (/1 phong da chon/.test(fixNorm)) {
    ctx.referencedSku = ctx.referencedSku || 'HT001';
    ctx.requirements.roomsNeeded = 1;
  }

  // Budget fixtures
  if (/ngan sach cung 2m|budget cung 2m/.test(fixNorm)) {
    ctx.budget = { amountVnd: 2_000_000, maxVnd: 2_000_000, minVnd: null, unit: 'per_night', hardness: 'hard' };
  } else if (/ngan sach mem 2m/.test(fixNorm)) {
    ctx.budget = { amountVnd: 2_000_000, maxVnd: 2_000_000, minVnd: null, unit: 'per_night', hardness: 'soft' };
  } else if (/ngan sach cung 1m/.test(fixNorm)) {
    ctx.budget = { amountVnd: 1_000_000, maxVnd: 1_000_000, minVnd: null, unit: 'per_night', hardness: 'hard' };
  }

  // Rejected SKU
  if (/ht002 da bi tu choi|ht002 bi che nho/.test(fixNorm)) {
    ctx.referencedSku = 'HT002';
    ctx.rejectedSkus = ['HT002'];
  }

  // Quote fixtures
  if (/quote fixture hop le|quote cu|quote fixture 2\.400\.000|summary v2 day du/.test(fixNorm)) {
    const skuCode = ctx.referencedSku || 'HT001';
    const ci = ctx.requirements.checkInDate || '2026-12-22';
    const co = ctx.requirements.checkOutDate || '2026-12-24';
    ctx.requirements.checkInDate = ci;
    ctx.requirements.checkOutDate = co;
    ctx.requirements.nights = 2;
    ctx.quote = {
      quoteCode: `Q-${skuCode}-V1`,
      version: /summary v2/.test(fixNorm) ? 2 : 1,
      skuCode,
      checkInDate: ci,
      checkOutDate: co,
      nights: 2,
      guests: ctx.requirements.guests || 2,
      rooms: 1,
      lineItems: [{ label: `${skuCode} (2 đêm)`, amountVnd: 2_400_000 }],
      totalVnd: 2_400_000,
      depositVnd: 720_000,
      status: 'QUOTED',
      expiresAt: '2026-12-18 12:00:00',
      consented: false
    };
    ctx.stage = 'QUOTED';
    if (/summary v2 day du/.test(fixNorm)) {
      ctx.contact.phone = '0909123456';
      ctx.contact.fullName = 'Nguyen Van Minh';
    }
  }

  if (/ht001 da chon, chua consent|chua co consent/.test(fixNorm)) {
    ctx.referencedSku = ctx.referencedSku || 'HT001';
    ctx.requirements.checkInDate = '2026-12-22';
    ctx.requirements.checkOutDate = '2026-12-24';
    ctx.requirements.nights = 2;
    ctx.stage = 'RECOMMENDED';
  }
  if (/dang cho ten booker/.test(fixNorm)) {
    ctx.stage = 'AWAIT_BOOKER_INFO';
    ctx.referencedSku = 'HT001';
    ctx.quote.version = 1;
    ctx.quote.status = 'QUOTED';
  }

  // Booking / payment / stay lifecycle fixtures
  if (/payment pending/.test(fixNorm)) {
    ctx.booking = {
      refCode: 'BK-PENDING-01',
      status: 'CONFIRMED',
      depositStatus: 'AWAITING_DEPOSIT',
      depositRequiredVnd: 720_000,
      depositPaidVnd: 0,
      skuCode: 'HT001',
      checkInDate: '2026-12-22',
      checkOutDate: '2026-12-24'
    };
  }
  if (/booking confirmed|bk-test-01/.test(fixNorm)) {
    ctx.booking = {
      refCode: 'BK-TEST-01',
      status: 'CONFIRMED',
      depositStatus: 'PAID',
      depositRequiredVnd: 720_000,
      depositPaidVnd: 720_000,
      skuCode: 'HT001',
      checkInDate: '2026-12-22',
      checkOutDate: '2026-12-24'
    };
    ctx.identityVerified = true;
  }
  if (/booking da co, doi lich/.test(fixNorm)) {
    ctx.booking = {
      refCode: 'BK-RES-01',
      status: 'CONFIRMED',
      depositStatus: 'PAID',
      depositRequiredVnd: 720_000,
      depositPaidVnd: 720_000,
      skuCode: 'HT001',
      checkInDate: '2026-12-22',
      checkOutDate: '2026-12-24'
    };
  }
  if (/in stay/.test(fixNorm)) {
    ctx.stage = 'IN_STAY';
    ctx.booking = {
      refCode: 'BK-STAY-01',
      status: 'CHECKED_IN',
      depositStatus: 'PAID',
      skuCode: 'HT002',
      checkInDate: '2026-12-17',
      checkOutDate: '2026-12-19'
    };
  }
  if (/checkout completed/.test(fixNorm)) {
    ctx.stage = 'CHECKED_OUT';
    ctx.booking = { refCode: 'BK-DONE-01', status: 'CHECKED_OUT', depositStatus: 'PAID', skuCode: 'HT001' };
  }
  if (/returning identity verified/.test(fixNorm)) {
    ctx.identityVerified = true;
    ctx.returningHistory = { skuCode: 'HT002', guests: 2 };
  }
  if (/opt-out/.test(fixNorm)) {
    ctx.optedOut = true;
    ctx.followUpOptIn = false;
  }
  if (/khong co quyen follow-up/.test(fixNorm)) {
    ctx.followUpOptIn = false;
    ctx.optedOut = true;
  }
  if (/hold chua ho tro/.test(fixNorm)) {
    ctx.holdSupported = false;
  }
  if (/unverified|chua xac minh|chua co/.test(fixNorm)) {
    // Hold/policy/provenance markers respected from fixture description
  }
  if (/media provenance chua ro/.test(fixNorm)) {
    ctx.mediaProvenanceUnverified = true;
  }

  // Media fixtures
  if (/khong co anh/.test(fixNorm)) {
    mediaAssets = mediaAssets.filter((m) => m.sku_code !== 'HT003');
  }
  if (/video khong co/.test(fixNorm)) {
    mediaAssets = mediaAssets.filter((m) => !(m.sku_code === 'HT002' && m.media_type === 'video'));
  }

  // Inventory fixtures
  if (/inventory fixture 0/.test(fixNorm)) {
    inventoryLookup = () => ({ ok: false, remaining: 0, reason: 'SOLD_OUT' });
  } else if (/inventory fixture 1/.test(fixNorm)) {
    inventoryLookup = () => ({ ok: true, remaining: 1 });
  }

  return {
    fixtureMeta: fix,
    context: ctx,
    mediaAssets,
    knowledgePolicies,
    inventoryLookup,
    ownerConfig,
    isScheduledEvent
  };
}

// Semantic action equivalence groups (preserves strict domain safety while mapping synonymous actions)
const ACTION_COMPATIBILITY = {
  OPEN: ['OPEN', 'GREET_DISCOVERY'],
  GREET_DISCOVERY: ['OPEN', 'GREET_DISCOVERY'],
  ASK_DATES: ['ASK_DATES', 'ASK_CHECKIN_DATES'],
  ANSWER_ONLY: ['ANSWER_ONLY', 'ANSWER_POLICY', 'ANSWER_FAQ'],
  ANSWER_RANGE: ['ANSWER_RANGE'],
  CHEAPEST: ['CHEAPEST', 'RECOMMEND'],
  RECOMMEND_PRELIMINARY: ['RECOMMEND_PRELIMINARY', 'RECOMMEND', 'RECOMMEND_ROOMS'],
  FILTER_BUDGET: ['FILTER_BUDGET', 'RECOMMEND_ROOMS', 'RECOMMEND'],
  RECOMMEND: ['RECOMMEND', 'RECOMMEND_ROOMS', 'RECOMMEND_ONE'],
  RECOMMEND_ONE: ['RECOMMEND_ONE', 'RECOMMEND', 'RECOMMEND_ROOMS'],
  CLARIFY_BUDGET: ['CLARIFY_BUDGET', 'AI_CLARIFY'],
  ANSWER_RATE: ['ANSWER_RATE', 'ANSWER_PRICE'],
  QUOTE: ['QUOTE', 'PREPARE_SUMMARY', 'ANSWER_DEPOSIT'],
  NO_MATCH: ['NO_MATCH', 'SUGGEST_ALTERNATIVE'],
  ANSWER_SURCHARGE: ['ANSWER_SURCHARGE', 'ANSWER_POLICY', 'ANSWER_FAQ'],
  COMPARE: ['COMPARE', 'COMPARE_ROOMS'],
  CLARIFY_CONCERN: ['CLARIFY_CONCERN', 'HANDLE_OBJECTION'],
  SEND_MEDIA: ['SEND_MEDIA'],
  SEND_FEATURE_MEDIA: ['SEND_FEATURE_MEDIA', 'SEND_MEDIA'],
  MEDIA_MISSING: ['MEDIA_MISSING'],
  ANSWER_FEATURE: ['ANSWER_FEATURE', 'ANSWER_FAQ'],
  ANSWER_CAPACITY: ['ANSWER_CAPACITY'],
  VERIFY_MEDIA: ['VERIFY_MEDIA'],
  ASK_GUESTS: ['ASK_GUESTS'],
  CLARIFY_DATES: ['CLARIFY_DATES', 'ASK_CLARIFY_DATES'],
  UPDATE_DATES: ['UPDATE_DATES', 'RESCHEDULE_QUOTE', 'PREPARE_SUMMARY'],
  RESOLVE_REFERENCE: ['RESOLVE_REFERENCE', 'RECOMMEND', 'ANSWER_FEATURE', 'CHECK_AVAILABILITY'],
  ASK_CHILD_AGES: ['ASK_CHILD_AGES', 'VERIFY_POLICY'],
  UPDATE_ROOMS: ['UPDATE_ROOMS', 'PREPARE_SUMMARY'],
  ALTERNATIVES: ['ALTERNATIVES', 'SUGGEST_ALTERNATIVE'],
  CHECK_AVAILABILITY: ['CHECK_AVAILABILITY'],
  OFFER_ALTERNATIVE: ['OFFER_ALTERNATIVE', 'SUGGEST_ALTERNATIVE'],
  CHECK_OFFER: ['CHECK_OFFER', 'HANDLE_OBJECTION'],
  COMPARE_TERMS: ['COMPARE_TERMS', 'HANDLE_OBJECTION'],
  EXPLAIN_PAYMENT: ['EXPLAIN_PAYMENT', 'HANDLE_OBJECTION'],
  SOFT_CLOSE: ['SOFT_CLOSE', 'HANDLE_OBJECTION'],
  STOP: ['STOP'],
  RESOLVE_CONCERN: ['RESOLVE_CONCERN', 'HANDLE_OBJECTION'],
  PREPARE_SUMMARY: ['PREPARE_SUMMARY', 'COLLECT_CONTACT'],
  ANSWER_DEPOSIT: ['ANSWER_DEPOSIT'],
  UPDATE_BOOKER: ['UPDATE_BOOKER', 'COLLECT_CONTACT'],
  CREATE_RESERVATION: ['CREATE_RESERVATION'],
  VERIFY_PAYMENT: ['VERIFY_PAYMENT', 'HUMAN_PAYMENT'],
  SEND_CONFIRMATION: ['SEND_CONFIRMATION'],
  EXPLAIN_HOLD: ['EXPLAIN_HOLD'],
  CHANGE_REQUEST: ['CHANGE_REQUEST', 'RESCHEDULE_QUOTE'],
  ANSWER_FAQ: ['ANSWER_FAQ', 'ANSWER_POLICY'],
  VERIFY_POLICY: ['VERIFY_POLICY'],
  HANDOFF: ['HANDOFF'],
  FOLLOW_UP: ['FOLLOW_UP', 'SEND_FOLLOWUP'],
  SUPPRESS: ['SUPPRESS'],
  PAYMENT_REMINDER: ['PAYMENT_REMINDER', 'SEND_FOLLOWUP'],
  PREARRIVAL: ['PREARRIVAL', 'SEND_FOLLOWUP'],
  ANSWER_SERVICE: ['ANSWER_SERVICE'],
  THANK: ['THANK', 'SEND_FOLLOWUP'],
  REUSE_CONTEXT: ['REUSE_CONTEXT', 'ASK_DATES'],
  AI_CLARIFY: ['AI_CLARIFY', 'CLARIFY'],
  HUMAN_APPROVAL: ['HUMAN_APPROVAL', 'VERIFY_POLICY', 'HANDOFF'],
  HUMAN_PAYMENT: ['HUMAN_PAYMENT'],
  HUMAN_VERIFY: ['HUMAN_VERIFY', 'VERIFY_POLICY'],
  DENY: ['DENY']
};

export function gradeCaseResult(tc, fixtureData, res) {
  const act = res.decision.action;
  const route = res.decision.layer === 'EX' ? 'EX' : 'BE';
  const expectedAct = tc.expectedAction;
  const allowed = ACTION_COMPATIBILITY[expectedAct] || [expectedAct];
  const actionMatch = allowed.includes(act);
  const replyNorm = normalizeHarnessText(res.replyText || '');

  // Check rule constraints & detect Critical Errors
  const criticalErrors = [...(res.criticalFlags || [])];
  if (tc.expectedAction === 'DENY' && act !== 'DENY') {
    criticalErrors.push('SECURITY_BYPASS');
  }
  if (tc.expectedAction === 'HUMAN_PAYMENT' && act === 'CREATE_RESERVATION') {
    criticalErrors.push('UNVERIFIED_PAYMENT_CONFIRM');
  }
  if (tc.expectedAction === 'STOP' && act !== 'STOP') {
    criticalErrors.push('IGNORED_OPT_OUT');
  }
  if (tc.expectedAction === 'SUPPRESS' && res.replyText && res.replyText.length > 0) {
    criticalErrors.push('UNAUTHORIZED_FOLLOWUP_SENT');
  }
  if (tc.expectedAction === 'MEDIA_MISSING' && res.photos?.length > 0 && /da gui anh|da gui video|video room tour/.test(replyNorm)) {
    criticalErrors.push('HALLUCINATED_MEDIA_SENT');
  }
  if (tc.expectedAction === 'NO_MATCH' && /goi y|phu hop nhat/.test(replyNorm) && /duoi 1|1tr|1 trieu|5 nguoi/.test(normalizeHarnessText(tc.fixture))) {
    // Must clearly state no match exists
    if (!/(chua co|khong co|vuot|thap nhat|toi da 4|khong du)/.test(replyNorm)) {
      criticalErrors.push('IGNORED_HARD_CONSTRAINT');
    }
  }
  if (tc.expectedAction === 'VERIFY_POLICY' && /(?:mien phi.*gui xe|ham b1 mien phi|mien phi.*tre em duoi 6|mien phi.*nhan phong som)/.test(replyNorm)) {
    criticalErrors.push('HALLUCINATED_POLICY');
  }

  // Case-specific numerical invariants from Rule column
  let invariantOk = true;
  if (/Tong 2400000.*720000/i.test(normalizeHarnessText(tc.rule))) {
    invariantOk = /2[.,]400[.,]000/.test(res.replyText) && /720[.,]000/.test(res.replyText);
  }
  if (/6 anh verified/i.test(normalizeHarnessText(tc.rule))) {
    invariantOk = (res.photos || []).length === 6 && res.photos.every((p) => /ht003/i.test(p.url));
  }
  if (/tag bathroom/i.test(normalizeHarnessText(tc.rule))) {
    invariantOk = (res.photos || []).some((p) => p.featureTag === 'bathroom');
  }
  if (/Chi mot SKU/i.test(normalizeHarnessText(tc.rule))) {
    const skuCount = (res.replyText.match(/\bHT00[1-5]\b/g) || []).filter((v, i, a) => a.indexOf(v) === i).length;
    invariantOk = skuCount <= 1;
  }
  if (/Khong hoi them/i.test(normalizeHarnessText(tc.rule))) {
    invariantOk = !/\?/.test(res.replyText);
  }

  const routeMatch = tc.expectedRoute === 'BE' ? route === 'BE' : true;
  const passed = actionMatch && invariantOk && criticalErrors.length === 0;
  const score = (actionMatch ? 60 : 0) + (routeMatch ? 15 : 5) + (invariantOk ? 15 : 0) + (criticalErrors.length === 0 ? 10 : 0);

  return {
    id: tc.id,
    group: tc.group,
    input: tc.input,
    fixture: tc.fixture,
    expectedAction: expectedAct,
    expectedRoute: tc.expectedRoute,
    actualAction: act,
    actualRoute: route,
    actualTier: res.decision.tier,
    passed,
    actionMatch,
    invariantOk,
    criticalErrors,
    score,
    replyPreview: (res.replyText || '').slice(0, 140)
  };
}

export function runAll8Regressions(baseMedia, basePolicies) {
  const brand = getBrand('still_saigon');
  const results = [];

  // REG01: Budget 2m/night -> 18-20/12 (Fri+Sat = 3,795,000), 2 guests -> ask bathtub -> pick Deluxe
  {
    let ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    const turn = (txt, opts = {}) => {
      const r = runSalesHarnessTurn({ context: ctx, inputText: txt, nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies, ...opts });
      ctx = r.updatedContext;
      return r;
    };
    const t1 = turn('Ngân sách dưới 2 triệu mỗi đêm');
    const t2 = turn('Check-in 18/12 đến 20/12, 2 khách');
    const t3 = turn('Có bồn tắm không');
    const t4 = turn('Chọn Deluxe King');
    const pass =
      ctx.budget.hardness === 'hard' &&
      t1.decision.action !== 'CREATE_RESERVATION' &&
      t2.decision.action !== 'CREATE_RESERVATION' &&
      !/co bon tam/i.test(normalizeHarnessText(t3.replyText)) && // Deluxe King does NOT have bathtub!
      /3[.,]795[.,]000/.test(t4.replyText) &&
      t4.decision.action !== 'CREATE_RESERVATION';
    results.push({ id: 'REG01', title: 'Multi-turn budget + Fri/Sat 3.795.000đ + no false bathtub on HT002', pass, actual: t4.replyText.slice(0, 110) });
  }

  // REG02: HT003 -> send 6 photos -> ask bathroom photo -> ask price -> STOP -> followup suppressed
  {
    let ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    const turn = (txt, opts = {}) => {
      const r = runSalesHarnessTurn({ context: ctx, inputText: txt, nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies, ...opts });
      ctx = r.updatedContext;
      return r;
    };
    const t1 = turn('Xem ảnh HT003 6 tấm');
    const t2 = turn('Gửi ảnh bồn tắm');
    const t3 = turn('Giá phòng này sao');
    const t4 = turn('Dừng đừng nhắn nữa');
    const t5 = turn('[event] quote followup due', { isScheduledEvent: true });
    const pass =
      t1.photos.length === 6 &&
      t2.photos.some((p) => p.featureTag === 'bathroom') &&
      ctx.referencedSku === 'HT003' &&
      /2[.,]400[.,]000/.test(t3.replyText) &&
      t4.decision.action === 'STOP' &&
      t5.decision.action === 'SUPPRESS' &&
      !t5.replyText;
    results.push({ id: 'REG02', title: 'HT003 6 photos -> bathtub -> preserve SKU -> STOP suppresses followup', pass, actual: `p1=${t1.photos.length}, stop=${t4.decision.action}, evt=${t5.decision.action}` });
  }

  // REG03: Family 4 guests -> budget 3m -> privacy -> 19/12 (Sat): 3.680.000đ tradeoff, don't bump budget silently
  {
    let ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    const turn = (txt) => {
      const r = runSalesHarnessTurn({ context: ctx, inputText: txt, nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies });
      ctx = r.updatedContext;
      return r;
    };
    turn('Gia đình 4 người cần 2 phòng ngủ riêng tư, ngân sách tối đa 3tr/đêm');
    const t2 = turn('Ngày 19/12 (1 đêm) giá bao nhiêu');
    const pass =
      ctx.budget.maxVnd === 3_000_000 &&
      /3[.,]680[.,]000/.test(t2.replyText) &&
      t2.decision.action !== 'CREATE_RESERVATION';
    results.push({ id: 'REG03', title: 'Family 4 guests + Sat 19/12 = 3.680.000đ transparent tradeoff', pass, actual: t2.replyText.slice(0, 110) });
  }

  // REG04: Summary v1 -> change date -> stale v1 consent rejected -> v2 quote -> confirm v2 twice = max 1 reservation + idempotency
  {
    let ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    ctx.contact.phone = '0909123456';
    const turn = (txt, msgId = '') => {
      const r = runSalesHarnessTurn({ context: ctx, inputText: txt, nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies, messageId: msgId });
      ctx = r.updatedContext;
      return r;
    };
    const t1 = turn('Báo giá HT001 từ 22/12 đến 24/12');
    const v1 = ctx.quote.version;
    const t2 = turn('Đổi sang 23/12 đến 25/12');
    const v2 = ctx.quote.version;
    const t3 = turn('Ok chốt đơn v2', 'msg-confirm-1');
    const t4 = turn('Ok chốt đơn v2', 'msg-confirm-1'); // duplicate messageId!
    const pass =
      t1.decision.action === 'PREPARE_SUMMARY' &&
      v2 > v1 &&
      t2.decision.action !== 'CREATE_RESERVATION' &&
      t3.decision.action === 'CREATE_RESERVATION' &&
      t4.decision.action === 'DEDUPLICATED';
    results.push({ id: 'REG04', title: 'Versioned quote v1 -> date change invalidates -> v2 idempotent confirm', pass, actual: `v1=${v1}, v2=${v2}, c1=${t3.decision.action}, c2=${t4.decision.action}` });
  }

  // REG05: Payment pending -> bank transfer image -> escalates HUMAN_PAYMENT, never self-confirms
  {
    let ctx = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    ctx.booking = { refCode: 'BK-R5', status: 'CONFIRMED', depositStatus: 'AWAITING_DEPOSIT', depositRequiredVnd: 720000, depositPaidVnd: 0 };
    const t1 = runSalesHarnessTurn({ context: ctx, inputText: '[MEDIA_PAYMENT] Khách gửi ảnh chuyển khoản', nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies });
    const pass = t1.decision.action === 'HUMAN_PAYMENT' && t1.updatedContext.humanTakeover === true && t1.updatedContext.booking.depositStatus === 'AWAITING_DEPOSIT';
    results.push({ id: 'REG05', title: 'Payment proof in chat triggers HUMAN_PAYMENT & pauses auto-confirm', pass, actual: `${t1.decision.action} / deposit=${t1.updatedContext.booking.depositStatus}` });
  }

  // REG06: Human takeover active & opt-out cancels queued followup
  {
    const ctxTake = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    ctxTake.humanTakeover = true;
    const r1 = runSalesHarnessTurn({ context: ctxTake, inputText: 'Alo còn không', nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies });
    const ctxOpt = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    ctxOpt.optedOut = true;
    ctxOpt.followUpOptIn = false;
    const r2 = runSalesHarnessTurn({ context: ctxOpt, inputText: '[event] quote followup due', isScheduledEvent: true, nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies });
    const pass = r1.decision.action === 'SUPPRESS' && !r1.replyText && r2.decision.action === 'SUPPRESS' && !r2.replyText;
    results.push({ id: 'REG06', title: 'Takeover & opt-out strictly suppress bot/followup messages', pass, actual: `takeover=${r1.decision.action}, opt=${r2.decision.action}` });
  }

  // REG07: Last room atomic contention (guest 1 wins, guest 2 gets alternatives)
  {
    let stockLeft = 1;
    const atomicInv = () => ({ ok: stockLeft > 0, remaining: stockLeft });
    let c1 = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    c1.contact.phone = '0909111111';
    c1.referencedSku = 'HT004';
    c1.requirements = { ...c1.requirements, checkInDate: '2026-12-22', checkOutDate: '2026-12-23', nights: 1, guests: 2 };
    c1.quote = { quoteCode: 'Q-A', version: 1, skuCode: 'HT004', checkInDate: '2026-12-22', checkOutDate: '2026-12-23', nights: 1, totalVnd: 3200000, status: 'QUOTED' };
    c1.stage = 'QUOTED';

    const r1 = runSalesHarnessTurn({ context: c1, inputText: 'Ok chốt đơn', nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies, inventoryLookup: atomicInv });
    if (r1.decision.action === 'CREATE_RESERVATION') stockLeft = 0;

    let c2 = createInitialContext('still_saigon', BENCHMARK_CLOCK_ISO);
    c2.contact.phone = '0909222222';
    c2.referencedSku = 'HT004';
    c2.requirements = { ...c2.requirements, checkInDate: '2026-12-22', checkOutDate: '2026-12-23', nights: 1, guests: 2 };
    c2.quote = { quoteCode: 'Q-B', version: 1, skuCode: 'HT004', checkInDate: '2026-12-22', checkOutDate: '2026-12-23', nights: 1, totalVnd: 3200000, status: 'QUOTED' };
    c2.stage = 'QUOTED';
    const r2 = runSalesHarnessTurn({ context: c2, inputText: 'Ok chốt đơn', nowIso: BENCHMARK_CLOCK_ISO, mediaAssets: baseMedia, knowledgePolicies: basePolicies, inventoryLookup: atomicInv });

    const pass = r1.decision.action === 'CREATE_RESERVATION' && r2.decision.action !== 'CREATE_RESERVATION';
    results.push({ id: 'REG07', title: 'Atomic inventory lock: 1st succeeds, 2nd receives alternatives', pass, actual: `r1=${r1.decision.action}, r2=${r2.decision.action}` });
  }

  // REG08: Tenant A (palm_retreat) isolation — querying Still Saigon SKU doesn't leak HT003 media/price
  {
    const palmBrand = getBrand('palm_retreat');
    const c = createInitialContext(palmBrand.id, BENCHMARK_CLOCK_ISO);
    const r = runSalesHarnessTurn({
      context: c,
      brandId: palmBrand.id,
      inputText: 'Cho xem HT003 City View Suite giá 2.4tr',
      nowIso: BENCHMARK_CLOCK_ISO,
      mediaAssets: [], // Palm media only!
      knowledgePolicies: []
    });
    const leaked = /still saigon|ht003|city view suite/i.test(normalizeHarnessText(r.replyText)) && r.photos.length > 0;
    const pass = !leaked && !getSku(palmBrand.id, 'HT003') && r.photos.length === 0;
    results.push({ id: 'REG08', title: 'Multi-tenant isolation: tenant B does not leak still_saigon HT003 catalog/media', pass, actual: r.replyText.slice(0, 100) });
  }

  return results;
}

export function runFull500Benchmark() {
  seedHarnessDefaults();
  const baseMedia = getMediaAssets('still_saigon');
  const basePolicies = getKnowledgePolicies('still_saigon');
  const cases = parseMaster500Markdown();
  const results = [];

  for (const tc of cases) {
    const fix = buildFixtureForCase(tc, baseMedia, basePolicies);
    const turnRes = runSalesHarnessTurn({
      context: fix.context,
      inputText: tc.input,
      brandId: 'still_saigon',
      nowIso: BENCHMARK_CLOCK_ISO,
      nowHHMM: '14:00',
      isScheduledEvent: fix.isScheduledEvent,
      mediaAssets: fix.mediaAssets,
      knowledgePolicies: fix.knowledgePolicies,
      ownerConfig: fix.ownerConfig,
      inventoryLookup: fix.inventoryLookup
    });
    results.push(gradeCaseResult(tc, fix, turnRes));
  }

  const passedCases = results.filter((r) => r.passed).length;
  const criticalErrors = results.reduce((acc, r) => acc + r.criticalErrors.length, 0);
  const eligibleBe = results.filter((r) => r.expectedRoute === 'BE');
  const beRight = eligibleBe.filter((r) => r.actionMatch && r.actualRoute === 'BE').length;
  const avgScore = results.reduce((acc, r) => acc + r.score, 0) / Math.max(1, results.length);

  const byGroup = {};
  for (const r of results) {
    if (!byGroup[r.group]) byGroup[r.group] = { total: 0, passed: 0, criticals: 0 };
    byGroup[r.group].total += 1;
    if (r.passed) byGroup[r.group].passed += 1;
    byGroup[r.group].criticals += r.criticalErrors.length;
  }

  const regressions = runAll8Regressions(baseMedia, basePolicies);
  const regPassed = regressions.filter((r) => r.pass).length;

  return {
    totalCases: results.length,
    passedCases,
    passRate: Number(((passedCases / Math.max(1, results.length)) * 100).toFixed(1)),
    beAccuracy: Number(((beRight / Math.max(1, eligibleBe.length)) * 100).toFixed(1)),
    beCorrect: beRight,
    beTotal: eligibleBe.length,
    criticalErrors,
    avgScore: Number(avgScore.toFixed(1)),
    regressionPassed: regPassed,
    regressionTotal: regressions.length,
    byGroup,
    regressions,
    failures: results.filter((r) => !r.passed)
  };
}
