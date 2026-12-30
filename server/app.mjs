// API nhỏ đứng giữa trang và Open-Meteo: kiểm đầu vào, lưu tạm, gộp lượt gọi trùng, giới hạn lượt gọi.
// Không thư viện ngoài. createApp() nhận fetch và đồng hồ từ bên ngoài để thử được mà không gọi mạng.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const HOURLY = 'temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day,apparent_temperature,relative_humidity_2m,uv_index,precipitation_probability,snowfall';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max';

class HttpError extends Error {
  constructor(status, reason, headers = {}) { super(reason); this.status = status; this.headers = headers; }
}

// Trang gốc gọi thẳng Open-Meteo. Bản do máy chủ này phát ra thì gọi /api. Trang đổi cấu trúc thì dừng ngay lúc khởi động.
export function pageForServer(html) {
  const swap = (s, from, to) => {
    if (s.split(from).length !== 2) throw new Error(`index.html: cần đúng một chỗ "${from}"`);
    return s.replace(from, to);
  };
  html = swap(html, `'${FORECAST}'`, `'/api/forecast'`);
  html = swap(html, `'${GEOCODE}'`, `'/api/geocode'`);
  return swap(html, 'connect-src https://api.open-meteo.com https://geocoding-api.open-meteo.com;', "connect-src 'self';");
}

// Số độ: chỉ nhận số thập phân thường, làm tròn hai số lẻ để các vị trí gần nhau dùng chung bản lưu.
function degrees(q, name, max) {
  const raw = q.get(name) ?? '';
  if (!/^-?\d{1,3}(\.\d{1,10})?$/.test(raw) || Math.abs(+raw) > max) throw new HttpError(400, `${name} must be a number from -${max} to ${max}`);
  return (Math.round(+raw * 100) / 100 || 0).toFixed(2);
}

const routes = {
  '/api/forecast'(q) {
    const lat = degrees(q, 'latitude', 90), lon = degrees(q, 'longitude', 180);
    return {
      url: `${FORECAST}?latitude=${lat}&longitude=${lon}&hourly=${HOURLY}&daily=${DAILY}&timezone=auto&forecast_days=10`,
      ttl: 10 * 60e3,
      valid: j => Array.isArray(j?.hourly?.time) && Array.isArray(j?.daily?.time),
    };
  },
  '/api/geocode'(q) {
    const name = (q.get('name') ?? '').trim().normalize('NFC');
    if (name.length < 2 || name.length > 80) throw new HttpError(400, 'name must be 2 to 80 characters');
    const language = q.get('language') === 'en' ? 'en' : 'vi';
    return {
      url: `${GEOCODE}?name=${encodeURIComponent(name.toLowerCase())}&count=6&language=${language}&format=json`,
      ttl: 24 * 3600e3,
      valid: j => j !== null && typeof j === 'object' && (j.results === undefined || Array.isArray(j.results)),
    };
  },
};

export function createApp({
  html, files = {}, fetch = globalThis.fetch, now = Date.now,
  timeoutMs = 8000, maxEntries = 500, staleMs = 6 * 3600e3, limit = 60, windowMs = 60e3,
} = {}) {
  const page = pageForServer(html);
  const cache = new Map();    // url -> {body, at}
  const pending = new Map();  // url -> Promise, gộp các lượt gọi trùng đang chạy
  const visitors = new Map(); // địa chỉ -> {n, until}

  function checkLimit(ip) {
    const t = now();
    if (visitors.size > 10000) for (const [k, v] of visitors) if (v.until <= t) visitors.delete(k);
    let v = visitors.get(ip);
    if (!v || v.until <= t) visitors.set(ip, v = { n: 0, until: t + windowMs });
    if (++v.n > limit) throw new HttpError(429, 'too many requests', { 'retry-after': String(Math.ceil((v.until - t) / 1000)) });
  }

  async function callUpstream({ url, valid }) {
    let r;
    try { r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }); }
    catch (e) { throw e.name === 'TimeoutError' ? new HttpError(504, 'Open-Meteo took too long') : new HttpError(502, 'cannot reach Open-Meteo'); }
    if (!r.ok) throw new HttpError(502, `Open-Meteo answered ${r.status}`);
    let j;
    try { j = await r.json(); }
    catch (e) { throw e.name === 'TimeoutError' ? new HttpError(504, 'Open-Meteo took too long') : new HttpError(502, 'Open-Meteo sent invalid data'); }
    if (!valid(j)) throw new HttpError(502, 'Open-Meteo sent invalid data');
    const body = JSON.stringify(j);
    cache.delete(url); cache.set(url, { body, at: now() });
    if (cache.size > maxEntries) cache.delete(cache.keys().next().value);
    return body;
  }

  async function get(job) {
    const hit = cache.get(job.url);
    if (hit && now() - hit.at < job.ttl) return { body: hit.body, state: 'HIT', age: now() - hit.at };
    let p = pending.get(job.url);
    if (!p) {
      p = callUpstream(job).finally(() => pending.delete(job.url));
      pending.set(job.url, p);
    }
    try { return { body: await p, state: 'MISS', age: 0 }; }
    catch (e) {
      // Open-Meteo hỏng: thà đưa bản cũ, có ghi rõ là cũ, còn hơn không có gì.
      if (hit && now() - hit.at < job.ttl + staleMs) return { body: hit.body, state: 'STALE', age: now() - hit.at };
      throw e;
    }
  }

  return createServer(async (req, res) => {
    const send = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const json = (status, value, headers) => send(status, 'application/json; charset=utf-8', typeof value === 'string' ? value : JSON.stringify(value), { 'cache-control': 'no-store', ...headers });
    try {
      let u;
      try { u = new URL(req.url, 'http://localhost'); } catch { throw new HttpError(400, 'bad address'); }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'only GET is allowed', { allow: 'GET, HEAD' });
      if (u.pathname === '/' || u.pathname === '/index.html') return send(200, 'text/html; charset=utf-8', page, { 'cache-control': 'no-cache' });
      if (Object.hasOwn(files, u.pathname)) return send(200, files[u.pathname].type, files[u.pathname].body, { 'cache-control': 'no-cache' });
      if (u.pathname === '/api/health') return json(200, { ok: true, cached: cache.size });
      const route = Object.hasOwn(routes, u.pathname) && routes[u.pathname];
      if (!route) throw new HttpError(404, 'not found');
      checkLimit(req.socket.remoteAddress);
      const out = await get(route(u.searchParams));
      json(200, out.body, { 'x-cache': out.state, age: String(Math.floor(out.age / 1000)) });
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      json(e.status ?? 500, { error: true, reason: e instanceof HttpError ? e.message : 'server error' }, e.headers);
    }
  });
}

export const loadPage = () => readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Danh sách cố định: máy chủ không bao giờ đọc file theo địa chỉ người dùng gõ.
export const loadFiles = () => Object.fromEntries([
  ['/manifest.webmanifest', 'application/manifest+json'], ['/sw.js', 'text/javascript; charset=utf-8'],
  ['/icons/icon-192.png', 'image/png'], ['/icons/icon-512.png', 'image/png'], ['/icons/apple-touch-icon.png', 'image/png'],
].map(([path, type]) => [path, { type, body: readFileSync(new URL('..' + path, import.meta.url)) }]));
