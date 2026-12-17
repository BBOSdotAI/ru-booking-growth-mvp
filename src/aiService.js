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
import {
  evaluateRadarMessage,
  extractBudgetVnd,
  extractGuestsCount,
  matchBestSkusForText,
  resolveChatIntent
} from './intentEngine.js';

export { extractBudgetVnd, extractGuestsCount, matchBestSkusForText };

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
      const primaryModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const attempts = [primaryModel, primaryModel, 'gemini-flash-latest'];
      for (let i = 0; i < attempts.length; i++) {
        const attemptModel = attempts[i];
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${attemptModel}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: AbortSignal.timeout(22000),
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
                generationConfig: { temperature: 0.4, maxOutputTokens: 2048 }
              })
            }
          );
          if (!res.ok) {
            const errBody = (await res.text().catch(() => '')).slice(0, 220);
            console.warn(`[aiService] Gemini HTTP ${res.status} on ${attemptModel}: ${errBody}`);
            if ((res.status === 400 || res.status === 403) && attemptModel === attempts[i + 1]) {
              continue;
            }
            if (i < attempts.length - 1) {
              await new Promise((r) => setTimeout(r, 450));
            }
            continue;
          }
          const data = await res.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const text = parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text)
            .join('')
            .trim();
          if (text) return text;
          console.warn(
            `[aiService] Gemini empty text on ${attemptModel}, finishReason=${data?.candidates?.[0]?.finishReason}`
          );
        } catch (attemptErr) {
          console.warn(`[aiService] Gemini error on ${attemptModel}:`, attemptErr.message);
        }
        if (i < attempts.length - 1) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
      return null;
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

export async function runOptionalLlmWithBrand(brand, prompt) {
  return callOptionalLlm(buildCatalogGuardPrompt(brand), prompt);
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

  const clickId = `cid_r_${crypto.randomBytes(3).toString('hex')}`;
  const radarEval = await evaluateRadarMessage({
    repId: cleanRep,
    brand,
    groupName,
    authorName,
    messageText,
    utmUrl: '__UTM_URL__',
    callLlmFn: (prompt) => callOptionalLlm(buildCatalogGuardPrompt(brand), prompt)
  });

  if (radarEval.blockedNoise) {
    return {
      blockedNoise: true,
      reason: radarEval.reason,
      resolutionMeta: radarEval.resolutionMeta
    };
  }

  const matched = radarEval.matchedSku || brand.skus[0];
  const budgetHint = radarEval.budgetHint || 0;
  const guestsHint = radarEval.guestsHint || 2;
  const utmUrl = `${baseUrl}/go?cid=${clickId}&rep=${cleanRep}&brand=${brand.id}&sku=${matched.code}&flow=radar&utm_source=telegram_radar&utm_medium=community_reply&utm_campaign=radar_${brand.id}`;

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

  const replyBody = radarEval.replyBody.includes('__UTM_URL__')
    ? radarEval.replyBody.replace('__UTM_URL__', utmUrl)
    : radarEval.replyBody;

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
    blockedNoise: false,
    opportunity: db.prepare('SELECT * FROM radar_opportunities WHERE id = ?').get(info.lastInsertRowid),
    matchedSku: matched,
    usedLlm: radarEval.usedLlm,
    resolutionMeta: radarEval.resolutionMeta
  };
}

