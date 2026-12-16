import { db, getBrandSettings, getDefaultBotBrandId, getNowVnTimestamp } from './db.js';
import {
  addDaysIso,
  formatDateShortVi,
  formatVnd,
  getBrand,
  getSku,
  getTodayVnIso,
  getUpcomingFridayIso,
  getUpcomingTuesdayIso,
  parseIsoDateUtc
} from './catalogData.js';
import {
  cancelBooking,
  checkSkuAvailability,
  createBookingRecord,
  formatScheduleLabel,
  rescheduleBooking
} from './bookingEngine.js';
import { buildNurtureCopy, consultBudgetAndIntent } from './aiService.js';

let telegramSender = null;
let opsNotifier = null;

export function registerTelegramAdapters({ sendToUser, sendToOps }) {
  telegramSender = sendToUser;
  opsNotifier = sendToOps;
}

function logMessage(leadId, brandId, senderRole, text, buttons = [], tag = '') {
  db.prepare(`
    INSERT INTO messages (lead_id, brand_id, sender_role, text, buttons_json, tag)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(leadId, brandId, senderRole, text, JSON.stringify(buttons), tag);
}

async function deliverToCustomer(lead, senderRole, text, buttons = [], tag = '') {
  logMessage(lead.lead_id, lead.brand_id, senderRole, text, buttons, tag);
  if (telegramSender && lead.is_simulated === 0 && lead.platform === 'telegram') {
    try {
      await telegramSender(lead.chat_id, text, buttons);
    } catch (err) {
      console.error('[Telegram Send Error]', err.message);
    }
  }
  return { senderRole, text, buttons, tag };
}

function getDraft(lead) {
  try {
    return JSON.parse(lead.draft_json || '{}');
  } catch {
    return {};
  }
}

function updateLead(leadId, { chatMode, handoffReason, stage, leadScore, botState, draftPatch, optedOut } = {}) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return null;
  const nextDraft = draftPatch ? { ...getDraft(lead), ...draftPatch } : getDraft(lead);
  const now = getNowVnTimestamp();

  db.prepare(`
    UPDATE leads
    SET chat_mode = COALESCE(?, chat_mode),
        handoff_reason = COALESCE(?, handoff_reason),
        stage = COALESCE(?, stage),
        lead_score = COALESCE(?, lead_score),
        bot_state = COALESCE(?, bot_state),
        draft_json = ?,
        opted_out = COALESCE(?, opted_out),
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
    now,
    leadId
  );

  return db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
}

