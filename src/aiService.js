import crypto from 'node:crypto';
import { db, normalizeRepId } from './db.js';
import {
  addDaysIso,
  formatPriceCompact,
  formatVnd,
  getBrand,
  getSku,
  getTodayVnIso,
  getUpcomingFridayIso
} from './catalogData.js';

function getLlmProvider() {
  if (process.env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (process.env.OPENAI_API_KEY?.trim()) return 'openai';
  return null;
}

async function callOptionalLlm(systemPrompt, userPrompt) {
  const provider = getLlmProvider();
  if (!provider) return null;

  try {
    if (provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY.trim();
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 700 }
          })
        }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim();
      return text || null;
    }

    if (provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY.trim();
      const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 700,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      return text || null;
    }
  } catch (err) {
    console.warn('[aiService] LLM fallback activated:', err.message);
  }
  return null;
}

function buildCatalogGuardPrompt(brand) {
  const rows = brand.skus
    .map((s) => `- ${s.code} | ${s.name} | Giá niêm yết: ${formatVnd(s.price)} / ${s.unit} | Kho: ${s.stock} | Max khách: ${s.maxGuests || '-'}`)
    .join('\n');
  return (
    `Bạn là trợ lý tư vấn của ${brand.name} (${brand.industry} — ${brand.tagline}).\n` +
    `Địa chỉ: ${brand.address || brand.location || 'TP.HCM'} • Hotline: ${brand.hotline || '1900 8868'}.\n` +
    `Chính sách: ${brand.policies}.\n` +
    `Thông tin FAQ bổ sung: ${brand.faqNotes || brand.policies}.\n` +
    `QUY TẮC CỨNG: Chỉ được dùng đúng tên SKU và đúng mức giá niêm yết dưới đây, tuyệt đối KHÔNG tự bịa giá khác hay khuyến mãi không có trong Catalog:\n${rows}`
  );
}

export function extractBudgetVnd(text = '') {
  const lower = String(text).toLowerCase();

  const tyMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:tỷ|ty)\b/);
  if (tyMatch) {
    return Math.round(Number(tyMatch[1].replace(',', '.')) * 1_000_000_000);
  }

  const trShort = lower.match(/(\d+)\s*tr\s*(\d{1,2})\b/);
  if (trShort) {
    const frac = trShort[2].length === 1 ? Number(trShort[2]) / 10 : Number(trShort[2]) / 100;
    return Math.round((Number(trShort[1]) + frac) * 1_000_000);
  }

  const trMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|m)\b/);
  if (trMatch) {
    return Math.round(Number(trMatch[1].replace(',', '.')) * 1_000_000);
  }

  const kMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*k\b/);
  if (kMatch) {
    return Math.round(Number(kMatch[1].replace(',', '.')) * 1_000);
  }

  return 0;
}

export function extractGuestsCount(text = '') {
  const lower = String(text).toLowerCase();
  const m = lower.match(/(\d+)\s*(?:khách|người lớn|người|pax|nhân sự|bạn|ng)\b/);
  if (m) return Math.min(20, Math.max(1, Number(m[1])));
  if (/gia đình|vợ chồng.*con|nhóm/.test(lower)) return 4;
  if (/cặp đôi|2 đứa|vợ chồng|honeymoon|kỷ niệm/.test(lower)) return 2;
  return 0;
}

