// Mở Chrome không cửa sổ và điều khiển nó cho các bài trong thư mục này. Không cần thư viện ngoài.
// Nói chuyện qua đường ống (--remote-debugging-pipe), không mở cổng mạng nào. Mỗi trang là một Chrome
// riêng với hồ sơ tạm riêng, đóng trang thì xoá luôn, nên không đụng tới Chrome bạn đang dùng.
// Chrome nằm chỗ khác: CHROME=/đường/dẫn/tới/chrome node kiem/thu.mjs
import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const MAC = ['Google Chrome', 'Chromium'].map(n => `/Applications/${n}.app/Contents/MacOS/${n}`);
const LINUX = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
const COMMAND_MS = 30000;

const runs = file => { try { accessSync(file, constants.X_OK); return true; } catch { return false; } };

export function findChrome() {
  if (process.env.CHROME) {
    if (runs(process.env.CHROME)) return process.env.CHROME;
    throw new Error(`CHROME=${process.env.CHROME}: không có file này hoặc không chạy được`);
  }
  const dirs = (process.env.PATH || '').split(delimiter).filter(Boolean);
  const found = [...(process.platform === 'darwin' ? MAC : []), ...LINUX.flatMap(n => dirs.map(d => join(d, n)))].find(runs);
  if (!found) throw new Error('Không tìm thấy Chrome. Đặt biến CHROME là đường dẫn tới file chạy của Chrome.');
  return found;
}

// Ctrl+C cũng phải tắt Chrome và xoá hồ sơ tạm
for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.once(sig, () => process.exit(code));

export async function openPage(url, { width, height }) {
  const profile = mkdtempSync(join(tmpdir(), 'pixel-weather-'));
  const args = ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--hide-scrollbars', '--mute-audio',
    '--disable-gpu', // máy nào cũng vẽ bằng phần mềm, nên ảnh chụp lại không lệch màu và nét chữ
    ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []), 'about:blank'];
  const chrome = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  // Chrome vừa tắt, các tiến trình con còn ghi thêm một chút, nên xoá tới khi thư mục mất hẳn (tối đa 2 giây).
  // Không xoá được thì thôi: đó là thư mục tạm, không đáng làm hỏng bài thử.
  const wipe = () => {
    for (let gone = 0, i = 0; gone < 2 && i < 20; i++) {
      try { rmSync(profile, { recursive: true, force: true }); } catch {}
      if (i) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      gone = existsSync(profile) ? 0 : gone + 1;
    }
  };
  const atExit = () => { chrome.kill('SIGKILL'); wipe(); };
  process.once('exit', atExit);

  // ---- gửi lệnh, nhận trả lời và sự kiện. Mỗi tin là một JSON, kết thúc bằng byte 0.
  const waiting = new Map(), errors = [];
  let nextId = 0, sessionId, stderr = '', gone = null;
  const fail = why => { gone ||= new Error(why + (stderr ? '\n' + stderr.slice(-800) : '')); for (const w of waiting.values()) w.reject(gone); waiting.clear(); };
  const exited = new Promise(done => {
    chrome.once('error', e => { fail('Không mở được Chrome: ' + e.message); done(); });
    chrome.once('exit', code => { fail('Chrome đã tắt, mã ' + code); done(); });
  });
  chrome.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
  const [toChrome, fromChrome] = [chrome.stdio[3], chrome.stdio[4]];
  toChrome.on('error', () => {}); // Chrome tắt giữa chừng: đã báo ở sự kiện exit

  const command = (method, params = {}, session) => new Promise((resolve, reject) => {
    if (gone) return reject(gone);
    const id = ++nextId;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method}: Chrome không trả lời sau ${COMMAND_MS / 1000} giây`)); }, COMMAND_MS);
    waiting.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    toChrome.write(JSON.stringify({ id, method, params, sessionId: session }) + '\0');
  });
  const describe = o => o.value !== undefined ? String(o.value) : o.description || o.type;
  const onMessage = m => {
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (w) m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push(d.exception?.description || d.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(m.params.type)) {
      errors.push(m.params.args.map(describe).join(' '));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      errors.push(m.params.entry.text + (m.params.entry.url ? ' ' + m.params.entry.url : ''));
    }
  };
  let rest = Buffer.alloc(0);
  fromChrome.on('data', chunk => {
    rest = Buffer.concat([rest, chunk]);
    for (let end; (end = rest.indexOf(0)) >= 0; rest = rest.subarray(end + 1)) onMessage(JSON.parse(rest.subarray(0, end).toString()));
  });

  const send = (method, params) => command(method, params, sessionId);
  const page = {
    errors, // lỗi trong console của trang: lỗi chưa bắt, console.error, tải hỏng
    send,
    async evaluate(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async screenshot() { return Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'); },
    resize: (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }),
    async close() {
      command('Browser.close').catch(() => {});
      const slow = setTimeout(() => chrome.kill('SIGKILL'), 5000);
      await exited;
      clearTimeout(slow);
      process.removeListener('exit', atExit);
      wipe();
    },
  };

  try {
    let target;
    while (!(target = (await command('Target.getTargets')).targetInfos.find(t => t.type === 'page'))) await new Promise(r => setTimeout(r, 50));
    ({ sessionId } = await command('Target.attachToTarget', { targetId: target.targetId, flatten: true }));
    for (const domain of ['Page', 'Runtime', 'Log']) await send(domain + '.enable');
    await page.resize(width, height);
    if (url !== 'about:blank') await send('Page.navigate', { url });
  } catch (e) { await page.close(); throw e; }
  return page;
}
