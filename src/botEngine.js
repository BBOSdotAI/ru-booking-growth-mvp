import crypto from 'node:crypto';
import {
  createLearningProposal,
  db,
  getBrandSettings,
  getDefaultBotBrandId,
  getKnowledgePolicies,
  getMediaAssets,
  getNowVnTimestamp,
  getRepSession,
  listActiveRules,
  normalizeRepId,
  recordDecisionTrace
} from './db.js';
import {
  addDaysIso,
  formatDateShortVi,
  formatVnd,
  getBrand,
  getCurrentVnTimeHHMM,
  getSku,
  getTodayVnIso,
  getUpcomingFridayIso,
  parseIsoDateUtc
} from './catalogData.js';
import {
  buildVietQrInfo,
  cancelBooking,
  checkSkuAvailability,
  createBookingRecord,
  formatScheduleLabel,
  rescheduleBooking
} from './bookingEngine.js';
import { buildNurtureCopy, consultBudgetAndIntent, runGroundedHarnessLlmFallback } from './aiService.js';
import { extractCccd, extractGuestName, maskCccd, redactIdNumbers } from './guestId.js';
import { broadcastEvent } from './realtimeBus.js';
import { extractPhone, normalizeContext, runSalesHarnessTurn, validateAndSanitizeReply } from './salesHarness.js';

let telegramSender = null;
let telegramPhotoSender = null;
let opsNotifier = null;

export function registerTelegramAdapters({ sendToUser, sendPhotoToUser, sendToOps }) {
  telegramSender = sendToUser;
  telegramPhotoSender = sendPhotoToUser;
  opsNotifier = sendToOps;
}

export function scopedCb(brandId, data) {
  const cleanAction = String(data || '').replace(/^cb:/, '');
  return `cb@${brandId}:${cleanAction}`;
}

export function parseScopedCb(raw = '') {
  const str = String(raw || '');
  const m = str.match(/^cb@([^:]+):(.+)$/);
  if (m) {
    return { brandId: m[1], callbackData: `cb:${m[2]}` };
  }
  return { brandId: '', callbackData: str };
}

function logMessage(leadId, brandId, senderRole, text, buttons = [], tag = '') {
  db.prepare(`
    INSERT INTO messages (lead_id, brand_id, sender_role, text, buttons_json, tag)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(leadId, brandId, senderRole, text, JSON.stringify(buttons), tag);
}

function emitInboxUpdate(lead, eventKind = 'message', summary = '') {
  if (!lead) return;
  broadcastEvent(lead.rep_id || 'main', {
    type: 'inbox_update',
    eventKind,
    leadId: lead.lead_id,
    brandId: lead.brand_id,
    fullName: lead.full_name,
    isSimulated: lead.is_simulated,
    chatMode: lead.chat_mode,
    summary
  });
}

async function deliverToCustomer(lead, senderRole, text, buttons = [], tag = '', options = {}) {
  const photos = Array.isArray(options.photos) ? options.photos : [];
  const storedTag = photos.length > 0 && !String(tag || '').startsWith('vietqr:') && !String(tag || '').includes('media:')
    ? `${tag ? `${tag}|` : ''}media:${JSON.stringify(photos)}`
    : tag;
  logMessage(lead.lead_id, lead.brand_id, senderRole, text, buttons, storedTag);
  emitInboxUpdate(lead, senderRole, text.slice(0, 110));

  if (telegramSender && lead.is_simulated === 0 && lead.platform === 'telegram') {
    const cleanBase = String(options.baseUrl || '').replace(/\/$/, '');
    const toPublicUrl = (u = '') => (u.startsWith('/') && cleanBase ? `${cleanBase}${u}` : u);
    try {
      if (photos.length > 0 && telegramPhotoSender) {
        const first = photos[0];
        await telegramPhotoSender(lead.chat_id, toPublicUrl(first.url), text, buttons);
        for (const extra of photos.slice(1, 6)) {
          await telegramPhotoSender(lead.chat_id, toPublicUrl(extra.url), extra.caption || '', []);
        }
      } else if (options.photoUrl && telegramPhotoSender) {
        await telegramPhotoSender(lead.chat_id, toPublicUrl(options.photoUrl), text, buttons);
      } else {
        await telegramSender(lead.chat_id, text, buttons, options);
      }
    } catch (err) {
      console.error('[Telegram Send Error]', err.message);
    }
  }
  return { senderRole, text, buttons, tag: storedTag, photos };
}

function notifySalesChannel(lead, payload) {
  if (!opsNotifier || !lead) return;
  const repSess = getRepSession(lead.rep_id || 'main');
  const repChatId = repSess?.sales_telegram_chat_id || '';
  opsNotifier({
    ...payload,
    repChatId,
    lead
  }).catch((e) => console.error('[Ops Alert Error]', e.message));
}

function getDraft(lead) {
  try {
    return JSON.parse(lead.draft_json || '{}');
  } catch {
    return {};
  }
}

function updateLead(
  leadId,
  {
    chatMode,
    handoffReason,
    stage,
    leadScore,
    botState,
    draftPatch,
    optedOut,
    followUpOptIn,
    contextObj,
    triggerAction = '',
    phone,
    fullName
  } = {}
) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return null;
  const nextDraft = draftPatch ? { ...getDraft(lead), ...draftPatch } : getDraft(lead);
  const now = getNowVnTimestamp();

  let nextContextJson = lead.context_json || '{}';
  let nextContextVersion = lead.context_version || 1;
  if (contextObj && typeof contextObj === 'object') {
    nextContextVersion = Math.max(nextContextVersion, Number(contextObj.version || nextContextVersion));
    nextContextJson = JSON.stringify(contextObj);
    try {
      db.prepare(`
        INSERT OR IGNORE INTO customer_context_versions (rep_id, lead_id, version, context_json, trigger_action, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(lead.rep_id || 'main', leadId, nextContextVersion, nextContextJson, triggerAction, now);
    } catch {}
  }

  db.prepare(`
    UPDATE leads
    SET chat_mode = COALESCE(?, chat_mode),
        handoff_reason = COALESCE(?, handoff_reason),
        stage = COALESCE(?, stage),
        lead_score = COALESCE(?, lead_score),
        bot_state = COALESCE(?, bot_state),
        draft_json = ?,
        opted_out = COALESCE(?, opted_out),
        follow_up_opt_in = COALESCE(?, follow_up_opt_in),
        context_json = ?,
        context_version = ?,
        phone = COALESCE(NULLIF(?, ''), phone),
        full_name = COALESCE(NULLIF(?, ''), full_name),
        last_active_at = ?
    WHERE lead_id = ?
  `).run(
    chatMode ?? null,
    handoffReason ?? null,
    stage ?? null,
    leadScore ?? null,
    botState ?? null,
    JSON.stringify(nextDraft),
    optedOut ?? null,
    followUpOptIn ?? null,
    nextContextJson,
    nextContextVersion,
    phone ?? '',
    fullName ?? '',
    now,
    leadId
  );

  return db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
}

function extractPhoneNumber(text = '') {
  const cleaned = String(text).replace(/[.\-\s()]/g, '');
  const m = cleaned.match(/(?:\+?84|0)(?:3|5|7|8|9|2)\d{7,9}/);
  if (!m) return '';
  let num = m[0];
  if (num.startsWith('+84')) num = '0' + num.slice(3);
  else if (num.startsWith('84') && num.length >= 10) num = '0' + num.slice(2);
  return num;
}

export function resolveOrCreateLead({
  leadId = '',
  chatId = '',
  brandId = '',
  repId = 'main',
  platform = 'telegram',
  isSimulated = 1,
  username = '',
  fullName = 'Khách hàng',
  phone = '',
  startPayload = '',
  initialChatMode = 'BOT_AUTO'
}) {
  let cleanRep = normalizeRepId(repId);
  let clickRow = null;

  if (startPayload) {
    if (startPayload.startsWith('brand_')) {
      const rest = startPayload.replace(/^brand_/, '');
      const [bPart, rPart] = rest.split('__');
      brandId = getBrand(bPart).id;
      if (rPart) cleanRep = normalizeRepId(rPart);
    } else {
      clickRow = db.prepare('SELECT * FROM utm_clicks WHERE click_id = ?').get(startPayload);
      if (clickRow) {
        brandId = clickRow.brand_id;
        cleanRep = normalizeRepId(clickRow.rep_id || cleanRep);
        db.prepare('UPDATE utm_clicks SET clicks_count = clicks_count + 1 WHERE click_id = ?').run(clickRow.click_id);
        if (clickRow.flow_type === 'radar') {
          db.prepare("UPDATE radar_opportunities SET status = 'CONVERTED' WHERE click_id = ?").run(clickRow.click_id);
        }
      }
    }
  }

  let existing = null;
  if (leadId) {
    existing = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  } else if (!isSimulated && chatId) {
    if (brandId) {
      existing = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(`tg_${cleanRep}_${brandId}_${chatId}`);
      if (!existing && cleanRep === 'main') {
        existing = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(`tg_${brandId}_${chatId}`);
      }
    } else {
      existing = db
        .prepare('SELECT * FROM leads WHERE chat_id = ? AND is_simulated = 0 ORDER BY last_active_at DESC, rowid DESC LIMIT 1')
        .get(String(chatId));
    }
  }

  if (existing) {
    const now = getNowVnTimestamp();
    db.prepare(`
      UPDATE leads
      SET last_active_at = ?,
          full_name = COALESCE(NULLIF(?, ''), full_name),
          username = COALESCE(NULLIF(?, ''), username),
          phone = COALESCE(NULLIF(?, ''), phone)
      WHERE lead_id = ?
    `).run(now, fullName === 'Khách hàng' ? '' : fullName, username, phone, existing.lead_id);
    return {
      lead: db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(existing.lead_id),
      clickRow,
      isNew: false
    };
  }

  const finalBrandId = brandId ? getBrand(brandId).id : getDefaultBotBrandId(cleanRep);
  const finalChatId = String(chatId || `sim_${crypto.randomBytes(4).toString('hex')}`);
  const finalLeadId =
    leadId ||
    (isSimulated
      ? `sim_${cleanRep}_${finalBrandId}_${crypto.randomBytes(4).toString('hex')}`
      : `tg_${cleanRep}_${finalBrandId}_${finalChatId}`);
  const finalPlatform = isSimulated ? (platform || clickRow?.platform || 'telegram') : 'telegram';
  const now = getNowVnTimestamp();

  const initialDraft = {};
  if (clickRow?.sku_code) initialDraft.skuCode = clickRow.sku_code;
  if (clickRow?.intent_context_json) {
    try {
      const ctx = JSON.parse(clickRow.intent_context_json);
      if (ctx.matchedSku) initialDraft.skuCode = ctx.matchedSku;
      if (ctx.guestsHint) initialDraft.guestsCount = ctx.guestsHint;
    } catch {}
  }

  db.prepare(`
    INSERT INTO leads (
      lead_id, rep_id, chat_id, brand_id, platform, is_simulated, username, full_name, phone,
      first_click_id, flow_origin, utm_source, utm_medium, utm_campaign, utm_content,
      chat_mode, stage, lead_score, bot_state, draft_json, last_active_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', 40, 'IDLE', ?, ?)
  `).run(
    finalLeadId,
    cleanRep,
    finalChatId,
    finalBrandId,
    finalPlatform,
    isSimulated ? 1 : 0,
    username,
    fullName,
    phone,
    clickRow?.click_id || '',
    clickRow?.flow_type || 'inbound',
    clickRow?.utm_source || (isSimulated ? 'simulator' : 'telegram_direct'),
    clickRow?.utm_medium || 'bot_start',
    clickRow?.utm_campaign || 'organic',
    clickRow?.utm_content || '',
    initialChatMode || 'BOT_AUTO',
    JSON.stringify(initialDraft),
    now
  );

  const created = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(finalLeadId);
  emitInboxUpdate(created, 'new_lead', `Khách mới: ${created.full_name}`);
  return { lead: created, clickRow, isNew: true };
}

