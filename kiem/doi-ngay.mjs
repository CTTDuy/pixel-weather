// Bài thử cho phần đổi ngày mượt, bảng tuần, ô chi tiết, màu bảng và tuyết phủ. Chỉ dùng số liệu giả trong so-lieu.mjs hoặc máy chủ giả, KHÔNG gọi mạng thật.
// Chạy: node kiem/doi-ngay.mjs        (cần máy chủ tạm ở cổng 8460, xem README)
import { setTimeout as sleep } from 'node:timers/promises';
import { openPage } from './chrome.mjs';
import { SO_LIEU } from './so-lieu.mjs';
const BASE = process.env.PW_URL || 'http://127.0.0.1:8460/index.html';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log((cond ? 'DAT   ' : 'HONG  ') + name + (cond ? '' : '  -> ' + JSON.stringify(extra))); };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { co: got, can: want });
const wait = async (page, expr, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) { try { if (await page.evaluate(`!!(${expr})`)) return true; } catch {} } return false; };
const errors = [];
async function open(q, { w = 390, h = 844, media, pre = '' } = {}) {
  const page = await openPage('about:blank', { width: w, height: h });
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true }); // Chrome không cửa sổ có lúc tự coi trang là bị ẩn
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*open-meteo.com*'] });
  if (media) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: media }] });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SO_LIEU + `\n__doiNgay(); window.fetch = async u => window.__duBao(String(u));
    try { localStorage.getItem('pixel-weather:v1') || localStorage.setItem('pixel-weather:v1', '{"hint":1}'); } catch (e) {}
    window.pix = () => { const c = document.getElementById('scene'); return new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer); };
    window.day = n => document.querySelector('#days .d:nth-child(' + n + ')').click();
    window.diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] !== b[i]; return n; };` + pre });
  await page.send('Page.navigate', { url: BASE + q });
  await sleep(60);
  if (!await wait(page, "document.readyState === 'complete' && window.pixelWeather && !pixelWeather.state.busy")) throw Error('trang khong mo duoc');
  const close = page.close;
  page.close = async () => { errors.push(...page.errors); await close(); };
  return page;
}
const SUM = "pixelWeather.state.m + '|' + document.getElementById('desc').textContent + '|' + document.getElementById('temp').getAttribute('aria-label')";

