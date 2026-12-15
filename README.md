# GHÉP ĐÔI XÓM NGHÈO

Prototype giao diện ghép đôi nam – nữ, phong cách PUBG / tactical. Logo Xóm Nghèo là nhận diện riêng, không đổi chủ đề thành fantasy.

## Chạy local

```bash
npm install
npm run dev
```

`npm run build` tạo bản tĩnh trong `dist/`. Stack giữ nguyên Vite, Vanilla JS, CSS và GSAP; không React, không backend/database ở giai đoạn UI.

## Airdrop V4.5 — thiết kế environment đã duyệt

Asset production đã nằm trong `public/assets/backgrounds/` và `public/assets/overlays/`. Không cần upload thủ công. Nền sạch desktop 1920×968 và mobile 935×1920 giữ tỉ lệ ảnh đã nghiệm thu; production dùng cover không kéo méo. Hai concept Outpost/Final Zone giữ làm tham chiếu.

L1 gồm 3 dù rơi độc lập, 4 cụm sương cục bộ nhanh hơn 25%, 6 cụm cỏ đung đưa, khói đỏ rising-puff V3.1 và 2 occluder đá phía trước cỏ cho từng viewport. `environment.js` và `airdrop-smoke.css` điều khiển scene, độc lập với `app.js` và logic thẻ.

- Mặc định animation ON cho cả môi trường và thẻ, không có nút Bật/Tắt trên trang chính. `?motion=on` bật đầy đủ; `?motion=off` tắt; `?motion=auto` theo cài đặt hệ thống. Tab ẩn vẫn tạm dừng idle.
- `?environment=off`: tắt toàn bộ L0/L1.
- Chế độ `?motion=auto` tôn trọng reduced-motion; tab ẩn tạm dừng idle. Nếu thiếu nền mới, dùng nền cũ không có overlay động.
- Giữ GSAP là dependency hiện có; chuyển động thẻ dùng Motion V3 CSS đã duyệt, không thêm dependency.

## Phạm vi