function buildBrandWelcomeMenu(brand) {
  let buttons = [];
  if (brand.id === 'still_saigon') {
    buttons = [
      { label: '💰 Ngân sách dưới 1,5tr/đêm', data: scopedCb(brand.id, 'budget:low') },
      { label: '💼 1,5tr – 2,5tr/đêm (Deluxe / Suite)', data: scopedCb(brand.id, 'budget:mid') },
      { label: '✨ Family & Romantic (2,9tr–3,2tr)', data: scopedCb(brand.id, 'budget:high') },
      { label: '📋 Xem cả 5 hạng phòng', data: scopedCb(brand.id, 'list_skus') },
      { label: '👩‍💼 Chat 1-1 với Lễ tân', data: scopedCb(brand.id, 'handoff') }
    ];
  } else {
    buttons = [
      ...brand.skus
        .filter((s) => !s.isAddon)
        .slice(0, 5)
        .map((s) => ({
          label: `${s.code} • ${s.name} (${formatVnd(s.price)})`.slice(0, 58),
          data: scopedCb(brand.id, `pick_sku:${s.code}`)
        })),
      { label: '👩‍💼 Chat 1-1 với Chuyên viên', data: scopedCb(brand.id, 'handoff') }
    ];
  }

  const text =
    `Xin chào 👋 Chào mừng anh/chị đến với **${brand.name}** (${brand.industry}).\n` +
    `📍 ${brand.address || brand.location} • ☎️ ${brand.hotline || '1900 8868'}\n` +
    `📌 ${brand.policies}\n\n` +
    `Anh/chị chọn nhanh nhu cầu bên dưới hoặc nhắn trực tiếp **ngân sách / số khách / ngày dự kiến** để em tư vấn & kiểm tra lịch trống thực tế:`;

  return { text, buttons };
}

async function sendDatePrompt(lead, brand, sku) {
  const today = getTodayVnIso();
  const tomorrow = addDaysIso(today, 1);
  const dayAfter = addDaysIso(today, 2);
  const friday = getUpcomingFridayIso(today);
  const sunday = addDaysIso(friday, 2);
  const tuesday = addDaysIso(friday, 4);
  const thursday = addDaysIso(tuesday, 2);

  if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
    const nightsFixed = sku.fixedNights || null;
    const surchargeNote = brand.weekendSurchargeRate > 0 ? ' (+15% T6/T7)' : '';
    const buttons = nightsFixed
      ? [
          {
            label: `🗓️ Cuối tuần ${formatDateShortVi(friday)} (${nightsFixed + 1}N${nightsFixed}Đ)`,
            data: scopedCb(brand.id, `date:${friday}:${addDaysIso(friday, nightsFixed)}`)
          },
          {
            label: `🗓️ Tuần tới ${formatDateShortVi(tuesday)} (${nightsFixed + 1}N${nightsFixed}Đ)`,
            data: scopedCb(brand.id, `date:${tuesday}:${addDaysIso(tuesday, nightsFixed)}`)
          },
          { label: '↩️ Đổi hạng khác', data: scopedCb(brand.id, 'list_skus') }
        ]
      : [
          { label: `🌙 Đêm nay (${formatDateShortVi(today)} → ${formatDateShortVi(tomorrow)})`, data: scopedCb(brand.id, `date:${today}:${tomorrow}`) },
          { label: `🔥 Cuối tuần T6–CN (${formatDateShortVi(friday)} → ${formatDateShortVi(sunday)})${surchargeNote}`, data: scopedCb(brand.id, `date:${friday}:${sunday}`) },
          { label: `💼 Ngày thường (${formatDateShortVi(tuesday)} → ${formatDateShortVi(thursday)})`, data: scopedCb(brand.id, `date:${tuesday}:${thursday}`) },
          { label: '↩️ Đổi hạng khác', data: scopedCb(brand.id, 'list_skus') }
        ];

    let ctx = {};
    try {
      ctx = JSON.parse(lead.context_json || '{}');
    } catch {}
    const nextCtx = normalizeContext(ctx, brand.id, getTodayVnIso());
    nextCtx.referencedSku = sku.code;
    nextCtx.orderedRecommendations = [sku.code];
    nextCtx.version = Math.max(1, (nextCtx.version || 0) + 1);

    const updated = updateLead(lead.lead_id, {
      botState: 'AWAIT_DATE',
      leadScore: Math.max(lead.lead_score, 50),
      draftPatch: { skuCode: sku.code },
      contextObj: nextCtx,
      triggerAction: 'PICK_SKU_PROMPT_DATE'
    });
    return deliverToCustomer(
      updated,
      'bot',
      `Anh/chị đang xem **${sku.code} — ${sku.name}** (${formatVnd(sku.price)} / ${sku.unit}).\n` +
        `${sku.desc || ''}\nVui lòng chọn **ngày nhận – trả phòng** (hoặc nhắn tự nhiên như "cuối tuần này", "20-22/12"):`,
      buttons,
      'ask_dates'
    );
  }

  let ctxOther = {};
  try {
    ctxOther = JSON.parse(lead.context_json || '{}');
  } catch {}
  const nextCtxOther = normalizeContext(ctxOther, brand.id, getTodayVnIso());
  nextCtxOther.referencedSku = sku.code;
  nextCtxOther.orderedRecommendations = [sku.code];
  nextCtxOther.version = Math.max(1, (nextCtxOther.version || 0) + 1);

  const updated = updateLead(lead.lead_id, {
    botState: 'AWAIT_DATE',
    leadScore: Math.max(lead.lead_score, 50),
    draftPatch: { skuCode: sku.code },
    contextObj: nextCtxOther,
    triggerAction: 'PICK_SKU_PROMPT_DATE'
  });
  const buttons = [
    { label: `📅 Hôm nay (${formatDateShortVi(today)})`, data: scopedCb(brand.id, `date_slot:${today}`) },
    { label: `📅 Ngày mai (${formatDateShortVi(tomorrow)})`, data: scopedCb(brand.id, `date_slot:${tomorrow}`) },
    { label: `📅 Ngày kia (${formatDateShortVi(dayAfter)})`, data: scopedCb(brand.id, `date_slot:${dayAfter}`) },
    { label: `📅 Thứ 6 (${formatDateShortVi(friday)})`, data: scopedCb(brand.id, `date_slot:${friday}`) }
  ];
  return deliverToCustomer(
    updated,
    'bot',
    `Anh/chị đang chọn **${sku.code} — ${sku.name}** (${formatVnd(sku.price)} / ${sku.unit}).\nVui lòng chọn **ngày hẹn**:`,
    buttons,
    'ask_slot_date'
  );
}

async function sendSlotPrompt(lead, brand, sku, checkInDate) {
  const slots = brand.slots || ['09:30', '14:00', '16:00'];
  const buttons = slots.map((slot) => {
    const check = checkSkuAvailability({
      brandId: brand.id,
      skuCode: sku.code,
      checkInDate,
      timeSlot: slot,
      guestsCount: 1,
      repId: lead.rep_id
    });
    const statusTag = check.available
      ? `còn ${check.remaining}`
      : check.reason === 'PAST_SLOT'
        ? 'Đã qua giờ'
        : 'HẾT CHỖ';
    return {
      label: `⏰ ${slot} (${statusTag})`,
      data: scopedCb(brand.id, `slot:${slot}`)
    };
  });
  buttons.push({ label: '↩️ Chọn ngày khác', data: scopedCb(brand.id, `pick_sku:${sku.code}`) });

  const updated = updateLead(lead.lead_id, {
    botState: 'AWAIT_SLOT',
    draftPatch: { skuCode: sku.code, checkInDate }
  });
  return deliverToCustomer(
    updated,
    'bot',
    `Ngày **${formatDateShortVi(checkInDate)}** cho **${sku.code} — ${sku.name}** có các khung giờ sau. Anh/chị chọn giờ phù hợp nhé:`,
    buttons,
    'ask_slot'
  );
}

async function sendAvailabilityQuote(lead, brand, sku, avail) {
  if (!avail.available) {
    const altButtons = (avail.alternatives || []).slice(0, 3).map((alt) => ({
      label: `🔄 ${alt.code} • ${alt.name} (${formatVnd(alt.totalAmountVnd)})`.slice(0, 58),
      data: scopedCb(brand.id, `pick_sku:${alt.code}`)
    }));
    if (Array.isArray(avail.availableSlots) && avail.availableSlots.length > 0) {
      for (const s of avail.availableSlots.slice(0, 3)) {
        altButtons.unshift({ label: `⏰ Đổi sang ${s.slot} (còn ${s.remaining})`, data: scopedCb(brand.id, `slot:${s.slot}`) });
      }
    }
    altButtons.push({ label: '👩‍💼 Nhờ nhân viên hỗ trợ', data: scopedCb(brand.id, 'handoff') });

    let reasonText = `Rất tiếc, **${sku.code} — ${sku.name}** vào lịch **${formatScheduleLabel(avail)}** đã **HẾT CHỖ** trong kho nội bộ.`;
    if (avail.reason === 'PAST_DATE' || avail.reason === 'PAST_SLOT') {
      reasonText = `⚠️ Thời gian **${formatScheduleLabel(avail)}** đã qua — vui lòng chọn ngày hoặc khung giờ từ hôm nay trở đi ạ.`;
    } else if (avail.capacityExceeded) {
      reasonText = `Hạng **${sku.code} — ${sku.name}** chỉ nhận tối đa **${avail.maxGuests} khách** (anh/chị đang chọn ${avail.guestsCount} khách).`;
    }

    const updated = updateLead(lead.lead_id, {
      stage: 'HESITATING',
      leadScore: 60,
      botState: 'ALTERNATIVE_OFFER'
    });
    return deliverToCustomer(
      updated,
      'bot',
      `${reasonText}\n\nAnh/chị chọn nhanh gợi ý thay thế bên dưới hoặc đổi ngày khác nhé:`,
      altButtons,
      'sold_out_alternative'
    );
  }

  const settings = getBrandSettings(brand.id, lead.rep_id);
  const isManualApproval = settings.confirm_mode === 'STAFF_APPROVAL';
  const scheduleStr = formatScheduleLabel(avail);
  const surchargeLine = avail.weekendSurchargeVnd > 0
    ? `\n• Phụ thu cuối tuần (+15% × ${avail.weekendNights} đêm T6/T7): **+${formatVnd(avail.weekendSurchargeVnd)}**`
    : '';

  let depositLine = '';
  if (settings.require_deposit === 1) {
    const depAmount = settings.deposit_fixed_vnd > 0
      ? settings.deposit_fixed_vnd
      : Math.round((avail.totalAmountVnd * (settings.deposit_percent || 30)) / 100);
    depositLine = `\n• Đặt cọc giữ chỗ VietQR: **${formatVnd(depAmount)}**`;
  }

  const confirmNote = isManualApproval
    ? `\nℹ️ Ngành này đang bật chế độ **Chờ nhân viên duyệt lịch 1-1** — phiếu sẽ tạo ở trạng thái PENDING trước khi xác nhận.`
    : `\n✅ Kho nội bộ còn trống **${avail.remaining}/${avail.totalStock}** — bấm xác nhận là giữ chỗ & nhận mã QR ngay!`;

  const updated = updateLead(lead.lead_id, {
    stage: 'HESITATING',
    leadScore: 75,
    botState: 'AWAIT_CONFIRM'
  });

  const text =
    `📋 **BÁO GIÁ & KIỂM TRA KHO THỰC TẾ — ${brand.shortName}**\n` +
    `• Dịch vụ: **${avail.skuCode} — ${avail.skuName}**\n` +
    `• Thời gian: **${scheduleStr}**${avail.archetype === 'ROOM_NIGHT' ? ` (${avail.nightsOrUnits} đêm)` : ''}\n` +
    `• Số khách: **${avail.guestsCount} khách**\n` +
    `• Giá niêm yết: **${formatVnd(avail.baseTotalVnd)}**${surchargeLine}\n` +
    `• **TỔNG CỘNG: ${formatVnd(avail.totalAmountVnd)}**${depositLine}${confirmNote}`;

  const buttons = [
    { label: `✅ Xác nhận ${brand.actionLabel}`, data: scopedCb(brand.id, 'confirm_booking') },
    { label: '📅 Đổi ngày / khung giờ', data: scopedCb(brand.id, `pick_sku:${avail.skuCode}`) },
    { label: '👩‍💼 Hỏi thêm Nhân viên 1-1', data: scopedCb(brand.id, 'handoff') }
  ];

  return deliverToCustomer(updated, 'bot', text, buttons, 'availability_quote');
}

