// Thử API bằng Open-Meteo giả. Không bài nào gọi mạng thật.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadFiles, loadPage, pageForServer } from './app.mjs';

const GOOD = { hourly: { time: ['2026-01-01T00:00'] }, daily: { time: ['2026-01-01'] } };
const reply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

async function start(t, upstream = () => reply(GOOD), opts = {}) {
  const calls = [], clock = { t: 1e12 };
  const app = createApp({
    html: loadPage(), files: loadFiles(), now: () => clock.t,
    fetch: async (url, o) => { calls.push(url); return upstream(url, o, calls.length); }, ...opts,
  });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); app.closeAllConnections(); });
  const base = `http://127.0.0.1:${app.address().port}`;
  return { calls, clock, get: (p, o) => fetch(base + p, o) };
}
const F = '/api/forecast?latitude=16.05&longitude=108.2';

test('dự báo: trả đúng dữ liệu, tự ghép tham số gửi Open-Meteo', async t => {
  const s = await start(t), r = await s.get(F + '&hourly=evil&forecast_days=999');
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), GOOD); assert.equal(r.headers.get('x-cache'), 'MISS');
  const u = new URL(s.calls[0]);
  assert.equal(u.origin, 'https://api.open-meteo.com');
  assert.equal(u.searchParams.get('latitude'), '16.05'); assert.equal(u.searchParams.get('longitude'), '108.20');
  assert.equal(u.searchParams.get('forecast_days'), '10'); assert.ok(!s.calls[0].includes('evil'));
});

test('lưu tạm: gọi lại trong 10 phút không hỏi Open-Meteo, quá 10 phút thì hỏi lại', async t => {
  const s = await start(t); await s.get(F);
  s.clock.t += 10 * 60e3 - 1; let r = await s.get(F);
  assert.equal(r.headers.get('x-cache'), 'HIT'); assert.equal(r.headers.get('age'), '599'); assert.equal(s.calls.length, 1);
  s.clock.t += 1; r = await s.get(F);
  assert.equal(r.headers.get('x-cache'), 'MISS'); assert.equal(s.calls.length, 2);
});

test('hai vị trí sát nhau dùng chung bản lưu', async t => {
  const s = await start(t); await s.get(F); await s.get('/api/forecast?latitude=16.0512&longitude=108.1999');
  assert.equal(s.calls.length, 1);
});

test('mười người hỏi cùng lúc chỉ tốn một lượt gọi', async t => {
  let open; const gate = new Promise(r => { open = r; });
  const s = await start(t, async () => { await gate; return reply(GOOD); });
  const all = Array.from({ length: 10 }, () => s.get(F)); setTimeout(open, 80);
  for (const r of await Promise.all(all)) assert.equal(r.status, 200);
  assert.equal(s.calls.length, 1);
});

test('đầu vào sai: 400 và không gọi ra ngoài', async t => {
  const s = await start(t);
  for (const q of ['', 'latitude=16', 'latitude=91&longitude=0', 'latitude=0&longitude=180.1', 'latitude=abc&longitude=0', 'latitude=1e1&longitude=0', 'latitude=&longitude=0', 'latitude=0x10&longitude=0', 'latitude=NaN&longitude=0'])
    assert.equal((await s.get('/api/forecast?' + q)).status, 400, q);
  for (const q of ['', 'name=a', 'name=%20%20a%20', 'name=' + 'x'.repeat(81)]) assert.equal((await s.get('/api/geocode?' + q)).status, 400, q);
  assert.equal(s.calls.length, 0);
});

test('biên hợp lệ: cực và kinh tuyến 180', async t => {
  const s = await start(t);
  for (const q of ['latitude=90&longitude=180', 'latitude=-90&longitude=-180', 'latitude=-0.001&longitude=0']) assert.equal((await s.get('/api/forecast?' + q)).status, 200, q);
  assert.ok(s.calls[2].includes('latitude=0.00&'));
});

test('tìm thành phố: mã hoá tên, khoá tham số, không phân biệt hoa thường', async t => {
  const s = await start(t, () => reply({ results: [{ name: 'Huế' }] }));
  const r = await s.get('/api/geocode?name=' + encodeURIComponent('Huế&count=99') + '&language=fr');
  assert.equal((await r.json()).results[0].name, 'Huế');
  const u = new URL(s.calls[0]);
  assert.equal(u.searchParams.get('name'), 'huế&count=99'); assert.equal(u.searchParams.get('count'), '6'); assert.equal(u.searchParams.get('language'), 'vi');
  await s.get('/api/geocode?name=' + encodeURIComponent('HUẾ&COUNT=99')); assert.equal(s.calls.length, 1);
});

test('tìm thành phố không có kết quả vẫn là 200', async t => {
  const s = await start(t, () => reply({ generationtime_ms: 1 }));
  assert.equal((await s.get('/api/geocode?name=zzzz')).status, 200);
});

