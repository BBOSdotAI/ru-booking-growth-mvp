import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

import {
  PLATFORMS,
  addDaysIso,
  formatDateShortVi,
  formatVnd,
  getAllBrands,
  getBrand,
  getTodayVnIso
} from './catalogData.js';
import {
  approveLearningProposal,
  db,
  deleteCustomBrand,
  getBrandSettings,
  getKnowledgePolicies,
  getLatestEvaluationRun,
  getMediaAssets,
  getRepSession,
  listActiveRules,
  listDecisionTraces,
  listLearningProposals,
  listRepSessions,
  normalizeRepId,
  rejectLearningProposal,
  rollbackRuleVersion,
  saveCustomBrand,
  saveEvaluationRun,
  setBrandSettings,
  upsertKnowledgePolicy
} from './db.js';
import {
  ensureRepSeeded,
  resetRepDemoData,
  seedAllIndustriesData,
  seedSingleCustomBrand
} from './seedData.js';
import {
  approvePendingBooking,
  buildVietQrInfo,
  cancelBooking,
  checkInBooking,
  checkSkuAvailability,
  createBookingRecord,
  formatScheduleLabel,
  getBrandInventorySnapshot,
  recordBookingDeposit,
  rescheduleBooking
} from './bookingEngine.js';
import { analyzeRadarPost, extractCustomBrandFromInput, generatePromoPost, runGroundedHarnessLlmFallback, runOptionalLlmWithBrand } from './aiService.js';
import {
  ensureIntentEngineSeeded,
  evaluateRadarMessage,
  getIntentEngineDashboard,
  getIntentEngineSummary,
  normalizeViText,
  resolveChatIntent
} from './intentEngine.js';
import {
  handleCustomerAction,
  notifyLeadBookingUpdate,
  sendNurtureOfferCampaign,
  sendStaffReply,
  switchLeadChatMode,
  triggerLeadNurtureStep
} from './botEngine.js';
import { getLiveBotInfo, startTelegramBotIfConfigured } from './telegramPoller.js';
import { broadcastEvent, subscribeSse } from './realtimeBus.js';
import { createInitialContext, normalizeContext, runSalesHarnessTurn, validateAndSanitizeReply } from './salesHarness.js';
import { BENCHMARK_CLOCK_ISO, buildFixtureForCase, parseMaster500Markdown, runFull500Benchmark } from './evalSuite500.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');
const distDir = path.join(__dirname, '..', 'dist');

const PORT = Number(process.env.PORT || 3456);
const APP_BASE_PATH = (process.env.APP_BASE_PATH || '/vn-booking').replace(/\/$/, '');
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const SALES_PIN = (process.env.SALES_PIN || '8888').trim();
const MAX_BODY_BYTES = 256 * 1024;

seedAllIndustriesData(BASE_URL, { repId: 'main' });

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
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error('Payload quá lớn (> 256KB)');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeTrackToken(refCode) {
  return crypto
    .createHmac('sha256', `${SALES_PIN}:vn-booking-track`)
    .update(String(refCode))
    .digest('hex')
    .slice(0, 12);
}