// ================= A. Đổi ngày: tranh tan dần, số lăn =================
{
  const page = await open('?d=0&h=14');
  // chạy từng nấc bằng tay để kiểm từng điểm ảnh
  const r = await page.evaluate(`(() => {
    const a = pix(); day(6); const pw = pixelWeather, at = p => { pw.fadeTo(p); return pix(); }, z = at(0), m = at(.5), e = at(1); let la = 0; for (let i = 0; i < m.length; i++) la += m[i] !== a[i] && m[i] !== e[i];
    let back = 0, last = 0; for (const p of [.1, .3, .5, .7, .9]) { const n = diff(at(p), a); back += n < last; last = n; }
    return {fading: pw.fading(), z: diff(z, a), la, mid: diff(m, a) / diff(e, a), back};
  })()`);
  ok('A1 bấm ngày khác thì bắt đầu tan', r.fading);
  eq('A2 lúc 0% y hệt cảnh cũ', r.z, 0);
  eq('A3 giữa chừng mỗi điểm chỉ lấy từ cảnh cũ hoặc cảnh mới, không pha màu lạ', r.la, 0);
  ok('A4 giữa chừng đổi được khoảng nửa số điểm', r.mid > .3 && r.mid < .7, r.mid);
  eq('A5 càng về sau càng nhiều điểm mới, không lùi', r.back, 0);
  await page.close();
}
{
  const page = await open('?d=0&h=14');
  eq('A6 chữ và nhãn đọc màn hình đổi ngay, không chờ tan xong', await page.evaluate(`day(6); ${SUM}`), 5 * 1440 + 840 + '|Tuyết rơi dày|1 độ C');
  ok('A7 số nhiệt độ đang lăn', await page.evaluate('pixelWeather.rolling()'));
  const t0 = Date.now(); await wait(page, '!pixelWeather.fading() && !pixelWeather.rolling()'); const ms = Date.now() - t0;
  ok('A8 xong trong khoảng 0,7 giây (' + ms + ' ms)', ms > 350 && ms < 1100, ms);
  // bấm dồn: mỗi lần bấm, khung ngay sau đó phải y hệt khung ngay trước
  const jump = await page.evaluate(`(async () => { let bad = 0; for (const n of [1, 4, 6, 2, 3, 6, 1]) { const a = pix(); day(n); pixelWeather.fadeTo(0); bad += diff(a, pix()); pixelWeather.fadeTo(.4); } return bad; })()`);
  eq('A9 bấm dồn bảy lần: không lần nào nhảy hình', jump, 0);
  await page.close();
}
{
  const page = await open('?d=0&h=14');
  const r = await page.evaluate(`(async () => { day(6); await new Promise(r => setTimeout(r, 200)); const mid = pixelWeather.fading(), h = document.getElementById('hr'); h.value = 600; h.dispatchEvent(new Event('input')); return [mid, pixelWeather.fading(), pixelWeather.state.m]; })()`);
  eq('A10 kéo giờ giữa lúc đang tan thì đổi tức thì', r, [true, false, 5 * 1440 + 600]);
  eq('A11 bấm lại đúng ngày đang xem thì không tan', await page.evaluate('day(6); pixelWeather.fading()'), false);
  const s = await page.evaluate(`(async () => { day(1); await new Promise(r => setTimeout(r, 150)); dispatchEvent(new Event('resize')); return pixelWeather.fading(); })()`);
  eq('A12 đổi cỡ màn giữa lúc đang tan không hỏng', s, false);
  await sleep(900);
  const w = await page.evaluate("(() => { const c = document.getElementById('temp'); return [c.width, c.style.width]; })()");
  eq('A13 số lăn xong thì khung số vừa khít "31°C"', w, [50, '150px']);
  await page.close();
}
{
  const page = await open('?d=0&h=14', { media: 'reduce' });
  eq('A14 máy bật giảm chuyển động: đổi ngay, không tan, không lăn', await page.evaluate('day(6); [pixelWeather.fading(), pixelWeather.rolling(), document.getElementById("desc").textContent]'), [false, false, 'Tuyết rơi dày']);
  await page.close();
}
// đo khung hình lúc chuyển, máy tính không đầu; bản chậm 4 lần để ước lượng điện thoại
for (const slow of [1, 4]) {
  const cap = process.env.CI ? 400 : slow > 1 ? 100 : 50; // máy chủ GitHub chậm và dùng chung nên nới ra
  const page = await open('?d=0&h=14');
  await sleep(500);
  if (slow > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const g = await page.evaluate(`(async () => { const all = []; for (const n of [6, 1, 4]) { await new Promise(r => setTimeout(r, 300)); await new Promise(requestAnimationFrame); day(n); let last = performance.now(), f = 0, max = 0; const t0 = last; while (pixelWeather.fading()) { await new Promise(requestAnimationFrame); const t = performance.now(); f++; max = Math.max(max, t - last); last = t; } all.push({khung: f, giay: +((last - t0) / 1000).toFixed(2), hoLonNhat_ms: Math.round(max)}); } return all; })()`);
  console.log('  SO DO 390x844, CPU cham ' + slow + ' lan: ' + JSON.stringify(g));
  ok(`A15 chuyển ngày không khựng, CPU chậm ${slow} lần: khung cách nhau dưới ${cap} ms`, g.every(x => x.hoLonNhat_ms < cap), g);
  const b = await page.evaluate(`(async () => { const all = []; const run = async (go, busy) => { await new Promise(r => setTimeout(r, 300)); await new Promise(requestAnimationFrame); go(); let last = performance.now(), f = 0, max = 0; while (busy()) { await new Promise(requestAnimationFrame); const t = performance.now(); f++; max = Math.max(max, t - last); last = t; } return {khung: f, hoLonNhat_ms: Math.round(max)}; }; const c = () => document.getElementById('wkBtn').click();
    return {mo: await run(c, () => pixelWeather.sheet() < 1), doiNgay: await run(() => document.querySelectorAll('.w')[5].click(), pixelWeather.fading), dong: await run(c, () => pixelWeather.sheet() > 0)}; })()`);
  console.log('  SO DO bang tuan, CPU cham ' + slow + ' lan: ' + JSON.stringify(b));
  ok(`A16 mở bảng, đổi ngày trong bảng, đóng bảng: khung cách nhau dưới ${cap} ms`, Object.values(b).every(x => x.hoLonNhat_ms < cap), b);
  await page.close();
}

// ================= B. Bảng tuần: vuốt, nút, phím =================
const P = page => page.evaluate('pixelWeather.sheet()');
const still = async page => { await sleep(80); for (let a = -1, b, i = 0; i < 25 && ((b = await P(page)) !== a || (b > 0 && b < 1)); a = b, i++) await sleep(80); await sleep(60); return P(page); };
const hiddenUpd = page => page.evaluate("document.getElementById('upd').getClientRects().length === 0");
const TXT = (page, id) => page.evaluate(`document.getElementById('${id}').innerText`);
async function swipe(page, x0, y0, x1, y1) { // ngón tay thật của Chrome, không phải sự kiện tự chế
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y) }];
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
  for (let i = 1; i <= 8; i++) { await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8) }); await sleep(12); }
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const press = async (page, key, code) => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }); await sleep(30); };
for (const [w, h, n] of [[390, 844, 7], [1280, 800, 10]]) {
  const page = await open('?d=0&h=14', { w, h }), at = `${w}x${h}`;
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const m0 = await page.evaluate('pixelWeather.state.m');
  await swipe(page, w / 2, h * .5, w / 2 + 15, h * .2);
  eq(`B1 ${at} vuốt lên trên tranh: bảng mở, giờ không đổi`, [await still(page), await page.evaluate('pixelWeather.state.m')], [1, m0]);
  const g = await page.evaluate(`(() => { const r = document.getElementById('wk').getBoundingClientRect(), b = document.getElementById('hr').getBoundingClientRect(), v = [...document.querySelectorAll('.w')].filter(e => e.getClientRects().length); return {rows: v.length, over: b.bottom > r.top + 1, wide: document.getElementById('wk').scrollWidth <= innerWidth, bottom: Math.round(r.bottom) === innerHeight}; })()`);
  eq(`B2 ${at} đủ ${n} ngày, bảng không tràn ngang, không che thanh giờ`, g, { rows: n, over: false, wide: true, bottom: true });
  eq(`B3 ${at} mỗi dòng có thứ, % mưa, thấp, cao`, await page.evaluate("[...document.querySelectorAll('.w')[5].children].map(e => e.textContent).filter(Boolean)"), ['Thứ 2', '95%', '-4°', '1°']);
  const bar = await page.evaluate("[...document.querySelectorAll('.w')].map(e => e.querySelector('b i')).map(i => [parseFloat(i.style.marginLeft), parseFloat(i.style.width)])");
  ok(`B4 ${at} thanh nhiệt độ nằm trong khung, ngày tuyết ở đầu lạnh`, bar.every(([a, b]) => a >= 0 && a + b <= 100.01) && bar[5][0] === 0 && bar[0][0] > 50, bar);
  await page.evaluate("document.querySelectorAll('.w')[5].click()");
  eq(`B5 ${at} bấm một ngày trong bảng: tranh tan sang ngày đó, bảng vẫn mở`, await page.evaluate("[pixelWeather.fading(), pixelWeather.sheet(), document.getElementById('desc').textContent, document.querySelectorAll('.w')[5].getAttribute('aria-pressed')]"), [true, 1, 'Tuyết rơi dày', 'true']);
  await wait(page, '!pixelWeather.fading()');
  const m1 = await page.evaluate('pixelWeather.state.m');
  await swipe(page, w * .3, h * .3, w * .3 + w / 4, h * .3 + 6);
  eq(`B6 ${at} bảng đang mở: kéo ngang trên tranh vẫn đổi giờ, bảng không đóng`, [await page.evaluate('pixelWeather.state.m') - m1, await still(page)], [360, 1]);
  await swipe(page, w / 2, h * .2, w / 2, h * .6);
  eq(`B7 ${at} vuốt xuống trên tranh: bảng đóng`, await still(page), 0);
  await swipe(page, w / 2, h - 60, w / 2 + 4, h - 260);
  eq(`B8 ${at} vuốt lên từ dải ngày: bảng mở, không bấm nhầm ngày`, [await still(page), await page.evaluate('pixelWeather.state.m')], [1, m1 + 360]);
  await page.evaluate("document.getElementById('wk').scrollTop = 0");
  await swipe(page, w * .2, h * .6, w * .2, h * .9);
  eq(`B9 ${at} vuốt xuống ở đầu bảng: bảng đóng`, await still(page), 0);
  await page.close();
}
{
  const page = await open('?d=0&h=14');
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await swipe(page, 200, 400, 200, 385);
  eq('B10 vuốt lên quá ngắn thì bảng trở về chỗ cũ', await still(page), 0);
  await page.evaluate("document.getElementById('wkBtn').click()"); await still(page);
  await swipe(page, 200, 780, 200, 480);
  await sleep(300);
  ok('B11 bảng cuộn được để xem hết ô chi tiết, không đóng', await page.evaluate("document.getElementById('wk').scrollTop > 100") && await P(page) === 1, await page.evaluate("document.getElementById('wk').scrollTop"));
  await page.close();
}
{
  const page = await open('?d=0&h=14'), who = () => page.evaluate("document.activeElement.id || document.activeElement.className + ([...document.querySelectorAll('.w')].indexOf(document.activeElement))");
  await press(page, 'ArrowUp', 38);
  eq('B12 phím mũi tên lên: bảng mở, con trỏ vào ngày đang chọn', [await still(page), await who()], [1, 'w0']);
  await press(page, 'ArrowDown', 40); await press(page, 'ArrowDown', 40);
  eq('B13 mũi tên lên/xuống đi giữa các ngày', await who(), 'w2');
  await press(page, 'ArrowRight', 39);
  eq('B14 mũi tên phải vẫn đổi giờ', await page.evaluate('pixelWeather.state.m'), 900);
  const st = await page.evaluate("(b => [b.getAttribute('aria-expanded'), b.getAttribute('aria-label'), document.querySelectorAll('.w')[2].getAttribute('aria-label')])(document.getElementById('wkBtn'))");
  eq('B15 nhãn cho máy đọc màn hình', st, ['true', 'Đóng bảng tuần', 'Thứ Sáu, 24/4: Mưa vừa, cao nhất 27, thấp nhất 23 độ C, khả năng mưa hoặc tuyết 90%']);
  await page.evaluate("dispatchEvent(new Event('resize'))");
  eq('B22 đổi cỡ màn không làm mất chỗ con trỏ bàn phím', await who(), 'w2');
  await press(page, 'Escape', 27);
  eq('B16 Esc: bảng đóng, con trỏ về nút mũi tên', [await still(page), await who(), await page.evaluate("document.getElementById('wk').hidden")], [0, 'wkBtn', true]);
  await page.evaluate("document.getElementById('hr').focus()"); await press(page, 'ArrowUp', 38);
  eq('B17 đang ở thanh giờ thì mũi tên lên vẫn chỉnh giờ, không mở bảng', [await P(page), await page.evaluate('pixelWeather.state.m')], [0, 905]);
  await page.evaluate("document.getElementById('wkBtn').click()"); await still(page);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: false }); await sleep(200);
  eq('B18 xoay ngang khi bảng đang mở: bảng vẫn mở và vừa màn', await page.evaluate("[pixelWeather.sheet(), Math.round(document.getElementById('wk').getBoundingClientRect().bottom), document.getElementById('wkT').textContent]"), [1, 390, '10 ngày']);
  await page.close();
}
{ // chuyển sang app khác đúng lúc đang trượt và đang tan: phải xong ngay, không kẹt giữa chừng
  const page = await open('?d=0&h=14');
  const r = await page.evaluate(`(async () => { document.getElementById('wkBtn').click(); day(6); await new Promise(r => setTimeout(r, 120)); const a = [pixelWeather.sheet() > 0 && pixelWeather.sheet() < 1, pixelWeather.fading()];
    Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); return [...a, pixelWeather.sheet(), pixelWeather.fading(), pixelWeather.rolling()]; })()`);
  eq('B20 trang bị ẩn giữa lúc chuyển: làm nốt ngay', r, [true, true, 1, false, false]);
  await page.close();
}
{
  const page = await open('?d=0&h=14', { media: 'reduce' });
  await press(page, 'ArrowUp', 38);
  eq('B21 giảm chuyển động: phím mũi tên lên vẫn đưa con trỏ vào ngày đang chọn', await page.evaluate("[...document.querySelectorAll('.w')].indexOf(document.activeElement)"), 0);
  await press(page, 'Escape', 27);
  eq('B19 giảm chuyển động: bảng mở và đóng ngay', await page.evaluate("(b => { b.click(); const a = pixelWeather.sheet(); b.click(); return [a, pixelWeather.sheet()]; })(document.getElementById('wkBtn'))"), [1, 0]);
  await page.close();
}