- Hai danh sách nam/nữ chỉ hiển thị người chưa ghép; sau khi cặp được xác nhận, hai tên được loại khỏi bảng, bộ đếm cập nhật và lịch sử vẫn lưu kết quả. Dữ liệu gốc được giữ nguyên; tải lại trang để bắt đầu demo mới.
- Kết quả được quyết định trước animation. `drawPair()` trong `app.js` là mock cục bộ, sau này thay bằng API backend. Không dùng dữ liệu thật hoặc quy tắc riêng tư trong frontend công khai. Nếu triển khai ghép chỉ định, công bố thể lệ.
- VGPU: [Holographic Card](https://vgpu.sh/examples/holographic-card) là reference cho lớp foil. Chưa tích hợp WebGPU; CSS foil là fallback chạy ngay. Giữ phần renderer độc lập với logic và GSAP.
- Logo Xóm Nghèo do chủ sở hữu cung cấp nằm tại `public/assets/logo.webp` (160×160, alpha), cùng tiêu đề trong container `.brand` responsive.
- Tiêu đề sự kiện dùng asset WebP alpha `public/assets/brand-title.webp` (400×78), render thành ba layer CSS clip: chữ metallic lớn hơn khoảng 11%, underline mảnh hơn 40%, vệt sáng dọc giữ nguyên. Logo vẫn là asset riêng; header giữ bố cục compact cũ và có text fallback khi ảnh lỗi.

## Card Motion V3

- Card Skin: crest 82% (max 188px), avatar frame 78% (max 178px); logo mặt úp 60% × 56% của slot, tâm (50%, 43,5%); huy hiệu mặt mở 70% × 65%, tâm (50%, 46%); cả hai dùng contain, nằm trong viền nhỏ; khung và clip ảnh thật không đổi; bỏ nhãn giới tính riêng và mã serial trên thẻ, giữ tên người chơi. Không thay đổi asset gốc.

- Trang chính `index.html` dùng `app.js` + các module trong `cards/`. Click RÚT THẺ GHÉP ĐÔI, hai bộ xào theo Riffle V4 rồi hai thẻ úp xuất hiện đồng thời; click từng thẻ hoặc vùng trống để mở các thẻ còn úp. Lịch sử cập nhật đúng một lần sau khi cả hai mở. Không hiển thị hướng dẫn phụ, nút Mở cả hai thẻ hoặc Đặt lại demo dưới CTA; thao tác click/tap vùng trống vẫn mở cả hai thẻ còn úp.
- CSS 3D Motion V3 đã được nghiệm thu; không thay keyframe, easing, flip 1 s. GSAP vẫn giữ dependency nhưng không điều khiển flip V3. VGPU chưa tích hợp.
- `public/assets/cards/hex-frame.svg` dùng chung cho cả mặt úp và mặt mở. Mặt úp dùng `logo-back-male.webp` cho thẻ nam và `logo-back-female.webp` cho thẻ nữ; cả hai là logo line-art vàng, nền trong suốt, không có khung nền. `hex-frame.svg` vẫn phủ phía trên logo. Mặt mở dùng huy hiệu demo trong `public/assets/cards/male/` và `public/assets/cards/female/`, mỗi thư mục có `1.webp`–`20.webp`. Lượt 1–20 dùng logo cùng chỉ số cho hai giới, lượt 21 trở lại logo 1; chỉ số dựa trên số cặp đã hoàn tất, không ảnh hưởng lựa chọn người ngẫu nhiên. Tải lại trang bắt đầu lại từ 1. Kích thước logo không đổi. Avatar người thật được ưu tiên nếu participant có `avatar_path`; ảnh được clip trong `.avatar-clip` cố định, frame SVG nằm trên cùng. `avatar_scale` và `avatar_offset_x/y` điều chỉnh riêng từng người. Không có ảnh hoặc ảnh lỗi tải sẽ fallback về emblem mặc định theo lượt. Frontend preload và decode ảnh ngay khi snapshot cấp quyền reveal, tận dụng khoảng đệm `revealAt`; flip chỉ bắt đầu khi ảnh sẵn sàng, tránh hiện avatar sau khi mặt thẻ đã lật.
- Các PNG trong `public/assets/textures/` là mẫu texture tham chiếu; CSS render vật liệu và foil động.
- `/reference/index.html` dẫn tới bản baseline độc lập `approved-v3-original.html`, không nhập module production; giữ nguyên để so sánh.

## Dual Deck Riffle Shuffle V4

- Hai lượt cắt packet, cascade đan xen, gom bài; rút hai thẻ vào trung tâm đồng thời với thời gian bay 850 ms (chậm hơn preview 650 ms). Tối đa 6 thẻ mỗi pool, dùng logo mặt úp riêng nam/nữ hiện có.
- Desktop phủ bảng danh sách tạm thời; mobile xào hai bộ ngay sân khấu, giữ các tab. Không thêm nút hoặc dependency. Web Animations API giữ nhịp preview V4; Motion V3 không đổi.
- `cards/card-shuffle.js` chỉ diễn hoạt; `drawPair()` vẫn giữ kết quả trước animation. Motion off hoặc gián đoạn/lỗi animation chuyển thẳng sang hai thẻ úp, không đổi cặp. Danh sách/lịch sử chỉ cập nhật sau khi cả hai thẻ mở.

## Kiểm thử

```bash
npm run build
npm run preview
```

Kiểm tra Airdrop trên desktop/mobile, fallback khi thiếu asset và `prefers-reduced-motion`.

## Backend — Supabase Edge API

Edge Function `pairing` kết nối 12 RPC server-only theo [BACKEND_SPEC.md](BACKEND_SPEC.md), đã tích hợp vào sân khấu live, bản demo chạy riêng bằng ?mode=demo. Base URL: `https://dhwafqqpryldacfzjehr.supabase.co/functions/v1/pairing`.

- Viewer: GET /time (đồng hồ server), đọc public.live_state qua Data API. Các route quản trị/điều khiển yêu cầu access JWT của người dùng trong Authorization Bearer và publishable key trong apikey. Auth server xác minh JWT; RPC kiểm tra Host theo events.admin_user_id.
- POST /admin/participants/import nhận object có trường rows (mảng id, display_name, gender), tối đa 500 dòng và 256 KiB body. PATCH /admin/participants/:id sửa/withdraw; PATCH /admin/participants/:id/avatar lưu avatar path/crop metadata; DELETE /admin/participants/:id xóa người và các chỉ định liên quan trong một transaction, chỉ ở draft. POST /admin/rules nhận id, male_id, female_id, enabled. PATCH /admin/rules/:id nhận đầy đủ male_id, female_id, enabled để không phát sinh thao tác read/merge ngoài transaction.
- CORS mặc định chỉ chấp nhận localhost và 127.0.0.1 trên cổng 5173 hoặc 4173. Trước khi triển khai frontend, đặt Edge Function secret PAIRING_ALLOWED_ORIGINS thành danh sách origin HTTPS production chính xác, phân cách bằng dấu phẩy. Không dùng wildcard.
- Gateway verify_jwt=false để hỗ trợ public /time và API keys mới; các route protected xác minh JWT bên trong function. Rate limit theo actor và giới hạn body là best effort theo isolate, không phải distributed rate limiter. Không ghi credential vào repo hoặc frontend.
- Host đã được liên kết với event singleton draft trên project hiện tại. Với project mới: trong Supabase Dashboard, tắt public signup và anonymous sign-ins, giữ Email provider; tạo đúng một tài khoản Host bằng Authentication > Users. Sau đó liên kết UUID của Host với singleton private.events (id=1) bằng thao tác quản trị riêng. Không sử dụng tài khoản giả cho production. Cấu hình trong supabase/config.toml là cấu hình local; không tự động áp dụng lên hosted project.
- Kiểm thử HTTP: chạy `node supabase/tests/pairing_api_smoke.mjs` với hai biến môi trường PAIRING_API_URL và PAIRING_PUBLISHABLE_KEY. Không commit token. Các probe Host/non-Host tùy chọn chỉ đọc hoặc gửi input không hợp lệ; không thay đổi kết quả sự kiện. Cần rehearsal riêng với Host hợp lệ trước khi vận hành.

## Admin UI

Trang riêng `/admin.html`, không đổi sân khấu. Sao chép `.env.example` sang `.env.local`, lấy publishable key từ Dashboard Settings → API Keys, chạy `npm install`, `npm run test:admin`, `npm run dev`, mở `http://localhost:5173/admin.html`. Build multi-page: `npm run build`, `npm run preview` rồi mở `/admin.html`.

SDK `@supabase/supabase-js` pin 2.109.0. Tạo và commit package-lock.json khi chạy npm install trong môi trường có Internet; chưa xác minh build trong môi trường hiện tại. Không dùng service_role/secret trong Vite. Login dùng tài khoản Host đã tạo. Start/Complete đã nối API và hiện được mở khóa theo yêu cầu chủ sở hữu (`STAGE_LIVE_READY=true`). Khi sự kiện ở trạng thái draft hoặc completed, tab Sự kiện có nút XÓA TRẮNG DỮ LIỆU TEST; Host phải nhập chính xác `RESET`. Thao tác xóa toàn bộ participants (cả nam và nữ), pairing_rules, pairs/history của sự kiện và đưa singleton về draft; nếu reset từ completed thì làm mới created_at, còn nếu reset từ draft thì giữ created_at. Giữ tài khoản Host, schema và assets. Khi event completed, có thêm nút **RESET TRẠNG THÁI NGƯỜI CHƠI** riêng: mọi participant (kể cả người rút lui) trở về `available`, xóa pairs/history nhưng giữ nguyên participant rows, ID, tên, giới tính, avatar path/crop metadata, `pairing_rules`, Host, schema và assets; event trở về draft để dùng lại roster. Đây là thao tác khác với XÓA TRẮNG, chỉ dùng cho dữ liệu test; hãy export lịch sử trước nếu cần lưu. Trong draft, mỗi người có nút Xóa riêng; xóa một người cũng xóa các chỉ định gắn với người đó. Backend chỉ cho reset khi draft/completed (không active), yêu cầu Host nhập RESET và xác nhận đây là dữ liệu test; backend không tự phân loại test/production. Tuyệt đối không dùng để xóa dữ liệu sự kiện production. Đây là mở khóa điều khiển, không phải xác nhận nghiệm thu Realtime end-to-end; không start production trước khi kiểm tra Host/Viewer và đồng bộ trên thiết bị thật. Link Host/Viewer trỏ vào sân khấu live. Khi có origin Vercel chính thức, cấu hình PAIRING_ALLOWED_ORIGINS trên Edge Function và hai biến VITE_ trên Vercel.

- Nhập danh sách trong tab Danh sách: chọn pool, dán mỗi tên trên một dòng rồi nhấn **Lưu danh sách** để kiểm tra và ghi thẳng vào database; không có màn hình Xem trước hoặc bước xác nhận nhập. Nếu nhập đúng một tên, Host có thể chọn ảnh và căn chỉnh ngay trong form; một ảnh không được gán chung cho nhiều tên. Khi nhập nhiều tên, để trống ảnh rồi dùng Sửa từng người để upload/crop riêng. Import CSV vẫn nhập tên/giới tính như cũ. Tên trùng vẫn được lưu thành các người riêng biệt với ID riêng; lỗi validation sẽ chặn toàn bộ batch.
- Form Thêm/dán và hộp thoại Sửa avatar hỗ trợ cả kéo-thả ảnh vào drop zone và file picker truyền thống; giữ cả hai cách. Mỗi lần kéo-thả chỉ nhận một ảnh, dùng chung kiểm tra JPG/PNG/WebP và giới hạn 10 MB.
- Avatar lưu trong Supabase Storage bucket `participant-avatars` (public-read, Host-only write), Database lưu path và crop metadata. Ảnh đầu vào JPG/PNG/WebP tối đa 10 MB được resize/encode thành WebP tối đa 2 MB. Crop editor có Zoom 1–3×, Offset X/Y −50%..50%; ảnh được clip bên dưới frame lục giác. Không có avatar hoặc ảnh lỗi sẽ fallback về emblem mặc định. Người tham gia phải đồng ý công khai ảnh.

## Frontend — Realtime C

Trang chính mặc định là Viewer, không có quyền điều khiển, kể cả khi trình duyệt có session Host. Các URL local:

- `http://localhost:5173/` hoặc `/?mode=viewer`: Viewer thật, không cần login.
- `/?mode=host`: Host thật, đăng nhập ở `/admin.html` cùng origin trước. Server phải xác minh quyền qua /admin/state; query param không cấp quyền.
- `/?mode=rehearsal`: rehearsal offline với 3+3 người giả, cùng controller/timeline/renderer live, chỉ lưu sessionStorage theo tab, không gọi Supabase. F5 giữ lượt; mở tab mới không sao chép session để bắt đầu rehearsal mới. Không phải Realtime test giữa thiết bị.
- `/?mode=demo`: demo UI cũ với mock data; không fallback tự động sang demo khi lỗi mạng/cấu hình.

Sân khấu subscribe duy nhất public.live_state, hydrate snapshot sau SUBSCRIBED và loại version cũ. Server clock lấy mẫu RTT từ /time; seed điều khiển riêng phần xào bài mô phỏng. Card Motion V3 giữ CSS cũ, renderer chỉ nhận tên thẻ đã được server cấp quyền reveal; roster/history theo confirmed snapshot. Late join bỏ qua phần shuffle đã trễ (không seek WAAPI); snapshot confirmed khi vào muộn hiển thị trạng thái cuối, còn client đã thấy round pending luôn phát đủ flip 1 s sau khi avatar decode xong. Host khóa command khi socket/hydration/clock/auth chưa sẵn sàng. Draw request ID giữ trong sessionStorage khi response chưa rõ; khi snapshot đã có round mới không tạo thêm draw. Host auto confirm sau khi cả hai thẻ đã nhận lệnh mở, đến đủ mốc flip và render hoàn tất; không auto reveal.

Khi event chuyển sang `completed`, sân khấu public đổi sang history-only: chỉ giữ panel **LỊCH SỬ GHÉP ĐÔI**, ẩn header, roster nam/nữ, card stage, CTA, mobile tabs và footer. Backend tự hoàn tất trong transaction xác nhận cặp cuối cùng khi một trong hai pool `available` cạn; người dư ở pool lớn hơn vẫn được giữ lại. Host vẫn có thể kết thúc thủ công bất kỳ lúc nào; lịch sử confirmed không bị xóa. Reset người chơi là thao tác riêng trong Admin.

Kiểm thử local:

```bash
npm install
node --test tests/admin-utils.test.js tests/live-state.test.js
npm run build
npm run dev
```

Trước khi start production, kiểm tra rehearsal trên desktop/mobile, motion=off, F5 lúc đang xào và lúc đã mở một thẻ, click ngoài/scroll/control, đăng nhập Host và Viewer thật trong cửa sổ riêng ở draft, kiểm tra socket/clock. Không test draw trên event production đã nhập danh sách; cần môi trường test tách biệt để nghiệm thu WebSocket end-to-end (2 thiết bị, concurrency, đo skew <=500 ms). CORS origin production cần thiết lập tại Edge Function. Việc mở khóa Start/Complete không đồng nghĩa các kiểm tra này đã PASS; build và screenshot trình duyệt của revision mới cần được xác minh sau deploy.
