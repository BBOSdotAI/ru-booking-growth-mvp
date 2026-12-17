import React, { useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FastForward,
  Link2,
  Megaphone,
  MessageSquare,
  Play,
  Radio,
  Send,
  Sparkles,
  Users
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
} from './ui/shadcn.jsx';
import {
  apiUrl,
  formatPriceSmart,
  formatUtmSource,
  formatVnd,
  LEAD_STAGE_META,
  PLATFORM_META,
  renderRichText
} from '../lib/format.js';

const RADAR_PRESETS = {
  still_saigon: {
    groupName: 'Hội Review Khách Sạn Quận 1',
    authorName: 'Minh Khôi',
    messageText:
      'Cuối tuần này 2 vợ chồng mình vào Quận 1 chơi 2 đêm, tìm boutique hotel tầm 1tr7/đêm có ăn sáng và hồ bơi, mọi người gợi ý giúp!'
  },
  palm_retreat: {
    groupName: 'Review Phú Quốc Tự Túc',
    authorName: 'Thuỳ Dương',
    messageText:
      'Nhóm gia đình 4 người cuối tuần này bay Phú Quốc, tìm villa hồ bơi riêng tầm 5-6tr/đêm sát biển.'
  },
  serein_spa: {
    groupName: 'Chị Em Văn Phòng Q1 - Q3',
    authorName: 'Bảo Ngọc',
    messageText:
      'Chiều nay tan làm 18h muốn tìm spa khu Q3 massage tinh dầu 90 phút tầm 800k, đặt lịch nhanh không cần chờ.'
  },
  nova_realty: {
    groupName: 'Cộng Đồng Mua Nhà TP.HCM',
    authorName: 'Anh Quốc Việt',
    messageText:
      'Gia đình trẻ tìm căn hộ 2PN Quận 7 tầm 5 tỷ đổ lại có sổ hồng sẵn để xem nhà cuối tuần này.'
  },
  urban_leasing: {
    groupName: 'Startup & SME Thuê Văn Phòng HCM',
    authorName: 'Thanh Sơn',
    messageText:
      'Team 15 người đang cần thuê văn phòng riêng tầm 80m2 ngân sách 32 triệu/tháng, cần xuất VAT.'
  }
};

