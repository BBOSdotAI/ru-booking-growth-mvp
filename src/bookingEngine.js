import crypto from 'node:crypto';
import { db, getBrandSettings, getNowVnTimestamp } from './db.js';
import {
  addDaysIso,
  diffNightsIso,
  formatDateShortVi,
  getBrand,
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
  return map[brandId] || 'VN';
}

function generateBookingRef(brandId) {
  const prefix = buildBrandRefPrefix(brandId);
  for (let i = 0; i < 10; i++) {
    const num = crypto.randomInt(100, 9999);
    const ref = `BK-${prefix}-${num}`;
    const exists = db.prepare('SELECT 1 FROM bookings WHERE ref_code = ?').get(ref);
    if (!exists) return ref;
  }
  return `BK-${prefix}-${Date.now().toString().slice(-5)}`;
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
  excludeRefCode = ''
}) {
  const brand = getBrand(brandId);
  const sku = getSku(brand.id, skuCode);
  if (!sku) {
    return { available: false, reason: 'SKU_NOT_FOUND', remaining: 0, alternatives: [] };
  }

  const safeCheckIn = parseIsoDateUtc(checkInDate) ? checkInDate : getTodayVnIso();
  const safeGuests = Math.max(1, Number(guestsCount || 1));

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
      WHERE brand_id = ? AND sku_code = ?
        AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
        AND ref_code != ?
    `).all(brand.id, sku.code, excludeRefCode || '');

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
          const altCheck = checkSkuAvailabilityInternal(brand, alt, safeCheckIn, safeCheckOut, '', safeGuests, excludeRefCode);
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

      // If no single room fits all guests (e.g. Family Suite sold out for 4 guests), suggest 2 connecting rooms
      if (alternatives.length === 0) {
        alternatives = candidates
          .map((alt) => {
            const altCheck = checkSkuAvailabilityInternal(brand, alt, safeCheckIn, safeCheckOut, '', 1, excludeRefCode);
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
  const defaultSlot = (brand.slots && brand.slots[0]) || '10:00';
  const safeSlot = timeSlot || defaultSlot;

  const bookedCount = db.prepare(`
    SELECT COUNT(*) as c
    FROM bookings
    WHERE brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
      AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
      AND ref_code != ?
  `).get(brand.id, sku.code, safeCheckIn, safeSlot, excludeRefCode || '').c;

  const remaining = Math.max(0, sku.stock - bookedCount);
  const available = remaining > 0;

  let availableSlots = [];
  let alternatives = [];
  if (!available && Array.isArray(brand.slots)) {
    availableSlots = brand.slots
      .map((slot) => {
        const cnt = db.prepare(`
          SELECT COUNT(*) as c
          FROM bookings
          WHERE brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
            AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
            AND ref_code != ?
        `).get(brand.id, sku.code, safeCheckIn, slot, excludeRefCode || '').c;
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
    reason: remaining <= 0 ? 'SLOT_FULL' : 'OK',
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

function checkSkuAvailabilityInternal(brand, sku, checkInDate, checkOutDate, timeSlot, guestsCount, excludeRefCode) {
  const nights = sku.fixedNights ? sku.fixedNights : diffNightsIso(checkInDate, checkOutDate);
  const safeOut = addDaysIso(checkInDate, nights);
  const activeRows = db.prepare(`
    SELECT check_in_date, check_out_date
    FROM bookings
    WHERE brand_id = ? AND sku_code = ?
      AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
      AND ref_code != ?
  `).all(brand.id, sku.code, excludeRefCode || '');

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

export function getBrandInventorySnapshot(brandId, dateStr = getTodayVnIso()) {
  const brand = getBrand(brandId);
  const nextDay = addDaysIso(dateStr, 1);
  return brand.skus.map((sku) => {
    if (brand.archetype === 'ROOM_NIGHT' && !sku.isAddon) {
      const check = checkSkuAvailability({
        brandId: brand.id,
        skuCode: sku.code,
        checkInDate: dateStr,
        checkOutDate: nextDay,
        guestsCount: 1
      });
      return {
        ...sku,
        bookedToday: check.bookedCount,
        remainingToday: check.remaining
      };
    }
    const bookedToday = db.prepare(`
      SELECT COUNT(*) as c FROM bookings
      WHERE brand_id = ? AND sku_code = ? AND check_in_date = ?
        AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
    `).get(brand.id, sku.code, dateStr).c;
    const defaultSlot = (brand.slots && brand.slots[0]) || '10:00';
    const firstSlotBooked = db.prepare(`
      SELECT COUNT(*) as c FROM bookings
      WHERE brand_id = ? AND sku_code = ? AND check_in_date = ? AND time_slot = ?
        AND status IN ('CONFIRMED', 'RESCHEDULED', 'PENDING_STAFF', 'CHECKED_IN')
    `).get(brand.id, sku.code, dateStr, defaultSlot).c;
    return {
      ...sku,
      bookedToday,
      remainingToday: Math.max(0, sku.stock - firstSlotBooked)
    };
  });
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
  notes = '',
  forceStaffConfirm = false
}) {
  const brand = getBrand(brandId);
  const avail = checkSkuAvailability({
    brandId: brand.id,
    skuCode,
    checkInDate,
    checkOutDate,
    timeSlot,
    guestsCount
  });

  if (!avail.available) {
    return { ok: false, reason: avail.reason, availability: avail };
  }

  const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
  const settings = getBrandSettings(brand.id);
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

  db.prepare(`
    INSERT INTO bookings (
      ref_code, brand_id, lead_id, platform, guest_name, guest_phone,
      sku_code, sku_name, check_in_date, check_out_date, time_slot,
      nights_or_units, guests_count, unit_price_vnd, weekend_surcharge_vnd, total_amount_vnd,
      status, confirm_source, flow_origin, first_click_id,
      utm_source, utm_medium, utm_campaign, utm_content, notes, confirmed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    refCode,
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
    isConfirmed ? now : ''
  );

  if (lead) {
    db.prepare(`
      UPDATE leads
      SET stage = ?, bot_state = 'BOOKED_DONE', lead_score = ?, last_active_at = ?
      WHERE lead_id = ?
    `).run(isConfirmed ? 'CONFIRMED' : 'PENDING_APPROVAL', isConfirmed ? 95 : 82, now, leadId);
  }

  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  return { ok: true, booking, availability: avail };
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
        confirmed_at = COALESCE(NULLIF(confirmed_at, ''), ?)
    WHERE ref_code = ?
  `).run(now, refCode);

  db.prepare(`UPDATE leads SET stage = 'CONFIRMED', lead_score = 95, last_active_at = ? WHERE lead_id = ?`)
    .run(now, booking.lead_id);

  return { ok: true, booking: db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode) };
}

export function rescheduleBooking(refCode, { newCheckInDate, newCheckOutDate = '', newTimeSlot = '', actor = 'staff' }) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (booking.status === 'CANCELLED') return { ok: false, error: 'Đơn đã huỷ, không thể dời lịch' };

  const avail = checkSkuAvailability({
    brandId: booking.brand_id,
    skuCode: booking.sku_code,
    checkInDate: newCheckInDate || booking.check_in_date,
    checkOutDate: newCheckOutDate,
    timeSlot: newTimeSlot || booking.time_slot,
    guestsCount: booking.guests_count,
    excludeRefCode: refCode
  });

  if (!avail.available) {
    return { ok: false, error: 'Ngày / khung giờ mới đã hết chỗ', reason: avail.reason, availability: avail };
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

export function cancelBooking(refCode, { reason = '', actor = 'staff' }) {
  const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
  if (!booking) return { ok: false, error: 'Không tìm thấy mã đặt chỗ' };
  if (booking.status === 'CANCELLED') return { ok: true, booking };

  const now = getNowVnTimestamp();
  const finalReason = reason || (actor === 'customer' ? 'Khách chủ động huỷ lịch qua chat' : 'Nhân viên xác nhận huỷ lịch');

  db.prepare(`
    UPDATE bookings
    SET status = 'CANCELLED',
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
