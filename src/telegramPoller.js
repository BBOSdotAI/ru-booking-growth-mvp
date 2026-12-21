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
import { db, normalizeRepId, setRepSalesTelegram } from './db.js';

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const OPS_CHAT_ID = (process.env.OPS_TELEGRAM_CHAT_ID || '').trim();
const SALES_PIN = (process.env.SALES_PIN || '8888').trim();

let botUsername = (process.env.TELEGRAM_BOT_USERNAME || 'BusynezzBookingBot').trim();
let pollingActive = false;
let offset = 0;

const chatQueues = new Map();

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
    signal: AbortSignal.timeout(28000),
    body: JSON.stringify(payload)
  });
  return res.json();
}

function isAuthorizedOpsChat(chatId) {
  const idStr = String(chatId);
  if (OPS_CHAT_ID && idStr === OPS_CHAT_ID) return true;
  const repMatch = db.prepare('SELECT 1 FROM rep_sessions WHERE sales_telegram_chat_id = ?').get(idStr);
  return Boolean(repMatch);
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
    sendToUser: async (chatId, text, buttons = [], options = {}) => {
      let reply_markup;
      if (options.requestContact) {
        reply_markup = {
          keyboard: [[{ text: '📱 Chia sẻ SĐT Telegram', request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true
        };
      } else if (options.removeKeyboard) {
        await callTelegramApi('sendMessage', {
          chat_id: chatId,
          text: formatTelegramHtml(text),
          parse_mode: 'HTML',
          reply_markup: buttons.length > 0
            ? { inline_keyboard: buttons.map((b) => [{ text: b.label, callback_data: b.data }]) }
            : { remove_keyboard: true }
        });
        return;
      } else if (buttons.length > 0) {
        reply_markup = { inline_keyboard: buttons.map((b) => [{ text: b.label, callback_data: b.data }]) };
      }

      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: formatTelegramHtml(text),
        parse_mode: 'HTML',
        reply_markup
      });
    },
    sendPhotoToUser: async (chatId, photoUrl, caption, buttons = []) => {
      const reply_markup = buttons.length > 0
        ? { inline_keyboard: buttons.map((b) => [{ text: b.label, callback_data: b.data }]) }
        : undefined;
      const res = await callTelegramApi('sendPhoto', {
        chat_id: chatId,
        photo: photoUrl,
        caption: formatTelegramHtml(caption).slice(0, 1000),
        parse_mode: 'HTML',
        reply_markup
      });
      if (!res?.ok) {
        await callTelegramApi('sendMessage', {
          chat_id: chatId,
          text: `${formatTelegramHtml(caption)}\n\n🔗 Hình ảnh: ${photoUrl}`,
          parse_mode: 'HTML',
          reply_markup
        });
      }
    },
    sendToOps: async ({ eventType, brand, booking, lead, text, trackUrl, repChatId }) => {
      const targets = [...new Set([repChatId, OPS_CHAT_ID].filter(Boolean))];
      if (targets.length === 0) return;

      const cleanBase = baseUrl.replace(/\/$/, '');
      const inboxUrl = `${cleanBase}/?rep=${encodeURIComponent(lead.rep_id || 'main')}&lead=${encodeURIComponent(lead.lead_id)}`;
      let msg = '';
      let inlineRows = [];

      if (eventType === 'HANDOFF') {
        msg =
          `🚨 **KHÁCH CẦN GẶP NHÂN VIÊN 1-1 (${brand.shortName})**\n` +
          `• Khách: **${lead.full_name}** (${lead.phone || '@' + (lead.username || 'telegram')})\n` +
          `• Nội dung: ${text || 'Yêu cầu gặp chuyên viên'}\n` +
          `💬 Trả lời 1-1 ngay trên Live Inbox: ${inboxUrl}`;
      } else if (eventType === 'CUSTOMER_1ON1_MSG') {
        msg =
          `💬 **TIN NHẮN 1-1 MỚI — ${lead.full_name}** (${brand.shortName})\n` +
          `• Nội dung: "${text}"\n` +
          `🔗 Mở Live Inbox để trả lời: ${inboxUrl}`;
      } else if (eventType === 'DEPOSIT_PAID') {
        msg =
          `💸 **ĐÃ NỔ CỌC VIETQR #${booking.ref_code}** (${brand.shortName})\n` +
          `• Khách: **${booking.guest_name}** (${booking.guest_phone || 'Chưa có SĐT'})\n` +
          `• Đã thu: **${formatVnd(booking.deposit_paid_vnd)}**\n` +
          `• Lịch: ${formatScheduleLabel(booking)}`;
      } else {
        // NEW_BOOKING
        msg =
          `🔔 **ĐƠN MỚI (${brand.shortName}): #${booking.ref_code}**\n` +
          `• Trạng thái: **${booking.status}**\n` +
          `• Khách: **${booking.guest_name}** • SĐT: **${booking.guest_phone || 'Chưa có'}** (${booking.guests_count} khách)\n` +
          (booking.guest_cccd_masked ? `• CCCD: ${booking.guest_cccd_masked} (đối chiếu bản gốc khi check-in)\n` : '') +
          `• Dịch vụ: ${booking.sku_code} — ${booking.sku_name}\n` +
          `• Lịch: ${formatScheduleLabel(booking)}\n` +
          `• Tổng tiền: **${formatVnd(booking.total_amount_vnd)}**${booking.deposit_required_vnd > 0 ? ` (Cọc VietQR: ${formatVnd(booking.deposit_required_vnd)})` : ''}\n` +
          `• Nguồn UTM: ${booking.utm_source} / ${booking.utm_campaign}\n` +
          `🔗 Xử lý tại Inbox: ${inboxUrl}`;

        if (booking.status === 'PENDING_STAFF') {
          inlineRows.push([{ text: '✅ Duyệt chốt đơn', callback_data: `ops_approve:${booking.ref_code}` }]);
        }
        inlineRows.push([{ text: '🏁 Khách đã đến (Check-in QR)', callback_data: `ops_checkin:${booking.ref_code}` }]);
        inlineRows.push([{ text: '❌ Huỷ đơn (Hoàn kho)', callback_data: `ops_cancel:${booking.ref_code}` }]);
      }

      for (const targetChatId of targets) {
        await callTelegramApi('sendMessage', {
          chat_id: targetChatId,
          text: formatTelegramHtml(msg),
          parse_mode: 'HTML',
          reply_markup: inlineRows.length > 0 ? { inline_keyboard: inlineRows } : undefined
        }).catch(() => {});
      }
    }
  });

  pollingActive = true;
  console.log(`🚀 [Telegram Bot] LIVE @${botUsername} đang chạy Long-Polling...`);
  pollLoop(baseUrl);
  return true;
}