export function resolveOrCreateLead({
  leadId = '',
  chatId = '',
  brandId = '',
  platform = 'telegram',
  isSimulated = 1,
  username = '',
  fullName = 'Khách hàng',
  startPayload = '',
  initialChatMode = 'BOT_AUTO'
}) {
  let clickRow = null;
  if (startPayload) {
    if (startPayload.startsWith('brand_')) {
      const candidate = startPayload.replace(/^brand_/, '');
      brandId = getBrand(candidate).id;
    } else {
      clickRow = db.prepare('SELECT * FROM utm_clicks WHERE click_id = ?').get(startPayload);
      if (clickRow) {
        brandId = clickRow.brand_id;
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
      existing = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(`tg_${brandId}_${chatId}`);
    } else {
      existing = db
        .prepare('SELECT * FROM leads WHERE chat_id = ? AND is_simulated = 0 ORDER BY last_active_at DESC LIMIT 1')
        .get(String(chatId));
    }
  }

  if (existing) {
    const now = getNowVnTimestamp();
    db.prepare(`
      UPDATE leads
      SET last_active_at = ?,
          full_name = COALESCE(NULLIF(?, ''), full_name),
          username = COALESCE(NULLIF(?, ''), username)
      WHERE lead_id = ?
    `).run(now, fullName === 'Khách hàng' ? '' : fullName, username, existing.lead_id);
    return {
      lead: db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(existing.lead_id),
      clickRow,
      isNew: false
    };
  }

  const finalBrandId = brandId ? getBrand(brandId).id : getDefaultBotBrandId();
  const finalChatId = String(chatId || `sim_${Date.now()}`);
  const finalLeadId = leadId || (isSimulated ? `sim_${finalBrandId}_${Date.now()}` : `tg_${finalBrandId}_${finalChatId}`);
  const finalPlatform = isSimulated ? (platform || clickRow?.platform || 'telegram') : 'telegram';
  const now = getNowVnTimestamp();

  const initialDraft = {};
  if (clickRow?.sku_code) initialDraft.skuCode = clickRow.sku_code;
  if (clickRow?.intent_context_json) {
    try {
      const ctx = JSON.parse(clickRow.intent_context_json);
      if (ctx.matchedSku) initialDraft.skuCode = ctx.matchedSku;
      if (ctx.guestsHint) initialDraft.guestsCount = ctx.guestsHint;
    } catch {
      // ignore malformed context JSON
    }
  }

  db.prepare(`
    INSERT INTO leads (
      lead_id, chat_id, brand_id, platform, is_simulated, username, full_name,
      first_click_id, flow_origin, utm_source, utm_medium, utm_campaign, utm_content,
      chat_mode, stage, lead_score, bot_state, draft_json, last_active_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', 40, 'IDLE', ?, ?)
  `).run(
    finalLeadId,
    finalChatId,
    finalBrandId,
    finalPlatform,
    isSimulated ? 1 : 0,
    username,
    fullName,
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

  return {
    lead: db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(finalLeadId),
    clickRow,
    isNew: true
  };
}

function buildBrandWelcomeMenu(brand) {
  let buttons = [];
  if (brand.id === 'still_saigon') {
    buttons = [
      { label: '💰 Ngân sách dưới 1,5tr/đêm', data: 'cb:budget:low' },
      { label: '💼 1,5tr – 2,5tr/đêm (Deluxe / Suite)', data: 'cb:budget:mid' },
      { label: '✨ Family & Romantic (2,9tr–3,2tr)', data: 'cb:budget:high' },
      { label: '📋 Xem cả 5 hạng phòng', data: 'cb:list_skus' },
      { label: '👩‍💼 Chat 1-1 với Lễ tân', data: 'cb:handoff' }
    ];
  } else {
    buttons = [
      ...brand.skus.filter((s) => !s.isAddon).slice(0, 5).map((s) => ({
        label: `${s.code} • ${s.name} (${formatVnd(s.price)})`.slice(0, 58),
        data: `cb:pick_sku:${s.code}`
      })),
      { label: '👩‍💼 Chat 1-1 với Chuyên viên', data: 'cb:handoff' }
    ];
  }

  const text =
    `Xin chào 👋 Chào mừng anh/chị đến với **${brand.name}** (${brand.industry}).\n` +
    `📌 ${brand.policies}\n\n` +
    `Anh/chị có thể chọn nhanh nhu cầu bên dưới hoặc nhắn trực tiếp **ngân sách / số khách / ngày dự kiến** để em tư vấn & kiểm tra lịch trống thực tế:`;

  return { text, buttons };
}

async function sendDatePrompt(lead, brand, sku) {
  const today = getTodayVnIso();
  const tomorrow = addDaysIso(today, 1);
  const dayAfter = addDaysIso(today, 2);
  const friday = getUpcomingFridayIso(today);
  const sunday = addDaysIso(friday, 2);
  const tuesday = getUpcomingTuesdayIso(today);
  const thursday = addDaysIso(tuesday, 2);

  if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
    const nightsFixed = sku.fixedNights || null;
    const surchargeNote = brand.weekendSurchargeRate > 0 ? ' (+15% T6/T7)' : '';
    const buttons = nightsFixed
      ? [
          {
            label: `🗓️ Cuối tuần ${formatDateShortVi(friday)} (${nightsFixed + 1}N${nightsFixed}Đ)`,
            data: `cb:date:${friday}:${addDaysIso(friday, nightsFixed)}`
          },
          {
            label: `🗓️ Tuần tới ${formatDateShortVi(tuesday)} (${nightsFixed + 1}N${nightsFixed}Đ)`,
            data: `cb:date:${tuesday}:${addDaysIso(tuesday, nightsFixed)}`
          },
          { label: '↩️ Đổi hạng khác', data: 'cb:list_skus' }
        ]
      : [
          { label: `🌙 Đêm nay (${formatDateShortVi(today)} → ${formatDateShortVi(tomorrow)})`, data: `cb:date:${today}:${tomorrow}` },
          { label: `🔥 Cuối tuần T6–CN (${formatDateShortVi(friday)} → ${formatDateShortVi(sunday)})${surchargeNote}`, data: `cb:date:${friday}:${sunday}` },
          { label: `💼 Ngày thường T3–T5 (${formatDateShortVi(tuesday)} → ${formatDateShortVi(thursday)})`, data: `cb:date:${tuesday}:${thursday}` },
          { label: '↩️ Đổi hạng khác', data: 'cb:list_skus' }
        ];

    const updated = updateLead(lead.lead_id, {
      botState: 'AWAIT_DATE',
      leadScore: Math.max(lead.lead_score, 50),
      draftPatch: { skuCode: sku.code }
    });
    return deliverToCustomer(
      updated,
      'bot',
      `Anh/chị đang xem **${sku.code} — ${sku.name}** (${formatVnd(sku.price)} / ${sku.unit}).\n` +
        `${sku.desc || ''}\nVui lòng chọn **ngày nhận – trả phòng** (hoặc nhắn ngày dạng DD/MM - DD/MM):`,
      buttons,
      'ask_dates'
    );
  }

  // TIME_SLOT or VIEWING_APPOINTMENT
  const updated = updateLead(lead.lead_id, {
    botState: 'AWAIT_DATE',
    leadScore: Math.max(lead.lead_score, 50),
    draftPatch: { skuCode: sku.code }
  });
  const buttons = [
    { label: `📅 Hôm nay (${formatDateShortVi(today)})`, data: `cb:date_slot:${today}` },
    { label: `📅 Ngày mai (${formatDateShortVi(tomorrow)})`, data: `cb:date_slot:${tomorrow}` },
    { label: `📅 Ngày kia (${formatDateShortVi(dayAfter)})`, data: `cb:date_slot:${dayAfter}` },
    { label: `📅 Thứ 6 (${formatDateShortVi(friday)})`, data: `cb:date_slot:${friday}` }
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
      guestsCount: 1
    });
    const statusTag = check.available ? `còn ${check.remaining}` : 'HẾT CHỖ';
    return {
      label: `⏰ ${slot} (${statusTag})`,
      data: `cb:slot:${slot}`
    };
  });
  buttons.push({ label: '↩️ Chọn ngày khác', data: `cb:pick_sku:${sku.code}` });

  const updated = updateLead(lead.lead_id, {
    botState: 'AWAIT_SLOT',
    draftPatch: { skuCode: sku.code, checkInDate }
  });
  return deliverToCustomer(
    updated,
    'bot',
    `Ngày **${formatDateShortVi(checkInDate)}** cho **${sku.code} — ${sku.name}** đang có các khung giờ sau. Anh/chị chọn giờ phù hợp nhé:`,
    buttons,
    'ask_slot'
  );
}

