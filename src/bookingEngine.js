import crypto from 'node:crypto';
import { db, getBrandSettings, getNowVnTimestamp, normalizeRepId } from './db.js';
import {
  addDaysIso,
  diffNightsIso,
  formatDateShortVi,
  getBrand,
  getCurrentVnTimeHHMM,
  getSku,
  getTodayVnIso,
  isWeekendNightIso,
  parseIsoDateUtc
} from './catalogData.js';

const ACTIVE_BOOKING_STATUSES = ['CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN'];

function buildBrandRefPrefix(brandId) {
  const map = {
    still_saigon: 'STILL',
    palm_retreat: 'PALM',
    serein_spa: 'SPA',
    nova_realty: 'NOVA',
    urban_leasing: 'URB'
  };
  if (map[brandId]) return map[brandId];
  return brandId.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 5) || 'VIP';
}

function generateBookingRef(brandId) {
  const prefix = buildBrandRefPrefix(brandId);
  for (let i = 0; i < 12; i++) {
    const num = crypto.randomInt(100, 9999);
    const ref = `BK-${prefix}-${num}`;
    const exists = db.prepare('SELECT 1 FROM bookings WHERE ref_code = ?').get(ref);
    if (!exists) return ref;
  }
  return `BK-${prefix}-${Date.now().toString().slice(-5)}`;
}

export function expireStaleDepositHolds() {
  const now = getNowVnTimestamp();
  db.prepare(`
    UPDATE bookings
    SET status = 'CANCELLED',
        cancel_reason = 'Quá hạn 15 phút giữ chỗ chưa chuyển cọc VietQR'
    WHERE deposit_status = 'AWAITING_DEPOSIT'
      AND hold_expires_at != ''
      AND hold_expires_at < ?
      AND status IN ('CONFIRMED', 'PENDING_STAFF')
  `).run(now);
}

export function formatScheduleLabel(bookingOrAvail) {
  const checkIn = bookingOrAvail.check_in_date || bookingOrAvail.checkInDate;
  const checkOut = bookingOrAvail.check_out_date || bookingOrAvail.checkOutDate;
  const slot = bookingOrAvail.time_slot || bookingOrAvail.timeSlot;
  if (slot) return `${formatDateShortVi(checkIn)} • ${slot}`;
  if (checkOut) return `${formatDateShortVi(checkIn)} → ${formatDateShortVi(checkOut)}`;
  return formatDateShortVi(checkIn);
}