{ // từng có lỗi lúc được lúc không: khung đầu tiên bảng bị ẩn lại nên con trỏ rơi mất. Dựng đúng tình huống đó: khung vẽ mang giờ cũ hơn lúc bấm.
  const page = await open('?d=0&h=14', { pre: 'const raf0 = requestAnimationFrame; window.requestAnimationFrame = f => raf0(t => f(t - 30));' });
  await press(page, 'ArrowUp', 38); await still(page);
  eq('B23 con trỏ bàn phím không rơi mất ở khung đầu tiên', await page.evaluate("document.activeElement.className"), 'w');
  await page.close();
}

{ // lăn chuột hoặc vuốt hai ngón trên bàn di
  const page = await open('?d=0&h=14', { w: 1280, h: 800 }), roll = async (deltaX, deltaY) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 150, deltaX, deltaY }); await sleep(100); return still(page); };
  const down = await roll(0, 60), up = await roll(0, -60), m = await page.evaluate('pixelWeather.state.m'); await roll(160, 0);
  eq('B24 lăn xuống mở bảng, lăn lên đóng, lăn ngang vẫn đổi giờ', [down, up, await page.evaluate('pixelWeather.state.m') - m, await P(page)], [1, 0, 180, 0]);
  await page.close();
}
{
  const page = await open('');
  await page.evaluate("document.getElementById('wkBtn').click()"); await still(page); await page.evaluate("window.fetch = () => Promise.reject(new TypeError('x')); 0");
  await page.evaluate("document.querySelector('#pre button').click()"); await wait(page, 'pixelWeather.state.err');
  eq('B25 chọn thành phố chưa có số liệu khi bảng đang mở: bảng đóng, nhãn nút đúng', await page.evaluate("(b => [pixelWeather.sheet(), b.getAttribute('aria-expanded'), b.getAttribute('aria-label')])(document.getElementById('wkBtn'))"), [0, 'false', 'Mở bảng tuần và chi tiết']);
  await page.close();
}

