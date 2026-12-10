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

- `?motion=off`: dừng animation môi trường.
- `?environment=off`: tắt toàn bộ L0/L1.
- Tôn trọng reduced-motion và tab ẩn. Nếu thiếu nền mới, dùng nền cũ không có overlay động.
- Giữ GSAP cho animation thẻ, không thêm dependency.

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
