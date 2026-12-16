import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

import {
  BRANDS,
  PLATFORMS,
  addDaysIso,
  formatDateShortVi,
  formatVnd,
  getBrand,
  getTodayVnIso
} from './catalogData.js';
import {
  db,
  getBrandSettings,
  setBrandSettings
} from './db.js';
import { resetAllDemoData, seedAllIndustriesData } from './seedData.js';
import {
  approvePendingBooking,
  cancelBooking,
  checkInBooking,
  checkSkuAvailability,
  createBookingRecord,
  formatScheduleLabel,
  getBrandInventorySnapshot,
  rescheduleBooking
} from './bookingEngine.js';
import { analyzeRadarPost, generatePromoPost } from './aiService.js';
import {
  handleCustomerAction,
  notifyLeadBookingUpdate,
  sendNurtureOfferCampaign,
  sendStaffReply,
  switchLeadChatMode,
  triggerLeadNurtureStep
} from './botEngine.js';
import { getLiveBotInfo, startTelegramBotIfConfigured } from './telegramPoller.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');
const distDir = path.join(__dirname, '..', 'dist');

const PORT = Number(process.env.PORT || 3456);
const APP_BASE_PATH = (process.env.APP_BASE_PATH || '/vn-booking').replace(/\/$/, '');
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

seedAllIndustriesData(BASE_URL);

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getRequestOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers['host'] || `localhost:${PORT}`).split(',')[0].trim();
  const fwdPrefix = (req.headers['x-forwarded-prefix'] || '').split(',')[0].trim().replace(/\/$/, '');
  if (fwdPrefix) return `${proto}://${host}${fwdPrefix}`;
  if (!host.includes('localhost') && !host.startsWith('127.0.0.1') && APP_BASE_PATH && BASE_URL.includes(APP_BASE_PATH)) {
    return `${proto}://${host}${APP_BASE_PATH}`;
  }
  return `${proto}://${host}`;
}