export function matchBestSkusForText(brand, text = '', budgetVnd = 0, guestsCount = 0) {
  const lower = String(text).toLowerCase();
  const candidates = brand.skus.filter((s) => !s.isAddon);

  const explicit = candidates.find((s) => lower.includes(s.code.toLowerCase()));
  if (explicit) return [explicit];

  const scored = candidates.map((s) => {
    let score = 0;
    const nameTokens = s.name.toLowerCase().split(/[\s—\-()]+/).filter((w) => w.length >= 2);
    for (const tok of nameTokens) {
      if (lower.includes(tok)) score += 15;
    }
    if (s.district && lower.includes(s.district.toLowerCase())) score += 25;
    if (/gia đình|4 người|trẻ nhỏ/.test(lower) && (s.maxGuests || 0) >= 4) score += 20;
    if (/kỷ niệm|honeymoon|lãng mạn|cặp đôi/.test(lower) && (s.isPackage || /romantic|honeymoon/i.test(s.name))) score += 25;
    if (/văn phòng|office|startup|công ty|team/.test(lower) && /office|building/i.test(s.name)) score += 25;
    if (/shop|mặt bằng|showroom|cửa hàng/.test(lower) && /shopfront|building/i.test(s.name)) score += 25;
    if (/vai gáy|cổ vai|45 phút|nhanh/.test(lower) && /head|shoulder/i.test(s.name)) score += 25;
    if (/massage|thư giãn|tinh dầu/.test(lower) && /aromatherapy|body/i.test(s.name)) score += 20;
    if (/mặt|da|facial/.test(lower) && /facial/i.test(s.name)) score += 20;

    if (guestsCount > 0 && s.maxGuests && s.maxGuests < guestsCount) {
      score -= 40;
    }
    if (budgetVnd > 0) {
      const diffRatio = Math.abs(s.price - budgetVnd) / Math.max(1, budgetVnd);
      if (s.price <= budgetVnd * 1.15) score += 20;
      score += Math.max(0, 20 - Math.round(diffRatio * 20));
    }
    return { sku: s, score };
  });

  scored.sort((a, b) => b.score - a.score || a.sku.price - b.sku.price);
  return scored.map((x) => x.sku);
}

export async function generatePromoPost({
  repId = 'main',
  brandId,
  skuCode,
  utmSource = 'facebook_ads',
  utmCampaign = 'promo_campaign',
  platformTarget = 'Facebook / Telegram Channel',
  baseUrl = 'http://localhost:3456'
}) {
  const cleanRep = normalizeRepId(repId);
  const brand = getBrand(brandId);
  const sku = getSku(brand.id, skuCode) || brand.skus[0];
  const clickId = `cid_p_${crypto.randomBytes(3).toString('hex')}`;
  const cleanSource = String(utmSource || 'facebook_ads').trim();
  const cleanCampaign = String(utmCampaign || `${brand.id}_${sku.code.toLowerCase()}`).trim();
  const utmUrl = `${baseUrl}/go?cid=${clickId}&rep=${cleanRep}&brand=${brand.id}&sku=${sku.code}&flow=inbound&utm_source=${encodeURIComponent(cleanSource)}&utm_medium=ai_social_post&utm_campaign=${encodeURIComponent(cleanCampaign)}`;

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, rep_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content, intent_context_json
    ) VALUES (?, ?, ?, ?, 'inbound', 'telegram', ?, 'ai_social_post', ?, ?, ?)
  `).run(
    clickId,
    cleanRep,
    brand.id,
    sku.code,
    cleanSource,
    cleanCampaign,
    `sku_${sku.code}`,
    JSON.stringify({ skuCode: sku.code })
  );

  const systemPrompt = buildCatalogGuardPrompt(brand);
  const userPrompt =
    `Viết 1 bài đăng quảng bá ngắn gọn (tối đa 4 câu, có emoji tinh tế) cho mã ${sku.code} — ${sku.name} (${formatVnd(sku.price)} / ${sku.unit}, mô tả: ${sku.desc || brand.tagline}). ` +
    `Trả về JSON dạng {"headline":"...","body":"..."} bằng tiếng Việt, KHÔNG chèn URL vì hệ thống tự gắn link UTM.`;

  let headline = `${sku.name} (${sku.code}) — ${formatVnd(sku.price)} / ${sku.unit} tại ${brand.shortName}`;
  let bodyText =
    `✨ ${sku.desc || brand.tagline}\n` +
    `• Mã dịch vụ: ${sku.code} — ${sku.name}\n` +
    `• Giá niêm yết chuẩn: ${formatVnd(sku.price)} / ${sku.unit} (${brand.policies})\n` +
    `👉 Bấm link bên dưới để kiểm tra lịch trống thực tế & ${brand.actionLabel.toLowerCase()} ngay trên Telegram:`;

  const llmRaw = await callOptionalLlm(systemPrompt, userPrompt);
  if (llmRaw) {
    const jsonMatch = llmRaw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.headline && parsed.body) {
          headline = String(parsed.headline).slice(0, 180);
          bodyText = `${String(parsed.body).trim()}\n📌 Niêm yết chuẩn Catalog: ${sku.code} — ${formatVnd(sku.price)} / ${sku.unit}`;
        }
      } catch {}
    }
  }

  const info = db.prepare(`
    INSERT INTO promo_posts (
      rep_id, brand_id, sku_code, platform_target, headline, body_text,
      utm_source, utm_campaign, click_id, utm_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(cleanRep, brand.id, sku.code, platformTarget, headline, bodyText, cleanSource, cleanCampaign, clickId, utmUrl);

  const created = db.prepare('SELECT * FROM promo_posts WHERE id = ?').get(info.lastInsertRowid);
  return { post: created, usedLlm: Boolean(llmRaw) };
}

