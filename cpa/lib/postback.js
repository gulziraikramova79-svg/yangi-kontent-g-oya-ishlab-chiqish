import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { bad } from './util.js';

// Hamkor kiritgan manzilga server so'rov yuboradi, shuning uchun ichki tarmoq yopiq.
const blocked = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(a, p, 'ipv4');
// IPv6 dan faqat ochiq (2000::/3) manzillarga ruxsat; 6to4 va Teredo yopiq
const v6ok = new net.BlockList(); v6ok.addSubnet('2000::', 3, 'ipv6');
const v6bad = new net.BlockList(); v6bad.addSubnet('2002::', 16, 'ipv6'); v6bad.addSubnet('2001::', 32, 'ipv6');
export const isPublicIp = (ip) => net.isIPv4(ip) ? !blocked.check(ip, 'ipv4')
  : net.isIPv6(ip) && v6ok.check(ip, 'ipv6') && !v6bad.check(ip, 'ipv6');

const safeLookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
  if (err) return cb(err);
  if (!list.length || list.some((x) => !isPublicIp(x.address))) return cb(new Error('ichki manzil taqiqlangan'));
  return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

export function checkUrl(v) {
  if (!v) return '';
  let u; try { u = new URL(v); } catch { bad("Postback manzili noto'g'ri"); }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(u.protocol) || u.username || (net.isIP(host) && !isPublicIp(host)) || host === 'localhost')
    bad("Postback manzili ochiq http(s) havola bo'lishi kerak");
  return v;
}

export const fillMacros = (tpl, vars) =>
  tpl.replace(/\{(\w+)\}/g, (m, k) => k in vars ? encodeURIComponent(vars[k] ?? '') : m);

export function send(url) {
  return new Promise((resolve) => {
    try {
      checkUrl(url);
      const req = (url.startsWith('https') ? https : http).get(url, { lookup: safeLookup, timeout: 8000 }, (res) => {
        res.destroy(); resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, result: 'HTTP ' + res.statusCode });
      });
      req.on('timeout', () => req.destroy(new Error('javob kelmadi')));
      req.on('error', (e) => resolve({ ok: false, result: e.message }));
    } catch (e) { resolve({ ok: false, result: e.message }); }
  });
}
