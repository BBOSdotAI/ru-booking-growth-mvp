import React from 'react';

export const APP_BASE = window.location.pathname.startsWith('/vn-booking') ? '/vn-booking' : '';
export const apiUrl = (path) => `${APP_BASE}${path}`;

export function formatVnd(n) {
  return `${Math.round(Number(n || 0)).toLocaleString('vi-VN')}₫`;
}

export function formatDateVi(iso) {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function formatBookingSchedule(b) {
  if (!b) return '';
  if (b.time_slot) return `${formatDateVi(b.check_in_date)} • ${b.time_slot}`;
  if (b.check_out_date) return `${formatDateVi(b.check_in_date)} → ${formatDateVi(b.check_out_date)}`;
  return formatDateVi(b.check_in_date);
}

export const BOOKING_STATUS_META = {
  CONFIRMED: { label: 'Đã chốt (Confirmed)', variant: 'success' },
  RESCHEDULED: { label: 'Đã dời lịch (Rescheduled)', variant: 'info' },
  CHECKED_IN: { label: 'Đã Check-in QR', variant: 'success' },
  PENDING_STAFF: { label: 'Chờ nhân viên duyệt', variant: 'warning' },
  CANCELLED: { label: 'Đã huỷ (Hoàn kho)', variant: 'danger' }
};

export const CHAT_MODE_META = {
  BOT_AUTO: { label: '1. Bot tự chốt', shortLabel: 'Bot Auto', variant: 'default' },
  STAFF_1ON1: { label: '2. Nhân viên 1-1', shortLabel: 'Nhân viên 1-1', variant: 'info' },
  BOT_TO_STAFF: { label: '3. Bot → Người', shortLabel: 'Bot → Người', variant: 'warning' }
};

export const FLOW_LABELS = {
  inbound: 'Luồng 1: Khách chủ động (Inbound)',
  radar: 'Luồng 2: Radar tìm khách',
  nurture: 'Luồng 3: Chăm lại khách phân vân'
};

export const PLATFORM_META = {
  telegram: {
    name: 'Telegram',
    bgHeader: 'bg-sky-50 border-sky-200',
    badgeText: 'Telegram',
    badgeVariant: 'info'
  },
  zalo: {
    name: 'Zalo OA',
    bgHeader: 'bg-blue-50 border-blue-200',
    badgeText: 'Zalo OA [Simulator]',
    badgeVariant: 'info'
  },
  whatsapp: {
    name: 'WhatsApp',
    bgHeader: 'bg-emerald-50 border-emerald-200',
    badgeText: 'WhatsApp [Simulator]',
    badgeVariant: 'success'
  }
};

export function renderRichText(text = '') {
  const lines = String(text).split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|~~[^~]+~~|https?:\/\/[^\s]+)/g);
    const children = parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return React.createElement('strong', { key: idx, className: 'font-semibold' }, part.slice(2, -2));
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
            className: 'underline decoration-dotted break-all font-medium hover:opacity-80'
          },
          part
        );
      }
      return React.createElement(React.Fragment, { key: idx }, part);
    });
    return React.createElement('div', { key: i, className: line.trim() === '' ? 'h-2' : '' }, children);
  });
}
