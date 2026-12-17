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
  if (row) return row;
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
    bank_holder: 'CONG TY BUSYNEZZ DEMO'
  };
}

export function getDefaultBotBrandId(repId = 'main') {
  const cleanRep = normalizeRepId(repId);
  ensureBrandSettingsRows(cleanRep);
  const row = db
    .prepare('SELECT brand_id FROM rep_brand_settings WHERE rep_id = ? AND is_default_bot_brand = 1 LIMIT 1')
    .get(cleanRep);
  return row ? row.brand_id : DEFAULT_BRAND_ID;
}

export function setBrandSettings(brandId, { confirmMode, isDefaultBotBrand, requireDeposit, depositPercent, depositFixedVnd }, repId = 'main') {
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
