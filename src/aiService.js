import crypto from 'node:crypto';
import { db } from './db.js';
import {
  addDaysIso,
  formatDateShortVi,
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
      const model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(6500),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 600 }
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
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 450,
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
    `Chính sách: ${brand.policies}.\n` +
    `QUY TẮC CỨNG: Chỉ được dùng đúng tên SKU và đúng mức giá niêm yết dưới đây, tuyệt đối KHÔNG tự bịa giá khác hay khuyến mãi không có trong Catalog:\n${rows}`
  );
}

export function extractBudgetVnd(text = '') {
  const lower = String(text).toLowerCase();

  // e.g. "5 tỷ", "5,1 tỷ", "8.9 ty"
  const tyMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:tỷ|ty)\b/);
  if (tyMatch) {
    return Math.round(Number(tyMatch[1].replace(',', '.')) * 1_000_000_000);
  }

  // e.g. "1tr7", "1tr5"
  const trShort = lower.match(/(\d+)\s*tr\s*(\d{1,2})\b/);
  if (trShort) {
    const frac = trShort[2].length === 1 ? Number(trShort[2]) / 10 : Number(trShort[2]) / 100;
    return Math.round((Number(trShort[1]) + frac) * 1_000_000);
  }

  // e.g. "1.7tr", "1,5 triệu", "32 tr"
  const trMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|m)\b/);
  if (trMatch) {
    return Math.round(Number(trMatch[1].replace(',', '.')) * 1_000_000);
  }

  // e.g. "590k", "1200k"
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

  // Explicit SKU code match (HT001, RS002...)
  const explicit = candidates.find((s) => lower.includes(s.code.toLowerCase()));
  if (explicit) return [explicit];

  // Keyword scoring + budget proximity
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
  brandId,
  skuCode,
  utmSource = 'facebook_ads',
  utmCampaign = 'promo_campaign',
  platformTarget = 'Facebook / Telegram Channel',
  baseUrl = 'http://localhost:3456'
}) {
  const brand = getBrand(brandId);
  const sku = getSku(brand.id, skuCode) || brand.skus[0];
  const clickId = `cid_p_${crypto.randomBytes(3).toString('hex')}`;
  const cleanSource = String(utmSource || 'facebook_ads').trim();
  const cleanCampaign = String(utmCampaign || `${brand.id}_${sku.code.toLowerCase()}`).trim();
  const utmUrl = `${baseUrl}/go?cid=${clickId}&brand=${brand.id}&sku=${sku.code}&flow=inbound&utm_source=${encodeURIComponent(cleanSource)}&utm_medium=ai_social_post&utm_campaign=${encodeURIComponent(cleanCampaign)}`;

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content, intent_context_json
    ) VALUES (?, ?, ?, 'inbound', 'telegram', ?, 'ai_social_post', ?, ?, ?)
  `).run(
    clickId,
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
          // Enforce authoritative price block to guarantee priceHold
          bodyText = `${String(parsed.body).trim()}\n📌 Niêm yết chuẩn Catalog: ${sku.code} — ${formatVnd(sku.price)} / ${sku.unit}`;
        }
      } catch {
        // Keep deterministic template if JSON parse fails
      }
    }
  }

  const info = db.prepare(`
    INSERT INTO promo_posts (
      brand_id, sku_code, platform_target, headline, body_text,
      utm_source, utm_campaign, click_id, utm_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(brand.id, sku.code, platformTarget, headline, bodyText, cleanSource, cleanCampaign, clickId, utmUrl);

  const created = db.prepare('SELECT * FROM promo_posts WHERE id = ?').get(info.lastInsertRowid);
  return { post: created, usedLlm: Boolean(llmRaw) };
}