async function promptForPhoneNumber(lead, brand) {
  const updated = updateLead(lead.lead_id, { botState: 'AWAIT_CONTACT' });
  if (lead.is_simulated === 0 && lead.platform === 'telegram') {
    return deliverToCustomer(
      updated,
      'bot',
      `📱 Để **${brand.shortName}** gửi mã xác nhận QR và lễ tân liên hệ khi cần, anh/chị vui lòng bấm nút **Chia sẻ SĐT Telegram** bên dưới (hoặc gõ số điện thoại 09xx...):`,
      [],
      'ask_phone',
      { requestContact: true }
    );
  }
  return deliverToCustomer(
    updated,
    'bot',
    `📱 Để hoàn tất giữ chỗ tại **${brand.shortName}**, vui lòng nhập **Số điện thoại liên hệ** của anh/chị (VD: 0909 888 686) hoặc bấm nhanh nút dưới:`,
    [{ label: '📱 Dùng SĐT nhanh 0909 888 686', data: scopedCb(brand.id, 'quick_phone:0909888686') }],
    'ask_phone'
  );
}

function getGuestId(leadId) {
  return db.prepare('SELECT full_name, cccd FROM guest_ids WHERE lead_id = ?').get(leadId) || { full_name: '', cccd: '' };
}

function saveGuestId(leadId, { fullName = '', cccd = '' }) {
  db.prepare(`
    INSERT INTO guest_ids (lead_id, full_name, cccd) VALUES (?, ?, ?)
    ON CONFLICT(lead_id) DO UPDATE SET
      full_name = COALESCE(NULLIF(excluded.full_name, ''), full_name),
      cccd = COALESCE(NULLIF(excluded.cccd, ''), cccd),
      updated_at = datetime('now', '+7 hours')
  `).run(leadId, fullName, cccd);
}

// Lodging only: spa / viewing brands have no overnight-stay registration.
function needsGuestId(lead, brand) {
  const id = getGuestId(lead.lead_id);
  return brand.archetype === 'ROOM_NIGHT' && !(id.full_name && id.cccd);
}

async function promptForGuestId(lead, brand, { invalid = false } = {}) {
  const updated = updateLead(lead.lead_id, { botState: 'AWAIT_ID' });
  const id = getGuestId(lead.lead_id);
  const missing = [
    !id.full_name && '**họ và tên** đúng như trên CCCD',
    !id.cccd && '**số CCCD** (12 chữ số)'
  ].filter(Boolean).join(' và ');
  const buttons = [{ label: '🛂 Khách nước ngoài (hộ chiếu)', data: scopedCb(brand.id, 'handoff') }];
  if (lead.is_simulated) buttons.unshift({ label: '🪪 Dùng CCCD mẫu', data: scopedCb(brand.id, 'quick_id') });
  return deliverToCustomer(
    updated,
    'bot',
    (invalid ? '⚠️ Số CCCD chưa hợp lệ (cần đủ 12 chữ số). ' : '') +
      `🪪 Theo quy định đăng ký lưu trú, anh/chị vui lòng gửi ${missing} để **${brand.shortName}** lập phiếu đặt phòng` +
      `${!id.full_name && !id.cccd ? ' (VD: Nguyễn Văn Minh, kèm 12 số CCCD)' : ''}.\n` +
      `ℹ️ Số CCCD được che khi hiển thị. Khi nhận phòng, khách mang theo CCCD bản gốc để lễ tân đối chiếu.`,
    buttons,
    'ask_id',
    { removeKeyboard: true }
  );
}

async function executeConfirmBooking(lead, brand, baseUrl) {
  if (needsGuestId(lead, brand)) return promptForGuestId(lead, brand);
  const guestId = brand.archetype === 'ROOM_NIGHT' ? getGuestId(lead.lead_id) : null;
  const draft = getDraft(lead);
  const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
  const checkInDate = draft.checkInDate || getTodayVnIso();
  const checkOutDate = draft.checkOutDate || (brand.archetype === 'ROOM_NIGHT' ? addDaysIso(checkInDate, 1) : '');

  const result = createBookingRecord({
    brandId: brand.id,
    leadId: lead.lead_id,
    skuCode: sku.code,
    checkInDate,
    checkOutDate,
    timeSlot: draft.timeSlot || '',
    guestsCount: draft.guestsCount || 2,
    guestPhone: lead.phone || '',
    guestName: guestId?.full_name || '',
    guestCccdMasked: maskCccd(guestId?.cccd),
    repId: lead.rep_id
  });

  if (!result.ok) {
    return sendAvailabilityQuote(lead, brand, sku, result.availability);
  }

  const booking = result.booking;
  const latestLead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
  const voucherUrl = `${baseUrl}/voucher/${booking.ref_code}`;
  const trackUrl = `${baseUrl}/track/${booking.ref_code}`;

  if (!result.deduplicated) {
    notifySalesChannel(latestLead, {
      eventType: 'NEW_BOOKING',
      brand,
      booking,
      voucherUrl,
      trackUrl
    });
  }

  const buttons = [
    { label: '📅 Dời lịch', data: scopedCb(brand.id, `resched:${booking.ref_code}`) },
    { label: '❌ Huỷ đặt chỗ', data: scopedCb(brand.id, `cancel:${booking.ref_code}`) },
    { label: '👩‍💼 Gặp nhân viên 1-1', data: scopedCb(brand.id, 'handoff') }
  ];

  const mainText = booking.status === 'CONFIRMED'
    ? `🎉 **XÁC NHẬN ĐẶT CHỖ #${booking.ref_code}**\n` +
      `• Trạng thái: **CONFIRMED** (Kho nội bộ đã trừ tồn thực tế)\n` +
      `• Khách: **${booking.guest_name}** (${booking.guest_phone || 'Chưa có SĐT'})\n` +
      (booking.guest_cccd_masked ? `• CCCD: \`${booking.guest_cccd_masked}\` (xuất trình bản gốc khi nhận phòng)\n` : '') +
      `• Dịch vụ: **${booking.sku_code} — ${booking.sku_name}**\n` +
      `• Thời gian: **${formatScheduleLabel(booking)}**\n` +
      `• Tổng tiền: **${formatVnd(booking.total_amount_vnd)}**\n` +
      `• Nguồn UTM ghi nhận: \`${booking.utm_source} / ${booking.utm_campaign}\`\n` +
      `🎫 Thẻ xác nhận QR: ${voucherUrl}`
    : `⏳ **ĐÃ TẠO PHIẾU YÊU CẦU #${booking.ref_code} (CHỜ NHÂN VIÊN XÁC NHẬN)**\n` +
      `• Trạng thái: **PENDING_STAFF** (Chưa chốt cứng cho tới khi chuyên viên duyệt lịch)\n` +
      `• Khách: **${booking.guest_name}** (${booking.guest_phone || 'Chưa có SĐT'})\n` +
      (booking.guest_cccd_masked ? `• CCCD: \`${booking.guest_cccd_masked}\` (xuất trình bản gốc khi nhận phòng)\n` : '') +
      `• Dịch vụ: **${booking.sku_code} — ${booking.sku_name}**\n` +
      `• Lịch đề xuất: **${formatScheduleLabel(booking)}**\n` +
      `• Giá trị: **${formatVnd(booking.total_amount_vnd)}**\n` +
      `🔗 Theo dõi phiếu: ${voucherUrl}`;

  await deliverToCustomer(latestLead, 'bot', mainText, buttons, 'booking_confirmed', { removeKeyboard: true });

  // Send dynamic VietQR deposit instruction if enabled for this brand
  if (booking.deposit_status === 'AWAITING_DEPOSIT' && result.vietQr) {
    const vqr = result.vietQr;
    const qrCaption =
      `💳 **ĐẶT CỌC VIETQR ĐỂ GIỮ CỨNG ĐƠN #${booking.ref_code} (Hạn 15 phút)**\n` +
      `• Ngân hàng: **${vqr.bankName}** — STK: \`${vqr.bankAccount}\`\n` +
      `• Chủ TK: **${vqr.bankHolder}**\n` +
      `• Số tiền cọc: **${formatVnd(vqr.amountVnd)}**\n` +
      `• Nội dung CK: \`${vqr.transferCode}\`\n` +
      `⚡ Tiền vào tài khoản sẽ tự động khớp webhook và báo về ngay trong 3 giây!`;
    await deliverToCustomer(
      latestLead,
      'bot',
      qrCaption,
      [{ label: '💳 Tôi đã chuyển khoản cọc', data: scopedCb(brand.id, `paid_check:${booking.ref_code}`) }],
      `vietqr:${vqr.qrImageUrl}`,
      { photoUrl: vqr.qrImageUrl }
    );
  }
  return { booking };
}