function enqueueChatTask(chatKey, fn) {
  const prev = chatQueues.get(chatKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(fn)
    .finally(() => {
      if (chatQueues.get(chatKey) === next) chatQueues.delete(chatKey);
    });
  chatQueues.set(chatKey, next);
}

async function pollLoop(baseUrl) {
  while (pollingActive) {
    try {
      const data = await callTelegramApi('getUpdates', { offset, timeout: 20 });
      if (data && data.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          offset = update.update_id + 1;
          const chatKey = String(
            update.message?.chat?.id ||
              update.callback_query?.message?.chat?.id ||
              update.callback_query?.from?.id ||
              'global'
          );
          enqueueChatTask(chatKey, () => processTelegramUpdate(update, baseUrl));
        }
      } else if (data && !data.ok) {
        console.warn('[Telegram getUpdates error]', data.error_code, data.description);
        await new Promise((r) => setTimeout(r, 3000));
      }
    } catch (err) {
      console.error('[Telegram Poll Error]', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function processTelegramUpdate(update, baseUrl) {
  if (update.message) {
    const msg = update.message;
    const chatId = String(msg.chat.id);
    const from = msg.from || {};
    const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Khách Telegram';

    // Handle Sales Rep notification pairing: /start saleslink_<repId>_<pin>
    if (msg.text && msg.text.trim().startsWith('/start saleslink_')) {
      const payload = msg.text.trim().split(/\s+/)[1] || '';
      const rest = payload.replace(/^saleslink_/, '');
      const lastUnderscore = rest.lastIndexOf('_');
      const repPart = lastUnderscore > 0 ? rest.slice(0, lastUnderscore) : rest;
      const pinPart = lastUnderscore > 0 ? rest.slice(lastUnderscore + 1) : '';
      if (pinPart !== SALES_PIN) {
        await callTelegramApi('sendMessage', {
          chat_id: chatId,
          text: '⚠️ Mã PIN liên kết Sales không khớp. Vui lòng tạo lại mã QR từ màn hình Sales Dashboard.'
        });
        return;
      }
      const cleanRep = normalizeRepId(repPart);
      setRepSalesTelegram(cleanRep, chatId, fullName);
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: formatTelegramHtml(
          `🔔 **ĐÃ BẬT CHUÔNG BÁO TELEGRAM CHO WORKSPACE \`${cleanRep}\`!**\n` +
            `Từ giờ mọi khách từ workspace **${cleanRep}** bấm [Gặp Nhân viên 1-1], đặt đơn mới hoặc chuyển cọc VietQR sẽ bắn thông báo thẳng về đây cho anh/chị (${fullName}).`
        ),
        parse_mode: 'HTML'
      });
      return;
    }

    // Handle native Telegram Contact Share button
    if (msg.contact) {
      const sharedName = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(' ') || fullName;
      await handleCustomerAction({
        chatId,
        isSimulated: 0,
        platform: 'telegram',
        username: from.username || '',
        fullName: sharedName,
        phone: msg.contact.phone_number || '',
        text: `📱 Đã chia sẻ SĐT: ${msg.contact.phone_number}`,
        baseUrl
      });
      return;
    }

    if (msg.text) {
      await handleCustomerAction({
        chatId,
        isSimulated: 0,
        platform: 'telegram',
        username: from.username || '',
        fullName,
        text: msg.text,
        baseUrl
      });
      return;
    }

    // Non-text media (photo, voice, document, location, sticker)
    let mediaNotice = '';
    if (msg.photo) mediaNotice = `[📷 Khách gửi hình ảnh${msg.caption ? `: ${msg.caption}` : ''}]`;
    else if (msg.voice || msg.audio) mediaNotice = '[🎙️ Khách gửi tin nhắn thoại]';
    else if (msg.document) mediaNotice = `[📄 Khách gửi tài liệu: ${msg.document.file_name || 'file'}]`;
    else if (msg.location) mediaNotice = `[📍 Khách chia sẻ vị trí (${msg.location.latitude}, ${msg.location.longitude})]`;
    else if (msg.sticker) mediaNotice = `[😊 Khách gửi sticker ${msg.sticker.emoji || ''}]`;

    if (mediaNotice) {
      await handleCustomerAction({
        chatId,
        isSimulated: 0,
        platform: 'telegram',
        username: from.username || '',
        fullName,
        mediaNotice,
        baseUrl
      });
    }
    return;
  }

  if (update.callback_query) {
    const cb = update.callback_query;
    const data = cb.data || '';
    const chatId = String(cb.message.chat.id);
    await callTelegramApi('answerCallbackQuery', { callback_query_id: cb.id });

    if (data.startsWith('ops_approve:') || data.startsWith('ops_checkin:') || data.startsWith('ops_cancel:')) {
      if (!isAuthorizedOpsChat(chatId)) {
        await callTelegramApi('sendMessage', { chat_id: chatId, text: '⚠️ Bạn không có quyền thao tác đơn của bộ phận Lễ tân/Sales.' });
        return;
      }
      if (data.startsWith('ops_approve:')) {
        const refCode = data.replace('ops_approve:', '');
        const res = approvePendingBooking(refCode);
        if (res.ok) {
          await notifyLeadBookingUpdate({ actionType: 'APPROVE', booking: res.booking, baseUrl });
          await callTelegramApi('sendMessage', { chat_id: chatId, text: `✅ Đã duyệt chốt đơn #${refCode}.` });
        }
        return;
      }
      if (data.startsWith('ops_checkin:')) {
        const refCode = data.replace('ops_checkin:', '');
        const res = checkInBooking(refCode);
        if (res.ok) {
          await notifyLeadBookingUpdate({ actionType: 'CHECK_IN', booking: res.booking, baseUrl });
          await callTelegramApi('sendMessage', { chat_id: chatId, text: `🏁 Đã check-in đơn #${refCode} & ghi nhận UTM!` });
        }
        return;
      }
      if (data.startsWith('ops_cancel:')) {
        const refCode = data.replace('ops_cancel:', '');
        const res = cancelBooking(refCode, { reason: 'Nhân viên huỷ từ Telegram Ops', actor: 'staff' });
        if (res.ok) {
          await notifyLeadBookingUpdate({ actionType: 'CANCEL', booking: res.booking, baseUrl });
          await callTelegramApi('sendMessage', { chat_id: chatId, text: `❌ Đã huỷ đơn #${refCode} và hoàn kho.` });
        }
        return;
      }
    }

    const from = cb.from || {};
    const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Khách Telegram';
    await handleCustomerAction({
      chatId,
      isSimulated: 0,
      platform: 'telegram',
      username: from.username || '',
      fullName,
      callbackData: data,
      baseUrl
    });
  }
}