export async function analyzeRadarPost({
  brandId,
  groupName = 'Cộng đồng Khách hàng Telegram',
  authorName = 'Khách hàng',
  authorHandle = '',
  messageText = '',
  baseUrl = 'http://localhost:3456'
}) {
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
  const utmUrl = `${baseUrl}/go?cid=${clickId}&brand=${brand.id}&sku=${matched.code}&flow=radar&utm_source=telegram_radar&utm_medium=community_reply&utm_campaign=radar_${brand.id}`;

  db.prepare(`
    INSERT INTO utm_clicks (
      click_id, brand_id, sku_code, flow_type, platform,
      utm_source, utm_medium, utm_campaign, utm_content, intent_context_json
    ) VALUES (?, ?, ?, 'radar', 'telegram', 'telegram_radar', 'community_reply', ?, ?, ?)
  `).run(
    clickId,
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
    `Chào ${authorName}, bên ${brand.shortName} (${brand.location}) đang có **${matched.code} — ${matched.name}** giá chuẩn **${formatVnd(matched.price)}/${matched.unit}** rất hợp nhu cầu mình ạ. ` +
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
      brand_id, platform, group_name, group_handle, author_name, author_handle,
      message_text, detected_sku, budget_hint, dates_hint, guests_hint,
      intent_summary, suggested_reply, click_id, utm_url, status
    ) VALUES (?, 'telegram', ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW')
  `).run(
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

export async function consultBudgetAndIntent({ brand, userText, draft = {} }) {
  const lower = String(userText || '').toLowerCase();
  const handoffRequested = /(nhân viên|lễ tân|chuyên viên|tư vấn trực tiếp|người thật|gặp sale|xuất vat|hóa đơn|hoá đơn|hợp đồng|chiết khấu đoàn|giảm giá đoàn|human|staff)/i.test(lower);
  const cancelRequested = /^(huỷ|hủy|cancel|huỷ đơn|hủy đặt)/i.test(lower.trim()) || /(muốn huỷ|muốn hủy|huỷ lịch|hủy lịch|huỷ phòng|hủy phòng)/i.test(lower);
  const rescheduleRequested = /(dời lịch|đổi lịch|đổi ngày|dời ngày|chuyển ngày|reschedule)/i.test(lower);

  const budgetVnd = extractBudgetVnd(userText);
  const guestsCount = extractGuestsCount(userText);
  const matchedSkus = matchBestSkusForText(brand, userText, budgetVnd, guestsCount || draft.guestsCount || 0).slice(0, 3);

  let aiText = '';
  if (!handoffRequested && !cancelRequested && !rescheduleRequested && matchedSkus.length > 0) {
    const top = matchedSkus[0];
    const llmReply = await callOptionalLlm(
      buildCatalogGuardPrompt(brand),
      `Khách nhắn: "${userText}". Gợi ý tối đa 2 lựa chọn phù hợp nhất (ưu tiên ${top.code} - ${top.name} giá ${formatVnd(top.price)}/${top.unit}) và hỏi tiếp ngày/giờ để kiểm tra kho trống. Trả lời ngắn gọn <= 3 câu.`
    );
    if (llmReply) {
      aiText = llmReply;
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
    cancelRequested,
    rescheduleRequested,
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
  const utmUrl = `${baseUrl}/go?cid=${clickId}&brand=${brand.id}&sku=${targetSku.code}&flow=nurture&utm_source=bot_nurture&utm_medium=retarget_nurture&utm_campaign=followup_${stepKey.replace(/[^a-z0-9]/gi, '')}`;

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
      `Nếu kế hoạch cho **${dateLabel}** đã thay đổi, anh/chị có thể chọn lại ngày khác cho **${targetSku.code} — ${targetSku.name}** hoặc nhắn "Huỷ" / /stop nếu chưa có nhu cầu ạ.`;
  }

  return {
    sku: targetSku,
    clickId,
    utmUrl,
    text,
    buttons: [
      { label: `✅ Giữ ngay ${targetSku.code}`, data: `cb:pick_sku:${targetSku.code}` },
      { label: '📅 Chọn ngày / giờ khác', data: `cb:pick_sku:${targetSku.code}` },
      { label: '👩‍💼 Gặp nhân viên 1-1', data: 'cb:handoff' },
      { label: '🔕 Dừng nhận tin', data: 'cb:opt_out' }
    ]
  };
}