async function sendAvailabilityQuote(lead, brand, sku, avail, baseUrl) {
  if (!avail.available) {
    const altButtons = (avail.alternatives || []).slice(0, 3).map((alt) => ({
      label: `🔄 Đổi sang ${alt.code} (${formatVnd(alt.totalAmountVnd)}, còn ${alt.remaining})`.slice(0, 58),
      data: `cb:pick_sku:${alt.code}`
    }));
    if (Array.isArray(avail.availableSlots) && avail.availableSlots.length > 0) {
      for (const s of avail.availableSlots.slice(0, 3)) {
        altButtons.unshift({ label: `⏰ Đổi sang ${s.slot} (còn ${s.remaining})`, data: `cb:slot:${s.slot}` });
      }
    }
    altButtons.push({ label: '👩‍💼 Nhờ nhân viên hỗ trợ', data: 'cb:handoff' });

    const reasonText = avail.capacityExceeded
      ? `Hạng **${sku.code} — ${sku.name}** chỉ nhận tối đa **${avail.maxGuests} khách** (anh/chị đang chọn ${avail.guestsCount} khách).`
      : `Rất tiếc, **${sku.code} — ${sku.name}** vào lịch **${formatScheduleLabel(avail)}** đã **HẾT CHỖ** trong kho nội bộ.`;

    const updated = updateLead(lead.lead_id, {
      stage: 'HESITATING',
      leadScore: 60,
      botState: 'ALTERNATIVE_OFFER'
    });
    return deliverToCustomer(
      updated,
      'bot',
      `⚠️ ${reasonText}\n\nEm vừa lọc ngay các lựa chọn **còn trống thực tế** cho cùng lịch này — anh/chị chọn 1 chạm bên dưới nhé:`,
      altButtons,
      'sold_out_alternative'
    );
  }

  const settings = getBrandSettings(brand.id);
  const isManualApproval = settings.confirm_mode === 'STAFF_APPROVAL';
  const scheduleStr = formatScheduleLabel(avail);
  const surchargeLine = avail.weekendSurchargeVnd > 0
    ? `\n• Phụ thu cuối tuần (+15% × ${avail.weekendNights} đêm T6/T7): **+${formatVnd(avail.weekendSurchargeVnd)}**`
    : '';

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
    `• **TỔNG CỘNG: ${formatVnd(avail.totalAmountVnd)}**${confirmNote}`;

  const buttons = [
    { label: `✅ Xác nhận ${brand.actionLabel}`, data: 'cb:confirm_booking' },
    { label: '📅 Đổi ngày / khung giờ', data: `cb:pick_sku:${avail.skuCode}` },
    { label: '👩‍💼 Hỏi thêm Nhân viên 1-1', data: 'cb:handoff' }
  ];

  return deliverToCustomer(updated, 'bot', text, buttons, 'availability_quote');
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
      { label: `📅 Dời sang ${formatDateShortVi(d1)} (${nights} đêm)`, data: `cb:resched_apply:${booking.ref_code}:${d1}:${nights}` },
      { label: `📅 Dời sang ${formatDateShortVi(d2)} (${nights} đêm)`, data: `cb:resched_apply:${booking.ref_code}:${d2}:${nights}` },
      { label: `📅 Dời sang cuối tuần ${formatDateShortVi(d3)} (${nights} đêm)`, data: `cb:resched_apply:${booking.ref_code}:${d3}:${nights}` }
    ];
  }

  const nextDay = addDaysIso(baseDate, 1);
  const slots = brand.slots || ['10:00', '14:00', '16:00'];
  return [
    { label: `⏰ Cùng ngày • ${slots[slots.length - 1]}`, data: `cb:resched_apply:${booking.ref_code}:${baseDate}:${slots[slots.length - 1]}` },
    { label: `📅 Ngày mai ${formatDateShortVi(nextDay)} • ${slots[0]}`, data: `cb:resched_apply:${booking.ref_code}:${nextDay}:${slots[0]}` },
    { label: `📅 Ngày mai ${formatDateShortVi(nextDay)} • ${slots[1] || slots[0]}`, data: `cb:resched_apply:${booking.ref_code}:${nextDay}:${slots[1] || slots[0]}` }
  ];
}