for (const q of ['', '&lang=en&u=f']) {
  const page = await open('?d=0&h=14&tick=0' + q);
  const before = await hiddenUpd(page); await page.evaluate("document.getElementById('wkBtn').click()");
  const peek = []; for (let n = 0; n < 7; n++) peek.push(await page.evaluate(`(document.querySelectorAll('.w')[${n}].click(), Math.round(innerHeight - document.querySelectorAll('#dt div')[2].getBoundingClientRect().top))`));
  ok(`B26 390x844${q} bảng vừa mở đã ló hàng ô thứ hai ít nhất 20 điểm`, peek.every(v => v >= 20 && v < 90), peek);
  const during = await hiddenUpd(page); await page.evaluate("document.getElementById('wkBtn').click()");
  eq(`B27 390x844${q} giờ cập nhật luôn hiện, kể cả khi bảng mở`, [before, during, await hiddenUpd(page), /^(Cập nhật lúc|Updated) .*\d\d:\d\d/.test(await TXT(page, 'upd'))], [false, false, false, true]);
  await page.close();
}

for (const w of [360, 375, 390, 440]) { // tiếng Anh, thứ dài nhất, múi giờ lẻ: vẫn một dòng và không chạm nút
  const page = await open('?d=0&h=14&tick=0&lang=en&u=f', { w });
  const r = await page.evaluate("(() => { const e = document.getElementById('when'), g = document.createRange(), t = e.textContent; e.textContent = t.replace('GMT+7', 'GMT+5:30'); g.selectNodeContents(e); const a = g.getBoundingClientRect(), b = document.getElementById('tools').getBoundingClientRect(); return [t, g.getClientRects().length, Math.round(b.left - a.right)]; })()");
  ok(`B28 ${w}x844 dòng ngày giờ nằm gọn một dòng, không chạm nút`, r[0].startsWith('Wednesday') && r[1] === 1 && r[2] >= (w < 375 ? 1 : 4), r);
  await page.close();
}

