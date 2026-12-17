import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  ExternalLink,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  PlayCircle,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  Wallet,
  X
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
  Select
} from './components/ui/shadcn.jsx';
import {
  apiUrl,
  ARCHETYPE_LABELS,
  formatDepositRule,
  formatVnd,
  getBrandCoverUrl
} from './lib/format.js';
import CatalogTab from './components/CatalogTab.jsx';
import FlowsTab from './components/FlowsTab.jsx';
import InboxTab from './components/InboxTab.jsx';
import AttributionTab from './components/AttributionTab.jsx';
import IntentEngineTab from './components/IntentEngineTab.jsx';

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
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Bỏ qua nếu trình duyệt chặn autoplay trước khi tương tác
  }
}

export default function App() {
  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialRep = cleanRepId(
    initialParams.get('rep') ||
      (typeof window !== 'undefined' ? localStorage.getItem('ru_sales_rep') : '') ||
      'main'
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPlaybookMenu, setShowPlaybookMenu] = useState(false);

  const [activeBrandId, setActiveBrandId] = useState(initialBrand);
  const [activeTab, setActiveTab] = useState(initialLead ? 'inbox' : 'catalog');
  const [flowsStage, setFlowsStage] = useState('inbound');
  const [attributionScope, setAttributionScope] = useState('brand');
  const [overview, setOverview] = useState(null);
  const [selectedLeadId, setSelectedLeadId] = useState(initialLead);
  const [initialPromoSku, setInitialPromoSku] = useState('');

  const [showQrModal, setShowQrModal] = useState(false);
  const [qrModalTab, setQrModalTab] = useState('customer');
  const [showCustomModal, setShowCustomModal] = useState(false);

  const [customBrandForm, setCustomBrandForm] = useState({
    brandName: '',
    industryArchetype: 'TIME_SLOT',
    websiteUrl: '',
    address: '',
    hotline: '',
    rawTextOrMenu: ''
  });
  const [creatingCustomBrand, setCreatingCustomBrand] = useState(false);
  const [customBrandError, setCustomBrandError] = useState('');

  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [playbookBusy, setPlaybookBusy] = useState(false);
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
        loadOverview(cur.repId, cur.activeBrandId, cur.attributionScope, cur.selectedLeadId, {
          silent: true
        });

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
    setMobileMenuOpen(false);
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
    setFlowsStage('inbound');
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

  async function runPlaybook(scenario) {
    setShowPlaybookMenu(false);
    const curBrand = overview?.activeBrand;
    if (!curBrand) return;

    if (scenario === 'radar') {
      setFlowsStage('radar');
      setActiveTab('flows');
      return;
    }
    if (scenario === 'nurture') {
      setFlowsStage('nurture');
      setActiveTab('flows');
      return;
    }

    setPlaybookBusy(true);
    try {
      const firstSku = curBrand.skus?.[0];
      const isHandoff = scenario === 'vat_handoff';
      const payload = isHandoff
        ? {
            repId,
            brandId: curBrand.id,
            platform: 'telegram',
            chatMode: 'BOT_AUTO',
            fullName: 'Chị Thảo — Đặt đoàn & VAT',
            initialText: 'Cho mình gặp nhân viên tư vấn xuất hoá đơn VAT công ty và thoả thuận riêng nhé'
          }
        : {
            repId,
            brandId: curBrand.id,
            platform: 'telegram',
            chatMode: 'BOT_AUTO',
            fullName: `Anh Khôi (${curBrand.shortName})`,
            skuCode: firstSku?.code || ''
          };

      const res = await fetch(apiUrl('/api/inbox/sim-start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.ok && data.lead) {
        await loadOverview(repId, curBrand.id, attributionScope, data.lead.lead_id);
        setSelectedLeadId(data.lead.lead_id);
        setActiveTab('inbox');
      }
    } finally {
      setPlaybookBusy(false);
    }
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
          industryArchetype: 'TIME_SLOT',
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
    if (!window.confirm(`Xoá thương hiệu "${brand.name}" khỏi workspace ${repId}?`)) return;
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
    if (
      !window.confirm(
        `Làm mới toàn bộ dữ liệu mẫu cho workspace "${repId}"? (Các workspace khác không bị ảnh hưởng)`
      )
    ) {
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
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FA] text-sm text-slate-600">
        Đang khởi tạo không gian trình diễn Busynezz Booking...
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
    new Set(['main', 'cuong', 'tony', repId, ...repSessions.map((r) => r.rep_id).filter(Boolean)])
  );

  const depositEnabled = Boolean(brandSettings?.require_deposit);
  const depositRuleLabel = formatDepositRule(brandSettings);
  const isSalesLinked = Boolean(repSession?.sales_telegram_chat_id);
  const salesPairingLink =
    botInfo?.hasRealBot && botInfo?.botUsername
      ? `https://t.me/${botInfo.botUsername}?start=saleslink_${repId}_${salesPin}`
      : '';
  const activeCoverUrl = getBrandCoverUrl(activeBrand);

  const navItems = [
    {
      id: 'catalog',
      label: 'Danh mục & Tồn kho',
      shortLabel: 'Danh mục',
      icon: Layers,
      badge: activeBrand?.skus?.length ? `${activeBrand.skus.length} SKU` : ''
    },
    {
      id: 'flows',
      label: 'Phễu Thu hút 3 Luồng',
      shortLabel: '3 Luồng',
      icon: Sparkles,
      badge: ''
    },
    {
      id: 'inbox',
      label: 'Hộp thư Đa kênh & AI',
      shortLabel: 'Hộp thư',
      icon: MessageSquare,
      badge: attentionCount > 0 ? `${attentionCount} cần 1-1` : `${leads.length}`,
      badgeVariant: attentionCount > 0 ? 'warning' : 'secondary'
    },
    {
      id: 'attribution',
      label: 'Đối soát Doanh thu UTM',
      shortLabel: 'Doanh thu',
      icon: BarChart3,
      badge: kpis?.confirmedBookingsCount ? `${kpis.confirmedBookingsCount} chốt` : '',
      badgeVariant: 'success'
    },
    {
      id: 'intent_engine',
      label: 'Bộ lọc BE & Tự học AI',
      shortLabel: 'BE & AI',
      icon: Cpu,
      badge: overview?.intentEngineSummary ? `${overview.intentEngineSummary.beHitRatePct}% BE` : '0 Token',
      badgeVariant: 'info'
    }
  ];

  const renderSidebarContent = (compact = false) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand Header */}
      <div className="h-14 flex items-center justify-between px-3.5 border-b border-slate-200/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0A2540] text-white flex items-center justify-center font-display font-bold text-sm shrink-0 shadow-xs">
            B
          </div>
          {!compact && (
            <div className="min-w-0">
              <div className="font-display font-bold text-sm text-[#0A2540] truncate leading-tight">
                Busynezz Booking
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    sseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                <span className="truncate">
                  {botInfo?.hasRealBot ? `@${botInfo.botUsername}` : 'Web Simulator'}
                </span>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-[#0A2540] hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Thu gọn thanh bên"
        >
          {compact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-[#0A2540]"
          aria-label="Đóng menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Nav + Brand List */}
      <div className="flex-1 overflow-y-auto thin-scroll px-2.5 py-3 space-y-5">
        {/* Main Navigation */}
        <div className="space-y-1">
          {!compact && (
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Chức năng chính
            </div>
          )}
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={compact ? item.label : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0A2540] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0A2540]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">{item.label}</span>}
                </span>
                {!compact && item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums shrink-0 ${
                      active
                        ? 'bg-white/20 text-white'
                        : item.badgeVariant === 'warning'
                          ? 'bg-amber-100 text-amber-800'
                          : item.badgeVariant === 'success'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Visual Industry / Brand Switcher */}
        <div className="space-y-1.5">
          {!compact && (
            <div className="px-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Ngành &amp; Thương hiệu ({brands.length})</span>
            </div>
          )}
          <div className="space-y-1">
            {brands.map((b) => {
              const active = b.id === activeBrand?.id;
              const cover = getBrandCoverUrl(b);
              return (
                <div
                  key={b.id}
                  onClick={() => handleSelectBrand(b.id)}
                  role="button"
                  tabIndex={0}
                  title={compact ? `${b.shortName} — ${b.industryLabel || b.industry}` : undefined}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleSelectBrand(b.id);
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-xl border px-2 py-2 transition-all cursor-pointer ${
                    active
                      ? 'border-sky-300/90 bg-sky-50/80 shadow-2xs'
                      : 'border-transparent hover:border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {cover ? (
                      <img
                        src={cover}
                        alt={b.shortName}
                        className={`w-9 h-9 rounded-lg object-cover shrink-0 border ${
                          active ? 'border-sky-300' : 'border-slate-200/80'
                        }`}
                      />
                    ) : (
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-display font-bold text-xs shrink-0 ${
                          active ? 'bg-[#0A2540] text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {b.shortName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    {!compact && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#0A2540] truncate">
                            {b.shortName}
                          </span>
                          {b.isCustom && (
                            <span className="rounded bg-violet-100 text-violet-700 px-1 py-0 text-[9px] font-semibold shrink-0">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {b.industryLabel || b.industry}
                        </div>
                      </div>
                    )}
                  </div>
                  {!compact && (
                    <div className="flex items-center gap-1 shrink-0">
                      {b.isCustom ? (
                        <button
                          type="button"
                          title="Xoá thương hiệu này"
                          onClick={(e) => handleDeleteCustomBrand(e, b)}
                          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : active ? (
                        <span className="w-2 h-2 rounded-full bg-sky-500 mr-1" />
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            title={compact ? 'Tạo Brand Khách (60s)' : undefined}
            onClick={() => {
              setMobileMenuOpen(false);
              setShowCustomModal(true);
            }}
            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-300 bg-sky-50/50 hover:bg-sky-50 px-2.5 py-2 text-xs font-semibold text-sky-700 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            {!compact && <span>Tạo Brand Khách (60s)</span>}
          </button>
        </div>
      </div>

      {/* Workspace & Sound Footer */}
      <div className="border-t border-slate-200/80 p-3 space-y-2.5 bg-slate-50/60 shrink-0">
        {!compact && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Phòng trình diễn (Rep)</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium normal-case">
                <Radio className="w-2.5 h-2.5" />
                {sseConnected ? 'SSE Live' : 'Đang nối...'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
                <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={repId}
                  onChange={(e) => handleSelectRep(e.target.value)}
                  className="w-full bg-transparent text-xs font-semibold text-[#0A2540] outline-none cursor-pointer"
                >
                  {repOptions.map((r) => (
                    <option key={r} value={r}>
                      {r === 'main' ? 'Văn phòng (main)' : r === 'cuong' ? 'Anh Cường (cuong)' : r}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                title="Tạo workspace Sales mới"
                onClick={handlePromptNewRep}
                className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className={`flex items-center ${compact ? 'flex-col gap-1.5' : 'justify-between gap-2'}`}>
          <button
            type="button"
            onClick={handleToggleSound}
            title={soundEnabled ? 'Tắt âm báo tin mới' : 'Bật âm báo tin mới'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            )}
            {!compact && <span>{soundEnabled ? 'Âm báo bật' : 'Tắt âm'}</span>}
          </button>

          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            title="Làm mới dữ liệu mẫu (PIN)"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {!compact && <span>Reset mẫu</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-[#0A2540]">
      {/* Live Notification Toast from SSE */}
      {liveToast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 max-w-sm rounded-2xl border border-slate-800 bg-[#0A2540] text-white shadow-2xl p-3.5 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 text-xs space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <span>
                {liveToast.eventKind === 'deposit'
                  ? 'Đã nhận tiền cọc VietQR'
                  : liveToast.eventKind === 'booking'
                    ? 'Có đơn đặt lịch mới'
                    : 'Tin nhắn khách mới'}
              </span>
              {liveToast.isSimulated === 0 && (
                <Badge variant="success" className="text-[9px] px-1.5 py-0">
                  Telegram Thật
                </Badge>
              )}
            </div>
            <div className="text-slate-300 truncate">
              <strong>{liveToast.fullName}</strong>: {liveToast.summary}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                className="rounded-lg bg-white text-[#0A2540] px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                onClick={() => {
                  handleOpenLeadThread(liveToast.leadId, liveToast.brandId);
                  setLiveToast(null);
                }}
              >
                Mở hội thoại ngay
              </button>
              <button
                type="button"
                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                onClick={() => setLiveToast(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-slate-200/80 bg-white sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[272px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[85vw] h-full border-r border-slate-200 shadow-2xl">
            {renderSidebarContent(false)}
          </div>
          <div className="flex-1 bg-slate-950/40 backdrop-blur-[1px]" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Sticky Top Workspace Bar */}
        <header className="sticky top-0 z-30 min-h-14 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          {/* Active Brand Context */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Mở danh mục & ngành"
            >
              <Menu className="w-5 h-5" />
            </button>

            {activeBrand && (
              <>
                {activeCoverUrl ? (
                  <img
                    src={activeCoverUrl}
                    alt={activeBrand.shortName}
                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 hidden sm:block"
                  />
                ) : null}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display font-bold text-sm text-[#0A2540] truncate">
                      {activeBrand.shortName}
                    </span>
                    <Badge variant="outline" className="hidden md:inline-flex">
                      {activeBrand.archetypeLabel ||
                        ARCHETYPE_LABELS[activeBrand.archetype] ||
                        activeBrand.industryLabel}
                    </Badge>
                    {brandSettings?.is_default_bot_brand === 1 ? (
                      <Badge variant="success" className="hidden sm:inline-flex">
                        Bot đang trực chính
                      </Badge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateBrandSettings({ isDefaultBotBrand: 1 })}
                        className="hidden sm:inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        Đặt mặc định cho @Bot
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Controls: Operational Toggles + Playbook + QR */}
          <div className="flex flex-wrap items-center gap-2">
            {brandSettings && (
              <div className="hidden xl:flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-1">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateBrandSettings({
                      confirmMode:
                        brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'STAFF_APPROVAL' : 'AUTO_CONFIRM'
                    })
                  }
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#0A2540] bg-white border border-slate-200/80 shadow-2xs hover:bg-slate-50 cursor-pointer"
                  title="Đổi chế độ chốt lịch"
                >
                  Chốt: {brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'Tự động' : 'Chờ duyệt 1-1'}
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateBrandSettings({ requireDeposit: depositEnabled ? 0 : 1 })}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    depositEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
                  }`}
                  title="Bật/tắt yêu cầu đặt cọc VietQR khi chốt"
                >
                  <Wallet className="w-3 h-3" />
                  {depositEnabled ? `Cọc VietQR: ${depositRuleLabel}` : 'Cọc VietQR: Tắt'}
                </button>
              </div>
            )}

            {/* Guided Demo Playbook Menu */}
            <div className="relative">
              <Button
                size="sm"
                variant="outline"
                disabled={playbookBusy}
                onClick={() => setShowPlaybookMenu((v) => !v)}
              >
                <PlayCircle className="w-3.5 h-3.5 text-sky-600" />
                <span className="hidden sm:inline">Kịch bản Demo</span>
              </Button>

              {showPlaybookMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowPlaybookMenu(false)} />
                  <div className="absolute right-0 mt-2 w-80 z-40 rounded-2xl border border-slate-200 bg-white shadow-xl p-2 space-y-1">
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Chạy nhanh trước mặt khách ({activeBrand?.shortName})
                    </div>
                    <button
                      type="button"
                      onClick={() => runPlaybook('auto_quote')}
                      className="w-full text-left rounded-xl p-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0A2540]">
                        1. Khách hỏi giá &amp; Bot báo giá tự động
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Mở ngay hội thoại đang chọn SKU, sẵn sàng báo giá &amp; thu cọc VietQR.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('vat_handoff')}
                      className="w-full text-left rounded-xl p-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0A2540]">
                        2. Khách xin xuất VAT → Bot bàn giao 1-1
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Chứng minh AI tự phát hiện ca phức tạp &amp; chuyển nhân viên tiếp quản.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('radar')}
                      className="w-full text-left rounded-xl p-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0A2540]">
                        3. Radar quét khách từ Group Cộng đồng
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Mở ngay màn hình Radar phân tích nhu cầu &amp; gắn link mời UTM.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('nurture')}
                      className="w-full text-left rounded-xl p-2.5 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0A2540]">
                        4. Chăm lại khách phân vân (+30p / +24h)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Thử tua nhanh tin nhắc khách chưa chốt &amp; gửi ưu đãi giới thiệu dịch vụ.
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>

            <Button
              size="sm"
              onClick={() => {
                setQrModalTab(isSalesLinked ? 'customer' : 'sales_pair');
                setShowQrModal(true);
              }}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Quét QR Điện thoại</span>
              {isSalesLinked && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
            </Button>
          </div>
        </header>

        {/* Active View Content */}
        <main className="flex-1 px-4 sm:px-6 py-5 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'catalog' && activeBrand && (
            <CatalogTab
              repId={repId}
              activeBrand={activeBrand}
              brandSettings={brandSettings}
              skuInventoryToday={skuInventoryToday}
              onUpdateBrandSettings={handleUpdateBrandSettings}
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
              initialStage={flowsStage}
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

          {activeTab === 'intent_engine' && activeBrand && (
            <IntentEngineTab
              repId={repId}
              salesPin={salesPin}
              realtimeTick={realtimeTick}
              activeBrand={activeBrand}
              onReloadOverview={() => loadOverview(repId, activeBrandId, attributionScope, selectedLeadId, { silent: true })}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur grid grid-cols-5 h-16 px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#0A2540]' : 'text-slate-500'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-sky-600' : ''}`} />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              {item.id === 'inbox' && attentionCount > 0 && (
                <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Create Custom Brand Modal (60s Live Pitch) */}
      {showCustomModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCustomModal(false)}
        >
          <Card className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-600" />
                Tạo Thương Hiệu Khách Hàng Trong 60 Giây
              </CardTitle>
              <CardDescription>
                Dán link website hoặc menu/bảng giá thật của khách đang ngồi đối diện — hệ thống bóc tách thành tối đa 6 SKU để bot chốt lịch &amp; tạo QR ngay.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCustomBrand} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700">Tên thương hiệu *</label>
                    <Input
                      value={customBrandForm.brandName}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, brandName: e.target.value }))}
                      placeholder="VD: Nha Khoa Ánh Dương"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700">Mô hình chốt lịch</label>
                    <Select
                      value={customBrandForm.industryArchetype}
                      onChange={(e) =>
                        setCustomBrandForm((s) => ({ ...s, industryArchetype: e.target.value }))
                      }
                      className="mt-1"
                    >
                      <option value="TIME_SLOT">Dịch vụ theo giờ (Spa / Nha khoa / Salon)</option>
                      <option value="ROOM_NIGHT">Lưu trú qua đêm (Hotel / Villa / Homestay)</option>
                      <option value="VIEWING_APPOINTMENT">Lịch hẹn 1-1 (BĐS / Showroom / Tư vấn)</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700">Website khách hàng (tuỳ chọn)</label>
                  <Input
                    value={customBrandForm.websiteUrl}
                    onChange={(e) => setCustomBrandForm((s) => ({ ...s, websiteUrl: e.target.value }))}
                    placeholder="https://example.com/bang-gia"
                    className="mt-1"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700">Địa chỉ</label>
                    <Input
                      value={customBrandForm.address}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, address: e.target.value }))}
                      placeholder="120 Nguyễn Đình Chiểu, Q3"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700">Hotline</label>
                    <Input
                      value={customBrandForm.hotline}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, hotline: e.target.value }))}
                      placeholder="0901 234 567"
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700">
                    Dán Menu / Bảng giá / Danh sách phòng (tuỳ chọn)
                  </label>
                  <textarea
                    rows={4}
                    value={customBrandForm.rawTextOrMenu}
                    onChange={(e) =>
                      setCustomBrandForm((s) => ({ ...s, rawTextOrMenu: e.target.value }))
                    }
                    placeholder="VD:&#10;- Lấy cao răng siêu âm 350k (30 phút)&#10;- Tẩy trắng răng Laser 1.800k (60 phút)&#10;- Dán sứ Veneer Emax 6tr/răng"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/35 focus:border-sky-400"
                  />
                </div>

                {customBrandError && (
                  <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {customBrandError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCustomModal(false)}>
                    Huỷ
                  </Button>
                  <Button type="submit" disabled={creatingCustomBrand}>
                    <Sparkles className="w-3.5 h-3.5" />
                    {creatingCustomBrand ? 'Đang bóc tách...' : 'Tạo Brand & Trình diễn ngay'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* QR Demo & Sales Pairing Modal */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowQrModal(false)}
        >
          <Card className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">QR Test Điện Thoại &amp; Cảnh báo Sales</CardTitle>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={qrModalTab === 'customer' ? 'default' : 'outline'}
                    onClick={() => setQrModalTab('customer')}
                  >
                    <Bot className="w-3.5 h-3.5" /> Khách quét thử
                  </Button>
                  <Button
                    size="sm"
                    variant={qrModalTab === 'sales_pair' ? 'default' : 'outline'}
                    onClick={() => setQrModalTab('sales_pair')}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Ghép Telegram Sales
                  </Button>
                </div>
              </div>
              <CardDescription>
                {qrModalTab === 'customer'
                  ? `Đưa điện thoại cho khách quét mã để chat trực tiếp với @${botInfo?.botUsername || 'BusynezzBookingBot'} cho ${activeBrand?.name}.`
                  : `Ghép Telegram cá nhân vào phòng "${repId}" để nhận cảnh báo ngay khi khách nhắn 1-1, xin gặp chuyên viên hoặc chuyển cọc VietQR.`}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {qrModalTab === 'customer' ? (
                <>
                  {botInfo?.botQrDataUrl && (
                    <div className="flex justify-center bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <img src={botInfo.botQrDataUrl} alt="Telegram QR" className="w-44 h-44 rounded-lg bg-white p-1" />
                    </div>
                  )}
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium text-slate-700">1. Link Telegram Bot trực tiếp (gắn Workspace {repId}):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-slate-100 px-3 py-2 rounded-lg truncate text-[11px]">
                        {botInfo?.botDeepLink}
                      </code>
                      <Button size="sm" variant="outline" onClick={() => copyValue('botDeepLink', botInfo?.botDeepLink)}>
                        <Copy className="w-3.5 h-3.5" />
                        {copiedKey === 'botDeepLink' ? 'Đã chép' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium text-slate-700">2. Trang Giới thiệu &amp; Cầu nối UTM (/promo):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-slate-100 px-3 py-2 rounded-lg truncate text-[11px]">
                        {botInfo?.promoUrl}
                      </code>
                      <a href={botInfo?.promoUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline">
                          <ExternalLink className="w-3.5 h-3.5" /> Mở
                        </Button>
                      </a>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1.5 bg-slate-50">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-700">Trạng thái ghép đôi ({repId}):</span>
                      {isSalesLinked ? (
                        <Badge variant="success">
                          <CheckCircle2 className="w-3 h-3" /> Đã ghép Chat ID {repSession.sales_telegram_chat_id}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Chưa ghép Telegram Sales</Badge>
                      )}
                    </div>
                    {isSalesLinked && repSession?.sales_name && (
                      <div className="text-slate-600">
                        Chuyên viên nhận cảnh báo: <strong>{repSession.sales_name}</strong>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <label className="font-medium text-slate-700">
                      Mã PIN Lễ tân / Sales (bảo vệ ghép Telegram, Reset &amp; Xoá brand):
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={salesPin}
                        onChange={(e) => handleSavePin(e.target.value)}
                        placeholder="8888"
                        className="max-w-[140px] font-mono h-8 text-xs"
                      />
                      <span className="text-slate-500">
                        Mặc định server: <code>8888</code>
                      </span>
                    </div>
                  </div>

                  {botInfo?.salesLinkQrDataUrl && (
                    <div className="flex justify-center bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <img src={botInfo.salesLinkQrDataUrl} alt="Sales Alert QR" className="w-40 h-40 rounded-lg bg-white p-1" />
                    </div>
                  )}

                  {salesPairingLink ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-medium text-slate-700">Mở link trên điện thoại &amp; bấm Start:</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 bg-slate-100 px-3 py-2 rounded-lg truncate text-[11px]">
                          {salesPairingLink}
                        </code>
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
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                      Cần cấu hình <code>TELEGRAM_BOT_TOKEN</code> trên server để ghép Telegram Alert thật.
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-end pt-2">
                <Button variant="outline" onClick={() => setShowQrModal(false)}>
                  Đóng
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
