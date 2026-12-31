# Thời tiết pixel

[![Tests](https://github.com/CTTDuy/pixel-weather/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/CTTDuy/pixel-weather/actions/workflows/tests.yml?query=branch%3Amain)

**Mở trang: <https://cttduy.github.io/pixel-weather/>** · [English](#english)

Một trang thời tiết vẽ bằng tranh pixel: vịnh có đảo đá vôi, thuyền buồm, bụi tre. Kéo ngang qua tranh là đi qua 24 giờ của ngày đang chọn; trời, mặt trời, trăng sao, mây, mưa và nhiệt độ đổi theo. Bấm một ngày khác thì tranh tan dần thành thời tiết của ngày đó; vuốt lên để xem cả tuần.

Cả app là một file `index.html`, không thư viện, không font hay ảnh ngoài. Tranh do code tự vẽ từng điểm ảnh.

![Ban ngày: núi Phú Sĩ, Tháp Tokyo bên vịnh, trời nắng, thanh giờ và dự báo 10 ngày ở phía dưới](docs/ban-ngay.png)

![Ban đêm: cùng khung cảnh, có trăng sao và cửa sổ các toà nhà sáng đèn](docs/ban-dem.png)

Số liệu trong hai ảnh là số đặt ra để chụp, không phải dự báo thật. Trong app chỉ có dự báo thật.

## English

A weather page drawn in pixel art. Drag sideways to move through the 24 hours of a day: the sky, sun, moon, clouds, rain and temperature change as you go. Tap another day and the picture dissolves into that day's weather; swipe up for the week and the details of the chosen hour. Eleven landmarks appear when you pick a city near them. The interface is in Vietnamese and English.

- The whole app is one `index.html`, with no libraries and no outside images or fonts. Forecasts come from [Open-Meteo](https://open-meteo.com/).
- It never asks for your location. You pick a city.
- `server/` is an optional small Node API with caching and a rate limit. Run `npm test` for its 23 tests. They need Node 20 or later and make no real network calls.
- `kiem/thu.mjs` checks the page itself in Chrome: 124 checks with a fake server, covering dragging, city search, lost network and old saved data. You need Chrome or Chromium on macOS or Linux; there is nothing to install. `kiem/doi-ngay.mjs` adds 90 checks for the day change, the week panel, the snow and the Back button. From the repo folder:

  ```bash
  python3 -m http.server 8460 --bind 127.0.0.1   # leave this running
  node kiem/thu.mjs                              # in a second terminal
  node kiem/doi-ngay.mjs
  ```

  If Chrome is somewhere unusual, point to it: `CHROME=/path/to/chrome node kiem/thu.mjs`.

To try it, open `index.html`. The numbers in the screenshots above were made up for the pictures; the app itself only shows real forecasts.

## Cách mở

- Bấm đúp `index.html` để mở bằng trình duyệt. Xong.
- Hoặc chạy máy chủ tạm rồi vào http://127.0.0.1:8460/ :
  `python3 -m http.server 8460 --bind 127.0.0.1 --directory pixel-weather`
- Cần có mạng ở lần mở đầu tiên để lấy dự báo.

## Cách dùng

- **Kéo ngang** trên tranh (chuột hoặc ngón tay): cả bề ngang màn hình là 24 giờ, kéo sang phải là đi tới. Kéo quá nửa đêm thì sang ngày kế.
- **Phím mũi tên trái/phải**: lùi hoặc tới từng giờ. Thanh mảnh phía dưới cho biết đang ở đâu trong ngày; vạch vàng nhỏ là giờ hiện tại.
- **Bây giờ**: quay về giờ hiện tại của thành phố đang xem.
- **Dải ngày** phía dưới: bấm một ngày để xem ngày đó (10 ngày ở màn rộng, 7 ngày ở màn hẹp). Tranh tan dần sang ngày mới trong khoảng 0,7 giây và số nhiệt độ lăn theo; máy bật "giảm chuyển động" thì đổi ngay.
- **Vuốt lên**, bấm nút mũi tên cạnh **Bây giờ**, hoặc phím mũi tên lên: mở bảng tuần. Mỗi dòng có thứ, hình, khả năng mưa hoặc tuyết, nhiệt độ thấp, thanh nhiệt độ so với cả dải ngày, nhiệt độ cao. Bên dưới (hoặc bên phải ở màn rộng) là các ô của giờ đang chọn: mưa hoặc tuyết, gió, cảm giác như, độ ẩm, UV, giờ mặt trời mọc và lặn. Số nào Open-Meteo không có thì ghi `--`.
- **Vuốt xuống**, bấm lại nút mũi tên, hoặc phím Esc: đóng bảng. Nút quay lại của điện thoại hay trình duyệt cũng đóng bảng. Trong bảng, phím mũi tên lên/xuống đi giữa các ngày, Enter để chọn; trái/phải vẫn đổi giờ. Màu bảng ăn theo cảnh đang hiện.
- **Tên thành phố** (góc trên trái): bấm để gõ tìm, hoặc chọn một trong sáu thành phố có sẵn. Lần đầu mở là Đà Nẵng.
- **°C / °F**, **EN / VI**: đổi đơn vị và ngôn ngữ. Chọn °F thì gió hiện mph, mưa và tuyết hiện inch. App nhớ các lựa chọn này trong trình duyệt.
- Giờ hiển thị luôn là giờ địa phương của thành phố đang xem, có ghi múi giờ (ví dụ GMT+9).

## Địa danh

Thành phố nào gần một địa danh sau đây (khoảng 40 km) thì tranh vẽ địa danh đó thay cho thuyền: Tháp Rùa, Cầu Rồng, Landmark 81, chùa Thiên Mụ, Tháp Tokyo, Big Ben, Tượng Nữ thần Tự do, Tháp Eiffel, Nhà hát Opera Sydney, Marina Bay Sands, Kim tự tháp Giza. Khung cảnh quanh đó cũng đổi theo: núi Phú Sĩ và hoa anh đào ở Tokyo, phố và cột đèn ở London, đồi cát ở Giza, liễu rủ ở Hà Nội. Đêm thì sáng đèn. Hình tự vẽ bằng lệnh, đã giản lược; hoa anh đào nở quanh năm, không theo mùa thật. Xem thử một địa danh khi đang ở thành phố khác: thêm `?lm=tokyo` vào cuối địa chỉ.

## Cài lên điện thoại

Mở https://cttduy.github.io/pixel-weather/ rồi:

- **Android, file APK:** tải ở mục [Releases](https://github.com/CTTDuy/pixel-weather/releases), mở file rồi cho phép cài từ nguồn này. Cần Android 8 trở lên. Mã vỏ app ở `android/`, dựng bằng `android/build.sh`, không cần Gradle.
- **Android (Chrome):** menu ba chấm, chọn **Cài đặt ứng dụng** hoặc **Thêm vào màn hình chính**.
- **iPhone (Safari):** nút **Chia sẻ**, chọn **Thêm vào MH chính**.

App mở toàn màn hình, có biểu tượng riêng, và mở được khi mất mạng (hiện dự báo lần gần nhất).

## App gửi gì ra ngoài

Chỉ hai thứ, và chỉ tới Open-Meteo:

1. Toạ độ (làm tròn hai số lẻ) của thành phố bạn chọn, để lấy dự báo.
2. Chữ bạn gõ vào ô tìm thành phố (từ hai ký tự trở lên).

App không dùng định vị của trình duyệt, không có theo dõi, không cookie, không tải font hay ảnh. Trong file có khai báo CSP chỉ cho phép nối tới `api.open-meteo.com` và `geocoding-api.open-meteo.com`, nên trình duyệt sẽ chặn mọi kết nối khác.

Lựa chọn và dự báo lần gần nhất được lưu ở localStorage của trình duyệt (ngay trên máy) để mở lại cho nhanh; app luôn ghi "Cập nhật lúc ...". Khi mạng hỏng app báo lỗi bằng chữ, có nút **Thử lại**, và vẫn hiện bản đã lưu nếu có. Nếu chưa có số liệu nào thì tranh mờ đi và ô nhiệt độ để trống, để không ai tưởng đó là thời tiết thật.

## Dữ liệu và giấy phép

- Dự báo và tìm thành phố: [Open-Meteo](https://open-meteo.com/). Weather data by Open-Meteo.com, giấy phép CC BY 4.0. Dòng ghi nguồn có sẵn ở cuối màn hình.
- Gói miễn phí của Open-Meteo **chỉ dành cho mục đích phi thương mại** (dưới 10.000 lần gọi mỗi ngày). Muốn dùng để kiếm tiền hay gắn quảng cáo thì phải mua gói trả phí của họ.
- Ý tưởng "kéo ngang để đi qua một ngày" lấy cảm hứng từ một app thời tiết tranh pixel khác. Tranh, bố cục và mã ở đây tự làm từ đầu, không dùng lại hình hay mã của app đó. Cách "bấm một ngày thì tranh biến thành ngày đó" và bảng tuần vuốt lên cũng học ý từ một app tranh pixel khác, cũng không dùng lại hình hay mã.

## Cỡ file

`index.html`: 98.978 byte (khoảng 97 KB; nén gzip còn khoảng 37 KB). Mã để nguyên cho dễ đọc, chưa nén gọn.

## Tranh được vẽ thế nào

- Vẽ ở độ phân giải thấp (khoảng 92.000 điểm, ví dụ 427x267 ở màn 1280x800, 220x478 ở điện thoại 440x956) rồi phóng lên theo số nguyên, không làm mờ.
- Mỗi dải màu ít tông và chuyển bằng dither ma trận Bayer 4x4: trời 5 tông cộng 1 tông quầng sáng, nước 4 tông, đảo 5 tông suy ra từ màu chân trời. Cả khung hình có khoảng 28-35 màu.
- Bảng màu bám theo giờ mọc và giờ lặn thật của ngày đó, nên mùa đông ở London trời tối sớm.
- Hàm `render(buf, W, H, sc)` là hàm thuần: cùng giờ, thời tiết, kích thước, hạt giống và số khung thì ra y hệt từng điểm ảnh. Mỗi thành phố có một hạt giống riêng nên dáng đảo khác nhau đôi chút.
- Đổi ngày: giữ lại khung đang hiện, vẽ cảnh mới vào bộ đệm riêng, rồi mỗi điểm lấy từ cảnh cũ hay cảnh mới tuỳ ngưỡng Bayer của nó, nên không sinh màu lạ. Bấm dồn thì tan tiếp từ đúng khung đang hiện.
- Tuyết đọng: cộng dồn lượng tuyết từng giờ, khoảng 5 cm là phủ kín đảo, mái nhà và địa danh; trời ấm hoặc mưa thì tan dần. Đây là ước lượng cho đẹp tranh, không phải số đo độ dày tuyết.
- Hoạt ảnh khoảng 15 khung/giây, dừng khi tab ẩn. Nếu máy bật "giảm chuyển động" thì tranh đứng yên, vẫn đổi khi kéo.

## Back end (không bắt buộc)

Bản trên GitHub Pages không cần máy chủ: trang gọi thẳng Open-Meteo. Thư mục `server/` là một API nhỏ đứng giữa, viết bằng Node, không thư viện ngoài.

```
npm start      # rồi mở http://127.0.0.1:8461/
npm test       # thử API, không gọi mạng thật
```

Máy chủ phát chính file `index.html` này, chỉ đổi địa chỉ gọi dữ liệu sang `/api`. Cần Node 20 trở lên. Đổi cổng: `PORT=9000 npm start`.

| Địa chỉ | Tham số | Lưu tạm |
|---|---|---|
| `GET /api/forecast` | `latitude`, `longitude` | 10 phút |
| `GET /api/geocode` | `name` (2-80 ký tự), `language` (`vi`, `en`) | 24 giờ |
| `GET /api/health` | | |

- Tham số khác bị bỏ qua; máy chủ tự ghép phần còn lại, nên không ai mượn nó để gọi thứ khác.
- Toạ độ làm tròn hai số lẻ, các vị trí sát nhau dùng chung bản lưu. Nhiều người hỏi cùng lúc chỉ tốn một lượt gọi Open-Meteo.
- Đầu trả lời `x-cache`: `HIT`, `MISS`, hoặc `STALE` khi Open-Meteo hỏng và máy chủ đưa bản cũ (tối đa khoảng 6 giờ). `age` là số giây đã cũ; trang dùng nó để ghi đúng giờ cập nhật.
- Lỗi: 400 đầu vào sai, 429 quá 60 lượt mỗi phút, 502 Open-Meteo hỏng, 504 Open-Meteo quá 8 giây.
- Bản lưu nằm trong bộ nhớ, tắt máy chủ là mất. Mặc định chỉ nghe trên máy này. Muốn đưa lên mạng thì cần thêm HTTPS, và nếu đứng sau proxy thì phần giới hạn lượt gọi phải đọc địa chỉ thật từ proxy.

## Kiểm thử

Phần thử API chỉ cần `npm test`. Các bài thử trang cần Chrome hoặc Chromium trên macOS hay Linux, và một máy chủ tạm ở cổng 8460; không phải cài thêm gì. Đứng trong thư mục repo:

```bash
python3 -m http.server 8460 --bind 127.0.0.1   # để chạy
node kiem/thu.mjs                              # ở cửa sổ dòng lệnh khác
node kiem/doi-ngay.mjs
```

Chrome nằm chỗ khác thì chỉ đường: `CHROME=/đường/dẫn/tới/chrome node kiem/thu.mjs`. Bài thử mở Chrome không cửa sổ với hồ sơ tạm, không đụng tới Chrome bạn đang dùng.

- `node kiem/thu.mjs`: 124 bài thử tự động, **không gọi mạng thật** (dùng máy chủ giả và chặn Open-Meteo ở tầng mạng).
- `node kiem/doi-ngay.mjs`: 90 bài thử cho phần đổi ngày, bảng tuần, ô chi tiết, màu bảng, tuyết và nút quay lại; in luôn số khung hình đo được. **Không gọi mạng thật.**
- `node kiem/chup.mjs`: chụp lại 30 ảnh trong `shots/` và hai ảnh trong `docs/`, **không gọi mạng thật**: 16 ảnh tranh (06:00, 12:00, 17:30, 22:00, mưa, dông, sương mù, tuyết; hai cỡ màn), 9 ảnh giao diện (bảng tuần, bảng chọn thành phố, báo lỗi mạng, tiếng Anh) và 5 ảnh cỡ 440x956 (đêm và bốn địa danh). Đồng hồ trong trang được đóng băng nên chụp lại lúc nào cũng ra đúng ảnh cũ.
- `node kiem/that.mjs`: thử với dữ liệu thật, **có gọi mạng** đúng ba lần (tìm "London", dự báo London, dự báo Tokyo). Chỉ chạy khi cần.
- `kiem/so-lieu.mjs`: số liệu giả cho các bài thử và ảnh chụp, đúng khuôn câu trả lời của Open-Meteo. Trang không nạp và không biết tới file này.
- Tham số để ép trạng thái khi thử (số liệu vẫn là dự báo thật): `?d=<ngày 0-9>&h=<giờ, ví dụ 17.5>&tick=<số khung, tranh đứng yên>&lang=en&u=f`.

## Điều chưa làm

- Trăng mọc lúc mặt trời lặn và lặn lúc mặt trời mọc cho đẹp tranh; pha trăng tính theo ngày nhưng vị trí trăng không theo thiên văn thật. Mặt trời đi đúng theo giờ mọc/lặn nhưng luôn mọc bên trái, lặn bên phải.
- Mới có 11 địa danh; thành phố khác vẫn là vịnh đảo và thuyền buồm.
- Chưa có trên App Store hay Google Play. Bản APK mới thử trên máy Android 15 giả lập, chưa thử trên máy thật. iPhone chỉ cài qua Safari.
- Chưa có gió giật, hướng gió, cảnh báo thời tiết.
- Màn hẹp chỉ hiện 7 ngày đầu.
- Trên máy tính, mở bảng tuần bằng lăn chuột mà chưa bấm gì khác thì nút quay lại của Chrome rời trang luôn, vì Chrome không tính lăn chuột là thao tác của người dùng. Mở bằng nút mũi tên hoặc chạm thì đóng bảng đúng.
- Chưa thử trên Safari, Firefox và điện thoại thật; mới thử bằng Chrome trên máy tính ở cỡ 1280x800, 440x956, 390x844, 844x390, 320x568.
- Dòng "Cập nhật lúc" ghi theo giờ của máy, không theo giờ của thành phố đang xem.
