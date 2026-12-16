import {
  handleCustomerAction,
  notifyLeadBookingUpdate,
  registerTelegramAdapters
} from './botEngine.js';
import {
  approvePendingBooking,
  cancelBooking,
  checkInBooking,
  formatScheduleLabel
} from './bookingEngine.js';
import { formatVnd } from './catalogData.js';

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const OPS_CHAT_ID = (process.env.OPS_TELEGRAM_CHAT_ID || '').trim();

let botUsername = (process.env.TELEGRAM_BOT_USERNAME || 'BusynezzVnBookingBot').trim();
let pollingActive = false;
let offset = 0;

export function getLiveBotInfo() {
  return {
    hasRealBot: Boolean(BOT_TOKEN),
    botUsername
  };
}

function formatTelegramHtml(raw = '') {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

async function callTelegramApi(method, payload) {
  if (!BOT_TOKEN) return null;
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function startTelegramBotIfConfigured(baseUrl) {
  if (!BOT_TOKEN) {
    console.log('ℹ️  [Telegram Bot] TELEGRAM_BOT_TOKEN chưa điền -> Chạy Web Simulator (Telegram/Zalo/WhatsApp) & Live Inbox.');
    return false;
  }

  try {
    const me = await callTelegramApi('getMe', {});
    if (me?.ok && me.result?.username) {
      botUsername = me.result.username;
    }
    await callTelegramApi('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    await callTelegramApi('setMyCommands', {
      commands: [
        { command: 'start', description: 'Bắt đầu tư vấn & kiểm tra lịch trống' },
        { command: 'stop', description: 'Tạm dừng tin nhắn tự động' }
      ]
    }).catch(() => {});
  } catch (err) {
    console.warn('[Telegram init warning]', err.message);
  }

  registerTelegramAdapters({
    sendToUser: async (chatId, text, buttons = []) => {
      const reply_markup = buttons.length > 0
        ? { inline_keyboard: buttons.map((b) => [{ text: b.label, callback_data: b.data }]) }
        : undefined;
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: formatTelegramHtml(text),
        parse_mode: 'HTML',
        reply_markup
      });
    },
    sendToOps: async ({ brand, booking, trackUrl }) => {
      if (!OPS_CHAT_ID) return;
      const msg =
        `🔔 <b>ĐƠN MỚI (${brand.shortName}): #${booking.ref_code}</b>\n` +
        `• Trạng thái: <b>${booking.status}</b>\n` +
        `• Khách: ${booking.guest_name} (${booking.guests_count} khách)\n` +
        `• Dịch vụ: ${booking.sku_code} — ${booking.sku_name}\n` +
        `• Lịch: ${formatScheduleLabel(booking)}\n` +
        `• Tổng tiền: ${formatVnd(booking.total_amount_vnd)}\n` +
        `• Nguồn UTM: ${booking.utm_source} / ${booking.utm_campaign}\n` +
        `🔗 Trang xử lý lễ tân: ${trackUrl}`;

      const rows = [];
      if (booking.status === 'PENDING_STAFF') {
        rows.push([{ text: '✅ Duyệt chốt đơn', callback_data: `ops_approve:${booking.ref_code}` }]);
      }
      rows.push([{ text: '🏁 Khách đã đến (Check-in QR)', callback_data: `ops_checkin:${booking.ref_code}` }]);
      rows.push([{ text: '❌ Huỷ đơn (Hoàn kho)', callback_data: `ops_cancel:${booking.ref_code}` }]);

      await callTelegramApi('sendMessage', {
        chat_id: OPS_CHAT_ID,
        text: formatTelegramHtml(msg),
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: rows }
      });
    }
  });

  pollingActive = true;
  console.log(`🚀 [Telegram Bot] LIVE @${botUsername} đang chạy Long-Polling...`);
  pollLoop(baseUrl);
  return true;
}

async function pollLoop(baseUrl) {
  while (pollingActive) {
    try {
      const data = await callTelegramApi('getUpdates', { offset, timeout: 20 });
      if (data && data.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          offset = update.update_id + 1;
          await processTelegramUpdate(update, baseUrl);
        }
      }
    } catch (err) {
      console.error('[Telegram Poll Error]', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function processTelegramUpdate(update, baseUrl) {
  if (update.message && update.message.text) {
    const from = update.message.from || {};
    const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Khách Telegram';
    await handleCustomerAction({
      chatId: String(update.message.chat.id),
      isSimulated: 0,
      platform: 'telegram',
      username: from.username || '',
      fullName,
      text: update.message.text,
      baseUrl
    });
  } else if (update.callback_query) {
    const cb = update.callback_query;
    const data = cb.data || '';
    await callTelegramApi('answerCallbackQuery', { callback_query_id: cb.id });

    if (data.startsWith('ops_approve:')) {
      const refCode = data.replace('ops_approve:', '');
      const res = approvePendingBooking(refCode);
      if (res.ok) {
        await notifyLeadBookingUpdate({ actionType: 'APPROVE', booking: res.booking, baseUrl });
        await callTelegramApi('sendMessage', { chat_id: cb.message.chat.id, text: `✅ Đã duyệt chốt đơn #${refCode}.` });
      }
      return;
    }

    if (data.startsWith('ops_checkin:')) {
      const refCode = data.replace('ops_checkin:', '');
      const res = checkInBooking(refCode);
      if (res.ok) {
        await notifyLeadBookingUpdate({ actionType: 'CHECK_IN', booking: res.booking, baseUrl });
        await callTelegramApi('sendMessage', { chat_id: cb.message.chat.id, text: `🏁 Đã check-in đơn #${refCode} & ghi nhận UTM!` });
      }
      return;
    }

    if (data.startsWith('ops_cancel:')) {
      const refCode = data.replace('ops_cancel:', '');
      const res = cancelBooking(refCode, { reason: 'Nhân viên huỷ từ Telegram Ops', actor: 'staff' });
      if (res.ok) {
        await notifyLeadBookingUpdate({ actionType: 'CANCEL', booking: res.booking, baseUrl });
        await callTelegramApi('sendMessage', { chat_id: cb.message.chat.id, text: `❌ Đã huỷ đơn #${refCode} và hoàn kho.` });
      }
      return;
    }

    const from = cb.from || {};
    const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Khách Telegram';
    await handleCustomerAction({
      chatId: String(cb.message.chat.id),
      isSimulated: 0,
      platform: 'telegram',
      username: from.username || '',
      fullName,
      callbackData: data,
      baseUrl
    });
  }
}
