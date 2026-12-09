# GHÉP ĐÔI XÓM NGHÈO

Prototype giao diện ghép đôi nam – nữ, phong cách PUBG / tactical. Logo Xóm Nghèo là nhận diện riêng, không đổi chủ đề thành fantasy.

## Chạy local

```bash
npm install
npm run dev
```

`npm run build` tạo bản tĩnh trong `dist/`. Chỉ dùng Vite, Vanilla JS, CSS và GSAP; không React, không backend/database ở giai đoạn UI.

## Phạm vi

- Hai danh sách nam/nữ, dữ liệu demo, rút thẻ nam trước rồi nữ, kết quả và lịch sử, loại người đã ghép khỏi pool, reset demo.
- Kết quả được quyết định trước animation. `drawPair()` trong `app.js` là mock cục bộ, sau này thay bằng API backend. Không dùng dữ liệu thật hoặc quy tắc riêng tư trong frontend công khai. Nếu triển khai ghép chỉ định, công bố thể lệ.
- VGPU: [Holographic Card](https://vgpu.sh/examples/holographic-card) là reference cho lớp foil. Chưa tích hợp WebGPU; CSS foil là fallback chạy ngay. Giữ phần renderer độc lập với logic và GSAP.
- Đặt logo gốc tại `public/assets/logo.webp` (hoặc sửa đường dẫn trong HTML). Logo và ảnh nền chính thức chưa có trong skeleton. Chỉ sử dụng tài sản được phép.

## Ưu tiên tiếp theo

Hoàn thiện theme PUBG, thẻ và choreography; sau khi duyệt UI mới nối backend. Không mở rộng scope.