export function checkSkuAvailability({
  brandId,
  skuCode,
  checkInDate,
  checkOutDate,
  timeSlot,
  guestsCount = 1,
  excludeRefCode = '',
  repId = 'main'
}) {
  expireStaleDepositHolds();
  const cleanRep = normalizeRepId(repId);
  const brand = getBrand(brandId);
  const sku = getSku(brand.id, skuCode);
  if (!sku) {
    return { available: false, reason: 'SKU_NOT_FOUND', remaining: 0, alternatives: [] };
  }

  const today = getTodayVnIso();
  const safeCheckIn = parseIsoDateUtc(checkInDate) ? checkInDate : today;
  const safeGuests = Math.max(1, Number(guestsCount || 1));

  if (safeCheckIn < today) {
    return {
      available: false,
      reason: 'PAST_DATE',
      brandId: brand.id,
      skuCode: sku.code,
      skuName: sku.name,
      archetype: brand.archetype,
      checkInDate: safeCheckIn,
      checkOutDate: checkOutDate || '',
      timeSlot: timeSlot || '',
      remaining: 0,
      totalStock: sku.stock,
      unitPriceVnd: sku.price,
      weekendNights: 0,
      weekendSurchargeVnd: 0,
      baseTotalVnd: sku.price,
      totalAmountVnd: sku.price,
      guestsCount: safeGuests,
      maxGuests: sku.maxGuests || 10,
      alternatives: []
    };
  }

  if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
    const nights = sku.fixedNights
      ? sku.fixedNights
      : checkOutDate && parseIsoDateUtc(checkOutDate)
        ? diffNightsIso(safeCheckIn, checkOutDate)
        : 1;
    const safeCheckOut = addDaysIso(safeCheckIn, nights);

    const activeRows = db.prepare(`
      SELECT ref_code, check_in_date, check_out_date
      FROM bookings
      WHERE rep_id = ? AND brand_id = ? AND sku_code = ?
        AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
        AND ref_code != ?
    `).all(cleanRep, brand.id, sku.code, excludeRefCode || '');

    let maxBooked = 0;
    let weekendNights = 0;
    for (let i = 0; i < nights; i++) {
      const nightIso = addDaysIso(safeCheckIn, i);
      if (brand.weekendSurchargeRate > 0 && isWeekendNightIso(nightIso)) {
        weekendNights += 1;
      }
      let bookedThatNight = 0;
      for (const b of activeRows) {
        const bEnd = b.check_out_date || addDaysIso(b.check_in_date, 1);
        if (b.check_in_date <= nightIso && bEnd > nightIso) {
          bookedThatNight += 1;
        }
      }
      if (bookedThatNight > maxBooked) maxBooked = bookedThatNight;
    }

    const remaining = Math.max(0, sku.stock - maxBooked);
    const baseTotalVnd = sku.fixedNights ? sku.price : sku.price * nights;
    const weekendSurchargeVnd = weekendNights > 0 && brand.weekendSurchargeRate > 0
      ? Math.round(sku.price * brand.weekendSurchargeRate) * weekendNights
      : 0;
    const totalAmountVnd = baseTotalVnd + weekendSurchargeVnd;
    const capacityExceeded = Boolean(sku.maxGuests && safeGuests > sku.maxGuests);
    const available = remaining > 0 && !capacityExceeded;

    let alternatives = [];
    if (!available) {
      const candidates = brand.skus.filter((s) => s.code !== sku.code && !s.isAddon);
      alternatives = candidates
        .map((alt) => {
          const altCheck = checkSkuAvailabilityInternal(cleanRep, brand, alt, safeCheckIn, safeCheckOut, safeGuests, excludeRefCode);
          return altCheck.available
            ? {
                code: alt.code,
                name: alt.name,
                price: alt.price,
                remaining: altCheck.remaining,
                maxGuests: alt.maxGuests,
                totalAmountVnd: altCheck.totalAmountVnd,
                weekendSurchargeVnd: altCheck.weekendSurchargeVnd
              }
            : null;
        })
        .filter(Boolean);

      if (alternatives.length === 0) {
        alternatives = candidates
          .map((alt) => {
            const altCheck = checkSkuAvailabilityInternal(cleanRep, brand, alt, safeCheckIn, safeCheckOut, 1, excludeRefCode);
            const neededRooms = Math.max(2, Math.ceil(safeGuests / (alt.maxGuests || 2)));
            if (altCheck.remaining >= neededRooms) {
              return {
                code: alt.code,
                name: `${alt.name} (${neededRooms} phòng liền kề)`,
                price: alt.price,
                remaining: altCheck.remaining,
                maxGuests: (alt.maxGuests || 2) * neededRooms,
                multiRoomCount: neededRooms,
                totalAmountVnd: altCheck.totalAmountVnd * neededRooms,
                weekendSurchargeVnd: altCheck.weekendSurchargeVnd * neededRooms
              };
            }
            return null;
          })
          .filter(Boolean);
      }
    }

    return {
      available,
      reason: capacityExceeded ? 'CAPACITY_EXCEEDED' : remaining <= 0 ? 'SOLD_OUT' : 'OK',
      brandId: brand.id,
      skuCode: sku.code,
      skuName: sku.name,
      archetype: brand.archetype,
      checkInDate: safeCheckIn,
      checkOutDate: safeCheckOut,
      timeSlot: '',
      nightsOrUnits: nights,
      guestsCount: safeGuests,
      totalStock: sku.stock,
      bookedCount: maxBooked,
      remaining,
      unitPriceVnd: sku.price,
      weekendNights,
      weekendSurchargeRate: brand.weekendSurchargeRate,
      weekendSurchargeVnd,
      baseTotalVnd,
      totalAmountVnd,
      capacityExceeded,
      maxGuests: sku.maxGuests || 10,
      alternatives
    };
  }

  // TIME_SLOT, VIEWING_APPOINTMENT, or Addon
  const slotsList = brand.slots || ['10:00', '14:00', '16:00'];
  const defaultSlot = slotsList[0];
  const safeSlot = timeSlot || defaultSlot;
  const nowHHMM = getCurrentVnTimeHHMM();
  const isPastSlotToday = safeCheckIn === today && safeSlot < nowHHMM && /^\d{2}:\d{2}$/.test(safeSlot);

  const bookedCount = db.prepare(`
    SELECT COUNT(*) as c
    FROM bookings
    WHERE rep_id = ? AND brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
      AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
      AND ref_code != ?
  `).get(cleanRep, brand.id, sku.code, safeCheckIn, safeSlot, excludeRefCode || '').c;

  const remaining = Math.max(0, sku.stock - bookedCount);
  const available = remaining > 0 && !isPastSlotToday;

  let availableSlots = [];
  let alternatives = [];
  if (!available) {
    availableSlots = slotsList
      .map((slot) => {
        if (safeCheckIn === today && slot < nowHHMM) return null;
        const cnt = db.prepare(`
          SELECT COUNT(*) as c
          FROM bookings
          WHERE rep_id = ? AND brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
            AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
            AND ref_code != ?
        `).get(cleanRep, brand.id, sku.code, safeCheckIn, slot, excludeRefCode || '').c;
        return sku.stock - cnt > 0 ? { slot, remaining: sku.stock - cnt } : null;
      })
      .filter(Boolean);

    alternatives = brand.skus
      .filter((s) => s.code !== sku.code)
      .slice(0, 3)
      .map((s) => ({ code: s.code, name: s.name, price: s.price, remaining: s.stock, totalAmountVnd: s.price }));
  }

  return {
    available,
    reason: isPastSlotToday ? 'PAST_SLOT' : remaining <= 0 ? 'SLOT_FULL' : 'OK',
    brandId: brand.id,
    skuCode: sku.code,
    skuName: sku.name,
    archetype: brand.archetype,
    checkInDate: safeCheckIn,
    checkOutDate: '',
    timeSlot: safeSlot,
    nightsOrUnits: 1,
    guestsCount: safeGuests,
    totalStock: sku.stock,
    bookedCount,
    remaining,
    unitPriceVnd: sku.price,
    weekendNights: 0,
    weekendSurchargeRate: 0,
    weekendSurchargeVnd: 0,
    baseTotalVnd: sku.price,
    totalAmountVnd: sku.price,
    capacityExceeded: false,
    maxGuests: sku.maxGuests || 10,
    availableSlots,
    alternatives
  };
}