// ================= C. Ô chi tiết =================
{
  const page = await open('?d=2&h=14&tick=0');
  await page.evaluate("document.getElementById('wkBtn').click()");
  const cells = () => page.evaluate("[...document.querySelectorAll('#dt dd')].map(e => e.previousSibling.textContent + '|' + [...e.children].map(c => c.textContent).join('|'))");
  eq('C1 tiếng Việt, °C', [await TXT(page, 'dtT'), ...await cells()], ['Thứ Sáu lúc 14:00', 'Mưa|88%|4,2 mm trong giờ này', 'Gió|26 km/h|Gió vừa', 'Cảm giác như|30°|Nhiệt độ thật 27°', 'Độ ẩm|92%|Rất ẩm', 'UV|2|Thấp', 'Mặt trời mọc|05:42|Lặn 17:48']);
  await page.evaluate("document.getElementById('langBtn').click(); document.getElementById('unitBtn').click()");
  eq('C2 tiếng Anh, °F', [await TXT(page, 'wkT'), ...await cells()], ['7 days', 'Rain|88%|0.17 inch this hour', 'Wind|16 mph|Moderate', 'Feels like|86°|Actual 81°', 'Humidity|92%|Very humid', 'UV|2|Low', 'Sunrise|05:42|Sets 17:48']);
  await page.evaluate("document.querySelectorAll('.w')[5].click()");
  eq('C3 ngày tuyết ghi Tuyết, tính bằng cm', (await cells())[0], 'Snow|71%|0.59 inch this hour');
  const unit = () => page.evaluate("document.getElementById('unitBtn').getAttribute('aria-label')"), f = await unit();
  await page.evaluate("document.getElementById('unitBtn').click()");
  eq('C10 đổi về °C ngay khi bảng đang mở: km/h, cm; nhãn nút nói đúng đơn vị đang dùng', [f, await unit(), ...(await cells()).slice(0, 2)], ['Change units, now using degrees F, mph, inch', 'Change units, now using degrees C, km/h, mm', 'Snow|71%|1.5 cm this hour', 'Wind|20 km/h|Moderate']);
  eq('C11 mưa rất ít ở °F ghi <0.01, không ghi 0', await page.evaluate("(pixelWeather.state.data.pr.fill(.1), pixelWeather.state.data.sf.fill(0), document.querySelectorAll('.w')[2].click(), document.getElementById('unitBtn').click(), document.querySelector('#dt small').textContent)"), '<0.01 inch this hour');
  await page.close();
}
{ // số liệu kiểu cũ: thiếu mọi trường mới, một vùng cực không có giờ mọc
  const pre = `window.__n = 0; window.fetch = async u => { window.__n++; window.__u = String(u); if (sessionStorage.off) throw new TypeError('x'); return new Response(JSON.stringify(old(0)), {status: 200}); };
    window.old = full => { const j = {utc_offset_seconds: 25200, hourly: {time: []}, daily: {time: []}}, now = Date.now() + 252e5, H = j.hourly, D = j.daily, add = (o, k, v) => (o[k] = o[k] || []).push(v);
      for (let d = 0; d < 10; d++) { const t = new Date(now + d * 864e5).toISOString().slice(0, 10); D.time.push(t); add(D, 'weather_code', 73); add(D, 'temperature_2m_max', 1); add(D, 'temperature_2m_min', -5); add(D, 'sunrise', t + 'T00:00'); add(D, 'sunset', t + 'T00:00');
        for (let h = 0; h < 24; h++) { H.time.push(t + 'T' + String(h).padStart(2, '0') + ':00'); add(H, 'temperature_2m', -2); add(H, 'weather_code', 73); add(H, 'cloud_cover', 90); add(H, 'precipitation', 1); add(H, 'wind_speed_10m', 9); add(H, 'is_day', 0); } } return j; };`;
  const page = await open('', { pre });
  await page.evaluate("document.getElementById('wkBtn').click()"); await still(page);
  const vals = () => page.evaluate("[...document.querySelectorAll('#dt dd span')].map(e => e.textContent)");
  eq('C4 thiếu số thì ghi "--", không bịa', await vals(), ['--', '9 km/h', '--°', '--', '--', '--']);
  eq('C12 số liệu thật: bảng mở vẫn hiện giờ cập nhật', await hiddenUpd(page), false);
  eq('C5 thiếu % mưa cả ngày thì ghi "--"', await page.evaluate("document.querySelector('.w small').textContent"), '--');
  eq('C6 thiếu lượng tuyết thì đoán độ phủ theo mã thời tiết', await page.evaluate('(pixelWeather.state.m = 1440, pixelWeather.scene().cov)'), 1);
  // bản lưu kiểu cũ, mới 1 phút: vẫn phải lấy bản mới; mất mạng thì vẫn hiện bản cũ
  const keepOld = () => page.evaluate("(() => { const s = JSON.parse(localStorage['pixel-weather:v1']); s.cache = {key: '16.05,108.2', at: Date.now() - 6e4, j: old(0)}; localStorage['pixel-weather:v1'] = JSON.stringify(s); })()");
  await keepOld();
  await page.send('Page.reload'); await sleep(200); await wait(page, 'window.pixelWeather && !pixelWeather.state.busy');
  eq('C7 bản lưu kiểu cũ còn mới: vẫn gọi lại một lần để có đủ số', await page.evaluate('__n'), 1);
  await keepOld(); await page.evaluate("sessionStorage.off = 1"); await page.send('Page.reload'); await sleep(200); await wait(page, 'window.pixelWeather && !pixelWeather.state.busy');
  eq('C8 bản lưu kiểu cũ mà mất mạng: app vẫn hiện số cũ', await page.evaluate("[pixelWeather.state.err, document.getElementById('desc').textContent, document.getElementById('temp').getAttribute('aria-label')]"), ['net', 'Tuyết rơi vừa', '-2 độ C']);
  ok('C9 chỉ gọi Open-Meteo', (await page.evaluate('__u')).startsWith('https://api.open-meteo.com/v1/forecast?'));
  await page.close();
}

