import { db, ensureBrandSettingsRows, getNowVnTimestamp } from './db.js';
import {
  addDaysIso,
  formatDateShortVi,
  formatPriceCompact,
  formatVnd,
  getBrand,
  getSku,
  getTodayVnIso,
  getUpcomingFridayIso,
  getUpcomingTuesdayIso,
  isWeekendNightIso
} from './catalogData.js';

function calcNightsAndSurcharge(brand, sku, checkInDate, checkOutDate) {
  let nights = 1;
  if (sku.fixedNights) {
    nights = sku.fixedNights;
  } else if (checkOutDate) {
    const start = new Date(`${checkInDate}T00:00:00Z`);
    const end = new Date(`${checkOutDate}T00:00:00Z`);
    const diff = Math.round((end.getTime() - start.getTime()) / 86_400_000);
    nights = diff > 0 ? diff : 1;
  }
  let weekendNights = 0;
  if (brand.weekendSurchargeRate > 0) {
    for (let i = 0; i < nights; i++) {
      if (isWeekendNightIso(addDaysIso(checkInDate, i))) weekendNights += 1;
    }
  }
  const baseTotal = sku.fixedNights ? sku.price : sku.price * nights;
  const weekendSurchargeVnd = weekendNights > 0
    ? Math.round(sku.price * brand.weekendSurchargeRate) * weekendNights
    : 0;
  return {
    nights,
    weekendSurchargeVnd,
    totalAmountVnd: baseTotal + weekendSurchargeVnd
  };
}

export function resetAllDemoData(baseUrl = 'http://localhost:3456') {
  db.exec(`
    DELETE FROM nurture_logs;
    DELETE FROM messages;
    DELETE FROM bookings;
    DELETE FROM leads;
    DELETE FROM radar_opportunities;
    DELETE FROM promo_posts;
    DELETE FROM utm_clicks;
    DELETE FROM brand_settings;
  `);
  seedAllIndustriesData(baseUrl, { force: true });
}

