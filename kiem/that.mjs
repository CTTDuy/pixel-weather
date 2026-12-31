// Thử MỘT LẦN với dữ liệu thật của Open-Meteo. Bài này CÓ gọi mạng, đúng ba yêu cầu:
//   1. tìm thành phố với chữ "London"   2. dự báo cho London   3. dự báo cho Tokyo
// Không gửi gì khác. Chạy: node kiem/that.mjs   (cần máy chủ tạm ở cổng 8460)
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { openPage } from './chrome.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, '..', 'shots');
const BASE = process.env.PW_URL || 'http://127.0.0.1:8460/index.html';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'DAT   ' : 'HONG  ') + name + (cond ? '' : '  -> ' + extra)); };

// ghi lại mọi lời gọi fetch và câu trả lời, rồi vẫn gọi fetch thật. Riêng lời gọi Đà Nẵng mà trang tự gửi lúc mới mở
// thì giữ lại trong máy, coi như mất mạng, để cả bài chỉ tốn đúng ba yêu cầu.
const LOG = `(() => { const real = window.fetch.bind(window); window.__log = []; window.__held = [];
  window.fetch = async (u, o) => { if (String(u).includes('/forecast?latitude=16.05&longitude=108.2&')) { window.__held.push(String(u)); throw new TypeError('held'); } const e = {url: String(u)}; window.__log.push(e); const r = await real(u, o); e.status = r.status; try { e.json = await r.clone().json(); } catch (x) {} return r; }; })();`;