// ================= D. Màu bảng =================
{
  const page = await open('?d=0&h=12&tick=0', { media: 'reduce' });
  await page.evaluate("document.getElementById('wkBtn').click()");
  const r = await page.evaluate(`(() => { const L = pixelWeather.lum, rgb = s => s.match(/[\\d.]+/g).slice(0, 3).map(Number), ct = (a, b) => { a = L(a) + .05; b = L(b) + .05; return a > b ? a / b : b / a; }, wk = document.getElementById('wk'), hr = document.getElementById('hr'), seen = {}; let low = 99, bar = 99;
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) { document.querySelectorAll('.w')[d].click(); hr.value = h * 60; hr.dispatchEvent(new Event('input'));
      const [bg, tile, dim, acc] = [0, 1, 2, 3].map(i => rgb(wk.style.getPropertyValue('--p' + i))), tx = rgb(getComputedStyle(wk).color);
      low = Math.min(low, ct(tx, bg), ct(tx, tile), ct(dim, bg), ct(dim, tile)); bar = Math.min(bar, ct(acc, tile)); if (h === 12 || h === 23) seen[d + ':' + h] = rgb(getComputedStyle(wk).backgroundColor).join(); }
    return {low: +low.toFixed(1), bar: +bar.toFixed(1), sun: seen['0:12'], rain: seen['2:12'], snow: seen['5:12'], night: seen['0:23']}; })()`);
  console.log('  SO DO mau bang: ' + JSON.stringify(r));
  ok('D1 nắng, mưa, tuyết, đêm: bốn màu bảng khác nhau', new Set([r.sun, r.rain, r.snow, r.night]).size === 4, r);
  ok('D2 mọi giờ trong 7 ngày: chữ trên nền tương phản ít nhất 4,5', r.low >= 4.5, r);
  ok('D3 thanh nhiệt độ trên nền tương phản ít nhất 3', r.bar >= 3, r);
  await page.close();
}

