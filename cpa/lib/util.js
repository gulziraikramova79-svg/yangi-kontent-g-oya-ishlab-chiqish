import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const bad = (msg, status = 400) => { throw new HttpError(status, msg); };
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const token = (n = 32) => randomBytes(n).toString('hex');

export function hashPass(p) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + scryptSync(p, salt, 32).toString('hex');
}
export function checkPass(p, stored) {
  const [s, h] = stored.split(':');
  return timingSafeEqual(scryptSync(p, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'));
}

export const REGIONS = ['Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Namangan',
  'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo', 'Xorazm'];

/** O'zbekiston raqamini +998XXXXXXXXX ko'rinishiga keltiradi. */
export function phone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  if (!/^998\d{9}$/.test(d)) bad("Telefon raqami noto'g'ri. Namuna: +998 90 123 45 67");
  return '+' + d;
}
export const maskPhone = (p) => p.slice(0, 6) + '•••••' + p.slice(-2);

export function str(v, label, { min = 0, max = 200 } = {}) {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (s.length < min) bad(min === 1 ? `${label}: to'ldirilmagan` : `${label}: kamida ${min} ta belgi`);
  if (s.length > max) bad(`${label}: ${max} belgidan oshmasin`);
  return s;
}
export function int(v, label, { min = 0, max = 1e10 } = {}) {
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isInteger(n) || n < min || n > max) bad(`${label}: ${min} dan ${max} gacha butun son kiriting`);
  return n;
}

// O'zbekiston vaqti doim UTC+5
export const TZ = 5 * 3600e3;
export const dayOf = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
export const dayStart = (ms) => Math.floor((ms + TZ) / 864e5) * 864e5 - TZ;

/** Oddiy xotiradagi limit: `max` ta urinish / `ms` oyna. */
export function limiter(max, ms) {
  const m = new Map();
  return {
    hit(key) {
      const now = Date.now();
      if (m.size > 10000) for (const [k, v] of m) if (v.until < now) m.delete(k);
      let e = m.get(key);
      if (!e || e.until < now) m.set(key, e = { n: 0, until: now + ms });
      return ++e.n <= max;
    },
    reset: (key) => m.delete(key),
  };
}
