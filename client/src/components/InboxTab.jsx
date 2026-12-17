import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  MessageSquare,
  Phone,
  Plus,
  QrCode,
  Search,
  Send,
  User,
  UserCheck,
  Wallet,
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
  formatPriceSmart,
  formatUtmSource,
  formatVnd,
  LEAD_STAGE_META,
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

function getInitials(name = '') {
  const clean = String(name || 'KH').replace(/\([^)]*\)/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export default function InboxTab({
  repId = 'main',
  salesPin = '8888',
  realtimeTick = 0,
  activeBrand,
  leads,
  selectedLeadId,
  onSelectLead,
  onReloadOverview
}) {
  const today = getTodayStr();
  const [mobilePane, setMobilePane] = useState('chat'); // 'list' | 'chat' | 'crm'
  const [rightTab, setRightTab] = useState('bookings'); // 'bookings' | 'crm'
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [threadData, setThreadData] = useState({ lead: null, messages: [], bookings: [] });
  const [loadingThread, setLoadingThread] = useState(false);

  const [showNewSim, setShowNewSim] = useState(false);
  const [newPlatform, setNewPlatform] = useState('telegram');
  const [newChatMode, setNewChatMode] = useState('BOT_AUTO');
  const [newName, setNewName] = useState('Khách test demo');
  const [newSku, setNewSku] = useState('');

  const [composerRole, setComposerRole] = useState('customer');
  const [showPresets, setShowPresets] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  const [manualSku, setManualSku] = useState(activeBrand.skus[0]?.code || '');
  const [manualDate, setManualDate] = useState(addDays(today, 1));
  const [manualDateOut, setManualDateOut] = useState(addDays(today, 2));
  const [manualSlot, setManualSlot] = useState(activeBrand.slots?.[0] || '14:00');
  const [manualGuests, setManualGuests] = useState(2);
  const [manualPhone, setManualPhone] = useState('');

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
    if (modeFilter === 'ATTENTION') {
      if (l.chat_mode !== 'BOT_TO_STAFF' && l.chat_mode !== 'STAFF_1ON1') return false;
    } else if (modeFilter === 'HESITATING') {
      if (l.stage !== 'HESITATING') return false;
    } else if (modeFilter !== 'ALL' && l.chat_mode !== modeFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${l.full_name} ${l.phone || ''} ${l.utm_source || ''} ${l.first_click_id || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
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
        setMobilePane('chat');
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
        setRightTab('bookings');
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
        setActionMsg(`Đã cập nhật #${refCode} thành công.`);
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
        setActionMsg(`Đã ghi nhận thanh toán cọc VietQR cho #${refCode}.`);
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

  const quickPresets =
    activeBrand.id === 'still_saigon'
      ? [
          'Tư vấn giúp phòng 2 người cuối tuần ngân sách ~1tr7/đêm',
          'Gia đình 4 người cuối tuần còn phòng nào?',
          'Cho mình gặp nhân viên xuất hoá đơn VAT công ty',
          'Mình muốn dời lịch sang tuần sau'
        ]
      : [
          `Tư vấn giúp mình gói phù hợp tại ${activeBrand.shortName}`,
          'Cho mình gặp chuyên viên tư vấn trực tiếp 1-1',
          'Mình muốn dời lịch sang ngày khác'
        ];

  return (
    <div className="space-y-4">
      {/* Header + Mobile Pane Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-[#0A2540] leading-[1.15] py-0.5">
            Hộp thư Đa kênh &amp; Bàn giao AI
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi realtime hội thoại từ Telegram thật &amp; Simulator đa kênh của <strong>{activeBrand.shortName}</strong>.
          </p>
        </div>

        <div className="lg:hidden inline-flex rounded-xl border border-slate-200 bg-white p-1 gap-1">
          {[
            { id: 'list', label: `Khách (${filteredLeads.length})` },
            { id: 'chat', label: 'Khung Chat' },
            { id: 'crm', label: `Đơn (${threadData.bookings.length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobilePane(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                mobilePane === tab.id ? 'bg-[#0A2540] text-white' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-210px)] lg:min-h-[620px]">
        {/* PANE 1: THREAD LIST */}
        <Card className={`lg:col-span-3 flex flex-col overflow-hidden ${mobilePane === 'list' ? 'flex' : 'hidden lg:flex'}`}>
          <CardHeader className="p-3.5 pb-3 space-y-2.5 border-b border-slate-100 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">Hội thoại ({filteredLeads.length})</CardTitle>
              <Button size="sm" variant={showNewSim ? 'secondary' : 'default'} onClick={() => setShowNewSim((v) => !v)}>
                <Plus className="w-3.5 h-3.5" /> Tạo mới
              </Button>
            </div>

            {showNewSim && (
              <form onSubmit={handleCreateSimLead} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="text-xs font-semibold text-[#0A2540]">Tạo phiên mô phỏng mới</div>
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Tên khách hàng"
                  className="h-8 text-xs"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Select value={newPlatform} onChange={(e) => setNewPlatform(e.target.value)} className="h-8 text-xs">
                    <option value="telegram">Telegram</option>
                    <option value="zalo">Zalo OA</option>
                    <option value="whatsapp">WhatsApp</option>
                  </Select>
                  <Select value={newChatMode} onChange={(e) => setNewChatMode(e.target.value)} className="h-8 text-xs">
                    <option value="BOT_AUTO">AI Tự chốt</option>
                    <option value="STAFF_1ON1">Chuyên viên 1-1</option>
                  </Select>
                </div>
                <Select value={newSku} onChange={(e) => setNewSku(e.target.value)} className="h-8 text-xs">
                  <option value="">-- Mở menu chung --</option>
                  {activeBrand.skus.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
                <Button type="submit" size="sm" className="w-full" disabled={sending}>
                  Bắt đầu hội thoại
                </Button>
              </form>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, SĐT, nguồn..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} className="h-8 text-xs">
                <option value="ALL">Trạng thái</option>
                <option value="ATTENTION">Cần 1-1</option>
                <option value="BOT_AUTO">AI Tự chốt</option>
                <option value="HESITATING">Phân vân</option>
              </Select>
              <Select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)} className="h-8 text-xs">
                <option value="ALL">Mọi kênh</option>
                <option value="telegram">Telegram</option>
                <option value="zalo">Zalo OA</option>
                <option value="whatsapp">WhatsApp</option>
              </Select>
            </div>
          </CardHeader>

          <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-1.5">
            {filteredLeads.map((l) => {
              const pm = PLATFORM_META[l.platform] || PLATFORM_META.telegram;
              const mm = CHAT_MODE_META[l.chat_mode] || CHAT_MODE_META.BOT_AUTO;
              const stageMeta = LEAD_STAGE_META[l.stage] || { label: l.stage, variant: 'outline' };
              const isSelected = l.lead_id === selectedLeadId;
              return (
                <button
                  key={l.lead_id}
                  type="button"
                  onClick={() => {
                    onSelectLead(l.lead_id);
                    setMobilePane('chat');
                  }}
                  className={`w-full text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-sky-300 bg-sky-50/80 shadow-2xs'
                      : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className={`relative w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${pm.avatarBg}`}>
                      {getInitials(l.full_name)}
                      <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${pm.dotClass}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-[#0A2540] truncate">{l.full_name}</span>
                        {l.is_simulated === 0 && (
                          <span className="rounded bg-emerald-100 text-emerald-700 px-1 text-[9px] font-semibold shrink-0">
                            Live TG
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {l.phone ? l.phone : formatUtmSource(l.utm_source)}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        <Badge variant={mm.variant} className="text-[10px] px-1.5 py-0">
                          {mm.shortLabel}
                        </Badge>
                        <Badge variant={stageMeta.variant} className="text-[10px] px-1.5 py-0">
                          {stageMeta.label}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* PANE 2: LIVE CONVERSATION & MODE SWITCHER */}
        <Card className={`lg:col-span-5 flex flex-col overflow-hidden ${mobilePane === 'chat' ? 'flex min-h-[540px]' : 'hidden lg:flex'}`}>
          {!activeLead ? (
            <CardContent className="flex-1 flex items-center justify-center p-10 text-center text-sm text-slate-500">
              Chọn một hội thoại bên trái hoặc bấm <strong>Tạo mới</strong> để mô phỏng kịch bản.
            </CardContent>
          ) : (
            <>
              <CardHeader className={`p-3.5 sm:p-4 border-b shrink-0 ${pMeta.bgHeader}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 ${pMeta.avatarBg}`}>
                      {getInitials(activeLead.full_name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display font-bold text-sm text-[#0A2540] truncate">
                          {activeLead.full_name}
                        </span>
                        <Badge variant={activeLead.is_simulated === 0 ? 'success' : pMeta.badgeVariant}>
                          {activeLead.platform === 'telegram'
                            ? activeLead.is_simulated === 0
                              ? 'Telegram Thật'
                              : 'Telegram Mô phỏng'
                            : pMeta.badgeText}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">
                        Chế độ: <strong>{modeMeta.label}</strong>
                        {activeLead.handoff_reason ? ` · ${activeLead.handoff_reason}` : ''}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3-Mode Segmented Control */}
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/90 border border-slate-200/80 p-1 mt-2.5">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleSwitchMode('BOT_AUTO')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[11px] font-medium transition-all cursor-pointer ${
                      activeLead.chat_mode === 'BOT_AUTO'
                        ? 'bg-[#0A2540] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#0A2540]'
                    }`}
                  >
                    <Bot className="w-3 h-3 shrink-0" /> AI Tự chốt
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleSwitchMode('BOT_TO_STAFF')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[11px] font-medium transition-all cursor-pointer ${
                      activeLead.chat_mode === 'BOT_TO_STAFF'
                        ? 'bg-amber-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#0A2540]'
                    }`}
                  >
                    <User className="w-3 h-3 shrink-0" /> Bot → Người
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleSwitchMode('STAFF_1ON1')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 px-2 text-[11px] font-medium transition-all cursor-pointer ${
                      activeLead.chat_mode === 'STAFF_1ON1'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-[#0A2540]'
                    }`}
                  >
                    <UserCheck className="w-3 h-3 shrink-0" /> Chuyên viên 1-1
                  </button>
                </div>
              </CardHeader>

              {/* Chat Messages Timeline */}
              <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-3 bg-[#F8FAFC]">
                {loadingThread && (
                  <div className="text-xs text-slate-400 text-center">Đang đồng bộ hội thoại...</div>
                )}
                {threadData.messages.map((m) => {
                  let btns = [];
                  try {
                    btns = JSON.parse(m.buttons_json || '[]');
                  } catch {
                    btns = [];
                  }
                  if (m.sender_role === 'system') {
                    return (
                      <div key={m.id} className="text-center my-1.5">
                        <span className="inline-block rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-500 shadow-2xs">
                          {m.text}
                        </span>
                      </div>
                    );
                  }
                  const isCustomer = m.sender_role === 'customer';
                  const isStaff = m.sender_role === 'staff';
                  const vietQrUrl = m.tag && m.tag.startsWith('vietqr:') ? m.tag.slice('vietqr:'.length) : '';
                  const tierCode = m.tag && m.tag.startsWith('tier:') ? m.tag.slice('tier:'.length) : '';
                  const tierBadgeMap = {
                    BE_KEYWORD: { label: 'BE Keyword · 0 token', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                    BE_LEARNED: { label: 'BE Tự học · 0 token', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                    AI_DISTILLED: { label: 'AI Backup · +1 Rule BE', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
                    AI_BACKUP: { label: 'AI Backup', cls: 'bg-sky-50 text-sky-700 border-sky-200' }
                  };
                  const tierMeta = tierBadgeMap[tierCode] || null;
                  return (
                    <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                      <div className="text-[10px] font-medium text-slate-400 mb-1 px-1 flex flex-wrap items-center gap-1.5">
                        <span>{isCustomer ? activeLead.full_name : isStaff ? 'Chuyên viên 1-1' : 'AI Trợ lý'}</span>
                        {tierMeta && (
                          <span className={`inline-flex items-center rounded-full border px-1.5 py-0 text-[9px] font-semibold ${tierMeta.cls}`}>
                            {tierMeta.label}
                          </span>
                        )}
                        <span>· {m.created_at?.slice(11, 16)}</span>
                      </div>
                      <div
                        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                          isCustomer
                            ? 'bg-white border border-slate-200 text-[#0A2540] rounded-tl-sm'
                            : isStaff
                              ? 'bg-emerald-50 border border-emerald-200/90 text-[#0A2540] rounded-tr-sm'
                              : 'bg-sky-50/90 border border-sky-200/90 text-[#0A2540] rounded-tr-sm'
                        }`}
                      >
                        {vietQrUrl && (
                          <div className="mb-2 rounded-xl bg-white border border-sky-200 p-2 inline-block shadow-2xs">
                            <img src={vietQrUrl} alt="VietQR" className="w-40 h-auto rounded-lg" />
                          </div>
                        )}
                        {renderRichText(m.text)}
                      </div>
                      {btns.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-1.5 mt-1.5 max-w-[90%]">
                          {btns.map((b, i) => (
                            <button
                              key={i}
                              type="button"
                              disabled={sending || activeLead.is_simulated === 0}
                              onClick={() => sendCustomerText(b.label, b.data)}
                              className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0A2540] hover:bg-sky-50 shadow-2xs disabled:opacity-50 cursor-pointer"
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
              </div>

              {/* Composer + Quick Presets */}
              <div className="border-t border-slate-200/80 p-3 bg-white space-y-2 shrink-0">
                {activeLead.is_simulated === 1 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowPresets((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-[#0A2540] cursor-pointer"
                    >
                      {showPresets ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                      Câu hỏi thử nhanh (1 chạm)
                    </button>
                    {showPresets && (
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {quickPresets.map((q, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={sending}
                            onClick={() => sendCustomerText(q)}
                            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setComposerRole('customer')}
                    disabled={activeLead.is_simulated === 0}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      composerRole === 'customer'
                        ? 'bg-[#0A2540] text-white'
                        : 'bg-slate-100 text-slate-600 disabled:opacity-40'
                    }`}
                  >
                    Đóng vai Khách (Simulator)
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerRole('staff')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      composerRole === 'staff'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Trả lời 1-1 {activeLead.is_simulated === 0 ? '(Gửi thẳng sang Telegram)' : ''}
                  </button>
                </div>

                <form onSubmit={handleComposerSubmit} className="flex gap-2">
                  <Input
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={
                      composerRole === 'staff'
                        ? 'Nhập tin nhắn chuyên viên tư vấn...'
                        : 'Nhập câu hỏi của khách hàng...'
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

        {/* PANE 3: INSPECTOR (BOOKINGS + VIETQR / CRM + MANUAL) */}
        <Card className={`lg:col-span-4 flex flex-col overflow-hidden ${mobilePane === 'crm' ? 'flex' : 'hidden lg:flex'}`}>
          <CardHeader className="p-3.5 pb-0 border-b border-slate-100 shrink-0">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 mb-3">
              <button
                type="button"
                onClick={() => setRightTab('bookings')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  rightTab === 'bookings' ? 'bg-white text-[#0A2540] shadow-2xs' : 'text-slate-600'
                }`}
              >
                Đơn đặt &amp; VietQR ({threadData.bookings.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('crm')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  rightTab === 'crm' ? 'bg-white text-[#0A2540] shadow-2xs' : 'text-slate-600'
                }`}
              >
                Hồ sơ UTM &amp; Chốt 1-1
              </button>
            </div>
          </CardHeader>

          <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
            {actionMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {actionMsg}
              </div>
            )}

            {!activeLead ? (
              <div className="text-xs text-slate-400 text-center py-8">Chưa chọn hội thoại.</div>
            ) : rightTab === 'bookings' ? (
              threadData.bookings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center space-y-3">
                  <div className="text-xs text-slate-500">
                    Chưa có booking nào phát sinh từ hội thoại này. Bạn có thể chat bên cạnh để AI tự chốt hoặc tạo nhanh đơn 1-1.
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setRightTab('crm')}>
                    Tạo đơn 1-1 cho khách này
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {threadData.bookings.map((b) => {
                    const st = BOOKING_STATUS_META[b.status] || { label: b.status, variant: 'outline' };
                    const isCancelled = b.status === 'CANCELLED';
                    return (
                      <div key={b.ref_code} className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 text-xs shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#0A2540]">#{b.ref_code}</span>
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </div>

                        <div className="font-semibold text-[#0A2540]">
                          {b.sku_code} — {b.sku_name}
                        </div>

                        <div className="text-slate-600">
                          Lịch hẹn: <strong>{formatBookingSchedule(b)}</strong>
                          {b.previous_schedule && (
                            <span className="block text-[11px] text-slate-400">
                              Lịch cũ: <s>{b.previous_schedule}</s>
                            </span>
                          )}
                        </div>

                        <div className="flex justify-between items-baseline pt-1 border-t border-slate-100">
                          <span className="text-slate-500">Tổng giá trị</span>
                          <strong className="text-sm tabular-nums text-[#0A2540]">
                            {formatPriceSmart(b.total_amount_vnd)}
                          </strong>
                        </div>

                        {b.deposit_status && b.deposit_status !== 'NONE' && (
                          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
                            <span className="text-slate-500">Đặt cọc VietQR</span>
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
                                <Wallet className="w-3 h-3" /> Nổ cọc VietQR (3s)
                              </Button>
                            )}
                            {b.status === 'PENDING_STAFF' && (
                              <Button
                                size="sm"
                                className="h-7 text-[11px]"
                                onClick={() => handleBookingAction(b.ref_code, { action: 'approve' })}
                              >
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
                              onClick={() =>
                                handleBookingAction(b.ref_code, {
                                  action: 'cancel',
                                  reason: 'Huỷ từ Hộp thư 1-1'
                                })
                              }
                            >
                              <XCircle className="w-3 h-3" /> Huỷ
                            </Button>
                          </div>
                        )}

                        {reschedTargetRef === b.ref_code && (
                          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                            <div className="font-semibold text-[11px] text-slate-700">Chọn lịch mới để dời:</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <Input
                                type="date"
                                value={reschedDate}
                                onChange={(e) => setReschedDate(e.target.value)}
                                className="h-7 text-[11px]"
                              />
                              {activeBrand.archetype === 'ROOM_NIGHT' ? (
                                <Input
                                  type="date"
                                  value={reschedDateOut}
                                  onChange={(e) => setReschedDateOut(e.target.value)}
                                  className="h-7 text-[11px]"
                                />
                              ) : (
                                <Select
                                  value={reschedSlot}
                                  onChange={(e) => setReschedSlot(e.target.value)}
                                  className="h-7 text-[11px]"
                                >
                                  {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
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
                                  newCheckOutDate:
                                    activeBrand.archetype === 'ROOM_NIGHT' ? reschedDateOut : '',
                                  newTimeSlot: activeBrand.archetype === 'ROOM_NIGHT' ? '' : reschedSlot
                                })
                              }
                            >
                              Xác nhận dời lịch
                            </Button>
                          </div>
                        )}

                        <div className="flex justify-between gap-3 pt-2 border-t border-slate-100 text-[11px]">
                          <a
                            href={apiUrl(`/voucher/${b.ref_code}`)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-700 hover:text-sky-900 font-medium inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" /> Thẻ QR Khách
                          </a>
                          <a
                            href={apiUrl(`/track/${b.ref_code}?pin=${encodeURIComponent(salesPin)}`)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-600 hover:text-[#0A2540] font-medium inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" /> Màn hình Lễ tân
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-4">
                {/* UTM & CRM Metadata */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 text-xs space-y-2">
                  <div className="font-semibold text-[#0A2540] mb-1">Truy vết Nguồn UTM &amp; CRM</div>
                  <div className="flex justify-between py-1 border-b border-slate-200/60">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Phone className="w-3 h-3" /> Số điện thoại
                    </span>
                    <span className="font-semibold text-[#0A2540] font-mono">
                      {activeLead.phone || 'Chưa thu thập'}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200/60">
                    <span className="text-slate-500">Luồng tiếp cận</span>
                    <span className="font-medium text-[#0A2540]">
                      {FLOW_LABELS[activeLead.flow_origin] || activeLead.flow_origin}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200/60">
                    <span className="text-slate-500">Kênh UTM</span>
                    <span className="font-medium text-[#0A2540]">
                      {formatUtmSource(activeLead.utm_source)} ({activeLead.utm_campaign})
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200/60">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Link2 className="w-3 h-3" /> Click ID
                    </span>
                    <span className="font-mono text-[#0A2540]">{activeLead.first_click_id || 'direct'}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Điểm Lead</span>
                    <div className="flex items-center gap-2">
                      <div className="w-20 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.min(100, Number(activeLead.lead_score || 0))}%` }}
                        />
                      </div>
                      <span className="font-semibold text-[#0A2540]">{activeLead.lead_score}đ</span>
                    </div>
                  </div>
                </div>

                {/* Manual 1-1 Booking Form */}
                <form onSubmit={handleManualBooking} className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5 text-xs">
                  <div className="font-semibold text-[#0A2540]">Tạo &amp; Chốt đơn trực tiếp từ tư vấn 1-1</div>
                  <Select value={manualSku} onChange={(e) => setManualSku(e.target.value)} className="h-8 text-xs">
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name} ({formatPriceSmart(s.price)})
                      </option>
                    ))}
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        {activeBrand.archetype === 'ROOM_NIGHT' ? 'Check-in' : 'Ngày hẹn'}
                      </label>
                      <Input
                        type="date"
                        value={manualDate}
                        onChange={(e) => setManualDate(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                    {activeBrand.archetype === 'ROOM_NIGHT' ? (
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Check-out</label>
                        <Input
                          type="date"
                          value={manualDateOut}
                          onChange={(e) => setManualDateOut(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-0.5">Khung giờ</label>
                        <Select
                          value={manualSlot}
                          onChange={(e) => setManualSlot(e.target.value)}
                          className="h-8 text-xs"
                        >
                          {(activeBrand.slots || ['10:00', '14:00', '16:00']).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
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
                  </div>
                  <Button type="submit" size="sm" className="w-full" disabled={sending}>
                    Chốt &amp; cấp mã QR ngay
                  </Button>
                </form>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