function checkSkuAvailabilityInternal(cleanRep, brand, sku, checkInDate, checkOutDate, guestsCount, excludeRefCode) {
  const nights = sku.fixedNights ? sku.fixedNights : diffNightsIso(checkInDate, checkOutDate);
  const activeRows = db.prepare(`
    SELECT check_in_date, check_out_date
    FROM bookings
    WHERE rep_id = ? AND brand_id = ? AND sku_code = ?
      AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
      AND ref_code != ?
  `).all(cleanRep, brand.id, sku.code, excludeRefCode || '');

  let maxBooked = 0;
  let weekendNights = 0;
  for (let i = 0; i < nights; i++) {
    const nightIso = addDaysIso(checkInDate, i);
    if (brand.weekendSurchargeRate > 0 && isWeekendNightIso(nightIso)) weekendNights += 1;
    let c = 0;
    for (const b of activeRows) {
      const bEnd = b.check_out_date || addDaysIso(b.check_in_date, 1);
      if (b.check_in_date <= nightIso && bEnd > nightIso) c += 1;
    }
    if (c > maxBooked) maxBooked = c;
  }
  const remaining = Math.max(0, sku.stock - maxBooked);
  const capacityExceeded = Boolean(sku.maxGuests && guestsCount > sku.maxGuests);
  const baseTotalVnd = sku.fixedNights ? sku.price : sku.price * nights;
  const weekendSurchargeVnd = weekendNights > 0 && brand.weekendSurchargeRate > 0
    ? Math.round(sku.price * brand.weekendSurchargeRate) * weekendNights
    : 0;
  return {
    available: remaining > 0 && !capacityExceeded,
    remaining,
    weekendSurchargeVnd,
    totalAmountVnd: baseTotalVnd + weekendSurchargeVnd
  };
}