function verifySalesPin(req, rawUrl, body) {
  const headerPin = String(req.headers['x-sales-pin'] || '').trim();
  const queryPin = String(rawUrl.searchParams.get('pin') || '').trim();
  const bodyPin = String(body?.pin || '').trim();
  return headerPin === SALES_PIN || queryPin === SALES_PIN || bodyPin === SALES_PIN;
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

function renderPromoLandingPage(brand, queryParams, originUrl, repId = 'main') {
  const botInfo = getLiveBotInfo();
  const cleanRep = normalizeRepId(repId);
  const utmSource = queryParams.get('utm_source') || 'promo_landing';
  const utmMedium = queryParams.get('utm_medium') || 'micro_page';
  const utmCampaign = queryParams.get('utm_campaign') || `${brand.id}_showcase`;

  const cardsHtml = brand.skus
    .map((sku) => {
      const baseQuery = new URLSearchParams({
        rep: cleanRep,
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

  const allBrands = getAllBrands(cleanRep);
  const brandTabs = allBrands
    .map(
      (b) =>
        `<a class="tab ${b.id === brand.id ? 'active' : ''}" href="${escapeHtml(`${originUrl}/promo?rep=${cleanRep}&brand=${b.id}&utm_source=${encodeURIComponent(utmSource)}`)}">${escapeHtml(b.shortName)}</a>`
    )
    .join('');

  const coverImgHtml = brand.coverImage
    ? `<img class="brand-cover" src="${escapeHtml(`${originUrl}${brand.coverImage}`)}" alt="${escapeHtml(brand.name)}" />`
    : `<div class="brand-monogram">${escapeHtml(brand.shortName.slice(0, 2).toUpperCase())}</div>`;

  const utmSourceDisplayMap = {
    promo_landing: 'Trang Giới thiệu',
    sales_demo: 'QR Demo Sale',
    qr_demo: 'Quét QR Trực tiếp',
    facebook_ads: 'Facebook Ads',
    tiktok_ads: 'TikTok Ads',
    zalo_ads: 'Zalo Ads'
  };
  const utmSourceDisplay = utmSourceDisplayMap[utmSource] || utmSource;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(brand.name)} — Đặt lịch trực tiếp &amp; Theo dõi UTM</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314161A'/%3E%3Ctext x='16' y='21.5' font-family='serif' font-size='16' font-weight='600' text-anchor='middle' fill='%23FAF9F6'%3EB%3C/text%3E%3C/svg%3E" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,500;0,6..72,600;1,6..72,400&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #F5F4EF; color: #141413; padding: 32px 16px 64px; -webkit-font-smoothing: antialiased; }
    .container { max-width: 1000px; margin: 0 auto; }
    .tabs { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-bottom: 24px; }
    .tab { text-decoration: none; padding: 7px 14px; border-radius: 9999px; font-size: 12.5px; font-weight: 500; border: 1px solid #DAD7CC; background: #FFFFFF; color: #5E5C55; transition: all 0.15s ease; }
    .tab:hover { border-color: #141413; color: #141413; }
    .tab.active { background: #141413; color: #F5F4EF; border-color: #141413; }
    .hero-card { background: #FFFFFF; border: 1px solid #DAD7CC; border-radius: 12px; padding: 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 20px; }
    .brand-cover { width: 92px; height: 92px; border-radius: 12px; object-fit: cover; border: 1px solid #E5E3DC; flex-shrink: 0; }
    .brand-monogram { width: 92px; height: 92px; border-radius: 12px; background: #141413; color: #F5F4EF; font-family: "Newsreader", Georgia, serif; font-weight: 600; font-size: 30px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .hero-meta { flex: 1; min-width: 240px; }
    .pill { display: inline-block; padding: 3px 10px; border-radius: 9999px; border: 1px solid #DAD7CC; background: #FAF9F6; font-family: "JetBrains Mono", monospace; font-size: 11px; font-weight: 500; color: #2563EB; margin-bottom: 10px; }
    h1 { font-family: "Newsreader", Georgia, serif; font-size: 34px; font-weight: 500; letter-spacing: -0.02em; margin-bottom: 6px; line-height: 1.15; color: #141413; }
    .sub { color: #5E5C55; font-size: 13.5px; line-height: 1.5; margin-bottom: 6px; }
    .policy { color: #5E5C55; font-size: 12.5px; line-height: 1.45; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; margin-top: 20px; }
    .card { background: #FFFFFF; border: 1px solid #DAD7CC; border-radius: 12px; padding: 20px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; }
    .sku-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .badge { background: #F5F4EF; border: 1px solid #E5E3DC; color: #141413; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 8px; font-family: "JetBrains Mono", ui-monospace, monospace; }
    .stock { font-size: 11.5px; color: #087868; font-weight: 500; }
    h3 { font-family: "Be Vietnam Pro", sans-serif; font-size: 16px; font-weight: 600; margin-bottom: 6px; color: #141413; }
    .price { font-family: "JetBrains Mono", monospace; font-size: 19px; font-weight: 600; color: #141413; margin-bottom: 8px; font-variant-numeric: tabular-nums; }
    .price span { font-family: "Inter", sans-serif; font-size: 12.5px; font-weight: 400; color: #5E5C55; }
    .desc { font-size: 13px; color: #5E5C55; line-height: 1.5; }
    .btn-group { display: flex; flex-direction: column; gap: 8px; }
    .btn { display: flex; align-items: center; justify-content: center; text-decoration: none; height: 38px; border-radius: 8px; font-size: 13px; font-weight: 500; }
    .btn.primary { background: #141413; color: #F5F4EF; }
    .btn.outline { background: #FFFFFF; color: #141413; border: 1px solid #DAD7CC; }
    .foot { text-align: center; margin-top: 28px; font-size: 12px; color: #5E5C55; font-family: "JetBrains Mono", monospace; }
  </style>
</head>
<body>
  <div class="container">
    <div class="tabs">${brandTabs}</div>
    <div class="hero-card">
      ${coverImgHtml}
      <div class="hero-meta">
        <div class="pill">${escapeHtml(brand.industryLabel || brand.industry)} · ${escapeHtml(utmSourceDisplay)}</div>
        <h1>${escapeHtml(brand.name)}</h1>
        <p class="sub">${escapeHtml(brand.tagline)} — ${escapeHtml(brand.address || brand.location)}</p>
        <p class="policy">${escapeHtml(brand.policies)}</p>
      </div>
    </div>
    <div class="grid">${cardsHtml}</div>
    <div class="foot">
      Hotline: ${escapeHtml(brand.hotline || '1900 8868')} · Liên kết đặt chỗ theo dõi UTM tự động
    </div>
  </div>
</body>
</html>`;
}

async function renderVoucherPage(booking, originUrl) {
  const brand = getBrand(booking.brand_id);
  const botInfo = getLiveBotInfo();
  const settings = getBrandSettings(booking.brand_id, booking.rep_id || 'main');
  const trackToken = makeTrackToken(booking.ref_code);
  const trackUrlForStaffQr = `${originUrl}/track/${encodeURIComponent(booking.ref_code)}?t=${trackToken}`;
  const qrDataUrl = await QRCode.toDataURL(trackUrlForStaffQr, { width: 220, margin: 1 });
  const vietQr = booking.deposit_status === 'AWAITING_DEPOSIT' ? buildVietQrInfo(booking, settings) : null;

  const statusMap = {
    CHECKED_IN: { label: 'ĐÃ CHECK-IN HOÀN TẤT', cls: 'done' },
    CONFIRMED: { label: 'ĐÃ XÁC NHẬN GIỮ CHỖ (CONFIRMED)', cls: 'ok' },
    RESCHEDULED: { label: 'ĐÃ DỜI LỊCH (RESCHEDULED)', cls: 'ok' },
    PENDING_STAFF: { label: 'CHỜ NHÂN VIÊN XÁC NHẬN (PENDING)', cls: 'warn' },
    CANCELLED: { label: 'ĐÃ HUỶ ĐẶT CHỖ (CANCELLED)', cls: 'bad' }
  };
  const st = statusMap[booking.status] || { label: booking.status, cls: 'ok' };

  const botLink = botInfo.hasRealBot
    ? `https://t.me/${botInfo.botUsername}?start=brand_${booking.brand_id}__${booking.rep_id || 'main'}`
    : `${originUrl}/promo?brand=${booking.brand_id}`;

  const voucherThumb = brand.coverImage
    ? `<img class="brand-thumb" src="${escapeHtml(`${originUrl}${brand.coverImage}`)}" alt="${escapeHtml(brand.name)}" />`
    : `<div class="brand-thumb-fallback">${escapeHtml(brand.shortName.slice(0, 2).toUpperCase())}</div>`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Thẻ xác nhận #${escapeHtml(booking.ref_code)} — ${escapeHtml(brand.shortName)}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314161A'/%3E%3Ctext x='16' y='21.5' font-family='serif' font-size='16' font-weight='600' text-anchor='middle' fill='%23FAF9F6'%3EB%3C/text%3E%3C/svg%3E" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&family=Newsreader:ital,opsz,wght@0,6..72,500;0,6..72,600&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #F5F4EF; color: #141413; padding: 28px 16px 48px; display: flex; justify-content: center; -webkit-font-smoothing: antialiased; }
    .card { background: #FFFFFF; max-width: 440px; width: 100%; border-radius: 12px; border: 1px solid #DAD7CC; overflow: hidden; }
    .head { padding: 20px 22px 16px; display: flex; align-items: center; gap: 14px; border-bottom: 1px solid #E5E3DC; }
    .brand-thumb { width: 52px; height: 52px; border-radius: 12px; object-fit: cover; border: 1px solid #E5E3DC; flex-shrink: 0; }
    .brand-thumb-fallback { width: 52px; height: 52px; border-radius: 12px; background: #141413; color: #F5F4EF; font-family: "Newsreader", Georgia, serif; font-weight: 600; font-size: 20px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .badge { display: inline-block; background: #F5F4EF; border: 1px solid #E5E3DC; color: #5E5C55; padding: 2px 8px; border-radius: 9999px; font-size: 10.5px; font-weight: 500; margin-bottom: 4px; }
    .head h1 { font-family: "Newsreader", Georgia, serif; font-size: 20px; font-weight: 500; margin-bottom: 2px; line-height: 1.2; color: #141413; }
    .head p { font-size: 12px; color: #5E5C55; line-height: 1.4; }
    .qr-wrap { position: relative; padding: 22px 24px; text-align: center; background: #FAF9F6; border-bottom: 1px dashed #DAD7CC; }
    .qr-wrap::before, .qr-wrap::after { content: ""; position: absolute; bottom: -9px; width: 16px; height: 16px; border-radius: 50%; background: #F5F4EF; border: 1px solid #DAD7CC; }
    .qr-wrap::before { left: -9px; }
    .qr-wrap::after { right: -9px; }
    .qr-frame { display: inline-block; padding: 10px; background: #FFFFFF; border: 1px solid #DAD7CC; border-radius: 12px; }
    .qr-frame img { width: 176px; height: 176px; display: block; }
    .ref { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 17px; font-weight: 600; margin-top: 10px; letter-spacing: -0.02em; color: #141413; }
    .status { display: inline-block; margin-top: 8px; font-size: 11px; font-weight: 600; padding: 4px 12px; border-radius: 9999px; border: 1px solid #E5E3DC; }
    .status.done, .status.ok { background: #FFFFFF; border-color: #DAD7CC; color: #087868; }
    .status.warn { background: #FEF3C7; border-color: #E5E3DC; color: #92400E; }
    .status.bad { background: #FEE2E2; border-color: #E5E3DC; color: #B91C1C; }
    .vietqr { margin: 16px 22px 0; padding: 14px; border-radius: 12px; border: 1px solid #DAD7CC; background: #FAF9F6; text-align: center; font-size: 12.5px; color: #141413; }
    .vietqr img { width: 196px; max-width: 100%; border-radius: 8px; margin: 10px auto; display: block; background: #FFFFFF; padding: 6px; border: 1px solid #DAD7CC; }
    .vietqr-paid { margin: 16px 22px 0; padding: 10px 14px; border-radius: 8px; border: 1px solid #DAD7CC; background: #FAF9F6; color: #087868; font-size: 12.5px; font-weight: 600; text-align: center; }
    .details { padding: 16px 22px; font-size: 13px; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #E5E3DC; gap: 12px; }
    .row:last-child { border-bottom: none; }
    .row span:first-child { color: #5E5C55; }
    .row span:last-child { font-weight: 600; text-align: right; color: #141413; font-variant-numeric: tabular-nums; }
    .actions { padding: 0 22px 22px; }
    .btn { display: block; width: 100%; text-align: center; text-decoration: none; height: 40px; line-height: 40px; border-radius: 8px; font-size: 13px; font-weight: 500; background: #141413; color: #F5F4EF; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      ${voucherThumb}
      <div>
        <div class="badge">${escapeHtml(brand.industryLabel || brand.industry)}</div>
        <h1>${escapeHtml(brand.name)}</h1>
        <p>${escapeHtml(brand.address || brand.location)} · ${escapeHtml(brand.hotline || '1900 8868')}</p>
      </div>
    </div>
    <div class="qr-wrap">
      <div class="qr-frame"><img src="${qrDataUrl}" alt="QR Code" /></div>
      <div class="ref">#${escapeHtml(booking.ref_code)}</div>
      <div class="status ${st.cls}">${escapeHtml(st.label)}</div>
    </div>
    ${vietQr ? `
      <div class="vietqr">
        <strong>Chuyển khoản đặt cọc VietQR (${escapeHtml(formatVnd(vietQr.amountVnd))})</strong>
        <img src="${escapeHtml(vietQr.qrImageUrl)}" alt="VietQR" />
        <div>Ngân hàng <strong>${escapeHtml(vietQr.bankName)}</strong> · STK: <code>${escapeHtml(vietQr.bankAccount)}</code></div>
        <div>Nội dung CK: <code>${escapeHtml(vietQr.transferCode)}</code></div>
      </div>
    ` : ''}
    ${booking.deposit_status === 'DEPOSIT_PAID' ? `
      <div class="vietqr-paid">Đã nhận cọc VietQR: ${escapeHtml(formatVnd(booking.deposit_paid_vnd))}</div>
    ` : ''}
    <div class="details">
      <div class="row"><span>Khách hàng</span><span>${escapeHtml(booking.guest_name)}</span></div>
      <div class="row"><span>Số điện thoại</span><span>${escapeHtml(booking.guest_phone || 'Chưa cập nhật')}</span></div>
      ${booking.guest_cccd_masked ? `<div class="row"><span>CCCD</span><span>${escapeHtml(booking.guest_cccd_masked)}</span></div>` : ''}
      <div class="row"><span>Mã & Dịch vụ</span><span>${escapeHtml(booking.sku_code)} — ${escapeHtml(booking.sku_name)}</span></div>
      <div class="row"><span>Thời gian</span><span>${escapeHtml(formatScheduleLabel(booking))}</span></div>
      ${booking.previous_schedule ? `<div class="row"><span>Lịch cũ (đã dời)</span><span><s>${escapeHtml(booking.previous_schedule)}</s></span></div>` : ''}
      <div class="row"><span>Số khách</span><span>${booking.guests_count} khách</span></div>
      ${booking.weekend_surcharge_vnd > 0 ? `<div class="row"><span>Phụ thu cuối tuần (15%)</span><span>+${escapeHtml(formatVnd(booking.weekend_surcharge_vnd))}</span></div>` : ''}
      <div class="row"><span>Tổng giá trị</span><span><strong>${escapeHtml(formatVnd(booking.total_amount_vnd))}</strong></span></div>
    </div>
    <div class="actions">
      <a class="btn" href="${escapeHtml(botLink)}" target="_blank">${botInfo.hasRealBot ? `Nhắn trợ lý @${escapeHtml(botInfo.botUsername)}` : 'Xem trang dịch vụ'}</a>
    </div>
  </div>
</body>
</html>`;
}

function renderTrackPage(booking, originUrl, { authorized = false, token = '', pin = '' } = {}) {
  const brand = getBrand(booking.brand_id);
  const apiActionUrl = `${originUrl}/api/bookings/${encodeURIComponent(booking.ref_code)}/action`;
  const simDepositUrl = `${originUrl}/api/bookings/${encodeURIComponent(booking.ref_code)}/simulate-deposit`;
  const nextDate = addDaysIso(booking.check_in_date || getTodayVnIso(), 2);

  if (!authorized) {
    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xác thực Lễ tân #${escapeHtml(booking.ref_code)}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314161A'/%3E%3Ctext x='16' y='21.5' font-family='serif' font-size='16' font-weight='600' text-anchor='middle' fill='%23FAF9F6'%3EB%3C/text%3E%3C/svg%3E" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", sans-serif; background: #FAF9F6; color: #14161A; padding: 48px 16px; display: flex; justify-content: center; }
    .card { background: #FFFFFF; max-width: 400px; width: 100%; border-radius: 12px; padding: 24px; border: 1px solid #E5E3DC; text-align: center; }
    h1 { font-size: 18px; font-weight: 600; margin-bottom: 8px; }
    p { font-size: 13px; color: #5C616B; margin-bottom: 16px; line-height: 1.5; }
    input { width: 100%; height: 38px; border-radius: 8px; border: 1px solid #E5E3DC; padding: 0 12px; font-size: 14px; font-family: "JetBrains Mono", monospace; text-align: center; margin-bottom: 10px; }
    button { width: 100%; height: 38px; border-radius: 8px; background: #14161A; color: #FAF9F6; font-weight: 500; font-size: 13px; border: none; cursor: pointer; }
  </style>
</head>
<body>
  <form class="card" method="GET" action="${escapeHtml(`${originUrl}/track/${encodeURIComponent(booking.ref_code)}`)}">
    <h1>Màn hình Lễ tân — #${escapeHtml(booking.ref_code)}</h1>
    <p>Chỉ nhân viên Lễ tân / Sales có mã PIN hoặc quét trực tiếp từ QR nội bộ mới được thao tác duyệt & check-in.</p>
    <input type="password" name="pin" placeholder="Nhập mã PIN Lễ tân / Sales" required />
    <button type="submit">Mở phiếu xử lý</button>
  </form>
</body>
</html>`;
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xử lý đơn #${escapeHtml(booking.ref_code)} — Lễ tân / Sales</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314161A'/%3E%3Ctext x='16' y='21.5' font-family='serif' font-size='16' font-weight='600' text-anchor='middle' fill='%23FAF9F6'%3EB%3C/text%3E%3C/svg%3E" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Newsreader:opsz,wght@6..72,500;6..72,600&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Inter", -apple-system, sans-serif; background: #FAF9F6; color: #14161A; padding: 32px 16px; display: flex; justify-content: center; }
    .card { background: #FFFFFF; max-width: 480px; width: 100%; border-radius: 12px; padding: 24px; border: 1px solid #E5E3DC; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 9999px; border: 1px solid #E5E3DC; font-size: 11px; font-weight: 500; background: #F5F4EF; color: #5C616B; margin-bottom: 10px; }
    h1 { font-family: "Newsreader", Georgia, serif; font-size: 24px; font-weight: 500; margin-bottom: 4px; }
    .sub { font-size: 12px; color: #5C616B; font-family: "JetBrains Mono", monospace; margin-bottom: 16px; }
    .status-bar { padding: 10px 12px; border-radius: 8px; border: 1px solid #E5E3DC; background: #FAF9F6; font-size: 12.5px; display: flex; justify-content: space-between; margin-bottom: 16px; }
    .info { border: 1px solid #E5E3DC; border-radius: 12px; padding: 10px 14px; font-size: 13px; margin-bottom: 18px; }
    .info div { padding: 8px 0; display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #E5E3DC; }
    .info div:last-child { border-bottom: none; }
    .info span { color: #5C616B; }
    button { width: 100%; height: 38px; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; margin-bottom: 8px; font-family: inherit; border: 1px solid #E5E3DC; background: #FFFFFF; color: #14161A; }
    button.primary { background: #14161A; color: #FAF9F6; border-color: #14161A; }
    button.deposit { background: #FAF9F6; color: #087868; border-color: #DAD7CC; font-weight: 600; }
    button.danger { color: #B91C1C; border-color: #E5E3DC; background: #FEE2E2; }
    .back { display: block; text-align: center; color: #5C616B; text-decoration: none; font-size: 12.5px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${escapeHtml(brand.name)}</div>
    <h1>Phiếu đối soát #${escapeHtml(booking.ref_code)}</h1>
    <div class="sub">Kênh: ${escapeHtml(booking.platform.toUpperCase())} · UTM: ${escapeHtml(booking.utm_source)} (${escapeHtml(booking.first_click_id || 'direct')})</div>
    <div class="status-bar">
      <span>Trạng thái hiện tại</span>
      <strong>${escapeHtml(booking.status)} ${booking.deposit_status !== 'NONE' ? `· ${escapeHtml(booking.deposit_status)}` : ''}</strong>
    </div>
    <div class="info">
      <div><span>Khách hàng</span><strong>${escapeHtml(booking.guest_name)}</strong></div>
      <div><span>Số điện thoại</span><strong>${booking.guest_phone ? `<a href="tel:${escapeHtml(booking.guest_phone)}">${escapeHtml(booking.guest_phone)}</a>` : 'Chưa có'}</strong></div>
      ${booking.guest_cccd_masked ? `<div><span>CCCD</span><strong>${escapeHtml(booking.guest_cccd_masked)}</strong></div>` : ''}
      <div><span>Dịch vụ</span><strong>${escapeHtml(booking.sku_code)} — ${escapeHtml(booking.sku_name)}</strong></div>
      <div><span>Lịch hẹn</span><strong>${escapeHtml(formatScheduleLabel(booking))}</strong></div>
      <div><span>Tổng tiền</span><strong>${escapeHtml(formatVnd(booking.total_amount_vnd))}</strong></div>
      ${booking.deposit_required_vnd > 0 ? `<div><span>Cọc VietQR</span><strong>${escapeHtml(formatVnd(booking.deposit_required_vnd))} (${escapeHtml(booking.deposit_status)})</strong></div>` : ''}
    </div>
    ${booking.status === 'PENDING_STAFF' ? `<button class="primary" onclick="runAction({action:'approve'})">Duyệt chốt đơn (CONFIRMED)</button>` : ''}
    ${booking.deposit_status === 'AWAITING_DEPOSIT' && booking.status !== 'CANCELLED' ? `<button class="deposit" onclick="confirmDeposit()">Xác nhận đã nhận cọc VietQR</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button class="primary" onclick="runAction({action:'checkin'})">Xác nhận khách đã đến (Check-in QR)</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button onclick="runAction({action:'reschedule', newCheckInDate:'${nextDate}', newTimeSlot:'${escapeHtml(booking.time_slot || '')}'})">Dời nhanh +2 ngày (${escapeHtml(formatDateShortVi(nextDate))})</button>` : ''}
    ${booking.status !== 'CANCELLED' ? `<button class="danger" onclick="runAction({action:'cancel', reason:'Lễ tân đánh dấu huỷ trên trang tracking'})">Huỷ đơn & Hoàn tồn kho</button>` : ''}
    <a class="back" href="${escapeHtml(`${originUrl}/?rep=${encodeURIComponent(booking.rep_id || 'main')}`)}">← Quay về Bảng điều khiển Sales</a>
  </div>
  <script>
    const authPayload = { t: ${JSON.stringify(token)}, pin: ${JSON.stringify(pin)} };
    async function runAction(payload) {
      const res = await fetch('${escapeHtml(apiActionUrl)}', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, ...authPayload })
      });
      if (res.ok) window.location.reload();
      else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || 'Thao tác không thành công');
      }
    }
    async function confirmDeposit() {
      const res = await fetch('${escapeHtml(simDepositUrl)}', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authPayload)
      });
      if (res.ok) window.location.reload();
      else alert('Không thể ghi nhận cọc');
    }
  </script>
</body>
</html>`;
}

function buildOverviewPayload(repId = 'main', brandId = '', scope = 'brand', originUrl = BASE_URL) {
  const cleanRep = normalizeRepId(repId);
  ensureRepSeeded(cleanRep, originUrl);

  const allBrands = getAllBrands(cleanRep);
  const activeBrand = brandId ? getBrand(brandId) : allBrands[0];
  const brandSettings = getBrandSettings(activeBrand.id, cleanRep);
  const allSettings = db.prepare('SELECT * FROM rep_brand_settings WHERE rep_id = ?').all(cleanRep);
  const botInfo = getLiveBotInfo();

  const whereClause = scope === 'all' ? 'WHERE rep_id = ?' : 'WHERE rep_id = ? AND brand_id = ?';
  const params = scope === 'all' ? [cleanRep] : [cleanRep, activeBrand.id];

  const totalClicks = db
    .prepare(`SELECT COALESCE(SUM(CASE WHEN clicks_count > 0 THEN clicks_count ELSE 1 END), 0) as c FROM utm_clicks ${whereClause}`)
    .get(...params).c;
  const scopedLeads = db.prepare(`SELECT * FROM leads ${whereClause} ORDER BY last_active_at DESC`).all(...params);
  const scopedBookings = db.prepare(`SELECT * FROM bookings ${whereClause} ORDER BY created_at DESC`).all(...params);

  const confirmedBookings = scopedBookings.filter((b) => ['CONFIRMED', 'RESCHEDULED', 'CHECKED_IN'].includes(b.status));
  const checkedInBookings = scopedBookings.filter((b) => b.status === 'CHECKED_IN');
  const pendingBookings = scopedBookings.filter((b) => b.status === 'PENDING_STAFF');
  const cancelledBookings = scopedBookings.filter((b) => b.status === 'CANCELLED');
  const depositPaidBookings = scopedBookings.filter((b) => b.deposit_status === 'DEPOSIT_PAID' && b.status !== 'CANCELLED');

  const confirmedRevenueVnd = confirmedBookings.reduce((s, b) => s + Number(b.total_amount_vnd || 0), 0);
  const checkedInRevenueVnd = checkedInBookings.reduce((s, b) => s + Number(b.total_amount_vnd || 0), 0);
  const totalDepositPaidVnd = depositPaidBookings.reduce((s, b) => s + Number(b.deposit_paid_vnd || 0), 0);
  const pendingRevenueVnd = pendingBookings.reduce((s, b) => s + Number(b.total_amount_vnd || 0), 0);
  const quoteFilterSql = scope === 'brand' ? 'rep_id = ? AND brand_id = ?' : 'rep_id = ?';
  const quoteFilterParams = scope === 'brand' ? [cleanRep, activeBrand.id] : [cleanRep];
  const quotedRevenueVnd = Number(
    db
      .prepare(`SELECT COALESCE(SUM(total_vnd), 0) as total FROM quotes WHERE ${quoteFilterSql} AND status IN ('QUOTED', 'DRAFT')`)
      .get(...quoteFilterParams)?.total || 0
  );
  const latestEvalRun = getLatestEvaluationRun();
  const pendingProposalsCount = Number(
    db
      .prepare("SELECT COUNT(*) as c FROM learning_proposals WHERE rep_id = ? AND status = 'PENDING'")
      .get(cleanRep)?.c || 0
  );

  const byFlow = db.prepare(`
    SELECT
      flow_origin,
      COUNT(*) as total_bookings,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN 1 ELSE 0 END) as confirmed_count,
      SUM(CASE WHEN status = 'PENDING_STAFF' THEN 1 ELSE 0 END) as pending_count,
      SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) as cancelled_count,
      SUM(CASE WHEN status IN ('CONFIRMED','RESCHEDULED','CHECKED_IN') THEN total_amount_vnd ELSE 0 END) as confirmed_revenue_vnd
    FROM bookings
    ${whereClause}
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
    ${whereClause}
    GROUP BY utm_source, utm_campaign, flow_origin
    ORDER BY confirmed_revenue_vnd DESC
  `).all(...params);

  const promoPosts = db
    .prepare('SELECT * FROM promo_posts WHERE rep_id = ? AND brand_id = ? ORDER BY id DESC')
    .all(cleanRep, activeBrand.id);
  const radarOpportunities = db
    .prepare('SELECT * FROM radar_opportunities WHERE rep_id = ? AND brand_id = ? ORDER BY id DESC')
    .all(cleanRep, activeBrand.id);
  const brandLeads = db
    .prepare('SELECT * FROM leads WHERE rep_id = ? AND brand_id = ? ORDER BY last_active_at DESC')
    .all(cleanRep, activeBrand.id);
  const nurtureLogs = db
    .prepare('SELECT * FROM nurture_logs WHERE rep_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 30')
    .all(cleanRep, activeBrand.id);
  const skuInventoryToday = getBrandInventorySnapshot(activeBrand.id, getTodayVnIso(), cleanRep);

  const botDeepLink = botInfo.hasRealBot
    ? `https://t.me/${botInfo.botUsername}?start=brand_${activeBrand.id}__${cleanRep}`
    : `${originUrl}/promo?rep=${cleanRep}&brand=${activeBrand.id}&utm_source=qr_demo`;

  const salesLinkDeepLink = botInfo.hasRealBot
    ? `https://t.me/${botInfo.botUsername}?start=saleslink_${cleanRep}_${SALES_PIN}`
    : '';

  return {
    repId: cleanRep,
    repSession: getRepSession(cleanRep),
    repSessions: listRepSessions(),
    brands: allBrands,
    platforms: PLATFORMS,
    activeBrand,
    brandSettings,
    allSettings,
    botInfo: {
      ...botInfo,
      hasLlmKey: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()),
      botDeepLink,
      salesLinkDeepLink,
      promoUrl: `${originUrl}/promo?rep=${cleanRep}&brand=${activeBrand.id}&utm_source=sales_demo&utm_campaign=${activeBrand.id}`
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
      depositPaidCount: depositPaidBookings.length,
      totalDepositPaidVnd,
      confirmedRevenueVnd,
      checkedInRevenueVnd
    },
    revenueLifecycle: {
      quotedRevenueVnd,
      reservedRevenueVnd: confirmedRevenueVnd + pendingRevenueVnd,
      paidDepositVnd: totalDepositPaidVnd,
      realizedRevenueVnd: checkedInRevenueVnd
    },
    latestEvalRun,
    pendingProposalsCount,
    byFlow,
    byUtmSource,
    skuInventoryToday,
    promoPosts,
    radarOpportunities,
    leads: brandLeads,
    bookings: scopedBookings,
    nurtureLogs,
    intentEngineSummary: getIntentEngineSummary()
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
        brandsCount: getAllBrands('main').length
      });
    }

    if (req.method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#14161A"/><text x="16" y="21.5" font-family="serif" font-size="16" font-weight="600" text-anchor="middle" fill="#FAF9F6">B</text></svg>');
      return;
    }

    // Realtime SSE Stream
    if (req.method === 'GET' && pathname === '/api/events') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      return subscribeSse(req, res, repId);
    }

    // 1. UTM Tracking Bridge (/go)
    if (req.method === 'GET' && pathname === '/go') {
      const existingCid = rawUrl.searchParams.get('cid') || '';
      let repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      let brandId = getBrand(rawUrl.searchParams.get('brand') || '').id;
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
      const existingRow = clickId ? db.prepare('SELECT * FROM utm_clicks WHERE click_id = ?').get(clickId) : null;
      if (existingRow) {
        repId = normalizeRepId(existingRow.rep_id || repId);
        brandId = existingRow.brand_id || brandId;
        db.prepare('UPDATE utm_clicks SET clicks_count = clicks_count + 1, user_agent = ? WHERE click_id = ?')
          .run(req.headers['user-agent'] || '', clickId);
      } else {
        clickId = existingCid || `cid_${crypto.randomBytes(3).toString('hex')}`;
        db.prepare(`
          INSERT INTO utm_clicks (
            click_id, rep_id, brand_id, sku_code, flow_type, platform,
            utm_source, utm_medium, utm_campaign, utm_content, utm_term, user_agent, clicks_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(
          clickId, repId, brandId, skuCode, flowType, platform,
          utmSource, utmMedium, utmCampaign, utmContent, utmTerm, req.headers['user-agent'] || ''
        );
      }

      const botInfo = getLiveBotInfo();
      if (botInfo.hasRealBot && !forceSim && platform === 'telegram') {
        res.writeHead(302, { Location: `https://t.me/${botInfo.botUsername}?start=${encodeURIComponent(clickId)}` });
        res.end();
        return;
      }

      const redirectUrl = `${originUrl}/?rep=${encodeURIComponent(repId)}&sim_cid=${encodeURIComponent(clickId)}&brand=${encodeURIComponent(brandId)}&platform=${encodeURIComponent(platform)}`;
      res.writeHead(302, { Location: redirectUrl });
      res.end();
      return;
    }

    // 2. Vietnamese Brand Micro-Landing Page (/promo)
    if (req.method === 'GET' && pathname === '/promo') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brand = getBrand(rawUrl.searchParams.get('brand') || '');
      return sendHtml(res, 200, renderPromoLandingPage(brand, rawUrl.searchParams, originUrl, repId));
    }

    // 3. Static assets (preserve subdirectories e.g. /assets/rooms/*.jpg safely)
    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const relAsset = path.posix.normalize(pathname.slice('/assets/'.length)).replace(/^\/+/, '');
      if (!relAsset || relAsset === '.' || relAsset.startsWith('..') || relAsset.includes('/../')) {
        return sendHtml(res, 404, 'Not found');
      }
      const distAsset = path.join(distDir, 'assets', relAsset);
      const pubAsset = path.join(publicDir, 'assets', relAsset);
      const clientPubAsset = path.join(__dirname, '..', 'client', 'public', 'assets', relAsset);
      const filePath = fs.existsSync(distAsset)
        ? distAsset
        : fs.existsSync(pubAsset)
          ? pubAsset
          : fs.existsSync(clientPubAsset)
            ? clientPubAsset
            : null;
      if (!filePath) return sendHtml(res, 404, 'Not found');

      const ext = path.extname(relAsset).toLowerCase();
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

    // 4. Customer Voucher & Protected Reception Tracking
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
      const token = String(rawUrl.searchParams.get('t') || '');
      const pin = String(rawUrl.searchParams.get('pin') || '');
      const authorized = token === makeTrackToken(refCode) || pin === SALES_PIN;
      return sendHtml(res, 200, renderTrackPage(booking, originUrl, { authorized, token, pin }));
    }

    // 5. Overview, Brand Settings & Custom Brands (60s)
    if (req.method === 'GET' && pathname === '/api/overview') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brandId = rawUrl.searchParams.get('brand') || '';
      const scope = rawUrl.searchParams.get('scope') === 'all' ? 'all' : 'brand';
      const payload = buildOverviewPayload(repId, brandId, scope, originUrl);
      payload.botInfo.botQrDataUrl = await QRCode.toDataURL(payload.botInfo.botDeepLink, { width: 220, margin: 1 });
      if (payload.botInfo.salesLinkDeepLink) {
        payload.botInfo.salesLinkQrDataUrl = await QRCode.toDataURL(payload.botInfo.salesLinkDeepLink, { width: 200, margin: 1 });
      }
      return sendJson(res, 200, payload);
    }

    if (req.method === 'POST' && pathname === '/api/brands/custom') {
      const body = await readJsonBody(req);
      const repId = normalizeRepId(body.repId || 'main');
      const customBrand = await extractCustomBrandFromInput({
        repId,
        brandName: body.brandName,
        industryArchetype: body.industryArchetype,
        address: body.address,
        hotline: body.hotline,
        rawTextOrMenu: body.rawTextOrMenu,
        websiteUrl: body.websiteUrl
      });
      saveCustomBrand(repId, customBrand);
      seedSingleCustomBrand(originUrl, customBrand, repId);
      broadcastEvent(repId, { type: 'brand_created', brandId: customBrand.id });
      return sendJson(res, 200, { ok: true, brand: customBrand });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/brands/custom/')) {
      const brandId = decodeURIComponent(pathname.replace('/api/brands/custom/', ''));
      const body = await readJsonBody(req);
      if (!verifySalesPin(req, rawUrl, body)) {
        return sendJson(res, 403, { error: 'Mã PIN Sales không đúng (mặc định: 8888)' });
      }
      const repId = normalizeRepId(body.repId || rawUrl.searchParams.get('rep') || 'main');
      const deleted = deleteCustomBrand(repId, brandId);
      return sendJson(res, 200, { ok: true, deleted });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/brands/') && pathname.endsWith('/settings')) {
      const brandId = pathname.replace('/api/brands/', '').replace('/settings', '');
      const body = await readJsonBody(req);
      const repId = normalizeRepId(body.repId || rawUrl.searchParams.get('rep') || 'main');
      const updated = setBrandSettings(
        getBrand(brandId).id,
        {
          confirmMode: body.confirmMode,
          isDefaultBotBrand: body.isDefaultBotBrand,
          requireDeposit: body.requireDeposit,
          depositPercent: body.depositPercent,
          depositFixedVnd: body.depositFixedVnd
        },
        repId
      );
      return sendJson(res, 200, { ok: true, brandSettings: updated });
    }

    // 6. Availability Check
    if (req.method === 'GET' && pathname === '/api/availability') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brandId = rawUrl.searchParams.get('brand') || '';
      const skuCode = rawUrl.searchParams.get('sku') || '';
      const checkInDate = rawUrl.searchParams.get('check_in') || getTodayVnIso();
      const checkOutDate = rawUrl.searchParams.get('check_out') || '';
      const timeSlot = rawUrl.searchParams.get('slot') || '';
      const guestsCount = Number(rawUrl.searchParams.get('guests') || 2);
      const result = checkSkuAvailability({ brandId, skuCode, checkInDate, checkOutDate, timeSlot, guestsCount, repId });
      return sendJson(res, 200, result);
    }

    // 7. 3 Acquisition & Retention Flows
    if (req.method === 'POST' && pathname === '/api/flows/promo/generate') {
      const body = await readJsonBody(req);
      const resData = await generatePromoPost({
        repId: body.repId || 'main',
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
        repId: body.repId || 'main',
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
        repId: body.repId || 'main',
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
      let contextObj = {};
      try {
        contextObj = lead?.context_json ? JSON.parse(lead.context_json) : {};
      } catch {}
      const latestQuote = db
        .prepare('SELECT * FROM quotes WHERE lead_id = ? ORDER BY id DESC LIMIT 1')
        .get(leadId) || null;
      const decisionTraces = listDecisionTraces({ leadId, limit: 25 });
      return sendJson(res, 200, {
        lead,
        messages,
        bookings,
        context: contextObj,
        contextVersion: lead?.context_version || 1,
        latestQuote,
        decisionTraces
      });
    }

    if (req.method === 'POST' && pathname === '/api/inbox/sim-start') {
      const body = await readJsonBody(req);
      const cleanRep = normalizeRepId(body.repId || 'main');
      const brand = getBrand(body.brandId || '');
      const platform = ['telegram', 'zalo', 'whatsapp'].includes(body.platform) ? body.platform : 'telegram';
      const chatMode = ['BOT_AUTO', 'STAFF_1ON1', 'BOT_TO_STAFF'].includes(body.chatMode) ? body.chatMode : 'BOT_AUTO';
      const explicitLeadId = `sim_${cleanRep}_${brand.id}_${crypto.randomBytes(4).toString('hex')}`;
      const payload = body.clickId
        ? `/start ${body.clickId}`
        : body.skuCode
          ? ''
          : `/start brand_${brand.id}__${cleanRep}`;

      const result = await handleCustomerAction({
        leadId: explicitLeadId,
        brandId: brand.id,
        repId: cleanRep,
        platform,
        isSimulated: 1,
        fullName: body.fullName || `Khách test (${platform.toUpperCase()})`,
        username: body.username || `demo_${crypto.randomBytes(2).toString('hex')}`,
        phone: body.phone || '',
        text: body.initialText ? body.initialText : body.skuCode ? '' : payload || `/start brand_${brand.id}__${cleanRep}`,
        callbackData: body.skuCode ? `cb@${brand.id}:pick_sku:${body.skuCode}` : '',
        baseUrl: originUrl
      });

      if (chatMode !== 'BOT_AUTO') {
        await switchLeadChatMode({
          leadId: explicitLeadId,
          chatMode,
          reason: body.handoffReason || 'Khởi tạo trực tiếp theo kịch bản demo'
        });
      }

      const finalLead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(explicitLeadId);
      const messages = db.prepare('SELECT * FROM messages WHERE lead_id = ? ORDER BY id ASC').all(explicitLeadId);
      const bookings = db.prepare('SELECT * FROM bookings WHERE lead_id = ? ORDER BY created_at DESC').all(explicitLeadId);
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
        repId: lead.rep_id,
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

    // 9. Bookings CRUD, VietQR Deposit Simulation & SePay Webhook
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
        forceStaffConfirm: body.forceStaffConfirm !== false,
        repId: body.repId || 'main'
      });
      if (!resData.ok) return sendJson(res, 409, resData);
      await notifyLeadBookingUpdate({ actionType: 'MANUAL_CREATE', booking: resData.booking, baseUrl: originUrl });
      return sendJson(res, 200, resData);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bookings/') && pathname.endsWith('/simulate-deposit')) {
      const refCode = decodeURIComponent(pathname.replace('/api/bookings/', '').replace('/simulate-deposit', ''));
      const body = await readJsonBody(req);
      // If called from /track with ?t or ?pin, verify; dashboard calls without body.t/pin succeed unless strict
      if (body.t !== undefined || body.pin !== undefined) {
        if (body.t !== makeTrackToken(refCode) && body.pin !== SALES_PIN) {
          return sendJson(res, 403, { error: 'Token hoặc PIN lễ tân không hợp lệ' });
        }
      }
      const resData = recordBookingDeposit({
        refCode,
        amountVnd: body.amountVnd || 0,
        txId: body.txId || `sim_vqr_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        gateway: 'VietQR_Instant_Demo',
        rawPayload: body
      });
      if (!resData.ok) return sendJson(res, 404, resData);
      if (!resData.duplicate) {
        await notifyLeadBookingUpdate({ actionType: 'DEPOSIT_PAID', booking: resData.booking, baseUrl: originUrl });
      }
      return sendJson(res, 200, resData);
    }

    if (req.method === 'POST' && pathname === '/api/webhooks/sepay') {
      const sepayKey = (process.env.SEPAY_WEBHOOK_KEY || '').trim();
      if (sepayKey) {
        const auth = String(req.headers['authorization'] || '');
        const xKey = String(req.headers['x-sepay-key'] || '');
        if (!auth.includes(sepayKey) && xKey !== sepayKey) {
          return sendJson(res, 401, { error: 'Unauthorized SePay webhook' });
        }
      }
      const body = await readJsonBody(req);
      if (body.transferType && body.transferType !== 'in') {
        return sendJson(res, 200, { ok: true, ignored: 'not_incoming' });
      }
      const transferCode = body.code || body.content || '';
      const txId = body.id ? `sepay_${body.id}` : '';
      const amountVnd = Number(body.transferAmount || body.amount || 0);
      const resData = recordBookingDeposit({
        transferCode,
        amountVnd,
        txId,
        gateway: body.gateway || 'SePay',
        rawPayload: body
      });
      if (!resData.ok) {
        return sendJson(res, 200, { ok: false, unmatched: true, reason: resData.error });
      }
      if (!resData.duplicate) {
        await notifyLeadBookingUpdate({ actionType: 'DEPOSIT_PAID', booking: resData.booking, baseUrl: originUrl });
      }
      return sendJson(res, 200, { ok: true, duplicate: Boolean(resData.duplicate), refCode: resData.booking.ref_code });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bookings/') && pathname.endsWith('/action')) {
      const refCode = decodeURIComponent(pathname.replace('/api/bookings/', '').replace('/action', ''));
      const body = await readJsonBody(req);
      if (body.t !== undefined || body.pin !== undefined) {
        if (body.t !== makeTrackToken(refCode) && body.pin !== SALES_PIN) {
          return sendJson(res, 403, { error: 'Token hoặc PIN lễ tân không hợp lệ' });
        }
      }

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

    // 10. CSV Export & PIN-Protected Demo Reset (Per-Rep)
    if (req.method === 'GET' && pathname === '/api/export-csv') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brandParam = rawUrl.searchParams.get('brand') || 'all';
      const bookings = brandParam !== 'all'
        ? db.prepare('SELECT * FROM bookings WHERE rep_id = ? AND brand_id = ? ORDER BY created_at DESC').all(repId, brandParam)
        : db.prepare('SELECT * FROM bookings WHERE rep_id = ? ORDER BY created_at DESC').all(repId);

      const header = [
        'Ma_Booking', 'Workspace', 'Thương_Hiệu', 'Kênh', 'Khách_Hàng', 'SDT_Khach', 'SKU', 'Dịch_Vụ',
        'Lịch_Hẹn', 'Lịch_Cũ_Nếu_Dời', 'Số_Khách', 'Tổng_Tiền_VND', 'Trạng_Thái_Cọc', 'Tiền_Cọc_Đã_Thu_VND',
        'Trạng_Thai', 'Cách_Chốt', 'Luồng', 'Click_ID', 'UTM_Source', 'UTM_Campaign', 'Lý_Do_Huỷ'
      ];
      const rows = bookings.map((b) => [
        b.ref_code, b.rep_id, getBrand(b.brand_id).shortName, b.platform, b.guest_name, b.guest_phone,
        b.sku_code, b.sku_name, formatScheduleLabel(b), b.previous_schedule, b.guests_count,
        b.total_amount_vnd, b.deposit_status, b.deposit_paid_vnd,
        b.status, b.confirm_source, b.flow_origin, b.first_click_id, b.utm_source, b.utm_campaign, b.cancel_reason
      ]);
      const csv = '\uFEFF' + [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="doi_soat_utm_${repId}_${brandParam}.csv"`
      });
      res.end(csv);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/demo/reset') {
      const body = await readJsonBody(req);
      if (!verifySalesPin(req, rawUrl, body)) {
        return sendJson(res, 403, { error: 'Mã PIN Sales không đúng (mặc định: 8888)' });
      }
      const repId = normalizeRepId(body.repId || rawUrl.searchParams.get('rep') || 'main');
      resetRepDemoData(originUrl, repId);
      broadcastEvent(repId, { type: 'demo_reset', repId });
      return sendJson(res, 200, { ok: true, repId });
    }

    // 10B. 2-Tier BE Keyword & Self-Distilling AI Flywheel APIs
    if (req.method === 'GET' && pathname === '/api/intent-engine') {
      const brandParam = rawUrl.searchParams.get('brand') || '';
      const filterBrand = brandParam && brandParam !== 'all' ? brandParam : '';
      return sendJson(res, 200, { ok: true, ...getIntentEngineDashboard(filterBrand) });
    }

    if (req.method === 'POST' && pathname === '/api/intent-engine/test') {
      const body = await readJsonBody(req);
      const cleanText = String(body.text || '').trim();
      if (!cleanText) return sendJson(res, 400, { error: 'Vui lòng nhập câu hỏi hoặc tin nhắn để kiểm thử.' });
      const cleanRep = normalizeRepId(body.repId || 'main');
      const brand = getBrand(body.brandId || '');
      const channelContext = body.channelContext === 'radar' ? 'radar' : 'sandbox';

      if (channelContext === 'radar') {
        const resData = await evaluateRadarMessage({
          repId: cleanRep,
          brand,
          groupName: 'Sandbox Cộng đồng',
          authorName: 'Khách thử nghiệm',
          messageText: cleanText,
          utmUrl: `${originUrl}/go?rep=${cleanRep}&brand=${brand.id}&flow=radar`,
          callLlmFn: (prompt) => runOptionalLlmWithBrand(brand, prompt)
        });
        return sendJson(res, 200, {
          ok: true,
          mode: 'radar',
          blockedNoise: Boolean(resData.blockedNoise),
          reason: resData.reason || '',
          reply: resData.replyBody || '',
          matchedSku: resData.matchedSku || null,
          budgetVnd: resData.budgetHint || 0,
          guestsCount: resData.guestsHint || 0,
          trace: resData.resolutionMeta,
          ...getIntentEngineDashboard()
        });
      }

      const resData = await resolveChatIntent({
        repId: cleanRep,
        brand,
        userText: cleanText,
        channelContext: 'sandbox',
        callLlmFn: (prompt) => runOptionalLlmWithBrand(brand, prompt)
      });
      return sendJson(res, 200, {
        ok: true,
        mode: 'chat',
        blockedNoise: false,
        reply: resData.aiText,
        matchedSku: resData.matchedSkus?.[0] || null,
        matchedSkus: resData.matchedSkus || [],
        budgetVnd: resData.budgetVnd || 0,
        guestsCount: resData.guestsCount || 0,
        trace: resData.resolutionMeta,
        ...getIntentEngineDashboard()
      });
    }

    if (req.method === 'POST' && pathname === '/api/intent-engine/rules') {
      ensureIntentEngineSeeded();
      const body = await readJsonBody(req);
      const scopeType = ['global', 'industry', 'brand'].includes(body.scopeType) ? body.scopeType : 'industry';
      const scopeValue = String(body.scopeValue || 'ROOM_NIGHT').trim();
      const intentType = [
        'RECOMMEND_SKU',
        'FAQ_TOPIC',
        'MENU_OVERVIEW',
        'HANDOFF_STAFF',
        'RADAR_BUYER_SIGNAL',
        'RADAR_NOISE_BLOCK'
      ].includes(body.intentType)
        ? body.intentType
        : 'RECOMMEND_SKU';

      const rawKeywords = Array.isArray(body.keywords)
        ? body.keywords
        : String(body.keywords || '').split(/[,;\n]+/);
      const keywords = Array.from(
        new Set(rawKeywords.map((k) => normalizeViText(k)).filter((k) => k.length >= 2))
      ).slice(0, 12);
      if (keywords.length === 0) {
        return sendJson(res, 400, { error: 'Cần ít nhất 1 từ khoá hoặc cụm từ hợp lệ.' });
      }

      const info = db.prepare(`
        INSERT INTO be_intent_rules (
          scope_type, scope_value, intent_type, keywords_json, target_value,
          guests_hint, source, status, confidence, hit_count, sample_utterance
        ) VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', 'ACTIVE', 1.0, 0, ?)
      `).run(
        scopeType,
        scopeType === 'global' ? 'ALL' : scopeValue,
        intentType,
        JSON.stringify(keywords),
        String(body.targetValue || '').trim(),
        Number(body.guestsHint || 0),
        String(body.sampleUtterance || '').slice(0, 200)
      );
      return sendJson(res, 200, { ok: true, ruleId: Number(info.lastInsertRowid), ...getIntentEngineDashboard() });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/intent-engine/rules/') && pathname.endsWith('/toggle')) {
      const ruleId = Number(pathname.replace('/api/intent-engine/rules/', '').replace('/toggle', ''));
      const body = await readJsonBody(req);
      const existing = db.prepare('SELECT * FROM be_intent_rules WHERE id = ?').get(ruleId);
      if (!existing) return sendJson(res, 404, { error: 'Không tìm thấy quy tắc BE' });

      if (body.action === 'promote_industry') {
        const fallbackArchetype =
          existing.scope_type === 'brand' ? getBrand(existing.scope_value).archetype : 'ROOM_NIGHT';
        const nextArch = ['ROOM_NIGHT', 'TIME_SLOT', 'VIEWING_APPOINTMENT'].includes(body.archetype)
          ? body.archetype
          : fallbackArchetype;
        db.prepare(`
          UPDATE be_intent_rules
          SET scope_type = 'industry', scope_value = ?, updated_at = datetime('now', '+7 hours')
          WHERE id = ?
        `).run(nextArch, ruleId);
      } else {
        const nextStatus = existing.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        db.prepare(`UPDATE be_intent_rules SET status = ?, updated_at = datetime('now', '+7 hours') WHERE id = ?`).run(
          nextStatus,
          ruleId
        );
      }
      const updated = db.prepare('SELECT * FROM be_intent_rules WHERE id = ?').get(ruleId);
      return sendJson(res, 200, { ok: true, rule: updated, ...getIntentEngineDashboard() });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/intent-engine/rules/')) {
      const ruleId = Number(pathname.replace('/api/intent-engine/rules/', ''));
      const body = await readJsonBody(req);
      if (!verifySalesPin(req, rawUrl, body)) {
        return sendJson(res, 403, { error: 'Mã PIN Sales không đúng (mặc định: 8888)' });
      }
      const info = db.prepare('DELETE FROM be_intent_rules WHERE id = ?').run(ruleId);
      return sendJson(res, 200, { ok: true, deleted: info.changes > 0, ...getIntentEngineDashboard() });
    }

    // 10B. Master Sales Harness v2 APIs (Context, Takeover, Lab, Learning, Owner Settings)
    if (req.method === 'GET' && pathname.startsWith('/api/conversations/') && pathname.endsWith('/context')) {
      const leadId = decodeURIComponent(pathname.replace('/api/conversations/', '').replace('/context', ''));
      const lead = db.prepare('SELECT * FROM leads WHERE lead_id = ?').get(leadId);
      if (!lead) return sendJson(res, 404, { error: 'Không tìm thấy hội thoại' });
      const versions = db
        .prepare('SELECT version, trigger_action, created_at FROM customer_context_versions WHERE lead_id = ? ORDER BY version DESC LIMIT 12')
        .all(leadId);
      const quotes = db.prepare('SELECT * FROM quotes WHERE lead_id = ? ORDER BY id DESC LIMIT 10').all(leadId);
      const traces = listDecisionTraces({ leadId, limit: 30 });
      let contextObj = {};
      try {
        contextObj = lead.context_json ? JSON.parse(lead.context_json) : {};
      } catch {}
      return sendJson(res, 200, { ok: true, lead, context: contextObj, contextVersion: lead.context_version || 1, versions, quotes, traces });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/conversations/') && pathname.endsWith('/takeover')) {
      const leadId = decodeURIComponent(pathname.replace('/api/conversations/', '').replace('/takeover', ''));
      const body = await readJsonBody(req);
      const out = await switchLeadChatMode({ leadId, chatMode: 'BOT_TO_STAFF', reason: body.reason || 'Nhân viên tiếp quản trực tiếp' });
      return sendJson(res, out.ok ? 200 : 400, out);
    }

    if (req.method === 'POST' && pathname.startsWith('/api/conversations/') && pathname.endsWith('/resume')) {
      const leadId = decodeURIComponent(pathname.replace('/api/conversations/', '').replace('/resume', ''));
      const body = await readJsonBody(req);
      const out = await switchLeadChatMode({ leadId, chatMode: 'BOT_AUTO', reason: body.reason || 'Trả lại Harness V2' });
      return sendJson(res, out.ok ? 200 : 400, out);
    }

    if (req.method === 'GET' && pathname === '/api/lab/cases') {
      const brandId = rawUrl.searchParams.get('brand') || 'still_saigon';
      const cases = parseMaster500Markdown();
      return sendJson(res, 200, {
        ok: true,
        total: cases.length,
        cases: cases.slice(0, 500),
        mediaAssets: getMediaAssets(brandId),
        knowledgePolicies: getKnowledgePolicies(brandId),
        latestEvalRun: getLatestEvaluationRun()
      });
    }

    if (req.method === 'POST' && pathname === '/api/lab/replay') {
      const body = await readJsonBody(req);
      const cleanRep = normalizeRepId(body.repId || 'main');
      const brand = getBrand(body.brandId || 'still_saigon');
      const settings = getBrandSettings(brand.id, cleanRep);
      const allCases = body.caseId ? parseMaster500Markdown() : [];
      const selectedTc = body.caseId ? allCases.find((c) => c.id === body.caseId) : null;
      const baseMedia = getMediaAssets(brand.id);
      const basePolicies = getKnowledgePolicies(brand.id);

      let inputText = String(body.text || '').trim();
      let ctx = body.context ? normalizeContext(body.context, brand.id, BENCHMARK_CLOCK_ISO) : createInitialContext(brand.id, BENCHMARK_CLOCK_ISO);
      let fixMedia = baseMedia;
      let fixPolicies = basePolicies;
      let fixInv = null;
      let isEvt = false;

      if (selectedTc && body.useCaseFixture !== false) {
        const fix = buildFixtureForCase(selectedTc, baseMedia, basePolicies);
        ctx = fix.context;
        fixMedia = fix.mediaAssets;
        fixPolicies = fix.knowledgePolicies;
        fixInv = fix.inventoryLookup;
        isEvt = fix.isScheduledEvent;
        if (!inputText) inputText = selectedTc.input;
      }

      const v2 = runSalesHarnessTurn({
        context: ctx,
        inputText,
        brandId: brand.id,
        nowIso: BENCHMARK_CLOCK_ISO,
        nowHHMM: '14:00',
        isScheduledEvent: isEvt,
        mediaAssets: fixMedia,
        knowledgePolicies: fixPolicies,
        activeRules: listActiveRules(brand.id),
        ownerConfig: settings.ownerConfig,
        inventoryLookup: fixInv,
        requireDeposit: settings.require_deposit,
        depositPercent: settings.deposit_percent
      });

      if (v2.decision?.tier === 'L3' && v2.decision?.intent === 'FALLBACK_CLARIFY' && inputText) {
        const llmRes = await runGroundedHarnessLlmFallback({
          brand,
          userText: inputText,
          context: v2.updatedContext,
          knowledgePolicies: fixPolicies,
          recentHistory: []
        });
        if (llmRes?.reply) {
          const knowledgeMap = {};
          for (const p of fixPolicies || []) knowledgeMap[p.policy_key] = p;
          const sanitized = validateAndSanitizeReply({ replyText: llmRes.reply, knowledgeMap });
          if (sanitized.replyText && sanitized.criticalFlags.length === 0) {
            v2.replyText = sanitized.replyText;
            v2.decision.action = 'AI_REASONING';
          }
        }
      }

      ensureIntentEngineSeeded();
      const v1 = resolveChatIntent({ brand, userText: inputText, guestsCount: ctx?.requirements?.guests || 0 });

      return sendJson(res, 200, {
        ok: true,
        inputText,
        caseMeta: selectedTc || null,
        v2,
        v1: {
          tier: v1.tier || (v1.matched ? 'L1' : 'L3'),
          action: v1.intentType || (v1.matched ? 'LEGACY_MATCH' : 'LLM_FALLBACK'),
          tokensEstimated: v1.matched ? 0 : 850,
          replyPreview: v1.replyText || '(Chuyển AI LLM xử lý vì V1 chưa bắt được từ khoá)'
        }
      });
    }

    if (req.method === 'POST' && pathname === '/api/lab/run-suite') {
      const report = runFull500Benchmark();
      const savedRun = saveEvaluationRun({
        runCode: `eval_${Date.now()}`,
        mode: 'HARNESS_V2',
        totalCases: report.totalCases,
        passedCases: report.passedCases,
        passRate: report.passRate,
        regressionPassed: report.regressionPassed,
        regressionTotal: report.regressionTotal,
        criticalErrors: report.criticalErrors,
        beAccuracy: report.beAccuracy,
        avgScore: report.avgScore,
        summary: { byGroup: report.byGroup, regressions: report.regressions }
      });
      return sendJson(res, 200, {
        ok: true,
        run: savedRun,
        ...report,
        failures: report.failures.slice(0, 25)
      });
    }

    if (req.method === 'GET' && pathname === '/api/learning/proposals') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brandId = rawUrl.searchParams.get('brand') || '';
      return sendJson(res, 200, {
        ok: true,
        proposals: listLearningProposals(repId, brandId),
        activeRules: listActiveRules(brandId || 'still_saigon'),
        traces: listDecisionTraces({ repId, limit: 25 })
      });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/learning/proposals/') && pathname.endsWith('/approve')) {
      const propId = Number(pathname.replace('/api/learning/proposals/', '').replace('/approve', ''));
      const updated = approveLearningProposal(propId, 'owner');
      if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy đề xuất học mới' });
      return sendJson(res, 200, { ok: true, proposal: updated, proposals: listLearningProposals(updated.rep_id) });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/learning/proposals/') && pathname.endsWith('/reject')) {
      const propId = Number(pathname.replace('/api/learning/proposals/', '').replace('/reject', ''));
      const body = await readJsonBody(req);
      const updated = rejectLearningProposal(propId, body.reason || 'Owner rejected');
      if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy đề xuất học mới' });
      return sendJson(res, 200, { ok: true, proposal: updated, proposals: listLearningProposals(updated.rep_id) });
    }

    if (req.method === 'POST' && pathname.startsWith('/api/learning/proposals/') && pathname.endsWith('/rollback')) {
      const propId = Number(pathname.replace('/api/learning/proposals/', '').replace('/rollback', ''));
      const updated = rollbackRuleVersion(propId, 'owner');
      if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy đề xuất học mới' });
      return sendJson(res, 200, { ok: true, proposal: updated, proposals: listLearningProposals(updated.rep_id) });
    }

    if (req.method === 'GET' && pathname === '/api/owner-settings') {
      const repId = normalizeRepId(rawUrl.searchParams.get('rep') || 'main');
      const brandId = rawUrl.searchParams.get('brand') || 'still_saigon';
      const settings = getBrandSettings(brandId, repId);
      return sendJson(res, 200, {
        ok: true,
        brandId,
        repId,
        runtimeMode: settings.runtime_mode || 'HARNESS_V2',
        ownerConfig: settings.ownerConfig,
        knowledgePolicies: getKnowledgePolicies(brandId),
        mediaAssets: getMediaAssets(brandId)
      });
    }

    if (req.method === 'POST' && pathname === '/api/owner-settings') {
      const body = await readJsonBody(req);
      const repId = normalizeRepId(body.repId || 'main');
      const brandId = body.brandId || 'still_saigon';
      if (body.policyKey) {
        upsertKnowledgePolicy(brandId, {
          policyKey: body.policyKey,
          status: body.status || 'VERIFIED',
          policyLabel: body.policyLabel,
          answerText: body.answerText,
          updatedBy: 'owner'
        });
      }
      const updatedSettings = setBrandSettings(
        brandId,
        {
          runtimeMode: body.runtimeMode,
          ownerConfig: body.ownerConfig
        },
        repId
      );
      return sendJson(res, 200, {
        ok: true,
        brandId,
        repId,
        runtimeMode: updatedSettings.runtime_mode || 'HARNESS_V2',
        ownerConfig: updatedSettings.ownerConfig,
        knowledgePolicies: getKnowledgePolicies(brandId),
        mediaAssets: getMediaAssets(brandId)
      });
    }

    // 11. Serve React SPA
    if (
      req.method === 'GET' &&
      (pathname === '/' || pathname === '/index.html' || pathname === '/inbox' || pathname === '/flows' || pathname === '/attribution' || pathname === '/lab')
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
    sendJson(res, err.statusCode || 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`✅ [VN Booking Demo Server] Listening on port ${PORT} (BASE_URL: ${BASE_URL})`);
  startTelegramBotIfConfigured(BASE_URL);
});
