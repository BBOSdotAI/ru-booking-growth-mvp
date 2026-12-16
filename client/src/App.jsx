import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Bot,
  CalendarCheck2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  Wallet
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Separator
} from './components/ui/shadcn.jsx';
import { apiUrl, formatVnd } from './lib/format.js';
import CatalogTab from './components/CatalogTab.jsx';
import FlowsTab from './components/FlowsTab.jsx';
import InboxTab from './components/InboxTab.jsx';
import AttributionTab from './components/AttributionTab.jsx';

function cleanRepId(value) {
  return String(value || 'main')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '') || 'main';
}

function playSalesChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  } catch {
    // Bỏ qua nếu trình duyệt chặn autoplay âm thanh trước khi click
  }
}

export default function App() {
  const initialParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialRep = cleanRepId(
    initialParams.get('rep') || (typeof window !== 'undefined' ? localStorage.getItem('ru_sales_rep') : '') || 'main'
  );
  const initialBrand = initialParams.get('brand') || 'still_saigon';
  const initialLead = initialParams.get('lead') || '';

  const [repId, setRepId] = useState(initialRep);
  const [salesPin, setSalesPin] = useState(
    () => (typeof window !== 'undefined' ? localStorage.getItem('ru_sales_pin') || '8888' : '8888')
  );
  const [soundEnabled, setSoundEnabled] = useState(
    () => (typeof window !== 'undefined' ? localStorage.getItem('ru_sales_sound') !== '0' : true)
  );

  const [activeBrandId, setActiveBrandId] = useState(initialBrand);
  const [activeTab, setActiveTab] = useState(initialLead ? 'inbox' : 'catalog');
  const [attributionScope, setAttributionScope] = useState('brand');
  const [overview, setOverview] = useState(null);
  const [selectedLeadId, setSelectedLeadId] = useState(initialLead);
  const [initialPromoSku, setInitialPromoSku] = useState('');

  const [showQrModal, setShowQrModal] = useState(false);
  const [qrModalTab, setQrModalTab] = useState('customer');
  const [showCustomModal, setShowCustomModal] = useState(false);

  const [customBrandForm, setCustomBrandForm] = useState({
    brandName: '',
    industryArchetype: 'SERVICE_SLOT',
    websiteUrl: '',
    address: '',
    hotline: '',
    rawTextOrMenu: ''
  });
  const [creatingCustomBrand, setCreatingCustomBrand] = useState(false);
  const [customBrandError, setCustomBrandError] = useState('');

  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [liveToast, setLiveToast] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  const latestRef = useRef({
    repId,
    activeBrandId,
    attributionScope,
    selectedLeadId,
    soundEnabled
  });
  latestRef.current = {
    repId,
    activeBrandId,
    attributionScope,
    selectedLeadId,
    soundEnabled
  };

  function handleSavePin(nextPin) {
    setSalesPin(nextPin);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ru_sales_pin', nextPin);
    }
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ru_sales_sound', next ? '1' : '0');
    }
    if (next) playSalesChime();
  }

  function syncUrlRep(nextRepId) {
    if (typeof window === 'undefined') return;
    localStorage.setItem('ru_sales_rep', nextRepId);
    const url = new URL(window.location.href);
    url.searchParams.set('rep', nextRepId);
    url.searchParams.delete('sim_cid');
    window.history.replaceState({}, '', url.pathname + url.search);
  }

  async function loadOverview(
    nextRepId = repId,
    brandId = activeBrandId,
    scope = attributionScope,
    keepLeadId = selectedLeadId,
    options = {}
  ) {
    const { silent = false } = options;
    if (!silent) setLoading((prev) => (overview ? prev : true));
    try {
      const qs = new URLSearchParams({
        rep: cleanRepId(nextRepId),
        brand: brandId || '',
        scope: scope || 'brand'
      });
      const res = await fetch(apiUrl(`/api/overview?${qs.toString()}`));
      const data = await res.json();
      setOverview(data);

      const resolvedBrandId = data.activeBrand?.id || brandId;
      if (resolvedBrandId && resolvedBrandId !== activeBrandId) {
        setActiveBrandId(resolvedBrandId);
      }

      if (data.leads && data.leads.length > 0) {
        const stillExists = keepLeadId && data.leads.some((l) => l.lead_id === keepLeadId);
        if (stillExists) {
          setSelectedLeadId(keepLeadId);
        } else if (!silent || !keepLeadId) {
          setSelectedLeadId(data.leads[0].lead_id);
        }
      } else {
        setSelectedLeadId('');
      }
      return data;
    } finally {
      if (!silent) setLoading(false);
    }
  }

  // Mount: check sim_cid or deep-link lead
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const simCid = params.get('sim_cid');
    const urlBrand = params.get('brand');
    const urlLead = params.get('lead');
    const urlRep = cleanRepId(params.get('rep') || initialRep);

    syncUrlRep(urlRep);

    if (simCid) {
      fetch(apiUrl('/api/inbox/sim-start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId: urlRep,
          clickId: simCid,
          platform: 'telegram',
          chatMode: 'BOT_AUTO'
        })
      })
        .then((r) => r.json())
        .then((data) => {
          const targetBrand = data?.lead?.brand_id || urlBrand || activeBrandId;
          const targetLead = data?.lead?.lead_id || '';
          setActiveBrandId(targetBrand);
          setSelectedLeadId(targetLead);
          setActiveTab('inbox');
          return loadOverview(urlRep, targetBrand, attributionScope, targetLead);
        })
        .catch(() => loadOverview(urlRep, urlBrand || activeBrandId, attributionScope, urlLead));
    } else {
      loadOverview(urlRep, urlBrand || activeBrandId, attributionScope, urlLead);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Realtime SSE stream per rep workspace
  useEffect(() => {
    const cleanRep = cleanRepId(repId);
    const es = new EventSource(apiUrl(`/api/events?rep=${encodeURIComponent(cleanRep)}`));

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.onmessage = (msgEvent) => {
      try {
        const evt = JSON.parse(msgEvent.data || '{}');
        if (!evt.type || evt.type === 'connected') {
          setSseConnected(true);
          return;
        }

        setRealtimeTick((t) => t + 1);
        const cur = latestRef.current;
        loadOverview(cur.repId, cur.activeBrandId, cur.attributionScope, cur.selectedLeadId, { silent: true });

        if (evt.type === 'inbox_update') {
          const shouldAlert =
            evt.eventKind === 'customer' ||
            evt.eventKind === 'booking' ||
            evt.eventKind === 'deposit';

          if (shouldAlert && cur.soundEnabled) {
            playSalesChime();
          }

          if (evt.eventKind !== 'bot') {
            setLiveToast({
              id: Date.now(),
              leadId: evt.leadId,
              brandId: evt.brandId,
              fullName: evt.fullName || 'Khách hàng',
              eventKind: evt.eventKind,
              summary: evt.summary || '',
              isSimulated: evt.isSimulated
            });
          }
        }
      } catch {
        // ignore malformed frame
      }
    };

    return () => {
      setSseConnected(false);
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repId]);

  useEffect(() => {
    if (!liveToast) return;
    const timer = setTimeout(() => setLiveToast(null), 9000);
    return () => clearTimeout(timer);
  }, [liveToast]);

  async function handleSelectRep(nextRepRaw) {
    const nextRep = cleanRepId(nextRepRaw);
    setRepId(nextRep);
    syncUrlRep(nextRep);
    setLiveToast(null);
    await loadOverview(nextRep, activeBrandId, attributionScope, '');
  }

  async function handlePromptNewRep() {
    const raw = window.prompt('Nhập tên workspace Sales mới (chỉ chữ thường & số, vd: minh, team_hn):');
    if (!raw) return;
    await handleSelectRep(raw);
  }

  async function handleSelectBrand(brandId) {
    setActiveBrandId(brandId);
    setInitialPromoSku('');
    await loadOverview(repId, brandId, attributionScope, '');
  }

  async function handleChangeScope(scope) {
    setAttributionScope(scope);
    await loadOverview(repId, activeBrandId, scope, selectedLeadId);
  }

  async function handleUpdateBrandSettings(patch) {
    if (!overview?.activeBrand) return;
    await fetch(apiUrl(`/api/brands/${encodeURIComponent(overview.activeBrand.id)}/settings`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repId, ...patch })
    });
    await loadOverview(repId, overview.activeBrand.id, attributionScope, selectedLeadId);
  }

  async function handleQuickPromo(skuCode) {
    setInitialPromoSku(skuCode);
    setActiveTab('flows');
  }

  async function handleStartChatWithSku(skuCode) {
    const res = await fetch(apiUrl('/api/inbox/sim-start'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repId,
        brandId: activeBrandId,
        platform: 'telegram',
        chatMode: 'BOT_AUTO',
        fullName: `Khách hỏi ${skuCode}`,
        skuCode
      })
    });
    const data = await res.json();
    if (data.ok && data.lead) {
      await loadOverview(repId, activeBrandId, attributionScope, data.lead.lead_id);
      setSelectedLeadId(data.lead.lead_id);
      setActiveTab('inbox');
    }
  }

  async function handleSimulateClickId({ clickId, skuCode, fullName }) {
    const res = await fetch(apiUrl('/api/inbox/sim-start'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repId,
        brandId: activeBrandId,
        platform: 'telegram',
        chatMode: 'BOT_AUTO',
        clickId,
        skuCode,
        fullName
      })
    });
    const data = await res.json();
    if (data.ok && data.lead) {
      await loadOverview(repId, activeBrandId, attributionScope, data.lead.lead_id);
      setSelectedLeadId(data.lead.lead_id);
      setActiveTab('inbox');
    }
  }

  async function handleOpenLeadThread(leadId, targetBrandId = '') {
    if (targetBrandId && targetBrandId !== activeBrandId) {
      setActiveBrandId(targetBrandId);
      await loadOverview(repId, targetBrandId, attributionScope, leadId);
    }
    setSelectedLeadId(leadId);
    setActiveTab('inbox');
  }

  async function handleCreateCustomBrand(e) {
    e.preventDefault();
    if (!customBrandForm.brandName.trim()) {
      setCustomBrandError('Vui lòng nhập tên thương hiệu của khách hàng.');
      return;
    }
    setCreatingCustomBrand(true);
    setCustomBrandError('');
    try {
      const res = await fetch(apiUrl('/api/brands/custom'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          ...customBrandForm
        })
      });
      const data = await res.json();
      if (data.ok && data.brand) {
        setShowCustomModal(false);
        setCustomBrandForm({
          brandName: '',
          industryArchetype: 'SERVICE_SLOT',
          websiteUrl: '',
          address: '',
          hotline: '',
          rawTextOrMenu: ''
        });
        setActiveBrandId(data.brand.id);
        setActiveTab('catalog');
        await loadOverview(repId, data.brand.id, attributionScope, '');
      } else {
        setCustomBrandError(data.error || 'Không tạo được brand mới');
      }
    } catch (err) {
      setCustomBrandError(err.message || 'Lỗi kết nối server');
    } finally {
      setCreatingCustomBrand(false);
    }
  }

  async function handleDeleteCustomBrand(e, brand) {
    e.stopPropagation();
    if (!window.confirm(`Xoá thương hiệu custom "${brand.name}" khỏi workspace ${repId}?`)) return;
    let pinToUse = salesPin;
    const sendDelete = async (pin) =>
      fetch(apiUrl(`/api/brands/custom/${encodeURIComponent(brand.id)}`), {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-Sales-Pin': pin
        },
        body: JSON.stringify({ repId, pin })
      });

    let res = await sendDelete(pinToUse);
    if (res.status === 403) {
      const entered = window.prompt('Nhập mã PIN Sales (mặc định 8888) để xoá brand:', salesPin);
      if (!entered) return;
      pinToUse = entered.trim();
      handleSavePin(pinToUse);
      res = await sendDelete(pinToUse);
    }
    const data = await res.json();
    if (data.ok) {
      const fallbackBrand = brand.id === activeBrandId ? 'still_saigon' : activeBrandId;
      setActiveBrandId(fallbackBrand);
      await loadOverview(repId, fallbackBrand, attributionScope, '');
    } else {
      window.alert(data.error || 'Không xoá được brand');
    }
  }

  async function handleResetDemo() {
    if (!window.confirm(`Reset toàn bộ dữ liệu mẫu cho riêng workspace "${repId}"? (Các workspace khác không bị ảnh hưởng)`)) {
      return;
    }
    setResetting(true);
    try {
      let pinToUse = salesPin;
      const sendReset = async (pin) =>
        fetch(apiUrl('/api/demo/reset'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Sales-Pin': pin
          },
          body: JSON.stringify({ repId, pin })
        });

      let res = await sendReset(pinToUse);
      if (res.status === 403) {
        const entered = window.prompt('Mã PIN chưa khớp. Nhập mã PIN Sales (mặc định 8888) để Reset:', salesPin);
        if (!entered) return;
        pinToUse = entered.trim();
        handleSavePin(pinToUse);
        res = await sendReset(pinToUse);
      }

      const data = await res.json();
      if (!data.ok) {
        window.alert(data.error || 'Reset thất bại');
        return;
      }
      await loadOverview(repId, activeBrandId, attributionScope, '');
    } finally {
      setResetting(false);
    }
  }

  function copyValue(key, value) {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  if (loading && !overview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 text-sm text-zinc-600">
        Đang tải Sales Cockpit V2 (5 ngành + Custom Brand 60s + VietQR + Realtime SSE)...
      </div>
    );
  }

  const {
    brands = [],
    activeBrand,
    brandSettings,
    botInfo,
    repSession,
    repSessions = [],
    kpis,
    leads = [],
    bookings = [],
    byFlow = [],
    byUtmSource = [],
    skuInventoryToday = [],
    promoPosts = [],
    radarOpportunities = [],
    nurtureLogs = []
  } = overview || {};

  const attentionCount = leads.filter(
    (l) => l.chat_mode === 'BOT_TO_STAFF' || l.chat_mode === 'STAFF_1ON1'
  ).length;

  const repOptions = Array.from(
    new Set([
      'main',
      'cuong',
      'tony',
      repId,
      ...repSessions.map((r) => r.rep_id).filter(Boolean)
    ])
  );

  const depositEnabled = Boolean(brandSettings?.require_deposit);
  const depositPercent = Number(brandSettings?.deposit_percent || 30);
  const isSalesLinked = Boolean(repSession?.sales_telegram_chat_id);
  const salesPairingLink = botInfo?.hasRealBot && botInfo?.botUsername
    ? `https://t.me/${botInfo.botUsername}?start=saleslink_${repId}_${salesPin}`
    : '';

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      {/* Live Toast from SSE */}
      {liveToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-zinc-800 bg-zinc-950 text-white shadow-xl p-3.5 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 text-xs space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <span>
                {liveToast.eventKind === 'deposit'
                  ? '💸 Có giao dịch cọc VietQR!'
                  : liveToast.eventKind === 'booking'
                    ? '🎟️ Có lịch đặt mới!'
                    : '💬 Tin nhắn khách mới'}
              </span>
              {liveToast.isSimulated === 0 && (
                <Badge variant="success" className="text-[9px] px-1 py-0">Live TG</Badge>
              )}
            </div>
            <div className="text-zinc-300 truncate">
              <strong>{liveToast.fullName}</strong>: {liveToast.summary}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button
                size="sm"
                className="h-6 px-2 text-[11px] bg-white text-zinc-950 hover:bg-zinc-200"
                onClick={() => {
                  handleOpenLeadThread(liveToast.leadId, liveToast.brandId);
                  setLiveToast(null);
                }}
              >
                Mở hội thoại ngay
              </Button>
              <button
                type="button"
                className="text-[11px] text-zinc-400 hover:text-white"
                onClick={() => setLiveToast(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-zinc-900 text-white flex items-center justify-center font-bold text-sm">
                RB
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight">RuBooking — Sales Weapon V2</h1>
                  {botInfo?.hasRealBot ? (
                    <Badge variant="success" className="text-[11px]">
                      Live Bot: @{botInfo.botUsername}
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[11px]">
                      Offline Simulator Mode
                    </Badge>
                  )}
                  <Badge variant={sseConnected ? 'info' : 'outline'} className="text-[11px] gap-1">
                    <Radio className={`w-3 h-3 ${sseConnected ? 'animate-pulse text-sky-600' : ''}`} />
                    {sseConnected ? 'Live SSE' : 'Connecting...'}
                  </Badge>
                </div>
                <p className="text-xs text-zinc-500">
                  Demo đa ngành VN · UTM Attribution · Thu cọc VietQR · Custom Brand 60s · Cảnh báo Telegram 1-1
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Workspace / Rep Selector */}
              <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1">
                <UserCheck className="w-3.5 h-3.5 text-zinc-500" />
                <span className="text-[11px] text-zinc-500 hidden sm:inline">Workspace:</span>
                <Select
                  value={repId}
                  onChange={(e) => handleSelectRep(e.target.value)}
                  className="h-7 text-xs border-0 bg-transparent px-1 py-0 font-semibold focus-visible:ring-0"
                >
                  {repOptions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'main' ? 'Văn phòng (main)' : r === 'cuong' ? 'Anh Cường (cuong)' : r}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  title="Tạo workspace Sales mới"
                  onClick={handlePromptNewRep}
                  className="p-1 rounded hover:bg-zinc-200 text-zinc-600"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={handleToggleSound}
                title={soundEnabled ? 'Đang bật âm báo tin mới' : 'Đang tắt âm báo'}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-600" /> : <VolumeX className="w-3.5 h-3.5 text-zinc-400" />}
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100"
                onClick={() => setShowCustomModal(true)}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tạo Brand Khách (60s)
              </Button>

              <Button
                size="sm"
                variant={isSalesLinked ? 'outline' : 'secondary'}
                onClick={() => {
                  setQrModalTab(isSalesLinked ? 'customer' : 'sales_pair');
                  setShowQrModal(true);
                }}
              >
                <QrCode className="w-3.5 h-3.5" />
                {isSalesLinked ? 'QR Bot & Paired ✓' : 'Ghép QR Sales Alert'}
              </Button>

              <Button size="sm" variant="ghost" onClick={handleResetDemo} disabled={resetting} title="Reset workspace hiện tại (cần PIN)">
                <Lock className="w-3 h-3 mr-1 text-zinc-400" />
                <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                Reset mẫu
              </Button>
            </div>
          </div>

          {/* Brand Switcher */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {brands.map((b) => {
              const active = b.id === activeBrand?.id;
              return (
                <div
                  key={b.id}
                  onClick={() => handleSelectBrand(b.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleSelectBrand(b.id);
                  }}
                  className={`relative text-left rounded-lg border px-3 py-2 transition-all cursor-pointer ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white shadow-sm'
                      : 'border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold truncate">{b.icon} {b.shortName}</span>
                    {b.isCustom ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <Badge variant={active ? 'secondary' : 'violet'} className="text-[9px] px-1 py-0">
                          Custom
                        </Badge>
                        <button
                          type="button"
                          title="Xoá custom brand"
                          onClick={(e) => handleDeleteCustomBrand(e, b)}
                          className={`p-0.5 rounded ${active ? 'text-zinc-300 hover:text-red-300' : 'text-zinc-400 hover:text-red-600'}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <span className={`text-[10px] shrink-0 ${active ? 'text-zinc-300' : 'text-zinc-500'}`}>
                        {b.skus.length} SKU
                      </span>
                    )}
                  </div>
                  <div className={`text-[11px] truncate mt-0.5 ${active ? 'text-zinc-300' : 'text-zinc-500'}`}>
                    {b.industryLabel}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </header>

      {/* Brand Context Strip + Navigation Tabs */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {activeBrand && brandSettings && (
          <Card>
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg">{activeBrand.icon}</span>
                  <span className="font-semibold text-sm">{activeBrand.name}</span>
                  <Badge variant="outline" className="text-[11px]">{activeBrand.archetype}</Badge>
                  {activeBrand.isCustom && (
                    <Badge variant="violet" className="text-[11px]">Brand Khách hàng (60s)</Badge>
                  )}
                  {brandSettings.is_default_bot_brand === 1 ? (
                    <Badge variant="success" className="text-[11px]">Bot mặc định đang tiếp</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => handleUpdateBrandSettings({ isDefaultBotBrand: 1 })}
                    >
                      Đặt làm mặc định cho @{botInfo?.botUsername || 'Bot'}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-zinc-500 truncate">
                  {activeBrand.description}
                  {activeBrand.address ? ` · ${activeBrand.address}` : ''}
                  {activeBrand.hotline ? ` · Hotline ${activeBrand.hotline}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {/* Approval Mode Switch */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-500">Chốt đơn:</span>
                  <Button
                    size="sm"
                    variant={brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'default' : 'outline'}
                    className="h-7 text-xs"
                    onClick={() =>
                      handleUpdateBrandSettings({
                        confirmMode: brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'STAFF_APPROVAL' : 'AUTO_CONFIRM'
                      })
                    }
                  >
                    {brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'Tự động (Auto)' : 'Chờ Staff duyệt'}
                  </Button>
                </div>

                {/* VietQR Deposit Toggle */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-500">Cọc VietQR:</span>
                  <Button
                    size="sm"
                    variant={depositEnabled ? 'default' : 'outline'}
                    className={`h-7 text-xs ${depositEnabled ? 'bg-emerald-700 hover:bg-emerald-800 text-white' : ''}`}
                    onClick={() =>
                      handleUpdateBrandSettings({
                        requireDeposit: depositEnabled ? 0 : 1
                      })
                    }
                  >
                    <Wallet className="w-3 h-3 mr-1" />
                    {depositEnabled ? `Bật (${depositPercent}%)` : 'Đang tắt'}
                  </Button>
                </div>

                <Separator className="hidden sm:block w-px h-6" />

                {/* Quick KPI Strip */}
                {kpis && (
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <div>
                      <div className="text-zinc-500">Click UTM</div>
                      <div className="font-bold tabular-nums">{kpis.totalClicks}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Hội thoại</div>
                      <div className="font-bold tabular-nums">{kpis.totalLeads}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Đã chốt lịch</div>
                      <div className="font-bold text-emerald-700 tabular-nums">{kpis.confirmedBookingsCount}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">Cọc / Doanh thu</div>
                      <div className="font-bold tabular-nums">
                        <span className="text-indigo-700">{kpis.depositPaidCount || 0} cọc</span>
                        {' · '}
                        {formatVnd(kpis.confirmedRevenueVnd)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Primary Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3">
          <div className="flex flex-wrap gap-2">
            <Button variant={activeTab === 'catalog' ? 'default' : 'ghost'} size="sm" onClick={() => setActiveTab('catalog')}>
              <Layers className="w-3.5 h-3.5" />
              1. Catalog & Kho trống
            </Button>
            <Button variant={activeTab === 'flows' ? 'default' : 'ghost'} size="sm" onClick={() => setActiveTab('flows')}>
              <Sparkles className="w-3.5 h-3.5" />
              2. 3 Luồng Khách (Inbound / Radar / Nurture)
            </Button>
            <Button variant={activeTab === 'inbox' ? 'default' : 'ghost'} size="sm" onClick={() => setActiveTab('inbox')}>
              <MessageSquare className="w-3.5 h-3.5" />
              3. Live Inbox & Human Handoff
              {attentionCount > 0 && (
                <Badge variant="warning" className="ml-1 text-[10px] px-1.5 py-0">
                  {attentionCount} cần 1-1
                </Badge>
              )}
            </Button>
            <Button variant={activeTab === 'attribution' ? 'default' : 'ghost'} size="sm" onClick={() => setActiveTab('attribution')}>
              <BarChart3 className="w-3.5 h-3.5" />
              4. Đối soát UTM ({kpis?.confirmedBookingsCount || 0} chốt)
            </Button>
          </div>
        </div>

        {/* Tab Views */}
        {activeTab === 'catalog' && activeBrand && (
          <CatalogTab
            repId={repId}
            activeBrand={activeBrand}
            skuInventoryToday={skuInventoryToday}
            onQuickPromo={handleQuickPromo}
            onStartChatWithSku={handleStartChatWithSku}
          />
        )}

        {activeTab === 'flows' && activeBrand && (
          <FlowsTab
            repId={repId}
            activeBrand={activeBrand}
            promoPosts={promoPosts}
            radarOpportunities={radarOpportunities}
            leads={leads}
            nurtureLogs={nurtureLogs}
            initialPromoSku={initialPromoSku}
            onReload={() => loadOverview(repId, activeBrandId, attributionScope, selectedLeadId)}
            onSimulateClickId={handleSimulateClickId}
            onOpenLeadThread={handleOpenLeadThread}
          />
        )}

        {activeTab === 'inbox' && activeBrand && (
          <InboxTab
            repId={repId}
            salesPin={salesPin}
            realtimeTick={realtimeTick}
            activeBrand={activeBrand}
            leads={leads}
            selectedLeadId={selectedLeadId}
            onSelectLead={setSelectedLeadId}
            botInfo={botInfo}
            onReloadOverview={(keepLeadId) =>
              loadOverview(repId, activeBrandId, attributionScope, keepLeadId || selectedLeadId)
            }
          />
        )}

        {activeTab === 'attribution' && activeBrand && (
          <AttributionTab
            repId={repId}
            salesPin={salesPin}
            brands={brands}
            activeBrand={activeBrand}
            scope={attributionScope}
            onChangeScope={handleChangeScope}
            kpis={kpis}
            byFlow={byFlow}
            byUtmSource={byUtmSource}
            bookings={bookings}
            onOpenLeadThread={handleOpenLeadThread}
          />
        )}
      </div>

      {/* Create Custom Brand Modal (60s Live Pitch) */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowCustomModal(false)}>
          <Card className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-600" />
                Tạo Brand Khách Hàng Trong 60 Giây (Workspace: {repId})
              </CardTitle>
              <CardDescription>
                Dán URL website hoặc menu/bảng giá của khách đang ngồi đối diện — Gemini sẽ bóc tách thành tối đa 6 SKU để bot chat & chốt đơn ngay lập tức.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCustomBrand} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-zinc-700">Tên thương hiệu *</label>
                    <Input
                      value={customBrandForm.brandName}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, brandName: e.target.value }))}
                      placeholder="VD: Nha Khoa Paris Q3"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-700">Loại hình chốt lịch</label>
                    <Select
                      value={customBrandForm.industryArchetype}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, industryArchetype: e.target.value }))}
                      className="mt-1"
                    >
                      <option value="SERVICE_SLOT">Dịch vụ theo giờ (Spa / Nha khoa / Salon)</option>
                      <option value="ROOM_NIGHT">Lưu trú qua đêm (Hotel / Villa / Homestay)</option>
                      <option value="VIEWING_APPT">Lịch hẹn 1-1 (BĐS / Showroom / Tư vấn)</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-700">Link Website khách hàng (tuỳ chọn)</label>
                  <Input
                    value={customBrandForm.websiteUrl}
                    onChange={(e) => setCustomBrandForm((s) => ({ ...s, websiteUrl: e.target.value }))}
                    placeholder="https://example.com/bang-gia"
                    className="mt-1"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-zinc-700">Địa chỉ</label>
                    <Input
                      value={customBrandForm.address}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, address: e.target.value }))}
                      placeholder="120 Nguyễn Đình Chiểu, Q3"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-700">Hotline</label>
                    <Input
                      value={customBrandForm.hotline}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, hotline: e.target.value }))}
                      placeholder="0901 234 567"
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-700">Dán Menu / Bảng giá / Danh sách phòng (tuỳ chọn)</label>
                  <textarea
                    rows={4}
                    value={customBrandForm.rawTextOrMenu}
                    onChange={(e) => setCustomBrandForm((s) => ({ ...s, rawTextOrMenu: e.target.value }))}
                    placeholder="VD:&#10;- Lấy cao răng công nghệ mới 350k (30 phút)&#10;- Tẩy trắng răng Laser 1.800k (60 phút)&#10;- Dán sứ Veneer Emax 6tr/răng"
                    className="mt-1 w-full rounded-md border border-zinc-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                {customBrandError && (
                  <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    {customBrandError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCustomModal(false)}>
                    Huỷ
                  </Button>
                  <Button type="submit" disabled={creatingCustomBrand}>
                    <Sparkles className="w-3.5 h-3.5" />
                    {creatingCustomBrand ? 'AI đang bóc tách...' : 'Tạo Brand & Pitch ngay'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* QR Demo & Sales Pairing Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowQrModal(false)}>
          <Card className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">QR Kết nối Live & Cảnh báo Sales</CardTitle>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant={qrModalTab === 'customer' ? 'default' : 'outline'}
                    className="h-7 text-xs"
                    onClick={() => setQrModalTab('customer')}
                  >
                    <Bot className="w-3 h-3 mr-1" /> Khách quét thử
                  </Button>
                  <Button
                    size="sm"
                    variant={qrModalTab === 'sales_pair' ? 'default' : 'outline'}
                    className="h-7 text-xs"
                    onClick={() => setQrModalTab('sales_pair')}
                  >
                    <ShieldCheck className="w-3 h-3 mr-1" /> Ghép Telegram Sales
                  </Button>
                </div>
              </div>
              <CardDescription>
                {qrModalTab === 'customer'
                  ? `Cho khách quét để chat trực tiếp với @${botInfo?.botUsername || 'BusynezzBookingBot'} cho ${activeBrand?.name} (Workspace: ${repId}).`
                  : `Ghép Telegram cá nhân của bạn vào workspace "${repId}" để nhận ping ngay khi khách nhắn 1-1, xin gặp người thật, chốt lịch hoặc nổ cọc VietQR.`}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {qrModalTab === 'customer' ? (
                <>
                  {botInfo?.botQrDataUrl && (
                    <div className="flex justify-center bg-zinc-50 border rounded-lg p-4">
                      <img src={botInfo.botQrDataUrl} alt="Telegram QR" className="w-48 h-48 rounded" />
                    </div>
                  )}
                  <div className="space-y-2 text-xs">
                    <div className="font-medium text-zinc-700">1. Deep-link Telegram trực tiếp (gán UTM + Workspace {repId}):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-zinc-100 px-2.5 py-2 rounded truncate">{botInfo?.botDeepLink}</code>
                      <Button size="sm" variant="outline" onClick={() => copyValue('botDeepLink', botInfo?.botDeepLink)}>
                        <Copy className="w-3.5 h-3.5" />
                        {copiedKey === 'botDeepLink' ? 'Đã chép' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="font-medium text-zinc-700">2. Link Cầu nối UTM (Telegram thật hoặc Simulator Zalo/WhatsApp):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-zinc-100 px-2.5 py-2 rounded truncate">{botInfo?.promoUrl}</code>
                      <a href={botInfo?.promoUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      </a>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg border p-3 text-xs space-y-1.5 bg-zinc-50">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-700">Trạng thái ghép đôi ({repId}):</span>
                      {isSalesLinked ? (
                        <Badge variant="success">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Đã ghép Chat ID {repSession.sales_telegram_chat_id}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Chưa ghép Telegram Sales</Badge>
                      )}
                    </div>
                    {isSalesLinked && repSession?.sales_name && (
                      <div className="text-zinc-600">
                        Sales đang nhận cảnh báo: <strong>{repSession.sales_name}</strong>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <label className="font-medium text-zinc-700">Mã PIN Sales (dùng ghép Telegram, Reset, Xoá brand, mở Lễ tân):</label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={salesPin}
                        onChange={(e) => handleSavePin(e.target.value)}
                        placeholder="8888"
                        className="max-w-[140px] font-mono h-8 text-xs"
                      />
                      <span className="text-zinc-500">Mặc định server: <code>8888</code> (nếu không cấu hình biến <code>SALES_PIN</code>)</span>
                    </div>
                  </div>

                  {botInfo?.salesLinkQrDataUrl && (
                    <div className="flex justify-center bg-zinc-50 border rounded-lg p-4">
                      <img src={botInfo.salesLinkQrDataUrl} alt="Sales Alert QR" className="w-44 h-44 rounded" />
                    </div>
                  )}

                  {salesPairingLink ? (
                    <div className="space-y-2 text-xs">
                      <div className="font-medium text-zinc-700">Mở link này trên điện thoại của bạn & bấm Start trong Telegram:</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 bg-zinc-100 px-2.5 py-2 rounded truncate">{salesPairingLink}</code>
                        <Button size="sm" variant="outline" onClick={() => copyValue('salesLink', salesPairingLink)}>
                          <Copy className="w-3.5 h-3.5" />
                          {copiedKey === 'salesLink' ? 'Đã chép' : 'Copy'}
                        </Button>
                        <a href={salesPairingLink} target="_blank" rel="noreferrer">
                          <Button size="sm">Mở TG</Button>
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-3">
                      Cần cấu hình <code>TELEGRAM_BOT_TOKEN</code> trên server để ghép Telegram Alert thật.
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-end pt-2">
                <Button onClick={() => setShowQrModal(false)}>Đóng</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