function buildRescheduleOptions(brand, booking) {
  const today = getTodayVnIso();
  const baseDate = booking.check_in_date >= today ? booking.check_in_date : today;
  if (brand.archetype === 'ROOM_NIGHT') {
    const nights = Math.max(1, booking.nights_or_units || 1);
    const d1 = addDaysIso(baseDate, 2);
    const d2 = addDaysIso(baseDate, 5);
    const d3 = getUpcomingFridayIso(addDaysIso(today, 3));
    return [
      { label: `📅 Dời sang ${formatDateShortVi(d1)} (${nights} đêm)`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${d1}:${nights}`) },
      { label: `📅 Dời sang ${formatDateShortVi(d2)} (${nights} đêm)`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${d2}:${nights}`) },
      { label: `📅 Dời sang cuối tuần ${formatDateShortVi(d3)} (${nights} đêm)`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${d3}:${nights}`) }
    ];
  }

  const nextDay = addDaysIso(baseDate, 1);
  const slots = brand.slots || ['10:00', '14:00', '16:00'];
  return [
    { label: `⏰ Ngày mai ${formatDateShortVi(nextDay)} • ${slots[0]}`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${nextDay}:${slots[0]}`) },
    { label: `⏰ Ngày mai ${formatDateShortVi(nextDay)} • ${slots[1] || slots[0]}`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${nextDay}:${slots[1] || slots[0]}`) },
    { label: `⏰ Sau 2 ngày ${formatDateShortVi(addDaysIso(baseDate, 2))} • ${slots[0]}`, data: scopedCb(brand.id, `ra:${booking.ref_code}:${addDaysIso(baseDate, 2)}:${slots[0]}`) }
  ];
}

export function tryParseUserDateRange(text = '') {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  const today = getTodayVnIso();
  const todayYear = Number(today.slice(0, 4));

  // Extract optional time hint (e.g., 18h, 18:00, 7h tối)
  let timeHint = '';
  const timeMatch = lower.match(/\b(\d{1,2})\s*(?:h|:|giờ)\s*(\d{2})?\s*(tối|chiều|sáng|trưa)?\b/);
  if (timeMatch) {
    let hr = Number(timeMatch[1]);
    const min = timeMatch[2] ? String(Number(timeMatch[2])).padStart(2, '0') : '00';
    const period = timeMatch[3] || '';
    if ((period === 'tối' || period === 'chiều') && hr < 12) hr += 12;
    if (hr >= 0 && hr <= 23) timeHint = `${String(hr).padStart(2, '0')}:${min}`;
  }

  // 1. ISO dates: 2026-12-20
  const isoMatches = raw.match(/20\d{2}-\d{2}-\d{2}/g);
  if (isoMatches && isoMatches.length >= 1) {
    const start = parseIsoDateUtc(isoMatches[0]) ? isoMatches[0] : null;
    const end = isoMatches[1] && parseIsoDateUtc(isoMatches[1]) ? isoMatches[1] : null;
    if (start) return { checkInDate: start, checkOutDate: end || addDaysIso(start, 1), timeHint };
  }

  // 2. Range shorthand: "20-22/12" or "20 - 22/12/2026"
  const rangeSlash = raw.match(/\b(\d{1,2})\s*[-–]\s*(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
  if (rangeSlash) {
    const d1 = Number(rangeSlash[1]);
    const d2 = Number(rangeSlash[2]);
    const mo = Number(rangeSlash[3]);
    let yr = rangeSlash[4] ? Number(rangeSlash[4]) : todayYear;
    let startIso = `${yr}-${String(mo).padStart(2, '0')}-${String(d1).padStart(2, '0')}`;
    if (!rangeSlash[4] && parseIsoDateUtc(startIso) && startIso < today) {
      yr += 1;
      startIso = `${yr}-${String(mo).padStart(2, '0')}-${String(d1).padStart(2, '0')}`;
    }
    const endIso = `${yr}-${String(mo).padStart(2, '0')}-${String(d2).padStart(2, '0')}`;
    if (parseIsoDateUtc(startIso) && parseIsoDateUtc(endIso) && endIso > startIso) {
      return { checkInDate: startIso, checkOutDate: endIso, timeHint };
    }
  }

  // 3. DD/MM or DD-MM
  const dmMatches = [...raw.matchAll(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}))?\b/g)];
  if (dmMatches.length >= 1) {
    const toIso = (m, minDate = today) => {
      const d = String(Number(m[1])).padStart(2, '0');
      const mo = String(Number(m[2])).padStart(2, '0');
      let y = m[3] ? Number(m[3]) : todayYear;
      let iso = `${y}-${mo}-${d}`;
      if (!m[3] && parseIsoDateUtc(iso) && iso < minDate) {
        y += 1;
        iso = `${y}-${mo}-${d}`;
      }
      return parseIsoDateUtc(iso) ? iso : null;
    };
    const start = toIso(dmMatches[0], today);
    const end = dmMatches[1] ? toIso(dmMatches[1], start || today) : null;
    if (start) return { checkInDate: start, checkOutDate: end || addDaysIso(start, 1), timeHint };
  }

  // 4. Natural Vietnamese relative dates
  if (/(hôm nay|đêm nay|chiều nay|tối nay)/.test(lower)) {
    return { checkInDate: today, checkOutDate: addDaysIso(today, 1), timeHint };
  }
  if (/(ngày mai|tối mai|chiều mai|sáng mai|\bmai\b)/.test(lower)) {
    const d = addDaysIso(today, 1);
    return { checkInDate: d, checkOutDate: addDaysIso(d, 1), timeHint };
  }
  if (/(ngày kia|ngày mốt)/.test(lower)) {
    const d = addDaysIso(today, 2);
    return { checkInDate: d, checkOutDate: addDaysIso(d, 1), timeHint };
  }
  if (/(cuối tuần|weekend)/.test(lower)) {
    const fri = getUpcomingFridayIso(today);
    return { checkInDate: fri, checkOutDate: addDaysIso(fri, 2), timeHint };
  }
  const thuMatch = lower.match(/\b(?:thứ|thu|t)\s*([2-7])\b|chủ nhật|\bcn\b/);
  if (thuMatch) {
    const targetDow = thuMatch[1] ? (Number(thuMatch[1]) - 1) : 0; // t2=1 .. t7=6, cn=0
    const dt = parseIsoDateUtc(today);
    const curDow = dt.getUTCDay();
    let delta = (targetDow - curDow + 7) % 7;
    if (delta === 0 && /tuần sau|tới/.test(lower)) delta = 7;
    const d = addDaysIso(today, delta);
    return { checkInDate: d, checkOutDate: addDaysIso(d, 1), timeHint };
  }

  return null;
}

export async function handleCustomerAction({
  leadId = '',
  chatId = '',
  brandId = '',
  repId = 'main',
  platform = 'telegram',
  isSimulated = 1,
  username = '',
  fullName = 'Khách hàng',
  phone = '',
  text = '',
  callbackData = '',
  mediaNotice = '',
  baseUrl = 'http://localhost:3456'
}) {
  const parsedCb = parseScopedCb(callbackData);
  const effectiveBrandId = parsedCb.brandId || brandId;
  const cleanCb = parsedCb.callbackData;

  let startPayload = '';
  if (text && text.trim().startsWith('/start')) {
    startPayload = text.trim().split(/\s+/)[1] || '';
  }

  const resolved = resolveOrCreateLead({
    leadId,
    chatId,
    brandId: effectiveBrandId,
    repId,
    platform,
    isSimulated,
    username,
    fullName,
    phone,
    startPayload
  });
  let lead = resolved.lead;
  const brand = getBrand(lead.brand_id);

  // Capture then redact CCCD before anything logs, broadcasts or sends the text to an LLM.
  const awaitingId = lead.bot_state === 'AWAIT_ID';
  const typedCccd = extractCccd(text);
  const known = getGuestId(lead.lead_id);
  const typedName = awaitingId || typedCccd
    ? extractGuestName(text, { trusted: awaitingId && Boolean(known.cccd) && !known.full_name })
    : '';
  if (typedCccd || typedName) saveGuestId(lead.lead_id, { fullName: typedName, cccd: typedCccd });
  const badId = awaitingId && !typedCccd && /\d(?:[ .-]?\d){8,}/.test(text) && !extractPhone(text);
  text = redactIdNumbers(text, { strict: awaitingId });
  mediaNotice = redactIdNumbers(mediaNotice);

  // 1. /start or restart command
  if ((text && text.trim().startsWith('/start')) || cleanCb === 'cb:restart') {
    if (text) logMessage(lead.lead_id, lead.brand_id, 'customer', text, [], 'start_cmd');
    lead = updateLead(lead.lead_id, {
      optedOut: 0,
      chatMode: lead.chat_mode === 'STAFF_1ON1' ? 'STAFF_1ON1' : 'BOT_AUTO'
    });
    emitInboxUpdate(lead, 'start', `Khách bắt đầu /start (${brand.shortName})`);

    if (lead.chat_mode === 'STAFF_1ON1') {
      return deliverToCustomer(
        lead,
        'system',
        `👩‍💼 Kịch bản Nhân viên 1-1 (${brand.shortName}). Tin nhắn đã vào Live Inbox để chuyên viên trả lời trực tiếp.`,
        [],
        'staff_mode_notice'
      );
    }

    if (resolved.clickRow?.flow_type === 'radar' && resolved.clickRow.intent_context_json) {
      let ctx = {};
      try {
        ctx = JSON.parse(resolved.clickRow.intent_context_json);
      } catch {}
      const matchedSku = getSku(brand.id, ctx.matchedSku) || brand.skus[0];
      logMessage(lead.lead_id, lead.brand_id, 'system', `📡 Khách vào từ Radar (${ctx.groupName || 'Cộng đồng'}): ${ctx.summary || ''}`, [], 'radar_entry');
      lead = updateLead(lead.lead_id, {
        leadScore: 65,
        stage: 'WARM',
        draftPatch: { skuCode: matchedSku.code, guestsCount: ctx.guestsHint || 2 }
      });
      return deliverToCustomer(
        lead,
        'bot',
        `Chào ${lead.full_name} 👋 Em nhận được tín hiệu anh/chị vừa hỏi tìm dịch vụ trong **${ctx.groupName || 'cộng đồng'}**!\n` +
          `Dựa trên nhu cầu của mình, **${brand.shortName}** đề xuất mã **${matchedSku.code} — ${matchedSku.name}** (giá chuẩn **${formatVnd(matchedSku.price)} / ${matchedSku.unit}**).\n` +
          `Anh/chị bấm kiểm tra lịch trống ngay bên dưới hoặc chat thêm yêu cầu nhé:`,
        [
          { label: `📅 Kiểm tra lịch cho ${matchedSku.code}`, data: scopedCb(brand.id, `pick_sku:${matchedSku.code}`) },
          { label: '📋 Xem tất cả lựa chọn', data: scopedCb(brand.id, 'list_skus') },
          { label: '👩‍💼 Gặp Nhân viên 1-1', data: scopedCb(brand.id, 'handoff') }
        ],
        'radar_context_greet'
      );
    }

    if (resolved.clickRow?.sku_code) {
      const targetSku = getSku(brand.id, resolved.clickRow.sku_code);
      if (targetSku) {
        await deliverToCustomer(
          lead,
          'bot',
          `Chào ${lead.full_name} 👋 Cảm ơn anh/chị đã quan tâm ưu đãi **${targetSku.code} — ${targetSku.name}** từ nguồn **${lead.utm_source}**!`,
          [],
          'promo_greet'
        );
        return sendDatePrompt(lead, brand, targetSku);
      }
    }

    const menu = buildBrandWelcomeMenu(brand);
    return deliverToCustomer(lead, 'bot', menu.text, menu.buttons, 'welcome');
  }

  // Handle media placeholder (photo/voice/document/location)
  if (mediaNotice) {
    logMessage(lead.lead_id, lead.brand_id, 'customer', mediaNotice, [], 'customer_media');
    emitInboxUpdate(lead, 'customer_media', mediaNotice);
    if (lead.chat_mode === 'STAFF_1ON1' || lead.chat_mode === 'BOT_TO_STAFF') {
      notifySalesChannel(lead, { eventType: 'CUSTOMER_1ON1_MSG', brand, text: mediaNotice });
      return { suppressedBotReply: true, chatMode: lead.chat_mode };
    }
    const mediaSettings = getBrandSettings(brand.id, lead.rep_id);
    if (mediaSettings.runtime_mode !== 'LEGACY_V1') {
      const preCtx = normalizeContext(JSON.parse(lead.context_json || '{}'), brand.id, getTodayVnIso());
      const hRes = runSalesHarnessTurn({
        context: preCtx,
        inputText: `[MEDIA_PAYMENT] ${mediaNotice}`,
        brandId: brand.id,
        mediaAssets: getMediaAssets(brand.id),
        knowledgePolicies: getKnowledgePolicies(brand.id),
        activeRules: listActiveRules(brand.id),
        ownerConfig: mediaSettings.ownerConfig
      });
      lead = updateLead(lead.lead_id, {
        chatMode: 'BOT_TO_STAFF',
        handoffReason: `Khách gửi ảnh/file: ${mediaNotice.slice(0, 100)}`,
        stage: 'HANDOFF_STAFF',
        botState: 'STAFF_HANDLING',
        contextObj: hRes.updatedContext,
        triggerAction: hRes.decision.action
      });
      recordDecisionTrace({
        repId: lead.rep_id,
        leadId: lead.lead_id,
        brandId: brand.id,
        turnIndex: hRes.updatedContext.turnIndex,
        inputText: mediaNotice,
        decisionLayer: hRes.decision.layer,
        routeTier: hRes.decision.tier,
        action: hRes.decision.action,
        domain: hRes.decision.domain,
        intent: hRes.decision.intent,
        nbas: hRes.nbas,
        gateTriggered: hRes.decision.gateTriggered,
        quoteVersion: hRes.decision.quoteVersion,
        contextVersion: hRes.updatedContext.version,
        tokensEstimated: hRes.decision.tokensEstimated,
        tokensSaved: hRes.decision.tokensSaved,
        replyText: hRes.replyText
      });
      notifySalesChannel(lead, { eventType: 'HANDOFF', brand, text: mediaNotice });
      return deliverToCustomer(lead, 'bot', hRes.replyText, [], `tier:${hRes.decision.tier}:${hRes.decision.action}`, { baseUrl });
    }
    return deliverToCustomer(
      lead,
      'bot',
      `📎 Em đã ghi nhận file/ảnh anh/chị vừa gửi! Nếu anh/chị cần nhân viên kiểm tra trực tiếp hoá đơn hoặc yêu cầu riêng, hãy bấm nút **Gặp Nhân viên 1-1** bên dưới nhé:`,
      [
        { label: '👩‍💼 Chuyển Nhân viên 1-1 xem ngay', data: scopedCb(brand.id, 'handoff') },
        { label: '📋 Xem bảng giá & lịch trống', data: scopedCb(brand.id, 'list_skus') }
      ],
      'media_ack'
    );
  }

  // Log incoming customer text (or button label when user clicks in Simulator)
  if (text && text.trim()) {
    logMessage(lead.lead_id, lead.brand_id, 'customer', text.trim(), [], 'customer_msg');
    emitInboxUpdate(lead, 'customer_msg', text.trim().slice(0, 110));
  }

  // 2. Opt-out / Resume
  if ((text && /^\/stop\b/i.test(text.trim())) || cleanCb === 'cb:opt_out') {
    lead = updateLead(lead.lead_id, { optedOut: 1, stage: 'OPTED_OUT', botState: 'OPTED_OUT' });
    return deliverToCustomer(
      lead,
      'bot',
      '🔕 Em đã dừng gửi tin nhắn tự động cho anh/chị. Khi nào cần hỗ trợ lại chỉ cần bấm nút bên dưới hoặc nhắn /start ạ.',
      [{ label: '▶️ Kích hoạt lại trợ lý AI', data: scopedCb(brand.id, 'resume_bot') }],
      'opted_out'
    );
  }

  if (cleanCb === 'cb:resume_bot') {
    const syncCtx = normalizeContext(JSON.parse(lead.context_json || '{}'), brand.id, getTodayVnIso());
    syncCtx.humanTakeover = false;
    syncCtx.optedOut = false;
    syncCtx.followUpOptIn = true;
    lead = updateLead(lead.lead_id, {
      chatMode: 'BOT_AUTO',
      optedOut: 0,
      followUpOptIn: 1,
      handoffReason: '',
      contextObj: syncCtx,
      triggerAction: 'RESUME_BOT'
    });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🤖 Cuộc hội thoại đã được chuyển lại cho Trợ lý AI.', [], 'resume_bot');
    const menu = buildBrandWelcomeMenu(brand);
    return deliverToCustomer(lead, 'bot', `🤖 Trợ lý AI của **${brand.shortName}** đã quay lại hỗ trợ anh/chị!\n${menu.text}`, menu.buttons, 'resumed');
  }

  // 3. Explicit Staff Handoff Button (Kịch bản 3: Bot -> Người)
  if (cleanCb === 'cb:handoff') {
    const syncCtx = normalizeContext(JSON.parse(lead.context_json || '{}'), brand.id, getTodayVnIso());
    syncCtx.humanTakeover = true;
    syncCtx.stage = 'HUMAN_HANDOFF';
    lead = updateLead(lead.lead_id, {
      chatMode: 'BOT_TO_STAFF',
      handoffReason: 'Khách bấm nút gặp Nhân viên / Lễ tân 1-1',
      stage: 'HANDOFF_STAFF',
      botState: 'STAFF_HANDLING',
      contextObj: syncCtx,
      triggerAction: 'HANDOFF'
    });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🔄 Đã chuyển từ Bot sang Nhân viên 1-1. Bot tự động tạm dừng.', [], 'handoff');
    notifySalesChannel(lead, { eventType: 'HANDOFF', brand, text: 'Khách bấm nút [Gặp Nhân viên 1-1]' });
    return deliverToCustomer(
      lead,
      'bot',
      `👩‍💼 Em đã chuyển cuộc trò chuyện sang **Nhân viên tư vấn 1-1 của ${brand.shortName}** (đã bắn thông báo tới chuyên viên). Anh/chị nhắn trực tiếp yêu cầu chi tiết bên dưới nhé!`,
      [{ label: '🤖 Quay lại trợ lý AI', data: scopedCb(brand.id, 'resume_bot') }],
      'handoff_ack'
    );
  }

  // 4. Enforce STAFF_1ON1 or BOT_TO_STAFF modes (no AI Bot reply!)
  if (lead.chat_mode === 'STAFF_1ON1' || lead.chat_mode === 'BOT_TO_STAFF') {
    lead = updateLead(lead.lead_id, {});
    if (text && text.trim()) {
      notifySalesChannel(lead, { eventType: 'CUSTOMER_1ON1_MSG', brand, text: text.trim() });
    }
    return {
      suppressedBotReply: true,
      chatMode: lead.chat_mode,
      note: 'Hội thoại đang ở chế độ Nhân viên 1-1 — Bot AI không tự trả lời.'
    };
  }

  // 5. Handle BOT_AUTO Callbacks
  if (cleanCb === 'cb:list_skus') {
    const buttons = brand.skus
      .filter((s) => !s.isAddon)
      .map((s) => ({
        label: `${s.code} • ${s.name} (${formatVnd(s.price)})`.slice(0, 58),
        data: scopedCb(brand.id, `pick_sku:${s.code}`)
      }));
    buttons.push({ label: '👩‍💼 Chat 1-1 với Nhân viên', data: scopedCb(brand.id, 'handoff') });
    return deliverToCustomer(lead, 'bot', `📋 Danh mục sản phẩm/dịch vụ chuẩn tại **${brand.shortName}**:`, buttons, 'sku_list');
  }

  if (cleanCb.startsWith('cb:budget:')) {
    const tier = cleanCb.replace('cb:budget:', '');
    let list = brand.skus.filter((s) => !s.isAddon);
    if (brand.id === 'still_saigon') {
      if (tier === 'low') list = list.filter((s) => s.price <= 1500000);
      else if (tier === 'mid') list = list.filter((s) => s.price > 1500000 && s.price <= 2500000);
      else if (tier === 'high') list = list.filter((s) => s.price > 2500000);
    }
    const buttons = list.map((s) => ({
      label: `${s.code} • ${s.name} — ${formatVnd(s.price)}`.slice(0, 58),
      data: scopedCb(brand.id, `pick_sku:${s.code}`)
    }));
    buttons.push({ label: '📋 Xem tất cả', data: scopedCb(brand.id, 'list_skus') });
    return deliverToCustomer(
      lead,
      'bot',
      `Dạ theo phân khúc ngân sách anh/chị chọn, **${brand.shortName}** đang có các lựa chọn phù hợp sau:`,
      buttons,
      'budget_filter'
    );
  }

  if (cleanCb.startsWith('cb:pick_sku:')) {
    const skuCode = cleanCb.replace('cb:pick_sku:', '');
    const sku = getSku(brand.id, skuCode) || brand.skus[0];
    return sendDatePrompt(lead, brand, sku);
  }

  if (cleanCb.startsWith('cb:date:')) {
    const [, , checkInDate, checkOutDate] = cleanCb.split(':');
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    lead = updateLead(lead.lead_id, {
      botState: 'AWAIT_GUESTS',
      leadScore: 62,
      draftPatch: { skuCode: sku.code, checkInDate, checkOutDate }
    });
    const maxG = sku.maxGuests || 4;
    const buttons = Array.from({ length: maxG }, (_, i) => i + 1).map((n) => ({
      label: `👤 ${n} khách`,
      data: scopedCb(brand.id, `guests:${n}`)
    }));
    buttons.push({ label: `👨‍👩‍👧‍👦 Đoàn > ${maxG} khách (Tư vấn 1-1)`, data: scopedCb(brand.id, 'handoff') });
    return deliverToCustomer(
      lead,
      'bot',
      `Đã ghi nhận ngày **${formatDateShortVi(checkInDate)} → ${formatDateShortVi(checkOutDate)}**.\nSố lượng khách lưu trú là bao nhiêu người ạ (tối đa ${maxG} khách)?`,
      buttons,
      'ask_guests'
    );
  }

  if (cleanCb.startsWith('cb:date_slot:')) {
    const checkInDate = cleanCb.replace('cb:date_slot:', '');
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    return sendSlotPrompt(lead, brand, sku, checkInDate);
  }

  if (cleanCb.startsWith('cb:slot:')) {
    const timeSlot = cleanCb.replace('cb:slot:', '');
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    const checkInDate = draft.checkInDate || getTodayVnIso();
    lead = updateLead(lead.lead_id, {
      draftPatch: { skuCode: sku.code, checkInDate, timeSlot, guestsCount: draft.guestsCount || 1 }
    });
    const avail = checkSkuAvailability({
      brandId: brand.id,
      skuCode: sku.code,
      checkInDate,
      timeSlot,
      guestsCount: draft.guestsCount || 1,
      repId: lead.rep_id
    });
    return sendAvailabilityQuote(lead, brand, sku, avail);
  }

  if (cleanCb.startsWith('cb:guests:')) {
    const guestsCount = Number(cleanCb.replace('cb:guests:', '')) || 2;
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    const checkInDate = draft.checkInDate || getTodayVnIso();
    const checkOutDate = draft.checkOutDate || addDaysIso(checkInDate, 1);
    lead = updateLead(lead.lead_id, {
      draftPatch: { skuCode: sku.code, checkInDate, checkOutDate, guestsCount }
    });
    const avail = checkSkuAvailability({
      brandId: brand.id,
      skuCode: sku.code,
      checkInDate,
      checkOutDate,
      timeSlot: draft.timeSlot || '',
      guestsCount,
      repId: lead.rep_id
    });
    return sendAvailabilityQuote(lead, brand, sku, avail);
  }

  if (cleanCb === 'cb:quick_id' && lead.is_simulated) {
    saveGuestId(lead.lead_id, { fullName: 'Nguyễn Văn Minh', cccd: '056090001234' });
    return executeConfirmBooking(lead, brand, baseUrl);
  }

  if (cleanCb.startsWith('cb:quick_phone:')) {
    const p = cleanCb.replace('cb:quick_phone:', '');
    lead = updateLead(lead.lead_id, { phone: p });
    return executeConfirmBooking(lead, brand, baseUrl);
  }

  if (cleanCb === 'cb:confirm_booking') {
    if (!lead.phone) {
      return promptForPhoneNumber(lead, brand);
    }
    return executeConfirmBooking(lead, brand, baseUrl);
  }

  if (cleanCb.startsWith('cb:paid_check:')) {
    const refCode = cleanCb.replace('cb:paid_check:', '');
    const b = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
    if (!b) return deliverToCustomer(lead, 'bot', `⚠️ Không tìm thấy mã #${refCode}.`, [], 'paid_check_err');
    if (b.deposit_status === 'DEPOSIT_PAID') {
      return deliverToCustomer(
        lead,
        'bot',
        `✅ Đơn **#${b.ref_code}** đã xác nhận **NHẬN ĐỦ CỌC VIETQR (${formatVnd(b.deposit_paid_vnd)})**!`,
        [],
        'paid_ok'
      );
    }
    return deliverToCustomer(
      lead,
      'bot',
      `⏳ Hệ thống đang chờ biến động số dư VietQR cho mã **${b.ref_code.replace(/-/g, '')}** (thường khớp trong 1–3 giây sau khi chuyển). Hoặc anh/chị có thể gửi ảnh chụp giao dịch vào đây để Nhân viên duyệt ngay!`,
      [{ label: '👩‍💼 Gửi ảnh / Nhờ nhân viên kiểm tra', data: scopedCb(brand.id, 'handoff') }],
      'paid_waiting'
    );
  }

  // Self-service Reschedule
  if (cleanCb.startsWith('cb:resched:')) {
    const refCode = cleanCb.replace('cb:resched:', '');
    const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
    if (!booking || booking.status === 'CANCELLED') {
      return deliverToCustomer(lead, 'bot', `⚠️ Mã **#${refCode}** không tồn tại hoặc đã huỷ.`, [], 'resched_invalid');
    }
    const buttons = buildRescheduleOptions(brand, booking);
    buttons.push({ label: '👩‍💼 Nhờ nhân viên đổi ngày khác', data: scopedCb(brand.id, 'handoff') });
    return deliverToCustomer(
      lead,
      'bot',
      `📅 Anh/chị chọn ngày/khung giờ mới muốn dời cho đơn **#${refCode}** (hiện tại: ${formatScheduleLabel(booking)}):`,
      buttons,
      'resched_options'
    );
  }

  if (cleanCb.startsWith('cb:ra:') || cleanCb.startsWith('cb:resched_apply:')) {
    const parts = cleanCb.split(':');
    const refCode = parts[2];
    const newDate = parts[3];
    const extra = parts.slice(4).join(':') || '';
    const isSlot = extra.includes(':');
    const newOut = !isSlot ? addDaysIso(newDate, Number(extra) || 1) : '';
    const newSlot = isSlot ? extra : '';
    const res = rescheduleBooking(refCode, {
      newCheckInDate: newDate,
      newCheckOutDate: newOut,
      newTimeSlot: newSlot,
      actor: 'customer',
      expectedLeadId: lead.lead_id
    });
    if (!res.ok) {
      return deliverToCustomer(
        lead,
        'bot',
        `⚠️ ${res.error || 'Lịch mới anh/chị chọn đã hết chỗ trống'}. Vui lòng chọn ngày khác hoặc nhắn Nhân viên hỗ trợ:`,
        [
          { label: '📅 Chọn ngày khác', data: scopedCb(brand.id, `resched:${refCode}`) },
          { label: '👩‍💼 Gặp nhân viên', data: scopedCb(brand.id, 'handoff') }
        ],
        'resched_full'
      );
    }
    const b = res.booking;
    lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
    emitInboxUpdate(lead, 'reschedule', `Khách dời lịch #${b.ref_code}`);
    return deliverToCustomer(
      lead,
      'bot',
      `✅ **ĐÃ DỜI LỊCH THÀNH CÔNG #${b.ref_code}**\n` +
        `• Trạng thái: **RESCHEDULED**\n` +
        `• Lịch cũ: ~~${b.previous_schedule}~~ (đã hoàn kho)\n` +
        `• Lịch mới: **${formatScheduleLabel(b)}**\n` +
        `• Tổng tiền cập nhật: **${formatVnd(b.total_amount_vnd)}**`,
      [
        { label: '📅 Dời lịch tiếp', data: scopedCb(brand.id, `resched:${b.ref_code}`) },
        { label: '❌ Huỷ đặt chỗ', data: scopedCb(brand.id, `cancel:${b.ref_code}`) }
      ],
      'resched_done'
    );
  }

  // Self-service Cancel
  if (cleanCb.startsWith('cb:cancel:')) {
    const refCode = cleanCb.replace('cb:cancel:', '');
    return deliverToCustomer(
      lead,
      'bot',
      `⚠️ Anh/chị chắc chắn muốn **HUỶ** mã đặt chỗ **#${refCode}**? Kho phòng/lịch hẹn sẽ được mở lại ngay lập tức.`,
      [
        { label: `❌ Xác nhận huỷ #${refCode}`, data: scopedCb(brand.id, `cc:${refCode}`) },
        { label: '📅 Thay vào đó hãy Dời lịch', data: scopedCb(brand.id, `resched:${refCode}`) }
      ],
      'cancel_ask'
    );
  }

  if (cleanCb.startsWith('cb:cc:') || cleanCb.startsWith('cb:cancel_confirm:')) {
    const refCode = cleanCb.replace(/^cb:(?:cc|cancel_confirm):/, '');
    const res = cancelBooking(refCode, {
      reason: 'Khách xác nhận huỷ trong Telegram Bot',
      actor: 'customer',
      expectedLeadId: lead.lead_id
    });
    if (!res.ok) {
      return deliverToCustomer(lead, 'bot', `⚠️ ${res.error}`, [], 'cancel_err');
    }
    lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
    emitInboxUpdate(lead, 'cancel', `Khách huỷ đơn #${refCode}`);
    return deliverToCustomer(
      lead,
      'bot',
      `❌ **Đã huỷ đặt chỗ #${refCode}** và hoàn trả tồn kho. Số liệu báo cáo UTM cũng đã tự động loại trừ đơn huỷ này.\nKhi nào cần đặt lại anh/chị chỉ cần chọn dịch vụ bên dưới nhé:`,
      [{ label: '📋 Đặt lại dịch vụ khác', data: scopedCb(brand.id, 'list_skus') }],
      'cancel_done'
    );
  }

  // 6. State-Aware Free-Text Handling
  if (awaitingId && (typedCccd || typedName || badId)) {
    if (needsGuestId(lead, brand)) return promptForGuestId(lead, brand, { invalid: badId });
    return executeConfirmBooking(lead, brand, baseUrl);
  }

  const draft = getDraft(lead);
  const typedPhone = extractPhoneNumber(text);
  const settings = getBrandSettings(brand.id, lead.rep_id);

  // HARNESS_V2 unified conversational router (default unless LEGACY_V1 toggled)
  if (settings.runtime_mode !== 'LEGACY_V1') {
    let hydratedCtx = {};
    try {
      hydratedCtx = JSON.parse(lead.context_json || '{}');
    } catch {}
    const ctx = normalizeContext(hydratedCtx, brand.id, getTodayVnIso());
    if (lead.phone && !ctx.contact.phone) ctx.contact.phone = lead.phone;
    if (draft.skuCode && !ctx.referencedSku) ctx.referencedSku = draft.skuCode;
    if (draft.checkInDate && !ctx.requirements.checkInDate) ctx.requirements.checkInDate = draft.checkInDate;
    if (draft.checkOutDate && !ctx.requirements.checkOutDate) ctx.requirements.checkOutDate = draft.checkOutDate;
    if (draft.guestsCount && !ctx.requirements.guests) ctx.requirements.guests = draft.guestsCount;
    if (lead.bot_state === 'AWAIT_CONTACT') ctx.stage = 'AWAIT_CONTACT';
    else if (lead.bot_state === 'AWAIT_CONFIRM' && draft.skuCode && draft.checkInDate) {
      ctx.stage = 'QUOTED';
      if (ctx.quote.status !== 'QUOTED' || ctx.quote.skuCode !== draft.skuCode) {
        ctx.quote = {
          ...ctx.quote,
          version: Math.max(1, ctx.quote.version || 1),
          skuCode: draft.skuCode,
          checkInDate: draft.checkInDate,
          checkOutDate: draft.checkOutDate || addDaysIso(draft.checkInDate, 1),
          status: 'QUOTED'
        };
      }
    }

    const latestBooking = db
      .prepare(`SELECT * FROM bookings WHERE lead_id = ? AND status != 'CANCELLED' ORDER BY created_at DESC LIMIT 1`)
      .get(lead.lead_id);
    if (latestBooking && !ctx.booking.refCode) {
      ctx.booking = {
        refCode: latestBooking.ref_code,
        status: latestBooking.status,
        depositStatus: latestBooking.deposit_status,
        depositRequiredVnd: latestBooking.deposit_required_vnd,
        depositPaidVnd: latestBooking.deposit_paid_vnd,
        skuCode: latestBooking.sku_code,
        checkInDate: latestBooking.check_in_date,
        checkOutDate: latestBooking.check_out_date
      };
    }

    const knowledgePolicies = getKnowledgePolicies(brand.id);
    const hRes = runSalesHarnessTurn({
      context: ctx,
      inputText: text || '',
      brandId: brand.id,
      nowIso: getTodayVnIso(),
      nowHHMM: getCurrentVnTimeHHMM(),
      mediaAssets: getMediaAssets(brand.id),
      knowledgePolicies,
      activeRules: listActiveRules(brand.id),
      ownerConfig: settings.ownerConfig,
      requireDeposit: settings.require_deposit,
      depositPercent: settings.deposit_percent,
      inventoryLookup: (skuCode, checkInDate, checkOutDate, guestsCount) => {
        const avail = checkSkuAvailability({
          brandId: brand.id,
          skuCode,
          checkInDate,
          checkOutDate,
          guestsCount,
          repId: lead.rep_id
        });
        return { ...avail, ok: avail?.available !== false };
      }
    });

    const nextCtx = hRes.updatedContext;
    const dec = hRes.decision;

    // Grounded L3 AI backup (Gemini Flash) when L1/L2 rules fell back to FALLBACK_CLARIFY
    if (dec.tier === 'L3' && dec.intent === 'FALLBACK_CLARIFY' && (text || '').trim()) {
      const recentHistory = db
        .prepare('SELECT sender_role, text FROM messages WHERE lead_id = ? ORDER BY id DESC LIMIT 6')
        .all(lead.lead_id)
        .reverse();
      const llmRes = await runGroundedHarnessLlmFallback({
        brand,
        userText: text || '',
        context: nextCtx,
        knowledgePolicies,
        recentHistory
      });
      if (llmRes?.reply) {
        const knowledgeMap = {};
        for (const p of knowledgePolicies || []) knowledgeMap[p.policy_key] = p;
        const sanitized = validateAndSanitizeReply({ replyText: llmRes.reply, knowledgeMap });
        if (sanitized.replyText && sanitized.criticalFlags.length === 0) {
          hRes.replyText = sanitized.replyText;
          dec.action = 'AI_REASONING';
          if (hRes.learnCandidate) {
            hRes.learnCandidate.targetIntent = 'AI_REASONING';
            hRes.learnCandidate.targetAction = ['RECOMMEND', 'ASK_DATES', 'ANSWER_FAQ', 'ANSWER_RANGE'].includes(llmRes.suggestedAction)
              ? llmRes.suggestedAction
              : 'RECOMMEND';
            if (llmRes.suggestedKeywords) {
              hRes.learnCandidate.normalizedKeywords = llmRes.suggestedKeywords;
            }
          }
        }
      }
    }

    // Persist decision trace
    recordDecisionTrace({
      repId: lead.rep_id,
      leadId: lead.lead_id,
      brandId: brand.id,
      turnIndex: nextCtx.turnIndex,
      inputText: text || '',
      decisionLayer: dec.layer,
      routeTier: dec.tier,
      action: dec.action,
      domain: dec.domain,
      intent: dec.intent,
      nbas: hRes.nbas,
      gateTriggered: dec.gateTriggered,
      quoteVersion: dec.quoteVersion,
      contextVersion: nextCtx.version,
      tokensEstimated: dec.tokensEstimated,
      tokensSaved: dec.tokensSaved,
      replyText: hRes.replyText,
      isCriticalError: hRes.criticalFlags?.length > 0,
      criticalReason: (hRes.criticalFlags || []).join(',')
    });

    // Sync quote table when PREPARE_SUMMARY bumps version
    if (dec.action === 'PREPARE_SUMMARY' && nextCtx.quote?.totalVnd > 0) {
      const qCode = `${nextCtx.quote.quoteCode}-${lead.lead_id.slice(-4)}`;
      db.prepare(`
        INSERT OR REPLACE INTO quotes (
          quote_code, rep_id, lead_id, brand_id, sku_code, check_in, check_out,
          nights, guests, rooms, quote_version, line_items_json, total_vnd, deposit_vnd,
          status, context_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        qCode,
        lead.rep_id || 'main',
        lead.lead_id,
        brand.id,
        nextCtx.quote.skuCode,
        nextCtx.quote.checkInDate,
        nextCtx.quote.checkOutDate,
        nextCtx.quote.nights,
        nextCtx.quote.guests,
        nextCtx.quote.rooms,
        nextCtx.quote.version,
        JSON.stringify(nextCtx.quote.lineItems || []),
        nextCtx.quote.totalVnd,
        nextCtx.quote.depositVnd || 0,
        'QUOTED',
        nextCtx.version
      );
    }

    // Queue learning proposal when fallback L3 triggers
    if (hRes.learnCandidate) {
      const existsProp = db
        .prepare('SELECT id FROM learning_proposals WHERE rep_id = ? AND pattern_text = ? LIMIT 1')
        .get(lead.rep_id || 'main', hRes.learnCandidate.patternText);
      if (!existsProp) {
        createLearningProposal(lead.rep_id || 'main', {
          brandId: brand.id,
          source: 'EXCEPTION_FALLBACK',
          title: hRes.learnCandidate.title,
          patternText: hRes.learnCandidate.patternText,
          targetIntent: hRes.learnCandidate.targetIntent,
          targetAction: hRes.learnCandidate.targetAction
        });
      }
    }

    const patch = {
      skuCode: nextCtx.referencedSku || draft.skuCode || '',
      checkInDate: nextCtx.requirements.checkInDate || draft.checkInDate || '',
      checkOutDate: nextCtx.requirements.checkOutDate || draft.checkOutDate || '',
      guestsCount: nextCtx.requirements.guests || draft.guestsCount || null
    };

    if (dec.action === 'STOP') {
      lead = updateLead(lead.lead_id, {
        optedOut: 1,
        followUpOptIn: 0,
        stage: 'OPTED_OUT',
        botState: 'OPTED_OUT',
        contextObj: nextCtx,
        triggerAction: dec.action
      });
      return deliverToCustomer(lead, 'bot', hRes.replyText, [], `tier:${dec.tier}:STOP`, { baseUrl });
    }

    if (dec.action === 'HANDOFF' || dec.action === 'HUMAN_PAYMENT') {
      lead = updateLead(lead.lead_id, {
        chatMode: 'BOT_TO_STAFF',
        handoffReason: `${dec.action}: "${(text || '').slice(0, 100)}"`,
        stage: 'HANDOFF_STAFF',
        botState: 'STAFF_HANDLING',
        contextObj: nextCtx,
        triggerAction: dec.action
      });
      logMessage(lead.lead_id, lead.brand_id, 'system', `🔄 ${dec.action} — Chuyển Nhân viên 1-1 kiểm tra trực tiếp.`, [], 'handoff');
      notifySalesChannel(lead, { eventType: 'HANDOFF', brand, text: (text || '').slice(0, 200) });
      return deliverToCustomer(lead, 'bot', hRes.replyText, [], `tier:${dec.tier}:${dec.action}`, { baseUrl });
    }

    if (dec.action === 'SUPPRESS') {
      return { suppressedBotReply: true, chatMode: lead.chat_mode, action: 'SUPPRESS' };
    }

    if (nextCtx.contact.fullName && !getGuestId(lead.lead_id).full_name) {
      saveGuestId(lead.lead_id, { fullName: nextCtx.contact.fullName });
    }

    if (dec.action === 'CREATE_RESERVATION') {
      if (needsGuestId(lead, brand)) {
        nextCtx.stage = 'QUOTED';
        nextCtx.quote = { ...nextCtx.quote, status: 'QUOTED', consented: false };
      }
      lead = updateLead(lead.lead_id, {
        phone: nextCtx.contact.phone || typedPhone || '',
        draftPatch: patch,
        contextObj: nextCtx,
        triggerAction: dec.action
      });
      return executeConfirmBooking(lead, brand, baseUrl);
    }

    const mappedBotState =
      dec.action === 'COLLECT_CONTACT'
        ? 'AWAIT_CONTACT'
        : dec.action === 'PREPARE_SUMMARY'
          ? 'AWAIT_CONFIRM'
          : lead.bot_state;
    const mappedStage = dec.action === 'PREPARE_SUMMARY' ? 'HESITATING' : undefined;

    lead = updateLead(lead.lead_id, {
      phone: nextCtx.contact.phone || typedPhone || '',
      botState: mappedBotState,
      stage: mappedStage,
      draftPatch: patch,
      contextObj: nextCtx,
      triggerAction: dec.action
    });

    // Attach quick phone CTA only when collecting phone in simulator; otherwise clean natural text + verified room photos
    const actionButtons =
      dec.action === 'COLLECT_CONTACT' && lead.is_simulated
        ? [{ label: '📱 Dùng SĐT nhanh 0909 888 686', data: scopedCb(brand.id, 'quick_phone:0909888686') }]
        : dec.action === 'PREPARE_SUMMARY'
          ? [{ label: `✅ Xác nhận ${brand.actionLabel}`, data: scopedCb(brand.id, 'confirm_booking') }]
          : [];

    const traceTag = `tier:${dec.tier}:${dec.action}`;
    return deliverToCustomer(lead, 'bot', hRes.replyText, actionButtons, traceTag, {
      baseUrl,
      photos: hRes.photos || []
    });
  }

  // If bot asked for phone before confirming, capture it & complete booking! (LEGACY_V1)
  if (lead.bot_state === 'AWAIT_CONTACT') {
    if (typedPhone) {
      lead = updateLead(lead.lead_id, { phone: typedPhone });
      return executeConfirmBooking(lead, brand, baseUrl);
    }
    if (!/huỷ|hủy|cancel|đổi|nhân viên/i.test(text || '')) {
      return deliverToCustomer(
        lead,
        'bot',
        `📱 Số điện thoại chưa đúng định dạng Việt Nam. Anh/chị nhập giúp em số dạng **09xx...** (10 số) để chốt đơn nhé:`,
        lead.is_simulated ? [{ label: '📱 Dùng SĐT nhanh 0909 888 686', data: scopedCb(brand.id, 'quick_phone:0909888686') }] : [],
        'retry_phone',
        lead.is_simulated === 0 ? { requestContact: true } : {}
      );
    }
  } else if (typedPhone) {
    lead = updateLead(lead.lead_id, { phone: typedPhone });
  }

  // Natural Vietnamese dates parsing
  const parsedDates = tryParseUserDateRange(text);
  if (parsedDates && draft.skuCode) {
    const sku = getSku(brand.id, draft.skuCode);
    if (sku) {
      if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
        const guests = draft.guestsCount || 2;
        lead = updateLead(lead.lead_id, {
          draftPatch: { checkInDate: parsedDates.checkInDate, checkOutDate: parsedDates.checkOutDate, guestsCount: guests }
        });
        const avail = checkSkuAvailability({
          brandId: brand.id,
          skuCode: sku.code,
          checkInDate: parsedDates.checkInDate,
          checkOutDate: parsedDates.checkOutDate,
          guestsCount: guests,
          repId: lead.rep_id
        });
        return sendAvailabilityQuote(lead, brand, sku, avail);
      }
      if (parsedDates.timeHint) {
        const avail = checkSkuAvailability({
          brandId: brand.id,
          skuCode: sku.code,
          checkInDate: parsedDates.checkInDate,
          timeSlot: parsedDates.timeHint,
          guestsCount: draft.guestsCount || 1,
          repId: lead.rep_id
        });
        lead = updateLead(lead.lead_id, {
          draftPatch: { checkInDate: parsedDates.checkInDate, timeSlot: parsedDates.timeHint }
        });
        return sendAvailabilityQuote(lead, brand, sku, avail);
      }
      return sendSlotPrompt(lead, brand, sku, parsedDates.checkInDate);
    }
  }

  // Load recent messages for contextual AI
  const recentHistory = db
    .prepare('SELECT sender_role, text FROM messages WHERE lead_id = ? ORDER BY id DESC LIMIT 6')
    .all(lead.lead_id)
    .reverse();

  const intent = await consultBudgetAndIntent({
    repId: lead.rep_id || 'main',
    brand,
    userText: text,
    draft,
    history: recentHistory
  });

  if (intent.optOutRequested) {
    lead = updateLead(lead.lead_id, { optedOut: 1, stage: 'OPTED_OUT', botState: 'OPTED_OUT' });
    return deliverToCustomer(
      lead,
      'bot',
      '🔕 Em đã dừng gửi tin nhắn tự động theo yêu cầu của anh/chị ạ.',
      [{ label: '▶️ Kích hoạt lại trợ lý AI', data: scopedCb(brand.id, 'resume_bot') }],
      'opted_out'
    );
  }

  if (intent.handoffRequested) {
    lead = updateLead(lead.lead_id, {
      chatMode: 'BOT_TO_STAFF',
      handoffReason: `Khách nhắn: "${text.slice(0, 120)}"`,
      stage: 'HANDOFF_STAFF',
      botState: 'STAFF_HANDLING'
    });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🔄 AI nhận diện yêu cầu gặp nhân viên / hoá đơn VAT / thoả thuận riêng → Chuyển Nhân viên 1-1.', [], 'handoff');
    notifySalesChannel(lead, { eventType: 'HANDOFF', brand, text: text.slice(0, 200) });
    return deliverToCustomer(
      lead,
      'bot',
      `👩‍💼 Dạ em đã chuyển yêu cầu của anh/chị sang **Nhân viên tư vấn 1-1 (${brand.shortName})** và báo ngay cho chuyên viên phụ trách. Chuyên viên sẽ hỗ trợ trực tiếp ngay tại đây ạ!`,
      [{ label: '🤖 Quay lại trợ lý AI', data: scopedCb(brand.id, 'resume_bot') }],
      'handoff_auto'
    );
  }

  // State-aware natural text confirmation ("Ok chốt nhé" when bot_state === 'AWAIT_CONFIRM')
  if (intent.confirmRequested && lead.bot_state === 'AWAIT_CONFIRM' && draft.skuCode) {
    if (!lead.phone) {
      return promptForPhoneNumber(lead, brand);
    }
    return executeConfirmBooking(lead, brand, baseUrl);
  }

  if (intent.cancelRequested) {
    const latestBooking = db.prepare(`
      SELECT * FROM bookings WHERE lead_id = ? AND status != 'CANCELLED' ORDER BY created_at DESC LIMIT 1
    `).get(lead.lead_id);
    if (latestBooking) {
      return deliverToCustomer(
        lead,
        'bot',
        `Anh/chị muốn **huỷ** đơn **#${latestBooking.ref_code}** (${latestBooking.sku_code} • ${formatScheduleLabel(latestBooking)}) đúng không ạ?`,
        [
          { label: `❌ Xác nhận huỷ #${latestBooking.ref_code}`, data: scopedCb(brand.id, `cc:${latestBooking.ref_code}`) },
          { label: `📅 Dời lịch #${latestBooking.ref_code}`, data: scopedCb(brand.id, `resched:${latestBooking.ref_code}`) }
        ],
        'cancel_prompt'
      );
    }
  }

  if (intent.rescheduleRequested) {
    const latestBooking = db.prepare(`
      SELECT * FROM bookings WHERE lead_id = ? AND status != 'CANCELLED' ORDER BY created_at DESC LIMIT 1
    `).get(lead.lead_id);
    if (latestBooking) {
      const buttons = buildRescheduleOptions(brand, latestBooking);
      return deliverToCustomer(
        lead,
        'bot',
        `📅 Em hỗ trợ dời lịch ngay cho mã **#${latestBooking.ref_code}** (hiện tại: ${formatScheduleLabel(latestBooking)}). Anh/chị chọn lịch mới nhé:`,
        buttons,
        'resched_prompt'
      );
    }
  }

  if (intent.guestsCount > 0) {
    lead = updateLead(lead.lead_id, { draftPatch: { guestsCount: intent.guestsCount } });
  }

  const buttons = intent.matchedSkus.map((s) => ({
    label: `✅ Chọn ${s.code} • ${s.name} (${formatVnd(s.price)})`.slice(0, 58),
    data: scopedCb(brand.id, `pick_sku:${s.code}`)
  }));
  buttons.push({ label: '👩‍💼 Chat 1-1 với Nhân viên', data: scopedCb(brand.id, 'handoff') });

  const resolvedTag = intent.resolutionMeta?.tier ? `tier:${intent.resolutionMeta.tier}` : 'ai_consult';
  return deliverToCustomer(
    lead,
    'bot',
    intent.aiText || buildBrandWelcomeMenu(brand).text,
    buttons,
    resolvedTag
  );
}

