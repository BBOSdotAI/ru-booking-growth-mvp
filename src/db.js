import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRANDS, DEFAULT_BRAND_ID, getBrand } from './catalogData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DB_FILE || path.join(dataDir, 'vn_booking_crm.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS brand_settings (
    brand_id TEXT PRIMARY KEY,
    confirm_mode TEXT NOT NULL,
    is_default_bot_brand INTEGER DEFAULT 0,
    updated_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS utm_clicks (
    click_id TEXT PRIMARY KEY,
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
    confirmed_at TEXT DEFAULT '',
    checked_in_at TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );

  CREATE TABLE IF NOT EXISTS nurture_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id TEXT NOT NULL,
    lead_id TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    sku_code TEXT DEFAULT '',
    message_text TEXT NOT NULL,
    utm_url TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', '+7 hours'))
  );
`);

export function getNowVnTimestamp() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 19).replace('T', ' ');
}

export function ensureBrandSettingsRows() {
  const upsert = db.prepare(`
    INSERT OR IGNORE INTO brand_settings (brand_id, confirm_mode, is_default_bot_brand)
    VALUES (?, ?, ?)
  `);
  for (const b of BRANDS) {
    upsert.run(b.id, b.defaultConfirmMode, b.id === DEFAULT_BRAND_ID ? 1 : 0);
  }
}

export function getBrandSettings(brandId) {
  ensureBrandSettingsRows();
  const row = db.prepare('SELECT * FROM brand_settings WHERE brand_id = ?').get(brandId);
  if (row) return row;
  const brand = getBrand(brandId);
  return {
    brand_id: brand.id,
    confirm_mode: brand.defaultConfirmMode,
    is_default_bot_brand: brand.id === DEFAULT_BRAND_ID ? 1 : 0
  };
}

export function getDefaultBotBrandId() {
  ensureBrandSettingsRows();
  const row = db.prepare('SELECT brand_id FROM brand_settings WHERE is_default_bot_brand = 1 LIMIT 1').get();
  return row ? row.brand_id : DEFAULT_BRAND_ID;
}

export function setBrandSettings(brandId, { confirmMode, isDefaultBotBrand }) {
  ensureBrandSettingsRows();
  const now = getNowVnTimestamp();
  if (confirmMode && (confirmMode === 'AUTO_INVENTORY' || confirmMode === 'STAFF_APPROVAL')) {
    db.prepare('UPDATE brand_settings SET confirm_mode = ?, updated_at = ? WHERE brand_id = ?').run(confirmMode, now, brandId);
  }
  if (isDefaultBotBrand === true) {
    db.prepare('UPDATE brand_settings SET is_default_bot_brand = 0').run();
    db.prepare('UPDATE brand_settings SET is_default_bot_brand = 1, updated_at = ? WHERE brand_id = ?').run(now, brandId);
  }
  return getBrandSettings(brandId);
}