export function seedAllIndustriesData(baseUrl = 'http://localhost:3456', { force = false } = {}) {
  ensureBrandSettingsRows();
  if (!force) {
    const existingCount = db.prepare('SELECT COUNT(*) as c FROM leads').get().c;
    if (existingCount > 0) return;
  }

  const today = getTodayVnIso();
  const tomorrow = addDaysIso(today, 1);
  const dayAfter = addDaysIso(today, 2);
  const friday = getUpcomingFridayIso(today);
  const sunday = addDaysIso(friday, 2);
  const tuesday = getUpcomingTuesdayIso(today);
  const thursday = addDaysIso(tuesday, 2);
  const nextWeekWed = addDaysIso(tuesday, 8);
  const nextWeekFri = addDaysIso(tuesday, 10);
  const now = getNowVnTimestamp();

  const insertClick = db.prepare(`
    INSERT OR IGNORE INTO utm_clicks (
      click_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content, intent_context_json, clicks_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPromo = db.prepare(`
    INSERT INTO promo_posts (
      brand_id, sku_code, platform_target, headline, body_text,
      utm_source, utm_campaign, click_id, utm_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertRadar = db.prepare(`
    INSERT INTO radar_opportunities (
      brand_id, platform, group_name, group_handle, author_name, author_handle,
      message_text, detected_sku, budget_hint, dates_hint, guests_hint,
      intent_summary, suggested_reply, click_id, utm_url, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertLead = db.prepare(`
    INSERT INTO leads (
      lead_id, chat_id, brand_id, platform, is_simulated, username, full_name, phone,
      first_click_id, flow_origin, utm_source, utm_medium, utm_campaign, utm_content,
      chat_mode, handoff_reason, stage, lead_score, bot_state, draft_json, nurture_step, last_active_at
    ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMsg = db.prepare(`
    INSERT INTO messages (lead_id, brand_id, sender_role, text, buttons_json, tag)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      ref_code, brand_id, lead_id, platform, guest_name, guest_phone,
      sku_code, sku_name, check_in_date, check_out_date, time_slot,
      nights_or_units, guests_count, unit_price_vnd, weekend_surcharge_vnd, total_amount_vnd,
      status, confirm_source, flow_origin, first_click_id,
      utm_source, utm_medium, utm_campaign, utm_content,
      previous_schedule, cancel_reason, notes, confirmed_at, checked_in_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertNurture = db.prepare(`
    INSERT INTO nurture_logs (brand_id, lead_id, trigger_type, sku_code, message_text, utm_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Helper to seed promo + UTM click
  function addPromo(brandId, skuCode, clickId, utmSource, utmCampaign, headline, bodyText, clicksCount = 12) {
    const utmUrl = `${baseUrl}/go?cid=${clickId}&brand=${brandId}&sku=${skuCode}&flow=inbound&utm_source=${utmSource}&utm_medium=ai_social_post&utm_campaign=${utmCampaign}`;
    insertClick.run(
      clickId, brandId, skuCode, 'inbound', 'telegram',
      utmSource, 'ai_social_post', utmCampaign, `sku_${skuCode}`,
      JSON.stringify({ skuCode, headline }), clicksCount
    );
    insertPromo.run(brandId, skuCode, 'Facebook / Telegram Channel', headline, bodyText, utmSource, utmCampaign, clickId, utmUrl);
    return utmUrl;
  }

  // Helper to seed radar + UTM click
  function addRadar(brandId, skuCode, clickId, groupName, groupHandle, authorName, authorHandle, msgText, budgetHint, datesHint, guestsHint, summary, reply, status = 'NEW') {
    const utmUrl = `${baseUrl}/go?cid=${clickId}&brand=${brandId}&sku=${skuCode}&flow=radar&utm_source=telegram_radar&utm_medium=community_reply&utm_campaign=radar_${brandId}`;
    insertClick.run(
      clickId, brandId, skuCode, 'radar', 'telegram',
      'telegram_radar', 'community_reply', `radar_${brandId}`, groupHandle,
      JSON.stringify({ summary, matchedSku: skuCode, budgetHint, datesHint, guestsHint, groupName }), 6
    );
    insertRadar.run(
      brandId, 'telegram', groupName, groupHandle, authorName, authorHandle,
      msgText, skuCode, budgetHint, datesHint, guestsHint, summary,
      `${reply}\n👉 ${utmUrl}`, clickId, utmUrl, status
    );
    return utmUrl;
  }

  // =========================================================================
  // 1. THE STILL SAIGON (Boutique Hotel — Deep Flagship Flow)
  // =========================================================================
  const still = getBrand('still_saigon');
  addPromo(
    'still_saigon', 'HT002', 'cid_still_p1', 'facebook_ads', 'q1_weekend_deluxe',
    'Deluxe King ngay trung tâm Quận 1 — Check-in 14h, Buffet sáng & Hồ bơi',
    '✨ Công tác hay staycation cuối tuần tại Quận 1? Phòng Deluxe King (1.650.000₫/đêm, 6 phòng) bàn làm việc rộng, cửa sổ thoáng, kèm buffet sáng & hồ bơi.\n⏰ Check-in 14:00 – Check-out 12:00 • Phụ thu cuối tuần +15%.\n📩 Bấm link giữ phòng trống trực tiếp qua Telegram trong 30 giây:',
    24
  );
  addPromo(
    'still_saigon', 'HT001', 'cid_still_p2', 'telegram_channel', 'business_stay_ht001',
    'Superior Queen chỉ 1.200.000₫/đêm — Chuẩn gu khách công tác Q1',
    '💼 Di chuyển công tác TP.HCM cần phòng yên tĩnh, Wi-Fi tốc độ cao ngay trung tâm? Superior Queen (HT001) giá niêm yết 1.200.000₫/đêm, gồm buffet sáng.\n👉 Xem lịch trống & chốt mã giữ phòng ngay:',
    18
  );
  addPromo(
    'still_saigon', 'HT005', 'cid_still_p3', 'instagram_story', 'romantic_package_dec',
    'Romantic Stay Package 2.990.000₫ — Kỷ niệm riêng tư giữa lòng Sài Gòn',
    '🥂 Trọn gói trang trí hoa tươi, rượu vang & trải nghiệm boutique riêng tư cho 2 người tại The Still Saigon (HT005 — 2.990.000₫).\n👉 Nhắn bot kiểm tra lịch trống theo ngày:',
    11
  );

  addRadar(
    'still_saigon', 'HT001', 'cid_still_r1', 'Hội Review Khách Sạn & Du Lịch Sài Gòn', '@saigon_stay_review',
    'Minh Tuấn', '@minhtuan_biz',
    'Cuối tuần tới mình bay vào Q1 công tác 2 đêm, tìm boutique hotel yên tĩnh tầm 1tr2 - 1tr5/đêm có ăn sáng sớm, ai biết chỗ nào ổn chỉ giúp?',
    1350000, `${tuesday} → ${thursday}`, 1,
    'Khách công tác 1 người tìm boutique hotel Q1 ngân sách 1,2–1,5tr/đêm có ăn sáng → khớp HT001 Superior Queen (1.200.000₫/đêm).',
    'Chào anh Tuấn, bên The Still Saigon ngay Q1 còn phòng Superior Queen (1.200.000₫/đêm) có buffet sáng & Wi-Fi công tác rất ổn ạ. Anh bấm link này Bot check ngày trống & giữ phòng luôn nhé:',
    'CONVERTED'
  );
  addRadar(
    'still_saigon', 'HT004', 'cid_still_r2', 'Cộng Đồng Du Lịch Gia Đình Việt Nam', '@giadinh_dulich',
    'Chị Phương Anh', '@phuonganh_mom',
    'Gia đình mình 4 người (2 lớn 2 bé) cuối tuần này vào HCM chơi 2 đêm, muốn tìm phòng Suite gia đình rộng tầm 3tr/đêm ngay trung tâm để tiện đi lại.',
    3200000, `${friday} → ${sunday}`, 4,
    'Gia đình 4 người cần phòng rộng trung tâm ~3tr/đêm cuối tuần → khớp HT004 Family Suite (3.200.000₫/đêm, còn 2 phòng).',
    'Chào chị Phương Anh, The Still Saigon Q1 đang còn hạng Family Suite (tối đa 4 khách, 3.200.000₫/đêm) rất phù hợp gia đình có bé nhỏ. Chị nhắn qua link dưới để kiểm tra lịch cuối tuần & chốt giữ phòng nhé:',
    'NEW'
  );
  addRadar(
    'still_saigon', 'HT003', 'cid_still_r3', 'Expat & Business Travelers Saigon', '@saigon_biz_stay',
    'David Tran', '@davidtran_sg',
    'Need a quiet City View Suite in District 1 for 2 nights next week, must issue VAT invoice for company expense. Budget around 2.5M/night.',
    2500000, `${nextWeekWed} → ${nextWeekFri}`, 1,
    'Khách công tác cần City View Suite Q1 ngân sách 2,5tr/đêm + xuất hoá đơn VAT → khớp HT003 (2.400.000₫/đêm).',
    'Hi David, The Still Saigon has City View Suite (2.400.000₫/night) with full VAT invoice support. Check live dates & book via our assistant:',
    'CONVERTED'
  );

  // Lead 1: Kịch bản 1 (Bot tự chốt) + Luồng 1 (Inbound) -> CHECKED_IN
  {
    const sku = getSku('still_saigon', 'HT002');
    const calc = calcNightsAndSurcharge(still, sku, friday, sunday);
    const leadId = 'lead_still_01';
    insertLead.run(
      leadId, 'sim_still_01', 'still_saigon', 'telegram', 'khanhlinh_sg', 'Nguyễn Khánh Linh', '0908 331 245',
      'cid_still_p1', 'inbound', 'facebook_ads', 'ai_social_post', 'q1_weekend_deluxe', 'sku_HT002',
      'BOT_AUTO', '', 'CHECKED_IN', 98, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'HT002', checkInDate: friday, checkOutDate: sunday, guestsCount: 2 }), 0, now
    );
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Mình bấm từ bài viết Deluxe King, muốn hỏi cuối tuần này (T6–CN) cho 2 người còn phòng không?', '[]', 'inbound_start');
    insertMsg.run(leadId, 'still_saigon', 'bot', `Chào Khánh Linh 👋 Em đã kiểm tra kho phòng thực tế của **The Still Saigon**:\n• Hạng phòng: **HT002 — Deluxe King** (6 phòng, còn trống **5 phòng**)\n• Nhận – Trả: **${formatDateShortVi(friday)} → ${formatDateShortVi(sunday)}** (${calc.nights} đêm cuối tuần)\n• Giá phòng: ${formatVnd(sku.price)} × ${calc.nights} + Phụ thu cuối tuần 15% (${formatVnd(calc.weekendSurchargeVnd)}) = **${formatVnd(calc.totalAmountVnd)}**\n• Bao gồm: Buffet sáng, Wi-Fi, hồ bơi (Check-in 14h / Out 12h).`, JSON.stringify([{ label: '✅ Xác nhận đặt phòng ngay', data: 'cb:confirm_booking' }]), 'quote');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Ok giữ giúp mình 1 phòng Deluxe King nhé.', '[]', 'confirm');
    insertMsg.run(leadId, 'still_saigon', 'bot', `🎉 **Đặt phòng thành công #BK-STILL-101**\nTrạng thái: **CONFIRMED** (Hệ thống kho nội bộ đã trừ tồn phòng).\nKhánh Linh đưa mã QR khi check-in tại quầy lúc 14:00 nhé!`, '[]', 'booking_confirmed');
    insertBooking.run(
      'BK-STILL-101', 'still_saigon', leadId, 'telegram', 'Nguyễn Khánh Linh', '0908 331 245',
      'HT002', sku.name, friday, sunday, '', calc.nights, 2, sku.price, calc.weekendSurchargeVnd, calc.totalAmountVnd,
      'CHECKED_IN', 'INTERNAL_ENGINE', 'inbound', 'cid_still_p1', 'facebook_ads', 'ai_social_post', 'q1_weekend_deluxe', 'sku_HT002',
      '', '', 'Nhận phòng đúng 14h, đã quét QR tại lễ tân.', now, now
    );
  }

  // Lead 2: Kịch bản 1 (Bot tự chốt) + Luồng 2 (Radar) -> CONFIRMED
  {
    const sku = getSku('still_saigon', 'HT001');
    const calc = calcNightsAndSurcharge(still, sku, tuesday, thursday);
    const leadId = 'lead_still_02';
    insertLead.run(
      leadId, 'sim_still_02', 'still_saigon', 'telegram', 'minhtuan_biz', 'Trần Minh Tuấn', '0912 778 902',
      'cid_still_r1', 'radar', 'telegram_radar', 'community_reply', 'radar_still_saigon', '@saigon_stay_review',
      'BOT_AUTO', '', 'CONFIRMED', 92, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'HT001', checkInDate: tuesday, checkOutDate: thursday, guestsCount: 1 }), 0, now
    );
    insertMsg.run(leadId, 'still_saigon', 'system', '📡 Nguồn Radar: Khách vừa hỏi tìm boutique hotel Q1 ngân sách 1,2–1,5tr/đêm trong @saigon_stay_review.', '[]', 'radar_context');
    insertMsg.run(leadId, 'still_saigon', 'bot', `Chào anh Minh Tuấn 👋 Em thấy anh đang tìm khách sạn boutique khu Q1 ngân sách 1,2–1,5tr/đêm cho chuyến công tác. Bên em gợi ý ngay **HT001 — Superior Queen** (${formatVnd(sku.price)}/đêm, gồm buffet sáng, Wi-Fi tốc độ cao).\nHiện ngày **${formatDateShortVi(tuesday)} → ${formatDateShortVi(thursday)}** đang trống **7/8 phòng**. Tổng ${calc.nights} đêm ngày thường (không phụ thu): **${formatVnd(calc.totalAmountVnd)}**.`, '[]', 'radar_greet');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Đúng nhu cầu luôn, chốt cho anh 1 phòng Superior Queen 2 đêm này.', '[]', 'confirm');
    insertMsg.run(leadId, 'still_saigon', 'bot', `✅ **Đã chốt phòng #BK-STILL-102** (CONFIRMED • Đã trừ tồn kho ${formatDateShortVi(tuesday)}–${formatDateShortVi(thursday)}). Anh có thể Dời lịch hoặc Huỷ trực tiếp ngay trong khung chat nếu lịch bay thay đổi.`, '[]', 'booking_confirmed');
    insertBooking.run(
      'BK-STILL-102', 'still_saigon', leadId, 'telegram', 'Trần Minh Tuấn', '0912 778 902',
      'HT001', sku.name, tuesday, thursday, '', calc.nights, 1, sku.price, calc.weekendSurchargeVnd, calc.totalAmountVnd,
      'CONFIRMED', 'INTERNAL_ENGINE', 'radar', 'cid_still_r1', 'telegram_radar', 'community_reply', 'radar_still_saigon', '@saigon_stay_review',
      '', '', 'Khách công tác từ Radar cộng đồng, chọn tầng yên tĩnh.', now, ''
    );
  }

  // Lead 3: Kịch bản 2 (Nhân viên chat 1-1 từ đầu) + Zalo OA Simulator -> CONFIRMED
  {
    const sku = getSku('still_saigon', 'HT004');
    const calc = calcNightsAndSurcharge(still, sku, tomorrow, dayAfter);
    const leadId = 'lead_still_03';
    insertLead.run(
      leadId, 'sim_still_03', 'still_saigon', 'zalo', 'hanh_nguyen_fam', 'Lê Hạnh Nguyên (Zalo)', '0938 665 112',
      'cid_still_p1', 'inbound', 'zalo_oa', 'direct_chat', 'family_stay_q1', 'zalo_oa_still',
      'STAFF_1ON1', 'Khách chọn chat 1-1 trực tiếp với Lễ tân về gói gia đình 4 người', 'CONFIRMED', 94, 'STAFF_HANDLING',
      JSON.stringify({ skuCode: 'HT004', checkInDate: tomorrow, checkOutDate: dayAfter, guestsCount: 4 }), 0, now
    );
    insertMsg.run(leadId, 'still_saigon', 'system', '👩‍💼 Kịch bản 2: Hội thoại bắt đầu trực tiếp ở chế độ Nhân viên 1-1 (Zalo OA Simulator).', '[]', 'mode_staff');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Chào bạn, nhà mình 4 người (2 bé nhỏ) cần đặt Family Suite nhận phòng ngày mai, có hỗ trợ nôi em bé không?', '[]', 'customer_msg');
    insertMsg.run(leadId, 'still_saigon', 'staff', 'Dạ chào chị Hạnh Nguyên, em là Thảo — Lễ tân The Still Saigon ạ. Hạng **HT004 Family Suite** ngày mai còn **2 phòng** trống, bên em chuẩn bị miễn phí nôi em bé & giữ chỗ ăn sáng cho cả nhà mình luôn ạ!', '[]', 'staff_reply');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Tuyệt vời quá, đặt giúp chị 1 đêm ngày mai luôn nhé.', '[]', 'customer_msg');
    insertMsg.run(leadId, 'still_saigon', 'staff', `Dạ em đã tạo & xác nhận mã đặt phòng **#BK-STILL-103** (${formatVnd(calc.totalAmountVnd)}) cho gia đình mình rồi ạ. Chị lưu thẻ QR để check-in nhanh lúc 14h ngày mai nhé!`, '[]', 'staff_booking');
    insertBooking.run(
      'BK-STILL-103', 'still_saigon', leadId, 'zalo', 'Lê Hạnh Nguyên (Zalo)', '0938 665 112',
      'HT004', sku.name, tomorrow, dayAfter, '', calc.nights, 4, sku.price, calc.weekendSurchargeVnd, calc.totalAmountVnd,
      'CONFIRMED', 'STAFF_1ON1', 'inbound', 'cid_still_p1', 'zalo_oa', 'direct_chat', 'family_stay_q1', 'zalo_oa_still',
      '', '', 'Chuẩn bị thêm nôi em bé trong phòng Family Suite.', now, ''
    );
  }

  // Lead 4: Kịch bản 3 (Bot tư vấn -> Chuyển Nhân viên 1-1 + Dời lịch RESCHEDULED)
  {
    const sku = getSku('still_saigon', 'HT003');
    const calc = calcNightsAndSurcharge(still, sku, nextWeekWed, nextWeekFri);
    const oldStart = tomorrow;
    const oldEnd = addDaysIso(tomorrow, 2);
    const leadId = 'lead_still_04';
    insertLead.run(
      leadId, 'sim_still_04', 'still_saigon', 'telegram', 'davidtran_sg', 'David Tran', '0909 441 880',
      'cid_still_r3', 'radar', 'telegram_radar', 'community_reply', 'radar_still_saigon', '@saigon_biz_stay',
      'BOT_TO_STAFF', 'Khách yêu cầu xuất hoá đơn VAT công ty & dời lịch nhận phòng', 'RESCHEDULED', 90, 'STAFF_HANDLING',
      JSON.stringify({ skuCode: 'HT003', checkInDate: nextWeekWed, checkOutDate: nextWeekFri, guestsCount: 1 }), 0, now
    );
    insertMsg.run(leadId, 'still_saigon', 'bot', `Xin chào David 👋 Em đã giữ giúp anh phòng **HT003 — City View Suite** (${formatDateShortVi(oldStart)} → ${formatDateShortVi(oldEnd)}) mã **#BK-STILL-104**.`, '[]', 'bot_booked');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Chuyến bay của anh bị dời sang tuần sau, với lại anh cần gặp nhân viên lấy thông tin xuất hoá đơn VAT công ty.', '[]', 'handoff_req');
    insertMsg.run(leadId, 'still_saigon', 'system', '🔄 Kịch bản 3: Bot tự động tạm dừng & chuyển hội thoại sang Nhân viên 1-1.', '[]', 'handoff');
    insertMsg.run(leadId, 'still_saigon', 'staff', `Chào anh David, em là Nam bên bộ phận Sales. Em đã ghi nhận MST công ty để xuất VAT và chuyển lịch mã **#BK-STILL-104** sang **${formatDateShortVi(nextWeekWed)} → ${formatDateShortVi(nextWeekFri)}** (trạng thái **RESCHEDULED**, tự động hoàn trả tồn kho ngày cũ).`, '[]', 'staff_reschedule');
    insertBooking.run(
      'BK-STILL-104', 'still_saigon', leadId, 'telegram', 'David Tran', '0909 441 880',
      'HT003', sku.name, nextWeekWed, nextWeekFri, '', calc.nights, 1, sku.price, calc.weekendSurchargeVnd, calc.totalAmountVnd,
      'RESCHEDULED', 'STAFF_1ON1', 'radar', 'cid_still_r3', 'telegram_radar', 'community_reply', 'radar_still_saigon', '@saigon_biz_stay',
      `${formatDateShortVi(oldStart)} → ${formatDateShortVi(oldEnd)}`, '', 'Khách dời lịch bay + xuất hoá đơn VAT công ty.', now, ''
    );
  }

  // Lead 5: Case Huỷ đặt phòng (CANCELLED) trên WhatsApp Simulator
  {
    const sku = getSku('still_saigon', 'HT001');
    const calc = calcNightsAndSurcharge(still, sku, tomorrow, dayAfter);
    const leadId = 'lead_still_05';
    insertLead.run(
      leadId, 'sim_still_05', 'still_saigon', 'whatsapp', 'alex_miller_wa', 'Alex Miller (WhatsApp)', '+84 919 552 009',
      'cid_still_p2', 'inbound', 'google_maps', 'organic_profile', 'saigon_walkin', 'wa_btn',
      'BOT_AUTO', '', 'CANCELLED', 60, 'IDLE',
      JSON.stringify({ skuCode: 'HT001', checkInDate: tomorrow, checkOutDate: dayAfter, guestsCount: 1 }), 0, now
    );
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Book 1 night Superior Queen tomorrow, please.', '[]', 'wa_in');
    insertMsg.run(leadId, 'still_saigon', 'bot', `Confirmed #BK-STILL-105: Superior Queen (${formatDateShortVi(tomorrow)} → ${formatDateShortVi(dayAfter)}) — ${formatVnd(calc.totalAmountVnd)}.`, '[]', 'wa_confirm');
    insertMsg.run(leadId, 'still_saigon', 'customer', 'Sorry, my flight got cancelled. Please cancel booking #BK-STILL-105.', '[]', 'wa_cancel');
    insertMsg.run(leadId, 'still_saigon', 'bot', '❌ Đã huỷ đặt phòng #BK-STILL-105 và hoàn trả 1 phòng HT001 vào kho trống. Số liệu doanh thu UTM đã tự động loại trừ đơn huỷ.', '[]', 'wa_cancelled');
    insertBooking.run(
      'BK-STILL-105', 'still_saigon', leadId, 'whatsapp', 'Alex Miller (WhatsApp)', '+84 919 552 009',
      'HT001', sku.name, tomorrow, dayAfter, '', calc.nights, 1, sku.price, calc.weekendSurchargeVnd, calc.totalAmountVnd,
      'CANCELLED', 'INTERNAL_ENGINE', 'inbound', 'cid_still_p2', 'google_maps', 'organic_profile', 'saigon_walkin', 'wa_btn',
      '', 'Khách hoãn chuyến bay nên chủ động huỷ trước giờ nhận phòng', 'Đã hoàn 1 phòng HT001 về kho.', now, ''
    );
  }

  // Lead 6 & 7: Luồng 3 — Khách đang phân vân (HESITATING) để Demo "Tua nhanh gửi chăm sóc" & "Giới thiệu gói dịch vụ"
  {
    const lead6 = 'lead_still_06';
    insertLead.run(
      lead6, 'sim_still_06', 'still_saigon', 'telegram', 'hoangnam_94', 'Phạm Hoàng Nam', '0977 204 519',
      'cid_still_p1', 'inbound', 'facebook_ads', 'ai_social_post', 'q1_weekend_deluxe', 'sku_HT002',
      'BOT_AUTO', '', 'HESITATING', 58, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'HT002', checkInDate: friday, checkOutDate: sunday, guestsCount: 2 }), 0, now
    );
    insertMsg.run(lead6, 'still_saigon', 'customer', 'Phòng Deluxe King cuối tuần này tính phụ thu 15% tổng cộng bao nhiêu vậy shop?', '[]', 'inquiry');
    insertMsg.run(lead6, 'still_saigon', 'bot', `Dạ tổng 2 đêm cuối tuần (${formatDateShortVi(friday)} → ${formatDateShortVi(sunday)}) hạng **HT002 Deluxe King** là **3.795.000₫** (đã gồm buffet sáng & +15% cuối tuần). Hiện còn **5 phòng** trống, anh có muốn giữ phòng ngay không ạ?`, JSON.stringify([{ label: '✅ Xác nhận giữ phòng', data: 'cb:confirm_booking' }]), 'quote_sent');
    insertMsg.run(lead6, 'still_saigon', 'system', '⏳ Khách xem báo giá xong chưa bấm chốt — Hệ thống xếp vào tệp "Đang phân vân" (Luồng 3).', '[]', 'hesitating_flag');
    insertNurture.run('still_saigon', lead6, 'AUTO_QUEUED', 'HT002', 'Đang chờ kích hoạt mốc +30p nhắc giữ phòng Deluxe King cuối tuần.', '');

    const lead7 = 'lead_still_07';
    insertLead.run(
      lead7, 'sim_still_07', 'still_saigon', 'zalo', 'thuytrang_le', 'Lê Thuỳ Trang (Zalo)', '0903 881 742',
      'cid_still_p3', 'inbound', 'instagram_story', 'ai_social_post', 'romantic_package_dec', 'sku_HT005',
      'BOT_AUTO', '', 'HESITATING', 52, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'HT005', checkInDate: friday, checkOutDate: addDaysIso(friday, 1), guestsCount: 2 }), 1, now
    );
    insertMsg.run(lead7, 'still_saigon', 'customer', 'Gói Romantic Stay 2.990k có sẵn trang trí hoa & rượu vang chưa bạn? Mình đang cân nhắc kỷ niệm 2 năm.', '[]', 'inquiry');
    insertMsg.run(lead7, 'still_saigon', 'bot', 'Dạ gói **HT005 Romantic Stay Package (2.990.000₫)** đã bao gồm sẵn trang trí hoa tươi, rượu vang & ưu đãi trả phòng trễ ạ. Chị muốn em giữ lịch cuối tuần này không ạ?', '[]', 'quote_sent');
  }

  // =========================================================================
  // 2. THE PALM RETREAT (Resort & Experience — Phú Quốc)
  // =========================================================================
  const palm = getBrand('palm_retreat');
  addPromo(
    'palm_retreat', 'RS003', 'cid_palm_p1', 'tiktok_ads', 'pq_honeymoon_3n2d',
    'Honeymoon Escape 3N2Đ Phú Quốc trọn gói 12.900.000₫ — Villa & Bữa tối hoàng hôn',
    '🌴 Nghỉ dưỡng 3N2Đ tại The Palm Retreat Phú Quốc (RS003 — 12.900.000₫): Private Pool Villa + trang trí honeymoon + bữa tối lãng mạn.\n👉 Đặt lịch & nâng cấp Floating Breakfast ngay trong Telegram:',
    19
  );
  addPromo(
    'palm_retreat', 'RS002', 'cid_palm_p2', 'facebook_ads', 'pq_pool_villa',
    'Private Pool Villa Phú Quốc — 5.900.000₫/đêm cho gia đình & nhóm bạn',
    '🏖️ Biệt thự hồ bơi riêng sát biển Phú Quốc (RS002 — 5.900.000₫/đêm, tối đa 4 khách).\n👉 Xem lịch trống & nhận tư vấn gói Sunset Dining:',
    14
  );
  addRadar(
    'palm_retreat', 'RS003', 'cid_palm_r1', 'Review Du Lịch Phú Quốc Tự Túc', '@pq_review_group',
    'Tuấn Kiệt & Vy', '@kietvy_honeymoon',
    'Tháng này tụi mình đi trăng mật Phú Quốc 3 ngày 2 đêm, tìm resort có villa hồ bơi riêng + bữa tối trên biển tầm 12-13 triệu trọn gói.',
    12900000, `${friday} → ${sunday}`, 2,
    'Cặp đôi tìm gói Honeymoon 3N2Đ có Villa + ăn tối ~13tr → khớp RS003 Honeymoon Escape (12.900.000₫).',
    'Chào bạn, The Palm Retreat Phú Quốc có gói RS003 Honeymoon Escape đúng 3N2Đ giá 12.900.000₫ gồm Villa hồ bơi riêng & Sunset Dining ạ. Bạn xem lịch trống tại đây nhé:',
    'NEW'
  );

  {
    const rs003 = getSku('palm_retreat', 'RS003');
    const l1 = 'lead_palm_01';
    insertLead.run(
      l1, 'sim_palm_01', 'palm_retreat', 'telegram', 'quocbao_pq', 'Ngô Quốc Bảo', '0907 514 822',
      'cid_palm_p1', 'inbound', 'tiktok_ads', 'ai_social_post', 'pq_honeymoon_3n2d', 'sku_RS003',
      'BOT_AUTO', '', 'CONFIRMED', 92, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'RS003', checkInDate: friday, checkOutDate: sunday, guestsCount: 2 }), 0, now
    );
    insertMsg.run(l1, 'palm_retreat', 'customer', 'Mình đặt gói Honeymoon Escape 3N2Đ + thêm Floating Breakfast buổi sáng thứ 7 nhé.', '[]', 'inquiry');
    insertMsg.run(l1, 'palm_retreat', 'bot', '🎉 Đã xác nhận gói **RS003 — Honeymoon Escape 3N2Đ** (12.900.000₫) + ghi chú upsell **Floating Breakfast (650.000₫)**. Mã đặt chỗ **#BK-PALM-201**!', '[]', 'booking_confirmed');
    insertBooking.run(
      'BK-PALM-201', 'palm_retreat', l1, 'telegram', 'Ngô Quốc Bảo', '0907 514 822',
      'RS003', rs003.name, friday, sunday, '', 2, 2, rs003.price, 0, 12900000,
      'CONFIRMED', 'INTERNAL_ENGINE', 'inbound', 'cid_palm_p1', 'tiktok_ads', 'ai_social_post', 'pq_honeymoon_3n2d', 'sku_RS003',
      '', '', 'Kèm yêu cầu thêm Floating Breakfast 650.000₫ tại quầy.', now, ''
    );

    const rs002 = getSku('palm_retreat', 'RS002');
    const calc2 = calcNightsAndSurcharge(palm, rs002, tuesday, thursday);
    const l2 = 'lead_palm_02';
    insertLead.run(
      l2, 'sim_palm_02', 'palm_retreat', 'zalo', 'thanhha_fam', 'Võ Thanh Hà (Zalo)', '0918 902 311',
      'cid_palm_p2', 'inbound', 'facebook_ads', 'ai_social_post', 'pq_pool_villa', 'sku_RS002',
      'BOT_TO_STAFF', 'Khách hỏi thêm xe đưa đón sân bay & set Sunset Dining cho 4 người', 'RESCHEDULED', 86, 'STAFF_HANDLING',
      JSON.stringify({ skuCode: 'RS002', checkInDate: tuesday, checkOutDate: thursday, guestsCount: 4 }), 0, now
    );
    insertMsg.run(l2, 'palm_retreat', 'customer', 'Nhóm 4 người bên mình đổi lịch bay sang thứ 3 tuần tới, bạn cập nhật giúp lịch Villa nhé.', '[]', 'reschedule');
    insertMsg.run(l2, 'palm_retreat', 'staff', `Dạ em đã dời lịch **#BK-PALM-202** sang **${formatDateShortVi(tuesday)} → ${formatDateShortVi(thursday)}** và sắp xếp xe đón sân bay Phú Quốc cho 4 khách rồi ạ.`, '[]', 'staff_reply');
    insertBooking.run(
      'BK-PALM-202', 'palm_retreat', l2, 'zalo', 'Võ Thanh Hà (Zalo)', '0918 902 311',
      'RS002', rs002.name, tuesday, thursday, '', calc2.nights, 4, rs002.price, 0, calc2.totalAmountVnd,
      'RESCHEDULED', 'STAFF_1ON1', 'inbound', 'cid_palm_p2', 'facebook_ads', 'ai_social_post', 'pq_pool_villa', 'sku_RS002',
      `${formatDateShortVi(tomorrow)} → ${formatDateShortVi(addDaysIso(tomorrow, 2))}`, '', 'Đặt thêm Sunset Dining cho 4 khách.', now, ''
    );

    const l3 = 'lead_palm_03';
    insertLead.run(
      l3, 'sim_palm_03', 'palm_retreat', 'telegram', 'ducthinh_pq', 'Đỗ Đức Thịnh', '0904 118 290',
      'cid_palm_p2', 'inbound', 'facebook_ads', 'ai_social_post', 'pq_pool_villa', 'sku_RS001',
      'BOT_AUTO', '', 'HESITATING', 50, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'RS001', checkInDate: friday, checkOutDate: sunday, guestsCount: 2 }), 0, now
    );
    insertMsg.run(l3, 'palm_retreat', 'customer', 'Ocean View Room cuối tuần còn không bạn? Mình đang so sánh thêm lịch bay.', '[]', 'inquiry');
    insertMsg.run(l3, 'palm_retreat', 'bot', 'Dạ hạng **RS001 Ocean View Room (2.500.000₫/đêm)** hiện còn phòng cuối tuần ạ. Anh cần giữ phòng tạm không ạ?', '[]', 'quote');
  }

  // =========================================================================
  // 3. SEREIN WELLNESS STUDIO (Spa — Beauty & Wellness)
  // =========================================================================
  addPromo(
    'serein_spa', 'SP003', 'cid_spa_p1', 'instagram_ads', 'serein_aroma_90m',
    'Aromatherapy Massage 90 phút — 790.000₫ | Xả stress văn phòng sau giờ làm',
    '🌿 Liệu trình Aromatherapy Massage 90 phút (790.000₫) kết hợp tinh dầu thiên nhiên & phòng trị liệu riêng tại Q3.\n⏰ Khung giờ trống hôm nay: 14:00, 16:00, 18:00, 19:30.\n👉 Chọn khung giờ & giữ chỗ 1 chạm:',
    22
  );
  addPromo(
    'serein_spa', 'SP006', 'cid_spa_p2', 'zalo_broadcast', 'serein_vip_5sessions',
    'Wellness Membership 5 buổi chỉ 3.500.000₫ — Chăm da & massage định kỳ',
    '✨ Thẻ hội viên 5 buổi (SP006 — 3.500.000₫, chỉ 700k/buổi) áp dụng linh hoạt cho Facial & Massage.\n👉 Nhắn bot để nhận tư vấn lộ trình phù hợp:',
    15
  );
  addRadar(
    'serein_spa', 'SP004', 'cid_spa_r1', 'Chị Em Văn Phòng Quận 1 - Quận 3', '@office_ladies_q3',
    'Ngọc Mai', '@ngocmai_hr',
    'Chiều nay tan làm 18h muốn tìm spa khu Q3 làm gội đầu dưỡng sinh + vai gáy tầm 45 phút cho đỡ đau đầu, chỗ nào nhận đặt lịch nhanh không ạ?',
    400000, today, 1,
    'Nhân viên văn phòng tìm gói vai gáy 45p khung 18:00 khu Q3 → khớp SP004 Head & Shoulder Therapy (390.000₫).',
    'Chào chị Ngọc Mai, Serein Wellness Studio Q3 có gói SP004 Head & Shoulder Therapy 45 phút (390.000₫) đang còn slot 18:00 hôm nay đó ạ. Chị bấm link giữ lịch ngay nhé:',
    'CONVERTED'
  );

  {
    const sp003 = getSku('serein_spa', 'SP003');
    const l1 = 'lead_spa_01';
    insertLead.run(
      l1, 'sim_spa_01', 'serein_spa', 'telegram', 'minhthu_q3', 'Trần Minh Thư', '0906 234 771',
      'cid_spa_p1', 'inbound', 'instagram_ads', 'ai_social_post', 'serein_aroma_90m', 'sku_SP003',
      'BOT_AUTO', '', 'CHECKED_IN', 96, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'SP003', checkInDate: today, timeSlot: '18:00', guestsCount: 1 }), 0, now
    );
    insertMsg.run(l1, 'serein_spa', 'customer', 'Đặt lịch Aromatherapy Massage 90 phút khung 18:00 hôm nay nhé.', '[]', 'slot');
    insertMsg.run(l1, 'serein_spa', 'bot', '🎉 Đã giữ khung **18:00 hôm nay** cho **SP003 — Aromatherapy Massage (790.000₫)** — Mã **#BK-SPA-301**.', '[]', 'confirmed');
    insertBooking.run(
      'BK-SPA-301', 'serein_spa', l1, 'telegram', 'Trần Minh Thư', '0906 234 771',
      'SP003', sp003.name, today, '', '18:00', 1, 1, sp003.price, 0, sp003.price,
      'CHECKED_IN', 'INTERNAL_ENGINE', 'inbound', 'cid_spa_p1', 'instagram_ads', 'ai_social_post', 'serein_aroma_90m', 'sku_SP003',
      '', '', 'Đã check-in quầy lúc 17:50.', now, now
    );

    const sp004 = getSku('serein_spa', 'SP004');
    const l2 = 'lead_spa_02';
    insertLead.run(
      l2, 'sim_spa_02', 'serein_spa', 'telegram', 'ngocmai_hr', 'Ngọc Mai', '0914 662 108',
      'cid_spa_r1', 'radar', 'telegram_radar', 'community_reply', 'radar_serein_spa', '@office_ladies_q3',
      'BOT_AUTO', '', 'CONFIRMED', 90, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'SP004', checkInDate: today, timeSlot: '18:00', guestsCount: 1 }), 0, now
    );
    insertMsg.run(l2, 'serein_spa', 'bot', 'Chào Ngọc Mai 👋 Em thấy chị đang tìm liệu trình cổ vai gáy 45p lúc 18:00. Slot 18:00 gói **SP004 (390.000₫)** đã sẵn sàng — Mã **#BK-SPA-302**!', '[]', 'radar_booked');
    insertBooking.run(
      'BK-SPA-302', 'serein_spa', l2, 'telegram', 'Ngọc Mai', '0914 662 108',
      'SP004', sp004.name, today, '', '18:00', 1, 1, sp004.price, 0, sp004.price,
      'CONFIRMED', 'INTERNAL_ENGINE', 'radar', 'cid_spa_r1', 'telegram_radar', 'community_reply', 'radar_serein_spa', '@office_ladies_q3',
      '', '', 'Lead từ group Chị Em Văn Phòng Q1-Q3.', now, ''
    );

    const l3 = 'lead_spa_03';
    insertLead.run(
      l3, 'sim_spa_03', 'serein_spa', 'zalo', 'lanphuong_q1', 'Vũ Lan Phương (Zalo)', '0988 331 004',
      'cid_spa_p2', 'inbound', 'zalo_broadcast', 'ai_social_post', 'serein_vip_5sessions', 'sku_SP006',
      'BOT_AUTO', '', 'HESITATING', 54, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'SP006', checkInDate: tomorrow, timeSlot: '14:00', guestsCount: 1 }), 0, now
    );
    insertMsg.run(l3, 'serein_spa', 'customer', 'Thẻ Wellness Membership 5 buổi 3,5tr có chia sẻ cho bạn đi cùng được không em?', '[]', 'inquiry');
    insertMsg.run(l3, 'serein_spa', 'bot', 'Dạ gói **SP006 Wellness Membership (3.500.000₫ / 5 buổi)** áp dụng chăm sóc chuyên sâu cá nhân hoặc đổi lịch rất linh hoạt ạ. Chị muốn đặt buổi trải nghiệm đầu tiên chiều mai lúc 14:00 không ạ?', '[]', 'quote');
  }

  // =========================================================================
  // 4. NOVA HABITAT REALTY (Bất động sản — Residential Sales)
  // =========================================================================
  addPromo(
    'nova_realty', 'RE002', 'cid_re_p1', 'facebook_lead', 'q7_2pn_sodo',
    'Căn hộ 2PN Quận 7 (75m²) — 5,1 tỷ | Sổ hồng sẵn, đặt lịch xem nhà 1-1',
    '🏡 Căn góc 2PN Quận 7 (75m² — 5,1 tỷ, full nội thất cao cấp). Chuyên viên 1-1 hỗ trợ xem nhà thực tế & bảng tính trả góp ngân hàng.\n👉 Đặt lịch hẹn xem nhà riêng:',
    16
  );
  addPromo(
    'nova_realty', 'RE003', 'cid_re_p2', 'telegram_vip', 'thaodien_3pn',
    'Căn hộ 3PN Thảo Điền (110m²) — 8,9 tỷ | View sông, gần Metro',
    '✨ Không gian sống đẳng cấp cho gia đình tại Thảo Điền (RE003 — 110m², 8,9 tỷ).\n👉 Đăng ký khung giờ xem nhà mẫu cùng chuyên viên:',
    9
  );
  addRadar(
    'nova_realty', 'RE002', 'cid_re_r1', 'Hội Mua Bán Căn Hộ Quận 7 & Nam Sài Gòn', '@canho_q7_group',
    'Anh Hoàng Hải', '@hoanghai_inv',
    'Vợ chồng mình đang tìm căn hộ 2PN khu Quận 7 tầm 5 tỷ đổ lại, ưu tiên có sẵn sổ hồng để dọn vào ở trước Tết.',
    5100000000, tomorrow, 2,
    'Gia đình tìm mua 2PN Quận 7 tầm 5 tỷ có sổ hồng → khớp RE002 (75m² • 5,1 tỷ).',
    'Chào anh Hải, bên Nova Habitat Realty có căn góc 2PN Quận 7 diện tích 75m² giá 5,1 tỷ sổ hồng sẵn sàng, đúng tiêu chí gia đình mình ạ. Anh đặt lịch xem nhà 1-1 tại đây nhé:',
    'NEW'
  );

  {
    const re002 = getSku('nova_realty', 'RE002');
    const l1 = 'lead_re_01';
    insertLead.run(
      l1, 'sim_re_01', 'nova_realty', 'telegram', 'quanganh_buy', 'Trịnh Quang Anh', '0902 889 123',
      'cid_re_p1', 'inbound', 'facebook_lead', 'ai_social_post', 'q7_2pn_sodo', 'sku_RE002',
      'BOT_TO_STAFF', 'BĐS yêu cầu chuyên viên xác nhận lịch hẹn & mang bảng tính vay ngân hàng', 'CONFIRMED', 91, 'STAFF_HANDLING',
      JSON.stringify({ skuCode: 'RE002', checkInDate: tomorrow, timeSlot: '10:30', guestsCount: 2 }), 0, now
    );
    insertMsg.run(l1, 'nova_realty', 'customer', 'Mình muốn xem căn 2PN Quận 7 (RE002) lúc 10:30 sáng mai cùng vợ.', '[]', 'viewing');
    insertMsg.run(l1, 'nova_realty', 'bot', '📋 Đã ghi nhận yêu cầu xem nhà **RE002 (5,1 tỷ)** lúc 10:30 ngày mai. Đang chuyển chuyên viên xác nhận lịch dẫn xem thực tế.', '[]', 'pending');
    insertMsg.run(l1, 'nova_realty', 'staff', 'Chào anh Quang Anh, em là Huy — Chuyên viên Nova Habitat. Em đã duyệt & xác nhận lịch **#BK-NOVA-401** đón anh chị lúc **10:30 ngày mai** tại sảnh toà nhà ạ.', '[]', 'staff_approve');
    insertBooking.run(
      'BK-NOVA-401', 'nova_realty', l1, 'telegram', 'Trịnh Quang Anh', '0902 889 123',
      'RE002', re002.name, tomorrow, '', '10:30', 1, 2, re002.price, 0, re002.price,
      'CONFIRMED', 'STAFF_1ON1', 'inbound', 'cid_re_p1', 'facebook_lead', 'ai_social_post', 'q7_2pn_sodo', 'sku_RE002',
      '', '', 'Chuyên viên Huy đã duyệt lịch xem nhà 1-1.', now, ''
    );

    const re003 = getSku('nova_realty', 'RE003');
    const l2 = 'lead_re_02';
    insertLead.run(
      l2, 'sim_re_02', 'nova_realty', 'whatsapp', 'kevin_pham', 'Kevin Phạm (WhatsApp)', '+84 933 710 455',
      'cid_re_p2', 'inbound', 'telegram_vip', 'ai_social_post', 'thaodien_3pn', 'sku_RE003',
      'BOT_TO_STAFF', 'Chờ chuyên viên chốt lịch xem căn 3PN Thảo Điền', 'PENDING_APPROVAL', 78, 'AWAIT_STAFF',
      JSON.stringify({ skuCode: 'RE003', checkInDate: dayAfter, timeSlot: '14:00', guestsCount: 2 }), 0, now
    );
    insertMsg.run(l2, 'nova_realty', 'customer', 'Arrange a viewing for 3BR Thao Dien (RE003) at 14:00 in two days.', '[]', 'viewing');
    insertMsg.run(l2, 'nova_realty', 'bot', `⏳ Yêu cầu lịch xem **RE003 — ${re003.name}** (${formatDateShortVi(dayAfter)} • 14:00) mã **#BK-NOVA-402** đang ở trạng thái **CHỜ NHÂN VIÊN DUYỆT** (không tự chốt khi chưa xác nhận chuyên viên dẫn xem).`, '[]', 'pending_staff');
    insertBooking.run(
      'BK-NOVA-402', 'nova_realty', l2, 'whatsapp', 'Kevin Phạm (WhatsApp)', '+84 933 710 455',
      'RE003', re003.name, dayAfter, '', '14:00', 1, 2, re003.price, 0, re003.price,
      'PENDING_STAFF', 'AWAITING_STAFF', 'inbound', 'cid_re_p2', 'telegram_vip', 'ai_social_post', 'thaodien_3pn', 'sku_RE003',
      '', '', 'Chờ chuyên viên khu Thảo Điền xác nhận khung giờ 14:00.', '', ''
    );

    const l3 = 'lead_re_03';
    insertLead.run(
      l3, 'sim_re_03', 'nova_realty', 'zalo', 'myduyen_inv', 'Nguyễn Mỹ Duyên (Zalo)', '0911 220 981',
      'cid_re_p1', 'inbound', 'facebook_lead', 'ai_social_post', 'q7_2pn_sodo', 'sku_RE001',
      'BOT_AUTO', '', 'HESITATING', 48, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'RE001', checkInDate: friday, timeSlot: '09:00', guestsCount: 1 }), 0, now
    );
    insertMsg.run(l3, 'nova_realty', 'customer', 'Căn 1PN Quận 4 giá 3,2 tỷ trả trước 30% thì mỗi tháng góp khoảng bao nhiêu bạn?', '[]', 'inquiry');
    insertMsg.run(l3, 'nova_realty', 'bot', 'Dạ căn **RE001 (48m² Quận 4 — 3,2 tỷ)** thanh toán 30% tương đương ~960 triệu ạ. Chị có muốn đặt lịch 09:00 thứ 6 xem thực tế và nhận bảng tính ngân hàng chi tiết không ạ?', '[]', 'quote');
  }

  // =========================================================================
  // 5. URBAN SPACE LEASING (Bất động sản — Rental & Commercial)
  // =========================================================================
  addPromo(
    'urban_leasing', 'RT003', 'cid_lease_p1', 'linkedin_ads', 'sme_office_80m2',
    'Private Office 80m² — 32 triệu/tháng | Cho startup & SME 12–16 nhân sự',
    '🏢 Văn phòng riêng 80m² (RT003 — 32 triệu/tháng) sẵn máy lạnh, PCCC, xuất VAT đầy đủ. Đặt lịch khảo sát mặt bằng trong ngày.\n👉 Book lịch khảo sát cùng quản lý toà nhà:',
    14
  );
  addPromo(
    'urban_leasing', 'RT004', 'cid_lease_p2', 'zalo_ads', 'retail_shopfront_120m2',
    'Retail Shopfront 120m² — 45 triệu/tháng | Mặt tiền 6m sầm uất cho F&B / Showroom',
    '🏪 Mặt bằng kinh doanh 120m² (RT004 — 45 triệu/tháng), vỉa hè rộng, phù hợp showroom, cà phê hoặc spa.\n👉 Hẹn giờ xem mặt bằng trực tiếp:',
    10
  );
  addRadar(
    'urban_leasing', 'RT003', 'cid_lease_r1', 'Cộng Đồng Startup & SME Thuê Văn Phòng HCM', '@startup_office_hcm',
    'Anh Trung Kiên', '@trungkien_cto',
    'Team tech bên mình 14 người đang cần tìm văn phòng riêng tầm 70-90m² khu trung tâm, ngân sách quanh 30-35 triệu/tháng, cần xuất VAT và vào làm ngay đầu tháng.',
    32000000, tomorrow, 3,
    'Startup 14 người tìm văn phòng riêng 80m² ~32tr/tháng + xuất VAT → khớp RT003 Private Office (32 triệu/tháng).',
    'Chào anh Trung Kiên, Urban Space Leasing đang trống sàn văn phòng riêng RT003 (80m², đúng 32 triệu/tháng, đủ PCCC & VAT). Anh đặt lịch khảo sát trực tiếp qua link dưới nhé:',
    'NEW'
  );

  {
    const rt003 = getSku('urban_leasing', 'RT003');
    const l1 = 'lead_lease_01';
    insertLead.run(
      l1, 'sim_lease_01', 'urban_leasing', 'telegram', 'hoangvu_ceo', 'Phan Hoàng Vũ', '0901 992 330',
      'cid_lease_p1', 'inbound', 'linkedin_ads', 'ai_social_post', 'sme_office_80m2', 'sku_RT003',
      'STAFF_1ON1', 'Khách thuê văn phòng hỏi điều khoản đặt cọc & thời gian miễn phí fit-out', 'CHECKED_IN', 95, 'BOOKED_DONE',
      JSON.stringify({ skuCode: 'RT003', checkInDate: today, timeSlot: '14:30', guestsCount: 3 }), 0, now
    );
    insertMsg.run(l1, 'urban_leasing', 'customer', 'Chiều nay 14:30 team mình qua xem văn phòng 80m² (RT003) nhé, có được miễn phí 15 ngày setup không?', '[]', 'inquiry');
    insertMsg.run(l1, 'urban_leasing', 'staff', 'Dạ chào anh Vũ, hợp đồng từ 2 năm bên em hỗ trợ miễn phí 15 ngày fit-out ạ. Em đã chốt lịch khảo sát **#BK-URB-501** lúc **14:30 hôm nay** cho team anh rồi ạ!', '[]', 'staff_booking');
    insertBooking.run(
      'BK-URB-501', 'urban_leasing', l1, 'telegram', 'Phan Hoàng Vũ', '0901 992 330',
      'RT003', rt003.name, today, '', '14:30', 1, 3, rt003.price, 0, rt003.price,
      'CHECKED_IN', 'STAFF_1ON1', 'inbound', 'cid_lease_p1', 'linkedin_ads', 'ai_social_post', 'sme_office_80m2', 'sku_RT003',
      '', '', 'Đã khảo sát trực tiếp & nhận bản dự thảo hợp đồng thuê.', now, now
    );

    const rt004 = getSku('urban_leasing', 'RT004');
    const l2 = 'lead_lease_02';
    insertLead.run(
      l2, 'sim_lease_02', 'urban_leasing', 'zalo', 'kimngan_fb', 'Đinh Kim Ngân (Zalo)', '0939 550 882',
      'cid_lease_p2', 'inbound', 'zalo_ads', 'ai_social_post', 'retail_shopfront_120m2', 'sku_RT004',
      'BOT_TO_STAFF', 'Chờ quản lý mặt bằng xác nhận lịch khảo sát 11:00', 'PENDING_APPROVAL', 75, 'AWAIT_STAFF',
      JSON.stringify({ skuCode: 'RT004', checkInDate: tomorrow, timeSlot: '11:00', guestsCount: 2 }), 0, now
    );
    insertMsg.run(l2, 'urban_leasing', 'customer', 'Mình đặt lịch xem mặt bằng Retail Shopfront 120m² sáng mai lúc 11:00 để mở showroom mỹ phẩm.', '[]', 'viewing');
    insertMsg.run(l2, 'urban_leasing', 'bot', '⏳ Đã tạo phiếu yêu cầu khảo sát **#BK-URB-502** (RT004 • 11:00 ngày mai). Đang chờ quản lý mặt bằng xác nhận.', '[]', 'pending');
    insertBooking.run(
      'BK-URB-502', 'urban_leasing', l2, 'zalo', 'Đinh Kim Ngân (Zalo)', '0939 550 882',
      'RT004', rt004.name, tomorrow, '', '11:00', 1, 2, rt004.price, 0, rt004.price,
      'PENDING_STAFF', 'AWAITING_STAFF', 'inbound', 'cid_lease_p2', 'zalo_ads', 'ai_social_post', 'retail_shopfront_120m2', 'sku_RT004',
      '', '', 'Khảo sát mở showroom mỹ phẩm.', '', ''
    );

    const l3 = 'lead_lease_03';
    insertLead.run(
      l3, 'sim_lease_03', 'urban_leasing', 'telegram', 'quocminh_rent', 'Lâm Quốc Minh', '0905 712 444',
      'cid_lease_p1', 'inbound', 'linkedin_ads', 'ai_social_post', 'sme_office_80m2', 'sku_RT002',
      'BOT_AUTO', '', 'HESITATING', 55, 'AWAIT_CONFIRM',
      JSON.stringify({ skuCode: 'RT002', checkInDate: friday, timeSlot: '09:30', guestsCount: 2 }), 0, now
    );
    insertMsg.run(l3, 'urban_leasing', 'customer', 'Căn hộ dịch vụ 65m² giá 18 triệu/tháng có gồm điện nước hay tính riêng vậy bạn?', '[]', 'inquiry');
    insertMsg.run(l3, 'urban_leasing', 'bot', 'Dạ **RT002 Serviced Apartment (65m² — 18 triệu/tháng)** đã bao gồm dọn phòng 3 lần/tuần & giữ xe, điện nước tính theo giá nhà nước ạ. Anh muốn hẹn 09:30 thứ 6 qua xem thực tế không ạ?', '[]', 'quote');
  }
}