export async function sendStaffReply({ leadId, text }) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return { ok: false, error: 'Không tìm thấy hội thoại' };
  const cleanText = String(text || '').trim();
  if (!cleanText) return { ok: false, error: 'Nội dung tin nhắn trống' };

  const nextMode = lead.chat_mode === 'BOT_AUTO' ? 'BOT_TO_STAFF' : lead.chat_mode;
  const updated = updateLead(leadId, { chatMode: nextMode, botState: 'STAFF_HANDLING' });
  await deliverToCustomer(updated, 'staff', cleanText, [], 'staff_reply');
  return { ok: true, lead: updated };
}

export async function switchLeadChatMode({ leadId, chatMode, reason = '' }) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return { ok: false, error: 'Không tìm thấy hội thoại' };
  if (!['BOT_AUTO', 'STAFF_1ON1', 'BOT_TO_STAFF'].includes(chatMode)) {
    return { ok: false, error: 'chatMode không hợp lệ' };
  }

  let syncCtx = null;
  try {
    syncCtx = normalizeContext(JSON.parse(lead.context_json || '{}'), lead.brand_id, getTodayVnIso());
    syncCtx.humanTakeover = chatMode !== 'BOT_AUTO';
    if (syncCtx.humanTakeover) syncCtx.stage = 'HUMAN_HANDOFF';
  } catch {}

  const updated = updateLead(leadId, {
    chatMode,
    handoffReason: reason || lead.handoff_reason,
    contextObj: syncCtx,
    triggerAction: `SWITCH_${chatMode}`
  });

  const labelMap = {
    BOT_AUTO: '🤖 Chuyển sang chế độ: Trợ lý AI tự động (Bot Auto)',
    STAFF_1ON1: '👩‍💼 Chuyển sang chế độ: Nhân viên 1-1 toàn phần (Bot tạm tắt)',
    BOT_TO_STAFF: '🔄 Chuyển sang chế độ: Bot → Nhân viên tiếp quản 1-1'
  };
  logMessage(lead.lead_id, lead.brand_id, 'system', labelMap[chatMode], [], 'mode_switch');
  emitInboxUpdate(updated, 'mode_switch', labelMap[chatMode]);

  if (chatMode === 'BOT_TO_STAFF' && lead.is_simulated === 0) {
    await deliverToCustomer(
      updated,
      'staff',
      '👩‍💼 Chuyên viên tư vấn đã trực tiếp tiếp nhận hội thoại để hỗ trợ anh/chị 1-1.',
      [{ label: '🤖 Quay lại trợ lý AI', data: scopedCb(lead.brand_id, 'resume_bot') }],
      'staff_takeover_notice'
    );
  }
  return { ok: true, lead: updated };
}

