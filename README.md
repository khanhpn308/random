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

## Airdrop — Smoke V3

Concept Airdrop đã được chọn. Hai concept còn lại lưu làm tham chiếu. L1 phát các cụm khói độc lập từ miệng thùng, bay lên, nở rộng và tan dần. Không lắc cả cột khói.

Cần bổ sung 5 file WebP của gói V3 (chưa có trong repo tại thời điểm commit source):

- `public/assets/backgrounds/airdrop-clean-desktop.webp`
- `public/assets/backgrounds/airdrop-clean-mobile.webp`
- `public/assets/overlays/smoke-puff-1.webp`, `smoke-puff-2.webp`, `smoke-puff-3.webp`

Nếu thiếu nền sạch, frontend dùng background Airdrop cũ và không bật emitter mới để tránh chồng khói. `?motion=off` tạm dừng môi trường. Tôn trọng reduced-motion và tab ẩn trong production. GSAP vẫn điều khiển animation thẻ.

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

Kiểm tra Airdrop trên desktop/mobile, fallback khi thiếu asset và `prefers-reduced-motion`.
