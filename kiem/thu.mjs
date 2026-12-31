// Bài thử tự động cho index.html. KHÔNG gọi mạng thật: fetch bị thay bằng bản giả ngay trong trang,
// và mọi địa chỉ open-meteo.com còn bị chặn thêm ở tầng mạng của Chrome cho chắc.
// Chạy: node kiem/thu.mjs        (cần máy chủ tạm ở cổng 8460, xem README)
import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { openPage } from './chrome.mjs';
import { SO_LIEU } from './so-lieu.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const FILE = join(here, '..', 'index.html');
const BASE = process.env.PW_URL || 'http://127.0.0.1:8460/index.html';
const FC_URL = 'https://api.open-meteo.com/v1/forecast?latitude=16.05&longitude=108.2&hourly=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day,apparent_temperature,relative_humidity_2m,uv_index,precipitation_probability,snowfall&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=10';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'DAT   ' : 'HONG  ') + name + (cond ? '' : '  -> ' + extra)); };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'co ' + JSON.stringify(got) + ', can ' + JSON.stringify(want));

// ---- fetch giả, cài trước khi trang chạy. Chế độ nằm trong sessionStorage nên giữ được qua lần tải lại.
// Có tuỳ chọn mau thì dự báo lấy từ so-lieu.mjs (mười ngày cố định), không thì lấy từ __fc (mười ngày tính từ hôm nay).
const STUB = `(() => {
  window.__calls = []; window.__xss = 0;
  const p2 = n => (n < 10 ? '0' : '') + n;
  const offFor = u => /longitude=139\\.65/.test(u) ? 32400 : /longitude=-74\\.01/.test(u) ? -18000 : /longitude=-0\\.13/.test(u) ? 0 : 25200;
  window.__fc = u => {
    const off = offFor(u), now = new Date(Date.now() + off * 1000);
    const j = {utc_offset_seconds: off, hourly_units: {temperature_2m: '°C'}, hourly: {time: [], temperature_2m: [], weather_code: [], cloud_cover: [], precipitation: [], wind_speed_10m: [], is_day: []}, daily: {time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], sunrise: [], sunset: []}};
    for (let d = 0; d < 10; d++) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d)).toISOString().slice(0, 10);
      j.daily.time.push(dt); j.daily.weather_code.push(d === 1 ? 63 : 2); j.daily.temperature_2m_max.push(20 + d); j.daily.temperature_2m_min.push(5 + d);
      j.daily.sunrise.push(dt + 'T06:10'); j.daily.sunset.push(dt + 'T17:20');
      for (let h = 0; h < 24; h++) { j.hourly.time.push(dt + 'T' + p2(h) + ':00'); j.hourly.temperature_2m.push(Math.round((10 + d + h / 10) * 10) / 10); j.hourly.weather_code.push(2); j.hourly.cloud_cover.push(40); j.hourly.precipitation.push(0); j.hourly.wind_speed_10m.push(9); j.hourly.is_day.push(h > 6 && h < 17 ? 1 : 0); }
    }
    return j;
  };
  window.__geo = u => /name=zz/.test(u) ? {generationtime_ms: 1} : {results: [
    {id: 1, name: 'Huế', latitude: 16.46190, longitude: 107.59546, country: 'Việt Nam', admin1: 'Thừa Thiên Huế', timezone: 'Asia/Ho_Chi_Minh'},
    {id: 2, name: '<img src=x onerror="window.__xss=1">', latitude: 1.23456, longitude: 2.34567, country: '<b>dam</b>', admin1: 'X'},
    {id: 3, name: 'Thieu toa do'}
  ]};
  const res = (body, status) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {status: status || 200, headers: {'content-type': 'application/json'}});
  window.fetch = async (u, o) => {
    u = String(u); window.__calls.push(u);
    const m = sessionStorage.getItem('net') || 'ok';
    if (m === 'fail') throw new TypeError('Failed to fetch');
    if (m === 'http500') return res('oops', 500);
    if (m === 'badjson') return res('<html>');
    if (m === 'hang') return new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    await new Promise(r => setTimeout(r, 30));
    return u.includes('geocoding-api') ? res(window.__geo(u)) : window.__duBao ? window.__duBao(u) : res(window.__fc(u));
  };
})();`;