function tryParseUserDateRange(text) {
  const isoMatches = String(text || '').match(/20\d{2}-\d{2}-\d{2}/g);
  if (isoMatches && isoMatches.length >= 1) {
    const start = parseIsoDateUtc(isoMatches[0]) ? isoMatches[0] : null;
    const end = isoMatches[1] && parseIsoDateUtc(isoMatches[1]) ? isoMatches[1] : null;
    if (start) return { checkInDate: start, checkOutDate: end || addDaysIso(start, 1) };
  }
  const dmMatches = [...String(text || '').matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/g)];
  if (dmMatches.length >= 1) {
    const todayYear = Number(getTodayVnIso().slice(0, 4));
    const toIso = (m) => {
      const d = String(Number(m[1])).padStart(2, '0');
      const mo = String(Number(m[2])).padStart(2, '0');
      const y = m[3] ? Number(m[3]) : todayYear;
      const iso = `${y}-${mo}-${d}`;
      return parseIsoDateUtc(iso) ? iso : null;
    };
    const start = toIso(dmMatches[0]);
    const end = dmMatches[1] ? toIso(dmMatches[1]) : null;
    if (start) return { checkInDate: start, checkOutDate: end || addDaysIso(start, 1) };
  }
  return null;
}

export async function handleCustomerAction({
  leadId = '',
  chatId = '',
  brandId = '',
  platform = 'telegram',
  isSimulated = 1,
  username = '',
  fullName = 'Khách hàng',
  text = '',
  callbackData = '',
  baseUrl = 'http://localhost:3456'
}) {
  let startPayload = '';
  if (text && text.trim().startsWith('/start')) {
    startPayload = text.trim().split(/\s+/)[1] || '';
  }

  const resolved = resolveOrCreateLead({
    leadId,
    chatId,
    brandId,
    platform,
    isSimulated,
    username,
    fullName,
    startPayload
  });
  let lead = resolved.lead;
  const brand = getBrand(lead.brand_id);

  // 1. /start or restart command
  if ((text && text.trim().startsWith('/start')) || callbackData === 'cb:restart') {
    if (text) logMessage(lead.lead_id, lead.brand_id, 'customer', text, [], 'start_cmd');
    lead = updateLead(lead.lead_id, { optedOut: 0, chatMode: lead.chat_mode === 'STAFF_1ON1' ? 'STAFF_1ON1' : 'BOT_AUTO' });

    if (lead.chat_mode === 'STAFF_1ON1') {
      return deliverToCustomer(
        lead,
        'system',
        `👩‍💼 Kịch bản Nhân viên 1-1 (${brand.shortName}). Tin nhắn đã vào Live Inbox để chuyên viên trả lời trực tiếp.`,
        [],
        'staff_mode_notice'
      );
    }

    // Luồng 2: Radar deep-link carries context!
    if (resolved.clickRow?.flow_type === 'radar' && resolved.clickRow.intent_context_json) {
      let ctx = {};
      try {
        ctx = JSON.parse(resolved.clickRow.intent_context_json);
      } catch {
        ctx = {};
      }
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
          { label: `📅 Kiểm tra lịch cho ${matchedSku.code}`, data: `cb:pick_sku:${matchedSku.code}` },
          { label: '📋 Xem tất cả lựa chọn', data: 'cb:list_skus' },
          { label: '👩‍💼 Gặp Nhân viên 1-1', data: 'cb:handoff' }
        ],
        'radar_context_greet'
      );
    }

    // Luồng 1: AI Promo post deep-link carries SKU!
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

  // Log incoming customer free-text if any
  if (text && text.trim()) {
    logMessage(lead.lead_id, lead.brand_id, 'customer', text.trim(), [], 'customer_msg');
  }

  // 2. Opt-out / Resume
  if ((text && /^\/stop\b/i.test(text.trim())) || callbackData === 'cb:opt_out') {
    lead = updateLead(lead.lead_id, { optedOut: 1, stage: 'OPTED_OUT', botState: 'OPTED_OUT' });
    return deliverToCustomer(
      lead,
      'bot',
      '🔕 Em đã dừng gửi tin nhắn tự động cho anh/chị. Khi nào cần hỗ trợ lại chỉ cần bấm nút bên dưới hoặc nhắn /start ạ.',
      [{ label: '▶️ Kích hoạt lại trợ lý AI', data: 'cb:resume_bot' }],
      'opted_out'
    );
  }

  if (callbackData === 'cb:resume_bot') {
    lead = updateLead(lead.lead_id, { chatMode: 'BOT_AUTO', optedOut: 0, handoffReason: '' });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🤖 Cuộc hội thoại đã được chuyển lại cho Trợ lý AI.', [], 'resume_bot');
    const menu = buildBrandWelcomeMenu(brand);
    return deliverToCustomer(lead, 'bot', `🤖 Trợ lý AI của **${brand.shortName}** đã quay lại hỗ trợ anh/chị!\n${menu.text}`, menu.buttons, 'resumed');
  }

  // 3. Explicit Staff Handoff Button (Kịch bản 3: Bot -> Người)
  if (callbackData === 'cb:handoff') {
    lead = updateLead(lead.lead_id, {
      chatMode: 'BOT_TO_STAFF',
      handoffReason: 'Khách bấm nút gặp Nhân viên / Lễ tân 1-1',
      stage: 'HANDOFF_STAFF',
      botState: 'STAFF_HANDLING'
    });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🔄 Đã chuyển từ Bot sang Nhân viên 1-1. Bot tự động tạm dừng.', [], 'handoff');
    return deliverToCustomer(
      lead,
      'bot',
      `👩‍💼 Em đã chuyển cuộc trò chuyện sang **Nhân viên tư vấn 1-1 của ${brand.shortName}**. Anh/chị nhắn trực tiếp yêu cầu chi tiết bên dưới nhé — chuyên viên sẽ trả lời ngay tại đây!`,
      [{ label: '🤖 Quay lại trợ lý AI', data: 'cb:resume_bot' }],
      'handoff_ack'
    );
  }

  // 4. Enforce STAFF_1ON1 or BOT_TO_STAFF modes (no AI Bot reply!)
  if (lead.chat_mode === 'STAFF_1ON1' || lead.chat_mode === 'BOT_TO_STAFF') {
    updateLead(lead.lead_id, {}); // bump last_active_at
    return {
      suppressedBotReply: true,
      chatMode: lead.chat_mode,
      note: 'Hội thoại đang ở chế độ Nhân viên 1-1 — Bot AI không tự trả lời.'
    };
  }

  // 5. Handle BOT_AUTO Callbacks
  if (callbackData === 'cb:list_skus') {
    const buttons = brand.skus.filter((s) => !s.isAddon).map((s) => ({
      label: `${s.code} • ${s.name} (${formatVnd(s.price)})`.slice(0, 58),
      data: `cb:pick_sku:${s.code}`
    }));
    buttons.push({ label: '👩‍💼 Chat 1-1 với Nhân viên', data: 'cb:handoff' });
    return deliverToCustomer(lead, 'bot', `📋 Danh mục sản phẩm/dịch vụ chuẩn tại **${brand.shortName}**:`, buttons, 'sku_list');
  }

  if (callbackData.startsWith('cb:budget:')) {
    const tier = callbackData.replace('cb:budget:', '');
    let list = brand.skus.filter((s) => !s.isAddon);
    if (brand.id === 'still_saigon') {
      if (tier === 'low') list = list.filter((s) => s.price <= 1500000);
      else if (tier === 'mid') list = list.filter((s) => s.price > 1500000 && s.price <= 2500000);
      else if (tier === 'high') list = list.filter((s) => s.price > 2500000);
    }
    const buttons = list.map((s) => ({
      label: `${s.code} • ${s.name} — ${formatVnd(s.price)}`.slice(0, 58),
      data: `cb:pick_sku:${s.code}`
    }));
    buttons.push({ label: '📋 Xem tất cả', data: 'cb:list_skus' });
    return deliverToCustomer(
      lead,
      'bot',
      `Dạ theo phân khúc ngân sách anh/chị chọn, **${brand.shortName}** đang có các lựa chọn phù hợp sau:`,
      buttons,
      'budget_filter'
    );
  }

  if (callbackData.startsWith('cb:pick_sku:')) {
    const skuCode = callbackData.replace('cb:pick_sku:', '');
    const sku = getSku(brand.id, skuCode) || brand.skus[0];
    return sendDatePrompt(lead, brand, sku);
  }

  if (callbackData.startsWith('cb:date:')) {
    const [, , checkInDate, checkOutDate] = callbackData.split(':');
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    lead = updateLead(lead.lead_id, {
      botState: 'AWAIT_GUESTS',
      leadScore: 62,
      draftPatch: { skuCode: sku.code, checkInDate, checkOutDate }
    });
    const maxG = sku.maxGuests || 4;
    const buttons = [1, 2, 3, 4]
      .filter((n) => n <= maxG + 1)
      .map((n) => ({ label: `👤 ${n} khách`, data: `cb:guests:${n}` }));
    return deliverToCustomer(
      lead,
      'bot',
      `Đã ghi nhận ngày **${formatDateShortVi(checkInDate)} → ${formatDateShortVi(checkOutDate)}**.\nSố lượng khách lưu trú là bao nhiêu người ạ?`,
      buttons,
      'ask_guests'
    );
  }

  if (callbackData.startsWith('cb:date_slot:')) {
    const checkInDate = callbackData.replace('cb:date_slot:', '');
    const draft = getDraft(lead);
    const sku = getSku(brand.id, draft.skuCode) || brand.skus[0];
    return sendSlotPrompt(lead, brand, sku, checkInDate);
  }

  if (callbackData.startsWith('cb:slot:')) {
    const timeSlot = callbackData.replace('cb:slot:', '');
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
      guestsCount: draft.guestsCount || 1
    });
    return sendAvailabilityQuote(lead, brand, sku, avail, baseUrl);
  }

  if (callbackData.startsWith('cb:guests:')) {
    const guestsCount = Number(callbackData.replace('cb:guests:', '')) || 2;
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
      guestsCount
    });
    return sendAvailabilityQuote(lead, brand, sku, avail, baseUrl);
  }

  if (callbackData === 'cb:confirm_booking') {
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
      guestsCount: draft.guestsCount || 2
    });

    if (!result.ok) {
      return sendAvailabilityQuote(lead, brand, sku, result.availability, baseUrl);
    }

    const booking = result.booking;
    lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
    const voucherUrl = `${baseUrl}/voucher/${booking.ref_code}`;
    const trackUrl = `${baseUrl}/track/${booking.ref_code}`;

    if (opsNotifier) {
      opsNotifier({ brand, booking, voucherUrl, trackUrl }).catch(() => {});
    }

    const buttons = [
      { label: '📅 Dời lịch', data: `cb:resched:${booking.ref_code}` },
      { label: '❌ Huỷ đặt chỗ', data: `cb:cancel:${booking.ref_code}` },
      { label: '👩‍💼 Gặp nhân viên 1-1', data: 'cb:handoff' }
    ];

    if (booking.status === 'CONFIRMED') {
      return deliverToCustomer(
        lead,
        'bot',
        `🎉 **XÁC NHẬN ĐẶT CHỖ THÀNH CÔNG #${booking.ref_code}**\n` +
          `• Trạng thái: **CONFIRMED** (Hệ thống đã trừ tồn kho thực tế)\n` +
          `• Dịch vụ: **${booking.sku_code} — ${booking.sku_name}**\n` +
          `• Thời gian: **${formatScheduleLabel(booking)}**\n` +
          `• Tổng tiền: **${formatVnd(booking.total_amount_vnd)}**\n` +
          `• Nguồn UTM ghi nhận: \`${booking.utm_source} / ${booking.utm_campaign}\`\n` +
          `🎫 Thẻ xác nhận QR: ${voucherUrl}`,
        buttons,
        'booking_confirmed'
      );
    }

    return deliverToCustomer(
      lead,
      'bot',
      `⏳ **ĐÃ TẠO PHIẾU YÊU CẦU #${booking.ref_code} (CHỜ NHÂN VIÊN XÁC NHẬN)**\n` +
        `• Trạng thái: **PENDING_STAFF** (Chưa chốt cứng cho tới khi chuyên viên duyệt lịch)\n` +
        `• Dịch vụ: **${booking.sku_code} — ${booking.sku_name}**\n` +
        `• Lịch đề xuất: **${formatScheduleLabel(booking)}**\n` +
        `• Giá trị: **${formatVnd(booking.total_amount_vnd)}**\n` +
        `🔗 Theo dõi phiếu: ${voucherUrl}`,
      buttons,
      'booking_pending_staff'
    );
  }

  // Self-service Reschedule
  if (callbackData.startsWith('cb:resched:')) {
    const refCode = callbackData.replace('cb:resched:', '');
    const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
    if (!booking || booking.status === 'CANCELLED') {
      return deliverToCustomer(lead, 'bot', `⚠️ Mã **#${refCode}** không tồn tại hoặc đã huỷ.`, [], 'resched_invalid');
    }
    const buttons = buildRescheduleOptions(brand, booking);
    buttons.push({ label: '👩‍💼 Nhờ nhân viên đổi ngày khác', data: 'cb:handoff' });
    return deliverToCustomer(
      lead,
      'bot',
      `📅 Anh/chị chọn ngày/khung giờ mới muốn dời cho đơn **#${refCode}** (hiện tại: ${formatScheduleLabel(booking)}):`,
      buttons,
      'resched_options'
    );
  }

  if (callbackData.startsWith('cb:resched_apply:')) {
    const parts = callbackData.split(':');
    const refCode = parts[2];
    const newDate = parts[3];
    const extra = parts[4] || '';
    const isSlot = extra.includes(':');
    const newOut = !isSlot ? addDaysIso(newDate, Number(extra) || 1) : '';
    const newSlot = isSlot ? extra : '';
    const res = rescheduleBooking(refCode, {
      newCheckInDate: newDate,
      newCheckOutDate: newOut,
      newTimeSlot: newSlot,
      actor: 'customer'
    });
    if (!res.ok) {
      return deliverToCustomer(
        lead,
        'bot',
        `⚠️ Lịch mới anh/chị chọn đã hết chỗ trống. Vui lòng chọn ngày khác hoặc nhắn Nhân viên hỗ trợ:`,
        [{ label: '📅 Chọn ngày khác', data: `cb:resched:${refCode}` }, { label: '👩‍💼 Gặp nhân viên', data: 'cb:handoff' }],
        'resched_full'
      );
    }
    const b = res.booking;
    lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
    return deliverToCustomer(
      lead,
      'bot',
      `✅ **ĐÃ DỜI LỊCH THÀNH CÔNG #${b.ref_code}**\n` +
        `• Trạng thái: **RESCHEDULED**\n` +
        `• Lịch cũ: ~~${b.previous_schedule}~~ (đã hoàn kho)\n` +
        `• Lịch mới: **${formatScheduleLabel(b)}**\n` +
        `• Tổng tiền cập nhật: **${formatVnd(b.total_amount_vnd)}**`,
      [
        { label: '📅 Dời lịch tiếp', data: `cb:resched:${b.ref_code}` },
        { label: '❌ Huỷ đặt chỗ', data: `cb:cancel:${b.ref_code}` }
      ],
      'resched_done'
    );
  }

  // Self-service Cancel
  if (callbackData.startsWith('cb:cancel:')) {
    const refCode = callbackData.replace('cb:cancel:', '');
    return deliverToCustomer(
      lead,
      'bot',
      `⚠️ Anh/chị chắc chắn muốn **HUỶ** mã đặt chỗ **#${refCode}**? Kho phòng/lịch hẹn sẽ được mở lại ngay lập tức.`,
      [
        { label: `❌ Xác nhận huỷ #${refCode}`, data: `cb:cancel_confirm:${refCode}` },
        { label: '📅 Thay vào đó hãy Dời lịch', data: `cb:resched:${refCode}` }
      ],
      'cancel_ask'
    );
  }

  if (callbackData.startsWith('cb:cancel_confirm:')) {
    const refCode = callbackData.replace('cb:cancel_confirm:', '');
    const res = cancelBooking(refCode, { reason: 'Khách xác nhận huỷ trong Telegram Bot', actor: 'customer' });
    if (!res.ok) {
      return deliverToCustomer(lead, 'bot', `⚠️ ${res.error}`, [], 'cancel_err');
    }
    lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
    return deliverToCustomer(
      lead,
      'bot',
      `❌ **Đã huỷ đặt chỗ #${refCode}** và hoàn trả tồn kho. Số liệu báo cáo UTM cũng đã tự động loại trừ đơn huỷ này.\nKhi nào cần đặt lại anh/chị chỉ cần chọn dịch vụ bên dưới nhé:`,
      [{ label: '📋 Đặt lại dịch vụ khác', data: 'cb:list_skus' }],
      'cancel_done'
    );
  }

  // 6. Free-Text AI Hybrid Consultation (80/20)
  const draft = getDraft(lead);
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
          guestsCount: guests
        });
        return sendAvailabilityQuote(lead, brand, sku, avail, baseUrl);
      }
      return sendSlotPrompt(lead, brand, sku, parsedDates.checkInDate);
    }
  }

  const intent = await consultBudgetAndIntent({ brand, userText: text, draft });

  if (intent.handoffRequested) {
    lead = updateLead(lead.lead_id, {
      chatMode: 'BOT_TO_STAFF',
      handoffReason: `Khách nhắn: "${text.slice(0, 120)}"`,
      stage: 'HANDOFF_STAFF',
      botState: 'STAFF_HANDLING'
    });
    logMessage(lead.lead_id, lead.brand_id, 'system', '🔄 AI nhận diện yêu cầu gặp nhân viên / hoá đơn VAT / thoả thuận riêng → Chuyển Nhân viên 1-1.', [], 'handoff');
    return deliverToCustomer(
      lead,
      'bot',
      `👩‍💼 Dạ em đã chuyển yêu cầu của anh/chị sang **Nhân viên tư vấn 1-1 (${brand.shortName})**. Chuyên viên sẽ hỗ trợ trực tiếp ngay tại khung chat này ạ!`,
      [{ label: '🤖 Quay lại trợ lý AI', data: 'cb:resume_bot' }],
      'handoff_auto'
    );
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
          { label: `❌ Xác nhận huỷ #${latestBooking.ref_code}`, data: `cb:cancel_confirm:${latestBooking.ref_code}` },
          { label: `📅 Dời lịch #${latestBooking.ref_code}`, data: `cb:resched:${latestBooking.ref_code}` }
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
    data: `cb:pick_sku:${s.code}`
  }));
  buttons.push({ label: '👩‍💼 Chat 1-1 với Nhân viên', data: 'cb:handoff' });

  return deliverToCustomer(
    lead,
    'bot',
    intent.aiText || buildBrandWelcomeMenu(brand).text,
    buttons,
    'ai_consult'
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

  const updated = updateLead(leadId, {
    chatMode,
    handoffReason: reason || lead.handoff_reason
  });

  const labelMap = {
    BOT_AUTO: '🤖 Chuyển sang chế độ: Trợ lý AI tự động (Bot Auto)',
    STAFF_1ON1: '👩‍💼 Chuyển sang chế độ: Nhân viên 1-1 toàn phần (Bot tạm tắt)',
    BOT_TO_STAFF: '🔄 Chuyển sang chế độ: Bot → Nhân viên tiếp quản 1-1'
  };
  logMessage(lead.lead_id, lead.brand_id, 'system', labelMap[chatMode], [], 'mode_switch');

  if (chatMode === 'BOT_TO_STAFF' && lead.is_simulated === 0) {
    await deliverToCustomer(
      updated,
      'staff',
      '👩‍💼 Chuyên viên tư vấn đã trực tiếp tiếp nhận hội thoại để hỗ trợ anh/chị 1-1.',
      [{ label: '🤖 Quay lại trợ lý AI', data: 'cb:resume_bot' }],
      'staff_takeover_notice'
    );
  }
  return { ok: true, lead: updated };
}

