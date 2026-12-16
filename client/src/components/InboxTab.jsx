import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  Check,
  ExternalLink,
  Plus,
  QrCode,
  Send,
  User,
  UserCheck,
  XCircle
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select
} from './ui/shadcn.jsx';
import {
  apiUrl,
  BOOKING_STATUS_META,
  CHAT_MODE_META,
  FLOW_LABELS,
  formatBookingSchedule,
  formatVnd,
  PLATFORM_META,
  renderRichText
} from '../lib/format.js';

function getTodayStr() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function addDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export default function InboxTab({
  repId = 'main',
  salesPin = '8888',
  realtimeTick = 0,
  activeBrand,
  leads,
  selectedLeadId,
  onSelectLead,
  botInfo,
  onReloadOverview
}) {
  const today = getTodayStr();
  const [modeFilter, setModeFilter] = useState('ALL');
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [threadData, setThreadData] = useState({ lead: null, messages: [], bookings: [] });
  const [loadingThread, setLoadingThread] = useState(false);

  // New Simulator Lead Drawer
  const [showNewSim, setShowNewSim] = useState(false);
  const [newPlatform, setNewPlatform] = useState('telegram');
  const [newChatMode, setNewChatMode] = useState('BOT_AUTO');
  const [newName, setNewName] = useState('Khách test demo');
  const [newSku, setNewSku] = useState('');

  // Composer State
  const [composerRole, setComposerRole] = useState('customer'); // 'customer' | 'staff'
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  // Manual 1-1 Booking State
  const [manualSku, setManualSku] = useState(activeBrand.skus[0]?.code || '');
  const [manualDate, setManualDate] = useState(addDays(today, 1));
  const [manualDateOut, setManualDateOut] = useState(addDays(today, 2));
  const [manualSlot, setManualSlot] = useState(activeBrand.slots?.[0] || '14:00');
  const [manualGuests, setManualGuests] = useState(2);
  const [manualPhone, setManualPhone] = useState('');

  // Inline Reschedule State
  const [reschedTargetRef, setReschedTargetRef] = useState('');
  const [reschedDate, setReschedDate] = useState(addDays(today, 3));
  const [reschedDateOut, setReschedDateOut] = useState(addDays(today, 5));
  const [reschedSlot, setReschedSlot] = useState(activeBrand.slots?.[1] || '16:00');
  const [actionMsg, setActionMsg] = useState('');

  const chatEndRef = useRef(null);

  useEffect(() => {
    setManualSku(activeBrand.skus[0]?.code || '');
    setManualSlot(activeBrand.slots?.[0] || '14:00');
    setReschedSlot(activeBrand.slots?.[1] || activeBrand.slots?.[0] || '16:00');
  }, [activeBrand.id]);

  async function fetchThread(leadId) {
    if (!leadId) {
      setThreadData({ lead: null, messages: [], bookings: [] });
      return;
    }
    setLoadingThread(true);
    try {
      const res = await fetch(apiUrl(`/api/inbox/thread?lead_id=${encodeURIComponent(leadId)}`));
      const data = await res.json();
      setThreadData(data);
      if (data.lead?.is_simulated === 0 || data.lead?.chat_mode !== 'BOT_AUTO') {
        setComposerRole('staff');
      }
    } finally {
      setLoadingThread(false);
    }
  }

  useEffect(() => {
    fetchThread(selectedLeadId);
  }, [selectedLeadId, realtimeTick]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadData.messages?.length]);

  const filteredLeads = leads.filter((l) => {
    if (platformFilter !== 'ALL' && l.platform !== platformFilter) return false;
    if (modeFilter === 'HESITATING') return l.stage === 'HESITATING';
    if (modeFilter !== 'ALL' && l.chat_mode !== modeFilter) return false;
    return true;
  });

  async function handleCreateSimLead(e) {
    e.preventDefault();
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl('/api/inbox/sim-start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand.id,
          platform: newPlatform,
          chatMode: newChatMode,
          fullName: newName || 'Khách test demo',
          skuCode: newSku
        })
      });
      const data = await res.json();
      if (data.ok && data.lead) {
        setShowNewSim(false);
        await onReloadOverview(data.lead.lead_id);
        setThreadData({ lead: data.lead, messages: data.messages, bookings: data.bookings });
        setComposerRole(newChatMode === 'BOT_AUTO' ? 'customer' : 'staff');
      }
    } finally {
      setSending(false);
    }
  }

  async function sendCustomerText(customText, callbackData = '') {
    const lead = threadData.lead;
    if (!lead) return;
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl('/api/inbox/customer-action'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: lead.lead_id,
          text: customText ?? inputText,
          callbackData
        })
      });
      const data = await res.json();
      if (data.ok) {
        if (!customText && !callbackData) setInputText('');
        setThreadData({ lead: data.lead, messages: data.messages, bookings: data.bookings });
        await onReloadOverview(lead.lead_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function sendStaffMessage() {
    const lead = threadData.lead;
    if (!lead || !inputText.trim()) return;
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl('/api/inbox/staff-reply'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: lead.lead_id,
          text: inputText.trim()
        })
      });
      const data = await res.json();
      if (data.ok) {
        setInputText('');
        setThreadData({ lead: data.lead, messages: data.messages, bookings: data.bookings });
        await onReloadOverview(lead.lead_id);
      } else {
        setActionMsg(data.error || 'Gửi thất bại');
      }
    } finally {
      setSending(false);
    }
  }

  async function handleComposerSubmit(e) {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    if (composerRole === 'staff') {
      await sendStaffMessage();
    } else {
      await sendCustomerText(inputText.trim());
    }
  }

  async function handleSwitchMode(chatMode) {
    const lead = threadData.lead;
    if (!lead) return;
    setSending(true);
    try {
      const res = await fetch(apiUrl('/api/inbox/mode'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.lead_id, chatMode })
      });
      const data = await res.json();
      if (data.ok) {
        setThreadData((prev) => ({ ...prev, lead: data.lead, messages: data.messages }));
        setComposerRole(chatMode === 'BOT_AUTO' ? 'customer' : 'staff');
        await onReloadOverview(lead.lead_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleManualBooking(e) {
    e.preventDefault();
    const lead = threadData.lead;
    if (!lead) return;
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl('/api/bookings/manual'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand.id,
          leadId: lead.lead_id,
          skuCode: manualSku,
          checkInDate: manualDate,
          checkOutDate: activeBrand.archetype === 'ROOM_NIGHT' ? manualDateOut : '',
          timeSlot: activeBrand.archetype === 'ROOM_NIGHT' ? '' : manualSlot,
          guestsCount: manualGuests,
          guestPhone: manualPhone || lead.phone || '',
          forceStaffConfirm: true
        })
      });
      const data = await res.json();
      if (data.ok) {
        setActionMsg(`Đã tạo & chốt mã #${data.booking.ref_code} từ hội thoại 1-1.`);
        await fetchThread(lead.lead_id);
        await onReloadOverview(lead.lead_id);
      } else {
        setActionMsg(data.reason === 'SOLD_OUT' ? 'Lịch này đã hết kho trống!' : data.error || 'Không thể tạo đơn');
      }
    } finally {
      setSending(false);
    }
  }

  async function handleBookingAction(refCode, payload) {
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl(`/api/bookings/${encodeURIComponent(refCode)}/action`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.ok) {
        setReschedTargetRef('');
        setActionMsg(`Cập nhật #${refCode} → ${data.booking.status}`);
        await fetchThread(threadData.lead.lead_id);
        await onReloadOverview(threadData.lead.lead_id);
      } else {
        setActionMsg(data.error || 'Không thể cập nhật booking');
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSimulateDeposit(refCode) {
    setSending(true);
    setActionMsg('');
    try {
      const res = await fetch(apiUrl(`/api/bookings/${encodeURIComponent(refCode)}/simulate-deposit`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: salesPin })
      });
      const data = await res.json();
      if (data.ok) {
        setActionMsg(`💸 Đã nổ cọc VietQR cho #${refCode}!`);
        await fetchThread(threadData.lead.lead_id);
        await onReloadOverview(threadData.lead.lead_id);
      } else {
        setActionMsg(data.error || 'Không ghi nhận được cọc');
      }
    } finally {
      setSending(false);
    }
  }

  const activeLead = threadData.lead;
  const pMeta = PLATFORM_META[activeLead?.platform || 'telegram'] || PLATFORM_META.telegram;
  const modeMeta = CHAT_MODE_META[activeLead?.chat_mode || 'BOT_AUTO'] || CHAT_MODE_META.BOT_AUTO;

  const quickPresets = activeBrand.id === 'still_saigon'
    ? [
        'Tư vấn giúp phòng 2 người cuối tuần ngân sách ~1tr7/đêm',
        'Gia đình 4 người cuối tuần còn phòng nào?',
        'Cho mình gặp nhân viên xuất hoá đơn VAT công ty',
        'Mình muốn dời lịch sang tuần sau',
        'Huỷ đơn giúp mình nhé'
      ]
    : [
        `Tư vấn giúp mình gói phù hợp tại ${activeBrand.shortName}`,
        'Cho mình gặp chuyên viên tư vấn trực tiếp 1-1',
        'Mình muốn dời lịch sang ngày khác'
      ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* LEFT: CONVERSATION LIST & FILTERS */}
      <Card className="lg:col-span-3">
        <CardHeader className="p-4 pb-3 space-y-2.5 border-b border-zinc-100">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Hội thoại ({filteredLeads.length})</CardTitle>
            <Button size="sm" variant={showNewSim ? 'secondary' : 'default'} onClick={() => setShowNewSim((v) => !v)}>
              <Plus className="w-3.5 h-3.5" />
              Test mới
            </Button>
          </div>

          {showNewSim && (
            <form onSubmit={handleCreateSimLead} className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2">
              <div className="text-xs font-semibold text-zinc-900">Tạo phiên test đa kênh</div>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Tên khách test"
                className="h-8 text-xs"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <Select value={newPlatform} onChange={(e) => setNewPlatform(e.target.value)} className="h-8 text-xs">
                  <option value="telegram">Telegram</option>
                  <option value="zalo">Zalo OA</option>
                  <option value="whatsapp">WhatsApp</option>
                </Select>
                <Select value={newChatMode} onChange={(e) => setNewChatMode(e.target.value)} className="h-8 text-xs">
                  <option value="BOT_AUTO">1. Bot tự chốt</option>
                  <option value="STAFF_1ON1">2. Nhân viên 1-1</option>
                </Select>
              </div>
              <Select value={newSku} onChange={(e) => setNewSku(e.target.value)} className="h-8 text-xs">
                <option value="">-- Mở menu chung --</option>
                {activeBrand.skus.map((s) => (
                  <option key={s.code} value={s.code}>{s.code} — {s.name}</option>
                ))}
              </Select>
              <Button type="submit" size="sm" className="w-full" disabled={sending}>
                Khởi tạo chat
              </Button>
            </form>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <Select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} className="h-8 text-xs">
              <option value="ALL">Mọi kịch bản</option>
              <option value="BOT_AUTO">1. Bot tự chốt</option>
              <option value="STAFF_1ON1">2. Nhân viên 1-1</option>
              <option value="BOT_TO_STAFF">3. Bot → Người</option>
              <option value="HESITATING">Đang phân vân</option>
            </Select>
            <Select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)} className="h-8 text-xs">
              <option value="ALL">Mọi kênh</option>
              <option value="telegram">Telegram</option>
              <option value="zalo">Zalo OA</option>
              <option value="whatsapp">WhatsApp</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-2 max-h-[640px] overflow-y-auto space-y-1.5">
          {filteredLeads.map((l) => {
            const pm = PLATFORM_META[l.platform] || PLATFORM_META.telegram;
            const mm = CHAT_MODE_META[l.chat_mode] || CHAT_MODE_META.BOT_AUTO;
            const isSelected = l.lead_id === selectedLeadId;
            return (
              <button
                key={l.lead_id}
                onClick={() => onSelectLead(l.lead_id)}
                className={`w-full text-left rounded-lg border p-2.5 transition-colors cursor-pointer ${
                  isSelected ? 'border-zinc-900 bg-zinc-100/80' : 'border-zinc-200 bg-white hover:bg-zinc-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-xs text-zinc-950 truncate">{l.full_name}</span>
                  <span className="text-[10px] font-mono text-zinc-500">{l.stage}</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <Badge variant={pm.badgeVariant} className="text-[10px] px-1.5 py-0">
                    {l.is_simulated === 0 ? 'TG LIVE' : pm.name}
                  </Badge>
                  <Badge variant={mm.variant} className="text-[10px] px-1.5 py-0">
                    {mm.shortLabel}
                  </Badge>
                </div>
                <div className="text-[10px] text-zinc-500 mt-1 truncate">
                  {l.flow_origin} • {l.utm_source}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* CENTER: MULTI-CHANNEL CHAT & 3 SCENARIO SWITCHER */}
      <Card className="lg:col-span-5 flex flex-col">
        {!activeLead ? (
          <CardContent className="p-10 text-center text-sm text-zinc-500">
            Chọn một hội thoại bên trái hoặc bấm <strong>+ Test mới</strong> để chạy kịch bản.
          </CardContent>
        ) : (
          <>
            <CardHeader className={`p-4 border-b rounded-t-xl ${pMeta.bgHeader}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-zinc-950">{activeLead.full_name}</span>
                    <Badge variant={pMeta.badgeVariant}>
                      {activeLead.platform === 'telegram'
                        ? activeLead.is_simulated === 0
                          ? 'Telegram [LIVE BOT THẬT]'
                          : 'Telegram [Simulator]'
                        : pMeta.badgeText}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-zinc-600 mt-0.5">
                    Chế độ hiện tại: <strong>{modeMeta.label}</strong>
                    {activeLead.handoff_reason ? ` • ${activeLead.handoff_reason}` : ''}
                  </div>
                </div>
              </div>

              {/* 3 Scenario Mode Controls */}
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button
                  size="sm"
                  variant={activeLead.chat_mode === 'BOT_AUTO' ? 'default' : 'outline'}
                  className="h-7 text-xs"
                  onClick={() => handleSwitchMode('BOT_AUTO')}
                  disabled={sending}
                >
                  <Bot className="w-3 h-3" /> 1. Bot tự chốt
                </Button>
                <Button
                  size="sm"
                  variant={activeLead.chat_mode === 'STAFF_1ON1' ? 'default' : 'outline'}
                  className="h-7 text-xs"
                  onClick={() => handleSwitchMode('STAFF_1ON1')}
                  disabled={sending}
                >
                  <UserCheck className="w-3 h-3" /> 2. Nhân viên 1-1
                </Button>
                <Button
                  size="sm"
                  variant={activeLead.chat_mode === 'BOT_TO_STAFF' ? 'default' : 'outline'}
                  className="h-7 text-xs"
                  onClick={() => handleSwitchMode('BOT_TO_STAFF')}
                  disabled={sending}
                >
                  <User className="w-3 h-3" /> 3. Bot → Người
                </Button>
              </div>
            </CardHeader>

            {/* Messages Timeline */}
            <CardContent className="p-4 space-y-3 h-[420px] overflow-y-auto bg-zinc-50/60">
              {loadingThread && <div className="text-xs text-zinc-400 text-center">Đang tải tin nhắn...</div>}
              {threadData.messages.map((m) => {
                let btns = [];
                try {
                  btns = JSON.parse(m.buttons_json || '[]');
                } catch {
                  btns = [];
                }
                if (m.sender_role === 'system') {
                  return (
                    <div key={m.id} className="text-center my-1">
                      <span className="inline-block rounded-full border border-zinc-200 bg-white px-3 py-1 text-[11px] text-zinc-600">
                        {m.text}
                      </span>
                    </div>
                  );
                }
                const isCustomer = m.sender_role === 'customer';
                const isStaff = m.sender_role === 'staff';
                const vietQrUrl = m.tag && m.tag.startsWith('vietqr:') ? m.tag.slice('vietqr:'.length) : '';
                return (
                  <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                    <div className="text-[10px] text-zinc-500 mb-0.5 px-1">
                      {isCustomer ? `👤 ${activeLead.full_name}` : isStaff ? '👩‍💼 Nhân viên (1-1)' : '🤖 AI Bot'} • {m.created_at?.slice(11, 16)}
                    </div>
                    <div
                      className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                        isCustomer
                          ? 'bg-white border border-zinc-200 text-zinc-900'
                          : isStaff
                            ? 'bg-amber-50 border border-amber-200 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-50'
                      }`}
                    >
                      {vietQrUrl && (
                        <div className="mb-2 rounded-lg bg-white p-2 inline-block">
                          <img src={vietQrUrl} alt="VietQR" className="w-40 h-auto rounded" />
                        </div>
                      )}
                      {renderRichText(m.text)}
                    </div>
                    {btns.length > 0 && (
                      <div className="flex flex-wrap justify-end gap-1.5 mt-1.5 max-w-[90%]">
                        {btns.map((b, i) => (
                          <button
                            key={i}
                            disabled={sending || activeLead.is_simulated === 0}
                            onClick={() => sendCustomerText(b.label, b.data)}
                            className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 cursor-pointer"
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </CardContent>

            {/* Quick Customer Scenario Chips + Dual Composer */}
            <div className="border-t border-zinc-200 p-3 bg-white rounded-b-xl space-y-2.5">
              {activeLead.is_simulated === 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {quickPresets.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={sending}
                      onClick={() => sendCustomerText(q)}
                      className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                    >
                      💬 {q}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setComposerRole('customer')}
                  disabled={activeLead.is_simulated === 0}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    composerRole === 'customer'
                      ? 'bg-zinc-900 text-white'
                      : 'bg-zinc-100 text-zinc-700 disabled:opacity-40'
                  }`}
                >
                  👤 Nhắn vai Khách (Simulator)
                </button>
                <button
                  type="button"
                  onClick={() => setComposerRole('staff')}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    composerRole === 'staff' ? 'bg-amber-600 text-white' : 'bg-zinc-100 text-zinc-700'
                  }`}
                >
                  👩‍💼 Nhắn vai Nhân viên 1-1 {activeLead.is_simulated === 0 ? '(Đẩy thẳng sang Telegram)' : ''}
                </button>
              </div>

              <form onSubmit={handleComposerSubmit} className="flex gap-2">
                <Input
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    composerRole === 'staff'
                      ? 'Nhập tin nhắn Nhân viên trả lời 1-1...'
                      : 'Nhập câu hỏi của khách hàng (VD: Phòng 2 người cuối tuần 1tr7)...'
                  }
                />
                <Button type="submit" disabled={sending || !inputText.trim()}>
                  <Send className="w-4 h-4" />
                  Gửi
                </Button>
              </form>
            </div>
          </>
        )}
      </Card>

      {/* RIGHT: CRM UTM PROVENANCE & BOOKING LIFECYCLE */}
      <div className="lg:col-span-4 space-y-4">
        {actionMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {actionMsg}
          </div>
        )}

        {activeLead && (
          <>
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm">Nguồn gốc UTM & Trạng thái CRM</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-2 text-xs space-y-1.5">
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Số điện thoại</span>
                  <span className="font-semibold text-zinc-950">{activeLead.phone || 'Chưa thu thập'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Luồng tiếp cận</span>
                  <span className="font-medium text-zinc-900">{FLOW_LABELS[activeLead.flow_origin] || activeLead.flow_origin}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Click ID</span>
                  <span className="font-mono text-zinc-900">{activeLead.first_click_id || 'direct'}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">UTM Source / Medium</span>
                  <span className="font-medium text-zinc-900">{activeLead.utm_source} / {activeLead.utm_medium}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-zinc-100">
                  <span className="text-zinc-500">Campaign</span>
                  <span className="font-mono text-zinc-900">{activeLead.utm_campaign}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-zinc-500">Điểm Lead / Stage</span>
                  <span className="font-semibold text-zinc-900">{activeLead.lead_score}đ • {activeLead.stage}</span>
                </div>
              </CardContent>
            </Card>

            {/* Manual 1-1 Booking Creation */}
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm">Tạo & Chốt đơn từ hội thoại 1-1</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                <form onSubmit={handleManualBooking} className="space-y-2.5 text-xs">
                  <Select value={manualSku} onChange={(e) => setManualSku(e.target.value)} className="h-8 text-xs">
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name} ({formatVnd(s.price)})
                      </option>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-0.5">
                        {activeBrand.archetype === 'ROOM_NIGHT' ? 'Check-in' : 'Ngày hẹn'}
                      </label>
                      <Input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} className="h-8 text-xs" />
                    </div>
                    {activeBrand.archetype === 'ROOM_NIGHT' ? (
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-0.5">Check-out</label>
                        <Input type="date" value={manualDateOut} onChange={(e) => setManualDateOut(e.target.value)} className="h-8 text-xs" />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-zinc-500 mb-0.5">Khung giờ</label>
                        <Select value={manualSlot} onChange={(e) => setManualSlot(e.target.value)} className="h-8 text-xs">
                          {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 items-center">
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={manualGuests}
                      onChange={(e) => setManualGuests(Number(e.target.value || 1))}
                      className="h-8 text-xs w-16"
                    />
                    <Input
                      value={manualPhone}
                      onChange={(e) => setManualPhone(e.target.value)}
                      placeholder={activeLead.phone || 'SĐT khách'}
                      className="h-8 text-xs flex-1"
                    />
                    <Button type="submit" size="sm" disabled={sending}>
                      Chốt đơn 1-1
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Existing Bookings for this Customer */}
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm">Booking / Lịch hẹn ({threadData.bookings.length})</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-2 space-y-3">
                {threadData.bookings.length === 0 ? (
                  <div className="text-xs text-zinc-400">Chưa phát sinh booking nào từ hội thoại này.</div>
                ) : (
                  threadData.bookings.map((b) => {
                    const st = BOOKING_STATUS_META[b.status] || { label: b.status, variant: 'outline' };
                    const isCancelled = b.status === 'CANCELLED';
                    return (
                      <div key={b.ref_code} className="rounded-lg border border-zinc-200 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-zinc-950">#{b.ref_code}</span>
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </div>
                        <div className="font-medium text-zinc-900">{b.sku_code} — {b.sku_name}</div>
                        <div className="text-zinc-600">
                          Lịch: <strong>{formatBookingSchedule(b)}</strong>
                          {b.previous_schedule && (
                            <span className="block text-[11px] text-zinc-400">Lịch cũ: <s>{b.previous_schedule}</s></span>
                          )}
                        </div>
                        <div className="flex justify-between text-zinc-700">
                          <span>Tổng tiền:</span>
                          <strong>{formatVnd(b.total_amount_vnd)}</strong>
                        </div>
                        {b.deposit_status && b.deposit_status !== 'NONE' && (
                          <div className="flex items-center justify-between pt-0.5">
                            <span className="text-zinc-500">Cọc VietQR:</span>
                            <Badge variant={b.deposit_status === 'DEPOSIT_PAID' ? 'success' : 'warning'}>
                              {b.deposit_status === 'DEPOSIT_PAID'
                                ? `Đã thu ${formatVnd(b.deposit_paid_vnd)}`
                                : `Chờ cọc ${formatVnd(b.deposit_required_vnd)}`}
                            </Badge>
                          </div>
                        )}

                        {!isCancelled && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {b.deposit_status === 'AWAITING_DEPOSIT' && (
                              <Button
                                size="sm"
                                className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => handleSimulateDeposit(b.ref_code)}
                              >
                                💸 Nổ cọc VietQR (3s)
                              </Button>
                            )}
                            {b.status === 'PENDING_STAFF' && (
                              <Button size="sm" className="h-7 text-[11px]" onClick={() => handleBookingAction(b.ref_code, { action: 'approve' })}>
                                <Check className="w-3 h-3" /> Duyệt chốt
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                setReschedTargetRef(reschedTargetRef === b.ref_code ? '' : b.ref_code);
                                setReschedDate(addDays(b.check_in_date || today, 2));
                                setReschedDateOut(addDays(b.check_in_date || today, 4));
                              }}
                            >
                              <Calendar className="w-3 h-3" /> Dời lịch
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => handleBookingAction(b.ref_code, { action: 'checkin' })}
                            >
                              <QrCode className="w-3 h-3" /> Check-in
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] text-red-600 border-red-200 hover:bg-red-50"
                              onClick={() => handleBookingAction(b.ref_code, { action: 'cancel', reason: 'Huỷ từ Live Inbox' })}
                            >
                              <XCircle className="w-3 h-3" /> Huỷ
                            </Button>
                          </div>
                        )}

                        {reschedTargetRef === b.ref_code && (
                          <div className="rounded bg-zinc-50 border border-zinc-200 p-2.5 space-y-2 mt-1">
                            <div className="font-semibold text-[11px] text-zinc-700">Chọn lịch mới để dời:</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <Input type="date" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} className="h-7 text-[11px]" />
                              {activeBrand.archetype === 'ROOM_NIGHT' ? (
                                <Input type="date" value={reschedDateOut} onChange={(e) => setReschedDateOut(e.target.value)} className="h-7 text-[11px]" />
                              ) : (
                                <Select value={reschedSlot} onChange={(e) => setReschedSlot(e.target.value)} className="h-7 text-[11px]">
                                  {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                  ))}
                                </Select>
                              )}
                            </div>
                            <Button
                              size="sm"
                              className="w-full h-7 text-[11px]"
                              onClick={() =>
                                handleBookingAction(b.ref_code, {
                                  action: 'reschedule',
                                  newCheckInDate: reschedDate,
                                  newCheckOutDate: activeBrand.archetype === 'ROOM_NIGHT' ? reschedDateOut : '',
                                  newTimeSlot: activeBrand.archetype === 'ROOM_NIGHT' ? '' : reschedSlot
                                })
                              }
                            >
                              Xác nhận dời lịch
                            </Button>
                          </div>
                        )}

                        <div className="flex gap-3 pt-1 border-t border-zinc-100 text-[11px]">
                          <a href={apiUrl(`/voucher/${b.ref_code}`)} target="_blank" rel="noreferrer" className="text-zinc-600 hover:text-zinc-950 inline-flex items-center gap-1">
                            <ExternalLink className="w-3 h-3" /> Thẻ QR Khách
                          </a>
                          <a href={apiUrl(`/track/${b.ref_code}?pin=${encodeURIComponent(salesPin)}`)} target="_blank" rel="noreferrer" className="text-zinc-600 hover:text-zinc-950 inline-flex items-center gap-1">
                            <ExternalLink className="w-3 h-3" /> Màn hình Lễ tân
                          </a>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