const waitFor = async (page, expr, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    try { if (await page.evaluate(`!!(${expr})`)) return true; } catch {}
    if (Date.now() > end) return false;
    await sleep(40);
  }
};
const READY = "document.readyState === 'complete' && window.pixelWeather && !window.pixelWeather.state.busy";
async function go(page, url) { await page.send('Page.navigate', { url }); await sleep(60); return waitFor(page, READY); }
async function open(url, { w = 1280, h = 800, pre = '', stub = true, mau = false, media } = {}) {
  const page = await openPage('about:blank', { width: w, height: h });
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*open-meteo.com*'] });
  if (media) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: media }] });
  if (stub || pre) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: (mau ? SO_LIEU + '\n__doiNgay();\n' : '') + (stub ? STUB : '') + pre });
  await go(page, url);
  return page;
}
const T = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
const hidden = (page, id) => page.evaluate(`(e => !e || e.hidden || e.getClientRects().length === 0)(document.getElementById(${JSON.stringify(id)}))`);
const center = (page, sel) => page.evaluate(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(document.querySelector(${JSON.stringify(sel)}))`);
async function click(page, sel) {
  const [x, y] = await center(page, sel);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await sleep(30);
}
async function drag(page, x0, y, x1) {
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / 8, y, button: 'left', buttons: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(30);
}
async function key(page, k, code, text) {
  const base = { key: k, code: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, ...(text ? { text } : {}) };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(30);
}
const HINT = 'Kiểm tra mạng hoặc đợi một lát, rồi bấm Thử lại.';
const errs = [];
const done = async (page, name) => { if (page.errors.length) errs.push(name + ': ' + page.errors.join(' | ')); await page.close(); };
const cityClock = (tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const near = (shown, want) => { const m = s => +s.slice(0, 2) * 60 + +s.slice(3, 5); const d = Math.abs(m(shown) - m(want)); return d <= 1 || d >= 1439; };
const hhmm = s => (s.match(/(\d\d:\d\d)/) || [])[1] || '';

// ================= A. Tệp =================
{
  const src = readFileSync(FILE, 'utf8'), kb = Buffer.byteLength(src) / 1024;
  ok('A1 tệp dưới 120 KB (' + kb.toFixed(1) + ' KB)', kb < 120);
  ok('A2 không có đường dẫn thư mục nhà hay tên người', !/\/Users\/|\/home\//i.test(src) && !src.toLowerCase().includes(userInfo().username.toLowerCase()));
  const urls = [...new Set(src.match(/https?:\/\/[^\s'"<>)]+/g) || [])];
  ok('A3 chỉ nhắc tới địa chỉ của Open-Meteo', urls.every(u => /^https:\/\/(api\.|geocoding-api\.)?open-meteo\.com(\/|;|$)/.test(u)), urls.join(' '));
  ok('A4 không dùng innerHTML, định vị, cookie, eval', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|geolocation|document\.cookie|eval\(|sendBeacon/.test(src));
  ok('A5 không nạp tệp ngoài (script src, link stylesheet, @import, url())', !/<script[^>]+src=|rel=["']?stylesheet|@import|url\(/i.test(src));
  ok('A6 có CSP chỉ cho nối tới hai máy chủ Open-Meteo', /connect-src https:\/\/api\.open-meteo\.com https:\/\/geocoding-api\.open-meteo\.com;/.test(src) && /default-src 'none'/.test(src));
  const left = src.match(/demo|mẫu|sample|bịa/gi) || [];
  ok('A7 trang không còn chữ nào về chế độ mẫu, không còn đường nào mở số liệu giả', left.length === 0, left.join(' '));
}

// ================= B. Kéo, phím, ngày, đơn vị, ngôn ngữ =================
{
  const page = await open(BASE + '?d=0&h=12&tick=0', { mau: true });
  eq('B1 gọi đúng một yêu cầu dự báo', await page.evaluate('__calls'), [FC_URL]);
  eq('B2 cụm nút góc phải chỉ có °C và EN, cao bằng nhau, thẳng mép với số nhiệt độ', await page.evaluate("(() => { const b = [...document.querySelectorAll('#tools button')], r = b.map(e => e.getBoundingClientRect()), R = document.getElementById('R').getBoundingClientRect(); return [b.map(e => e.textContent), r[0].height === r[1].height && r[0].top === r[1].top, Math.abs(r[1].right - R.right) < 1]; })()"), [['°C', 'EN'], true, true]);
  eq('B3 tên nơi và địa danh là của thành phố đang xem', [await T(page, 'cityName'), await page.evaluate('pixelWeather.scene().lm')], ['Đà Nẵng', await page.evaluate('pixelWeather.lmNear(16.05, 108.2)')]);
  eq('B4 12:00 ngày quang: mô tả', await T(page, 'desc'), 'Trời quang');
  ok('B5 12:00: giờ đang xem', (await T(page, 'when')).includes('12:00'), await T(page, 'when'));
  eq('B6 12:00: nhiệt độ', await page.evaluate("document.getElementById('temp').getAttribute('aria-label')"), '30 độ C');
  ok('B7 lần đầu có gợi ý kéo ngang', !(await hidden(page, 'hint')) && (await T(page, 'hint')).includes('Kéo ngang để đi qua một ngày'));
  eq('B8 đủ 10 ô ngày ở màn rộng', await page.evaluate("[...document.querySelectorAll('#days .d')].filter(e => e.getClientRects().length).length"), 10);

  await drag(page, 400, 300, 720); // 320/1280 bề ngang = 6 giờ
  ok('B9 kéo chuột sang phải 1/4 màn: 12:00 -> 18:00', (await T(page, 'when')).includes('18:00'), await T(page, 'when'));
  ok('B10 kéo xong thì gợi ý tự ẩn', await hidden(page, 'hint'));
  await drag(page, 720, 300, 400);
  ok('B11 kéo ngược lại: về 12:00', (await T(page, 'when')).includes('12:00'), await T(page, 'when'));
  await drag(page, 100, 300, 100 + 1280 * 13 / 24);
  ok('B12 kéo quá nửa đêm thì sang ngày kế (01:00 Thứ Năm)', /Thứ Năm.*01:00/.test(await T(page, 'when')), await T(page, 'when'));
  eq('B13 ô ngày thứ hai được chọn', await page.evaluate("[...document.querySelectorAll('#days .d')].findIndex(e => e.getAttribute('aria-pressed') === 'true')"), 1);
  await drag(page, 1200, 300, 0); await drag(page, 1200, 300, 0);
  ok('B14 kéo lùi quá đầu dải thì dừng ở 00:00 ngày đầu', /Thứ Tư.*00:00/.test(await T(page, 'when')), await T(page, 'when'));

  await page.evaluate('document.activeElement && document.activeElement.blur()');
  await key(page, 'ArrowRight', 39); await key(page, 'ArrowRight', 39);
  ok('B15 phím mũi tên phải hai lần: 02:00', (await T(page, 'when')).includes('02:00'), await T(page, 'when'));
  await key(page, 'ArrowLeft', 37);
  ok('B16 phím mũi tên trái: 01:00', (await T(page, 'when')).includes('01:00'), await T(page, 'when'));
  await page.evaluate("(e => { e.value = 750; e.dispatchEvent(new Event('input', {bubbles: true})); })(document.getElementById('hr'))");
  ok('B17 thanh giờ: đặt 12:30', (await T(page, 'when')).includes('12:30'), await T(page, 'when'));
  await key(page, 'ArrowLeft', 37);
  ok('B18 từ 12:30 bấm trái thì về đúng 12:00', (await T(page, 'when')).includes('12:00'), await T(page, 'when'));
  ok('B19 thanh giờ có nhãn và đọc được giờ', await page.evaluate("(e => e.getAttribute('aria-label') === 'Giờ trong ngày' && e.getAttribute('aria-valuetext').startsWith('12:00, 30 độ C, Trời quang'))(document.getElementById('hr'))"));

  await page.evaluate("(e => { e.value = 960; e.dispatchEvent(new Event('input', {bubbles: true})); })(document.getElementById('hr'))");
  await click(page, '#days .d:nth-child(4)');
  eq('B20 bấm ngày thứ tư lúc 16:00: Dông', await T(page, 'desc'), 'Dông');
  ok('B21 ngày đổi, giờ giữ nguyên', /Thứ Bảy.*16:00/.test(await T(page, 'when')), await T(page, 'when'));
  eq('B22 ô ngày: nhãn đọc màn hình', await page.evaluate("document.querySelector('#days .d:nth-child(4)').getAttribute('aria-label')"), 'Thứ Bảy, 25/4: Dông, cao nhất 29, thấp nhất 24 độ C');
  await click(page, '#days .d:nth-child(5)');
  await page.evaluate("(e => { e.value = 390; e.dispatchEvent(new Event('input', {bubbles: true})); })(document.getElementById('hr'))");
  eq('B23 ngày thứ năm 06:30: Sương mù', await T(page, 'desc'), 'Sương mù');
  await click(page, '#days .d:nth-child(6)');
  eq('B24 ngày thứ sáu: tuyết lớn, nhiệt độ âm hiện đúng', [await T(page, 'desc'), await page.evaluate("document.querySelector('#days .d:nth-child(6)').textContent")], ['Tuyết rơi dày', 'Thứ 21°-4°']);

  await click(page, '#days .d:nth-child(1)');
  await page.evaluate("(e => { e.value = 720; e.dispatchEvent(new Event('input', {bubbles: true})); })(document.getElementById('hr'))");
  await click(page, '#unitBtn');
  eq('B25 đổi sang °F: 30,3°C -> 87°F', [await page.evaluate("document.getElementById('temp').getAttribute('aria-label')"), await T(page, 'unitBtn')], ['87 độ F', '°F']);
  eq('B26 °F ở dải ngày: 31/24°C -> 88/75', await page.evaluate("document.querySelector('#days .d').textContent"), 'Thứ 488°75°');
  await click(page, '#langBtn');
  eq('B27 đổi sang tiếng Anh', [await T(page, 'desc'), (await T(page, 'upd')).slice(0, 7), await T(page, 'cityName'), await page.evaluate('document.documentElement.lang'), await T(page, 'langBtn'), await T(page, 'nowBtn')], ['Clear sky', 'Updated', 'Da Nang', 'en', 'VI', 'Now']);
  ok('B28 tiếng Anh: thứ trong tuần', (await T(page, 'when')).includes('Wednesday'), await T(page, 'when'));

  await go(page, BASE + '?d=0&h=12&tick=0');
  eq('B29 tải lại: vẫn nhớ °F và tiếng Anh', [await T(page, 'unitBtn'), await page.evaluate('document.documentElement.lang'), await T(page, 'desc')], ['°F', 'en', 'Clear sky']);
  ok('B30 tải lại: gợi ý không hiện lại', await hidden(page, 'hint'));
  await click(page, '#langBtn'); await click(page, '#unitBtn');

  await click(page, '#nowBtn');
  const want = cityClock('Asia/Ho_Chi_Minh');
  ok('B31 nút Bây giờ: về giờ hiện tại của thành phố ' + want, near(hhmm(await T(page, 'when')), want), await T(page, 'when'));

  // hàm vẽ thuần: cùng đầu vào thì cùng từng điểm ảnh
  const h = await page.evaluate(`(() => { const pw = pixelWeather, H = b => { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return h >>> 0; };
    const sc = {h: 14, sr: 5.7, ss: 17.8, cloud: .9, rain: .7, storm: 0, wind: 20, moon: .2, tick: 7, seed: 7}, a = new Uint32Array(320 * 200), b = new Uint32Array(320 * 200), c = new Uint32Array(320 * 200), d = new Uint32Array(320 * 200);
    pw.render(a, 320, 200, sc); pw.render(new Uint32Array(200 * 400), 200, 400, {...sc, seed: 99}); pw.render(b, 320, 200, {...sc}); pw.render(c, 320, 200, {...sc, tick: 8}); pw.render(d, 320, 200, {...sc, h: 14.5});
    return [H(a), H(b), H(c), H(d)]; })()`);
  ok('B32 hàm vẽ thuần: vẽ lại cùng đầu vào ra y hệt', h[0] === h[1], h.join(','));
  ok('B33 khác khung hình hoặc khác giờ thì ảnh khác', h[0] !== h[2] && h[0] !== h[3], h.join(','));
  const crash = await page.evaluate(`(() => { try { const pw = pixelWeather; for (const [W, H] of [[64, 64], [120, 300], [640, 200], [33, 17], [195, 422]]) for (const sc of [{h: 0, sr: 6, ss: 18}, {h: 23.99, sr: 12, ss: 12, snow: 1, fog: 1}, {h: 12, sr: -6, ss: 30, storm: 1, rain: 1, cloud: 1, wind: 200, tick: 999999}, {h: 6, sr: 6, ss: 18, driz: 1, rain: .3, cloud: 2, moon: 5, seed: -3}]) pw.render(new Uint32Array(W * H), W, H, sc); return ''; } catch (e) { return String(e); } })()`);
  eq('B34 hàm vẽ không vỡ ở cỡ lạ và số liệu quá khổ', crash, '');
  const nr = await page.evaluate(`(() => { const pw = pixelWeather, j = __mauNgay(), out = []; j.hourly.temperature_2m[5] = null; j.hourly.weather_code[5] = null; j.daily.sunrise[2] = j.daily.sunset[2] = '2026-04-24T00:00'; j.hourly.is_day.fill(0, 48, 72); j.daily.sunrise[3] = null;
    const D = pw.norm(j); out.push(D.t[5] === null, D.days[2].sr === D.days[2].ss, D.days[3].sr === -6 && D.days[3].ss === 30, D.days[0].sr === 5.7, D.days.length === 10, D.t.length === 240);
    for (const bad of [null, {}, {daily: {time: []}, hourly: {time: []}}, {daily: {time: ['2026-01-01']}, hourly: {time: []}}]) { try { pw.norm(bad); out.push(false); } catch (e) { out.push(e.message === 'bad'); } } return out; })()`);
  ok('B35 đọc dữ liệu: ô trống, vùng cực, dữ liệu hỏng', nr.every(Boolean), JSON.stringify(nr));
  const st = await page.evaluate(`(() => { const pw = pixelWeather, top = c => { const b = new Uint32Array(320 * 200); pw.render(b, 320, 200, {h: 0, sr: 6, ss: 18, cloud: c, wind: 0, moon: .5, tick: 0, seed: 7}); let m = 0; for (let i = 0; i < 320 * 90; i++) { const v = b[i], l = (v & 255) * .3 + (v >> 8 & 255) * .59 + (v >> 16 & 255) * .11; if (l > m) m = l; } return Math.round(m); }; return [top(0), top(1)]; })()`);
  ok('B36 đêm quang có sao sáng, đêm u ám thì không còn sao (độ sáng cao nhất ' + st.join(' / ') + ')', st[0] > 200 && st[1] < 140, st.join(','));
  await done(page, 'B');

  const old = await open(BASE + '?demo=1');
  eq('B37 địa chỉ cũ ?demo=1: mở dự báo thật như bình thường', [await old.evaluate('__calls'), await T(old, 'cityName'), await T(old, 'desc'), near(hhmm(await T(old, 'when')), cityClock('Asia/Ho_Chi_Minh'))], [[FC_URL], 'Đà Nẵng', 'Mây rải rác', true]);
  eq('B38 không còn nút, nhãn, hàm của chế độ mẫu', await old.evaluate("[document.querySelectorAll('#demoBtn, #useDemoBtn, #tag').length, 'demoData' in pixelWeather, 'demo' in pixelWeather.state, /mẫu|demo|sample/i.test(document.body.innerText)]"), [0, false, false, false]);
  await done(old, 'B-cu');
}

// ================= C. Dữ liệu "thật" (máy chủ giả): múi giờ, đơn vị, tìm thành phố, bản lưu =================
{
  const page = await open(BASE);
  eq('C1 mở lần đầu: gọi đúng một yêu cầu, đúng tên tham số, mặc định Đà Nẵng', await page.evaluate('__calls'), [FC_URL]);
  eq('C2 tên thành phố mặc định', await T(page, 'cityName'), 'Đà Nẵng');
  eq('C3 có số liệu từ mạng: không báo lỗi, tranh sáng rõ', [await hidden(page, 'msg'), await page.evaluate("getComputedStyle(document.getElementById('scene')).opacity")], [true, '1']);
  const w1 = await T(page, 'when'), want1 = cityClock('Asia/Ho_Chi_Minh');
  ok('C4 giờ đang xem = giờ Đà Nẵng ' + want1 + ', có ghi GMT+7', near(hhmm(w1), want1) && w1.includes('(GMT+7)'), w1);
  const expT = (tz) => { const [H, M] = cityClock(tz).split(':').map(Number), t0 = 10 + H / 10, t1 = H === 23 ? 11 : 10 + (H + 1) / 10; return t0 + (t1 - t0) * M / 60; };
  const lab = async () => parseInt(await page.evaluate("document.getElementById('temp').getAttribute('aria-label')"), 10);
  ok('C5 nhiệt độ lúc này khớp số liệu giả', Math.abs((await lab()) - expT('Asia/Ho_Chi_Minh')) <= .6, (await lab()) + ' so voi ' + expT('Asia/Ho_Chi_Minh'));
  ok('C6 có dòng "Cập nhật lúc" kèm giờ', /^Cập nhật lúc \d\d:\d\d \d\d\/\d\d$/.test(await T(page, 'upd')), await T(page, 'upd'));
  eq('C7 ô ngày thứ hai lấy đúng mã 63 và cao/thấp', await page.evaluate("document.querySelector('#days .d:nth-child(2)').getAttribute('aria-label').split(': ')[1]"), 'Mưa vừa, cao nhất 21, thấp nhất 6 độ C');
  eq('C8 cuối trang và cuối bảng đều ghi nguồn Open-Meteo, CC BY 4.0, có liên kết', await page.evaluate("['cr', 'cr3'].map(i => (e => [e.textContent, e.querySelector('a').href])(document.getElementById(i)))"), Array(2).fill(['Weather data by Open-Meteo.com (CC BY 4.0)', 'https://open-meteo.com/']));

  await click(page, '#cityBtn');
  ok('C9 bấm tên thành phố: mở bảng chọn, con trỏ vào ô gõ', !(await hidden(page, 'pk')) && await page.evaluate("document.activeElement.id === 'q'"));
  eq('C10 sáu thành phố có sẵn', await page.evaluate("[...document.querySelectorAll('#pre button')].map(b => b.textContent)"), ['Hà Nội', 'Đà Nẵng', 'TP. Hồ Chí Minh', 'Tokyo', 'London', 'New York']);
  await click(page, '#pre button:nth-child(4)');
  await waitFor(page, "document.getElementById('cityName').textContent === 'Tokyo' && !pixelWeather.state.busy");
  const w2 = await T(page, 'when'), want2 = cityClock('Asia/Tokyo');
  ok('C11 Tokyo: giờ đang xem = giờ Tokyo ' + want2 + ', GMT+9', near(hhmm(w2), want2) && w2.includes('(GMT+9)'), w2);
  ok('C12 Tokyo: gửi đúng toạ độ Tokyo', (await page.evaluate('__calls[__calls.length - 1]')).includes('latitude=35.68&longitude=139.65&'));
  ok('C13 Tokyo: nhiệt độ theo giờ Tokyo', Math.abs((await lab()) - expT('Asia/Tokyo')) <= .6, (await lab()) + ' so voi ' + expT('Asia/Tokyo'));
  const tokyoDay = new Intl.DateTimeFormat('vi', { timeZone: 'Asia/Tokyo', weekday: 'long' }).format(new Date());
  ok('C14 Tokyo: đúng thứ theo lịch Tokyo (' + tokyoDay + ')', w2.startsWith(tokyoDay), w2);
  await click(page, '#cityBtn'); await click(page, '#pre button:nth-child(6)');
  await waitFor(page, "document.getElementById('cityName').textContent === 'New York' && !pixelWeather.state.busy");
  const w3 = await T(page, 'when'), want3 = cityClock('America/New_York');
  ok('C15 New York: giờ ' + want3 + ', GMT-5', near(hhmm(w3), want3) && w3.includes('(GMT-5)'), w3);
  const mk = await page.evaluate("(m => m.hidden ? -1 : m.getBoundingClientRect().left)(document.getElementById('nowm'))"), th = await page.evaluate("(e => { const r = e.getBoundingClientRect(); return r.left + 6 + (r.width - 12) * e.value / 1435; })(document.getElementById('hr'))");
  ok('C16 vạch "bây giờ" nằm đúng chỗ con trượt', Math.abs(mk + 1 - th) < 5, mk + ' so voi ' + th);

  // tìm thành phố
  await click(page, '#cityBtn');
  const before = await page.evaluate('__calls.length');
  await page.send('Input.insertText', { text: 'h' }); await sleep(600);
  eq('C17 gõ một chữ: chưa gửi gì', await page.evaluate('__calls.length') - before, 0);
  await page.send('Input.insertText', { text: 'u' }); await sleep(120); await page.send('Input.insertText', { text: 'ế' });
  await waitFor(page, "document.querySelectorAll('#sug button').length > 0");
  eq('C18 gõ nhanh "huế": chỉ gửi một yêu cầu tìm, đúng tham số', (await page.evaluate('__calls')).slice(before), ['https://geocoding-api.open-meteo.com/v1/search?name=hu%E1%BA%BF&count=6&language=vi&format=json']);
  eq('C19 gợi ý hiện tên và vùng, bỏ kết quả thiếu toạ độ', await page.evaluate("[...document.querySelectorAll('#sug button')].map(b => b.textContent)"), ['HuếThừa Thiên Huế, Việt Nam', '<img src=x onerror="window.__xss=1">X, <b>dam</b>']);
  ok('C20 chuỗi từ mạng không thành thẻ HTML', await page.evaluate("!document.querySelector('#sug img, #sug b') && !window.__xss"));
  await key(page, 'ArrowDown', 40);
  ok('C21 phím xuống: chuyển sang gợi ý đầu', await page.evaluate("document.activeElement === document.querySelector('#sug button')"));
  await click(page, '#sug button:nth-child(2)');
  await waitFor(page, '!pixelWeather.state.busy'); await sleep(50);
  eq('C22 chọn kết quả có tên lạ: hiện nguyên văn, không chạy mã', [await T(page, 'cityName'), await page.evaluate('!!document.querySelector("header img") || !!window.__xss')], ['<img src=x onerror="window.__xss=1">', false]);
  ok('C23 toạ độ gửi đi được làm tròn hai số lẻ', (await page.evaluate('__calls[__calls.length - 1]')).includes('latitude=1.23&longitude=2.35&'));
  await click(page, '#cityBtn'); await page.send('Input.insertText', { text: 'zz' });
  await waitFor(page, "document.getElementById('sug').textContent.includes('Không thấy')", 3000);
  eq('C24 không có kết quả (thiếu khoá results): báo rõ', await T(page, 'sug'), 'Không thấy thành phố nào tên như vậy.');
  const pk = await page.evaluate("(r => [r.left, r.right, r.bottom])(document.getElementById('pk').getBoundingClientRect())");
  ok('C24b bảng chọn nằm gọn trong màn hình', pk[0] >= 0 && pk[1] <= 1280 && pk[2] <= 800, JSON.stringify(pk));
  await key(page, 'Escape', 27);
  ok('C25 Esc đóng bảng chọn, trả con trỏ về nút', (await hidden(page, 'pk')) && await page.evaluate("document.activeElement.id === 'cityBtn'"));

  // bản lưu
  await click(page, '#cityBtn'); await click(page, '#pre button:nth-child(1)');
  await waitFor(page, "document.getElementById('cityName').textContent === 'Hà Nội' && !pixelWeather.state.busy");
  await go(page, BASE);
  eq('C26 tải lại trong 10 phút: nhớ Hà Nội, dùng bản lưu, không gọi mạng', [await T(page, 'cityName'), await page.evaluate('__calls.length'), /^Cập nhật lúc/.test(await T(page, 'upd'))], ['Hà Nội', 0, true]);
  const at = await page.evaluate("(() => { const s = JSON.parse(localStorage.getItem('pixel-weather:v1')); s.cache.at -= 25 * 60000; localStorage.setItem('pixel-weather:v1', JSON.stringify(s)); sessionStorage.setItem('net', 'fail'); const d = new Date(s.cache.at), p = n => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1); })()");
  await go(page, BASE);
  const m1 = await T(page, 'msgT');
  ok('C27 mạng hỏng, có bản lưu: báo lỗi rõ và nói đang hiện bản lưu lúc ' + at, !(await hidden(page, 'msg')) && m1 === 'Không lấy được dự báo từ Open-Meteo: không kết nối được. Đang hiện bản đã lưu, cập nhật lúc ' + at + '.', m1);
  ok('C28 bản lưu vẫn có số liệu và đúng giờ cập nhật; có đủ nút Thử lại và Đóng', !(await hidden(page, 'retryBtn')) && !(await hidden(page, 'msgX')) && (await T(page, 'desc')) === 'Mây rải rác' && (await T(page, 'upd')) === 'Cập nhật lúc ' + at);
  await click(page, '#msgX');
  ok('C29 đóng thông báo: vẫn xem được bản lưu', (await hidden(page, 'msg')) && (await T(page, 'desc')) === 'Mây rải rác');
  await page.evaluate("(() => { const s = JSON.parse(localStorage.getItem('pixel-weather:v1')); s.cache.j = JSON.parse(JSON.stringify(s.cache.j).replace(/20\\d\\d-/g, '2019-')); localStorage.setItem('pixel-weather:v1', JSON.stringify(s)); })()");
  await go(page, BASE);
  ok('C30 bản lưu quá cũ (không còn hôm nay) thì bỏ, không hiện số cũ', (await T(page, 'msgT')).endsWith('Chưa có số liệu nào để hiện. ' + HINT) && (await page.evaluate("document.getElementById('temp').getAttribute('aria-label')")) === 'Chưa có số liệu', await T(page, 'msgT'));
  await done(page, 'C');
}

// ================= D. Mạng hỏng khi chưa có gì =================
{
  const page = await open(BASE, { pre: "sessionStorage.getItem('net') || sessionStorage.setItem('net', 'fail');" });
  const m = await T(page, 'msgT');
  eq('D1 mạng hỏng, chưa có bản lưu: báo lỗi bằng chữ, chỉ cách làm tiếp', m, 'Không lấy được dự báo từ Open-Meteo: không kết nối được. Chưa có số liệu nào để hiện. ' + HINT);
  ok('D2 không hiện số nào khi chưa có số liệu', (await page.evaluate("document.querySelectorAll('#days .d').length")) === 0 && (await page.evaluate("document.getElementById('temp').getAttribute('aria-label')")) === 'Chưa có số liệu' && (await T(page, 'cityName')) === 'Đà Nẵng');
  eq('D2b chưa có số liệu: tranh mờ đi (độ đục 0.3), không giả làm thời tiết thật', await page.evaluate("getComputedStyle(document.getElementById('scene')).opacity"), '0.3');
  eq('D3 hộp báo lỗi chỉ có nút Thử lại, không có nút Đóng', await page.evaluate("[...document.querySelectorAll('#msg button')].filter(e => e.getClientRects().length).map(e => e.textContent)"), ['Thử lại']);
  await page.evaluate("sessionStorage.setItem('net', 'http500')"); await click(page, '#retryBtn'); await waitFor(page, '!pixelWeather.state.busy');
  ok('D4 máy chủ báo lỗi 500', (await T(page, 'msgT')).includes('máy chủ báo lỗi 500.'), await T(page, 'msgT'));
  await page.evaluate("sessionStorage.setItem('net', 'badjson')"); await click(page, '#retryBtn'); await waitFor(page, '!pixelWeather.state.busy');
  ok('D5 dữ liệu trả về không đọc được', (await T(page, 'msgT')).includes('dữ liệu trả về không đọc được.'), await T(page, 'msgT'));
  await page.evaluate("sessionStorage.setItem('net', 'ok')"); await click(page, '#retryBtn'); await waitFor(page, "!pixelWeather.state.busy && document.getElementById('msg').hidden");
  ok('D6 mạng có lại, bấm Thử lại: hết báo lỗi, có số liệu', (await hidden(page, 'msg')) && (await T(page, 'desc')) === 'Mây rải rác');
  eq('D6b có số liệu rồi: tranh sáng lại', await page.evaluate("getComputedStyle(document.getElementById('scene')).opacity"), '1');
  await page.evaluate("localStorage.clear(); sessionStorage.setItem('net', 'fail')"); await go(page, BASE);
  await click(page, '#langBtn');
  eq('D7 lỗi mạng ở tiếng Anh: cùng nội dung, cùng một nút', [await T(page, 'msgT'), await T(page, 'retryBtn')], ['Could not get the forecast from Open-Meteo: could not connect. There is no data to show yet. Check your connection or wait a moment, then press Try again.', 'Try again']);
  await click(page, '#langBtn'); await go(page, BASE + '?demo=1');
  ok('D8 mất mạng mà mở ?demo=1: vẫn báo lỗi, không có số nào hiện ra', !(await hidden(page, 'msg')) && (await page.evaluate("document.querySelectorAll('#days .d').length")) === 0 && (await page.evaluate('pixelWeather.state.data')) === null);
  await page.evaluate("sessionStorage.setItem('net', 'hang')"); await click(page, '#retryBtn');
  ok('D9 đang chờ: hiện "Đang tải dự báo..."', (await T(page, 'desc')) === 'Đang tải dự báo...', await T(page, 'desc'));
  await waitFor(page, "!pixelWeather.state.busy", 15000);
  ok('D10 chờ quá 12 giây thì thôi và báo', (await T(page, 'msgT')).includes('chờ quá 12 giây'), await T(page, 'msgT'));
  await done(page, 'D');

  // fetch thật của trình duyệt, bị chặn ở tầng mạng: không có gì ra ngoài
  const p2 = await open(BASE, { stub: false });
  ok('D11 fetch thật bị chặn ở tầng mạng: app vẫn báo lỗi rõ', (await T(p2, 'msgT')).startsWith('Không lấy được dự báo từ Open-Meteo:') && (await p2.evaluate('pixelWeather.state.data')) === null, await T(p2, 'msgT'));
  const res = await p2.evaluate("performance.getEntriesByType('resource').map(r => r.name).filter(n => !n.startsWith('http://127.0.0.1') && !n.startsWith('data:'))");
  ok('D12 trang không tải gì khác ngoài lời gọi Open-Meteo', res.every(u => u.startsWith('https://api.open-meteo.com/v1/forecast?')), JSON.stringify(res));
  p2.errors.length = 0; // lỗi "Failed to load resource" ở đây là do chính bài thử chặn mạng
  await done(p2, 'D-chan');
}

// ================= E. Chuyển động, tab ẩn =================
{
  const page = await open(BASE + '?d=2&h=14', { mau: true });
  const f = () => page.evaluate('pixelWeather.frames()');
  const a = await f(); await sleep(1500); const b = await f(), fps = (b - a) / 1.5;
  ok('E1 hoạt ảnh chạy khoảng 12-20 khung/giây (đo được ' + fps.toFixed(1) + ')', fps >= 11 && fps <= 20.5);
  await page.evaluate("Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))");
  await sleep(150); const c = await f(); await sleep(700); const d = await f();
  eq('E2 tab ẩn: dừng vẽ', d - c, 0);
  await page.evaluate("Object.defineProperty(document, 'hidden', {get: () => false, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))");
  await sleep(600);
  ok('E3 tab hiện lại: vẽ tiếp', (await f()) - d > 4);
  await done(page, 'E');

  const q = await open(BASE + '?d=2&h=14', { mau: true, media: 'reduce' });
  const g = () => q.evaluate('pixelWeather.frames()');
  const a2 = await g(); await sleep(800); const b2 = await g();
  eq('E4 prefers-reduced-motion: tranh đứng yên', b2 - a2, 0);
  eq('E5 reduced-motion: khung hình giữ ở 0', await q.evaluate('pixelWeather.scene().tick'), 0);
  await drag(q, 400, 300, 720);
  ok('E6 reduced-motion: kéo vẫn đổi giờ và vẽ lại', (await T(q, 'when')).includes('20:00') && (await g()) > b2, await T(q, 'when'));
  eq('E7 reduced-motion: gợi ý không nhấp nháy', await q.evaluate("getComputedStyle(document.getElementById('hint')).animationName"), 'none');
  await done(q, 'E-rm');
}

// ================= F. Điện thoại 390x844, chạm, bàn phím =================
{
  const page = await open(BASE + '?d=0&h=12&tick=0', { mau: true, w: 390, h: 844 });
  const lay = await page.evaluate(`(() => { const de = document.documentElement, vis = e => e.getClientRects().length > 0;
    const els = [...document.querySelectorAll('button, input, a')].filter(vis).map(e => { const r = e.getBoundingClientRect(); return {id: e.id || e.className || e.tagName, l: r.left, r: r.right, w: r.width, h: r.height, t: r.top, b: r.bottom}; });
    return {sw: de.scrollWidth, sh: de.scrollHeight, iw: innerWidth, ih: innerHeight, els, days: [...document.querySelectorAll('#days .d')].filter(vis).length, cw: document.getElementById('scene').getBoundingClientRect().width, lw: document.getElementById('scene').width}; })()`);
  ok('F1 390 px: không cuộn ngang, không cuộn dọc', lay.sw <= 390 && lay.sh <= 844, lay.sw + 'x' + lay.sh);
  const out = lay.els.filter(e => e.l < 0 || e.r > 390.5 || e.t < 0 || e.b > 844.5);
  ok('F2 390 px: mọi nút nằm gọn trong màn hình', out.length === 0, JSON.stringify(out));
  const small = lay.els.filter(e => e.id !== 'hr' && e.id !== 'A' && (e.w < 40 || e.h < 40));
  ok('F3 390 px: vùng bấm của nút ít nhất 40x40', small.length === 0, JSON.stringify(small));
  eq('F4 390 px: dải dự báo hiện 7 ngày', lay.days, 7);
  ok('F5 tranh phóng theo số nguyên (' + lay.cw / lay.lw + ' lần)', Number.isInteger(lay.cw / lay.lw) && lay.cw >= 390);
  const over = await page.evaluate(`(() => { const r = id => document.getElementById(id).getBoundingClientRect(), a = r('L'), b = r('R'); return a.right > b.left + .5; })()`);
  ok('F6 390 px: cột chữ bên trái không đè số nhiệt độ', !over);

  await click(page, '#cityBtn');
  const pk = await page.evaluate("(r => [r.left, r.right, r.bottom, innerWidth, innerHeight])(document.getElementById('pk').getBoundingClientRect())");
  ok('F6b 390 px: bảng chọn thành phố rộng hết màn, không thò ra ngoài', pk[0] === 10 && pk[1] === 380 && pk[2] <= 844, JSON.stringify(pk));
  await click(page, '#pkx');
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touch = (type, x) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400, id: 1 }] });
  await touch('touchStart', 100); for (let i = 1; i <= 6; i++) await touch('touchMove', 100 + 195 * i / 6); await touch('touchEnd');
  await sleep(50);
  ok('F7 chạm và kéo nửa màn: 12:00 -> 00:00 hôm sau', /Thứ Năm.*00:00/.test(await T(page, 'when')), await T(page, 'when'));
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await drag(page, 300, 400, 10); await drag(page, 300, 400, 10);
  await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380); await drag(page, 10, 400, 380);
  ok('F8 màn hẹp: kéo tới cuối thì dừng ở ngày thứ bảy 23:55', /Thứ Ba.*23:55/.test(await T(page, 'when')), await T(page, 'when'));
  await done(page, 'F');

  for (const [w, h, id] of [[844, 390, 'F14'], [320, 568, 'F15']]) {
    const s2 = await open(BASE + '?d=0&h=12&tick=0', { mau: true, w, h });
    const r = await s2.evaluate(`(() => { const q = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }; return {hint: q('hint'), bar: q('bar'), L: q('L'), R: q('R'), days: q('days'), sw: document.documentElement.scrollWidth}; })()`);
    const hit = (a, b) => a[0] < b[2] - .5 && b[0] < a[2] - .5 && a[1] < b[3] - .5 && b[1] < a[3] - .5;
    ok(`${id} màn ${w}x${h}: gợi ý nằm trong màn hình, không đè thanh giờ, chữ đầu trang, dải ngày`, r.hint[0] >= 0 && r.hint[2] <= w && r.sw <= w && !hit(r.hint, r.bar) && !hit(r.hint, r.L) && !hit(r.hint, r.R) && !hit(r.hint, r.days) && !hit(r.L, r.R), JSON.stringify(r));
    await done(s2, id);
  }
  const k = await open(BASE + '?d=0&h=12&tick=0', { mau: true });
  await key(k, 'Tab', 9);
  const fo = await k.evaluate("(e => { const s = getComputedStyle(e); return [e.id, s.outlineStyle, s.outlineWidth, e.matches(':focus-visible')]; })(document.activeElement)");
  eq('F9 bàn phím: Tab vào nút thành phố, thấy vòng focus', fo, ['cityBtn', 'solid', '3px', true]);
  const order = []; for (let i = 0; i < 5; i++) { await key(k, 'Tab', 9); order.push(await k.evaluate("document.activeElement.id || document.activeElement.className")); }
  eq('F10 thứ tự Tab hợp lý', order, ['unitBtn', 'langBtn', 'hr', 'nowBtn', 'wkBtn']);
  await key(k, 'ArrowRight', 39);
  ok('F11 đang ở ô ngày, mũi tên phải vẫn đổi giờ (13:00)', (await T(k, 'when')).includes('13:00'), await T(k, 'when'));
  await k.evaluate("document.getElementById('cityBtn').focus()"); await key(k, 'Enter', 13, '\r');
  await k.send('Input.insertText', { text: 'ab' }); await key(k, 'ArrowLeft', 37);
  ok('F12 đang gõ tên thành phố: mũi tên không đổi giờ', (await T(k, 'when')).includes('13:00') && !(await hidden(k, 'pk')), await T(k, 'when'));
  const names = await k.evaluate("[...document.querySelectorAll('button, input, canvas[role=img]')].filter(e => e.getClientRects().length).filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && e.labels.length))).map(e => e.id || e.className)");
  eq('F13 nút, ô gõ, tranh đều có tên cho trình đọc màn hình', names, []);
  await done(k, 'F-phim');
}

// ================= G. localStorage hỏng, mở thẳng bằng file:// =================
{
  const page = await open(BASE + '?d=0&h=12&tick=0', { mau: true, pre: "Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('denied', 'SecurityError'); }});" });
  eq('G1 localStorage bị cấm: app vẫn chạy', [await T(page, 'desc'), await T(page, 'cityName')], ['Trời quang', 'Đà Nẵng']);
  await click(page, '#unitBtn'); await drag(page, 400, 300, 720);
  ok('G2 localStorage bị cấm: vẫn đổi đơn vị và kéo được', (await T(page, 'unitBtn')) === '°F' && (await T(page, 'when')).includes('18:00'));
  await done(page, 'G');

  for (const junk of ['5', '"x"', 'null', '[1]', '{bad', '{"city":{"p":99},"unit":7,"cache":{"key":"16.05,108.2","at":1,"j":"zz"}}']) {
    const g = await open(BASE + '?d=0&h=12&tick=0', { mau: true, pre: `sessionStorage.getItem('j') || (sessionStorage.setItem('j', 1), localStorage.setItem('pixel-weather:v1', ${JSON.stringify(junk)}));` });
    await click(g, '#unitBtn'); await drag(g, 400, 300, 720);
    ok('G5 localStorage chứa rác ' + junk.slice(0, 22) + ': app vẫn chạy, vẫn lưu được', (await T(g, 'unitBtn')) === '°F' && (await T(g, 'when')).includes('18:00') && (await g.evaluate("JSON.parse(localStorage.getItem('pixel-weather:v1')).unit")) === 'F', await T(g, 'when'));
    await done(g, 'G5');
  }
  const f = await open(pathToFileURL(FILE).href + '?d=0&h=17.5&tick=0', { mau: true });
  eq('G3 mở thẳng bằng file://: chạy được', [await T(f, 'desc'), (await T(f, 'when')).includes('17:30'), await f.evaluate('__calls')], ['Trời quang', true, [FC_URL]]);
  const res = await f.evaluate("performance.getEntriesByType('resource').length");
  eq('G4 file://: ngoài lời gọi dự báo thì không tải thêm gì', res, 0);
  await done(f, 'G-file');
}

ok('H1 không có lỗi trong console ở mọi bài', errs.length === 0, errs.join(' || '));
console.log(`\n${pass} dat, ${fail} hong`);
process.exit(fail ? 1 : 0);