export async function triggerLeadNurtureStep({
  leadId,
  stepKey = '+30p',
  offerSkuCode = '',
  allowPostBooking = false,
  baseUrl = 'http://localhost:3456'
}) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return { ok: false, error: 'Không tìm thấy khách hàng' };
  if (lead.opted_out === 1 || lead.follow_up_opt_in === 0) {
    return { ok: false, error: 'Khách đã từ chối nhận tin (/stop) — hệ thống tuân thủ không gửi bám đuổi.' };
  }
  if (lead.chat_mode !== 'BOT_AUTO') {
    return { ok: false, error: 'Nhân viên đang tiếp quản 1-1 — hệ thống tự động ngắt chuỗi nuôi Bot để tránh đè tin nhắn.' };
  }
  if (!allowPostBooking && ['CONFIRMED', 'RESCHEDULED', 'CHECKED_IN', 'CANCELLED', 'OPTED_OUT'].includes(lead.stage)) {
    return { ok: false, error: `Khách đã ở trạng thái ${lead.stage} — không gửi tin bám đuổi bỏ dở.` };
  }

  const brand = getBrand(lead.brand_id);
  const copy = buildNurtureCopy({ brand, lead, stepKey, offerSkuCode, baseUrl });
  const now = getNowVnTimestamp();

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, rep_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content
    ) VALUES (?, ?, ?, ?, 'nurture', ?, 'bot_nurture', 'retarget_nurture', ?, ?)
  `).run(copy.clickId, normalizeRepId(lead.rep_id), brand.id, copy.sku.code, lead.platform, `nurture_${stepKey}`, lead.lead_id);

  db.prepare(`
    INSERT INTO nurture_logs (rep_id, brand_id, lead_id, trigger_type, sku_code, message_text, utm_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(normalizeRepId(lead.rep_id), brand.id, lead.lead_id, offerSkuCode ? `CAMPAIGN_${copy.sku.code}` : stepKey, copy.sku.code, copy.text, copy.utmUrl);

  db.prepare(`UPDATE leads SET nurture_step = nurture_step + 1, last_active_at = ? WHERE lead_id = ?`)
    .run(now, lead.lead_id);

  const updated = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
  await deliverToCustomer(updated, 'bot', copy.text, copy.buttons, `nurture_${stepKey}`);
  return { ok: true, lead: updated, logText: copy.text, utmUrl: copy.utmUrl };
}

