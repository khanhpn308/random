# UI Architecture Spec — GHÉP ĐÔI XÓM NGHÈO

> Bắt buộc đọc trước khi sửa UI. Mục tiêu: triển khai nhanh, ưu tiên chất lượng hình ảnh, tương tác và responsive. Đây là tài liệu định hướng duy nhất cho đợt UI; không tạo thêm hệ thống phase/gate/ADR.

## 1. Phạm vi và stack

- Một trang ghép đôi nam – nữ, dữ liệu giả lập, rút thẻ thay cho vòng quay.
- Giữ skeleton hiện có: `index.html`, `style.css`, `app.js`, Vite, GSAP; thêm module nhỏ chỉ khi cần cho VGPU. Vanilla JS/HTML/CSS, không chuyển sang framework.
- [VGPU Holographic Card](https://vgpu.sh/examples/holographic-card): ưu tiên kế thừa example chính thức cho hiệu ứng bề mặt thẻ; Motion V3 CSS đã duyệt điều phối chuyển động; GSAP vẫn là dependency cho hiệu ứng khác khi cần. CSS foil phải hoạt động độc lập khi WebGPU không khả dụng hoặc lỗi. Không viết rendering engine riêng.
- Backend, Supabase, auth, đăng ký thật, đồng bộ realtime và deploy production nằm ngoài phạm vi UI lần này. Giữ adapter `drawPair()` để thay bằng API sau. Chỉ dữ liệu demo; không đưa dữ liệu người chơi thật, bí mật hoặc bảng chỉ định thật vào repo public.
- Đích triển khai: static build `npm run build` → `dist/`, Vercel, không Docker.

## 2. Định hướng thị giác (bắt buộc)

Tên hiển thị chính xác: **GHÉP ĐÔI XÓM NGHÈO**.

- Chủ đề chính PUBG-inspired / battle royale: cảnh chiến trường điện ảnh, khói đỏ từ thùng thính, địa hình, tháp canh, dù hoặc máy bay ở xa; kim loại gunmetal, olive/khaki, vàng hổ phách. Hạn chế chi tiết gây nhiễu.
- Logo Xóm Nghèo gốc do chủ sở hữu cung cấp: chỉ chèn như asset nhận diện độc lập; không vẽ lại, bóp méo, đổi màu, đổi nội dung hoặc biến toàn bộ theme thành fantasy/hồng tím. Màu hồng tím chỉ làm điểm nhấn quanh nhận diện nếu cần.
- Thẻ quân sự cao cấp, kim loại tối, viền vàng, foil holographic có kiểm soát. Nam và nữ được phân biệt bằng hai logo line-art vàng riêng trên mặt úp; logo nền trong suốt, không có khung nền.
- Không sao chép tài sản game không có quyền sử dụng; ưu tiên cảnh/texture nguyên bản. Mockup là tham chiếu bố cục và mood, không phải ảnh nền của website.

## 3. Responsive layout

Một DOM và một nguồn state; CSS Grid/Flex + media queries để đổi bố cục, không tạo hai ứng dụng riêng. Các kích thước dưới đây là mặc định triển khai, có thể tinh chỉnh để tránh tràn.

### Desktop (>= 1024 CSS px)

```text
+----------------------------------------------------------+
| LOGO GỐC         GHÉP ĐÔI XÓM NGHÈO                        |
+--------------+----------------------------+--------------+
| BẢNG NAM     |      THẺ NAM + THẺ NỮ      | BẢNG NỮ      |
| số còn lại   |      sân khấu rút thẻ      | số còn lại   |
| danh sách    |      kết quả ghép đôi      | danh sách    |
| cuộn riêng   |      [RÚT THẺ GHÉP ĐÔI]    | cuộn riêng   |
+--------------+----------------------------+--------------+
| LỊCH SỬ GHÉP ĐÔI                                          |
+----------------------------------------------------------+
```

- Sân khấu trung tâm chiếm khoảng 50–60% chiều rộng khả dụng; hai bảng cân đối. Nam bên trái, nữ bên phải (giữ skeleton hiện tại).
- Tối ưu 16:9 khi trình chiếu, nhưng không ép toàn trang vào canvas 16:9 cố định. Danh sách dài cuộn độc lập; lịch sử có thể cuộn dọc trang.
- Logo không lấn vùng thẻ; CTA, tên kết quả và hai thẻ là điểm nhìn chính.
- Logo và tiêu đề nằm trong cùng container `.brand`, logo bên trái, tiêu đề bên phải, căn giữa dọc. Logo dùng asset WebP alpha tại `public/assets/logo.webp`, giữ tỷ lệ và co giãn responsive.
- Asset tiêu đề kim loại nền trong suốt `public/assets/brand-title.webp` là nguồn duy nhất cho chữ bạc/vàng, vệt sáng dọc và thanh trang trí ngang. Render bằng ba layer CSS clip từ cùng asset: bốn từ tiêu đề phóng dọc 1.107×, underline nén còn 0.6× độ dày, vệt sáng dọc giữ nguyên. Không scale toàn bộ asset. Giữ logo gốc độc lập, container `.brand` compact responsive và text fallback khi ảnh lỗi.

### Mobile / tablet (< 1024 CSS px)

```text
+----------------------------+
| LOGO + TÊN SỰ KIỆN         |
| SỐ NAM / NỮ CÒN LẠI        |
|    THẺ NAM  +  THẺ NỮ      |
|       KẾT QUẢ              |
| [ RÚT THẺ GHÉP ĐÔI ]       |
| [ NAM ] [ NỮ ] [ LỊCH SỬ ] |
| nội dung tab đang chọn     |
+----------------------------+
```

- Ưu tiên khu rút thẻ, kết quả và nút chính ngay đầu trang. Hai thẻ thu nhỏ cạnh nhau nếu đủ chỗ; tại màn hình rất hẹp được xếp dọc, không làm chữ khó đọc.
- Danh sách nam, nữ và lịch sử là các tab có thể bấm; vẫn dùng chung dữ liệu với desktop. Không phụ thuộc hover. Tab hoạt động bằng touch/bàn phím, có trạng thái selected rõ ràng.
- Không tràn ngang tại 320 CSS px; vùng chạm nút chính/tab tối thiểu 44×44 CSS px, cỡ chữ nội dung ưu tiên >=14px (nhãn phụ có thể nhỏ hơn nếu đọc rõ).
- Typography trong khung kết quả và CTA phải co giãn theo kích thước khung vàng thực tế, ưu tiên CSS container query units kết hợp `clamp()` thay vì đặt cứng font-size theo px; kiểm tra trên mobile trước, không làm tràn hoặc vỡ khung.

- Dùng nền portrait riêng, không kéo giãn hoặc chỉ crop nền desktop. Tôn trọng safe-area, hướng xoay và chiều cao viewport động; không khóa cuộn trang.

## 4. Layer architecture (bắt buộc)

| Layer | Nội dung | Kỹ thuật |
|---|---|---|
| L0 Background | Ảnh cảnh chiến trường desktop/mobile riêng biệt | CSS background hoặc picture, cover, điểm neo có chủ đích |
| L1 Environment | Vignette, scrim tối, fog/khói/bụi/HUD nhẹ | CSS gradient, pseudo-element, asset trong suốt tùy chọn; pointer-events: none |
| L2 UI structure | Header, roster, sân khấu, result, button, history, tab | HTML semantic + CSS Grid/Flex; panel, border, texture độc lập |
| L3 Animated cards | Hai thẻ, shuffle/draw/flip, holographic foil, ánh sáng xác nhận | Motion V3 CSS 3D + VGPU nếu hỗ trợ |
| L4 Data/content | Tên, đếm số lượng, trạng thái, kết quả, lịch sử | Text/DOM thật, JS state chung |

- Đây là phân lớp logic, không bắt buộc 5 container phủ kín màn hình. CSS stacking context/z-index phải giữ chữ và nút phía trên nền, thẻ không che nút/tab, overlay không bắt sự kiện.
- Có thể thay ảnh nền hoặc tắt toàn bộ overlay/VGPU mà layout, tên, nút và ghép đôi vẫn hoạt động.
- VGPU chỉ render hai thẻ trình diễn; không render mọi người chơi thành canvas. Dữ liệu tên và kết quả vẫn là DOM thật, kể cả khi có shader.

## 5. Asset-first: tạo và duyệt trước khi polish UI

Tạo tối thiểu 3 hướng cảnh nền khác nhau, mỗi hướng có desktop landscape và mobile portrait được bố cục độc lập nhưng cùng bối cảnh:

| Concept | Hướng cảnh | Thành phần |
|---|---|---|
| A – Airdrop | Đồng cỏ chiến trường lúc hoàng hôn | Thùng thính, khói đỏ ở rìa, đồi xa |
| B – Tactical outpost | Trạm tiền tiêu công nghiệp, tông lạnh | Tháp canh, công trình, ánh đèn xa |
| C – Final zone | Địa hình chiến trường bụi mù | Đường đất, đồi núi, dù xa, ánh sáng điện ảnh |

- Background **chỉ là cảnh**: không logo, tên sự kiện, chữ, người chơi, khung panel, thẻ, nút, kết quả, watermark. Giữ trung tâm và vùng đặt UI ít chi tiết; đạo cụ chủ yếu ở rìa. Không làm sẵn ảnh mockup rồi dùng làm nền.
- Đích asset: desktop 1920×1080 (16:9), mobile 1080×1920 (9:16), WebP nén tối ưu; nếu công cụ chỉ xuất kích thước gần đúng, chuẩn hóa mà không kéo méo. Mục tiêu mỗi ảnh nền production <=500 KB nếu giữ được chất lượng. Chỉ tải nền tương ứng viewport, không tải đồng thời cả bộ concept.
- Đưa thumbnail/preview 3 concept, kèm bản desktop và mobile để chủ sở hữu chọn. Có thể dựng khung responsive song song bằng nền CSS tạm; không tự chốt visual cuối khi chưa duyệt nền.
- Nếu agent không có công cụ sinh ảnh: báo rõ, cung cấp prompt cho từng asset; không giả nhận ảnh đã tạo, không thay bằng screenshot UI nguyên khối.

Cấu trúc tối giản đề xuất:

```text
public/assets/
  logo.webp                    # logo gốc; dùng đúng file người dùng cung cấp
  backgrounds/
    a-desktop.webp
    a-mobile.webp
    b-desktop.webp
    b-mobile.webp
    c-desktop.webp
    c-mobile.webp
  overlays/
    smoke-red.webp             # khói đỏ Airdrop, alpha
    grass-golden.webp           # cỏ ngụy trang, alpha
    fog-bluegray.webp           # sương mặt đất, alpha
    searchlight-amber.webp      # tia đèn rọi Outpost, alpha
    dust-khaki.webp             # bụi Final Zone, alpha
    supply-drops.webp           # dù tiếp tế Airdrop, alpha
  cards/                       # texture/decor riêng, nếu cần
  sounds/                      # tùy chọn
```

- Bộ asset đã duyệt gồm ba concept Airdrop, Tactical Outpost và Final Zone; mỗi concept có background desktop 1920×1080 và mobile 1080×1920 độc lập, lưu WebP.
- Overlay là WebP có alpha transparency, được đặt thành các phần tử L1 riêng; không ghép vào background. CSS keyframes điều khiển các vòng lặp môi trường (khói, sương, cỏ, dù, đèn rọi, bụi); Motion V3 CSS đã duyệt điều khiển thẻ. Overlay neo theo tọa độ ảnh nền sau khi fit cover, không theo viewport. Không dùng video/GIF toàn cảnh.
- Chủ sở hữu đã chốt concept A — Airdrop. Outpost và Final Zone chỉ giữ làm asset tham chiếu, không tiếp tục polish. Production chỉ sử dụng Airdrop.
- **Thiết kế chính thức đã duyệt: Airdrop V4.5.** L0 dùng `airdrop-clean-desktop.webp` (1920×968) và `airdrop-clean-mobile.webp` (935×1920), không có dù/khói đỏ tĩnh; giữ nguyên tỉ lệ ảnh đã nghiệm thu thay vì ép về kích thước mục tiêu 16:9/9:16. Production fit cover không kéo méo; overlay neo theo cùng hệ tọa độ ảnh.
- L1: 3 dù độc lập (`drop1.webp`–`drop3.webp`), 4 cụm sương cục bộ dùng `fog-bluegray.webp` (chu kỳ 13,6 / 19,2 / 16 / 11,2 giây, hướng và pha khác nhau), 6 cụm cỏ dùng `grass1.webp`–`grass3.webp`. Không dùng sương/cỏ phủ toàn khung.
- Giữ smoke V3.1: 19 cụm desktop, 13 cụm mobile, thời gian sống 7–8 giây. Texture `smoke-puff-1.webp`–`smoke-puff-3.webp`, bay lên, nở rộng, tan dần; điểm phát desktop x=92%, y=56,5%; mobile x=83,5%, y=63,5% trên ảnh V4.5; cắt khói phía dưới nguồn.
- Hai lớp đá alpha theo mỗi viewport (`rock-desktop-left/right.webp`, `rock-mobile-left/right.webp`) trích trực tiếp từ L0, xếp trên cỏ để che gốc cỏ; cỏ phải kéo dài ra sau đá. Không thay đổi bố cục đã duyệt nếu chưa có yêu cầu mới.
- Nếu thiếu background mới, dùng nền Airdrop cũ và ẩn toàn bộ sprite động để tránh chồng đối tượng. `?motion=off` dừng chuyển động môi trường và thẻ; `?motion=on` bật đầy đủ (mặc định); `?motion=auto` theo cài đặt hệ thống; `?environment=off` tắt cả L0/L1.
- Trang chính không có nút Bật/Tắt hoặc thông báo trạng thái chuyển động. L1/L3 mặc định ON kể cả khi hệ điều hành giảm chuyển động; `?motion=off` và `?motion=auto` vẫn dùng để kiểm thử hoặc chủ động giảm chuyển động. Không thay đổi keyframes đã duyệt.
- Chỉ tải background theo viewport và overlay cần thiết cho scene đang chọn. Dừng animation idle khi tab bị ẩn; chỉ theo `prefers-reduced-motion` khi chọn `?motion=auto`. Khi thiếu asset, giữ fallback nền CSS và không khóa chức năng ghép đôi.

- Khung panel, button, divider, tab, result banner ưu tiên CSS/SVG đơn giản. Icon SVG độc lập. Chỉ tạo thêm ảnh trang trí khi CSS không đủ; không bắt buộc sinh hàng chục asset.
- Logo do chủ sở hữu cung cấp đã được tích hợp tại `public/assets/logo.webp`; nếu tải lỗi, ẩn ảnh và giữ tiêu đề.

## 6. Tương tác rút thẻ

Một lần bấm nút RÚT THẺ GHÉP ĐÔI, một kết quả từ `drawPair()`. Hai thẻ nam và nữ xuất hiện đồng thời, đều úp mặt; việc lật thẻ do người dùng điều khiển, không tự động lật nam trước nữ.

1. Kiểm tra pool nam/nữ, khóa CTA, nhận và giữ nguyên cặp kết quả trước khi animation bắt đầu.
2. Xào hai bộ thẻ đồng thời theo Riffle V4 đã duyệt (mục 6.2), sau đó rút hai thẻ vào trung tâm cùng lúc, ở trạng thái úp mặt (face-down). Không để lộ tên qua giao diện, danh sách hay lịch sử ở bước này.
3. Chờ tương tác của người dùng, không tự lật theo timer:
   - Click/tap vào thẻ nam: chỉ lật thẻ nam và hiện tên nam.
   - Click/tap vào thẻ nữ: chỉ lật thẻ nữ và hiện tên nữ.
   - Click/tap vào vùng trống bên ngoài hai thẻ trên màn hình ghép đôi: lật đồng thời cả hai thẻ nếu cả hai còn úp; nếu một thẻ đã mở thì chỉ lật thẻ còn lại.
   - Click/tap lại thẻ đã mở không làm gì; không lật ngược, không mở thẻ bên kia, không chọn lại kết quả.
4. Sau khi cả hai thẻ đã lật xong, quét foil/ánh sáng, xác nhận ghép đôi, hiện hai tên rõ ràng. Không hiển thị hướng dẫn phụ bên dưới CTA ở bất kỳ trạng thái nào; không có nút Mở cả hai thẻ hoặc Đặt lại demo trên trang chính.
5. Chỉ một lần khi hoàn tất: loại hai người khỏi danh sách đang hiển thị (không xóa khỏi dữ liệu gốc), thêm lịch sử, cập nhật số lượng còn lại, mở khóa cho lượt tiếp theo hoặc báo hết người.

### Quy tắc tương tác

- Tương tác tương đương trên desktop (click) và mobile (tap). Thẻ phải có thể mở riêng bằng bàn phím (Enter/Space). Không hiển thị dòng hướng dẫn hay nút phụ dưới CTA; mở đồng thời bằng click/tap vùng trống.
- Click ngoài thẻ là click vào vùng trống của màn hình ghép đôi, không bao gồm CTA, tab, danh sách cuộn, link hay các control khác. Không kích hoạt khi cuộn/vuốt. Click thẻ không được bubble thành hành động mở cả hai.
- Hai thẻ có trạng thái riêng: `hidden → revealing → revealed`. Cho phép mở thẻ còn lại bất kỳ lúc nào sau khi cả hai đã xuất hiện, kể cả khi thẻ đầu đang lật. Khi mở cả hai từ trạng thái úp, bắt đầu hai animation trong cùng một timeline tick, không stagger. Chặn lật lặp khi đang animation; chỉ finalize một lần sau khi cả hai ở trạng thái revealed.
- Thời lượng animation xuất hiện/lật ngắn, không tính thời gian người dùng chờ mở thẻ. Không có thời hạn bắt buộc phải lật. Chế độ `?motion=off` hoặc `?motion=auto` khi hệ thống giảm chuyển động bỏ hoặc rút ngắn chuyển động nhưng vẫn giữ nguyên thao tác mở từng thẻ hoặc cả hai.
- Animation không chọn lại kết quả; không phát sinh kết quả trong shader. Một lượt chỉ tạo một cặp, không lặp người. Dùng ID để so khớp, không dựa vào tên. Nếu pool lệch số lượng thì giữ người dư, dừng khi một pool hết.
- Kiểm tra VGPU example chính thức, dùng fallback CSS khi thiếu WebGPU/khởi tạo lỗi/device lost. Không để lỗi đồ họa khóa lượt. Trên mobile giảm hiệu ứng hạt, blur, shader resolution nếu cần; không render loop ngoài màn hình khi không cần.
- Ghép chỉ định sau này do backend kiểm tra bảng riêng và giữ chỗ nữ đã được chỉ định. Không thực hiện trong UI thật. Thể lệ khi vận hành phải công bố cơ chế ghép ngẫu nhiên kết hợp chỉ định.

### 6.1 Motion V3 và Card Skin — quyết định đã duyệt

- Motion V3 được chủ sở hữu nghiệm thu ngày 10/12/2026. Baseline: `public/reference/approved-v3-original.html`. Giữ nguyên floating 3,3 s (+5 đến −13 px; rotateY ±7°, rotateZ ±2°), lệch pha 1,65 s, foil 3,1 s, scan 3 s, flip 180° trong 1 s với `cubic-bezier(.22,.1,.18,1)`, 24 spark/thẻ, ring 1 s, foil xác nhận 1,2 s. Không thay đổi keyframe/easing nếu chưa được duyệt.
- Motion V3 dùng CSS 3D/keyframes đã duyệt; GSAP vẫn là dependency hiện có cho animation khác khi cần, không chuyển lại flip sang GSAP làm đổi cảm giác. VGPU chưa tích hợp; CSS foil là renderer hoạt động độc lập. Hai thẻ chuyển sang trạng thái chờ mở cùng tick sau Riffle V4; giữ nguyên toàn bộ Motion V3 từ thời điểm này.
- `cards/card-view.js`: DOM, asset paths; `cards/card-motion.js`: controller reveal nhận kết quả từ app; `cards/card-textures.css`: surface; `cards/card-motion.css`: motion. `app.js` là nguồn state pairing duy nhất.
- `public/assets/cards/hex-frame.svg` dùng chung cho crest mặt úp và avatar mặt mở; chỉ hai viền lục giác vàng, trong suốt, không vòng nét đứt/chevron. Frame nằm trên logo/ảnh; avatar clip theo biên dạng lục giác. Không tạo avatar silhouette giả. Mặt úp dùng `logo-back-male.webp` và `logo-back-female.webp`: hai logo line-art vàng riêng, nền trong suốt, không có khung nền; thẻ nam dùng logo nam, thẻ nữ dùng logo nữ. Mặt mở dùng `male/1.webp`–`male/20.webp` và `female/1.webp`–`female/20.webp` trong `public/assets/cards/`: mỗi lượt dùng cùng chỉ số cho hai giới, từ 1 đến 20 rồi quay về 1. Chỉ số lấy từ số cặp đã hoàn tất (`pairs.length % 20 + 1`), không phụ thuộc thứ tự mở thẻ hoặc danh tính được chọn; tải lại trang bắt đầu lại từ 1. Giữ nguyên kích thước huy hiệu mặt mở và logo mặt úp. Avatar người thật tùy chọn; ảnh nằm dưới frame trong clip container lục giác cố định. Admin có Zoom/Offset X/Y riêng cho từng người, lưu crop metadata; thiếu ảnh hoặc ảnh lỗi tải sẽ fallback về emblem mặc định của repository. Khi snapshot cấp quyền reveal, frontend phải preload và decode avatar (và fallback nếu cần) trước khi flip; chỉ bắt đầu animation khi ảnh sẵn sàng. Với round pending, không được bỏ hoặc rút ngắn flip vì avatar tải quá 250 ms hay vì server revealAt đã qua; sau khi ảnh sẵn sàng phải chạy đủ 1 s Motion V3. Chỉ snap về trạng thái cuối khi client vào muộn với round đã confirmed, tab đang ẩn hoặc motion bị tắt. Nếu animation đã bắt đầu ở client, không dùng mốc revealAt phía server để settle sớm. Không thay đổi mốc thời gian server hoặc Motion V3.
- Card Skin: tăng crest mặt úp lên 82% chiều rộng thẻ (tối đa 188px), avatar/hex frame mặt mở lên 78% (tối đa 178px). Logo line-art mặt úp và huy hiệu demo mặt mở có kích thước độc lập: mặt úp box 60% × 56% của slot, tâm (50%, 43,5%); mặt mở box 70% × 65%, tâm (50%, 46%). Cả hai dùng object-fit contain, không crop, nằm trong viền lục giác nhỏ; mặt úp áp dụng cả bản sao thẻ Riffle V4. Khung không đổi kích thước. Ảnh người thật giữ clip-path hiện có. Bỏ nhãn NAM/NỮ riêng trên và trong thẻ, bỏ serial M/F-001 // XN và DUO // 01/02; giữ tên người chơi, TACTICAL DIVISION, CLASSIFIED, IDENTITY VERIFIED và nhãn bảng/tab. Giữ aria-label phân biệt hai thẻ.
- Giữ background, environment và các asset L0/L1 nguyên trạng.

### 6.2 Dual Deck Riffle Shuffle V4 — đã duyệt ngày 10/12/2026

- Hai bộ bài bắt đầu thành chồng, chia thành hai packet, lần lượt thả từng lá đan xen theo cascade, thu thành chồng mới; lặp hai lần. Không dùng lưới đổi ô hoặc nhấp nháy. Tối đa 6 thẻ mô phỏng mỗi pool, giảm theo số người còn lại; một người thì bỏ qua riffle và vẫn rút thẻ.
- Desktop: lớp trình diễn tạm phủ danh sách nam/nữ dưới tiêu đề từng panel. Mobile: hai bộ đồng thời trong vùng hai thẻ sân khấu, không phụ thuộc tab. Tái sử dụng mặt úp và logo nam/nữ hiện hành; không tạo asset mới.
- Chọn một lá mô phỏng từ mỗi chồng, tách nhẹ khỏi chồng rồi bay đồng thời vào đúng slot. Card Deployment kéo dài 850 ms thay vì 650 ms của preview; giữ nhịp xào V4 (380 ms tách packet, 92 ms stagger, 300 ms thả lá, 210 ms gom). Dùng Web Animations API như preview đã duyệt; không đổi GSAP dependency.
- `cards/card-shuffle.js` và `cards/card-shuffle.css` là lớp animation độc lập; không nhận danh tính người chơi, không chọn lại kết quả. Khóa draw/mở thẻ trong lúc xào; chỉ mở reveal khi cả hai thẻ tới đích. Roster và lịch sử cập nhật sau khi mở cả hai như trước.
- Motion off, renderer lỗi, đổi viewport hoặc tab ẩn giữa lượt: bỏ qua hoặc dừng animation trang trí, dọn overlay rồi chuyển sang hai thẻ úp của cặp đã nhận; không mất lượt. Không đổi L0/L1 hoặc Card Motion V3.

### 6.3 Host/Admin — quyền kết thúc sự kiện

- Host/Admin đã đăng nhập và được xác thực là chủ sự kiện có thể kết thúc bất kỳ sự kiện đang `active` nào, không phụ thuộc số người chưa ghép, pool lệch hay đang có lượt rút thẻ `pending`.
- Không yêu cầu checkbox xác nhận người còn dư. Nút kết thúc chỉ phụ thuộc trạng thái `active`, kết nối hợp lệ và trạng thái request không bận; vẫn giữ hộp thoại xác nhận một lần để tránh click nhầm.
- Nếu đang có lượt `pending`, thao tác kết thúc hủy lượt đó atomically (`pending` → `cancelled`) và trả hai người `reserved` về `available`. Nếu chỉ một thẻ đã mở, lượt vẫn bị hủy; danh tính chưa trở thành kết quả ghép đôi.
- Các cặp `confirmed`, lịch sử và người chưa ghép được giữ nguyên. Lượt `cancelled` không xuất hiện trong lịch sử hoặc sân khấu công khai; sân khấu hiển thị lượt `confirmed` gần nhất, hoặc trạng thái kết thúc nếu chưa có cặp nào được xác nhận.
- Không bỏ xác thực Host, optimistic version check, kiểm tra kết nối hoặc transaction. Quyền cao nhất là quyền điều hành của tài khoản Host đã xác thực, không phải quyền công khai cho Viewer.

### 6.4 Host/Admin — reset trạng thái người chơi sau khi kết thúc test

- Khi event chuyển sang `completed`, tab Sự kiện hiển thị nút riêng **RESET TRẠNG THÁI NGƯỜI CHƠI**. Không hiển thị hoặc cho phép thao tác này khi event còn `active`.
- Chỉ Host đã xác thực được thực hiện; gửi `expected_version` và yêu cầu nhập chính xác `RESET`. Backend kiểm tra event đang `completed`, khóa event row và thực hiện toàn bộ thay đổi trong một transaction.
- Đặt tất cả participant về `available` (Chờ ghép), kể cả người từng có trạng thái `withdrawn`; xóa toàn bộ `pairs` và lịch sử ghép đôi. Event trở về `draft`, làm mới `created_at`, xóa `started_at/ended_at`, tăng version và phát snapshot draft rỗng.
- Giữ nguyên participant rows, ID, tên, giới tính, avatar path/crop metadata, toàn bộ `pairing_rules`, tài khoản Host, schema và assets. Khi reset xong, tab Danh sách và Chỉ định hoạt động lại; Host có thể bắt đầu lại với roster hiện tại.
- Đây là thao tác khác với **XÓA TRẮNG DỮ LIỆU TEST** hiện có (thao tác kia xóa cả participants và rules). Chỉ dùng với sự kiện test; lịch sử đã xóa không thể khôi phục, vì vậy export CSV trước nếu cần.

### 6.5 Event completion — public stage chỉ hiển thị lịch sử

- Backend tự chuyển event từ `active` sang `completed` ngay trong transaction xác nhận cặp cuối cùng khi pool `available` của nam hoặc nữ cạn. Nếu hai pool lệch số lượng, người còn dư ở pool lớn hơn vẫn giữ trạng thái `available`; không xóa participant.
- Host/Admin vẫn có thể kết thúc thủ công bất kỳ lúc nào theo mục 6.3; nếu có lượt pending, lượt đó bị hủy và hai người reserved được trả về available.
- Khi snapshot có `eventStatus='completed'`, sân khấu công khai chuyển sang history-only: chỉ hiển thị panel **LỊCH SỬ GHÉP ĐÔI**; ẩn header, bảng nam/nữ, sân khấu thẻ, CTA rút thẻ, mobile tabs và footer. Áp dụng chung cho Viewer/Host trên desktop và mobile.
- Lịch sử confirmed được giữ nguyên. Không tự động reset người chơi, xóa lịch sử hoặc mở lại sự kiện. Reset vẫn là thao tác riêng trong Admin.

## 7. Không được làm

- Không tạo một ảnh lớn chứa toàn UI hoặc cắt screenshot thành các panel tĩnh; không hardcode tên và kết quả vào ảnh.
- Không lấy layout desktop rồi thu nhỏ cả trang bằng transform scale hoặc canvas cố định; không thiết kế mobile chỉ bằng crop desktop.
- Không đổi chủ đề thành fantasy, casino, pastel/neon toàn trang; không làm lại logo.
- Không thêm framework, Docker, database/backend, hệ thống quản trị hoặc feature chưa được yêu cầu. Không tạo thêm tầng kiến trúc chỉ để tổ chức.
- Không chặn demo vì VGPU, asset tùy chọn hoặc audio lỗi. Không tự viết shader engine thay VGPU. Không ghi secret/real data vào repo.
- Không dùng ảnh mockup làm bằng chứng website đã chạy; không tự tuyên bố PASS nếu chưa kiểm thử.

## 8. Checklist nghiệm thu tối thiểu

- [ ] A1: Có 3 hướng background, mỗi hướng có hai ảnh desktop/mobile độc lập; không chứa UI; chủ sở hữu chọn concept trước khi chốt hình ảnh.
- [ ] A2: Đúng tên sự kiện, logo gốc riêng, chủ đề PUBG rõ ràng; typography và tương phản dễ đọc.
- [ ] A3: Kiểm tra viewport 1920×1080, 1366×768, 768×1024, 390×844, 360×800, 320px chiều rộng; không tràn ngang/đè chữ, CTA dùng được, tab và roster hoạt động. Chụp màn hình desktop + mobile thực tế.
- [ ] A4: Tắt background/overlay/VGPU vẫn dùng được UI; dữ liệu thay đổi độc lập với asset; tên dài và danh sách 50 người mỗi nhóm không phá layout.
- [ ] A5: Một lần click CTA nhận đúng một cặp; Riffle V4 xào hai bộ đồng thời, bay vào đúng slot, không lộ tên/đổi roster khi xào; hai thẻ úp xuất hiện đồng thời, không tự lật. Kiểm tra pool còn một người, motion off và gián đoạn khi resize/tab ẩn. Kiểm thử trên desktop và mobile: mở nam trước; mở nữ trước; click/tap vùng trống mở cả hai đồng thời; mở một thẻ rồi click/tap ngoài mở thẻ còn lại; click lại thẻ đã mở không tác động thẻ kia; click tab/control và vuốt cuộn không mở thẻ; thao tác nhanh không tạo trùng cặp hoặc finalize hai lần. Kết quả đúng dữ liệu đã nhận; chỉ sau khi cả hai thẻ mở xong mới cập nhật lịch sử, loại hai người khỏi bảng đang hiển thị, cập nhật số lượng còn lại và cho phép lượt mới. Thử tải lại trang để khởi tạo demo mới, pool lẻ và hết người.
- [ ] A6: VGPU trên thiết bị hỗ trợ (nếu đã tích hợp); thử tắt WebGPU, mô phỏng lỗi renderer, reduced-motion; vẫn kết thúc lượt và hiện đúng kết quả. Báo rõ môi trường không kiểm thử được.
- [ ] A7: `npm install` và `npm run build` thành công; kiểm tra preview `npm run preview` trên desktop/mobile; không có lỗi JS không xử lý hoặc asset 404. Build có thể đưa lên Vercel mà không cần Docker.
- [ ] A8: Khi Host kết thúc thủ công hoặc xác nhận cặp cuối làm một pool cạn, event chuyển completed; Viewer/Host chỉ còn panel lịch sử trên desktop/mobile. Pool lớn hơn vẫn giữ người dư; reset chỉ hoạt động từ Admin.

## 9. Cách giao việc nhanh cho agent

Đọc repo và spec → tạo 3 cặp ảnh nền + preview → dựng HTML/CSS responsive với mock data → tích hợp GSAP/VGPU → chạy checklist → bàn giao commit và ảnh chụp trình duyệt. Có thể làm khung UI trong lúc chưa duyệt asset, nhưng chỉ polish concept được chọn. Không cần thêm tài liệu ngoài spec, README và báo cáo ngắn cuối lượt.

Bàn giao: danh sách file thay đổi, lệnh chạy, ảnh desktop/mobile, kết quả checklist (PASS/FAIL/NOT TESTED), các thiếu sót thực tế. Không tự deploy hoặc mở rộng phạm vi nếu chưa được yêu cầu.


## 10. Admin UI — nhập danh sách trực tiếp

- Trong tab Danh sách, Host chọn pool Nam/Nữ, nhập hoặc dán mỗi tên trên một dòng, sau đó nhấn **Lưu danh sách** để ghi trực tiếp vào database. Không có bước Xem trước hoặc nút xác nhận nhập trung gian.
- Import CSV cũng parse và validate ở client rồi gửi trực tiếp lên API khi nhấn **Lưu CSV vào database**; giữ giới hạn UTF-8, hai cột `display_name,gender`, tối đa 500 dòng và 256 KiB.
- Validation lỗi phải chặn toàn bộ batch và báo rõ lỗi; không nhập một phần. Tên trùng được phép, mỗi người có ID riêng; thông báo số tên trùng sau khi lưu, không yêu cầu xác nhận thêm.
- Giữ các thao tác Sửa và Xóa từng người hiện có; chỉ Host được nhập/sửa/xóa và chỉ khi sự kiện ở trạng thái draft. Không thay đổi API/backend contract hoặc giao diện sân khấu Viewer/Host.


### 10.1 Avatar người tham gia — upload và crop

- Trong form Thêm/dán danh sách, cho phép chọn avatar khi nhập đúng một tên; nếu nhập nhiều tên, không dùng chung một ảnh. Sau khi lưu batch, Host có thể mở Sửa từng người để thêm/thay/xóa avatar.
- Cả form Thêm/dán và hộp thoại Sửa đều hỗ trợ hai cách upload: kéo-thả một ảnh vào drop zone hoặc nhấn/chọn file bằng file picker hiện có. Không bỏ file picker; cả hai cách dùng chung validation JPG/PNG/WebP, tối đa 10 MB và cùng crop editor. Drop zone báo trạng thái kéo-thả, tên file đã chọn và lỗi nếu thả nhiều file.
- Crop preview phải dùng đúng hình lục giác của `public/assets/cards/hex-frame.svg`. Ảnh ở layer dưới, clip container giữ biên dạng cố định, frame SVG nằm layer trên; mọi pixel ảnh thừa ngoài clip bị ẩn.
- Cho phép Zoom 1–3× và Offset X/Y −50%..50%, có reset. Lưu metadata theo từng participant; không làm biến dạng ảnh gốc, không đổi card dimensions hoặc Motion V3.
- Ảnh thật có ưu tiên cao hơn emblem mặc định. Không có ảnh hoặc ảnh lỗi tải thì fallback sang emblem mặc định theo lượt. Mobile dùng cùng controls và không tràn ngang.