{ // đo màu thật trên ảnh chụp: từng có lúc trang tính đúng màu mà màn hình vẫn giữ màu cũ
  const page = await open('?d=0&h=14');
  await page.evaluate("document.getElementById('wkBtn').click()"); await still(page);
  const got = [], want = [];
  for (const n of [2, 5, 0]) {
    await page.evaluate(`document.querySelectorAll('.w')[${n}].click()`); await wait(page, '!pixelWeather.fading()'); await sleep(100);
    const png = (await page.screenshot()).toString('base64');
    got.push(await page.evaluate(`(async () => { const i = new Image(); i.src = 'data:image/png;base64,${png}'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(4, 700, 1, 1).data].slice(0, 3).join(); })()`));
    want.push(await page.evaluate("document.getElementById('wk').style.getPropertyValue('--p0').match(/\\d+/g).join()"));
  }
  eq('D4 màu trên màn hình đúng là màu của ngày vừa bấm', got, want);
  ok('D5 ba ngày ba màu', new Set(got).size === 3, got);
  await page.close();
}

// ================= E. Tuyết phủ =================
{
  const page = await open('?d=5&h=14&tick=0');
  const r = await page.evaluate(`(() => { const pw = pixelWeather, W = 195, H = 422, out = {}; const s = pw.scene();
    for (const lm of ['', 'tokyo', 'london', 'paris', 'cairo']) { const n = cov => { const b = new Uint32Array(W * H); pw.render(b, W, H, {...s, lm, cov}); let k = 0; for (let y = 130; y < 250; y++) for (let x = 0; x < W; x++) { const v = b[y * W + x]; if ((v & 255) > 200 && (v >> 8 & 255) > 208 && (v >> 16 & 255) > 214) k++; } return k; }; out[lm || 'dao'] = [n(0), n(1)]; }
    return {cov: s.cov, out, sunny: (pw.state.m = 840, pw.scene().cov)}; })()`);
  console.log('  SO DO diem trang vung canh (chua phu, phu): ' + JSON.stringify(r.out));
  eq('E1 ngày tuyết lớn phủ kín, ngày nắng không có tuyết', [r.cov, r.sunny], [1, 0]);
  ok('E2 đảo và cảnh quanh địa danh trắng hẳn lên', Object.values(r.out).every(([a, b]) => b > a + 700), r.out);
  await page.close();
}

