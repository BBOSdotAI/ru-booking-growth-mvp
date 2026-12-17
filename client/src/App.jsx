import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Command,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  Menu,
  MessageSquare,
  PlayCircle,
  Plus,
  QrCode,
  Radio,
  RotateCcw,
  ShieldCheck,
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
  getBrandCoverUrl
} from './lib/format.js';
import CommandPaletteModal from './components/CommandPaletteModal.jsx';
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
  const [showCmdPalette, setShowCmdPalette] = useState(false);

  const [activeBrandId, setActiveBrandId] = useState(initialBrand);
  const [activeTab, setActiveTab] = useState(initialLead ? 'inbox' : 'catalog');
  const [flowsStage, setFlowsStage] = useState('inbound');
  const [attributionScope, setAttributionScope] = useState('brand');
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState('');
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

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCmdPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    if (!silent) {
      setLoading((prev) => (overview ? prev : true));
      setOverviewError('');
    }
    try {
      const qs = new URLSearchParams({
        rep: cleanRepId(nextRepId),
        brand: brandId || '',
        scope: scope || 'brand'
      });
      const res = await fetch(apiUrl(`/api/overview?${qs.toString()}`));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setOverview(data);
      setOverviewError('');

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
    } catch (err) {
      if (!silent) {
        setOverviewError(err?.message || 'Không thể tải dữ liệu phòng trình diễn.');
      }
      return null;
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
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f6] text-sm text-[#5c616b]">
        Đang khởi tạo không gian trình diễn Busynezz Booking...
      </div>
    );
  }

  if (!overview && overviewError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f6] p-6">
        <div className="max-w-md w-full rounded-xl border border-[#e5e3dc] bg-white p-6 text-center space-y-3">
          <div className="text-sm font-semibold text-[#14161a]">Không thể kết nối máy chủ trình diễn</div>
          <p className="text-xs text-[#5c616b]">{overviewError}</p>
          <Button size="sm" onClick={() => loadOverview(repId, activeBrandId, attributionScope, selectedLeadId)}>
            Thử tải lại
          </Button>
        </div>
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
      badge: activeBrand?.skus?.length ? `${activeBrand.skus.length}` : '',
      badgeVariant: 'secondary'
    },
    {
      id: 'flows',
      label: 'Phễu Thu hút 3 Luồng',
      shortLabel: '3 Luồng',
      icon: GitBranch,
      badge: '',
      badgeVariant: 'secondary'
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
      badge: kpis?.confirmedBookingsCount ? `${kpis.confirmedBookingsCount}` : '',
      badgeVariant: 'success'
    },
    {
      id: 'intent_engine',
      label: 'Bộ lọc BE & Tự học AI',
      shortLabel: 'BE & AI',
      icon: Cpu,
      badge: overview?.intentEngineSummary ? `${overview.intentEngineSummary.beHitRatePct}%` : '0 Token',
      badgeVariant: 'info'
    }
  ];

  const paletteActions = [
    ...navItems.map((item, idx) => ({
      id: `nav:${item.id}`,
      group: 'Màn hình',
      label: item.label,
      shortcut: `${idx + 1}`,
      onSelect: () => setActiveTab(item.id)
    })),
    ...brands.map((b) => ({
      id: `brand:${b.id}`,
      group: 'Thương hiệu',
      label: `${b.shortName} — ${b.industryLabel || b.industry}`,
      onSelect: () => handleSelectBrand(b.id)
    })),
    {
      id: 'play:quote',
      group: 'Kịch bản',
      label: `1. Khách hỏi giá & Bot báo giá (${activeBrand?.shortName || ''})`,
      onSelect: () => runPlaybook('auto_quote')
    },
    {
      id: 'play:vat',
      group: 'Kịch bản',
      label: '2. Khách xin xuất VAT → Bàn giao 1-1',
      onSelect: () => runPlaybook('vat_handoff')
    },
    {
      id: 'play:radar',
      group: 'Kịch bản',
      label: '3. Radar quét khách từ Group Cộng đồng',
      onSelect: () => runPlaybook('radar')
    },
    {
      id: 'play:nurture',
      group: 'Kịch bản',
      label: '4. Chăm lại khách phân vân (+30p / +24h)',
      onSelect: () => runPlaybook('nurture')
    },
    {
      id: 'tool:custom',
      group: 'Công cụ',
      label: 'Tạo Thương Hiệu Khách Hàng trong 60s',
      onSelect: () => setShowCustomModal(true)
    },
    {
      id: 'tool:qr',
      group: 'Công cụ',
      label: 'Mở QR Test Điện thoại & Ghép Telegram Sales',
      onSelect: () => setShowQrModal(true)
    }
  ];

  const renderSidebarContent = (compact = false) => (
    <div className="flex flex-col h-full bg-[#f5f4ef]">
      {/* Brand Header */}
      <div className="h-12 flex items-center justify-between px-3 border-b border-[#e5e3dc] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#14161a] text-[#faf9f6] flex items-center justify-center font-editorial font-semibold text-sm shrink-0">
            B
          </div>
          {!compact && (
            <div className="min-w-0">
              <div className="font-display font-semibold text-[13px] text-[#14161a] truncate leading-tight">
                Busynezz Booking
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#5c616b]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    sseConnected ? 'bg-[#087868]' : 'bg-[#858078]'
                  }`}
                />
                <span className="truncate font-mono text-[10px]">
                  {botInfo?.hasRealBot ? `@${botInfo.botUsername}` : 'simulator'}
                </span>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:flex p-1 rounded-lg text-[#5c616b] hover:text-[#14161a] hover:bg-[#e8e6de] transition-colors cursor-pointer"
          aria-label="Thu gọn thanh bên"
        >
          {compact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 rounded-lg text-[#5c616b] hover:text-[#14161a]"
          aria-label="Đóng menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Cmd+K Quick Trigger */}
      {!compact && (
        <div className="px-2.5 pt-2.5">
          <button
            type="button"
            onClick={() => setShowCmdPalette(true)}
            className="w-full flex items-center justify-between rounded-lg border border-[#e5e3dc] bg-white px-2.5 py-1.5 text-xs text-[#5c616b] hover:border-[#d4d1c7] hover:text-[#14161a] transition-colors cursor-pointer"
          >
            <span className="truncate">Chuyển nhanh...</span>
            <span className="inline-flex items-center gap-0.5 rounded-lg border border-[#e5e3dc] bg-[#faf9f6] px-1.5 py-0.5 font-mono text-[10px] text-[#5c616b]">
              <Command className="w-2.5 h-2.5" />K
            </span>
          </button>
        </div>
      )}

      {/* Scrollable Nav + Brand List */}
      <div className="flex-1 overflow-y-auto thin-scroll px-2.5 py-3 space-y-5">
        {/* Main Navigation */}
        <div className="space-y-0.5">
          {!compact && (
            <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-[#858078]">
              Không gian vận hành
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
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer border ${
                  active
                    ? 'border-[#e5e3dc] bg-white text-[#14161a]'
                    : 'border-transparent text-[#5c616b] hover:bg-[#ebe9e1]/60 hover:text-[#14161a]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#2563eb]' : 'text-[#5c616b]'}`} />
                  {!compact && <span className="truncate">{item.label}</span>}
                </span>
                {!compact && item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums shrink-0 ${
                      active
                        ? 'bg-[#f2f1ec] text-[#14161a]'
                        : item.badgeVariant === 'warning'
                          ? 'bg-[#fef3c7] text-[#92400e]'
                          : item.badgeVariant === 'success'
                            ? 'bg-white text-[#087868]'
                            : 'bg-[#e8e6de]/70 text-[#5c616b]'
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
            <div className="px-2 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-[#858078]">
              <span>Thương hiệu ({brands.length})</span>
            </div>
          )}
          <div className="space-y-1">
            {brands.length === 0 ? (
              !compact && (
                <div className="rounded-lg border border-dashed border-[#d4d1c7] px-3 py-4 text-center text-xs text-[#5c616b]">
                  Chưa có thương hiệu nào.
                </div>
              )
            ) : (
              brands.map((b) => {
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
                    className={`group flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#d4d1c7] bg-white'
                        : 'border-transparent hover:border-[#e5e3dc] hover:bg-white/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {cover ? (
                        <img
                          src={cover}
                          alt={b.shortName}
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-[#e5e3dc]"
                        />
                      ) : (
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-display font-semibold text-xs shrink-0 ${
                            active ? 'bg-[#14161a] text-[#faf9f6]' : 'bg-[#e8e6de] text-[#14161a]'
                          }`}
                        >
                          {b.shortName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      {!compact && (
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-[#14161a] truncate">
                              {b.shortName}
                            </span>
                            {b.isCustom && (
                              <span className="rounded-lg border border-[#e5e3dc] bg-[#faf9f6] text-[#2563eb] px-1 py-0 text-[9px] font-medium shrink-0">
                                Custom
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5c616b] truncate">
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
                            className="p-1 rounded-lg text-[#858078] hover:text-[#b91c1c] hover:bg-[#fee2e2] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : active ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb] mr-1" />
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            title={compact ? 'Tạo Brand Khách (60s)' : undefined}
            onClick={() => {
              setMobileMenuOpen(false);
              setShowCustomModal(true);
            }}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#d4d1c7] bg-transparent hover:bg-white px-2.5 py-1.5 text-xs font-medium text-[#14161a] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            {!compact && <span>Tạo Brand Khách (60s)</span>}
          </button>
        </div>
      </div>

      {/* Workspace & Sound Footer */}
      <div className="border-t border-[#e5e3dc] p-2.5 space-y-2 bg-[#efece4]/60 shrink-0">
        {!compact && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.06em] text-[#858078]">
              <span>Phòng trình diễn (Rep)</span>
              <span className="inline-flex items-center gap-1 text-[#087868] font-medium normal-case">
                <Radio className="w-2.5 h-2.5" />
                {sseConnected ? 'SSE Live' : 'Đang nối...'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 flex items-center gap-1.5 rounded-lg border border-[#e5e3dc] bg-white px-2 py-1">
                <UserCheck className="w-3.5 h-3.5 text-[#5c616b] shrink-0" />
                <select
                  value={repId}
                  onChange={(e) => handleSelectRep(e.target.value)}
                  className="w-full bg-transparent text-xs font-medium text-[#14161a] outline-none cursor-pointer"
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
                className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#e5e3dc] bg-white text-[#5c616b] hover:text-[#14161a] hover:bg-[#faf9f6] cursor-pointer"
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5e3dc] bg-white px-2 py-1 text-[11px] font-medium text-[#5c616b] hover:text-[#14161a] cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#087868]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[#858078]" />
            )}
            {!compact && <span>{soundEnabled ? 'Âm báo bật' : 'Tắt âm'}</span>}
          </button>

          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            title="Làm mới dữ liệu mẫu (PIN)"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#5c616b] hover:text-[#b91c1c] hover:bg-[#fee2e2] transition-colors cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {!compact && <span>Reset mẫu</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-stagecraft-style="attio"
      data-stagecraft-layout="shell-collapsible-sidebar-cmdk"
      className="min-h-screen flex bg-[#faf9f6] text-[#14161a]"
    >
      <CommandPaletteModal
        open={showCmdPalette}
        onClose={() => setShowCmdPalette(false)}
        actions={paletteActions}
      />

      {/* Live Notification Toast from SSE */}
      {liveToast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 max-w-sm rounded-xl border border-[#14161a] bg-[#14161a] text-[#faf9f6] shadow-xl p-3.5 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/10 text-[#faf9f6] flex items-center justify-center shrink-0">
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
                <span className="rounded-full bg-[#087868] text-white px-2 py-0 text-[9px] font-medium">
                  Telegram Thật
                </span>
              )}
            </div>
            <div className="text-white/75 truncate">
              <strong>{liveToast.fullName}</strong>: {liveToast.summary}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                className="rounded-lg bg-white text-[#14161a] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#f2f1ec] cursor-pointer"
                onClick={() => {
                  handleOpenLeadThread(liveToast.leadId, liveToast.brandId);
                  setLiveToast(null);
                }}
              >
                Mở hội thoại ngay
              </button>
              <button
                type="button"
                className="text-[11px] text-white/60 hover:text-white cursor-pointer"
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
        className={`hidden lg:block shrink-0 border-r border-[#e5e3dc] bg-[#f5f4ef] sticky top-0 h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[85vw] h-full border-r border-[#e5e3dc] shadow-xl">
            {renderSidebarContent(false)}
          </div>
          <div className="flex-1 bg-black/40 backdrop-blur-[1px]" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Slim Sticky Top Workspace Bar */}
        <header className="sticky top-0 z-30 h-12 border-b border-[#e5e3dc] bg-[#faf9f6]/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Active Brand Context */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-lg text-[#5c616b] hover:bg-[#f2f1ec] cursor-pointer"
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
                    className="w-6 h-6 rounded-lg object-cover border border-[#e5e3dc] shrink-0 hidden sm:block"
                  />
                ) : null}
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <span className="font-semibold text-[#14161a] truncate">
                    {activeBrand.shortName}
                  </span>
                  <span className="hidden md:inline text-[#858078]">·</span>
                  <span className="hidden md:inline text-[#5c616b] truncate">
                    {activeBrand.archetypeLabel ||
                      ARCHETYPE_LABELS[activeBrand.archetype] ||
                      activeBrand.industryLabel}
                  </span>
                  {brandSettings?.is_default_bot_brand === 1 ? (
                    <Badge variant="success" className="hidden sm:inline-flex">
                      Bot đang trực chính
                    </Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpdateBrandSettings({ isDefaultBotBrand: 1 })}
                      className="hidden sm:inline-flex items-center rounded-full border border-[#e5e3dc] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5c616b] hover:text-[#14161a] cursor-pointer"
                    >
                      Đặt mặc định cho @Bot
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Controls: Hairline Operational Toggles + Playbook + QR */}
          <div className="flex items-center gap-2 shrink-0">
            {brandSettings && (
              <div className="hidden xl:flex items-center rounded-lg border border-[#e5e3dc] bg-white divide-x divide-[#e5e3dc] overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateBrandSettings({
                      confirmMode:
                        brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'STAFF_APPROVAL' : 'AUTO_CONFIRM'
                    })
                  }
                  className="px-2.5 py-1 text-xs font-medium text-[#14161a] hover:bg-[#faf9f6] cursor-pointer whitespace-nowrap"
                  title="Đổi chế độ chốt lịch"
                >
                  Chốt: {brandSettings.confirm_mode === 'AUTO_CONFIRM' ? 'Tự động' : 'Chờ duyệt 1-1'}
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateBrandSettings({ requireDeposit: depositEnabled ? 0 : 1 })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#14161a] hover:bg-[#faf9f6] cursor-pointer whitespace-nowrap"
                  title="Bật/tắt yêu cầu đặt cọc VietQR khi chốt"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      depositEnabled ? 'bg-[#087868]' : 'bg-[#858078]'
                    }`}
                  />
                  <Wallet className="w-3 h-3 text-[#5c616b]" />
                  <span>{depositEnabled ? `Cọc VietQR: ${depositRuleLabel}` : 'Cọc VietQR: Tắt'}</span>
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
                <PlayCircle className="w-3.5 h-3.5 text-[#2563eb]" />
                <span className="hidden sm:inline">Kịch bản Demo</span>
              </Button>

              {showPlaybookMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowPlaybookMenu(false)} />
                  <div className="absolute right-0 mt-2 w-80 z-40 rounded-xl border border-[#d4d1c7] bg-white shadow-xl p-1.5 space-y-0.5">
                    <div className="px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#858078]">
                      Chạy nhanh trước mặt khách ({activeBrand?.shortName})
                    </div>
                    <button
                      type="button"
                      onClick={() => runPlaybook('auto_quote')}
                      className="w-full text-left rounded-lg p-2.5 hover:bg-[#faf9f6] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#14161a]">
                        1. Khách hỏi giá &amp; Bot báo giá tự động
                      </div>
                      <div className="text-[11px] text-[#5c616b] mt-0.5">
                        Mở ngay hội thoại đang chọn SKU, sẵn sàng báo giá &amp; thu cọc VietQR.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('vat_handoff')}
                      className="w-full text-left rounded-lg p-2.5 hover:bg-[#faf9f6] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#14161a]">
                        2. Khách xin xuất VAT → Bot bàn giao 1-1
                      </div>
                      <div className="text-[11px] text-[#5c616b] mt-0.5">
                        Chứng minh AI tự phát hiện ca phức tạp &amp; chuyển nhân viên tiếp quản.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('radar')}
                      className="w-full text-left rounded-lg p-2.5 hover:bg-[#faf9f6] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#14161a]">
                        3. Radar quét khách từ Group Cộng đồng
                      </div>
                      <div className="text-[11px] text-[#5c616b] mt-0.5">
                        Mở ngay màn hình Radar phân tích nhu cầu &amp; gắn link mời UTM.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => runPlaybook('nurture')}
                      className="w-full text-left rounded-lg p-2.5 hover:bg-[#faf9f6] transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#14161a]">
                        4. Chăm lại khách phân vân (+30p / +24h)
                      </div>
                      <div className="text-[11px] text-[#5c616b] mt-0.5">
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
              {isSalesLinked && <CheckCircle2 className="w-3 h-3 text-[#087868]" />}
            </Button>
          </div>
        </header>

        {/* Optional Non-Blocking Fetch Error Banner */}
        {overviewError && (
          <div className="mx-4 sm:mx-6 mt-3 rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs text-[#b91c1c] flex items-center justify-between gap-2">
            <span>Đồng bộ dữ liệu bị gián đoạn ({overviewError}).</span>
            <button
              type="button"
              onClick={() => loadOverview(repId, activeBrandId, attributionScope, selectedLeadId)}
              className="underline font-medium cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 px-4 sm:px-6 py-4 pb-24 lg:pb-6 max-w-[1440px] w-full mx-auto">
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
              revenueLifecycle={overview?.revenueLifecycle}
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
              latestEvalRun={overview?.latestEvalRun}
              pendingProposalsCount={overview?.pendingProposalsCount || 0}
              onReloadOverview={() => loadOverview(repId, activeBrandId, attributionScope, selectedLeadId, { silent: true })}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#e5e3dc] bg-[#faf9f6]/95 backdrop-blur grid grid-cols-5 h-16 px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#14161a]' : 'text-[#5c616b]'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-[#2563eb]' : ''}`} />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              {item.id === 'inbox' && attentionCount > 0 && (
                <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-[#92400e]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Create Custom Brand Modal (60s Live Pitch) */}
      {showCustomModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowCustomModal(false)}
        >
          <Card className="w-full max-w-lg border-[#d4d1c7] shadow-xl" onClick={(e) => e.stopPropagation()}>
            <CardHeader className="border-b border-[#e5e3dc]">
              <CardTitle className="text-base flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#2563eb]" />
                Tạo Thương Hiệu Khách Hàng Trong 60 Giây
              </CardTitle>
              <CardDescription>
                Dán link website hoặc menu/bảng giá thật của khách đang ngồi đối diện — hệ thống bóc tách thành tối đa 6 SKU để bot chốt lịch &amp; tạo QR ngay.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleCreateCustomBrand} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-[#5c616b]">Tên thương hiệu *</label>
                    <Input
                      value={customBrandForm.brandName}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, brandName: e.target.value }))}
                      placeholder="VD: Nha Khoa Ánh Dương"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#5c616b]">Mô hình chốt lịch</label>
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
                  <label className="text-xs font-medium text-[#5c616b]">Website khách hàng (tuỳ chọn)</label>
                  <Input
                    value={customBrandForm.websiteUrl}
                    onChange={(e) => setCustomBrandForm((s) => ({ ...s, websiteUrl: e.target.value }))}
                    placeholder="https://example.com/bang-gia"
                    className="mt-1"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-[#5c616b]">Địa chỉ</label>
                    <Input
                      value={customBrandForm.address}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, address: e.target.value }))}
                      placeholder="120 Nguyễn Đình Chiểu, Q3"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#5c616b]">Hotline</label>
                    <Input
                      value={customBrandForm.hotline}
                      onChange={(e) => setCustomBrandForm((s) => ({ ...s, hotline: e.target.value }))}
                      placeholder="0901 234 567"
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#5c616b]">
                    Dán Menu / Bảng giá / Danh sách phòng (tuỳ chọn)
                  </label>
                  <textarea
                    rows={4}
                    value={customBrandForm.rawTextOrMenu}
                    onChange={(e) =>
                      setCustomBrandForm((s) => ({ ...s, rawTextOrMenu: e.target.value }))
                    }
                    placeholder="VD:&#10;- Lấy cao răng siêu âm 350k (30 phút)&#10;- Tẩy trắng răng Laser 1.800k (60 phút)&#10;- Dán sứ Veneer Emax 6tr/răng"
                    className="mt-1 w-full rounded-lg border border-[#e5e3dc] px-3 py-2 text-sm text-[#14161a] focus:outline-none focus:border-[#2563eb] focus:ring-1 focus:ring-[#2563eb]"
                  />
                </div>

                {customBrandError && (
                  <div className="text-xs text-[#b91c1c] bg-[#fee2e2] border border-[#e5e3dc] rounded-lg px-3 py-2">
                    {customBrandError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCustomModal(false)}>
                    Huỷ
                  </Button>
                  <Button type="submit" disabled={creatingCustomBrand}>
                    <Plus className="w-3.5 h-3.5" />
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
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowQrModal(false)}
        >
          <Card className="w-full max-w-lg border-[#d4d1c7] shadow-xl" onClick={(e) => e.stopPropagation()}>
            <CardHeader className="border-b border-[#e5e3dc]">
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

            <CardContent className="space-y-4 pt-4">
              {qrModalTab === 'customer' ? (
                <>
                  {botInfo?.botQrDataUrl && (
                    <div className="flex justify-center bg-[#faf9f6] border border-[#e5e3dc] rounded-xl p-4">
                      <img src={botInfo.botQrDataUrl} alt="Telegram QR" className="w-44 h-44 rounded-lg bg-white p-1 border border-[#e5e3dc]" />
                    </div>
                  )}
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium text-[#14161a]">1. Link Telegram Bot trực tiếp (gắn Workspace {repId}):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-[#f2f1ec] border border-[#e5e3dc] px-3 py-2 rounded-lg truncate text-[11px]">
                        {botInfo?.botDeepLink}
                      </code>
                      <Button size="sm" variant="outline" onClick={() => copyValue('botDeepLink', botInfo?.botDeepLink)}>
                        <Copy className="w-3.5 h-3.5" />
                        {copiedKey === 'botDeepLink' ? 'Đã chép' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="font-medium text-[#14161a]">2. Trang Giới thiệu &amp; Cầu nối UTM (/promo):</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 bg-[#f2f1ec] border border-[#e5e3dc] px-3 py-2 rounded-lg truncate text-[11px]">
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
                  <div className="rounded-xl border border-[#e5e3dc] p-3.5 text-xs space-y-1.5 bg-[#faf9f6]">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#14161a]">Trạng thái ghép đôi ({repId}):</span>
                      {isSalesLinked ? (
                        <Badge variant="success">
                          Đã ghép Chat ID {repSession.sales_telegram_chat_id}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Chưa ghép Telegram Sales</Badge>
                      )}
                    </div>
                    {isSalesLinked && repSession?.sales_name && (
                      <div className="text-[#5c616b]">
                        Chuyên viên nhận cảnh báo: <strong className="text-[#14161a]">{repSession.sales_name}</strong>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <label className="font-medium text-[#14161a]">
                      Mã PIN Lễ tân / Sales (bảo vệ ghép Telegram, Reset &amp; Xoá brand):
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={salesPin}
                        onChange={(e) => handleSavePin(e.target.value)}
                        placeholder="8888"
                        className="max-w-[140px] font-mono h-8 text-xs"
                      />
                      <span className="text-[#5c616b]">
                        Mặc định server: <code>8888</code>
                      </span>
                    </div>
                  </div>

                  {botInfo?.salesLinkQrDataUrl && (
                    <div className="flex justify-center bg-[#faf9f6] border border-[#e5e3dc] rounded-xl p-4">
                      <img src={botInfo.salesLinkQrDataUrl} alt="Sales Alert QR" className="w-40 h-40 rounded-lg bg-white p-1 border border-[#e5e3dc]" />
                    </div>
                  )}

                  {salesPairingLink ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-medium text-[#14161a]">Mở link trên điện thoại &amp; bấm Start:</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 bg-[#f2f1ec] border border-[#e5e3dc] px-3 py-2 rounded-lg truncate text-[11px]">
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
                    <div className="text-xs text-[#92400e] bg-[#fef3c7] border border-[#e5e3dc] rounded-lg p-3">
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