export async function sendNurtureOfferCampaign({ repId = 'main', brandId, leadIds = [], offerSkuCode = '', baseUrl = 'http://localhost:3456' }) {
  const cleanRep = normalizeRepId(repId);
  const targets = leadIds.length > 0
    ? leadIds.map((id) => db.prepare('SELECT * FROM leads WHERE lead_id = ? AND brand_id = ? AND rep_id = ?').get(id, brandId, cleanRep)).filter(Boolean)
    : db.prepare(`SELECT * FROM leads WHERE rep_id = ? AND brand_id = ? AND stage = 'HESITATING' AND opted_out = 0`).all(cleanRep, brandId);

  const results = [];
  for (const lead of targets) {
    if (lead.opted_out === 1 || lead.chat_mode !== 'BOT_AUTO') {
      results.push({ leadId: lead.lead_id, fullName: lead.full_name, skipped: true, reason: lead.opted_out ? 'opted_out' : 'staff_owned' });
      continue;
    }
    const r = await triggerLeadNurtureStep({ leadId: lead.lead_id, stepKey: 'CAMPAIGN', offerSkuCode, baseUrl });
    results.push({ leadId: lead.lead_id, fullName: lead.full_name, skipped: false, ok: r.ok });
  }
  return { ok: true, sentCount: results.filter((r) => !r.skipped && r.ok).length, results };
}