export async function analyzeRadarPost({
  repId = 'main',
  brandId,
  groupName = 'Cộng đồng Khách hàng Telegram',
  authorName = 'Khách hàng',
  authorHandle = '',
  messageText = '',
  baseUrl = 'http://localhost:3456'
}) {
  const cleanRep = normalizeRepId(repId);
  const brand = getBrand(brandId);
  const budgetHint = extractBudgetVnd(messageText);
  const guestsHint = extractGuestsCount(messageText) || 2;
  const matched = matchBestSkusForText(brand, messageText, budgetHint, guestsHint)[0] || brand.skus[0];

  const today = getTodayVnIso();
  const isWeekendMention = /cuối tuần|thứ 6|thứ 7|chủ nhật|t6|t7|weekend/i.test(messageText);
  const datesHint = isWeekendMention
    ? `${getUpcomingFridayIso(today)} → ${addDaysIso(getUpcomingFridayIso(today), 2)}`
    : `${addDaysIso(today, 1)} → ${addDaysIso(today, 2)}`;

  const intentSummary =
    `Khách ${authorName} hỏi trong "${groupName}"` +
    (guestsHint ? ` (${guestsHint} khách)` : '') +
    (budgetHint > 0 ? `, ngân sách ~${formatPriceCompact(budgetHint)}` : '') +
    ` → Gợi ý khớp ${matched.code} ${matched.name} (${formatVnd(matched.price)}).`;

  const clickId = `cid_r_${crypto.randomBytes(3).toString('hex')}`;
  const utmUrl = `${baseUrl}/go?cid=${clickId}&rep=${cleanRep}&brand=${brand.id}&sku=${matched.code}&flow=radar&utm_source=telegram_radar&utm_medium=community_reply&utm_campaign=radar_${brand.id}`;

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, rep_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content, intent_context_json
    ) VALUES (?, ?, ?, ?, 'radar', 'telegram', 'telegram_radar', 'community_reply', ?, ?, ?)
  `).run(
    clickId,
    cleanRep,
    brand.id,
    matched.code,
    `radar_${brand.id}`,
    groupName,
    JSON.stringify({
      summary: intentSummary,
      matchedSku: matched.code,
      budgetHint,
      datesHint,
      guestsHint,
      groupName,
      originalMessage: messageText.slice(0, 260)
    })
  );

  let replyBody =
    `Chào ${authorName}, bên ${brand.shortName} (${brand.address || brand.location}) đang có **${matched.code} — ${matched.name}** giá chuẩn **${formatVnd(matched.price)}/${matched.unit}** rất hợp nhu cầu mình ạ. ` +
    `Anh/chị bấm link riêng này để kiểm tra lịch trống thực tế & giữ chỗ nhé:\n👉 ${utmUrl}`;

  const llmText = await callOptionalLlm(
    buildCatalogGuardPrompt(brand),
    `Khách "${authorName}" hỏi trong group "${groupName}": "${messageText}".\n` +
      `Hãy viết 2 câu trả lời tự nhiên, không spam, gợi ý đúng mã ${matched.code} (${matched.name}, giá ${formatVnd(matched.price)}/${matched.unit}) và mời bấm link kiểm tra lịch trống (không tự bịa link).`
  );
  if (llmText) {
    replyBody = `${llmText}\n👉 ${utmUrl}`;
  }

  const info = db.prepare(`
    INSERT INTO radar_opportunities (
      rep_id, brand_id, platform, group_name, group_handle, author_name, author_handle,
      message_text, detected_sku, budget_hint, dates_hint, guests_hint,
      intent_summary, suggested_reply, click_id, utm_url, status
    ) VALUES (?, ?, 'telegram', ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW')
  `).run(
    cleanRep,
    brand.id,
    groupName,
    authorName,
    authorHandle,
    messageText,
    matched.code,
    budgetHint,
    datesHint,
    guestsHint,
    intentSummary,
    replyBody,
    clickId,
    utmUrl
  );

  return {
    opportunity: db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(info.lastInsertRowid),
    matchedSku: matched,
    usedLlm: Boolean(llmText)
  };
}

export async function consultBudgetAndIntent({ brand, userText, draft = {}, history = [] }) {
  const lower = String(userText || '').toLowerCase();

  // Strictly match explicit handoff intents (never match "nhân viên văn phòng" or "hợp đồng thuê tối thiểu bao lâu")
  const handoffRequested =
    /(?:gặp|nói chuyện|chuyển|kết nối|nhờ|gọi|xin gặp)\s*(?:nhân viên|lễ tân|chuyên viên|sale|người thật|quản lý)|tư vấn trực tiếp|chat\s*1-?1|talk to (?:human|staff)|xuất\s*(?:hoá|hóa)\s*đơn\s*(?:vat|đỏ)|chiết khấu đoàn/i.test(lower);

  const optOutRequested =
    /^\/stop\b|đừng nhắn nữa|ngừng nhắn|tắt thông báo|huỷ nhận tin|hủy nhận tin/i.test(lower);

  const cancelRequested =
    !optOutRequested &&
    (/(?:^|\s)(?:huỷ|hủy|cancel)\s*(?:đặt|phòng|lịch|đơn|booking)/i.test(lower) ||
      /^(?:huỷ|hủy|cancel)(?:\s+giúp|\s+nhé|\s+luôn)?$/i.test(lower.trim()));

  const rescheduleRequested =
    /(?:dời lịch|đổi lịch|đổi ngày|dời ngày|chuyển ngày|reschedule)/i.test(lower);

  const confirmRequested =
    /^(?:ok|oke|okay|ừ|dạ|vâng|chốt|đặt|đồng ý|confirm|giữ giúp|giữ phòng|đặt luôn)(?:\s+.*)?$/i.test(lower.trim()) &&
    /(?:chốt|đặt|giữ|xác nhận|đồng ý|ok|oke|confirm)/i.test(lower);

  const budgetVnd = extractBudgetVnd(userText);
  const guestsCount = extractGuestsCount(userText);
  const matchedSkus = matchBestSkusForText(brand, userText, budgetVnd, guestsCount || draft.guestsCount || 0).slice(0, 3);

  const isFaqQuestion = /(địa chỉ|ở đâu|chỗ nào|đậu xe|đỗ xe|ô tô|xe hơi|trẻ em|check-?in|check-?out|mấy giờ|hợp đồng|đặt cọc|vat|hotline|số điện thoại|sdt)/i.test(lower);

  let aiText = '';
  if (!handoffRequested && !optOutRequested && !cancelRequested && !rescheduleRequested) {
    const top = matchedSkus[0] || brand.skus[0];
    const histText = history
      .slice(-4)
      .map((m) => `${m.sender_role === 'customer' ? 'Khách' : 'Bot'}: ${m.text}`)
      .join('\n');

    const llmReply = await callOptionalLlm(
      buildCatalogGuardPrompt(brand),
      `Lịch sử gần nhất:\n${histText || '(Mới bắt đầu)'}\n\n` +
        `Khách vừa nhắn: "${userText}".\n` +
        (isFaqQuestion
          ? `Hãy trả lời chính xác câu hỏi thông tin/chính sách/địa chỉ của khách từ dữ liệu đã cung cấp (<= 3 câu), sau đó mời chọn dịch vụ nếu cần.`
          : `Gợi ý tối đa 2 lựa chọn phù hợp nhất (ưu tiên ${top.code} - ${top.name} giá ${formatVnd(top.price)}/${top.unit}) và hỏi tiếp ngày/giờ để kiểm tra kho trống. Trả lời ngắn gọn <= 3 câu.`)
    );

    if (llmReply) {
      aiText = llmReply;
    } else if (isFaqQuestion) {
      aiText =
        `📍 **Thông tin ${brand.name}:**\n` +
        `• Địa chỉ: **${brand.address || brand.location}** (Hotline: ${brand.hotline || '1900 8868'})\n` +
        `• Chính sách: ${brand.policies}\n` +
        `• Ghi chú: ${brand.faqNotes || 'Hỗ trợ đặt lịch & giữ chỗ trực tiếp ngay tại đây.'}\n\n` +
        `Anh/chị có thể chọn dịch vụ bên dưới để kiểm tra lịch trống ngay:`;
    } else {
      const lines = matchedSkus.slice(0, 2).map(
        (s) => `• **${s.code} — ${s.name}**: **${formatVnd(s.price)}** / ${s.unit} (tối đa ${s.maxGuests || 4} khách)`
      );
      aiText =
        (budgetVnd > 0
          ? `Với ngân sách khoảng **${formatPriceCompact(budgetVnd)}**, ${brand.shortName} gợi ý lựa chọn phù hợp nhất:\n`
          : `Dạ ${brand.shortName} gợi ý nhanh theo nhu cầu của anh/chị:\n`) +
        lines.join('\n') +
        `\nAnh/chị chọn mã bên dưới để kiểm tra lịch trống thực tế nhé:`;
    }
  }

  return {
    handoffRequested,
    optOutRequested,
    cancelRequested,
    rescheduleRequested,
    confirmRequested,
    budgetVnd,
    guestsCount,
    matchedSkus,
    aiText
  };
}

export function buildNurtureCopy({ brand, lead, stepKey = '+30p', offerSkuCode = '', baseUrl = 'http://localhost:3456' }) {
  let draft = {};
  try {
    draft = JSON.parse(lead.draft_json || '{}');
  } catch {
    draft = {};
  }

  const targetSku = getSku(brand.id, offerSkuCode || draft.skuCode) || brand.skus[0];
  const dateLabel = draft.checkInDate
    ? draft.checkOutDate
      ? `${formatDateShortVi(draft.checkInDate)} → ${formatDateShortVi(draft.checkOutDate)}`
      : `${formatDateShortVi(draft.checkInDate)}${draft.timeSlot ? ` • ${draft.timeSlot}` : ''}`
    : 'khung ngày sắp tới';

  const clickId = `cid_n_${crypto.randomBytes(3).toString('hex')}`;
  const cleanRep = normalizeRepId(lead.rep_id || 'main');
  const utmUrl = `${baseUrl}/go?cid=${clickId}&rep=${cleanRep}&brand=${brand.id}&sku=${targetSku.code}&flow=nurture&utm_source=bot_nurture&utm_medium=retarget_nurture&utm_campaign=followup_${stepKey.replace(/[^a-z0-9]/gi, '')}`;

  let text = '';
  if (offerSkuCode) {
    text =
      `🎁 **Gợi ý ưu đãi dành riêng cho ${lead.full_name} tại ${brand.shortName}**\n` +
      `Vì anh/chị đang quan tâm dịch vụ của bên em, xin giới thiệu gói **${targetSku.code} — ${targetSku.name}** (${formatVnd(targetSku.price)} / ${targetSku.unit}): ${targetSku.desc || brand.policies}.\n` +
      `Bấm nút bên dưới để kiểm tra lịch trống & giữ suất ngay (gắn mã theo dõi UTM riêng).`;
  } else if (stepKey === '+30p') {
    text =
      `👋 Chào ${lead.full_name}, em nhắc nhẹ là hạng **${targetSku.code} — ${targetSku.name}** cho lịch **${dateLabel}** vẫn đang còn chỗ trống.\n` +
      `Giá niêm yết **${formatVnd(targetSku.price)}/${targetSku.unit}**. Anh/chị cần em chốt giữ chỗ luôn hay đổi sang ngày khác không ạ?`;
  } else if (stepKey === '+24h') {
    text =
      `⏰ **Cập nhật tồn kho từ ${brand.shortName}**\n` +
      `Lịch **${dateLabel}** cho **${targetSku.code} — ${targetSku.name}** sắp hết suất đẹp. Anh/chị bấm giữ chỗ 1 chạm bên dưới hoặc nhắn em nếu cần chuyên viên tư vấn thêm nhé!`;
  } else {
    text =
      `✨ **Ưu đãi chăm sóc lại (+72h) — ${brand.shortName}**\n` +
      `Nếu kế hoạch cho **${dateLabel}** đã thay đổi, anh/chị có thể chọn lại ngày khác cho **${targetSku.code} — ${targetSku.name}** hoặc nhắn "Huỷ nhận tin" / /stop nếu chưa có nhu cầu ạ.`;
  }

  return {
    sku: targetSku,
    clickId,
    utmUrl,
    text,
    buttons: [
      { label: `✅ Giữ ngay ${targetSku.code}`, data: `cb@${brand.id}:pick_sku:${targetSku.code}` },
      { label: '📅 Chọn ngày / giờ khác', data: `cb@${brand.id}:pick_sku:${targetSku.code}` },
      { label: '👩‍💼 Gặp nhân viên 1-1', data: `cb@${brand.id}:handoff` },
      { label: '🔕 Dừng nhận tin', data: `cb@${brand.id}:opt_out` }
    ]
  };
}

function isBlockedHost(hostname = '') {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h === 'host.docker.internal' ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

async function fetchSafeWebsiteText(websiteUrl) {
  if (!websiteUrl) return '';
  try {
    const parsed = new URL(websiteUrl.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (isBlockedHost(parsed.hostname)) return '';
    const res = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'BusynezzPitchBot/1.0' }
    });
    if (!res.ok) return '';
    const html = await res.text();
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 6000);
  } catch {
    return '';
  }
}

function parseMenuLinesFallback(rawText, archetype) {
  const lines = String(rawText || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);
  const defaultUnit = archetype === 'ROOM_NIGHT' ? 'đêm' : archetype === 'TIME_SLOT' ? 'buổi' : 'lịch hẹn';
  const skus = [];
  for (const line of lines.slice(0, 6)) {
    const price = extractBudgetVnd(line) || (() => {
      const numMatch = line.replace(/[.,]/g, '').match(/\b(\d{5,11})\b/);
      return numMatch ? Number(numMatch[1]) : 950000;
    })();
    const name = line
      .replace(/[-:|–]\s*[\d.,]+\s*(?:₫|đ|vnd|tr|triệu|tỷ|k).*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || `Gói dịch vụ ${skus.length + 1}`;
    skus.push({
      code: `CS0${skus.length + 1}`,
      name,
      price: Math.max(50000, Math.round(price)),
      unit: defaultUnit,
      stock: 4,
      maxGuests: 4,
      desc: `${name} — đặt lịch & kiểm tra tồn kho tự động.`
    });
  }
  return skus;
}

export async function extractCustomBrandFromInput({
  repId = 'main',
  brandName = '',
  industryArchetype = 'ROOM_NIGHT',
  address = '',
  hotline = '',
  rawTextOrMenu = '',
  websiteUrl = ''
}) {
  const cleanName = String(brandName || '').trim() || 'Thương Hiệu Khách Hàng Demo';
  const archetypeAliases = {
    SERVICE_SLOT: 'TIME_SLOT',
    VIEWING_APPT: 'VIEWING_APPOINTMENT'
  };
  const normalizedInputArchetype = archetypeAliases[industryArchetype] || industryArchetype;
  const archetype = ['ROOM_NIGHT', 'TIME_SLOT', 'VIEWING_APPOINTMENT'].includes(normalizedInputArchetype)
    ? normalizedInputArchetype
    : 'ROOM_NIGHT';
  const siteText = await fetchSafeWebsiteText(websiteUrl);
  const combinedSource = [rawTextOrMenu, siteText].filter(Boolean).join('\n\n').slice(0, 7000);

  const industryLabelMap = {
    ROOM_NIGHT: 'Khách sạn / Resort / Villa',
    TIME_SLOT: 'Spa / Clinic / Salon',
    VIEWING_APPOINTMENT: 'Bất động sản / Dịch vụ tư vấn'
  };
  const actionLabelMap = {
    ROOM_NIGHT: 'Đặt phòng',
    TIME_SLOT: 'Đặt lịch hẹn',
    VIEWING_APPOINTMENT: 'Đặt lịch xem'
  };

  let extracted = null;
  if (combinedSource) {
    const llmOut = await callOptionalLlm(
      'Bạn là chuyên gia trích xuất bảng giá dịch vụ doanh nghiệp Việt Nam. Trả về đúng JSON hợp lệ, không markdown.',
      `Tạo hồ sơ demo cho thương hiệu "${cleanName}" (loại hình: ${archetype}, địa chỉ gợi ý: "${address}", hotline: "${hotline}").\n` +
        `Dữ liệu thô từ khách hàng:\n${combinedSource}\n\n` +
        `Trả về JSON:\n` +
        `{"tagline":"...","location":"...","address":"...","policies":"...","faqNotes":"...","skus":[{"code":"SP01","name":"...","price":1200000,"unit":"đêm","stock":4,"maxGuests":2,"desc":"..."}]}` +
        `\nYêu cầu: 3–5 SKU, price là số nguyên VND hợp lý (>= 100000), không bịa URL.`
    );
    if (llmOut) {
      const m = llmOut.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          if (Array.isArray(parsed.skus) && parsed.skus.length > 0) extracted = parsed;
        } catch {}
      }
    }
  }

  let skus = [];
  if (extracted?.skus?.length) {
    skus = extracted.skus.slice(0, 6).map((s, idx) => ({
      code: String(s.code || `CS0${idx + 1}`).replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8) || `CS0${idx + 1}`,
      name: String(s.name || `Dịch vụ ${idx + 1}`).slice(0, 80),
      price: Math.max(50000, Math.round(Number(s.price || 1000000))),
      unit: String(s.unit || (archetype === 'ROOM_NIGHT' ? 'đêm' : 'buổi')).slice(0, 30),
      stock: Math.min(20, Math.max(1, Math.round(Number(s.stock || 4)))),
      maxGuests: Math.min(12, Math.max(1, Math.round(Number(s.maxGuests || 2)))),
      desc: String(s.desc || `${cleanName} — dịch vụ tiêu chuẩn`).slice(0, 180)
    }));
  } else {
    skus = parseMenuLinesFallback(rawTextOrMenu, archetype);
  }

  if (skus.length === 0) {
    const defaultPrice = archetype === 'ROOM_NIGHT' ? 1500000 : archetype === 'TIME_SLOT' ? 690000 : 4500000000;
    const defaultUnit = archetype === 'ROOM_NIGHT' ? 'đêm' : archetype === 'TIME_SLOT' ? '60 phút' : 'lịch xem';
    skus = [
      { code: 'CS01', name: `${cleanName} — Gói Tiêu chuẩn`, price: defaultPrice, unit: defaultUnit, stock: 5, maxGuests: 2, desc: 'Gói phổ biến nhất cho khách mới trải nghiệm.' },
      { code: 'CS02', name: `${cleanName} — Gói Cao cấp`, price: Math.round(defaultPrice * 1.45), unit: defaultUnit, stock: 3, maxGuests: 4, desc: 'Không gian ưu tiên & đầy đủ tiện ích đi kèm.' },
      { code: 'CS03', name: `${cleanName} — Gói VIP Trọn gói`, price: Math.round(defaultPrice * 2), unit: defaultUnit, stock: 2, maxGuests: 4, desc: 'Trải nghiệm trọn gói riêng tư kèm ưu đãi đặc biệt.' }
    ];
  }

  const id = `c_${crypto.randomBytes(3).toString('hex')}`;
  const archetypeLabelMap = {
    ROOM_NIGHT: 'Lưu trú theo đêm',
    TIME_SLOT: 'Lịch dịch vụ theo giờ',
    VIEWING_APPOINTMENT: 'Lịch hẹn thực tế'
  };
  const resolvedTagline = extracted?.tagline || `${industryLabelMap[archetype]} tại ${address || 'TP.HCM'}`;
  return {
    id,
    isCustom: true,
    repId: normalizeRepId(repId),
    order: 99,
    industry: `Custom — ${industryLabelMap[archetype]}`,
    industryLabel: industryLabelMap[archetype],
    archetypeLabel: archetypeLabelMap[archetype],
    coverImage: '',
    shortName: cleanName.slice(0, 30),
    name: cleanName,
    tagline: resolvedTagline,
    description: resolvedTagline,
    location: extracted?.location || address || 'TP.HCM',
    address: address || extracted?.address || 'Trung tâm TP.HCM',
    hotline: hotline || '0909 886 868',
    faqNotes: extracted?.faqNotes || 'Hỗ trợ giữ lịch tự động, xác nhận QR & chuyển nhân viên 1-1 khi cần.',
    target: 'Khách hàng thực tế của thương hiệu đối tác',
    archetype,
    defaultConfirmMode: archetype === 'VIEWING_APPOINTMENT' ? 'STAFF_APPROVAL' : 'AUTO_INVENTORY',
    defaultRequireDeposit: archetype === 'VIEWING_APPOINTMENT' ? 0 : 1,
    defaultDepositPercent: 30,
    defaultDepositFixedVnd: archetype === 'TIME_SLOT' ? 100000 : 0,
    weekendSurchargeRate: archetype === 'ROOM_NIGHT' ? 0.15 : 0,
    slots: archetype === 'ROOM_NIGHT' ? undefined : ['09:30', '11:00', '14:00', '16:00', '18:00'],
    policies: extracted?.policies || 'Xác nhận lịch nhanh qua Telegram • Bảo đảm đúng giá niêm yết • Hỗ trợ dời lịch linh hoạt',
    actionLabel: actionLabelMap[archetype],
    unitLabel: archetype === 'ROOM_NIGHT' ? 'đêm' : 'lịch',
    accentColor: 'zinc',
    skus,
    usedLlm: Boolean(extracted)
  };
}