export default function FlowsTab({
  repId = 'main',
  activeBrand,
  promoPosts,
  radarOpportunities,
  leads,
  nurtureLogs,
  initialPromoSku,
  initialStage = 'inbound',
  onReload,
  onSimulateClickId,
  onOpenLeadThread
}) {
  const [stageTab, setStageTab] = useState(initialStage || 'inbound');
  const [promoSku, setPromoSku] = useState(initialPromoSku || activeBrand.skus[0]?.code || '');
  const [utmSource, setUtmSource] = useState('facebook_ads');
  const [utmCampaign, setUtmCampaign] = useState(`${activeBrand.id}_promo`);
  const [generatingPromo, setGeneratingPromo] = useState(false);

  const preset = RADAR_PRESETS[activeBrand.id] || RADAR_PRESETS.still_saigon;
  const [radarGroup, setRadarGroup] = useState(preset.groupName);
  const [radarAuthor, setRadarAuthor] = useState(preset.authorName);
  const [radarText, setRadarText] = useState(preset.messageText);
  const [analyzingRadar, setAnalyzingRadar] = useState(false);

  const hesitatingLeads = leads.filter(
    (l) => l.stage === 'HESITATING' || (l.stage === 'NEW' && l.opted_out === 0)
  );
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [campaignSku, setCampaignSku] = useState(
    activeBrand.skus[activeBrand.skus.length - 1]?.code || activeBrand.skus[0]?.code || ''
  );
  const [nurtureBusy, setNurtureBusy] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  useEffect(() => {
    if (initialStage) setStageTab(initialStage);
  }, [initialStage]);

  useEffect(() => {
    setPromoSku(initialPromoSku || activeBrand.skus[0]?.code || '');
    setUtmCampaign(`${activeBrand.id}_promo`);
    const p = RADAR_PRESETS[activeBrand.id] || RADAR_PRESETS.still_saigon;
    setRadarGroup(p.groupName);
    setRadarAuthor(p.authorName);
    setRadarText(p.messageText);
    setCampaignSku(activeBrand.skus[activeBrand.skus.length - 1]?.code || activeBrand.skus[0]?.code || '');
  }, [activeBrand.id, initialPromoSku]);

  useEffect(() => {
    setSelectedLeadIds(
      hesitatingLeads.filter((l) => l.chat_mode === 'BOT_AUTO' && !l.opted_out).map((l) => l.lead_id)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBrand.id, leads.length]);

  function copyText(id, val) {
    navigator.clipboard?.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  }

  async function handleGeneratePromo(e) {
    e.preventDefault();
    setGeneratingPromo(true);
    setFeedbackMsg('');
    try {
      const res = await fetch(apiUrl('/api/flows/promo/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand.id,
          skuCode: promoSku,
          utmSource,
          utmCampaign
        })
      });
      const data = await res.json();
      if (data.ok) {
        setFeedbackMsg(`Đã tạo bài quảng bá AI cho ${promoSku} kèm đường dẫn UTM đối soát.`);
        await onReload();
      }
    } finally {
      setGeneratingPromo(false);
    }
  }

  async function handleAnalyzeRadar(e) {
    e.preventDefault();
    if (!radarText.trim()) return;
    setAnalyzingRadar(true);
    setFeedbackMsg('');
    try {
      const res = await fetch(apiUrl('/api/flows/radar/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand.id,
          groupName: radarGroup,
          authorName: radarAuthor,
          messageText: radarText
        })
      });
      const data = await res.json();
      if (data.ok) {
        if (data.blockedNoise) {
          setFeedbackMsg(data.reason || 'BE tự động lọc bỏ tin quảng cáo / tuyển dụng (0 token AI).');
        } else {
          const tierTag = data.resolutionMeta?.tokensEstimated === 0 ? ' (BE 0 token)' : ' (AI Backup)';
          setFeedbackMsg(`Radar đã khớp nhu cầu với ${data.matchedSku?.code} kèm link mời UTM${tierTag}.`);
        }
        await onReload();
      }
    } finally {
      setAnalyzingRadar(false);
    }
  }

  async function handleFastForwardNurture(leadId, stepKey) {
    setNurtureBusy(`${leadId}:${stepKey}`);
    setFeedbackMsg('');
    try {
      const res = await fetch(apiUrl('/api/flows/nurture/trigger'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId, stepKey })
      });
      const data = await res.json();
      if (data.ok) {
        setFeedbackMsg(`Đã gửi tin nhắn nhắc mốc ${stepKey} cho khách ${data.lead?.full_name || leadId}.`);
        await onReload();
      } else {
        setFeedbackMsg(data.error || 'Không gửi được tin chăm sóc');
      }
    } finally {
      setNurtureBusy('');
    }
  }

  async function handleSendOfferCampaign() {
    if (!selectedLeadIds.length) return;
    setNurtureBusy('campaign');
    setFeedbackMsg('');
    try {
      const res = await fetch(apiUrl('/api/flows/nurture/campaign'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repId,
          brandId: activeBrand.id,
          leadIds: selectedLeadIds,
          offerSkuCode: campaignSku
        })
      });
      const data = await res.json();
      setFeedbackMsg(
        `Đã gửi ưu đãi gói ${campaignSku} tới ${data.sentCount || 0} khách đang cân nhắc.`
      );
      await onReload();
    } finally {
      setNurtureBusy('');
    }
  }

  const stageCards = [
    {
      id: 'inbound',
      step: 'Luồng 1',
      title: 'Khách chủ động tìm tới',
      desc: 'AI viết bài quảng bá từng SKU (khoá giá) kèm link UTM về đúng sản phẩm.',
      countLabel: `${promoPosts.length} bài viết`,
      icon: Sparkles,
      accent: 'text-sky-600'
    },
    {
      id: 'radar',
      step: 'Luồng 2',
      title: 'Radar săn khách có nhu cầu',
      desc: 'Đọc câu hỏi trong group cộng đồng, khớp gói phù hợp & tạo câu mời kèm UTM.',
      countLabel: `${radarOpportunities.length} cơ hội`,
      icon: Radio,
      accent: 'text-amber-600'
    },
    {
      id: 'nurture',
      step: 'Luồng 3',
      title: 'Chăm lại khách đang phân vân',
      desc: 'Tự động nhắc mốc +30p / +24h / +72h & gửi ưu đãi (dừng khi có người 1-1).',
      countLabel: `${hesitatingLeads.length} khách`,
      icon: Megaphone,
      accent: 'text-emerald-600'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold tracking-tight text-[#0A2540] leading-[1.15] py-0.5">
            Phễu Thu Hút &amp; Chăm Khách 3 Luồng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Trình diễn trọn vòng đời khách hàng cho <strong>{activeBrand.name}</strong> — mọi đường dẫn đều gắn mã theo dõi UTM tới khi chốt đơn.
          </p>
        </div>
      </div>

      {feedbackMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{feedbackMsg}</span>
          <button type="button" className="underline cursor-pointer" onClick={() => setFeedbackMsg('')}>
            Đóng
          </button>
        </div>
      )}

      {/* 3-Stage Interactive Funnel Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {stageCards.map((card) => {
          const Icon = card.icon;
          const active = stageTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setStageTab(card.id)}
              className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                active
                  ? 'border-[#0A2540] bg-white shadow-[0_4px_16px_-6px_rgba(10,37,64,0.14)] ring-1 ring-[#0A2540]/10'
                  : 'border-slate-200/80 bg-white/80 hover:bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                      active ? 'bg-[#0A2540] text-white' : 'bg-slate-100 ' + card.accent
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {card.step}
                  </span>
                </div>
                <Badge variant={active ? 'default' : 'secondary'}>{card.countLabel}</Badge>
              </div>
              <div className="font-display font-semibold text-sm text-[#0A2540]">{card.title}</div>
              <div className="text-xs text-slate-500 mt-1 leading-relaxed">{card.desc}</div>
            </button>
          );
        })}
      </div>

      {/* STAGE 1: INBOUND AI PROMO + UTM */}
      {stageTab === 'inbound' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-5">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Soạn bài quảng bá AI kèm UTM</CardTitle>
              <CardDescription>
                AI bám sát giá niêm yết trong Danh mục (không tự bịa giá) và gắn tự động liên kết <code>/go</code> theo chiến dịch.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGeneratePromo} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Dịch vụ / SKU muốn đẩy</label>
                  <Select value={promoSku} onChange={(e) => setPromoSku(e.target.value)}>
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name} ({formatPriceSmart(s.price)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Kênh phân phối (utm_source)</label>
                    <Select value={utmSource} onChange={(e) => setUtmSource(e.target.value)}>
                      <option value="facebook_ads">Facebook Ads</option>
                      <option value="tiktok_ads">TikTok Ads</option>
                      <option value="instagram_ads">Instagram Ads</option>
                      <option value="telegram_channel">Telegram Channel</option>
                      <option value="zalo_ads">Zalo Ads</option>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Tên chiến dịch (utm_campaign)</label>
                    <Input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} />
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={generatingPromo}>
                  <Sparkles className="w-4 h-4" />
                  {generatingPromo ? 'Đang tạo nội dung AI...' : 'Tạo bài viết AI & Cấp link UTM'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="lg:col-span-7 space-y-3.5">
            {promoPosts.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-slate-500">
                  Chưa có bài quảng bá nào cho thương hiệu này. Hãy bấm <strong>Tạo bài viết AI &amp; Cấp link UTM</strong> ở khung bên trái.
                </CardContent>
              </Card>
            ) : (
              promoPosts.map((post) => (
                <Card key={post.id}>
                  <CardContent className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="default" className="font-mono">
                          {post.sku_code}
                        </Badge>
                        <Badge variant="info">{formatUtmSource(post.utm_source)}</Badge>
                        <span className="text-xs text-slate-400">· {post.utm_campaign}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
                        <Link2 className="w-3 h-3" /> {post.click_id}
                      </span>
                    </div>

                    <div className="font-display font-semibold text-base text-[#0A2540]">
                      {post.headline}
                    </div>
                    <div className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                      {post.body_text}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            onSimulateClickId({
                              clickId: post.click_id,
                              skuCode: post.sku_code,
                              label: `Khách từ bài ${post.sku_code}`
                            })
                          }
                        >
                          <Play className="w-3.5 h-3.5" />
                          Mô phỏng khách bấm vào Bot
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            copyText(`p_${post.id}`, `${post.headline}\n\n${post.body_text}\n${post.utm_url}`)
                          }
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === `p_${post.id}` ? 'Đã sao chép' : 'Copy bài + Link'}
                        </Button>
                      </div>
                      <a
                        href={post.utm_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Thử link /go
                      </a>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* STAGE 2: OUTBOUND RADAR */}
      {stageTab === 'radar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-5">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Radar phân tích nhu cầu cộng đồng</CardTitle>
              <CardDescription>
                Dán bình luận khách đang tìm dịch vụ trong group Telegram/Facebook — Radar chấm điểm nhu cầu, chọn đúng SKU và tạo câu mời an toàn (không tự spam DM).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAnalyzeRadar} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Group / Nguồn cộng đồng</label>
                    <Input value={radarGroup} onChange={(e) => setRadarGroup(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Tên người hỏi</label>
                    <Input value={radarAuthor} onChange={(e) => setRadarAuthor(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Nội dung khách đang hỏi tìm dịch vụ</label>
                  <textarea
                    rows={4}
                    value={radarText}
                    onChange={(e) => setRadarText(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#0A2540] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/35 focus-visible:border-sky-400"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={analyzingRadar}>
                  <Radio className="w-4 h-4" />
                  {analyzingRadar ? 'Đang phân tích nhu cầu...' : 'Phân tích nhu cầu & Tạo câu mời UTM'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="lg:col-span-7 space-y-3.5">
            {radarOpportunities.map((opp) => (
              <Card key={opp.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={opp.status === 'CONVERTED' ? 'success' : 'warning'}>
                        {opp.status === 'CONVERTED' ? 'Khách đã vào Bot' : 'Chờ Sale gửi lời mời'}
                      </Badge>
                      <Badge variant="outline" className="font-mono">
                        {opp.detected_sku}
                      </Badge>
                      <span className="text-xs font-semibold text-[#0A2540]">{opp.author_name}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">{opp.group_name}</span>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs italic text-slate-700">
                    “{opp.message_text}”
                  </div>

                  <div className="text-xs font-medium text-[#0A2540]">{opp.intent_summary}</div>

                  <div className="rounded-xl bg-sky-50/70 border border-sky-200/80 p-3 text-xs text-slate-700 space-y-1 whitespace-pre-line">
                    <div className="font-semibold text-sky-900">Câu mời gợi ý gửi khách (đã gắn link UTM):</div>
                    <div>{opp.suggested_reply}</div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() =>
                        onSimulateClickId({
                          clickId: opp.click_id,
                          fullName: opp.author_name,
                          label: `Radar: ${opp.author_name}`
                        })
                      }
                    >
                      <Play className="w-3.5 h-3.5" />
                      Test khách bấm từ Radar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => copyText(`r_${opp.id}`, opp.suggested_reply)}>
                      <Copy className="w-3.5 h-3.5" />
                      {copiedId === `r_${opp.id}` ? 'Đã sao chép' : 'Copy câu mời'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* STAGE 3: NURTURE & RETARGET */}
      {stageTab === 'nurture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-7">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                Khách đang cân nhắc chưa chốt ({hesitatingLeads.length})
              </CardTitle>
              <CardDescription>
                Tự động dừng gửi tin chăm sóc nếu khách đã chốt lịch, bấm dừng nhận tin, hoặc đang trao đổi với chuyên viên 1-1.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {hesitatingLeads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  Hiện chưa có khách nào đang phân vân ở thương hiệu này. Hãy vào <strong>Hộp thư Đa kênh</strong> tạo khách xem báo giá rồi chưa chốt để thử Luồng 3.
                </div>
              ) : (
                hesitatingLeads.map((lead) => {
                  let draft = {};
                  try {
                    draft = JSON.parse(lead.draft_json || '{}');
                  } catch {
                    draft = {};
                  }
                  const checked = selectedLeadIds.includes(lead.lead_id);
                  const isStaffOwned = lead.chat_mode !== 'BOT_AUTO';
                  const pMeta = PLATFORM_META[lead.platform] || PLATFORM_META.telegram;
                  const stageInfo = LEAD_STAGE_META[lead.stage] || { label: lead.stage, variant: 'outline' };

                  return (
                    <div
                      key={lead.lead_id}
                      className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <label className="flex items-start gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#0A2540]"
                            checked={checked}
                            disabled={isStaffOwned || lead.opted_out === 1}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedLeadIds((prev) => [...prev, lead.lead_id]);
                              else setSelectedLeadIds((prev) => prev.filter((x) => x !== lead.lead_id));
                            }}
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-sm text-[#0A2540]">{lead.full_name}</span>
                              <Badge variant={pMeta.badgeVariant}>{pMeta.name}</Badge>
                              <Badge variant={stageInfo.variant}>{stageInfo.label}</Badge>
                              {isStaffOwned && <Badge variant="info">Chuyên viên đang giữ 1-1</Badge>}
                              {lead.opted_out === 1 && <Badge variant="danger">Đã dừng nhận tin</Badge>}
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              Quan tâm: <strong className="font-mono text-slate-700">{draft.skuCode || 'Đang tư vấn'}</strong>
                              {draft.checkInDate ? ` · Ngày ${draft.checkInDate}` : ''}
                              {` · Đã nhắc: `}
                              <strong>{lead.nurture_step} lần</strong>
                            </div>
                          </div>
                        </label>

                        <Button size="sm" variant="ghost" onClick={() => onOpenLeadThread(lead.lead_id)}>
                          <MessageSquare className="w-3.5 h-3.5" /> Mở chat
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pl-7">
                        {['+30p', '+24h', '+72h'].map((step) => (
                          <Button
                            key={step}
                            size="sm"
                            variant="outline"
                            disabled={
                              isStaffOwned || lead.opted_out === 1 || nurtureBusy === `${lead.lead_id}:${step}`
                            }
                            onClick={() => handleFastForwardNurture(lead.lead_id, step)}
                          >
                            <FastForward className="w-3 h-3 text-slate-500" />
                            Tua nhanh {step}
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Chiến dịch giới thiệu gói ưu đãi</CardTitle>
                <CardDescription>
                  Gửi kèm liên kết có tham số retarget tới {selectedLeadIds.length} khách đang chọn để kéo lại phiên đặt lịch.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Gói dịch vụ / SKU đính kèm</label>
                  <Select value={campaignSku} onChange={(e) => setCampaignSku(e.target.value)}>
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name} ({formatVnd(s.price)})
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  className="w-full"
                  disabled={selectedLeadIds.length === 0 || nurtureBusy === 'campaign'}
                  onClick={handleSendOfferCampaign}
                >
                  <Send className="w-4 h-4" />
                  {nurtureBusy === 'campaign'
                    ? 'Đang gửi...'
                    : `Gửi lời mời cho ${selectedLeadIds.length} khách`}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Nhật ký chăm sóc tự động gần đây</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 max-h-64 overflow-y-auto thin-scroll">
                {nurtureLogs.length === 0 ? (
                  <div className="text-xs text-slate-400 py-3">Chưa có tin nhắn chăm sóc nào được gửi.</div>
                ) : (
                  nurtureLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-[#0A2540]">{log.trigger_type}</span>
                        <span>{log.created_at}</span>
                      </div>
                      <div className="text-slate-600 line-clamp-2">{renderRichText(log.message_text)}</div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