export function getBrandInventorySnapshot(brandId, dateStr = getTodayVnIso(), repId = 'main') {
  expireStaleDepositHolds();
  const cleanRep = normalizeRepId(repId);
  const brand = getBrand(brandId);
  const nextDay = addDaysIso(dateStr, 1);

  return brand.skus.map((sku) => {
    if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
      const check = checkSkuAvailability({
        brandId: brand.id,
        skuCode: sku.code,
        checkInDate: dateStr,
        checkOutDate: nextDay,
        guestsCount: 1,
        repId: cleanRep
      });
      return {
        ...sku,
        bookedToday: check.bookedCount,
        remainingToday: check.remaining,
        totalDailyStock: sku.stock
      };
    }
    const bookedToday = db.prepare(`
      SELECT COUNT(*) as c FROM bookings
      WHERE rep_id = ? AND brand_id = ? AND sku_code = ? AND check_in_date = ?
        AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
    `).get(cleanRep, brand.id, sku.code, dateStr).c;
    const totalDailyCapacity = sku.stock * (brand.slots?.length || 1);
    return {
      ...sku,
      bookedToday,
      remainingToday: Math.max(0, totalDailyCapacity - bookedToday),
      totalDailyStock: totalDailyCapacity
    };
  });
}

export function buildVietQrInfo(booking, settings) {
  if (!booking || !booking.deposit_required_vnd || booking.deposit_required_vnd <= 0) return null;
  const transferCode = booking.ref_code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const bankName = settings?.bank_name || settings?.bank_bin || 'MB';
  const bankAccount = settings?.bank_account || '0888686899';
  const bankHolder = settings?.bank_holder || 'CONG TY BUSYNEZZ DEMO';
  const qrImageUrl =
    `https://img.vietqr.io/image/${encodeURIComponent(bankName)}-${encodeURIComponent(bankAccount)}-compact2.png` +
    `?amount=${Math.round(booking.deposit_required_vnd)}&addInfo=${encodeURIComponent(transferCode)}&accountName=${encodeURIComponent(bankHolder)}`;
  return {
    transferCode,
    amountVnd: booking.deposit_required_vnd,
    bankName,
    bankAccount,
    bankHolder,
    qrImageUrl
  };
}