export async function notifyLeadBookingUpdate({ actionType, booking, baseUrl = 'http://localhost:3456' }) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(booking.lead_id);
  if (!lead) return;
  const brand = getBrand(booking.brand_id);
  const voucherUrl = `${baseUrl}/voucher/${booking.ref_code}`;

  if (actionType === 'MANUAL_CREATE' || actionType === 'APPROVE') {
    const text =
      `✅ **Nhân viên đã xác nhận đặt chỗ #${booking.ref_code}**\n` +
      `• Trạng thái: **${booking.status}**\n` +
      `• Dịch vụ: **${booking.sku_code} — ${booking.sku_name}**\n` +
      `• Thời gian: **${formatScheduleLabel(booking)}**\n` +
      `• Tổng tiền: **${formatVnd(booking.total_amount_vnd)}**\n` +
      `🎫 Thẻ QR xác nhận: ${voucherUrl}`;
    await deliverToCustomer(lead, 'staff', text, [
      { label: '📅 Dời lịch', data: scopedCb(brand.id, `resched:${booking.ref_code}`) },
      { label: '❌ Huỷ đặt chỗ', data: scopedCb(brand.id, `cancel:${booking.ref_code}`) }
    ], 'booking_approved');
    return;
  }

  if (actionType === 'DEPOSIT_PAID') {
    const text =
      `💸 **ĐÃ NHẬN CỌC VIETQR THÀNH CÔNG #${booking.ref_code}**\n` +
      `• Số tiền đã nhận: **${formatVnd(booking.deposit_paid_vnd)}**\n` +
      `• Trạng thái đơn: **${booking.status}** (Giữ chỗ cứng 100%)\n` +
      `🎫 Thẻ QR xác nhận: ${voucherUrl}`;
    await deliverToCustomer(lead, 'system', text, [], 'deposit_paid');
    notifySalesChannel(lead, { eventType: 'DEPOSIT_PAID', brand, booking, voucherUrl });
    return;
  }

  if (actionType === 'RESCHEDULE') {
    const text =
      `📅 **Cập nhật Dời Lịch cho mã #${booking.ref_code}**\n` +
      `• Lịch cũ: ~~${booking.previous_schedule}~~\n` +
      `• Lịch mới: **${formatScheduleLabel(booking)}**\n` +
      `• Tổng tiền cập nhật: **${formatVnd(booking.total_amount_vnd)}**\n` +
      `🎫 Thẻ QR mới: ${voucherUrl}`;
    await deliverToCustomer(lead, 'staff', text, [], 'booking_rescheduled');
    return;
  }

  if (actionType === 'CANCEL') {
    const text =
      `❌ **Thông báo Huỷ đơn #${booking.ref_code}**\n` +
      `• Lý do: ${booking.cancel_reason || 'Theo yêu cầu'}\n` +
      `Kho phòng/lịch hẹn đã được hoàn lại và loại khỏi đối soát doanh thu UTM.`;
    await deliverToCustomer(lead, 'staff', text, [], 'booking_cancelled');
    return;
  }

  if (actionType === 'CHECK_IN') {
    const text =
      `🏁 **Check-in thành công #${booking.ref_code}**\n` +
      `Cảm ơn anh/chị đã sử dụng dịch vụ. Đơn hàng đã ghi nhận hoàn tất trên hệ thống đối soát UTM!`;
    await deliverToCustomer(lead, 'system', text, [], 'booking_checked_in');
  }
}
