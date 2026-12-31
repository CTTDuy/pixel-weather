// Số liệu giả để thử và chụp ảnh, đúng khuôn câu trả lời của Open-Meteo. Chỉ dùng trong kiem/, trang không biết tới file này.
// Mười ngày bắt đầu từ hôm nay của thành phố đang hỏi (gọi __doiNgay thì là khoảng 22/4/2026), mỗi ngày một kiểu: quang, mây, mưa, dông, sương mù, tuyết lớn, mưa phùn, u ám, mưa rào, ít mây.
// SO_LIEU là đoạn mã chèn vào trang trước khi trang chạy; nó chỉ khai báo, bên gọi tự gắn vào fetch và đồng hồ:
//   __duBao(u)      trả lời cho địa chỉ dự báo u. Trang hỏi trường lạ thì trả lỗi 400, y như máy chủ thật.
//   __doiNgay(ms)   dời đồng hồ của trang về ngày 22/4/2026, giữ nguyên giờ; có ms thì đóng băng ở đúng lúc đó.
function mauNgay(start = Date.UTC(2026, 3, 22)) {
 const lists = v => Object.fromEntries(['time', ...v.split(',')].map(k => [k, []]));
 const plan = [[0, 31, 24, 8], [2, 31, 25, 12], [63, 27, 23, 22], [95, 29, 24, 38], [45, 27, 21, 4], [75, 1, -4, 16], [53, 25, 21, 9], [3, 27, 22, 14], [81, 29, 24, 20], [1, 32, 25, 30]];
 const j = {utc_offset_seconds: 25200, hourly: lists('temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day,apparent_temperature,relative_humidity_2m,uv_index,precipitation_probability,snowfall'), daily: lists('weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max')};
 plan.forEach((p, d) => {
  const dt = new Date(start + d * 864e5).toISOString().slice(0, 10), code = p[0], hi = p[1], lo = p[2], H = j.hourly, Dy = j.daily;
  Dy.time.push(dt); Dy.weather_code.push(code); Dy.temperature_2m_max.push(hi); Dy.temperature_2m_min.push(lo); Dy.sunrise.push(dt + 'T05:42'); Dy.sunset.push(dt + 'T17:48'); Dy.precipitation_probability_max.push({0: 0, 1: 5, 2: 10, 3: 20, 45: 10, 53: 60, 63: 90, 75: 95, 81: 80, 95: 85}[code]);
  for (let h = 0; h < 24; h++) {
   let c = code, cl = 13, pr = 0;
   if (code === 2) { c = h < 7 || h > 19 ? 1 : 2; cl = c === 1 ? 18 : 45; }
   else if (code === 63) { c = h < 8 ? 3 : h < 11 ? 61 : h < 17 ? 63 : h < 21 ? 61 : 3; cl = 96; pr = c === 63 ? 4.2 : c === 61 ? 1.1 : 0; }
   else if (code === 95) { c = h < 9 ? 2 : h < 13 ? 3 : h < 21 ? 95 : 61; cl = c === 2 ? 55 : 100; pr = c === 95 ? 11 : c === 61 ? 1.5 : 0; }
   else if (code === 45) { c = h < 10 ? 45 : h < 14 ? 2 : 1; cl = c === 45 ? 62 : c === 2 ? 40 : 15; }
   else if (code === 3) cl = 97;
   else if (code === 53) { c = h % 8 < 3 ? 51 : h % 8 < 6 ? 53 : 55; cl = 92; pr = .3; }
   else if (code === 75) { c = h < 5 ? 73 : h < 21 ? 75 : 71; cl = 95; pr = c === 75 ? 2 : 1; }
   else if (code === 81) { c = (h / 3 | 0) % 2 ? 81 : 2; cl = c === 81 ? 86 : 50; pr = c === 81 ? 3 : 0; }
   else if (code === 1) cl = 14;
   H.time.push(dt + 'T' + (h < 10 ? '0' : '') + h + ':00'); H.temperature_2m.push(Math.round((lo + (hi - lo) * (.5 + .5 * Math.cos((h - 14.5) / 12 * Math.PI))) * 10) / 10);
   H.weather_code.push(c); H.cloud_cover.push(cl); H.precipitation.push(pr); H.wind_speed_10m.push(p[3] + (h % 5)); H.is_day.push(h >= 6 && h < 18 ? 1 : 0);
   const T = H.temperature_2m[H.temperature_2m.length - 1], wet = pr > 0;
   H.apparent_temperature.push(T + (T > 26 ? 3 : T < 8 ? -5 : 0)); H.relative_humidity_2m.push(wet ? 92 : c === 45 ? 97 : Math.round(80 - (T - lo) * 3)); H.uv_index.push(Math.round(Math.max(0, Math.sin((h - 6) / 12 * Math.PI)) * (cl > 80 ? 3 : 10) * 10) / 10);
   H.precipitation_probability.push(wet ? Math.min(95, 55 + pr * 8 | 0) : cl > 80 ? 20 : 0); H.snowfall.push(c === 75 ? 1.5 : c > 70 && c < 78 ? .7 : 0);
  }
 });
 return j;
}
function duBao(u) {
  const q = new URL(u).searchParams, lon = +q.get('longitude');
  const [off, timezone] = { 139.65: [32400, 'Asia/Tokyo'], 103.85: [28800, 'Asia/Singapore'], '-0.13': [3600, 'Europe/London'], '-74.01': [-14400, 'America/New_York'] }[lon] || [25200, 'Asia/Ho_Chi_Minh'];
  const all = mauNgay(Math.floor((Date.now() + off * 1000) / 864e5) * 864e5);
  const reply = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'content-type': 'application/json' } });
  const out = { latitude: +q.get('latitude'), longitude: lon, utc_offset_seconds: off, timezone };
  for (const part of ['hourly', 'daily']) {
    out[part] = { time: all[part].time };
    for (const k of q.get(part).split(',')) {
      if (!(k in all[part])) return reply({ error: true, reason: 'Invalid variable ' + k }, 400);
      out[part][k] = all[part][k];
    }
  }
  return reply(out);
}
function doiNgay(frozen) {
  const R = Date, day = 864e5, shift = R.UTC(2026, 3, 22) - Math.floor((R.now() + 7 * 36e5) / day) * day, now = () => frozen ?? R.now() + shift;
  window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } };
}
export const SO_LIEU = `${mauNgay}\n${duBao}\n${doiNgay}\nwindow.__mauNgay = mauNgay; window.__duBao = duBao; window.__doiNgay = doiNgay;`;
