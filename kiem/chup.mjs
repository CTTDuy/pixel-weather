// Chụp ảnh màn hình vào shots/. KHÔNG gọi mạng thật: 14 ảnh tranh dùng dữ liệu mẫu; 5 ảnh giao diện
// dùng fetch giả và chặn thêm open-meteo.com ở tầng mạng. Mỗi lần chỉ mở một trang.
// Đồng hồ trong trang được đóng băng ở 09:30 để vạch "bây giờ" không trôi, chụp lại lúc nào cũng ra đúng ảnh cũ.
// Chạy: node kiem/chup.mjs            (chụp hết)
//       node kiem/chup.mjs 0600 mua   (chỉ chụp các ảnh có tên chứa chữ đã cho)
// Cần máy chủ tạm đang chạy: python3 -m http.server 8460 --bind 127.0.0.1
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { openPage } from './chrome.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'shots');
const base = process.env.PW_URL || 'http://127.0.0.1:8460/index.html';
const SIZES = [[1280, 800, 'may-tinh'], [390, 844, 'dien-thoai']];

// tên, ngày mẫu, giờ, khung hình (null: tự tìm khung có chớp)
const SCENES = [
  ['0600-quang', 0, 6, 0],
  ['1200-quang', 0, 12, 0],
  ['1730-quang', 0, 17.5, 0],
  ['2200-quang', 0, 22, 0],
  ['mua-1400', 2, 14, 5],
  ['dong-1600', 3, 16, null],
  ['suong-mu-0630', 4, 6.5, 0],
  ['tuyet-1400', 5, 14, 9],
];
// khung đầu tiên có chớp, tính lại y như trong hàm vẽ
const rnd = (a, b) => { let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const flashTick = () => { for (let c = 0; c < 50; c++) if (rnd(c, 92) < .75) return c * 64 + 8 + (rnd(c, 91) * 40 | 0); return 0; };

const CLOCK = `(() => { const R = Date, t = new R(2026, 3, 22, 9, 30).getTime();
  class D extends R { constructor(...a) { a.length ? super(...a) : super(t); } static now() { return t; } }
  window.Date = D; })();`;
// fetch giả cho ảnh giao diện: tìm thành phố trả ba kết quả, dự báo thì coi như mất mạng
const FAKE = `window.fetch = async u => { if (!String(u).includes('geocoding-api')) throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify({results: [{name: 'Huế', latitude: 16.46, longitude: 107.6, admin1: 'Thừa Thiên Huế', country: 'Việt Nam'}, {name: 'Huelva', latitude: 37.27, longitude: -6.94, admin1: 'Andalusia', country: 'Tây Ban Nha'}, {name: 'Huesca', latitude: 42.14, longitude: -0.41, admin1: 'Aragon', country: 'Tây Ban Nha'}]}), {headers: {'content-type': 'application/json'}}); };`;

const waitFor = async (page, expr, ms = 8000) => { const end = Date.now() + ms; for (;;) { try { if (await page.evaluate(`!!(${expr})`)) return true; } catch {} if (Date.now() > end) throw new Error('cho qua lau: ' + expr); await sleep(40); } };
const frame = page => page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
async function open(url, w, h) {
  const page = await openPage('about:blank', { width: w, height: h });
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*open-meteo.com*'] });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK + FAKE });
  await page.send('Page.navigate', { url });
  await sleep(60);
  await waitFor(page, "document.readyState === 'complete' && window.pixelWeather && !window.pixelWeather.state.busy");
  return page;
}
const mouse = (page, type, x, y, buttons) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
// kéo nhẹ rồi trả lại: giờ không đổi, gợi ý lần đầu tự ẩn như với người dùng thật
async function nudge(page, w, h) { await mouse(page, 'mousePressed', w / 2, h * .3, 1); await mouse(page, 'mouseMoved', w / 2 + 12, h * .3, 1); await mouse(page, 'mouseMoved', w / 2, h * .3, 1); await mouse(page, 'mouseReleased', w / 2, h * .3, 0); await mouse(page, 'mouseMoved', 2, h * .3, 0); }
async function click(page, sel) {
  const [x, y] = await page.evaluate(`(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(document.querySelector(${JSON.stringify(sel)}))`);
  await mouse(page, 'mousePressed', x, y, 1); await mouse(page, 'mouseReleased', x, y, 0); await mouse(page, 'mouseMoved', 2, 300, 0);
}

// ảnh giao diện: tên, tham số địa chỉ, các bước làm trước khi chụp
const UI = [
  ['chon-thanh-pho', '?demo=1&d=1&h=15&tick=0', async (page, w, h) => { await nudge(page, w, h); await click(page, '#cityBtn'); await page.send('Input.insertText', { text: 'hu' }); await waitFor(page, "document.querySelectorAll('#sug button').length === 3");
    // bấm phím xuống để con trỏ rời ô gõ sang gợi ý đầu: con trỏ nhấp nháy trong ô gõ làm ảnh mỗi lần một khác
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
    await waitFor(page, "document.activeElement === document.querySelector('#sug button')"); }, SIZES],
  ['bang-tuan-tuyet', '?demo=1&d=5&h=14&tick=9', async (page, w, h) => { await nudge(page, w, h); await click(page, '#wkBtn'); await sleep(700); }, SIZES],
  ['bang-tuan-nang', '?demo=1&d=0&h=14&tick=9', async (page, w, h) => { await nudge(page, w, h); await click(page, '#wkBtn'); await sleep(700); }, SIZES],
  ['loi-mang-chua-co-so-lieu', '?tick=0', async () => {}, SIZES],
  ['tieng-anh-do-F', '?demo=1&d=1&h=15&tick=0&lang=en&u=f', async (page, w, h) => { await nudge(page, w, h); }, [SIZES[1]]],
];

const only = process.argv.slice(2), want = f => !only.length || only.some(o => f.includes(o));
let bad = 0;
const shoot = async (page, file) => { await frame(page); writeFileSync(join(out, file), await page.screenshot()); if (page.errors.length) { bad++; console.log('LOI console', file, page.errors); } console.log('da chup', file); };
for (const [w, h, tag] of SIZES) {
  for (const [name, d, hr, tk] of SCENES) {
    const file = `${name}-${tag}-${w}x${h}.png`;
    if (!want(file)) continue;
    const page = await open(`${base}?demo=1&d=${d}&h=${hr}&tick=${tk == null ? flashTick() : tk}`, w, h);
    try {
      if (!name.startsWith('0600')) await nudge(page, w, h); // ảnh 06:00 giữ gợi ý lần đầu
      const hhmm = String(Math.floor(hr)).padStart(2, '0') + ':' + String(Math.round(hr % 1 * 60)).padStart(2, '0'), when = await page.evaluate("document.getElementById('when').textContent");
      if (!when.includes(hhmm)) { bad++; console.log('LOI gio', file, when); }
      await shoot(page, file);
    } finally { await page.close(); }
  }
}
for (const [name, q, steps, sizes] of UI) {
  for (const [w, h, tag] of sizes) {
    const file = `giao-dien-${name}-${tag}-${w}x${h}.png`;
    if (!want(file)) continue;
    const page = await open(base + q, w, h);
    try { await steps(page, w, h); await shoot(page, file); } finally { await page.close(); }
  }
}
// hai ảnh đầu README
for (const [file, hr] of [['ban-ngay.png', 10], ['ban-dem.png', 21]]) {
  if (!want(file)) continue;
  const page = await open(`${base}?demo=1&lm=tokyo&d=0&h=${hr}&tick=0&lang=en`, 1280, 800);
  try { await shoot(page, join('..', 'docs', file)); } finally { await page.close(); }
}
process.exit(bad ? 1 : 0);
