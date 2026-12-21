import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRANDS, DEFAULT_BRAND_ID, getBrand, registerCustomBrandLookup } from './catalogData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DB_FILE || path.join(dataDir, 'vn_booking_crm.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS brand_settings (
    brand_id TEXT PRIMARY KEY,
    confirm_mode TEXT NOT NULL,
    is_default_bot_brand INTEGER DEFAULT 0,
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS rep_brand_settings (
    rep_id TEXT NOT NULL,
    brand_id TEXT NOT NULL,
    confirm_mode TEXT NOT NULL,
    is_default_bot_brand INTEGER DEFAULT 0,
    require_deposit INTEGER DEFAULT 0,
    deposit_percent INTEGER DEFAULT 30,
    deposit_fixed_vnd INTEGER DEFAULT 0,
    bank_bin TEXT DEFAULT '970422',
    bank_name TEXT DEFAULT 'MB',
    bank_account TEXT DEFAULT '0888686899',
    bank_holder TEXT DEFAULT 'CONG TY BUSYNEZZ DEMO',
    updated_at TEXT DEFAULT (datetime('now', '+7 hours')),
    PRIMARY KEY (rep_id, brand_id)
  );

  CREATE TABLE IF NOT EXISTS rep_sessions (
    rep_id TEXT PRIMARY KEY,
    sales_name TEXT DEFAULT '',
    sales_telegram_chat_id TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS custom_brands (
    brand_id TEXT PRIMARY KEY,
    rep_id TEXT NOT NULL,
    brand_json TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS payment_transactions (
    tx_id TEXT PRIMARY KEY,
    ref_code TEXT NOT NULL,
    amount_vnd INTEGER NOT NULL,
    gateway TEXT DEFAULT 'VietQR',
    raw_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS utm_clicks (
    click_id TEXT PRIMARY KEY,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    sku_code TEXT DEFAULT '',
    flow_type TEXT DEFAULT 'inbound',
    platform TEXT DEFAULT 'telegram',
    utm_source TEXT DEFAULT 'direct',
    utm_medium TEXT DEFAULT 'none',
    utm_campaign TEXT DEFAULT 'general',
    utm_content TEXT DEFAULT '',
    utm_term TEXT DEFAULT '',
    intent_context_json TEXT DEFAULT '{}',
    user_agent TEXT DEFAULT '',
    clicks_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS promo_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    sku_code TEXT NOT NULL,
    platform_target TEXT DEFAULT 'facebook_telegram',
    headline TEXT NOT NULL,
    body_text TEXT NOT NULL,
    utm_source TEXT NOT NULL,
    utm_campaign TEXT NOT NULL,
    click_id TEXT NOT NULL,
    utm_url TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS radar_opportunities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    platform TEXT DEFAULT 'telegram',
    group_name TEXT NOT NULL,
    group_handle TEXT DEFAULT '',
    author_name TEXT NOT NULL,
    author_handle TEXT DEFAULT '',
    message_text TEXT NOT NULL,
    detected_sku TEXT DEFAULT '',
    budget_hint INTEGER DEFAULT 0,
    dates_hint TEXT DEFAULT '',
    guests_hint INTEGER DEFAULT 2,
    intent_summary TEXT NOT NULL,
    suggested_reply TEXT NOT NULL,
    click_id TEXT NOT NULL,
    utm_url TEXT NOT NULL,
    status TEXT DEFAULT 'NEW',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS leads (
    lead_id TEXT PRIMARY KEY,
    rep_id TEXT DEFAULT 'main',
    chat_id TEXT NOT NULL,
    brand_id TEXT NOT NULL,
    platform TEXT DEFAULT 'telegram',
    is_simulated INTEGER DEFAULT 1,
    username TEXT DEFAULT '',
    full_name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    first_click_id TEXT DEFAULT '',
    flow_origin TEXT DEFAULT 'inbound',
    utm_source TEXT DEFAULT 'direct',
    utm_medium TEXT DEFAULT 'none',
    utm_campaign TEXT DEFAULT 'organic',
    utm_content TEXT DEFAULT '',
    chat_mode TEXT DEFAULT 'BOT_AUTO',
    handoff_reason TEXT DEFAULT '',
    stage TEXT DEFAULT 'NEW',
    lead_score INTEGER DEFAULT 35,
    bot_state TEXT DEFAULT 'IDLE',
    draft_json TEXT DEFAULT '{}',
    nurture_step INTEGER DEFAULT 0,
    opted_out INTEGER DEFAULT 0,
    last_active_at TEXT DEFAULT (datetime('now', '+7 hours')),
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id TEXT NOT NULL,
    brand_id TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    text TEXT NOT NULL,
    buttons_json TEXT DEFAULT '[]',
    tag TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS bookings (
    ref_code TEXT PRIMARY KEY,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    lead_id TEXT NOT NULL,
    platform TEXT DEFAULT 'telegram',
    guest_name TEXT NOT NULL,
    guest_phone TEXT DEFAULT '',
    sku_code TEXT NOT NULL,
    sku_name TEXT NOT NULL,
    check_in_date TEXT NOT NULL,
    check_out_date TEXT DEFAULT '',
    time_slot TEXT DEFAULT '',
    nights_or_units INTEGER DEFAULT 1,
    guests_count INTEGER DEFAULT 2,
    unit_price_vnd INTEGER NOT NULL,
    weekend_surcharge_vnd INTEGER DEFAULT 0,
    total_amount_vnd INTEGER NOT NULL,
    status TEXT NOT NULL,
    confirm_source TEXT DEFAULT 'INTERNAL_ENGINE',
    flow_origin TEXT DEFAULT 'inbound',
    first_click_id TEXT DEFAULT '',
    utm_source TEXT DEFAULT 'direct',
    utm_medium TEXT DEFAULT 'none',
    utm_campaign TEXT DEFAULT 'organic',
    utm_content TEXT DEFAULT '',
    previous_schedule TEXT DEFAULT '',
    cancel_reason TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    deposit_required_vnd INTEGER DEFAULT 0,
    deposit_status TEXT DEFAULT 'NONE',
    deposit_paid_vnd INTEGER DEFAULT 0,
    deposit_paid_at TEXT DEFAULT '',
    payment_tx_id TEXT DEFAULT '',
    hold_expires_at TEXT DEFAULT '',
    confirmed_at TEXT DEFAULT '',
    checked_in_at TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  -- Full CCCD lives only here; no API selects from this table. leads/messages/bookings hold masked values.
  CREATE TABLE IF NOT EXISTS guest_ids (
    lead_id TEXT PRIMARY KEY,
    full_name TEXT DEFAULT '',
    cccd TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS nurture_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    lead_id TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    sku_code TEXT DEFAULT '',
    message_text TEXT NOT NULL,
    utm_url TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS be_intent_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL DEFAULT 'industry',
    scope_value TEXT NOT NULL DEFAULT 'ALL',
    intent_type TEXT NOT NULL,
    keywords_json TEXT NOT NULL,
    target_value TEXT DEFAULT '',
    guests_hint INTEGER DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'SEED',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    confidence REAL DEFAULT 1.0,
    hit_count INTEGER DEFAULT 0,
    sample_utterance TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours')),
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS intent_telemetry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT DEFAULT 'main',
    brand_id TEXT NOT NULL,
    channel_context TEXT NOT NULL DEFAULT 'chat',
    raw_text TEXT NOT NULL,
    normalized_text TEXT NOT NULL,
    resolved_tier TEXT NOT NULL,
    detected_intent TEXT NOT NULL,
    matched_rule_id INTEGER DEFAULT 0,
    matched_sku TEXT DEFAULT '',
    confidence REAL DEFAULT 0,
    latency_ms INTEGER DEFAULT 1,
    tokens_estimated INTEGER DEFAULT 0,
    tokens_saved INTEGER DEFAULT 0,
    distilled_rule_id INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );
`);

function ensureColumn(table, col, defSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql};`);
  }
}

// Safe additive migrations for existing persistent SQLite volume (/app/data/vn_booking_crm.sqlite)
for (const tbl of ['utm_clicks', 'promo_posts', 'radar_opportunities', 'leads', 'bookings', 'nurture_logs']) {
  ensureColumn(tbl, 'rep_id', "TEXT DEFAULT 'main'");
}
ensureColumn('bookings', 'deposit_required_vnd', 'INTEGER DEFAULT 0');
ensureColumn('bookings', 'deposit_status', "TEXT DEFAULT 'NONE'");
ensureColumn('bookings', 'deposit_paid_vnd', 'INTEGER DEFAULT 0');
ensureColumn('bookings', 'deposit_paid_at', "TEXT DEFAULT ''");
ensureColumn('bookings', 'payment_tx_id', "TEXT DEFAULT ''");
ensureColumn('bookings', 'hold_expires_at', "TEXT DEFAULT ''");
ensureColumn('bookings', 'guest_cccd_masked', "TEXT DEFAULT ''");
ensureColumn('leads', 'context_version', 'INTEGER DEFAULT 1');
ensureColumn('leads', 'context_json', "TEXT DEFAULT '{}'");
ensureColumn('leads', 'follow_up_opt_in', 'INTEGER DEFAULT 1');
ensureColumn('rep_brand_settings', 'runtime_mode', "TEXT DEFAULT 'HARNESS_V2'");
ensureColumn('rep_brand_settings', 'owner_config_json', "TEXT DEFAULT '{}'");

db.exec(`
  CREATE TABLE IF NOT EXISTS customer_context_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT NOT NULL DEFAULT 'main',
    lead_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    context_json TEXT NOT NULL,
    trigger_action TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours')),
    UNIQUE(lead_id, version)
  );

  CREATE TABLE IF NOT EXISTS knowledge_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id TEXT NOT NULL,
    policy_key TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'UNVERIFIED',
    policy_label TEXT NOT NULL,
    answer_text TEXT DEFAULT '',
    effective_from TEXT DEFAULT '',
    updated_by TEXT DEFAULT 'system',
    updated_at TEXT DEFAULT (datetime('now', '+7 hours')),
    UNIQUE(brand_id, policy_key, version)
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id TEXT NOT NULL,
    sku_code TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'photo',
    feature_tag TEXT DEFAULT 'overview',
    url TEXT NOT NULL,
    caption TEXT DEFAULT '',
    quality_score INTEGER DEFAULT 90,
    verified INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', '+7 hours')),
    UNIQUE(brand_id, sku_code, media_type, url)
  );

  CREATE TABLE IF NOT EXISTS quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote_code TEXT NOT NULL UNIQUE,
    rep_id TEXT NOT NULL DEFAULT 'main',
    lead_id INTEGER,
    brand_id TEXT NOT NULL,
    sku_code TEXT NOT NULL,
    check_in TEXT DEFAULT '',
    check_out TEXT DEFAULT '',
    nights INTEGER DEFAULT 1,
    guests INTEGER DEFAULT 2,
    rooms INTEGER DEFAULT 1,
    quote_version INTEGER NOT NULL DEFAULT 1,
    line_items_json TEXT DEFAULT '[]',
    total_vnd INTEGER NOT NULL DEFAULT 0,
    deposit_vnd INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    expires_at TEXT DEFAULT '',
    context_version INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS decision_traces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT NOT NULL DEFAULT 'main',
    lead_id INTEGER,
    brand_id TEXT NOT NULL,
    turn_index INTEGER DEFAULT 1,
    input_text TEXT NOT NULL,
    decision_layer TEXT NOT NULL DEFAULT 'BE',
    route_tier TEXT DEFAULT 'L1',
    action TEXT NOT NULL,
    domain TEXT DEFAULT 'OPENING',
    intent TEXT DEFAULT '',
    nbas_json TEXT DEFAULT '[]',
    gate_triggered TEXT DEFAULT '',
    quote_version INTEGER DEFAULT 0,
    context_version INTEGER DEFAULT 1,
    tokens_estimated INTEGER DEFAULT 0,
    tokens_saved INTEGER DEFAULT 0,
    reply_text TEXT DEFAULT '',
    is_critical_error INTEGER DEFAULT 0,
    critical_reason TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS learning_proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rep_id TEXT NOT NULL DEFAULT 'main',
    brand_id TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'EXCEPTION_FALLBACK',
    title TEXT NOT NULL,
    pattern_text TEXT NOT NULL,
    normalized_keywords TEXT DEFAULT '',
    target_intent TEXT NOT NULL,
    target_action TEXT NOT NULL,
    confidence REAL DEFAULT 0.88,
    status TEXT NOT NULL DEFAULT 'PENDING',
    regression_pass_rate REAL DEFAULT 100.0,
    regression_total INTEGER DEFAULT 0,
    regression_note TEXT DEFAULT '',
    rule_version_id INTEGER DEFAULT 0,
    approved_by TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours')),
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS rule_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id TEXT NOT NULL,
    rule_key TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    action TEXT NOT NULL DEFAULT 'ACTIVE',
    payload_json TEXT NOT NULL,
    proposal_id INTEGER DEFAULT 0,
    rolled_back_from INTEGER DEFAULT 0,
    created_by TEXT DEFAULT 'owner',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS evaluation_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_code TEXT NOT NULL UNIQUE,
    mode TEXT NOT NULL DEFAULT 'HARNESS_V2',
    total_cases INTEGER NOT NULL DEFAULT 500,
    passed_cases INTEGER NOT NULL DEFAULT 0,
    pass_rate REAL DEFAULT 0,
    regression_passed INTEGER DEFAULT 0,
    regression_total INTEGER DEFAULT 8,
    critical_errors INTEGER DEFAULT 0,
    be_accuracy REAL DEFAULT 0,
    avg_score REAL DEFAULT 0,
    summary_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );
`);

export const DEFAULT_OWNER_CONFIG = {
  quietHours: '22:00-08:00',
  followupCooldownHours: 24,
  followupOptOutStrict: true,
  holdTtlMinutes: 30,
  requireExplicitConsent: true,
  weekendRatePct: 15,
  allowPartialPaymentAutoApprove: false
};

export function seedHarnessDefaults() {
  const now = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  // Ensure existing still_saigon verified policies without unverified parking/child/early-checkin claims
  const defaultPolicies = [
    ['still_saigon', 'checkin_checkout', 'VERIFIED', 'Giờ Check-in / Check-out', 'Check-in từ 14:00, check-out trước 12:00 trưa.', '2026-01-01'],
    ['still_saigon', 'breakfast_wifi_pool', 'VERIFIED', 'Buffet sáng, Wi-Fi & Hồ bơi', 'Giá phòng đã gồm buffet sáng, Wi-Fi tốc độ cao và hồ bơi miễn phí.', '2026-01-01'],
    ['still_saigon', 'weekend_surcharge', 'VERIFIED', 'Phụ thu cuối tuần (+15%)', 'Đêm thứ 6 và thứ 7 áp dụng phụ thu cuối tuần +15% trên giá gốc.', '2026-01-01'],
    ['still_saigon', 'deposit_hold_policy', 'VERIFIED', 'Chính sách cọc & giữ chỗ', 'Giữ chỗ tối đa 30 phút bằng QR cọc 30% trước khi chuyển trạng thái xác nhận.', '2026-01-01'],
    ['still_saigon', 'parking', 'UNVERIFIED', 'Bãi đậu xe ô tô / xe máy', 'Chính sách bãi đỗ xe hiện chưa có xác nhận chính thức trong kho tri thức. Nhân viên sẽ kiểm tra thực tế và xác nhận lại với anh/chị.', ''],
    ['still_saigon', 'children_extra_bed', 'UNVERIFIED', 'Phụ thu trẻ em / giường phụ', 'Chính sách miễn phí hay phụ thu trẻ em & giường phụ cần xác nhận theo độ tuổi và hạng phòng thực tế.', ''],
    ['still_saigon', 'early_checkin', 'UNVERIFIED', 'Nhận phòng sớm / Trả phòng muộn', 'Chính sách nhận phòng sớm hoặc trả phòng muộn phụ thuộc tình trạng phòng trống thực tế và chưa mặc định miễn phí.', ''],
    ['still_saigon', 'pet_policy', 'UNVERIFIED', 'Mang theo thú cưng (Pet)', 'Chính sách thú cưng chưa được xác nhận sẵn; nhân viên sẽ xác nhận trực tiếp theo hạng phòng.', ''],
    ['still_saigon', 'vat_invoice', 'UNVERIFIED', 'Xuất hóa đơn đỏ (VAT)', 'Thông tin quy trình xuất hóa đơn VAT công ty đang chờ bộ phận kế toán xác nhận mẫu.', ''],
    ['still_saigon', 'refund_cancel', 'UNVERIFIED', 'Chính sách hủy / hoàn cọc', 'Điều khoản hủy hoặc đổi ngày sau khi cọc cần xác nhận lại theo chính sách hiện hành của Still Saigon.', ''],
    ['still_saigon', 'airport_shuttle', 'UNVERIFIED', 'Đưa đón sân bay', 'Dịch vụ xe đưa đón sân bay cần lễ tân kiểm tra lịch và báo phí thực tế.', '']
  ];
  const insertPolicy = db.prepare(`
    INSERT OR IGNORE INTO knowledge_versions (brand_id, policy_key, version, status, policy_label, answer_text, effective_from, updated_by, updated_at)
    VALUES (?, ?, 1, ?, ?, ?, ?, 'seed', ?)
  `);
  for (const [brandId, key, status, label, answer, eff] of defaultPolicies) {
    insertPolicy.run(brandId, key, status, label, answer, eff, now);
  }

  const defaultMedia = [
    ['still_saigon', 'HT001', 'photo', 'overview', '/assets/rooms/ht001-1.jpg', 'Superior Queen — phòng yên tĩnh gồm buffet sáng', 90, 1],
    ['still_saigon', 'HT002', 'photo', 'overview', '/assets/rooms/ht002-1.jpg', 'Deluxe King — bàn làm việc rộng, trung tâm Q.1', 91, 1],
    ['still_saigon', 'HT003', 'photo', 'overview', '/assets/rooms/ht003-1.jpg', 'City View Suite — không gian tổng quan tầng cao', 96, 1],
    ['still_saigon', 'HT003', 'photo', 'living', '/assets/rooms/ht003-2.jpg', 'City View Suite — phòng khách tiếp khách riêng', 94, 1],
    ['still_saigon', 'HT003', 'photo', 'bathroom', '/assets/rooms/ht003-3.jpg', 'City View Suite — phòng tắm & bồn tắm nằm', 95, 1],
    ['still_saigon', 'HT003', 'photo', 'view', '/assets/rooms/ht003-4.jpg', 'City View Suite — cửa sổ kính lớn toàn cảnh Sài Gòn', 93, 1],
    ['still_saigon', 'HT003', 'photo', 'lounge', '/assets/rooms/ht003-5.jpg', 'City View Suite — góc sofa thư giãn', 92, 1],
    ['still_saigon', 'HT003', 'photo', 'night', '/assets/rooms/ht003-6.jpg', 'City View Suite — ánh đèn buổi tối trung tâm Q.1', 91, 1],
    ['still_saigon', 'HT004', 'photo', 'overview', '/assets/rooms/ht004-1.jpg', 'Family Suite — 2 không gian ngủ cho tối đa 4 khách', 92, 1],
    ['still_saigon', 'HT005', 'photo', 'overview', '/assets/rooms/ht005-1.jpg', 'Romantic Stay Package — set phòng trang trí kỷ niệm', 94, 1]
  ];
  const insertMedia = db.prepare(`
    INSERT OR IGNORE INTO media_assets (brand_id, sku_code, media_type, feature_tag, url, caption, quality_score, verified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const row of defaultMedia) {
    insertMedia.run(...row, now);
  }

  const existingProps = db.prepare('SELECT COUNT(*) as c FROM learning_proposals').get().c;
  if (existingProps === 0) {
    const insProp = db.prepare(`
      INSERT INTO learning_proposals (rep_id, brand_id, source, title, pattern_text, normalized_keywords, target_intent, target_action, confidence, status, regression_pass_rate, regression_total, regression_note, rule_version_id, approved_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const p1 = insProp.run(
      'main',
      'still_saigon',
      'EXCEPTION_FALLBACK',
      'Hỏi hướng nhìn pháo hoa / rooftop Q.1',
      'Phòng bên mình có nhìn thấy pháo hoa hoặc gần rooftop bar không?',
      'phao hoa,rooftop,view dep,tang cao',
      'VERIFY_FEATURE',
      'CLARIFY_PREFERENCE',
      0.86,
      'PENDING',
      100,
      8,
      'Chưa xung đột regression REG01-REG08; chờ Owner xác nhận policy thực tế trước khi bật.',
      0,
      '',
      now,
      now
    );
    const rv = db.prepare(`
      INSERT INTO rule_versions (brand_id, rule_key, version, action, payload_json, proposal_id, created_by, created_at)
      VALUES (?, ?, 1, 'ACTIVE', ?, ?, 'seed', ?)
    `).run(
      'still_saigon',
      'kw_bat_bon_tam',
      JSON.stringify({ keywords: ['bon tam', 'bathtub', 'ngam minh'], targetIntent: 'ASK_BATHROOM', targetAction: 'SEND_MEDIA', targetSku: 'HT003' }),
      0,
      now
    );
    insProp.run(
      'main',
      'still_saigon',
      'DISTILLED_AI',
      'Tìm phòng có bồn tắm nằm -> gợi ý & gửi ảnh HT003',
      'Phòng nào có bồn tắm nằm để thư giãn vậy bạn?',
      'bon tam,bathtub,ngam minh',
      'ASK_BATHROOM',
      'SEND_MEDIA',
      0.95,
      'APPROVED',
      100,
      8,
      '8/8 regression pass • 0 critical errors.',
      rv.lastInsertRowid,
      'owner',
      now,
      now
    );
    void p1;
  }
}

seedHarnessDefaults();

// Register custom brand finder with catalogData.js
registerCustomBrandLookup({
  findById: (brandId) => {
    const row = db.prepare('SELECT brand_json FROM custom_brands WHERE brand_id = ?').get(brandId);
    if (!row) return null;
    try {
      return JSON.parse(row.brand_json);
    } catch {
      return null;
    }
  },
  listByRep: (repId) => {
    const cleanRep = normalizeRepId(repId);
    const rows = db.prepare('SELECT brand_json FROM custom_brands WHERE rep_id = ? ORDER BY created_at ASC').all(cleanRep);
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.brand_json);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }
});

export function normalizeRepId(raw = 'main') {
  const clean = String(raw || 'main')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return clean.slice(0, 20) || 'main';
}

export function getNowVnTimestamp(offsetMinutes = 0) {
  const now = new Date(Date.now() + 7 * 3600 * 1000 + offsetMinutes * 60 * 1000);
  return now.toISOString().slice(0, 19).replace('T', ' ');
}

export function ensureBrandSettingsRows(repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  db.prepare(`INSERT OR IGNORE INTO rep_sessions (rep_id, sales_name) VALUES (?, ?)`).run(
    cleanRep,
    cleanRep === 'main' ? 'Workspace Chung' : `Sales: ${cleanRep}`
  );

  // Migrate legacy brand_settings once for 'main' if present
  const existingMainCount = db.prepare('SELECT COUNT(*) as c FROM rep_brand_settings WHERE rep_id = ?').get(cleanRep).c;
  const legacyRows = cleanRep === 'main' && existingMainCount === 0
    ? db.prepare('SELECT * FROM brand_settings').all()
    : [];

  const legacyMap = Object.fromEntries(legacyRows.map((r) => [r.brand_id, r]));

  const upsert = db.prepare(`
    INSERT OR IGNORE INTO rep_brand_settings (
      rep_id, brand_id, confirm_mode, is_default_bot_brand,
      require_deposit, deposit_percent, deposit_fixed_vnd
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const b of BRANDS) {
    const leg = legacyMap[b.id];
    upsert.run(
      cleanRep,
      b.id,
      leg?.confirm_mode || b.defaultConfirmMode,
      leg ? leg.is_default_bot_brand : b.id === DEFAULT_BRAND_ID ? 1 : 0,
      b.defaultRequireDeposit ?? 0,
      b.defaultDepositPercent ?? 30,
      b.defaultDepositFixedVnd ?? 0
    );
  }

  // Also ensure custom brands for this rep have settings rows
  const customs = db.prepare('SELECT brand_id, brand_json FROM custom_brands WHERE rep_id = ?').all(cleanRep);
  for (const cb of customs) {
    let parsed = null;
    try {
      parsed = JSON.parse(cb.brand_json);
    } catch {}
    upsert.run(
      cleanRep,
      cb.brand_id,
      parsed?.defaultConfirmMode || 'AUTO_INVENTORY',
      0,
      parsed?.defaultRequireDeposit ?? 1,
      parsed?.defaultDepositPercent ?? 30,
      parsed?.defaultDepositFixedVnd ?? 0
    );
  }
}

export function getBrandSettings(brandId, repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  const row = db.prepare('SELECT * FROM rep_brand_settings WHERE rep_id = ? AND brand_id = ?').get(cleanRep, brandId);
  if (row) {
    return {
      ...row,
      runtime_mode: row.runtime_mode || 'HARNESS_V2',
      ownerConfig: parseOwnerConfigJson(row.owner_config_json)
    };
  }
  const brand = getBrand(brandId);
  return {
    rep_id: cleanRep,
    brand_id: brand.id,
    confirm_mode: brand.defaultConfirmMode || 'AUTO_INVENTORY',
    is_default_bot_brand: brand.id === DEFAULT_BRAND_ID ? 1 : 0,
    require_deposit: brand.defaultRequireDeposit ?? 0,
    deposit_percent: brand.defaultDepositPercent ?? 30,
    deposit_fixed_vnd: brand.defaultDepositFixedVnd ?? 0,
    bank_bin: '970422',
    bank_name: 'MB',
    bank_account: '0888686899',
    bank_holder: 'CONG TY BUSYNEZZ DEMO',
    runtime_mode: 'HARNESS_V2',
    owner_config_json: JSON.stringify(DEFAULT_OWNER_CONFIG),
    ownerConfig: { ...DEFAULT_OWNER_CONFIG }
  };
}

export function parseOwnerConfigJson(raw = '{}') {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    return { ...DEFAULT_OWNER_CONFIG, ...(parsed || {}) };
  } catch {
    return { ...DEFAULT_OWNER_CONFIG };
  }
}

export function getDefaultBotBrandId(repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  const row = db
    .prepare('SELECT brand_id FROM rep_brand_settings WHERE rep_id = ? AND is_default_bot_brand = 1 LIMIT 1')
    .get(cleanRep);
  return row ? row.brand_id : DEFAULT_BRAND_ID;
}

export function setBrandSettings(
  brandId,
  { confirmMode, isDefaultBotBrand, requireDeposit, depositPercent, depositFixedVnd, runtimeMode, ownerConfig },
  repId = 'main'
) {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  const now = getNowVnTimestamp();

  if (confirmMode && (confirmMode === 'AUTO_INVENTORY' || confirmMode === 'STAFF_APPROVAL')) {
    db.prepare('UPDATE rep_brand_settings SET confirm_mode = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(confirmMode, now, cleanRep, brandId);
  }
  if (typeof requireDeposit === 'boolean' || requireDeposit === 0 || requireDeposit === 1) {
    db.prepare('UPDATE rep_brand_settings SET require_deposit = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(requireDeposit ? 1 : 0, now, cleanRep, brandId);
  }
  if (typeof depositPercent === 'number' && depositPercent >= 0 && depositPercent <= 100) {
    db.prepare('UPDATE rep_brand_settings SET deposit_percent = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(Math.round(depositPercent), now, cleanRep, brandId);
  }
  if (typeof depositFixedVnd === 'number' && depositFixedVnd >= 0) {
    db.prepare('UPDATE rep_brand_settings SET deposit_fixed_vnd = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(Math.round(depositFixedVnd), now, cleanRep, brandId);
  }
  if (runtimeMode === 'HARNESS_V2' || runtimeMode === 'LEGACY_V1') {
    db.prepare('UPDATE rep_brand_settings SET runtime_mode = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(runtimeMode, now, cleanRep, brandId);
  }
  if (ownerConfig && typeof ownerConfig === 'object') {
    const current = getBrandSettings(brandId, cleanRep);
    const merged = { ...(current.ownerConfig || DEFAULT_OWNER_CONFIG), ...ownerConfig };
    db.prepare('UPDATE rep_brand_settings SET owner_config_json = ?, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(JSON.stringify(merged), now, cleanRep, brandId);
  }
  if (isDefaultBotBrand === true) {
    db.prepare('UPDATE rep_brand_settings SET is_default_bot_brand = 0 WHERE rep_id = ?').run(cleanRep);
    db.prepare('UPDATE rep_brand_settings SET is_default_bot_brand = 1, updated_at = ? WHERE rep_id = ? AND brand_id = ?')
      .run(now, cleanRep, brandId);
  }
  return getBrandSettings(brandId, cleanRep);
}

export function saveCustomBrand(repId, brandObj) {
  const cleanRep = normalizeRepId(repId);
  const now = getNowVnTimestamp();
  db.prepare(`
    INSERT OR REPLACE INTO custom_brands (brand_id, rep_id, brand_json, created_at)
    VALUES (?, ?, ?, ?)
  `).run(brandObj.id, cleanRep, JSON.stringify(brandObj), now);
  ensureBrandSettingsRows(cleanRep);
  return brandObj;
}

export function deleteCustomBrand(repId, brandId) {
  const cleanRep = normalizeRepId(repId);
  const res = db.prepare('DELETE FROM custom_brands WHERE brand_id = ? AND rep_id = ?').run(brandId, cleanRep);
  db.prepare('DELETE FROM rep_brand_settings WHERE brand_id = ? AND rep_id = ?').run(brandId, cleanRep);
  return res.changes > 0;
}

export function getRepSession(repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  return db.prepare('SELECT * FROM rep_sessions WHERE rep_id = ?').get(cleanRep);
}

export function setRepSalesTelegram(repId, chatId, salesName = '') {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  const now = getNowVnTimestamp();
  db.prepare(`
    UPDATE rep_sessions
    SET sales_telegram_chat_id = ?,
        sales_name = COALESCE(NULLIF(?, ''), sales_name),
        updated_at = ?
    WHERE rep_id = ?
  `).run(String(chatId), salesName, now, cleanRep);
  return getRepSession(cleanRep);
}

export function listRepSessions() {
  return db.prepare('SELECT * FROM rep_sessions ORDER BY rep_id ASC').all();
}

export function getKnowledgePolicies(brandId = 'still_saigon') {
  return db
    .prepare(`
      SELECT kv.*
      FROM knowledge_versions kv
      INNER JOIN (
        SELECT policy_key, MAX(version) AS max_ver
        FROM knowledge_versions
        WHERE brand_id = ?
        GROUP BY policy_key
      ) latest
      ON kv.policy_key = latest.policy_key AND kv.version = latest.max_ver
      WHERE kv.brand_id = ?
      ORDER BY kv.policy_key ASC
    `)
    .all(brandId, brandId);
}

export function upsertKnowledgePolicy(brandId, { policyKey, status, policyLabel, answerText, updatedBy = 'owner' }) {
  const cleanKey = String(policyKey || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!cleanKey) throw new Error('Invalid policyKey');
  const latest = db
    .prepare('SELECT MAX(version) as v, policy_label, answer_text, effective_from FROM knowledge_versions WHERE brand_id = ? AND policy_key = ?')
    .get(brandId, cleanKey);
  const nextVer = (latest?.v || 0) + 1;
  const now = getNowVnTimestamp();
  const cleanStatus = ['VERIFIED', 'UNVERIFIED', 'EXPIRED'].includes(String(status || '').toUpperCase())
    ? String(status).toUpperCase()
    : 'VERIFIED';
  db.prepare(`
    INSERT INTO knowledge_versions (brand_id, policy_key, version, status, policy_label, answer_text, effective_from, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    brandId,
    cleanKey,
    nextVer,
    cleanStatus,
    policyLabel || latest?.policy_label || cleanKey,
    answerText !== undefined ? String(answerText) : (latest?.answer_text || ''),
    now.slice(0, 10),
    updatedBy,
    now
  );
  return getKnowledgePolicies(brandId);
}

export function getMediaAssets(brandId = 'still_saigon', skuCode = '', mediaType = '') {
  let sql = 'SELECT * FROM media_assets WHERE brand_id = ? AND verified = 1';
  const params = [brandId];
  if (skuCode) {
    sql += ' AND sku_code = ?';
    params.push(skuCode);
  }
  if (mediaType) {
    sql += ' AND media_type = ?';
    params.push(mediaType);
  }
  sql += ' ORDER BY quality_score DESC, id ASC';
  return db.prepare(sql).all(...params);
}

export function listActiveRules(brandId = 'still_saigon') {
  return db
    .prepare(`
      SELECT rv.*
      FROM rule_versions rv
      INNER JOIN (
        SELECT rule_key, MAX(version) AS max_ver
        FROM rule_versions
        WHERE brand_id = ?
        GROUP BY rule_key
      ) latest
      ON rv.rule_key = latest.rule_key AND rv.version = latest.max_ver
      WHERE rv.brand_id = ? AND rv.action = 'ACTIVE'
      ORDER BY rv.id DESC
    `)
    .all(brandId, brandId)
    .map((row) => {
      let payload = {};
      try {
        payload = JSON.parse(row.payload_json || '{}');
      } catch {}
      return { ...row, payload };
    });
}

export function recordDecisionTrace(trace) {
  const now = getNowVnTimestamp();
  const info = db.prepare(`
    INSERT INTO decision_traces (
      rep_id, lead_id, brand_id, turn_index, input_text, decision_layer, route_tier,
      action, domain, intent, nbas_json, gate_triggered, quote_version, context_version,
      tokens_estimated, tokens_saved, reply_text, is_critical_error, critical_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    normalizeRepId(trace.repId || 'main'),
    trace.leadId || null,
    trace.brandId || 'still_saigon',
    Number(trace.turnIndex || 1),
    String(trace.inputText || '').slice(0, 600),
    trace.decisionLayer || 'BE',
    trace.routeTier || 'L1',
    trace.action || 'CLARIFY',
    trace.domain || 'OPENING',
    trace.intent || '',
    JSON.stringify(trace.nbas || []),
    trace.gateTriggered || '',
    Number(trace.quoteVersion || 0),
    Number(trace.contextVersion || 1),
    Number(trace.tokensEstimated || 0),
    Number(trace.tokensSaved || 0),
    String(trace.replyText || '').slice(0, 1200),
    trace.isCriticalError ? 1 : 0,
    trace.criticalReason || '',
    now
  );
  return info.lastInsertRowid;
}

export function listDecisionTraces({ repId = 'main', leadId = null, limit = 40 } = {}) {
  if (leadId) {
    return db
      .prepare('SELECT * FROM decision_traces WHERE lead_id = ? ORDER BY id DESC LIMIT ?')
      .all(String(leadId), Number(limit));
  }
  return db
    .prepare('SELECT * FROM decision_traces WHERE rep_id = ? ORDER BY id DESC LIMIT ?')
    .all(normalizeRepId(repId), Number(limit));
}

export function saveEvaluationRun(run) {
  const now = getNowVnTimestamp();
  db.prepare(`
    INSERT OR REPLACE INTO evaluation_runs (
      run_code, mode, total_cases, passed_cases, pass_rate,
      regression_passed, regression_total, critical_errors, be_accuracy, avg_score, summary_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    run.runCode,
    run.mode || 'HARNESS_V2',
    Number(run.totalCases || 0),
    Number(run.passedCases || 0),
    Number(run.passRate || 0),
    Number(run.regressionPassed || 0),
    Number(run.regressionTotal || 8),
    Number(run.criticalErrors || 0),
    Number(run.beAccuracy || 0),
    Number(run.avgScore || 0),
    JSON.stringify(run.summary || {}),
    now
  );
  return db.prepare('SELECT * FROM evaluation_runs WHERE run_code = ?').get(run.runCode);
}

export function getLatestEvaluationRun() {
  return db.prepare('SELECT * FROM evaluation_runs ORDER BY id DESC LIMIT 1').get() || null;
}

export function listLearningProposals(repId = 'main', brandId = '') {
  const cleanRep = normalizeRepId(repId);
  if (brandId) {
    return db
      .prepare('SELECT * FROM learning_proposals WHERE rep_id = ? AND brand_id = ? ORDER BY id DESC LIMIT 50')
      .all(cleanRep, brandId);
  }
  return db
    .prepare('SELECT * FROM learning_proposals WHERE rep_id = ? ORDER BY id DESC LIMIT 50')
    .all(cleanRep);
}

export function createLearningProposal(repId, payload) {
  const cleanRep = normalizeRepId(repId);
  const now = getNowVnTimestamp();
  const info = db.prepare(`
    INSERT INTO learning_proposals (
      rep_id, brand_id, source, title, pattern_text, normalized_keywords,
      target_intent, target_action, confidence, status, regression_pass_rate,
      regression_total, regression_note, rule_version_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, 0, ?, ?)
  `).run(
    cleanRep,
    payload.brandId || 'still_saigon',
    payload.source || 'EXCEPTION_FALLBACK',
    payload.title || 'Mẫu hội thoại mới cần duyệt',
    payload.patternText || '',
    payload.normalizedKeywords || '',
    payload.targetIntent || 'CLARIFY',
    payload.targetAction || 'CLARIFY',
    Number(payload.confidence || 0.85),
    Number(payload.regressionPassRate || 100),
    Number(payload.regressionTotal || 8),
    payload.regressionNote || '',
    now,
    now
  );
  return db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(info.lastInsertRowid);
}

export function approveLearningProposal(proposalId, approvedBy = 'owner') {
  const prop = db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(Number(proposalId));
  if (!prop) return null;
  const now = getNowVnTimestamp();
  const ruleKey = `learned_${prop.id}`;
  const latest = db
    .prepare('SELECT MAX(version) as v FROM rule_versions WHERE brand_id = ? AND rule_key = ?')
    .get(prop.brand_id, ruleKey);
  const nextVer = (latest?.v || 0) + 1;
  const payloadObj = {
    keywords: String(prop.normalized_keywords || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    patternText: prop.pattern_text,
    targetIntent: prop.target_intent,
    targetAction: prop.target_action
  };
  const rv = db.prepare(`
    INSERT INTO rule_versions (brand_id, rule_key, version, action, payload_json, proposal_id, created_by, created_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
  `).run(prop.brand_id, ruleKey, nextVer, JSON.stringify(payloadObj), prop.id, approvedBy, now);
  db.prepare(`
    UPDATE learning_proposals
    SET status = 'APPROVED', rule_version_id = ?, approved_by = ?, updated_at = ?
    WHERE id = ?
  `).run(rv.lastInsertRowid, approvedBy, now, prop.id);
  return db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(prop.id);
}

export function rejectLearningProposal(proposalId, reason = 'Owner rejected') {
  const prop = db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(Number(proposalId));
  if (!prop) return null;
  const now = getNowVnTimestamp();
  db.prepare(`
    UPDATE learning_proposals
    SET status = 'REJECTED', regression_note = ?, updated_at = ?
    WHERE id = ?
  `).run(reason, now, prop.id);
  return db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(prop.id);
}

export function rollbackRuleVersion(proposalId, actor = 'owner') {
  const prop = db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(Number(proposalId));
  if (!prop) return null;
  const now = getNowVnTimestamp();
  const ruleKey = `learned_${prop.id}`;
  const latest = db
    .prepare('SELECT MAX(version) as v FROM rule_versions WHERE brand_id = ? AND rule_key = ?')
    .get(prop.brand_id, ruleKey);
  const nextVer = (latest?.v || 0) + 1;
  db.prepare(`
    INSERT INTO rule_versions (brand_id, rule_key, version, action, payload_json, proposal_id, rolled_back_from, created_by, created_at)
    VALUES (?, ?, ?, 'ROLLED_BACK', '{}', ?, ?, ?, ?)
  `).run(prop.brand_id, ruleKey, nextVer, prop.id, prop.rule_version_id || 0, actor, now);
  db.prepare(`
    UPDATE learning_proposals
    SET status = 'ROLLED_BACK', updated_at = ?
    WHERE id = ?
  `).run(now, prop.id);
  return db.prepare('SELECT * FROM learning_proposals WHERE id = ?').get(prop.id);
}