const waitFor = async (page, expr, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await page.evaluate(`!!(${expr})`)) return true; } catch {} if (Date.now() > end) return false; await sleep(50); } };
const T = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
async function click(page, sel) {
  const [x, y] = await page.evaluate(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(document.querySelector(${JSON.stringify(sel)}))`);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await sleep(40);
}
const clock = tz => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const today = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const near = (a, b) => { const m = s => +s.slice(0, 2) * 60 + +s.slice(3, 5), d = Math.abs(m(a) - m(b)); return d <= 1 || d >= 1439; };
const WMO = { 0: 'Trời quang', 1: 'Ít mây', 2: 'Mây rải rác', 3: 'U ám', 45: 'Sương mù', 48: 'Sương mù đóng băng', 51: 'Mưa phùn nhẹ', 53: 'Mưa phùn', 55: 'Mưa phùn dày', 61: 'Mưa nhẹ', 63: 'Mưa vừa', 65: 'Mưa to', 71: 'Tuyết rơi nhẹ', 73: 'Tuyết rơi vừa', 75: 'Tuyết rơi dày', 77: 'Hạt tuyết', 80: 'Mưa rào nhẹ', 81: 'Mưa rào', 82: 'Mưa rào rất to', 85: 'Mưa tuyết nhẹ', 86: 'Mưa tuyết to', 95: 'Dông', 96: 'Dông kèm mưa đá nhẹ', 99: 'Dông kèm mưa đá to' };

// so những gì app hiện với câu trả lời thô của máy chủ
async function check(page, name, tz, gmt, lat, lon) {
  const log = await page.evaluate('__log'), e = log[log.length - 1], j = e.json || {};
  ok(`${name}: yêu cầu dự báo đúng toạ độ và tham số`, e.url === `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day,apparent_temperature,relative_humidity_2m,uv_index,precipitation_probability,snowfall&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=10` && e.status === 200, e.url + ' ' + e.status);
  ok(`${name}: máy chủ trả múi giờ ${tz}, đơn vị °C và km/h, đủ 10 ngày x 24 giờ`, j.timezone === tz && j.hourly_units.temperature_2m === '°C' && j.hourly_units.wind_speed_10m === 'km/h' && j.daily_units.temperature_2m_max === '°C' && j.daily.time.length === 10 && j.hourly.time.length === 240, JSON.stringify([j.timezone, j.hourly_units, j.daily && j.daily.time.length, j.hourly && j.hourly.time.length]));
  ok(`${name}: ngày đầu của dữ liệu là hôm nay theo lịch ${tz} (${today(tz)})`, j.daily.time[0] === today(tz) && j.hourly.time[0] === today(tz) + 'T00:00', j.daily.time[0]);
  const when = await T(page, 'when'), want = clock(tz), shown = (when.match(/\d\d:\d\d/) || [''])[0];
  ok(`${name}: giờ đang xem ${shown} = giờ địa phương ${want}, ghi (${gmt})`, near(shown, want) && when.includes('(' + gmt + ')'), when);
  const wd = new Intl.DateTimeFormat('vi', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'numeric' }).format(new Date());
  ok(`${name}: đúng thứ ngày địa phương (${wd})`, when.startsWith(wd), when);
  const [H, M] = shown.split(':').map(Number), t0 = j.hourly.temperature_2m[H], t1 = j.hourly.temperature_2m[H + 1], expC = t0 + (t1 - t0) * M / 60;
  const lab = await page.evaluate("document.getElementById('temp').getAttribute('aria-label')");
  ok(`${name}: nhiệt độ hiện "${lab}" khớp số thô ${t0} -> ${t1} °C lúc ${shown} (nội suy ${expC.toFixed(2)})`, / độ C$/.test(lab) && Math.abs(parseInt(lab, 10) - expC) <= .56, lab);
  const code = j.hourly.weather_code[H], desc = await T(page, 'desc');
  ok(`${name}: mô tả "${desc}" khớp mã thời tiết ${code}`, desc === WMO[code], desc + ' / ' + WMO[code]);
  const cell = await page.evaluate("document.querySelector('#days .d').textContent"), hi = Math.round(j.daily.temperature_2m_max[0]), lo = Math.round(j.daily.temperature_2m_min[0]);
  ok(`${name}: ô hôm nay "${cell}" khớp cao/thấp thô ${j.daily.temperature_2m_max[0]} / ${j.daily.temperature_2m_min[0]}`, cell.endsWith(hi + '°' + lo + '°'), cell);
  const st = await page.evaluate('(d => [d.sr, d.ss])(pixelWeather.state.data.days[0])'), hm = s => +s.slice(11, 13) + s.slice(14, 16) / 60;
  ok(`${name}: giờ mọc/lặn lấy đúng từ dữ liệu (${j.daily.sunrise[0].slice(11)} / ${j.daily.sunset[0].slice(11)})`, Math.abs(st[0] - hm(j.daily.sunrise[0])) < 1e-9 && Math.abs(st[1] - hm(j.daily.sunset[0])) < 1e-9 && st[1] > st[0], JSON.stringify(st));
  // ô chi tiết trong bảng: gió, cảm giác như, độ ẩm nội suy theo phút; % mưa và UV là số của giờ đang chạy, Open-Meteo ghi ở mốc giờ kế tiếp
  await click(page, '#wkBtn'); await waitFor(page, 'pixelWeather.sheet() === 1');
  const cells = () => page.evaluate("[...document.querySelectorAll('#dt dd span')].map(e => e.textContent)"), h = j.hourly, mid = k => h[k][H] + (h[k][H + 1] - h[k][H]) * M / 60;
  const same = (label, got, raw, unit, slack) => ok(`${name}: ô ${label} "${got}" khớp số thô ${raw == null ? raw : raw.toFixed(2)}`, raw == null ? got.startsWith('--') : got.endsWith(unit) && Math.abs(parseFloat(got) - raw) <= .5 + slack, got);
  const c = await cells();
  same('mưa/tuyết', c[0], h.precipitation_probability[H + 1], '%', 0); same('gió', c[1], mid('wind_speed_10m'), ' km/h', .1); same('cảm giác như', c[2], mid('apparent_temperature'), '°', .1); same('độ ẩm', c[3], mid('relative_humidity_2m'), '%', .3); same('UV', c[4], h.uv_index[H + 1], '', 0);
  await click(page, '#unitBtn');
  same('gió, đổi sang mph', (await cells())[1], mid('wind_speed_10m') / 1.609344, ' mph', .1); same('cảm giác như, °F', (await cells())[2], mid('apparent_temperature') * 1.8 + 32, '°', .2);
  await click(page, '#unitBtn'); await click(page, '#wkBtn'); await waitFor(page, 'pixelWeather.sheet() === 0');
  await click(page, '#unitBtn');
  const labF = await page.evaluate("document.getElementById('temp').getAttribute('aria-label')");
  ok(`${name}: đổi sang °F hiện "${labF}" (từ ${expC.toFixed(2)} °C là ${(expC * 1.8 + 32).toFixed(2)} °F)`, / độ F$/.test(labF) && Math.abs(parseInt(labF, 10) - (expC * 1.8 + 32)) <= .56, labF);
  await click(page, '#unitBtn');
  ok(`${name}: có dòng cập nhật`, /^Cập nhật lúc \d\d:\d\d \d\d\/\d\d$/.test(await T(page, 'upd')), await T(page, 'upd'));
  return j;
}

const page = await openPage('about:blank', { width: 1280, height: 800 });
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: LOG });
  await page.send('Page.navigate', { url: BASE });
  await waitFor(page, "document.readyState === 'complete' && window.pixelWeather && !pixelWeather.state.busy");
  ok('mới mở: lời gọi Đà Nẵng bị giữ lại, chưa gửi gì ra ngoài', await page.evaluate('__held.length === 1 && __log.length === 0'));

  // London qua ô tìm thành phố
  await click(page, '#cityBtn');
  await page.send('Input.insertText', { text: 'London' });
  await waitFor(page, "document.querySelectorAll('#sug button').length > 0");
  const sug = await page.evaluate("[...document.querySelectorAll('#sug button')].map(b => b.firstChild.textContent + ' | ' + (b.querySelector('small') || {}).textContent)");
  console.log('      gợi ý cho "London":', JSON.stringify(sug));
  const g = (await page.evaluate('__log'))[0];
  ok('tìm "London": một yêu cầu tìm, đúng tham số', g.url === 'https://geocoding-api.open-meteo.com/v1/search?name=London&count=6&language=vi&format=json' && g.status === 200 && Array.isArray(g.json.results), g.url + ' ' + g.status);
  const r0 = g.json.results[0];
  console.log('      kết quả đầu:', JSON.stringify({ name: r0.name, latitude: r0.latitude, longitude: r0.longitude, country: r0.country, admin1: r0.admin1, timezone: r0.timezone }));
  ok('tìm "London": kết quả đầu là London, Anh', r0.timezone === 'Europe/London' && r0.country_code === 'GB', JSON.stringify(r0));
  await click(page, '#sug button');
  await waitFor(page, "!pixelWeather.state.busy && pixelWeather.state.data");
  ok('London: không báo lỗi', await page.evaluate("document.getElementById('msg').hidden"), await T(page, 'msgT'));
  await check(page, 'London', 'Europe/London', 'GMT+0', Math.round(r0.latitude * 100) / 100, Math.round(r0.longitude * 100) / 100);
  await page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  writeFileSync(join(shots, 'that-london-may-tinh-1280x800.png'), await page.screenshot());

  // Tokyo qua nút thành phố có sẵn
  await click(page, '#cityBtn'); await click(page, '#pre button:nth-child(4)');
  await waitFor(page, "document.getElementById('cityName').textContent === 'Tokyo' && !pixelWeather.state.busy && pixelWeather.state.data");
  ok('Tokyo: không báo lỗi', await page.evaluate("document.getElementById('msg').hidden"), await T(page, 'msgT'));
  await check(page, 'Tokyo', 'Asia/Tokyo', 'GMT+9', 35.68, 139.65);
  await page.resize(390, 844); await sleep(300);
  writeFileSync(join(shots, 'that-tokyo-dien-thoai-390x844.png'), await page.screenshot());

  const log = await page.evaluate('__log.map(e => e.url)');
  ok('tổng cộng đúng ba yêu cầu ra ngoài', log.length === 3, JSON.stringify(log));
  const res = await page.evaluate("performance.getEntriesByType('resource').map(r => r.name).filter(n => !n.startsWith('http://127.0.0.1'))");
  ok('trình duyệt không tải gì khác ngoài ba yêu cầu đó', res.length === 3 && res.every(u => log.includes(u)), JSON.stringify(res));
  console.log('      các yêu cầu đã gửi:\n      ' + log.join('\n      '));
  ok('không có lỗi trong console', page.errors.length === 0, page.errors.join(' | '));
} finally { await page.close(); }
console.log(`\n${pass} dat, ${fail} hong`);
process.exit(fail ? 1 : 0);
