# GHÉP ĐÔI XÓM NGHÈO

Prototype giao diện ghép đôi nam – nữ, phong cách PUBG / tactical. Logo Xóm Nghèo là nhận diện riêng, không đổi chủ đề thành fantasy.

## Chạy local

```bash
npm install
npm run dev
```

`npm run build` tạo bản tĩnh trong `dist/`. Stack giữ nguyên Vite, Vanilla JS, CSS và GSAP; không React, không backend/database ở giai đoạn UI.

## Cài đặt environment assets

12 asset WebP đã có sẵn trong repository tại `public/assets/backgrounds/` và `public/assets/overlays/`.

- 6 background WebP: 3 concept × desktop 1920×1080 và mobile 1080×1920.
- 6 transparent overlay WebP: red smoke, golden grass, ground fog, amber searchlight, khaki dust và supply drops.
- Overlay giữ alpha transparency; mỗi concept chỉ tải những overlay cần thiết.

## Preview ba concept

- `/?scene=airdrop` — khói thính, cỏ, sương và dù tiếp tế.
- `/?scene=outpost` — đèn rọi chuyển động và sương mặt đất.
- `/?scene=final-zone` — bụi bay, cỏ và sương chiến trường.

Mặc định là Airdrop. Background tự chọn ảnh desktop/mobile theo viewport. CSS animation môi trường tạm dừng khi tab trình duyệt bị ẩn; `prefers-reduced-motion` giữ overlay ở trạng thái tĩnh. Thêm `&motion=off` để tạm dừng lớp môi trường. GSAP vẫn điều khiển animation thẻ.

## Phạm vi

- Hai danh sách nam/nữ, dữ liệu demo, rút thẻ, kết quả và lịch sử, loại người đã ghép khỏi pool, reset demo.
- Kết quả được quyết định trước animation. `drawPair()` trong `app.js` là mock cục bộ, sau này thay bằng API backend. Không dùng dữ liệu thật hoặc quy tắc riêng tư trong frontend công khai. Nếu triển khai ghép chỉ định, công bố thể lệ.
- VGPU: [Holographic Card](https://vgpu.sh/examples/holographic-card) là reference cho lớp foil. Chưa tích hợp WebGPU; CSS foil là fallback chạy ngay. Giữ phần renderer độc lập với logic và GSAP.
- Đặt logo gốc tại `public/assets/logo.webp` (hoặc sửa đường dẫn trong HTML). Không tự tạo logo thay thế.

## Kiểm thử

```bash
npm run build
npm run preview
```

Kiểm tra ba query scene trên desktop và mobile; kiểm tra fallback khi thiếu asset và `prefers-reduced-motion`.