// ================= G. Nút quay lại của điện thoại và trình duyệt =================
{
  const page = await open('?d=0&h=14'), st = () => page.evaluate("[!document.getElementById('pk').hidden, document.getElementById('wkBtn').getAttribute('aria-expanded') === 'true', history.state?.pw || 0]");
  const go = async js => { await page.evaluate(js); await sleep(250); return st(); }, tap = id => go(`document.getElementById('${id}').click()`), back = () => go('history.back()');
  const len = await page.evaluate('history.length');
  eq('Q1 mở bảng tuần rồi quay lại: bảng đóng, vẫn ở trong app', [await tap('wkBtn'), await back()], [[false, true, 1], [false, false, 0]]);
  eq('Q2 mở bảng thành phố rồi quay lại: bảng đóng', [await tap('cityBtn'), await back()], [[true, false, 1], [false, false, 0]]);
  eq('Q3 hai bảng chồng nhau: đóng từng bảng, bảng trên trước', [await tap('wkBtn'), await tap('cityBtn'), await back(), await back()], [[false, true, 1], [true, true, 2], [false, true, 1], [false, false, 0]]);
  eq('Q4 đóng bằng nút thì không để lại bước thừa', [await tap('wkBtn'), await tap('wkBtn')], [[false, true, 1], [false, false, 0]]);
  eq('Q5 đóng rồi mở lại ngay lập tức vẫn đúng', [await go("for (let i = 0; i < 5; i++) document.getElementById('wkBtn').click()"), await go("document.getElementById('wkBtn').click(); setTimeout(() => document.getElementById('wkBtn').click())"), await back()], [[false, true, 1], [false, true, 1], [false, false, 0]]);
  eq('Q6 bấm tới (forward) không mở ra bảng ma', await go('history.forward()'), [false, false, 0]);
  await tap('wkBtn'); eq('Q7 đổi sang thành phố chưa có số liệu làm bảng tự đóng thì lịch sử cũng về đúng', await go("window.fetch = () => Promise.reject(new TypeError('x')); document.querySelector('#pre button').click()"), [false, false, 0]);
  eq('Q8 mở đóng nhiều lần, lịch sử chỉ dài thêm nhiều nhất hai bước', await page.evaluate('history.length') - len <= 2, true);
  await page.close();
  const p2 = await open('?d=0&h=14');
  await p2.evaluate("document.getElementById('wkBtn').click()"); await sleep(300);
  await p2.send('Page.reload'); await sleep(300); await wait(p2, "document.readyState === 'complete' && window.pixelWeather && !pixelWeather.state.busy"); await sleep(300);
  eq('Q9 tải lại trang lúc bảng đang mở: bảng đóng, không còn bước thừa', await p2.evaluate("[history.state?.pw || 0, document.getElementById('wk').hidden]"), [0, true]);
  await p2.evaluate('history.back()').catch(() => {}); await sleep(400);
  eq('Q10 không mở bảng nào thì quay lại là rời app', await p2.evaluate('location.href'), 'about:blank');
  await p2.close();
}

ok('H1 không có lỗi trong console', !errors.length, errors);
console.log(`\n${pass} dat, ${fail} hong`);
process.exit(fail ? 1 : 0);