for (const [ten, up, ma] of [
  ['trả lỗi 500', () => reply('x', 500), 502], ['trả 429', () => reply('{}', 429), 502], ['trả chữ không phải JSON', () => reply('<html>'), 502],
  ['trả JSON thiếu trường', () => reply({ a: 1 }), 502], ['trả null', () => reply('null'), 502], ['mất kết nối', () => { throw new TypeError('fetch failed'); }, 502],
]) test(`Open-Meteo ${ten}: báo ${ma}, không lưu bản hỏng`, async t => {
  const s = await start(t, (u, o, n) => n === 1 ? up() : reply(GOOD));
  const r = await s.get(F); assert.equal(r.status, ma); assert.equal((await r.json()).error, true);
  assert.equal((await s.get(F)).status, 200);
});

test('Open-Meteo treo: báo 504 sau thời hạn', async t => {
  const s = await start(t, (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))), { timeoutMs: 50 });
  assert.equal((await s.get(F)).status, 504);
});

test('Open-Meteo hỏng mà có bản cũ: đưa bản cũ và ghi STALE; cũ quá thì báo lỗi', async t => {
  const s = await start(t, (u, o, n) => n === 1 ? reply(GOOD) : reply('x', 503)); await s.get(F);
  s.clock.t += 3600e3; const r = await s.get(F);
  assert.equal(r.status, 200); assert.equal(r.headers.get('x-cache'), 'STALE'); assert.equal(r.headers.get('age'), '3600');
  s.clock.t += 6 * 3600e3; assert.equal((await s.get(F)).status, 502);
});

test('giới hạn lượt gọi: vượt thì 429 kèm retry-after, hết phút thì gọi lại được', async t => {
  const s = await start(t, undefined, { limit: 3 });
  for (let i = 0; i < 3; i++) assert.equal((await s.get(F)).status, 200);
  const r = await s.get(F); assert.equal(r.status, 429); assert.equal(r.headers.get('retry-after'), '60');
  assert.equal((await s.get('/')).status, 200); assert.equal((await s.get('/api/health')).status, 200);
  s.clock.t += 60e3; assert.equal((await s.get(F)).status, 200);
});

test('bản lưu không phình quá mức', async t => {
  const s = await start(t, undefined, { maxEntries: 2 });
  for (const la of [1, 2, 3]) await s.get(`/api/forecast?latitude=${la}&longitude=0`);
  assert.equal((await (await s.get('/api/health')).json()).cached, 2);
  await s.get('/api/forecast?latitude=1&longitude=0'); assert.equal(s.calls.length, 4);
});

test('trang do máy chủ phát chỉ gọi về /api', async t => {
  const s = await start(t), r = await s.get('/'), h = await r.text();
  assert.match(r.headers.get('content-type'), /text\/html/); assert.ok(h.includes("'/api/forecast'") && h.includes("'/api/geocode'"));
  assert.ok(h.includes("connect-src 'self';")); assert.ok(!h.includes('api.open-meteo.com'));
});

test('index.html đổi cấu trúc thì báo ngay', () => assert.throws(() => pageForServer('<html></html>'), /cần đúng một chỗ/));

test('đường dẫn lạ 404, phương thức lạ 405, không lộ file', async t => {
  const s = await start(t);
  for (const p of ['/package.json', '/server/app.mjs', '/..%2fpackage.json', '/api/toString', '/api']) assert.equal((await s.get(p)).status, 404, p);
  const r = await s.get(F, { method: 'POST' }); assert.equal(r.status, 405); assert.equal(r.headers.get('allow'), 'GET, HEAD');
  assert.equal(s.calls.length, 0);
});

test('phát đủ file để cài lên điện thoại, biểu tượng khai trong manifest có thật', async t => {
  const s = await start(t), m = await (await s.get('/manifest.webmanifest')).json();
  assert.equal(m.display, 'standalone');
  for (const p of ['sw.js', 'icons/apple-touch-icon.png', ...m.icons.map(i => i.src)]) assert.equal((await s.get('/' + p)).status, 200, p);
  assert.match((await s.get('/sw.js')).headers.get('content-type'), /javascript/);
});

test('máy chủ hỏi đúng những trường mà trang cần', async t => {
  const s = await start(t); await s.get(F);
  const q = new URL(s.calls[0]).searchParams, html = loadPage(), field = html.match(/const FIELD = \{(.+?)\};/)[1];
  assert.equal(q.get('hourly'), [...field.matchAll(/'(\w+)'/g)].map(m => m[1]).join());
  assert.equal(q.get('daily'), html.match(/DV = '([\w,]+)'/)[1]);
  assert.match(q.get('hourly'), /apparent_temperature,relative_humidity_2m,uv_index,precipitation_probability,snowfall$/);
});