export async function consultBudgetAndIntent({
  repId = 'main',
  brand,
  userText,
  draft = {},
  history = [],
  channelContext = 'chat'
}) {
  return resolveChatIntent({
    repId,
    brand,
    userText,
    draft,
    history,
    channelContext,
    callLlmFn: (prompt) => callOptionalLlm(buildCatalogGuardPrompt(brand), prompt)
  });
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

/**
 * Grounded L3 AI backup for open-ended/complex customer questions that L1 deterministic rules did not catch.
 * Returns null if no LLM key is configured or if request fails.
 */
export async function runGroundedHarnessLlmFallback({
  brand,
  userText,
  context = {},
  knowledgePolicies = [],
  recentHistory = []
}) {
  if (!brand || !String(userText || '').trim()) return null;

  const catalogLines = (brand.skus || [])
    .map(
      (s) =>
        `- ${s.code} | ${s.name} | Giá: ${formatVnd(s.price)} / ${s.unit} | Tồn mẫu: ${s.stock} | Max khách: ${s.maxGuests || '-'} | Mô tả: ${s.desc || ''}`
    )
    .join('\n');

  const verifiedPolicies = (knowledgePolicies || [])
    .filter((p) => p.status === 'VERIFIED')
    .map((p) => `- [ĐÃ XÁC MINH] ${p.policy_label || p.policy_key}: ${p.answer_text}`)
    .join('\n');

  const unverifiedPolicies = (knowledgePolicies || [])
    .filter((p) => p.status !== 'VERIFIED')
    .map((p) => `- [CHƯA XÁC MINH] ${p.policy_label || p.policy_key}: KHÔNG được tự khẳng định hoặc hứa miễn phí (ví dụ: không nói gửi xe miễn phí / nhận phòng sớm miễn phí / miễn phí trẻ em dưới 6 tuổi). Phải nói rõ cần kiểm tra xác minh với lễ tân trước khi cam kết.`)
    .join('\n');

  const historyLines = (recentHistory || [])
    .slice(-6)
    .map((m) => `${m.sender_role === 'customer' ? 'Khách' : 'Bot'}: ${String(m.text || '').slice(0, 260)}`)
    .join('\n');

  const ctxSummary = JSON.stringify({
    referencedSku: context.referencedSku || null,
    orderedRecommendations: context.orderedRecommendations || [],
    requirements: context.requirements || {},
    budget: context.budget || {},
    quote: context.quote?.status && context.quote.status !== 'NONE' ? context.quote : null,
    booking: context.booking?.refCode ? context.booking : null
  });

  const systemPrompt =
    `Bạn là Trợ lý AI L3 (Grounded Reasoning Backup) của **${brand.name}** (${brand.industryLabel || brand.industry}).\n` +
    `Địa chỉ: ${brand.address || brand.location || 'TP.HCM'} • Hotline: ${brand.hotline || '028 3822 8899'}.\n` +
    `DANH MỤC DỊCH VỤ CHÍNH THỨC (chỉ sử dụng đúng mã SKU, tên, giá và sức chứa dưới đây — TUYỆT ĐỐI không tự bịa phòng/giá/ưu đãi):\n${catalogLines}\n\n` +
    `CHÍNH SÁCH & TRI THỨC:\n${verifiedPolicies || `- ${brand.policies}`}\n${unverifiedPolicies}\n\n` +
    `QUY TẮC AN TOÀN BẮT BUỘC:\n` +
    `1. Trả lời thẳng, tự nhiên, hữu ích bằng đúng ngôn ngữ khách dùng (Tiếng Việt hoặc Tiếng Anh), tối đa 2-4 câu ngắn gọn.\n` +
    `2. Dựa trên CustomerContext bên dưới, KHÔNG hỏi lại thông tin khách đã cung cấp (ví dụ đã có ngày hoặc số khách hoặc SKU thì giữ nguyên context đó).\n` +
    `3. Không tự ý xác nhận đã giữ phòng / đã nhận cọc / giảm giá ngoài bảng giá.\n` +
    `4. Nếu chính sách chưa xác minh, nói rõ "em cần kiểm tra xác minh lại với lễ tân" rồi gợi ý bước tiếp theo.\n` +
    `5. Trả về JSON hợp lệ theo mẫu (không bọc markdown nếu không cần):\n` +
    `{"reply":"câu trả lời cho khách","suggestedAction":"RECOMMEND|ANSWER_FAQ|VERIFY_POLICY|ASK_DATES|CLARIFY","suggestedKeywords":"cụm từ khóa gợi ý học lên BE"}`;

  const userPrompt =
    `CustomerContext hiện tại:\n${ctxSummary}\n\n` +
    (historyLines ? `Lịch sử gần nhất:\n${historyLines}\n\n` : '') +
    `Tin nhắn khách vừa gửi:\n"${String(userText).trim()}"`;

  const rawOut = await callOptionalLlm(systemPrompt, userPrompt);
  if (!rawOut) return null;

  let reply = '';
  let suggestedAction = 'AI_REASONING';
  let suggestedKeywords = '';

  const jsonMatch = rawOut.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.reply) reply = String(parsed.reply).trim();
      if (parsed.suggestedAction) suggestedAction = String(parsed.suggestedAction).trim();
      if (parsed.suggestedKeywords) suggestedKeywords = String(parsed.suggestedKeywords).trim();
    } catch {
      // fall through to plain text
    }
  }

  if (!reply) {
    reply = rawOut.replace(/^```(?:json)?|```$/gi, '').trim();
  }
  if (!reply) return null;

  return {
    reply: reply.slice(0, 1200),
    suggestedAction,
    suggestedKeywords: suggestedKeywords.slice(0, 160)
  };
}