export function createBookingRecord({
  brandId,
  leadId,
  skuCode,
  checkInDate,
  checkOutDate = '',
  timeSlot = '',
  guestsCount = 2,
  guestName = '',
  guestPhone = '',
  guestCccdMasked = '',
  notes = '',
  forceStaffConfirm = false,
  repId = 'main'
}) {
  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  const cleanRep = normalizeRepId(lead?.rep_id || repId);
  const brand = getBrand(brandId);

  db.exec('BEGIN IMMEDIATE');
  try {
    const avail = checkSkuAvailability({
      brandId: brand.id,
      skuCode,
      checkInDate,
      checkOutDate,
      timeSlot,
      guestsCount,
      repId: cleanRep
    });

    // 30-second double-tap idempotency guard
    const recentCutoff = getNowVnTimestamp(-0.5);
    const recentDup = db.prepare(`
      SELECT * FROM bookings
      WHERE lead_id = ? AND brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
        AND status IN ('CONFIRMED', 'PENDING_STAFF', 'RESCHEDULED')
        AND created_at >= ?
      ORDER BY created_at DESC LIMIT 1
    `).get(leadId, brand.id, avail.skuCode || skuCode, avail.checkInDate || checkInDate, avail.timeSlot || '', recentCutoff);

    if (recentDup) {
      db.exec('COMMIT');
      return { ok: true, booking: recentDup, availability: avail, deduplicated: true };
    }

    if (!avail.available) {
      db.exec('ROLLBACK');
      return { ok: false, reason: avail.reason, availability: avail };
    }

    const settings = getBrandSettings(brand.id, cleanRep);
    const isConfirmed = forceStaffConfirm || settings.confirm_mode === 'AUTO_INVENTORY';
    const status = isConfirmed ? 'CONFIRMED' : 'PENDING_STAFF';
    const confirmSource = forceStaffConfirm
      ? 'STAFF_1ON1'
      : isConfirmed
        ? 'INTERNAL_ENGINE'
        : 'AWAITING_STAFF';
    const now = getNowVnTimestamp();
    const refCode = generateBookingRef(brand.id);

    const finalGuestName = (guestName || lead?.full_name || 'Khách hàng').trim();
    const finalGuestPhone = (guestPhone || lead?.phone || lead?.username || '').trim();

    let depositRequiredVnd = 0;
    let depositStatus = 'NONE';
    let holdExpiresAt = '';
    if (settings.require_deposit === 1 && !forceStaffConfirm) {
      depositRequiredVnd = settings.deposit_fixed_vnd > 0
        ? settings.deposit_fixed_vnd
        : Math.round((avail.totalAmountVnd * (settings.deposit_percent || 30)) / 100);
      if (depositRequiredVnd > 0) {
        depositStatus = 'AWAITING_DEPOSIT';
        holdExpiresAt = getNowVnTimestamp(15);
      }
    }

    db.prepare(`
      INSERT INTO bookings (
        ref_code, rep_id, brand_id, lead_id, platform, guest_name, guest_phone,
        sku_code, sku_name, check_in_date, check_out_date, time_slot,
        nights_or_units, guests_count, unit_price_vnd, weekend_surcharge_vnd, total_amount_vnd,
        status, confirm_source, flow_origin, first_click_id,
        utm_source, utm_medium, utm_campaign, utm_content, notes,
        deposit_required_vnd, deposit_status, hold_expires_at, confirmed_at, guest_cccd_masked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      refCode,
      cleanRep,
      brand.id,
      leadId,
      lead?.platform || 'telegram',
      finalGuestName,
      finalGuestPhone,
      avail.skuCode,
      avail.skuName,
      avail.checkInDate,
      avail.checkOutDate,
      avail.timeSlot,
      avail.nightsOrUnits,
      avail.guestsCount,
      avail.unitPriceVnd,
      avail.weekendSurchargeVnd,
      avail.totalAmountVnd,
      status,
      confirmSource,
      lead?.flow_origin || 'inbound',
      lead?.first_click_id || '',
      lead?.utm_source || 'direct',
      lead?.utm_medium || 'none',
      lead?.utm_campaign || 'organic',
      lead?.utm_content || '',
      notes,
      depositRequiredVnd,
      depositStatus,
      holdExpiresAt,
      isConfirmed ? now : '',
      guestCccdMasked
    );

    if (lead) {
      db.prepare(`
        UPDATE leads
        SET stage = ?, bot_state = 'BOOKED_DONE', lead_score = ?, last_active_at = ?
        WHERE lead_id = ?
      `).run(isConfirmed ? 'CONFIRMED' : 'PENDING_APPROVAL', isConfirmed ? 95 : 82, now, leadId);
    }

    db.exec('COMMIT');
    const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
    return {
      ok: true,
      booking,
      availability: avail,
      vietQr: buildVietQrInfo(booking, settings)
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

export function recordBookingDeposit({
  refCode = '',
  transferCode = '',
  amountVnd = 0,
  txId = '',
  gateway = 'VietQR',
  rawPayload = {}
}) {
  const cleanTxId = txId || `tx_${crypto.randomBytes(5).toString('hex')}`;
  const existingTx = db.prepare('SELECT * FROM payment_transactions WHERE tx_id = ?').get(cleanTxId);
  if (existingTx) {
    const existingBooking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(existingTx.ref_code);
    return { ok: true, duplicate: true, booking: existingBooking };
  }

  let booking = refCode
    ? db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode)
    : null;

  if (!booking && transferCode) {
    const cleanCode = String(transferCode).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    booking = db
      .prepare("SELECT * FROM bookings WHERE UPPER(REPLACE(ref_code, '-', '')) = ? ORDER BY created_at DESC LIMIT 1")
      .get(cleanCode);
    if (!booking) {
      // Also match substring inside bank transfer content
      const candidates = db.prepare("SELECT * FROM bookings WHERE status != 'CANCELLED' ORDER BY created_at DESC LIMIT 100").all();
      booking = candidates.find((b) => cleanCode.includes(b.ref_code.replace(/[^A-Z0-9]/gi, '').toUpperCase())) || null;
    }
  }

  if (!booking) return { ok: false, error: 'Không tìm thấy đơn đặt chỗ khớp mã chuyển khoản' };

  const paidAmount = Math.max(0, Math.round(Number(amountVnd || booking.deposit_required_vnd || booking.total_amount_vnd)));
  const now = getNowVnTimestamp();

  db.prepare(`
    INSERT INTO payment_transactions (tx_id, ref_code, amount_vnd, gateway, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(cleanTxId, booking.ref_code, paidAmount, gateway, JSON.stringify(rawPayload), now);

  const settings = getBrandSettings(booking.brand_id, booking.rep_id);
  const shouldAutoConfirm = booking.status === 'PENDING_STAFF' && settings.confirm_mode === 'AUTO_INVENTORY';

  db.prepare(`
    UPDATE bookings
    SET deposit_status = 'DEPOSIT_PAID',
        deposit_paid_vnd = deposit_paid_vnd + ?,
        deposit_paid_at = ?,
        payment_tx_id = ?,
        hold_expires_at = '',
        status = CASE WHEN ? THEN 'CONFIRMED' ELSE status END,
        confirmed_at = CASE WHEN ? AND confirmed_at = '' THEN ? ELSE confirmed_at END
    WHERE ref_code = ?
  `).run(paidAmount, now, cleanTxId, shouldAutoConfirm ? 1 : 0, shouldAutoConfirm ? 1 : 0, now, booking.ref_code);

  db.prepare(`UPDATE leads SET stage = 'CONFIRMED', lead_score = 98, last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return {
    ok: true,
    duplicate: false,
    booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(booking.ref_code)
  };
}

export function approvePendingBooking(refCode) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (booking.status === 'CANCELLED') return { ok: false, error: 'Đơn đã huỷ, không thể duyệt lại' };

  const now = getNowVnTimestamp();
  db.prepare(`
    UPDATE bookings
    SET status = 'CONFIRMED',
        confirm_source = 'STAFF_1ON1',
        hold_expires_at = '',
        confirmed_at = COALESCE(NULLIF(confirmed_at, ''), ?)
    WHERE ref_code = ?
  `).run(now, refCode);

  db.prepare(`UPDATE leads SET stage = 'CONFIRMED', lead_score = 95, last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return { ok: true, booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode) };
}

export function rescheduleBooking(refCode, {
  newCheckInDate,
  newCheckOutDate = '',
  newTimeSlot = '',
  actor = 'staff',
  expectedLeadId = ''
}) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (actor === 'customer' && expectedLeadId && booking.lead_id !== expectedLeadId) {
    return { ok: false, error: 'Bạn không có quyền thay đổi đơn đặt chỗ này' };
  }
  if (booking.status === 'CANCELLED') return { ok: false, error: 'Đơn đã huỷ, không thể dời lịch' };

  const avail = checkSkuAvailability({
    brandId: booking.brand_id,
    skuCode: booking.sku_code,
    checkInDate: newCheckInDate || booking.check_in_date,
    checkOutDate: newCheckOutDate,
    timeSlot: newTimeSlot || booking.time_slot,
    guestsCount: booking.guests_count,
    excludeRefCode: refCode,
    repId: booking.rep_id
  });

  if (!avail.available) {
    const msg = avail.reason === 'PAST_DATE' || avail.reason === 'PAST_SLOT'
      ? 'Không thể dời về ngày hoặc khung giờ đã qua'
      : 'Ngày / khung giờ mới đã hết chỗ';
    return { ok: false, error: msg, reason: avail.reason, availability: avail };
  }

  const previousSchedule = formatScheduleLabel(booking);
  const now = getNowVnTimestamp();

  db.prepare(`
    UPDATE bookings
    SET check_in_date = ?,
        check_out_date = ?,
        time_slot = ?,
        nights_or_units = ?,
        weekend_surcharge_vnd = ?,
        total_amount_vnd = ?,
        status = 'RESCHEDULED',
        previous_schedule = ?,
        confirmed_at = COALESCE(NULLIF(confirmed_at, ''), ?),
        notes = CASE WHEN ? != '' THEN notes || ' | ' || ? ELSE notes END
    WHERE ref_code = ?
  `).run(
    avail.checkInDate,
    avail.checkOutDate,
    avail.timeSlot,
    avail.nightsOrUnits,
    avail.weekendSurchargeVnd,
    avail.totalAmountVnd,
    previousSchedule,
    now,
    `Dời lịch (${actor})`,
    `Dời lịch (${actor}) từ ${previousSchedule}`,
    refCode
  );

  db.prepare(`UPDATE leads SET stage = 'RESCHEDULED', last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return { ok: true, booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode), availability: avail };
}

export function cancelBooking(refCode, { reason = '', actor = 'staff', expectedLeadId = '' }) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (actor === 'customer' && expectedLeadId && booking.lead_id !== expectedLeadId) {
    return { ok: false, error: 'Bạn không có quyền huỷ đơn đặt chỗ này' };
  }
  if (booking.status === 'CANCELLED') return { ok: true, booking };

  const now = getNowVnTimestamp();
  const finalReason = reason || (actor === 'customer' ? 'Khách chủ động huỷ lịch qua chat' : 'Nhân viên xác nhận huỷ lịch');

  db.prepare(`
    UPDATE bookings
    SET status = 'CANCELLED',
        hold_expires_at = '',
        cancel_reason = ?
    WHERE ref_code = ?
  `).run(finalReason, refCode);

  db.prepare(`UPDATE leads SET stage = 'CANCELLED', last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return { ok: true, booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode) };
}

export function checkInBooking(refCode) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (booking.status === 'CANCELLED') return { ok: false, error: 'Đơn đã huỷ, không thể check-in' };

  const now = getNowVnTimestamp();
  db.prepare(`
    UPDATE bookings
    SET status = 'CHECKED_IN',
        hold_expires_at = '',
        confirmed_at = COALESCE(NULLIF(confirmed_at, ''), ?),
        checked_in_at = ?
    WHERE ref_code = ?
  `).run(now, now, refCode);

  db.prepare(`UPDATE leads SET stage = 'CHECKED_IN', lead_score = 100, last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return { ok: true, booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode) };
}

export function getActiveStatusSet() {
  return ACTIVE_BOOKING_STATUSES;
}
