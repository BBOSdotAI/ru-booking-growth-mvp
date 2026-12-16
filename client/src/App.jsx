import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  ExternalLink,
  Layers,
  MessageSquare,
  QrCode,
  RefreshCw,
  RotateCcw,
  Workflow,
  X
} from 'lucide-react';
import { Badge, Button, Card, CardContent } from './components/ui/shadcn.jsx';
import { apiUrl } from './lib/format.js';
import CatalogTab from './components/CatalogTab.jsx';
import FlowsTab from './components/FlowsTab.jsx';
import InboxTab from './components/InboxTab.jsx';
import AttributionTab from './components/AttributionTab.jsx';

export default function App() {
  const [activeBrandId, setActiveBrandId] = useState('still_saigon');
  const [activeTab, setActiveTab] = useState('catalog');
  const [attributionScope, setAttributionScope] = useState('brand');
  const [overview, setOverview] = useState(null);
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [initialPromoSku, setInitialPromoSku] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);

  async function loadOverview(brandOverride, scopeOverride, selectLeadOverride) {
    const bId = brandOverride || activeBrandId;
    const sc = scopeOverride || attributionScope;
    const res = await fetch(apiUrl(`/api/overview?brand=${encodeURIComponent(bId)}&scope=${encodeURIComponent(sc)}`));
    const data = await res.json();
    setOverview(data);
    setLoading(false);

    if (selectLeadOverride) {
      setSelectedLeadId(selectLeadOverride);
    } else if (!selectedLeadId || !data.leads?.some((l) => l.lead_id === selectedLeadId)) {
      setSelectedLeadId(data.leads?.[0]?.lead_id || '');
    }
    return data;
  }

  // Handle ?sim_cid=... redirect from /go on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const simCid = params.get('sim_cid');
    const urlBrand = params.get('brand') || 'still_saigon';
    const urlPlatform = params.get('platform') || 'telegram';

    if (simCid) {
      setActiveBrandId(urlBrand);
      fetch(apiUrl('/api/inbox/sim-start'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandId: urlBrand,
          platform: urlPlatform,
          clickId: simCid,
          fullName: `Khách từ UTM (${simCid.slice(0, 8)})`
        })
      })
        .then((r) => r.json())
        .then(async (d) => {
          window.history.replaceState({}, '', window.location.pathname);
          await loadOverview(urlBrand, attributionScope, d.lead?.lead_id);
          setActiveTab('inbox');
        })
        .catch(() => loadOverview(urlBrand, attributionScope));
    } else {
      loadOverview(activeBrandId, attributionScope);
    }
  }, []);

  // Reload when brand or attribution scope changes
  useEffect(() => {
    loadOverview(activeBrandId, attributionScope);
  }, [activeBrandId, attributionScope]);

  // Light polling when viewing Live Inbox (for real Telegram messages)
  useEffect(() => {
    if (activeTab !== 'inbox') return undefined;
    const timer = setInterval(() => {
      loadOverview(activeBrandId, attributionScope, selectedLeadId);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeTab, activeBrandId, attributionScope, selectedLeadId]);

  async function handleToggleConfirmMode() {
    if (!overview) return;
    const nextMode = overview.brandSettings.confirm_mode === 'AUTO_INVENTORY' ? 'STAFF_APPROVAL' : 'AUTO_INVENTORY';
    await fetch(apiUrl(`/api/brands/${activeBrandId}/settings`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmMode: nextMode })
    });
    await loadOverview(activeBrandId, attributionScope);
  }

  async function handleSetDefaultBotBrand() {
    await fetch(apiUrl(`/api/brands/${activeBrandId}/settings`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDefaultBotBrand: true })
    });
    await loadOverview(activeBrandId, attributionScope);
  }

  async function handleResetDemo() {
    setResetting(true);
    try {
      await fetch(apiUrl('/api/demo/reset'), { method: 'POST' });
      const data = await loadOverview(activeBrandId, attributionScope);
      setSelectedLeadId(data.leads?.[0]?.lead_id || '');
    } finally {
      setResetting(false);
    }
  }

  async function handleSimulateClickId({ clickId, skuCode = '', fullName = 'Khách test mới', platform = 'telegram' }) {
    const res = await fetch(apiUrl('/api/inbox/sim-start'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brandId: activeBrandId,
        platform,
        clickId,
        skuCode,
        fullName
      })
    });
    const data = await res.json();
    if (data.ok && data.lead) {
      await loadOverview(activeBrandId, attributionScope, data.lead.lead_id);
      setActiveTab('inbox');
    }
  }

  async function handleStartChatWithSku(skuCode) {
    await handleSimulateClickId({
      skuCode,
      fullName: `Khách hỏi ${skuCode}`,
      platform: 'telegram'
    });
  }

  function handleQuickPromo(skuCode) {
    setInitialPromoSku(skuCode);
    setActiveTab('flows');
  }

  function handleOpenLeadThread(leadId) {
    setSelectedLeadId(leadId);
    setActiveTab('inbox');
  }

  if (loading || !overview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 text-sm text-zinc-500">
        Đang tải dữ liệu Sales Demo 5 ngành VN...
      </div>
    );
  }

  const { brands, activeBrand, brandSettings, botInfo, kpis } = overview;
  const isAutoConfirm = brandSettings.confirm_mode === 'AUTO_INVENTORY';

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      {/* TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-zinc-900 text-white flex items-center justify-center font-bold text-sm">
              BZ
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-bold text-base tracking-tight">Busynezz Sales Demo — Đa Ngành VN</h1>
                <Badge variant={botInfo.hasRealBot ? 'success' : 'secondary'}>
                  <Bot className="w-3 h-3" />
                  {botInfo.hasRealBot ? `LIVE @${botInfo.botUsername}` : 'Telegram / Zalo / WhatsApp Simulator'}
                </Badge>
                {botInfo.hasLlmKey && <Badge variant="info">Gemini/AI Active</Badge>}
              </div>
              <p className="text-xs text-zinc-500">
                5 bộ dump data chuẩn Business VN • Full 3 luồng thu hút • 3 kịch bản chat • UTM Attribution chốt lịch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleToggleConfirmMode}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isAutoConfirm ? 'Chế độ: Tự chốt theo kho' : 'Chế độ: Chờ nhân viên duyệt'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowQrModal(true)}>
              <QrCode className="w-3.5 h-3.5" />
              QR Test Bot
            </Button>
            <a href={botInfo.promoUrl} target="_blank" rel="noreferrer">
              <Button size="sm" variant="outline">
                <ExternalLink className="w-3.5 h-3.5" />
                Landing /promo
              </Button>
            </a>
            <Button size="sm" variant="ghost" onClick={handleResetDemo} disabled={resetting}>
              <RotateCcw className="w-3.5 h-3.5" />
              {resetting ? 'Đang reset...' : 'Reset mẫu'}
            </Button>
          </div>
        </div>

        {/* 5-BRAND INDUSTRY SWITCHER */}
        <div className="border-t border-zinc-100 bg-zinc-50/80">
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center gap-2 overflow-x-auto">
            {brands.map((b) => {
              const active = b.id === activeBrand.id;
              return (
                <button
                  key={b.id}
                  onClick={() => {
                    setActiveBrandId(b.id);
                    setSelectedLeadId('');
                  }}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white shadow-xs'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] opacity-75">{b.order}.</span>
                    <span className="text-xs font-semibold">{b.shortName}</span>
                    {b.id === 'still_saigon' && (
                      <span
                        className={`rounded px-1.5 py-0.2 text-[9.5px] font-semibold ${
                          active ? 'bg-emerald-500 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        Flagship
                      </span>
                    )}
                  </div>
                  <div className={`text-[10.5px] ${active ? 'text-zinc-300' : 'text-zinc-500'}`}>
                    {b.industry.replace(/^\d+\.\s*/, '')}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 MAIN NAVIGATION TABS */}
        <div className="border-t border-zinc-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'catalog', label: '1. Catalog & Kho/Lịch trống', icon: Layers },
              { id: 'flows', label: '2. 3 Luồng Kéo & Chăm Khách', icon: Workflow },
              { id: 'inbox', label: `3. Live Inbox & Đa Kênh (${overview.leads?.length || 0})`, icon: MessageSquare },
              { id: 'attribution', label: `4. UTM Attribution (${kpis.confirmedBookingsCount} chốt)`, icon: BarChart3 }
            ].map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`shrink-0 flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-zinc-900 text-zinc-950'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
            <button
              onClick={() => loadOverview(activeBrandId, attributionScope, selectedLeadId)}
              className="ml-auto text-xs text-zinc-500 hover:text-zinc-900 flex items-center gap-1 px-2 py-1 cursor-pointer"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className="w-3 h-3" /> Làm mới
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {activeTab === 'catalog' && (
          <CatalogTab
            activeBrand={activeBrand}
            skuInventoryToday={overview.skuInventoryToday}
            onQuickPromo={handleQuickPromo}
            onStartChatWithSku={handleStartChatWithSku}
          />
        )}

        {activeTab === 'flows' && (
          <FlowsTab
            activeBrand={activeBrand}
            promoPosts={overview.promoPosts}
            radarOpportunities={overview.radarOpportunities}
            leads={overview.leads}
            nurtureLogs={overview.nurtureLogs}
            initialPromoSku={initialPromoSku}
            onReload={() => loadOverview(activeBrandId, attributionScope, selectedLeadId)}
            onSimulateClickId={handleSimulateClickId}
            onOpenLeadThread={handleOpenLeadThread}
          />
        )}

        {activeTab === 'inbox' && (
          <InboxTab
            activeBrand={activeBrand}
            leads={overview.leads}
            selectedLeadId={selectedLeadId}
            onSelectLead={(id) => setSelectedLeadId(id)}
            botInfo={botInfo}
            onReloadOverview={(id) => loadOverview(activeBrandId, attributionScope, id || selectedLeadId)}
          />
        )}

        {activeTab === 'attribution' && (
          <AttributionTab
            brands={brands}
            activeBrand={activeBrand}
            scope={attributionScope}
            onChangeScope={(sc) => setAttributionScope(sc)}
            kpis={overview.kpis}
            byFlow={overview.byFlow}
            byUtmSource={overview.byUtmSource}
            bookings={overview.bookings}
            onOpenLeadThread={handleOpenLeadThread}
          />
        )}
      </main>

      {/* QR TEST BOT MODAL */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <Card className="max-w-md w-full">
            <CardContent className="p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-base">Quét QR Test Trực Tiếp — {activeBrand.shortName}</h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {botInfo.hasRealBot
                      ? `Bot @${botInfo.botUsername} đang LIVE! Quét để mở thẳng brand này trên Telegram điện thoại.`
                      : 'Chưa gắn TELEGRAM_BOT_TOKEN — Quét để mở trang /promo trên điện thoại hoặc điền Token vào Coolify Env để chạy Bot thật ngay.'}
                  </p>
                </div>
                <button onClick={() => setShowQrModal(false)} className="text-zinc-400 hover:text-zinc-900 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {botInfo.botQrDataUrl && (
                <div className="flex justify-center p-4 bg-zinc-50 rounded-xl border border-zinc-200">
                  <img src={botInfo.botQrDataUrl} alt="QR Code" className="w-48 h-48" />
                </div>
              )}
              <div className="rounded bg-zinc-100 px-3 py-2 text-xs font-mono break-all text-zinc-700">
                {botInfo.botDeepLink}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={handleSetDefaultBotBrand}>
                  <Building2 className="w-3.5 h-3.5" />
                  {brandSettings.is_default_bot_brand
                    ? 'Đang là Brand mặc định của Bot'
                    : 'Đặt làm Brand mặc định khi nhắn /start'}
                </Button>
                <a href={botInfo.botDeepLink} target="_blank" rel="noreferrer" className="ml-auto">
                  <Button size="sm">Mở link</Button>
                </a>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
