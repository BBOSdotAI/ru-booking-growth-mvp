import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, FastForward, Megaphone, Play, Radio, Send, Sparkles } from 'lucide-react';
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
import { apiUrl, formatVnd, PLATFORM_META, renderRichText } from '../lib/format.js';

const RADAR_PRESETS = {
  still_saigon: {
    groupName: 'Hội Review Khách Sạn Quận 1',
    authorName: 'Minh Khôi',
    messageText: 'Cuối tuần này 2 vợ chồng mình vào Quận 1 chơi 2 đêm, tìm boutique hotel tầm 1tr7/đêm có ăn sáng và hồ bơi, mọi người gợi ý giúp!'
  },
  palm_retreat: {
    groupName: 'Review Phú Quốc Tự Túc',
    authorName: 'Thuỳ Dương',
    messageText: 'Nhóm gia đình 4 người cuối tuần này bay Phú Quốc, tìm villa hồ bơi riêng tầm 5-6tr/đêm sát biển.'
  },
  serein_spa: {
    groupName: 'Chị Em Văn Phòng Q1 - Q3',
    authorName: 'Bảo Ngọc',
    messageText: 'Chiều nay tan làm 18h muốn tìm spa khu Q3 massage tinh dầu 90 phút tầm 800k, đặt lịch nhanh không cần chờ.'
  },
  nova_realty: {
    groupName: 'Cộng Đồng Mua Nhà TP.HCM',
    authorName: 'Anh Quốc Việt',
    messageText: 'Gia đình trẻ tìm căn hộ 2PN Quận 7 tầm 5 tỷ đổ lại có sổ hồng sẵn để xem nhà cuối tuần này.'
  },
  urban_leasing: {
    groupName: 'Startup & SME Thuê Văn Phòng HCM',
    authorName: 'Thanh Sơn',
    messageText: 'Team 15 người đang cần thuê văn phòng riêng tầm 80m2 ngân sách 32 triệu/tháng, cần xuất VAT.'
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
  onReload,
  onSimulateClickId,
  onOpenLeadThread
}) {
  const [promoSku, setPromoSku] = useState(initialPromoSku || activeBrand.skus[0]?.code || '');
  const [utmSource, setUtmSource] = useState('facebook_ads');
  const [utmCampaign, setUtmCampaign] = useState(`${activeBrand.id}_promo`);
  const [generatingPromo, setGeneratingPromo] = useState(false);

  const preset = RADAR_PRESETS[activeBrand.id] || RADAR_PRESETS.still_saigon;
  const [radarGroup, setRadarGroup] = useState(preset.groupName);
  const [radarAuthor, setRadarAuthor] = useState(preset.authorName);
  const [radarText, setRadarText] = useState(preset.messageText);
  const [analyzingRadar, setAnalyzingRadar] = useState(false);

  const hesitatingLeads = leads.filter((l) => l.stage === 'HESITATING' || (l.stage === 'NEW' && l.opted_out === 0));
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [campaignSku, setCampaignSku] = useState(
    activeBrand.skus[activeBrand.skus.length - 1]?.code || activeBrand.skus[0]?.code || ''
  );
  const [nurtureBusy, setNurtureBusy] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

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
    setSelectedLeadIds(hesitatingLeads.filter((l) => l.chat_mode === 'BOT_AUTO' && !l.opted_out).map((l) => l.lead_id));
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
        setFeedbackMsg(`Đã tạo bài quảng bá AI cho ${promoSku} kèm link UTM tracking.`);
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
        setFeedbackMsg(`Radar đã phân tích nhu cầu & khớp ${data.matchedSku?.code} kèm deep-link UTM.`);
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
        setFeedbackMsg(`Đã bắn tin chăm sóc mốc ${stepKey} cho khách ${data.lead?.full_name || leadId}.`);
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
      setFeedbackMsg(`Đã gửi chiến dịch giới thiệu gói ${campaignSku} tới ${data.sentCount || 0} khách đang phân vân.`);
      await onReload();
    } finally {
      setNurtureBusy('');
    }
  }

  return (
    <div className="space-y-6">
      {feedbackMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button className="text-xs underline" onClick={() => setFeedbackMsg('')}>Đóng</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LUỒNG 1: KHÁCH CHỦ ĐỘNG TÌM TỚI */}
        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <Badge variant="default">Luồng 1 — Inbound</Badge>
              <span className="text-xs text-zinc-500">AI tạo bài theo Catalog khoá giá</span>
            </div>
            <CardTitle className="text-base mt-2 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              Khách chủ động tìm tới (AI Quảng bá SKU + UTM)
            </CardTitle>
            <CardDescription>
              AI tạo bài đăng cho từng SKU (khoá cứng đúng giá niêm yết) kèm link UTM <code>/go</code>. Khách bấm vào nhảy thẳng tới SKU đó trong Bot.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleGeneratePromo} className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">Chọn SKU</label>
                  <Select value={promoSku} onChange={(e) => setPromoSku(e.target.value)}>
                    {activeBrand.skus.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">Nguồn UTM</label>
                  <Select value={utmSource} onChange={(e) => setUtmSource(e.target.value)}>
                    <option value="facebook_ads">facebook_ads</option>
                    <option value="tiktok_ads">tiktok_ads</option>
                    <option value="instagram_ads">instagram_ads</option>
                    <option value="telegram_channel">telegram_channel</option>
                    <option value="zalo_ads">zalo_ads</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">Campaign</label>
                  <Input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={generatingPromo}>
                <Sparkles className="w-4 h-4" />
                {generatingPromo ? 'Đang tạo bài AI...' : 'Tạo bài quảng bá AI + Gắn Link UTM'}
              </Button>
            </form>

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {promoPosts.map((post) => (
                <div key={post.id} className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="font-mono">{post.sku_code}</Badge>
                      <Badge variant="outline">{post.utm_source}</Badge>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-400">{post.click_id}</span>
                  </div>
                  <div className="font-semibold text-sm text-zinc-950">{post.headline}</div>
                  <div className="text-xs text-zinc-600 leading-relaxed whitespace-pre-line">{post.body_text}</div>
                  <div className="rounded bg-zinc-50 border border-zinc-200 px-2.5 py-1.5 text-[11px] font-mono text-zinc-600 break-all">
                    {post.utm_url}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() => onSimulateClickId({ clickId: post.click_id, skuCode: post.sku_code, label: `Khách từ bài ${post.sku_code}` })}
                    >
                      <Play className="w-3.5 h-3.5" />
                      Test khách bấm link này
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => copyText(`p_${post.id}`, `${post.headline}\n\n${post.body_text}\n${post.utm_url}`)}>
                      <Copy className="w-3.5 h-3.5" />
                      {copiedId === `p_${post.id}` ? 'Đã copy!' : 'Copy bài + UTM'}
                    </Button>
                    <a
                      href={post.utm_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-950 px-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Mở link /go
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* LUỒNG 2: KHÁCH ĐANG CÓ NHU CẦU -> MÌNH TÌM KHÁCH */}
        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <Badge variant="info">Luồng 2 — Outbound Discovery</Badge>
              <span className="text-xs text-zinc-500">Review Queue an toàn (Không Auto-DM)</span>
            </div>
            <CardTitle className="text-base mt-2 flex items-center gap-2">
              <Radio className="w-4 h-4" />
              Khách có nhu cầu → Tìm & mời vào Bot (Radar Cơ hội)
            </CardTitle>
            <CardDescription>
              Quét câu hỏi từ group cộng đồng, trích ngân sách/số khách & gắn link UTM riêng. Khi khách mở Bot, Bot nhận diện sẵn ngữ cảnh vừa hỏi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAnalyzeRadar} className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">Tên Group / Nguồn</label>
                  <Input value={radarGroup} onChange={(e) => setRadarGroup(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">Khách hỏi</label>
                  <Input value={radarAuthor} onChange={(e) => setRadarAuthor(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">Tin nhắn khách hỏi trong cộng đồng</label>
                <textarea
                  rows={2}
                  value={radarText}
                  onChange={(e) => setRadarText(e.target.value)}
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-950"
                />
              </div>
              <Button type="submit" className="w-full" disabled={analyzingRadar}>
                <Radio className="w-4 h-4" />
                {analyzingRadar ? 'Đang phân tích...' : 'Phân tích nhu cầu & Tạo câu mời kèm UTM'}
              </Button>
            </form>

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {radarOpportunities.map((opp) => (
                <div key={opp.id} className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={opp.status === 'CONVERTED' ? 'success' : 'warning'}>
                        {opp.status === 'CONVERTED' ? 'Đã bấm vào Bot' : 'Chờ Sale mời'}
                      </Badge>
                      <Badge variant="outline" className="font-mono">{opp.detected_sku}</Badge>
                      <span className="text-xs font-medium text-zinc-700">{opp.author_name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-500">{opp.group_name}</span>
                  </div>
                  <div className="rounded bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs italic text-zinc-700">
                    "{opp.message_text}"
                  </div>
                  <div className="text-xs text-zinc-900 font-medium">{opp.intent_summary}</div>
                  <div className="text-xs text-zinc-600 bg-sky-50/70 border border-sky-200/80 rounded p-2.5 whitespace-pre-line">
                    <span className="font-semibold text-sky-900 block mb-1">Câu gợi ý gửi khách (kèm link UTM):</span>
                    {opp.suggested_reply}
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
                      Test khách bấm từ Radar vào Bot
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => copyText(`r_${opp.id}`, opp.suggested_reply)}>
                      <Copy className="w-3.5 h-3.5" />
                      {copiedId === `r_${opp.id}` ? 'Đã copy!' : 'Copy câu mời'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* LUỒNG 3: KHÁCH ĐANG PHÂN VÂN -> CHĂM SÓC & GIỚI THIỆU DỊCH VỤ */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <Badge variant="warning">Luồng 3 — Retention & Retarget</Badge>
                <span className="text-xs text-zinc-500">Tự động dừng nếu khách đã chốt, /stop hoặc Nhân viên đang chat 1-1</span>
              </div>
              <CardTitle className="text-base flex items-center gap-2">
                <Megaphone className="w-4 h-4" />
                Khách đang phân vân → Bám đuổi +30p / +24h / +72h & Giới thiệu dịch vụ
              </CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Card 3A: Bám đuổi phiên hỏi dở */}
          <div className="lg:col-span-2 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Danh sách khách đang phân vân ({hesitatingLeads.length})
            </div>
            {hesitatingLeads.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">
                Hiện chưa có khách đang phân vân ở thương hiệu này. Hãy vào Tab Chat tạo khách xem báo giá rồi chưa chốt để thử Luồng 3!
              </div>
            ) : (
              <div className="space-y-2.5">
                {hesitatingLeads.map((lead) => {
                  let draft = {};
                  try {
                    draft = JSON.parse(lead.draft_json || '{}');
                  } catch {
                    draft = {};
                  }
                  const checked = selectedLeadIds.includes(lead.lead_id);
                  const isStaffOwned = lead.chat_mode !== 'BOT_AUTO';
                  const pMeta = PLATFORM_META[lead.platform] || PLATFORM_META.telegram;
                  return (
                    <div key={lead.lead_id} className="rounded-lg border border-zinc-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 rounded border-zinc-300"
                          checked={checked}
                          disabled={isStaffOwned || lead.opted_out === 1}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedLeadIds((prev) => [...prev, lead.lead_id]);
                            else setSelectedLeadIds((prev) => prev.filter((x) => x !== lead.lead_id));
                          }}
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sm text-zinc-950">{lead.full_name}</span>
                            <Badge variant={pMeta.badgeVariant}>{pMeta.name}</Badge>
                            {lead.is_simulated === 0 && <Badge variant="success">TELEGRAM THẬT</Badge>}
                            {isStaffOwned && <Badge variant="info">Đang có Nhân viên 1-1</Badge>}
                            {lead.opted_out === 1 && <Badge variant="danger">Đã /stop</Badge>}
                          </div>
                          <div className="text-xs text-zinc-600 mt-1">
                            Đang phân vân: <strong className="font-mono">{draft.skuCode || 'Chưa chọn SKU'}</strong>
                            {draft.checkInDate ? ` • Ngày ${draft.checkInDate}` : ''}
                            {' • '}Đã nhắc: <strong>{lead.nurture_step} lần</strong>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {['+30p', '+24h', '+72h'].map((step) => (
                          <Button
                            key={step}
                            size="sm"
                            variant="outline"
                            disabled={isStaffOwned || lead.opted_out === 1 || nurtureBusy === `${lead.lead_id}:${step}`}
                            onClick={() => handleFastForwardNurture(lead.lead_id, step)}
                          >
                            <FastForward className="w-3 h-3" />
                            Tua {step}
                          </Button>
                        ))}
                        <Button size="sm" variant="secondary" onClick={() => onOpenLeadThread(lead.lead_id)}>
                          Xem chat
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 3B: Bắn chiến dịch giới thiệu gói dịch vụ */}
          <div className="space-y-4">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3">
              <div className="text-sm font-semibold text-zinc-950">Chiến dịch giới thiệu gói dịch vụ</div>
              <p className="text-xs text-zinc-600">
                Chọn 1 gói ưu đãi/combo phù hợp từ Catalog và gửi tới {selectedLeadIds.length} khách đang phân vân đã tick (kèm link <code>utm_medium=retarget_nurture</code>).
              </p>
              <div>
                <label className="block text-xs font-medium text-zinc-600 mb-1">Gói dịch vụ / SKU giới thiệu</label>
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
                  ? 'Đang gửi chiến dịch...'
                  : `Gửi giới thiệu cho ${selectedLeadIds.length} khách`}
              </Button>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
              <div className="text-xs font-semibold text-zinc-700">Nhật ký chăm sóc gần đây</div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {nurtureLogs.length === 0 ? (
                  <div className="text-xs text-zinc-400">Chưa có tin nhắn chăm sóc nào được bắn.</div>
                ) : (
                  nurtureLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="rounded border border-zinc-100 bg-zinc-50 p-2 text-xs">
                      <div className="flex justify-between text-[11px] text-zinc-500 mb-1">
                        <span className="font-semibold text-zinc-800">{log.trigger_type}</span>
                        <span>{log.created_at}</span>
                      </div>
                      <div className="text-zinc-700 line-clamp-2">{renderRichText(log.message_text)}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
