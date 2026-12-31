import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  code INTEGER NOT NULL UNIQUE,              -- odamlarga ko'rinadigan raqamli ID
  role TEXT NOT NULL CHECK(role IN ('admin','partner','operator','courier')),
  name TEXT NOT NULL, login TEXT NOT NULL UNIQUE COLLATE NOCASE, phone TEXT NOT NULL DEFAULT '',
  pass TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','blocked')),
  region TEXT NOT NULL DEFAULT '',           -- kuryer hududi, bo'sh = barcha hududlar
  online INTEGER NOT NULL DEFAULT 0, seen_at INTEGER NOT NULL DEFAULT 0,
  last_assigned_at INTEGER NOT NULL DEFAULT 0, missed INTEGER NOT NULL DEFAULT 0,
  api_key TEXT UNIQUE, postback_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS offers(
  id INTEGER PRIMARY KEY,                    -- offer ID, 101 dan boshlanadi
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',           -- operator uchun suhbat matni
  price INTEGER NOT NULL, old_price INTEGER NOT NULL DEFAULT 0,
  payout INTEGER NOT NULL, operator_fee INTEGER NOT NULL, courier_fee INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS streams(
  id INTEGER PRIMARY KEY, partner_id INTEGER NOT NULL REFERENCES users(id),
  offer_id INTEGER NOT NULL REFERENCES offers(id), name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clicks(
  id INTEGER PRIMARY KEY, offer_id INTEGER NOT NULL, partner_id INTEGER, stream_id INTEGER,
  visitor TEXT NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS clicks_partner ON clicks(partner_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS clicks_unique ON clicks(offer_id, ifnull(partner_id,0), ifnull(stream_id,0), visitor, day);
CREATE TABLE IF NOT EXISTS leads(
  id INTEGER PRIMARY KEY, offer_id INTEGER NOT NULL REFERENCES offers(id),
  partner_id INTEGER REFERENCES users(id), stream_id INTEGER REFERENCES streams(id),
  source TEXT NOT NULL, sub_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL, phone TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  operator_id INTEGER REFERENCES users(id), last_operator_id INTEGER REFERENCES users(id),
  assigned_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER,
  courier_id INTEGER REFERENCES users(id),
  region TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL, payout INTEGER NOT NULL, operator_fee INTEGER NOT NULL, courier_fee INTEGER NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, confirmed_at INTEGER, closed_at INTEGER);
CREATE INDEX IF NOT EXISTS leads_status ON leads(status, next_at);
CREATE INDEX IF NOT EXISTS leads_partner ON leads(partner_id, created_at);
CREATE INDEX IF NOT EXISTS leads_operator ON leads(operator_id, status);
CREATE INDEX IF NOT EXISTS leads_courier ON leads(courier_id, status);
CREATE INDEX IF NOT EXISTS leads_phone ON leads(phone, offer_id, created_at);
-- bitta operatorda bir vaqtda faqat bitta faol vazifa
CREATE UNIQUE INDEX IF NOT EXISTS one_task ON leads(operator_id) WHERE status='assigned';
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, lead_id INTEGER REFERENCES leads(id), user_id INTEGER, action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_lead ON events(lead_id);
CREATE TABLE IF NOT EXISTS ledger(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), lead_id INTEGER, payout_id INTEGER,
  kind TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user_id);
CREATE TABLE IF NOT EXISTS payouts(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL,
  requisites TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, closed_at INTEGER);
CREATE TABLE IF NOT EXISTS cash(
  id INTEGER PRIMARY KEY, courier_id INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL,
  admin_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS postbacks(
  id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL, url TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending', next_at INTEGER NOT NULL, result TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export const DEFAULTS = {
  site_name: 'CPA Tarmoq',
  sla_minutes: 15,        // operator vazifani shu vaqtda yopmasa, boshqasiga o'tadi
  retry_minutes: 60,      // ko'tarmagan mijozga qayta qo'ng'iroq oralig'i
  max_attempts: 5,        // shuncha urinishdan keyin lid bekor bo'ladi
  offline_minutes: 5,     // panel yopilsa, operator shu vaqtdan keyin smenadan chiqadi
  duplicate_hours: 24,    // bir xil telefon + offer shu vaqt ichida dublikat
  min_payout: 50000,
};

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  const cache = new Map();
  const st = (sql) => { if (!cache.has(sql)) cache.set(sql, db.prepare(sql)); return cache.get(sql); };
  let depth = 0;
  return {
    get: (sql, ...a) => st(sql).get(...a),
    all: (sql, ...a) => st(sql).all(...a),
    run: (sql, ...a) => st(sql).run(...a),
    tx(fn) {
      if (depth) return fn();
      db.exec('BEGIN IMMEDIATE'); depth++;
      try { const r = fn(); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
      finally { depth--; }
    },
    settings() {
      const s = { ...DEFAULTS };
      for (const r of st('SELECT * FROM settings').all())
        if (r.key in DEFAULTS) s[r.key] = typeof DEFAULTS[r.key] === 'number' ? Number(r.value) : r.value;
      return s;
    },
    close: () => db.close(),
  };
}
