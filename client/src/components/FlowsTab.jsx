import React, { useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  FastForward,
  Link2,
  Megaphone,
  MessageSquare,
  PenLine,
  Play,
  Radio,
  Send,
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
  const [errorMsg, setErrorMsg] = useState('');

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
    setErrorMsg('');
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.ok) {
        setFeedbackMsg(`Đã tạo bài quảng bá AI cho ${promoSku} kèm đường dẫn UTM đối soát.`);
        await onReload();
      } else {
        setErrorMsg(data.error || 'Không tạo được bài quảng bá');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi kết nối khi tạo bài quảng bá');
    } finally {
      setGeneratingPromo(false);
    }
  }

  async function handleAnalyzeRadar(e) {
    e.preventDefault();
    if (!radarText.trim()) return;
    setAnalyzingRadar(true);
    setFeedbackMsg('');
    setErrorMsg('');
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.ok) {
        if (data.blockedNoise) {
          setFeedbackMsg(data.reason || 'BE tự động lọc bỏ tin quảng cáo / tuyển dụng (0 token AI).');
        } else {
          const tierTag = data.resolutionMeta?.tokensEstimated === 0 ? ' (BE 0 token)' : ' (AI Backup)';
          setFeedbackMsg(`Radar đã khớp nhu cầu với ${data.matchedSku?.code} kèm link mời UTM${tierTag}.`);
        }
        await onReload();
      } else {
        setErrorMsg(data.error || 'Không phân tích được tin Radar');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi kết nối khi chạy Radar');
    } finally {
      setAnalyzingRadar(false);
    }
  }

  async function handleFastForwardNurture(leadId, stepKey) {
    setNurtureBusy(`${leadId}:${stepKey}`);
    setFeedbackMsg('');
    setErrorMsg('');
    try {
      const res = await fetch(apiUrl('/api/flows/nurture/trigger'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId, stepKey })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.ok) {
        setFeedbackMsg(`Đã gửi tin nhắn nhắc mốc ${stepKey} cho khách ${data.lead?.full_name || leadId}.`);
        await onReload();
      } else {
        setErrorMsg(data.error || 'Không gửi được tin chăm sóc');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi kết nối khi gửi tin chăm sóc');
    } finally {
      setNurtureBusy('');
    }
  }

  async function handleSendOfferCampaign() {
    if (!selectedLeadIds.length) return;
    setNurtureBusy('campaign');
    setFeedbackMsg('');
    setErrorMsg('');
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setFeedbackMsg(
        `Đã gửi ưu đãi gói ${campaignSku} tới ${data.sentCount || 0} khách đang cân nhắc.`
      );
      await onReload();
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi khi gửi chiến dịch chăm lại');
    } finally {
      setNurtureBusy('');
    }
  }

  const loading = generatingPromo || analyzingRadar || Boolean(nurtureBusy);

  const stageCards = [
    {
      id: 'inbound',
      step: 'Luồng 1',
      title: 'Khách chủ động tìm tới',
      desc: 'Soạn bài quảng bá theo SKU (khoá giá) kèm link UTM về đúng sản phẩm.',
      countLabel: `${promoPosts.length} bài viết`,
      icon: PenLine
    },
    {
      id: 'radar',
      step: 'Luồng 2',
      title: 'Radar săn khách có nhu cầu',
      desc: 'Đọc câu hỏi trong group cộng đồng, lọc rác BE & tạo câu mời UTM.',
      countLabel: `${radarOpportunities.length} cơ hội`,
      icon: Radio
    },
    {
      id: 'nurture',
      step: 'Luồng 3',
      title: 'Chăm lại khách phân vân',
      desc: 'Nhắc mốc +30p / +24h / +72h & gửi ưu đãi (dừng khi có chuyên viên 1-1).',
      countLabel: `${hesitatingLeads.length} khách`,
      icon: Megaphone
    }
  ];

  return (
    <div className="space-y-4">
      {/* Compact Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-display text-lg font-semibold tracking-tight text-[#14161a]">
            Phễu Thu Hút &amp; Chăm Khách 3 Luồng
          </h1>
          <span className="text-xs text-[#5c616b]">
            · {activeBrand.shortName} · Mọi liên kết đều gắn UTM theo dõi tới khi chốt đơn
          </span>
        </div>
        {loading && (
          <span className="font-mono text-[11px] text-[#2563eb]">Đang xử lý tác vụ...</span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#e5e3dc] bg-[#fee2e2] px-4 py-2 text-xs font-medium text-[#b91c1c] flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" className="underline cursor-pointer" onClick={() => setErrorMsg('')}>
            Đóng
          </button>
        </div>
      )}

      {feedbackMsg && (
        <div className="rounded-xl border border-[#e5e3dc] bg-white px-4 py-2.5 text-xs font-medium text-[#087868] flex items-center justify-between gap-2">
          <span>{feedbackMsg}</span>
          <button type="button" className="underline text-[#5c616b] cursor-pointer" onClick={() => setFeedbackMsg('')}>
            Đóng
          </button>
        </div>
      )}

      {/* Connected 1px Hairline 3-Stage Pipeline Selector */}
      <div className="sc-surface rounded-xl bg-white overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#e5e3dc]">
        {stageCards.map((card) => {
          const Icon = card.icon;
          const active = stageTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setStageTab(card.id)}
              className={`relative text-left p-4 transition-colors cursor-pointer ${
                active ? 'bg-[#faf9f6]' : 'bg-white hover:bg-[#faf9f6]/60'
              }`}
            >
              {active && <span className="absolute inset-x-0 top-0 h-[2px] bg-[#2563eb]" />}
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#2563eb]' : 'text-[#5c616b]'}`} />
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5c616b]">
                    {card.step}
                  </span>
                </div>
                <Badge variant={active ? 'info' : 'secondary'}>{card.countLabel}</Badge>
              </div>
              <div className="font-display font-semibold text-[13px] text-[#14161a]">{card.title}</div>
              <div className="text-xs text-[#5c616b] mt-0.5 leading-relaxed">{card.desc}</div>
            </button>
          );
        })}
      </div>

      {/* STAGE 1: INBOUND AI PROMO + UTM */}
      {stageTab === 'inbound' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-4">
            <CardHeader className="pb-3 border-b border-[#e5e3dc]">
              <CardTitle className="text-sm">Soạn bài quảng bá AI kèm UTM</CardTitle>
              <CardDescription>
                AI bám sát giá niêm yết trong Danh mục và tự gắn liên kết <code>/go</code> theo chiến dịch.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleGeneratePromo} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Dịch vụ / SKU muốn đẩy</label>
                  <Select value={promoSku} onChange={(e) => setPromoSku(e.target.value)}>
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name} ({formatPriceSmart(s.price)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Kênh phân phối (utm_source)</label>
                  <Select value={utmSource} onChange={(e) => setUtmSource(e.target.value)}>
                    <option value="facebook_ads">Facebook Ads</option>
                    <option value="tiktok_ads">TikTok Ads</option>
                    <option value="instagram_ads">Instagram Ads</option>
                    <option value="telegram_channel">Telegram Channel</option>
                    <option value="zalo_ads">Zalo Ads</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Tên chiến dịch (utm_campaign)</label>
                  <Input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} />
                </div>
                <Button type="submit" className="w-full" disabled={generatingPromo}>
                  <PenLine className="w-3.5 h-3.5" />
                  {generatingPromo ? 'Đang tạo nội dung AI...' : 'Tạo bài viết AI & Cấp link UTM'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="lg:col-span-8 space-y-3">
            {promoPosts.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center text-xs text-[#5c616b]">
                  Chưa có bài quảng bá nào cho thương hiệu này. Bấm <strong className="text-[#14161a]">Tạo bài viết AI &amp; Cấp link UTM</strong> ở khung bên trái.
                </CardContent>
              </Card>
            ) : (
              promoPosts.map((post) => (
                <Card key={post.id}>
                  <CardContent className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="default" className="font-mono">
                          {post.sku_code}
                        </Badge>
                        <Badge variant="secondary">{formatUtmSource(post.utm_source)}</Badge>
                        <span className="font-mono text-[11px] text-[#858078]">· {post.utm_campaign}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#858078]">
                        <Link2 className="w-3 h-3" /> {post.click_id}
                      </span>
                    </div>

                    <div className="font-editorial text-lg font-medium text-[#14161a] leading-snug">
                      {post.headline}
                    </div>
                    <div className="text-xs text-[#5c616b] leading-relaxed whitespace-pre-line">
                      {post.body_text}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#e5e3dc]">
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
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#2563eb] hover:opacity-80"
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-4">
            <CardHeader className="pb-3 border-b border-[#e5e3dc]">
              <CardTitle className="text-sm">Radar phân tích nhu cầu cộng đồng</CardTitle>
              <CardDescription>
                BE tự lọc bỏ tin tuyển dụng/spam (0 token) và chỉ chuyển khách có nhu cầu thật để tạo câu mời kèm UTM.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleAnalyzeRadar} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Group / Nguồn cộng đồng</label>
                  <Input value={radarGroup} onChange={(e) => setRadarGroup(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Tên người hỏi</label>
                  <Input value={radarAuthor} onChange={(e) => setRadarAuthor(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Nội dung khách đang hỏi</label>
                  <textarea
                    rows={4}
                    value={radarText}
                    onChange={(e) => setRadarText(e.target.value)}
                    className="w-full rounded-lg border border-[#e5e3dc] bg-white px-3 py-2 text-xs sm:text-sm text-[#14161a] focus-visible:outline-none focus-visible:border-[#2563eb] focus-visible:ring-1 focus-visible:ring-[#2563eb]"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={analyzingRadar}>
                  <Radio className="w-3.5 h-3.5" />
                  {analyzingRadar ? 'Đang phân tích nhu cầu...' : 'Phân tích & Tạo câu mời UTM'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="lg:col-span-8 space-y-3">
            {radarOpportunities.length === 0 ? (
              <Card>
                <CardContent className="p-10 text-center text-xs text-[#5c616b]">
                  Chưa có cơ hội Radar nào cho thương hiệu này. Dán câu hỏi khách hàng ở khung bên trái để kiểm thử.
                </CardContent>
              </Card>
            ) : (
              radarOpportunities.map((opp) => (
                <Card key={opp.id}>
                  <CardContent className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={opp.status === 'CONVERTED' ? 'success' : 'warning'}>
                          {opp.status === 'CONVERTED' ? 'Khách đã vào Bot' : 'Chờ Sale gửi lời mời'}
                        </Badge>
                        <Badge variant="outline" className="font-mono">
                          {opp.detected_sku}
                        </Badge>
                        <span className="text-xs font-semibold text-[#14161a]">{opp.author_name}</span>
                      </div>
                      <span className="text-[11px] text-[#858078]">{opp.group_name}</span>
                    </div>

                    <div className="rounded-lg bg-[#faf9f6] border border-[#e5e3dc] px-3.5 py-2.5 text-xs italic text-[#14161a]">
                      “{opp.message_text}”
                    </div>

                    <div className="text-xs font-medium text-[#14161a]">{opp.intent_summary}</div>

                    <div className="rounded-lg bg-[#f2f1ec] border border-[#e5e3dc] p-3 text-xs text-[#14161a] space-y-1 whitespace-pre-line">
                      <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#5c616b]">
                        Câu mời gợi ý (đã gắn link UTM)
                      </div>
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
              ))
            )}
          </div>
        </div>
      )}

      {/* STAGE 3: NURTURE & RETARGET */}
      {stageTab === 'nurture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-7 overflow-hidden">
            <CardHeader className="pb-3 border-b border-[#e5e3dc]">
              <CardTitle className="text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-[#087868]" />
                Khách đang cân nhắc chưa chốt ({hesitatingLeads.length})
              </CardTitle>
              <CardDescription>
                Tự động dừng gửi tin chăm sóc nếu khách đã chốt lịch, bấm dừng nhận tin hoặc đang trao đổi 1-1.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-[#e5e3dc]">
              {hesitatingLeads.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#5c616b]">
                  Hiện chưa có khách nào đang phân vân ở thương hiệu này.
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
                    <div key={lead.lead_id} className="p-4 space-y-2.5 bg-white">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <label className="flex items-start gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 rounded-lg border-[#d4d1c7] accent-[#14161a]"
                            checked={checked}
                            disabled={isStaffOwned || lead.opted_out === 1}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedLeadIds((prev) => [...prev, lead.lead_id]);
                              else setSelectedLeadIds((prev) => prev.filter((x) => x !== lead.lead_id));
                            }}
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[13px] text-[#14161a]">{lead.full_name}</span>
                              <Badge variant={pMeta.badgeVariant}>{pMeta.name}</Badge>
                              <Badge variant={stageInfo.variant}>{stageInfo.label}</Badge>
                              {isStaffOwned && <Badge variant="info">Chuyên viên giữ 1-1</Badge>}
                              {lead.opted_out === 1 && <Badge variant="danger">Đã dừng nhận tin</Badge>}
                            </div>
                            <div className="text-xs text-[#5c616b] mt-1">
                              Quan tâm: <strong className="font-mono text-[#14161a]">{draft.skuCode || 'Đang tư vấn'}</strong>
                              {draft.checkInDate ? ` · Ngày ${draft.checkInDate}` : ''}
                              {` · Đã nhắc: `}
                              <strong className="font-mono">{lead.nurture_step} lần</strong>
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
                            <FastForward className="w-3 h-3 text-[#5c616b]" />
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
              <CardHeader className="pb-3 border-b border-[#e5e3dc]">
                <CardTitle className="text-sm">Chiến dịch giới thiệu gói ưu đãi</CardTitle>
                <CardDescription>
                  Gửi kèm liên kết có tham số retarget tới {selectedLeadIds.length} khách đang chọn.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#5c616b] mb-1">Gói dịch vụ / SKU đính kèm</label>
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
                  <Send className="w-3.5 h-3.5" />
                  {nurtureBusy === 'campaign'
                    ? 'Đang gửi...'
                    : `Gửi lời mời cho ${selectedLeadIds.length} khách`}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3 border-b border-[#e5e3dc]">
                <CardTitle className="text-sm">Nhật ký chăm sóc tự động gần đây</CardTitle>
              </CardHeader>
              <CardContent className="pt-3 space-y-2 max-h-64 overflow-y-auto thin-scroll">
                {nurtureLogs.length === 0 ? (
                  <div className="text-xs text-[#858078] py-4 text-center">
                    Chưa có tin nhắn chăm sóc nào được gửi.
                  </div>
                ) : (
                  nurtureLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="rounded-lg border border-[#e5e3dc] bg-[#faf9f6] p-2.5 text-xs space-y-1">
                      <div className="flex justify-between font-mono text-[11px] text-[#5c616b]">
                        <span className="font-semibold text-[#14161a]">{log.trigger_type}</span>
                        <span>{log.created_at}</span>
                      </div>
                      <div className="text-[#5c616b] line-clamp-2">{renderRichText(log.message_text)}</div>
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
