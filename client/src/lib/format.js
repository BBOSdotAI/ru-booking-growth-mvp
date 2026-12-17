import React from 'react';

export const APP_BASE =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/vn-booking')
    ? '/vn-booking'
    : '';

export const apiUrl = (path) => `${APP_BASE}${path}`;

export function getBrandCoverUrl(brand) {
  if (!brand?.coverImage) return '';
  if (/^https?:\/\//.test(brand.coverImage)) return brand.coverImage;
  return apiUrl(brand.coverImage);
}

export function formatVnd(n) {
  return `${Math.round(Number(n || 0)).toLocaleString('vi-VN')}₫`;
}

export function formatPriceSmart(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) {
    const ty = num / 1_000_000_000;
    const str = Number.isInteger(ty) ? String(ty) : ty.toFixed(1).replace('.', ',');
    return `${str} tỷ ₫`;
  }
  return formatVnd(num);
}

export function formatDepositRule(brandSettings) {
  if (!brandSettings || Number(brandSettings.require_deposit) !== 1) return 'Đang tắt';
  const fixed = Number(brandSettings.deposit_fixed_vnd || 0);
  if (fixed > 0) return formatVnd(fixed);
  const pct = Number(brandSettings.deposit_percent || 30);
  return `${pct}% giá trị đơn`;
}

export function formatDateVi(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function formatBookingSchedule(b) {
  if (!b) return '';
  if (b.time_slot) return `${formatDateVi(b.check_in_date)} · ${b.time_slot}`;
  if (b.check_out_date) return `${formatDateVi(b.check_in_date)} → ${formatDateVi(b.check_out_date)}`;
  return formatDateVi(b.check_in_date);
}

export const ARCHETYPE_LABELS = {
  ROOM_NIGHT: 'Lưu trú theo đêm',
  TIME_SLOT: 'Lịch dịch vụ theo giờ',
  VIEWING_APPOINTMENT: 'Lịch hẹn thực tế'
};

export const LEAD_STAGE_META = {
  NEW: { label: 'Khách mới', variant: 'outline' },
  HESITATING: { label: 'Đang cân nhắc', variant: 'warning' },
  HANDOFF_STAFF: { label: 'Cần chuyên viên', variant: 'info' },
  CONVERTED: { label: 'Đã chốt lịch', variant: 'success' },
  CONFIRMED: { label: 'Đã chốt lịch', variant: 'success' },
  RESCHEDULED: { label: 'Đã dời lịch', variant: 'info' },
  CHECKED_IN: { label: 'Đã Check-in', variant: 'success' },
  PENDING_STAFF: { label: 'Chờ duyệt 1-1', variant: 'warning' },
  CANCELLED: { label: 'Đã huỷ', variant: 'danger' },
  OPTED_OUT: { label: 'Đã tạm dừng', variant: 'danger' }
};

export const UTM_SOURCE_LABELS = {
  facebook_ads: 'Facebook Ads',
  tiktok_ads: 'TikTok Ads',
  instagram_ads: 'Instagram Ads',
  instagram_story: 'Instagram Story',
  telegram_channel: 'Telegram Channel',
  telegram_radar: 'Radar Telegram',
  zalo_ads: 'Zalo Ads',
  zalo_oa: 'Zalo OA',
  community_radar: 'Group Cộng đồng',
  sales_demo: 'Link Quét Sale',
  qr_demo: 'Quét QR Trực tiếp',
  promo_landing: 'Trang Giới thiệu',
  nurture_campaign: 'Chiến dịch Chăm lại',
  direct: 'Trực tiếp'
};

export function formatUtmSource(source) {
  if (!source) return 'Trực tiếp';
  return UTM_SOURCE_LABELS[source] || source.replace(/_/g, ' ');
}

export const BOOKING_STATUS_META = {
  ALL: { label: 'Tất cả', variant: 'outline' },
  CONFIRMED: { label: 'Đã chốt lịch', variant: 'success' },
  RESCHEDULED: { label: 'Đã dời lịch', variant: 'info' },
  CHECKED_IN: { label: 'Đã Check-in QR', variant: 'success' },
  PENDING_STAFF: { label: 'Chờ duyệt 1-1', variant: 'warning' },
  CANCELLED: { label: 'Đã huỷ (Hoàn kho)', variant: 'danger' }
};

export const CHAT_MODE_META = {
  BOT_AUTO: { label: 'AI Tự động chốt', shortLabel: 'AI Tự chốt', variant: 'secondary' },
  STAFF_1ON1: { label: 'Chuyên viên 1-1', shortLabel: 'Chuyên viên 1-1', variant: 'info' },
  BOT_TO_STAFF: { label: 'AI bàn giao Người', shortLabel: 'Bot → Người', variant: 'warning' }
};

export const FLOW_LABELS = {
  inbound: 'Khách chủ động (Inbound)',
  radar: 'Radar săn khách',
  nurture: 'Chăm lại khách phân vân'
};

export const PLATFORM_META = {
  telegram: {
    name: 'Telegram',
    bgHeader: 'bg-white border-[#e5e3dc]',
    dotClass: 'bg-[#2563eb]',
    avatarBg: 'bg-[#f2f1ec] text-[#14161a] border-[#e5e3dc]',
    badgeText: 'Telegram',
    badgeVariant: 'info'
  },
  zalo: {
    name: 'Zalo OA',
    bgHeader: 'bg-white border-[#e5e3dc]',
    dotClass: 'bg-[#14161a]',
    avatarBg: 'bg-[#f2f1ec] text-[#14161a] border-[#e5e3dc]',
    badgeText: 'Zalo OA · Mô phỏng',
    badgeVariant: 'secondary'
  },
  whatsapp: {
    name: 'WhatsApp',
    bgHeader: 'bg-white border-[#e5e3dc]',
    dotClass: 'bg-[#087868]',
    avatarBg: 'bg-[#f2f1ec] text-[#14161a] border-[#e5e3dc]',
    badgeText: 'WhatsApp · Mô phỏng',
    badgeVariant: 'success'
  }
};

export function renderRichText(text = '') {
  const lines = String(text).split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|~~[^~]+~~|https?:\/\/[^\s]+)/g);
    const children = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return React.createElement('strong', { key: idx, className: 'font-semibold text-[#14161a]' }, part.slice(2, -2));
      }
      if (part.startsWith('~~') && part.endsWith('~~')) {
        return React.createElement('s', { key: idx, className: 'opacity-65' }, part.slice(2, -2));
      }
      if (/^https?:\/\//.test(part)) {
        return React.createElement(
          'a',
          {
            key: idx,
            href: part,
            target: '_blank',
            rel: 'noreferrer',
            className: 'underline decoration-dotted break-all font-medium text-[#2563eb] hover:opacity-80'
          },
          part
        );
      }
      return React.createElement(React.Fragment, { key: idx }, part);
    });
    return React.createElement('div', { key: i, className: line.trim() === '' ? 'h-2' : '' }, children);
  });
}