function renderPromoLandingPage(brand, queryParams, originUrl) {
  const botInfo = getLiveBotInfo();
  const utmSource = queryParams.get('utm_source') || 'promo_landing';
  const utmMedium = queryParams.get('utm_medium') || 'micro_page';
  const utmCampaign = queryParams.get('utm_campaign') || `${brand.id}_showcase`;

  const cardsHtml = brand.skus
    .map((sku) => {
      const baseQuery = new URLSearchParams({
        brand: brand.id,
        sku: sku.code,
        flow: 'inbound',
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign
      });
      const simUrl = `${originUrl}/go?${baseQuery.toString()}&sim=1`;
      const tgUrl = `${originUrl}/go?${baseQuery.toString()}`;
      return `
      <div class="card">
        <div>
          <div class="sku-row">
            <span class="badge">${escapeHtml(sku.code)}</span>
            <span class="stock">Kho: ${sku.stock} ${sku.maxGuests ? `• Tối đa ${sku.maxGuests} khách` : ''}</span>
          </div>
          <h3>${escapeHtml(sku.name)}</h3>
          <div class="price">${escapeHtml(formatVnd(sku.price))} <span>/ ${escapeHtml(sku.unit)}</span></div>
          <p class="desc">${escapeHtml(sku.desc || brand.tagline)}</p>
        </div>
        <div class="btn-group">
          ${botInfo.hasRealBot ? `<a class="btn primary" href="${escapeHtml(tgUrl)}">Mở Telegram Bot thật</a>` : ''}
          <a class="btn ${botInfo.hasRealBot ? 'outline' : 'primary'}" href="${escapeHtml(simUrl)}">${botInfo.hasRealBot ? 'Test trên Web Simulator' : 'Kiểm tra lịch & Đặt qua Bot'}</a>
        </div>
      </div>`;
    })
    .join('');

  const brandTabs = BRANDS.map(
    (b) =>
      `<a class="tab ${b.id === brand.id ? 'active' : ''}" href="${escapeHtml(`${originUrl}/promo?brand=${b.id}&utm_source=${encodeURIComponent(utmSource)}`)}">${escapeHtml(b.shortName)}</a>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(brand.name)} — Đặt lịch trực tiếp & Theo dõi UTM</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #FAFAFA; color: #09090B; padding: 32px 16px 56px; -webkit-font-smoothing: antialiased; }
    .container { max-width: 980px; margin: 0 auto; }
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 24px; }
    .tab { text-decoration: none; padding: 6px 12px; border-radius: 8px; font-size: 13px; font-weight: 500; border: 1px solid #E4E4E7; background: #FFFFFF; color: #3F3F46; }
    .tab.active { background: #18181B; color: #FAFAFA; border-color: #18181B; }
    .header { text-align: center; margin-bottom: 28px; }
    .pill { display: inline-block; padding: 4px 10px; border-radius: 6px; border: 1px solid #E4E4E7; background: #FFFFFF; font-size: 12px; font-weight: 500; color: #52525B; margin-bottom: 10px; }
    h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.025em; margin-bottom: 8px; }
    .sub { color: #52525B; font-size: 14.5px; max-width: 680px; margin: 0 auto 8px; line-height: 1.5; }
    .policy { color: #71717A; font-size: 12.5px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-top: 24px; }
    .card { background: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 12px; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; }
    .sku-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .badge { background: #F4F4F5; color: #18181B; font-size: 11.5px; font-weight: 600; padding: 3px 8px; border-radius: 6px; font-family: ui-monospace, monospace; }
    .stock { font-size: 12px; color: #71717A; }
    h3 { font-size: 17px; font-weight: 600; margin-bottom: 6px; }
    .price { font-size: 20px; font-weight: 700; color: #09090B; margin-bottom: 8px; }
    .price span { font-size: 13px; font-weight: 400; color: #71717A; }
    .desc { font-size: 13.5px; color: #52525B; line-height: 1.5; }
    .btn-group { display: flex; flex-direction: column; gap: 8px; }
    .btn { display: flex; align-items: center; justify-content: center; text-decoration: none; height: 38px; border-radius: 8px; font-size: 13.5px; font-weight: 500; }
    .btn.primary { background: #18181B; color: #FAFAFA; }
    .btn.outline { background: #FFFFFF; color: #18181B; border: 1px solid #E4E4E7; }
    .foot { text-align: center; margin-top: 28px; font-size: 12.5px; color: #71717A; }
    .foot a { color: #18181B; font-weight: 500; }
  </style>
</head>
<body>
  <div class="container">
    <div class="tabs">${brandTabs}</div>
    <div class="header">
      <div class="pill">${escapeHtml(brand.industry)} • Nguồn UTM: ${escapeHtml(utmSource)}</div>
      <h1>${escapeHtml(brand.name)}</h1>
      <p class="sub">${escapeHtml(brand.tagline)} — ${escapeHtml(brand.target)}</p>
      <p class="policy">${escapeHtml(brand.policies)}</p>
    </div>
    <div class="grid">${cardsHtml}</div>
    <div class="foot">
      Mọi lượt bấm đều gắn <code>click_id</code> qua cổng <code>/go</code> để đối soát đến đơn chốt cuối cùng •
      <a href="${escapeHtml(originUrl)}/">Quay về Sales Demo Dashboard</a>
    </div>
  </div>
</body>
</html>`;
}

async function renderVoucherPage(booking, originUrl) {
  const brand = getBrand(booking.brand_id);
  const trackUrl = `${originUrl}/track/${encodeURIComponent(booking.ref_code)}`;
  const qrDataUrl = await QRCode.toDataURL(trackUrl, { width: 220, margin: 1 });

  const statusMap = {
    CHECKED_IN: { label: 'ĐÃ CHECK-IN HOÀN TẤT', cls: 'done' },
    CONFIRMED: { label: 'ĐÃ XÁC NHẬN GIỮ CHỖ (CONFIRMED)', cls: 'ok' },
    RESCHEDULED: { label: 'ĐÃ DỜI LỊCH (RESCHEDULED)', cls: 'ok' },
    PENDING_STAFF: { label: 'CHỜ NHÂN VIÊN XÁC NHẬN (PENDING)', cls: 'warn' },
    CANCELLED: { label: 'ĐÃ HUỶ ĐẶT CHỖ (CANCELLED)', cls: 'bad' }
  };
  const st = statusMap[booking.status] || { label: booking.status, cls: 'ok' };

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Thẻ xác nhận #${escapeHtml(booking.ref_code)} — ${escapeHtml(brand.shortName)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #FAFAFA; color: #09090B; padding: 32px 16px; display: flex; justify-content: center; }
    .card { background: #FFFFFF; max-width: 440px; width: 100%; border-radius: 12px; border: 1px solid #E4E4E7; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
    .head { padding: 22px 24px 16px; border-bottom: 1px solid #F4F4F5; text-align: center; }
    .badge { display: inline-block; background: #F4F4F5; color: #18181B; padding: 4px 10px; border-radius: 6px; font-size: 11.5px; font-weight: 600; margin-bottom: 8px; }
    .head h1 { font-size: 19px; font-weight: 700; margin-bottom: 4px; }
    .head p { font-size: 13px; color: #71717A; }
    .qr-wrap { padding: 20px; text-align: center; background: #FAFAFA; border-bottom: 1px dashed #E4E4E7; }
    .qr-frame { display: inline-block; padding: 10px; background: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 10px; }
    .qr-frame img { width: 190px; height: 190px; display: block; }
    .ref { font-family: ui-monospace, monospace; font-size: 18px; font-weight: 700; margin-top: 10px; }
    .status { display: inline-block; margin-top: 8px; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 6px; border: 1px solid #E4E4E7; }
    .status.done, .status.ok { background: #ECFDF5; border-color: #A7F3D0; color: #065F46; }
    .status.warn { background: #FFFBEB; border-color: #FDE68A; color: #92400E; }
    .status.bad { background: #FEF2F2; border-color: #FECACA; color: #991B1B; }
    .details { padding: 18px 24px; font-size: 13.5px; }
    .row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #F4F4F5; gap: 12px; }
    .row:last-child { border-bottom: none; }
    .row span:first-child { color: #71717A; }
    .row span:last-child { font-weight: 500; text-align: right; }
    .actions { display: flex; gap: 8px; padding: 0 24px 22px; }
    .btn { flex: 1; text-align: center; text-decoration: none; height: 38px; line-height: 38px; border-radius: 8px; font-size: 13px; font-weight: 500; border: 1px solid #E4E4E7; background: #FFFFFF; color: #09090B; }
    .btn.primary { background: #18181B; color: #FAFAFA; border-color: #18181B; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <div class="badge">${escapeHtml(brand.industry)}</div>
      <h1>${escapeHtml(brand.name)}</h1>
      <p>Xuất trình mã QR tại quầy để đối soát check-in & nguồn UTM</p>
    </div>
    <div class="qr-wrap">
      <div class="qr-frame"><img src="${qrDataUrl}" alt="QR Code" /></div>
      <div class="ref">#${escapeHtml(booking.ref_code)}</div>
      <div class="status ${st.cls}">${escapeHtml(st.label)}</div>
    </div>
    <div class="details">
      <div class="row"><span>Khách hàng</span><span>${escapeHtml(booking.guest_name)}</span></div>
      <div class="row"><span>Mã & Dịch vụ</span><span>${escapeHtml(booking.sku_code)} — ${escapeHtml(booking.sku_name)}</span></div>
      <div class="row"><span>Thời gian</span><span>${escapeHtml(formatScheduleLabel(booking))}</span></div>
      ${booking.previous_schedule ? `<div class="row"><span>Lịch cũ (đã dời)</span><span><s>${escapeHtml(booking.previous_schedule)}</s></span></div>` : ''}
      <div class="row"><span>Số khách</span><span>${booking.guests_count} khách</span></div>
      ${booking.weekend_surcharge_vnd > 0 ? `<div class="row"><span>Phụ thu cuối tuần (15%)</span><span>+${escapeHtml(formatVnd(booking.weekend_surcharge_vnd))}</span></div>` : ''}
      <div class="row"><span>Tổng giá trị</span><span><strong>${escapeHtml(formatVnd(booking.total_amount_vnd))}</strong></span></div>
      <div class="row"><span>Nguồn UTM</span><span>${escapeHtml(booking.utm_source)} / ${escapeHtml(booking.utm_campaign)}</span></div>
    </div>
    <div class="actions">
      <a class="btn" href="${escapeHtml(originUrl)}/">Về Dashboard</a>
      <a class="btn primary" href="${escapeHtml(trackUrl)}">Màn hình Lễ tân</a>
    </div>
  </div>
</body>
</html>`;
}

function renderTrackPage(booking, originUrl) {
  const brand = getBrand(booking.brand_id);
  const apiActionUrl = `${originUrl}/api/bookings/${encodeURIComponent(booking.ref_code)}/action`;
  const nextDate = addDaysIso(booking.check_in_date || getTodayVnIso(), 2);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xử lý đơn #${escapeHtml(booking.ref_code)} — Lễ tân / Sales</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #FAFAFA; color: #09090B; padding: 32px 16px; display: flex; justify-content: center; }
    .card { background: #FFFFFF; max-width: 480px; width: 100%; border-radius: 12px; padding: 24px; border: 1px solid #E4E4E7; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 6px; font-size: 11.5px; font-weight: 600; background: #F4F4F5; margin-bottom: 10px; }
    h1 { font-size: 19px; font-weight: 700; margin-bottom: 4px; }
    .sub { font-size: 12.5px; color: #71717A; margin-bottom: 16px; }
    .status-bar { padding: 10px 12px; border-radius: 8px; border: 1px solid #E4E4E7; background: #FAFAFA; font-size: 13px; display: flex; justify-content: space-between; margin-bottom: 16px; }
    .info { border: 1px solid #E4E4E7; border-radius: 10px; padding: 12px 16px; font-size: 13.5px; margin-bottom: 18px; }
    .info div { padding: 7px 0; display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #F4F4F5; }
    .info div:last-child { border-bottom: none; }
    .info span { color: #71717A; }
    button { width: 100%; height: 40px; border-radius: 8px; font-size: 13.5px; font-weight: 500; cursor: pointer; margin-bottom: 8px; font-family: inherit; border: 1px solid #E4E4E7; background: #FFFFFF; color: #09090B; }
    button.primary { background: #18181B; color: #FAFAFA; border-color: #18181B; }
    button.danger { color: #B91C1C; border-color: #FECACA; background: #FEF2F2; }
    .back { display: block; text-align: center; color: #71717A; text-decoration: none; font-size: 12.5px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${escapeHtml(brand.name)}</div>
    <h1>Phiếu đối soát #${escapeHtml(booking.ref_code)}</h1>
    <div class="sub">Kênh: ${escapeHtml(booking.platform.toUpperCase())} • Nguồn UTM: ${escapeHtml(booking.utm_source)} (${escapeHtml(booking.first_click_id || 'direct')})</div>
    <div class="status-bar">
      <span>Trạng thái hiện tại</span>
      <strong>${escapeHtml(booking.status)}</strong>
    </div>
    <div class="info">
      <div><span>Khách hàng</span><strong>${escapeHtml(booking.guest_name)}</strong></div>
      <div><span>Dịch vụ</span><strong>${escapeHtml(booking.sku_code)} — ${escapeHtml(booking.sku_name)}</strong></div>
      <div><span>Lịch hẹn</span><strong>${escapeHtml(formatScheduleLabel(booking))}</strong></div>
      <div><span>Tổng tiền</span><strong>${escapeHtml(formatVnd(booking.total_amount_vnd))}</strong></div>
    </div>
    ${booking.status === 'PENDING_STAFF' ? `<button class="primary" onclick="runAction({action:'approve'})">✅ Duyệt chốt đơn (CONFIRMED)</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button class="primary" onclick="runAction({action:'checkin'})">🏁 Xác nhận khách đã đến (Check-in QR)</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button onclick="runAction({action:'reschedule', newCheckInDate:'${nextDate}', newTimeSlot:'${escapeHtml(booking.time_slot || '')}'})">📅 Dời nhanh +2 ngày (${escapeHtml(formatDateShortVi(nextDate))})</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button class="danger" onclick="runAction({action:'cancel', reason:'Lễ tân đánh dấu huỷ trên trang tracking'})">❌ Huỷ đơn & Hoàn tồn kho</button>` : ''}
    <a class="back" href="${escapeHtml(originUrl)}/">← Quay về Sales Demo Dashboard</a>
  </div>
  <script>
    async function runAction(payload) {
      const res = await fetch('${escapeHtml(apiActionUrl)}', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) window.location.reload();
      else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || 'Thao tác không thành công');
      }
    }
  </script>
</body>
</html>`;
}

function buildOverviewPayload(brandId, scope = 'brand', originUrl = BASE_URL) {
  const activeBrand = getBrand(brandId);
  const brandSettings = getBrandSettings(activeBrand.id);
  const allSettings = db.prepare('SELECT * FROM brand_settings').all();
  const botInfo = getLiveBotInfo();

  const whereBrand = scope === 'all' ? '' : 'WHERE brand_id = ?';
  const params = scope === 'all' ? [] : [activeBrand.id];

  const totalClicks = db.prepare(`SELECT COALESCE(SUM(CASE WHEN clicks_count > 0 THEN clicks_count ELSE 1 END), 0) as c FROM utm_clicks ${whereBrand}`).get(...params).c;
  const scopedLeads = db.prepare(`SELECT * FROM leads ${whereBrand} ORDER BY last_active_at DESC`).all(...params);
  const scopedBookings = db.prepare(`SELECT * FROM bookings ${whereBrand} ORDER BY created_at DESC`).all(...params);

  const confirmedBookings = scopedBookings.filter((b) => ['CONFIRMED', 'RESCHEDULED', 'CHECKED_IN'].includes(b.status));
  const checkedInBookings = scopedBookings.filter((b) => b.status === 'CHECKED_IN');
  const pendingBookings = scopedBookings.filter((b) => b.status === 'PENDING_STAFF');
  const cancelledBookings = scopedBookings.filter((b) => b.status === 'CANCELLED');

  const confirmedRevenueVnd = confirmedBookings.reduce((s, b) => s + Number(b.total_amount_vnd || 0), 0);
  const checkedInRevenueVnd = checkedInBookings.reduce((s, b) => s + Number(b.total_amount_vnd || 0), 0);

  const byFlow = db.prepare(`
    SELECT
      flow_origin,
      COUNT(*) as total_bookings,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN 1 ELSE 0 END) as confirmed_count,
      SUM(CASE WHEN status = 'PENDING_STAFF' THEN 1 ELSE 0 END) as pending_count,
      SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) as cancelled_count,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN total_amount_vnd ELSE 0 END) as confirmed_revenue_vnd
    FROM bookings
    ${whereBrand}
    GROUP BY flow_origin
    ORDER BY confirmed_revenue_vnd DESC
  `).all(...params);

  const byUtmSource = db.prepare(`
    SELECT
      utm_source,
      utm_campaign,
      flow_origin,
      COUNT(*) as total_bookings,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN 1 ELSE 0 END) as confirmed_count,
      SUM(CASE WHEN status = 'CHECKED_IN' THEN 1 ELSE 0 END) as checked_in_count,
      SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) as cancelled_count,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN total_amount_vnd ELSE 0 END) as confirmed_revenue_vnd
    FROM bookings
    ${whereBrand}
    GROUP BY utm_source, utm_campaign, flow_origin
    ORDER BY confirmed_revenue_vnd DESC
  `).all(...params);

  const promoPosts = db.prepare('SELECT * FROM promo_posts WHERE brand_id = ? ORDER BY id DESC').all(activeBrand.id);
  const radarOpportunities = db.prepare('SELECT * FROM radar_opportunities WHERE brand_id = ? ORDER BY id DESC').all(activeBrand.id);
  const brandLeads = db.prepare('SELECT * FROM leads WHERE brand_id = ? ORDER BY last_active_at DESC').all(activeBrand.id);
  const nurtureLogs = db.prepare('SELECT * FROM nurture_logs WHERE brand_id = ? ORDER BY id DESC LIMIT 30').all(activeBrand.id);
  const skuInventoryToday = getBrandInventorySnapshot(activeBrand.id, getTodayVnIso());

  const botDeepLink = botInfo.hasRealBot
    ? `https://t.me/${botInfo.botUsername}?start=brand_${activeBrand.id}`
    : `${originUrl}/promo?brand=${activeBrand.id}&utm_source=qr_demo`;

  return {
    brands: BRANDS,
    platforms: PLATFORMS,
    activeBrand,
    brandSettings,
    allSettings,
    botInfo: {
      ...botInfo,
      hasLlmKey: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()),
      botDeepLink,
      promoUrl: `${originUrl}/promo?brand=${activeBrand.id}&utm_source=sales_demo&utm_campaign=${activeBrand.id}`
    },
    kpis: {
      scope,
      totalClicks,
      totalLeads: scopedLeads.length,
      hesitatingLeadsCount: scopedLeads.filter((l) => l.stage === 'HESITATING').length,
      confirmedBookingsCount: confirmedBookings.length,
      checkedInCount: checkedInBookings.length,
      pendingApprovalCount: pendingBookings.length,
      cancelledCount: cancelledBookings.length,
      confirmedRevenueVnd,
      checkedInRevenueVnd
    },
    byFlow,
    byUtmSource,
    skuInventoryToday,
    promoPosts,
    radarOpportunities,
    leads: brandLeads,
    bookings: scopedBookings,
    nurtureLogs
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const rawUrl = new URL(req.url, 'http://localhost');
    let pathname = rawUrl.pathname;
    if (APP_BASE_PATH && pathname === APP_BASE_PATH) pathname = '/';
    else if (APP_BASE_PATH && pathname.startsWith(`${APP_BASE_PATH}/`)) {
      pathname = pathname.slice(APP_BASE_PATH.length);
    }

    const originUrl = getRequestOrigin(req);

    // Healthcheck
    if (req.method === 'GET' && pathname === '/api/health') {
      const botInfo = getLiveBotInfo();
      return sendJson(res, 200, {
        ok: true,
        service: 'vn-booking-sales-demo',
        hasRealBot: botInfo.hasRealBot,
        botUsername: botInfo.botUsername,
        brandsCount: BRANDS.length
      });
    }

    // 1. UTM Tracking Bridge (/go)
    if (req.method === 'GET' && pathname === '/go') {
      const existingCid = rawUrl.searchParams.get('cid') || '';
      const brandId = getBrand(rawUrl.searchParams.get('brand') || '').id;
      const skuCode = rawUrl.searchParams.get('sku') || '';
      const flowType = rawUrl.searchParams.get('flow') || 'inbound';
      const platform = rawUrl.searchParams.get('platform') || 'telegram';
      const utmSource = rawUrl.searchParams.get('utm_source') || 'direct';
      const utmMedium = rawUrl.searchParams.get('utm_medium') || 'link';
      const utmCampaign = rawUrl.searchParams.get('utm_campaign') || `${brandId}_campaign`;
      const utmContent = rawUrl.searchParams.get('utm_content') || (skuCode ? `sku_${skuCode}` : '');
      const utmTerm = rawUrl.searchParams.get('utm_term') || '';
      const forceSim = rawUrl.searchParams.get('sim') === '1';

      let clickId = existingCid;
      let existingRow = clickId ? db.prepare('SELECT * FROM utm_clicks WHERE click_id = ?').get(clickId) : null;
      if (existingRow) {
        db.prepare('UPDATE utm_clicks SET clicks_count = clicks_count + 1, user_agent = ? WHERE click_id = ?')
          .run(req.headers['user-agent'] || '', clickId);
      } else {
        clickId = existingCid || `cid_${crypto.randomBytes(3).toString('hex')}`;
        db.prepare(`
          INSERT INTO utm_clicks (
            click_id, brand_id, sku_code, flow_type, platform,
            utm_source, utm_medium, utm_campaign, utm_content, utm_term, user_agent, clicks_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(
          clickId, brandId, skuCode, flowType, platform,
          utmSource, utmMedium, utmCampaign, utmContent, utmTerm, req.headers['user-agent'] || ''
        );
      }

      const botInfo = getLiveBotInfo();
      if (botInfo.hasRealBot && !forceSim && platform === 'telegram') {
        res.writeHead(302, { Location: `https://t.me/${botInfo.botUsername}?start=${encodeURIComponent(clickId)}` });
        res.end();
        return;
      }

      const redirectUrl = `${originUrl}/?sim_cid=${encodeURIComponent(clickId)}&brand=${encodeURIComponent(existingRow?.brand_id || brandId)}&platform=${encodeURIComponent(platform)}`;
      res.writeHead(302, { Location: redirectUrl });
      res.end();
      return;
    }

    // 2. Vietnamese Brand Micro-Landing Page (/promo)
    if (req.method === 'GET' && pathname === '/promo') {
      const brand = getBrand(rawUrl.searchParams.get('brand') || '');
      return sendHtml(res, 200, renderPromoLandingPage(brand, rawUrl.searchParams, originUrl));
    }

    // 3. Static assets (dist/assets/* & public/assets/*)
    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const safeName = path.basename(pathname);
      const distAsset = path.join(distDir, 'assets', safeName);
      const pubAsset = path.join(publicDir, 'assets', safeName);
      const filePath = fs.existsSync(distAsset) ? distAsset : fs.existsSync(pubAsset) ? pubAsset : null;
      if (!filePath) return sendHtml(res, 404, 'Not found');

      const ext = path.extname(safeName).toLowerCase();
      const mimeMap = {
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.svg': 'image/svg+xml'
      };
      res.writeHead(200, {
        'Content-Type': mimeMap[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600'
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // 4. Voucher & Staff 1-Tap Tracking Pages
    if (req.method === 'GET' && pathname.startsWith('/voucher/')) {
      const refCode = decodeURIComponent(pathname.replace('/voucher/', ''));
      const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
      if (!booking) return sendHtml(res, 404, '<h1>Không tìm thấy mã đặt chỗ</h1>');
      const html = await renderVoucherPage(booking, originUrl);
      return sendHtml(res, 200, html);
    }

    if (req.method === 'GET' && pathname.startsWith('/track/')) {
      const refCode = decodeURIComponent(pathname.replace('/track/', ''));
      const booking = db.prepare('SELECT * FROM bookings WHERE ref_code = ?').get(refCode);
      if (!booking) return sendHtml(res, 404, '<h1>Không tìm thấy phiếu đặt chỗ</h1>');
      return sendHtml(res, 200, renderTrackPage(booking, originUrl));
    }

    // 5. Overview & Brand Settings
    if (req.method === 'GET' && pathname === '/api/overview') {
      const brandId = rawUrl.searchParams.get('brand') || '';
      const scope = rawUrl.searchParams.get('scope') === 'all' ? 'all' : 'brand';
      const payload = buildOverviewPayload(brandId, scope, originUrl);
      payload.botInfo.botQrDataUrl = await QRCode.toDataURL(payload.botInfo.botDeepLink, { width: 220, margin: 1 });
      return sendJson(res, 200, payload);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/brands/') && pathname.endsWith('/settings')) {
      const brandId = pathname.replace('/api/brands/', '').replace('/settings', '');
      const body = await readJsonBody(req);
      const updated = setBrandSettings(getBrand(brandId).id, {
        confirmMode: body.confirmMode,
        isDefaultBotBrand: body.isDefaultBotBrand
      });
      return sendJson(res, 200, { ok: true, brandSettings: updated });
    }

    // 6. Availability Check
    if (req.method === 'GET' && pathname === '/api/availability') {
      const brandId = rawUrl.searchParams.get('brand') || '';
      const skuCode = rawUrl.searchParams.get('sku') || '';
      const checkInDate = rawUrl.searchParams.get('check_in') || getTodayVnIso();
      const checkOutDate = rawUrl.searchParams.get('check_out') || '';
      const timeSlot = rawUrl.searchParams.get('slot') || '';
      const guestsCount = Number(rawUrl.searchParams.get('guests') || 2);
      const result = checkSkuAvailability({ brandId, skuCode, checkInDate, checkOutDate, timeSlot, guestsCount });
      return sendJson(res, 200, result);
    }

    // 7. 3 Acquisition & Retention Flows
    if (req.method === 'POST' && pathname === '/api/flows/promo/generate') {
      const body = await readJsonBody(req);
      const resData = await generatePromoPost({
        brandId: body.brandId,
        skuCode: body.skuCode,
        utmSource: body.utmSource || 'facebook_ads',
        utmCampaign: body.utmCampaign || 'promo_campaign',
        platformTarget: body.platformTarget || 'Facebook / Telegram Channel',
        baseUrl: originUrl
      });
      return sendJson(res, 200, { ok: true, ...resData });
    }

    if (req.method === 'POST' && pathname === '/api/flows/radar/analyze') {
      const body = await readJsonBody(req);
      const resData = await analyzeRadarPost({
        brandId: body.brandId,
        groupName: body.groupName || 'Cộng đồng Telegram',
        authorName: body.authorName || 'Khách hỏi',
        authorHandle: body.authorHandle || '',
        messageText: body.messageText || '',
        baseUrl: originUrl
      });
      return sendJson(res, 200, { ok: true, ...resData });
    }

    if (req.method === 'POST' && pathname === '/api/flows/nurture/trigger') {
      const body = await readJsonBody(req);
      const resData = await triggerLeadNurtureStep({
        leadId: body.leadId,
        stepKey: body.stepKey || '+30p',
        offerSkuCode: body.offerSkuCode || '',
        baseUrl: originUrl
      });
      return sendJson(res, resData.ok ? 200 : 400, resData);
    }

    if (req.method === 'POST' && pathname === '/api/flows/nurture/campaign') {
      const body = await readJsonBody(req);
      const resData = await sendNurtureOfferCampaign({
        brandId: getBrand(body.brandId).id,
        leadIds: Array.isArray(body.leadIds) ? body.leadIds : [],
        offerSkuCode: body.offerSkuCode || '',
        baseUrl: originUrl
      });
      return sendJson(res, 200, resData);
    }

    // 8. Live Inbox & Multi-Channel Simulator
    if (req.method === 'GET' && pathname === '/api/inbox/thread') {
      const leadId = rawUrl.searchParams.get('lead_id') || '';
      const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(leadId);
      const bookings = db.prepare('SELECT * FROM bookings WHERE lead_id = ? ORDER BY created_at DESC').all(leadId);
      return sendJson(res, 200, { lead, messages, bookings });
    }

    if (req.method === 'POST' && pathname === '/api/inbox/sim-start') {
      const body = await readJsonBody(req);
      const brand = getBrand(body.brandId || '');
      const platform = ['telegram', 'zalo', 'whatsapp'].includes(body.platform) ? body.platform : 'telegram';
      const chatMode = ['BOT_AUTO', 'STAFF_1ON1', 'BOT_TO_STAFF'].includes(body.chatMode) ? body.chatMode : 'BOT_AUTO';
      const payload = body.clickId
        ? `/start ${body.clickId}`
        : body.skuCode
          ? ''
          : `/start brand_${brand.id}`;

      const result = await handleCustomerAction({
        brandId: brand.id,
        platform,
        isSimulated: 1,
        fullName: body.fullName || `Khách test (${platform.toUpperCase()})`,
        username: body.username || `demo_${crypto.randomBytes(2).toString('hex')}`,
        text: body.initialText || payload || `/start brand_${brand.id}`,
        callbackData: body.skuCode ? `cb:pick_sku:${body.skuCode}` : '',
        baseUrl: originUrl
      });

      const latestLead = db
        .prepare('SELECT * FROM leads WHERE brand_id = ? ORDER BY last_active_at DESC, rowid DESC LIMIT 1')
        .get(brand.id);

      if (latestLead && chatMode !== 'BOT_AUTO') {
        await switchLeadChatMode({
          leadId: latestLead.lead_id,
          chatMode,
          reason: body.handoffReason || 'Khởi tạo trực tiếp theo kịch bản demo'
        });
      }

      const finalLead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(latestLead.lead_id);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(finalLead.lead_id);
      const bookings = db.prepare('SELECT * FROM bookings WHERE lead_id = ? ORDER BY created_at DESC').all(finalLead.lead_id);
      return sendJson(res, 200, { ok: true, result, lead: finalLead, messages, bookings });
    }

    if (req.method === 'POST' && pathname === '/api/inbox/customer-action') {
      const body = await readJsonBody(req);
      const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(body.leadId);
      if (!lead) return sendJson(res, 404, { error: 'Không tìm thấy khách hàng' });
      const result = await handleCustomerAction({
        leadId: lead.lead_id,
        chatId: lead.chat_id,
        brandId: lead.brand_id,
        platform: lead.platform,
        isSimulated: lead.is_simulated,
        text: body.text || '',
        callbackData: body.callbackData || '',
        baseUrl: originUrl
      });
      const updatedLead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(lead.lead_id);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(lead.lead_id);
      const bookings = db.prepare('SELECT * FROM bookings WHERE lead_id = ? ORDER BY created_at DESC').all(lead.lead_id);
      return sendJson(res, 200, { ok: true, result, lead: updatedLead, messages, bookings });
    }

    if (req.method === 'POST' && pathname === '/api/inbox/staff-reply') {
      const body = await readJsonBody(req);
      const resData = await sendStaffReply({ leadId: body.leadId, text: body.text });
      if (!resData.ok) return sendJson(res, 400, resData);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(body.leadId);
      const bookings = db.prepare('SELECT * FROM bookings WHERE lead_id = ? ORDER BY created_at DESC').all(body.leadId);
      return sendJson(res, 200, { ok: true, lead: resData.lead, messages, bookings });
    }

    if (req.method === 'POST' && pathname === '/api/inbox/mode') {
      const body = await readJsonBody(req);
      const resData = await switchLeadChatMode({
        leadId: body.leadId,
        chatMode: body.chatMode,
        reason: body.reason || ''
      });
      if (!resData.ok) return sendJson(res, 400, resData);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(body.leadId);
      return sendJson(res, 200, { ok: true, lead: resData.lead, messages });
    }

    // 9. Bookings CRUD (Manual from 1-1 Inbox + Approve / Reschedule / Cancel / Check-in)
    if (req.method === 'POST' && pathname === '/api/bookings/manual') {
      const body = await readJsonBody(req);
      const resData = createBookingRecord({
        brandId: body.brandId,
        leadId: body.leadId,
        skuCode: body.skuCode,
        checkInDate: body.checkInDate || getTodayVnIso(),
        checkOutDate: body.checkOutDate || '',
        timeSlot: body.timeSlot || '',
        guestsCount: Number(body.guestsCount || 2),
        guestName: body.guestName || '',
        guestPhone: body.guestPhone || '',
        notes: body.notes || 'Tạo & chốt trực tiếp từ Nhân viên 1-1',
        forceStaffConfirm: body.forceStaffConfirm !== false
      });
      if (!resData.ok) return sendJson(res, 409, resData);
      await notifyLeadBookingUpdate({ actionType: 'MANUAL_CREATE', booking: resData.booking, baseUrl: originUrl });
      return sendJson(res, 200, resData);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bookings/') && pathname.endsWith('/action')) {
      const refCode = decodeURIComponent(pathname.replace('/api/bookings/', '').replace('/action', ''));
      const body = await readJsonBody(req);
      const action = body.action;
      let resData = null;

      if (action === 'approve') {
        resData = approvePendingBooking(refCode);
        if (resData.ok) await notifyLeadBookingUpdate({ actionType: 'APPROVE', booking: resData.booking, baseUrl: originUrl });
      } else if (action === 'reschedule') {
        resData = rescheduleBooking(refCode, {
          newCheckInDate: body.newCheckInDate,
          newCheckOutDate: body.newCheckOutDate || '',
          newTimeSlot: body.newTimeSlot || '',
          actor: body.actor || 'staff'
        });
        if (resData.ok) await notifyLeadBookingUpdate({ actionType: 'RESCHEDULE', booking: resData.booking, baseUrl: originUrl });
      } else if (action === 'cancel') {
        resData = cancelBooking(refCode, { reason: body.reason || '', actor: body.actor || 'staff' });
        if (resData.ok) await notifyLeadBookingUpdate({ actionType: 'CANCEL', booking: resData.booking, baseUrl: originUrl });
      } else if (action === 'checkin') {
        resData = checkInBooking(refCode);
        if (resData.ok) await notifyLeadBookingUpdate({ actionType: 'CHECK_IN', booking: resData.booking, baseUrl: originUrl });
      } else {
        return sendJson(res, 400, { error: 'Hành động không hợp lệ' });
      }

      if (!resData.ok) return sendJson(res, 400, resData);
      return sendJson(res, 200, resData);
    }

    // 10. CSV Export & Demo Reset
    if (req.method === 'GET' && pathname === '/api/export-csv') {
      const brandParam = rawUrl.searchParams.get('brand') || 'all';
      const bookings = brandParam !== 'all'
        ? db.prepare('SELECT * FROM bookings WHERE brand_id = ? ORDER BY created_at DESC').all(brandParam)
        : db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all();

      const header = [
        'Ma_Booking', 'Thương_Hiệu', 'Kênh', 'Khách_Hàng', 'SKU', 'Dịch_Vụ',
        'Lịch_Hẹn', 'Lịch_Cũ_Nếu_Dời', 'Số_Khách', 'Tổng_Tiền_VND',
        'Trạng_Thai', 'Cách_Chốt', 'Luồng', 'Click_ID', 'UTM_Source', 'UTM_Campaign', 'Lý_Do_Huỷ'
      ];
      const rows = bookings.map((b) => [
        b.ref_code, getBrand(b.brand_id).shortName, b.platform, b.guest_name, b.sku_code, b.sku_name,
        formatScheduleLabel(b), b.previous_schedule, b.guests_count, b.total_amount_vnd,
        b.status, b.confirm_source, b.flow_origin, b.first_click_id, b.utm_source, b.utm_campaign, b.cancel_reason
      ]);
      const csv = '\uFEFF' + [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="doi_soat_utm_${brandParam}.csv"`
      });
      res.end(csv);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/demo/reset') {
      resetAllDemoData(originUrl);
      return sendJson(res, 200, { ok: true });
    }

    // 11. Serve React SPA
    if (
      req.method === 'GET' &&
      (pathname === '/' || pathname === '/index.html' || pathname === '/inbox' || pathname === '/flows' || pathname === '/attribution')
    ) {
      const spaPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(spaPath)) {
        return sendHtml(res, 503, '<h1>Đang build frontend (chạy npm run build)...</h1>');
      }
      return sendHtml(res, 200, fs.readFileSync(spaPath, 'utf8'));
    }

    sendHtml(res, 404, '<h1>404 Not Found</h1>');
  } catch (err) {
    console.error('[Server Error]', err);
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`✅ [VN Booking Demo Server] Listening on port ${PORT} (BASE_URL: ${BASE_URL})`);
  startTelegramBotIfConfigured(BASE_URL);
});