export async function triggerLeadNurtureStep({ leadId, stepKey = '+30p', offerSkuCode = '', baseUrl = 'http://localhost:3456' }) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  if (!lead) return { ok: false, error: 'Không tìm thấy khách hàng' };
  if (lead.opted_out === 1) {
    return { ok: false, error: 'Khách đã từ chối nhận tin (/stop) — hệ thống tuân thủ không gửi bám đuổi.' };
  }
  if (lead.chat_mode !== 'BOT_AUTO') {
    return { ok: false, error: 'Nhân viên đang tiếp quản 1-1 — hệ thống tự động ngắt chuỗi nuôi Bot để tránh đè tin nhắn.' };
  }

  const brand = getBrand(lead.brand_id);
  const copy = buildNurtureCopy({ brand, lead, stepKey, offerSkuCode, baseUrl });
  const now = getNowVnTimestamp();

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content
    ) VALUES (?, ?, ?, 'nurture', ?, 'bot_nurture', 'retarget_nurture', ?, ?)
  `).run(copy.clickId, brand.id, copy.sku.code, lead.platform, `nurture_${stepKey}`, lead.lead_id);

  db.prepare(`
    INSERT INTO nurture_logs (brand_id, lead_id, trigger_type, sku_code, message_text, utm_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(brand.id, lead.lead_id, offerSkuCode ? `CAMPAIGN_${copy.sku.code}` : stepKey, copy.sku.code, copy.text, copy.utmUrl);

  db.prepare(`UPDATE leads SET nurture_step = nurture_step + 1, last_active_at = ? WHERE lead_id = ?`)
    .run(now, lead.lead_id);

  const updated = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
  await deliverToCustomer(updated, 'bot', copy.text, copy.buttons, `nurture_${stepKey}`);
  return { ok: true, lead: updated, logText: copy.text, utmUrl: copy.utmUrl };
}

export async function sendNurtureOfferCampaign({ brandId, leadIds = [], offerSkuCode = '', baseUrl = 'http://localhost:3456' }) {
  const targets = leadIds.length > 0
    ? leadIds.map((id) => db.prepare('SELECT * FROM leads WHERE lead_id = ? AND brand_id = ?').get(id, brandId)).filter(Boolean)
    : db.prepare(`SELECT * FROM leads WHERE brand_id = ? AND stage = 'HESITATING' AND opted_out = 0`).all(brandId);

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
      { label: '📅 Dời lịch', data: `cb:resched:${booking.ref_code}` },
      { label: '❌ Huỷ đặt chỗ', data: `cb:cancel:${booking.ref_code}` }
    ], 'booking_approved');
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
