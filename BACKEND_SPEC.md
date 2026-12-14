# BACKEND SPEC — GHÉP ĐÔI XÓM NGHÈO

> Đã chốt phạm vi ngày 11/12/2026. Đặc tả triển khai, không phải tuyên bố backend đã hoạt động.
> Baseline UI: commit `85fbab5c9a325f7a7300574af83fac44d818e092`. Đọc cùng [UI_SPEC.md](UI_SPEC.md) và [README.md](README.md). BACKEND_SPEC ưu tiên cho dữ liệu thật, quyền, đồng bộ, recovery; UI_SPEC vẫn quyết định visual/interaction. Những giới hạn mock-only và F5 reset trong UI_SPEC/README chỉ còn áp dụng demo.

## 1. Phạm vi đã khóa

| Quyết định | Yêu cầu |
|---|---|
| Nhập người chơi | Admin nhập thủ công, dán danh sách hoặc import CSV |
| Điều khiển | Chỉ Admin được rút và mở thẻ, xác nhận, bắt đầu/kết thúc |
| Realtime | C — đồng bộ toàn bộ chuỗi xào bài, rút hai thẻ, mở từng thẻ/cả hai, xác nhận và lịch sử trên mọi thiết bị |
| Sự kiện | Một lần duy nhất; không tạo hệ thống multi-event, không reset production |
| Ghép đôi | Ngẫu nhiên kết hợp chỉ định, giữ chỗ nữ |
| Quản trị | Trang Admin riêng |

Một Host điều hành, nhiều Viewer chỉ xem; không cần tài khoản cho Viewer nếu người chơi đồng ý công khai tên hiển thị. Không xây đăng ký tự phục vụ, chat, matchmaking nhiều sự kiện, thanh toán, album ảnh, leaderboard hoặc hệ thống phân quyền nhiều cấp. Avatar chân dung là ngoại lệ có kiểm soát: người tham gia đồng ý công khai, Host tải lên và căn chỉnh trong draft.

Giữ nguyên Airdrop V4.5, Riffle Shuffle V4 (flight 850 ms), Motion V3 (flip 1000 ms), logo, responsive, CSS fallback và kích thước hai loại huy hiệu đã duyệt. Không thêm nút mở cả hai/reset/hướng dẫn dưới CTA. VGPU vẫn chưa tích hợp; backend không phụ thuộc renderer. Không chuyển React/Next/FastAPI/Docker.

## 2. Stack và luồng dữ liệu

- Vercel Hobby: static Vite build (HTML/CSS/Vanilla JS, GSAP hiện có), trang chính và admin.html.
- Supabase Free: PostgreSQL, Auth email/password, một Edge Function `pairing`, Realtime Postgres Changes.
- PostgreSQL RPC giữ toàn bộ logic nghiệp vụ, transaction, constraints và projection công khai. Edge Function xác thực, validate input, gọi RPC bằng server-side secret; không chọn ngẫu nhiên trong Edge/JS client.
- Một row snapshot công khai là nguồn Realtime duy nhất; không stream bảng nghiệp vụ riêng tư. Host và Viewer đều hydrate từ snapshot, sau đó phát animation local theo mốc thời gian server.
- GitHub public chỉ chứa code, schema/migrations, tài liệu, .env.example và fixture giả. Không chứa người chơi thật, bảng chỉ định thật, credential, token, bản dump thật.

```mermaid
flowchart LR
  H[Host / Admin] -->|JWT + commands| E[Edge Function pairing]
  E -->|Authorized RPC / transaction| D[(Private PostgreSQL)]
  D -->|Atomic sanitized projection| S[(public.live_state)]
  S --> R[Supabase Realtime]
  R --> H
  R --> V[Viewer desktop/mobile]
  H -->|Snapshot on reconnect| S
  V -->|Snapshot on reconnect| S
```

Không dùng WebSocket server tự quản, Redis, message queue, polling liên tục, video stream hay truyền animation từng frame. Frontend không phải nguồn sự thật.

## 3. Database schema

Một sự kiện duy nhất, giữ bảng events singleton để khóa transaction và lưu trạng thái chung. 4 bảng nghiệp vụ trong schema không exposed (ví dụ private), cộng 1 bảng projection public. UUID dùng cho ID người chơi/cặp; timestamps UTC timestamptz; mọi FK/constraint bắt buộc được enforce tại DB, không chỉ ở UI.

### 3.1 private.events (singleton)

| Column | Type / constraint | Ý nghĩa |
|---|---|---|
| id | smallint PK CHECK (id = 1) | Luôn 1, seed một row |
| name | text NOT NULL | GHÉP ĐÔI XÓM NGHÈO |
| admin_user_id | uuid NOT NULL FK auth.users.id | Tài khoản Host được cấp quyền thủ công |
| status | text CHECK draft/active/completed | Vòng đời sự kiện |
| version | bigint NOT NULL DEFAULT 0 | Tăng 1 mỗi thay đổi snapshot |
| created_at | timestamptz NOT NULL | Ngày tạo |
| started_at | timestamptz NULL | Bắt đầu |
| ended_at | timestamptz NULL | Kết thúc |

Không có endpoint tạo event thứ hai. Không cho quay lại draft sau khi start, ngoại trừ reset test có kiểm soát khi event đang draft hoặc đã completed; không reset khi active/production.

### 3.2 private.participants

| Column | Type / constraint | Ý nghĩa |
|---|---|---|
| id | uuid PK | ID ổn định, không ghép theo tên |
| event_id | smallint NOT NULL DEFAULT 1 FK events | Sự kiện duy nhất |
| display_name | text NOT NULL | Tên hiển thị, trim, không rỗng, giới hạn hợp lý (đề xuất 80 ký tự) |
| gender | text CHECK male/female NOT NULL | Pool |
| status | text CHECK available/reserved/matched/withdrawn NOT NULL | reserved = đã được chọn trong lượt pending, không phải giữ chỗ theo rule |
| created_at | timestamptz NOT NULL | Tạo |
| updated_at | timestamptz NOT NULL | Sửa |
| avatar_path | text NULL | Storage path trong bucket `participant-avatars`; không lưu binary trong PostgreSQL |
| avatar_scale | numeric(4,2) NOT NULL DEFAULT 1, CHECK 1..3 | Zoom của ảnh trong frame |
| avatar_offset_x / avatar_offset_y | numeric(5,2) NOT NULL DEFAULT 0, CHECK -50..50 | Dịch ảnh theo phần trăm kích thước slot |

Index (event_id,gender,status). UNIQUE(event_id,id,gender) cho composite FK kiểm tra gender. Tên có thể trùng, UI cảnh báo để Admin phân biệt bằng ID/nhãn, không tự gộp. Chỉ lưu avatar khi người tham gia đồng ý công khai; không lưu dữ liệu liên hệ, email hoặc thông tin ngoài tên/nick/avatar đã được phép hiển thị.

### 3.3 Storage — participant avatars

- Supabase Storage bucket `participant-avatars` là public-read để Viewer không cần đăng nhập tải ảnh đã công bố; chỉ Host đã xác thực mới được upload/update/delete qua Storage RLS.
- Object path cố định `participants/{participant_uuid}/avatar.webp`; file WebP tối đa 2 MiB, ảnh đầu vào JPG/PNG/WebP tối đa 10 MiB được frontend resize/encode trước khi upload. Không đưa ảnh người thật vào GitHub repository.
- Storage policies kiểm tra `events.admin_user_id = auth.uid()`, event `draft` và participant thuộc event trước khi ghi. Host chỉ được xóa object trong event `draft/completed` để dọn ảnh sau khi xóa người hoặc reset test.
- `avatar_scale`, `avatar_offset_x`, `avatar_offset_y` là crop metadata không phá hủy, lưu trong `private.participants`. Ảnh gốc đã nén vẫn giữ nguyên; CSS đặt ảnh dưới clip lục giác cố định và frame SVG ở layer trên.

### 3.4 private.pairing_rules

| Column | Type / constraint |
|---|---|
| id | uuid PK |
| event_id | smallint NOT NULL FK events |
| male_id | uuid NOT NULL |
| female_id | uuid NOT NULL |
| enabled | boolean NOT NULL DEFAULT true |
| created_at | timestamptz NOT NULL |

Composite FK xác minh cùng event và đúng giới tính (có thể dùng cột gender hằng với CHECK male/female và FK đến participants). Partial UNIQUE(event_id,male_id) WHERE enabled, tương tự female_id. Không có hai rule active dùng chung một người. Không cho enable rule nếu người đã withdrawn hoặc rule sai giới tính. Chỉ Admin được đọc qua API quản trị; không publish bảng, metadata rule, cờ fixed/random hoặc thông tin giữ chỗ đến Viewer.

### 3.5 private.pairs

| Column | Type / constraint | Ý nghĩa |
|---|---|---|
| id | uuid PK | Round identity |
| event_id | smallint NOT NULL FK events | Sự kiện |
| male_id / female_id | uuid NOT NULL | FK đúng gender, event |
| round_number | integer NOT NULL CHECK > 0 | Tăng liên tục từ 1 |
| request_id | uuid NOT NULL | Idempotency của draw |
| status | text CHECK pending/confirmed NOT NULL | Kết quả đã khóa / công bố hoàn tất |
| shuffle_at | timestamptz NOT NULL | Mốc bắt đầu xào |
| face_down_at | timestamptz NOT NULL | Mốc hai thẻ về vị trí, cho phép reveal |
| shuffle_seed | integer NOT NULL | Random hình ảnh, độc lập lựa chọn người |
| male_reveal_at / female_reveal_at | timestamptz NULL | Mốc bắt đầu flip từng thẻ, NULL = chưa có lệnh |
| created_at | timestamptz NOT NULL | Thời điểm commit draw |
| confirmed_at | timestamptz NULL | Sau khi cả hai flip xong |

UNIQUE(event_id,male_id), UNIQUE(event_id,female_id), UNIQUE(event_id,round_number), UNIQUE(event_id,request_id).
Partial unique index on (event_id) WHERE status='pending' để tối đa một cặp chưa xác nhận.
CHECK face_down_at >= shuffle_at; reveal_at nếu có >= face_down_at; confirmed bắt buộc cả hai reveal_at và confirmed_at >= max(reveal_at) + 1000 ms. Pending có confirmed_at NULL. Composite FK gender/event như rules. Không DELETE cặp đã draw. Không re-roll, không sửa người trong cặp.

### 3.6 public.live_state (projection, singleton)

| Column | Type / constraint |
|---|---|
| id | smallint PK CHECK (id = 1) |
| version | bigint NOT NULL |
| updated_at | timestamptz NOT NULL |
| payload | jsonb NOT NULL |

Chỉ server tạo/cập nhật; không expose raw private data. Snapshot chứa đúng những gì UI được phép biết: event status, roster/count theo trạng thái **đã công bố**, lịch sử confirmed, round hiện tại với timing và dữ liệu từng thẻ đã được phép mở. Chỉ khi thẻ tương ứng đã có reveal_at, player projection mới được chứa avatarPath và crop metadata của chính người đó. Không đưa avatar path của roster hoặc thẻ chưa mở, admin_user_id, request_id, pairing_rules, participant status reserved hoặc ID/name của thẻ chưa mở vào payload. Roster chứa toàn bộ tên chưa matched đã được đồng ý công khai, không đánh dấu ai được chọn; khi pending, giữ cả hai trong roster đến confirm. Trong draft mặc định không công khai roster; công bố khi start. Khi completed giữ lịch sử, khóa điều khiển.

Projection cập nhật cùng transaction với private tables, version tăng đơn điệu, rollback cả hai nếu có lỗi. Chỉ bảng live_state được đưa vào publication supabase_realtime. Tạo row sẵn; chỉ subscribe UPDATE của row id=1. Không đưa bảng private vào publication. Không lưu secret vào JSON, kể cả key tạm thời.

## 4. Quy tắc nghiệp vụ và transaction

Tất cả write RPC (import, participant/avatar update/delete, rule changes, start, draw, reveal, confirm, complete) khóa cùng events row bằng SELECT ... FOR UPDATE trước khi kiểm tra trạng thái. Server xác thực quyền admin trong từng RPC; không dựa vào role do request tự khai. Dùng constraints là lớp bảo vệ thứ hai. Một RPC = một DB transaction, không chia draw thành nhiều REST update.

### 4.1 Chuẩn bị

- Draft: thêm/sửa/withdraw/xóa người, thêm/sửa/tắt rule. Nút Xóa cạnh từng người chỉ hoạt động trong draft; DELETE participant xóa người và mọi pairing_rules liên quan trong cùng transaction, có expected_version và xác nhận Host. Không xóa người sau khi start; đổi gender phải validate hoặc gỡ rule liên quan rõ ràng.
- Avatar: Host có thể upload/căn chỉnh avatar khi draft. Upload Storage chỉ sau khi participant đã được tạo; API lưu path/crop metadata qua RPC Host-only. Không cho thay avatar sau Start; thiếu ảnh hoặc lỗi tải ảnh dùng huy hiệu mặc định trong repository.
- Start: ít nhất một nam và một nữ active, mọi rule active hợp lệ và duy nhất; Admin xem preview số lượng, người dư dự kiến, thể lệ. Đóng băng danh sách, rules và avatar khi active; không thêm/sửa/withdraw giữa sự kiện trong scope này. Nếu có sự cố dữ liệu, khóa draw và báo Admin, không âm thầm sửa rule.
- Thể lệ công bố trước khi start: ghép ngẫu nhiên kết hợp cặp chỉ định; nữ đã được chỉ định được giữ chỗ. Không công bố mapping trước lượt.

### 4.2 Draw

1. Kiểm tra JWT/Admin, event active, expected_version, request_id. Retry cùng request_id trả lại trạng thái/cặp đã tạo (đã lọc danh tính), kể cả sau khi confirm. Nếu có pending khác, trả trạng thái hiện tại và conflict, không chọn lại.
2. Xác định nam/nữ available. Tập nữ giữ chỗ = nữ của rule enabled có nam chưa ghép. Đây là điều kiện query nội bộ, không đổi participants.status.
3. Nếu có nam/nữ trống: nam có rule hợp lệ được chọn nữ tương ứng. Nam không có rule chỉ được ghép với nữ available không bị giữ chỗ. Chọn ngẫu nhiên đồng đều trong pool nam có ít nhất một lựa chọn hợp lệ, dùng PostgreSQL random() (pool nhỏ); nếu nữ tự do hết thì chỉ nam có rule hợp lệ được chọn. Không để người nam không có rule chặn các cặp chỉ định còn lại. Nếu rule active không hợp lệ, báo RULE_CONFLICT, không fallback random.
4. Chọn nữ tương ứng hoặc random từ pool nữ tự do. Nếu hết một pool hoặc không còn cặp hợp lệ, trả POOL_EXHAUSTED, giữ người dư; không tạo cặp rỗng.
5. Insert pair pending, round_number = max(round_number)+1 (1 nếu chưa có); update đúng hai participants available -> reserved. Tạo timing/seed trình diễn; ghi snapshot đã lọc trong cùng transaction.
6. Trả pair ID, round, timing, seed, snapshot/version; **không trả male/female identity trước reveal**, kể cả cho Host qua draw endpoint. Kết quả đã cố định tại DB trước animation. Admin API quản lý không trả raw pending identity sau start.

### 4.3 Reveal

- Host gửi pair_id và target male/female/both. Khi publish side đã mở, projection chỉ kèm avatar path/crop metadata của side đó; side còn úp không có avatar metadata trong snapshot hoặc DOM. Kiểm tra đúng round pending, server time >= face_down_at; không cho lật trong shuffle. Viewer không có quyền gọi.
- Chỉ set reveal_at cho thẻ chưa mở; `both` set cùng timestamp cho tất cả thẻ còn úp trong một transaction. Thẻ đã mở không thay đổi timestamp. Hai lệnh riêng gần nhau được serialize, không mất lệnh: reveal dùng pair_id + target idempotent, không bắt buộc expected_version bằng tuyệt đối nếu cùng pending pair và target còn hợp lệ.
- Công bố identity đúng thẻ được yêu cầu trong snapshot (không công bố thẻ kia). Timestamp bắt đầu flip do server chọn; client nhận payload ngay sau commit nên identity của **thẻ đã được lệnh mở** có thể xem trong devtools trước khi animation kết thúc; không hứa secrecy đến frame cuối. Thẻ chưa được lệnh mở không có identity trong bất kỳ public response/payload/DOM nào.
- Click lại thẻ, retry cùng target, lệnh both sau khi đã mở một thẻ: chỉ tác động phần còn lại. Lệnh stale thuộc round cũ không tác động round mới.

### 4.4 Confirm

- Host gửi confirm sau khi cả hai flip xong. RPC kiểm tra cả hai reveal_at tồn tại và server time >= greatest(male_reveal_at,female_reveal_at)+1000 ms.
- Update pair pending -> confirmed, participants reserved -> matched; cập nhật roster, count, lịch sử (một entry mỗi pair) và snapshot atomic. Replay confirm trả trạng thái hiện tại, không thêm history lần hai.
- Không auto mở thẻ theo timer. Timer chỉ được dùng để kết thúc **animation đã được Host yêu cầu** và gọi confirm. Host mất kết nối sau lệnh mở cả hai: pair vẫn pending, Viewer hiển thị hai thẻ đã mở và chờ xác nhận; Host reconnect tự retry confirm khi đủ thời gian, không rút lại. Không cần job chạy nền.
- Khi hết một pool, khóa draw, Admin complete khi không còn pending. Có thể complete sớm sau cảnh báo người dư và xác nhận rõ ràng; không được complete khi còn pending. Event completed chỉ xem/export; ngoại lệ duy nhất là Host reset test có kiểm soát để đưa event về draft (thao tác này xóa pairs/history).

## 5. Realtime contract — đồng bộ toàn bộ trình diễn

### 5.1 State machine

```text
draft -> active -> completed

idle / confirmed (còn cặp) -> shuffling -> face_down
  -> opening male | opening female | opening both
  -> one opened -> opening remaining
  -> both opened -> confirmed -> next draw hoặc complete
```

State hiển thị được suy ra từ snapshot + server time, không dựa vào callback cục bộ. face_down_at và reveal_at là mốc canonical; không cần ghi một DB update chỉ để chuyển phase khi đồng hồ qua mốc. Phase `confirmed` chỉ khi DB confirm thành công. Không timeout ép Host lật. Được mở nữ trước, nam trước, hai thẻ cùng lúc; được yêu cầu thẻ thứ hai khi thẻ đầu đang flip.

### 5.2 Snapshot mẫu khi vừa yêu cầu mở thẻ nam

```json
{
  "version": 12,
  "eventStatus": "active",
  "roster": {
    "male": [{"id":"m-demo","name":"Nam demo"}],
    "female": [{"id":"f-demo","name":"Nữ demo"}]
  },
  "totals": {"male": 1, "female": 1},
  "history": [],
  "round": {
    "id": "pair-demo",
    "number": 1,
    "status": "pending",
    "shuffleSeed": 12345,
    "shuffleAt": "2026-12-11T12:00:00.500Z",
    "faceDownAt": "2026-12-11T12:00:01.770Z",
    "deckCounts": {"male":1,"female":1},
    "male": {
      "revealAt": "2026-12-11T12:00:05.300Z",
      "player": {"id":"m-demo","name":"Nam demo"}
    },
    "female": {"revealAt":null,"player":null},
    "confirmedAt": null
  }
}
```

IDs trong ví dụ chỉ là mock. Version thật phải khớp cột version và snapshot. Round null trước lượt đầu; giữ round cuối sau confirmed để thiết bị join trễ thấy kết quả. Totals không giảm theo mỗi cặp; remaining lấy từ roster. History chỉ confirmed, sắp round_number. Không có field fixed/rule/reserved. Logo = ((round.number - 1) % 20) + 1, path assets/cards/male|female/{index}.webp; reload/reconnect không reset index. Không chọn logo dựa trên người.

### 5.3 Timeline và đồng bộ clock

- Snapshot chứa absolute UTC timestamps. Server tạo shuffleAt tương lai khoảng 500 ms và revealAt tương lai khoảng 300 ms để giảm lệch do network (mốc khởi điểm kỹ thuật, tinh chỉnh qua test; không đổi easing/keyframe). Đo clock offset qua endpoint time dùng server timestamp và midpoint RTT, lấy mẫu RTT thấp, refresh lúc reconnect/tab visible. Đồng hồ client sai vẫn không quyết định nghiệp vụ.
- Giữ timing Riffle V4 hiện có: 380 ms split + 120 ms hold + 92 ms stagger + 300 ms drop + 210 ms square, 2 pass và 180 ms giữa pass, tách thẻ 240 ms, flight 850 ms. Deck count clamp 1..6; lấy duration của deck dài nhất mỗi pass. Với n=max(visual deck counts), pass duration = n>=2 ? 1010+92*(n-1) : 0 ms; tổng lý thuyết = 2*pass+180+240+850 ms (1270–4210 ms). Server và client dùng cùng contract; kiểm thử thực tế, điều chỉnh buffer nếu cần thay vì sửa motion đã duyệt. Hai thẻ đến cùng faceDownAt. Không cho Host bỏ qua guard server dù motion off.
- Seed chỉ quyết định cut, riffle order và lá mô phỏng được rút; seeded PRNG tách riêng từ random chọn người. Giữ responsive geometry desktop/mobile, không bắt khớp pixel. L0/L1 idle effect chạy local độc lập, không gửi frame môi trường.
- Reveal cùng timestamp -> hai flip trong cùng tick; nếu mỗi thẻ có timestamp riêng thì chạy độc lập. Tại revealAt, đưa name/avatar đúng thẻ đã được công bố vào renderer. CSS flip 1000 ms; result text theo từng thẻ, hiệu ứng xác nhận chỉ khi DB confirmed và local flip đã kết thúc. Nếu confirm packet đến muộn, có thể catch up trạng thái cuối. Không replay hiệu ứng xác nhận ở mỗi refresh.
- Host không chạy shuffle/flip riêng chỉ vì click; gửi command, sau đó áp dụng snapshot trả về hoặc Realtime update qua cùng reducer. Viewer không gửi command, không cần click.
- Mục tiêu nghiệm thu: trong điều kiện mạng ổn định, Host + Viewer nhận đủ các phase, đồng bộ điểm bắt đầu xào/flip hướng tới sai lệch <= 500 ms (đo, không cam kết tuyệt đối). Thiết bị chậm/tab ẩn/motion off không đảm bảo đồng frame nhưng phải về đúng trạng thái. Không stream per-frame.

### 5.4 Join muộn, mất mạng, packet sai thứ tự

1. Subscribe UPDATE của public.live_state, chờ SUBSCRIBED rồi fetch snapshot; buffer update trong lúc fetch, chọn version cao nhất. Một client dùng một channel và một Supabase client.
2. Mỗi payload là full sanitized snapshot. Bỏ version <= current; nếu gap, refresh snapshot để reconcile (không cần event log). Mọi API response cũng đi qua reducer version. Không replay round cũ.
3. Join giữa shuffle: chạy phần timeline còn lại nếu renderer hỗ trợ seek; nếu không, bỏ qua phần đã trễ, đến đúng hai thẻ úp theo faceDownAt. Join khi đã mở một thẻ: dựng một thẻ mở, một úp; giữa flip thì seek hoặc snap theo elapsed; join sau confirm dựng kết quả/lịch sử, không xào lại. Không chờ một Viewer chậm.
4. Khi channel disconnected/timeout: báo mất đồng bộ nhỏ gọn, Host khóa command mới cho đến khi hydrate trạng thái, không tạo random offline. Tự reconnect có exponential backoff/jitter; fetch snapshot sau SUBSCRIBED, focus hoặc tab visible; fallback polling 5–10s có backoff chỉ trong lúc socket lỗi và page visible, dừng khi socket khỏe/ẩn. Polling fallback chỉ đảm bảo kết quả, không đảm bảo animation realtime.
5. F5/mất response draw: tái sử dụng request_id còn lưu sessionStorage cho đến khi biết kết quả; nếu pending, restore round cũ, gồm thẻ đã mở. F5 sau confirm: hydrate history, không reset. Chặn click lặp bằng UI guard + DB. Animation interrupted (resize, hidden, lỗi renderer): dọn overlay/epoch và apply state mới nhất, không gọi draw lại.
6. Host reconnect sau both opened: retry confirm với đúng pair_id khi đã qua mốc kết thúc flip. Nếu lỗi mạng, giữ pending, hiển thị retry trạng thái; không push local history trước server.

## 6. API contract

Một Supabase Edge Function pairing, route logic dưới /functions/v1/pairing (có thể dispatch method/path; không cần framework). Viewer đọc live_state qua Supabase Data API publishable key + SELECT RLS, subscribe Realtime; endpoint time đọc công khai tối thiểu. Các route mutation/management yêu cầu bearer JWT hợp lệ của Host. Không cho gọi RPC ghi trực tiếp từ anon/authenticated.

| Method | Route logic | Body / chức năng |
|---|---|---|
| GET | /time | serverNow (UTC/epoch ms), no-store |
| GET | /admin/state | draft participants/rules, event status, public snapshot; sau start không raw pending identity |
| POST | /admin/participants/import | Batch UUID ổn định + tên/gender; atomic, draft |
| PATCH | /admin/participants/:id | Sửa/withdraw, draft |
| DELETE | /admin/participants/:id | expected_version; xóa người và chỉ định liên quan, chỉ ở draft |
| POST | /admin/rules | Tạo/enable/update, draft |
| PATCH | /admin/rules/:id | Sửa/tắt, draft |
| POST | /admin/reset | expected_version + confirmation="RESET"; xóa trắng dữ liệu test ở draft/completed, xóa participants/rules/pairs/history |
| POST | /admin/reset-players | expected_version + confirmation="RESET"; chỉ completed test event; reset mọi participant về available, xóa pairs/history, giữ participants/avatar/rules và chuyển event về draft |
| POST | /start | expected_version |
| POST | /draw | request_id UUID, expected_version |
| POST | /reveal | pair_id, target male/female/both |
| POST | /confirm | pair_id |
| POST | /complete | expected_version, acknowledge_remaining nếu còn người |

Successful live commands trả {snapshot, version, serverNow}; draw trả thêm roundId/roundNumber nhưng không hidden identity. Admin draft operations có thể trả danh sách đã validate, không đưa private data vào live snapshot. Error JSON {code,message}, không stack trace/SQL/secret; 401 UNAUTHENTICATED, 403 FORBIDDEN, 400 INVALID_INPUT, 409 STALE_VERSION/PENDING_ROUND/ROUND_NOT_READY/INVALID_STATE/RULE_CONFLICT/POOL_EXHAUSTED, 429 RATE_LIMITED, 503 TEMPORARY_UNAVAILABLE. Khi conflict trả public snapshot mới nhất nếu phù hợp. Validate UUID, target, status, kích thước batch và request; no-store cho Admin và state/time responses. Không cache auth/mutation.

## 7. Auth, authorization và privacy

- Tạo đúng một tài khoản Host bằng Supabase Dashboard (email/password mạnh); disable public signup, không xây signup UI. Admin đăng nhập tại /admin.html; nếu session hợp lệ có thể sang trang chính điều hành. Viewer vào trang chính không cần login. Không lưu password, service secret trong JS. Dùng SDK session handling; logout xóa session theo SDK.
- Edge xác thực JWT qua cơ chế Supabase Auth hiện hành (getUser(token) hoặc verified claims thích hợp); không decode JWT rồi tin payload. Đối chiếu auth user id với events.admin_user_id ở server/transaction; không tin user_id do frontend gửi. Không dựa raw_user_meta_data để phân quyền. Role Host được cấp từ DB, không từ query param, CSS, localStorage hoặc route name. CORS allowlist origin production/local dev; CORS không thay thế authorization. Throttle mutation theo Host; hạn chế abuse time endpoint và import; không log request body chứa danh sách/rule thật.
- RPC server-only: security invoker mặc định, function wrapper ở exposed schema nếu cần PostgREST RPC, grant EXECUTE chỉ service_role, revoke PUBLIC/anon/authenticated (kể cả default privileges cho function mới). Private schema không exposed, revoke schema/table quyền client, RLS defense-in-depth. Edge dùng client server-only riêng, không truyền viewer Authorization vào client có secret. RPC nhận actor UUID **chỉ từ Edge đã verify**, so khớp admin_user_id; không gọi được trực tiếp bởi client. Không dùng SECURITY DEFINER để chữa lỗi quyền; nếu buộc dùng thì review riêng, fixed search_path, explicit grants và auth check. Không expose raw tables/views/functions qua Data API hay Realtime.
- public.live_state: bật RLS, explicit GRANT SELECT cho anon/authenticated, chỉ SELECT row id=1; revoke INSERT/UPDATE/DELETE; policy SELECT chỉ data đã sanitize. Không tạo policy ghi cho authenticated. Test anon, user đăng nhập không phải admin và Host. Tránh view bypass RLS; không publish private tables. Không trả rule mapping hoặc trạng thái reserved trong public snapshots, network, DOM, log, data attribute, source map.
- Public roster/history là dữ liệu tên/nick thực sự công khai, không phải private room. Admin phải xin phép người tham gia trước khi publish, thống nhất thời hạn giữ lịch sử, không nhập dữ liệu nhạy cảm. Sau sự kiện, export CSV riêng và giữ read-only theo thời hạn đã công bố. Chỉ reset một sự kiện được xác nhận là dữ liệu test và đang draft hoặc completed (không active), qua Host đã xác thực, expected_version, hộp thoại xác nhận và nhập chính xác RESET. Reset xóa private.pairs, private.pairing_rules, private.participants; đưa singleton event về draft, chỉ làm mới created_at nếu trạng thái trước reset là completed, xóa started_at/ended_at, tăng version và phát snapshot rỗng trong cùng transaction. Giữ nguyên private.events row, Host Auth user, schema, migrations, public.live_state row và assets. Riêng thao tác reset trạng thái người chơi chỉ được gọi qua POST /admin/reset-players khi event completed: xóa private.pairs/history, cập nhật mọi private.participants.status về available (kể cả withdrawn), nhưng giữ nguyên participant rows/ID/tên/giới tính/avatar path/crop metadata và private.pairing_rules. Sau đó đưa event về draft, làm mới created_at, xóa started_at/ended_at, tăng version và phát snapshot draft trong cùng transaction. Không xóa Storage avatar objects. Không reset sự kiện production, sự kiện active hoặc khi còn pending; không tự động reset. Backend không tự phân loại test/production: checkbox và confirmation là cam kết chủ động của Host, không phải cơ chế nhận diện môi trường. Không log danh tính chưa mở. Bảo vệ XSS bằng textContent, không innerHTML với tên; CSV export escape công thức (=,+,-,@ hoặc control prefix).

## 8. Admin UI

Trang riêng /admin.html (HTML/CSS/Vanilla JS đơn giản, responsive); không nhồi control vào PUBG stage. Các tab/section:
- Login/logout, trạng thái kết nối, link mở sân khấu Host và link Viewer.
- Roster nam/nữ: thêm/sửa/withdraw, đếm, tìm kiếm, paste list từng pool; CSV UTF-8 (chấp nhận BOM), header display_name,gender; parse CSV đúng quoting/newline, validate preview, cảnh báo dòng trùng tên, gender không hợp lệ, blank, quá dài. Không silently merge. Import atomic; UUID ổn định theo từng dòng preview để retry không thêm trùng; chỉ insert hoặc retry identical rows, không ghi đè dữ liệu khác. Cho tải CSV mẫu mock.
- Pairing rules: chọn người theo ID/tên, cảnh báo nữ/nam đã có rule, enable/disable, kiểm tra orphan; chỉ draft chỉnh được.
- Event controls: preview counts, rules hợp lệ, người dư dự kiến; start sau xác nhận đã công bố thể lệ/được phép hiển thị tên; complete khi không pending, xác nhận người dư; show kết nối và pending round status, không có reroll.
- Reset trạng thái người chơi: chỉ hiện sau khi event completed; Host phải nhập RESET và xác nhận đây là dữ liệu test. Reset mọi participant về available, xóa pairs/history, chuyển event về draft; giữ participant rows/IDs/avatar/crop/rules/Host/schema/assets. Export CSV trước nếu cần giữ lịch sử.
- Xóa trắng dữ liệu test: hiện ở draft/completed; Host phải nhập RESET và xác nhận rõ ràng. Backend chỉ enforce Host, draft/completed, expected_version và confirmation=RESET; không tự phân loại test/production. Khi Host xác nhận đây là dữ liệu test, backend xóa participants, pairing_rules, pairs/history của singleton event, reset status về draft và tăng version trong một transaction; giữ Host Auth/schema/assets. Không reset event production.
- Results: đọc history confirmed, export CSV, không sửa kết quả. Không công bố metadata fixed/random trong export Viewer; không cần export mapping rule mặc định.

## 9. Tích hợp repository

```text
index.html / style.css        # giữ UI visual; chỉ state/quyền/trạng thái kết nối
app.js                       # hydrate, reducer, drawPair adapter, host commands
admin.html / admin.js / admin.css
services/supabase.js         # một client SDK
services/pairing-api.js      # API, auth token, snapshot/subscription, recovery
cards/card-motion.js         # tách input intent và render theo snapshot
cards/card-shuffle.js        # seed/timing/cancel/catch-up; giữ motion V4
cards/card-view.js           # hỗ trợ identity đến khi reveal
supabase/migrations/         # tạo qua CLI
supabase/functions/pairing/index.ts
vite.config.js               # multi-page build index + admin (nếu cần)
.env.example / .gitignore
BACKEND_SPEC.md / UI_SPEC.md / README.md
```

- app.js hiện dùng players/pairs local, pick(Math.random), drawPair trả đủ identity và onComplete push local. Thay bằng snapshot canonical và draw adapter mới. Không fallback mock trong production; demo chỉ bật bằng cấu hình rõ ràng/local fixture, không chạm DB thật. Giữ mock fixture 6+6 để test.
- card-motion hiện tự gọi reveal() từ click và both() từ vùng trống, begin(result) giữ cả cặp; đổi handler thành intent gửi server (Host only), cung cấp renderer API applySnapshot/beginHidden/revealAuthorized(target,data,timestamp)/restore/reset. Không preload tên thẻ chưa mở; Viewer không tương tác nhưng vẫn chạy renderer từ server. Giữ keyboard Enter/Space Host, stopPropagation, scroll guard, click control không reveal.
- card-shuffle hiện dùng Math.random cho packet hình ảnh và animation tự kết thúc; nhận seed + canonical timing + cancellation/epoch, tuyệt đối không chọn người. Hai deck counts theo snapshot trước confirm, không làm thay đổi danh sách lúc xào.
- onComplete chỉ gửi confirm cho Host đúng pair_id (idempotent), không push history local. Chờ snapshot confirmed mới render counts/history/enable CTA. Handle motion off/catch-up với guard server time. Viewer không gọi confirm. CTA Viewer giữ vị trí visual, disabled/read-only; trạng thái nhỏ gọn, không tái thêm các dòng/nút đã xóa.
- Giữ assets/env modules/CSS approved. Pin version SDK và commit lockfile; không thêm dependency ngoài nhu cầu. Vite multi-page build phải chứa dist/admin.html. .env.example chỉ VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY; secret chỉ Edge env. Gitignore .env*, ngoại trừ .env.example.

## 10. Free deployment và vận hành

Mục tiêu 0 VNĐ trong giới hạn free; không tự nâng gói trả phí. Vercel Hobby chỉ cho personal/non-commercial; xác nhận sự kiện đáp ứng điều kiện. Supabase Free hiện có 200 peak concurrent Realtime connections và 2 triệu messages/tháng; 500 MB DB, 500.000 Edge invocations/tháng theo pricing hiện hành, cần kiểm tra lại dashboard trước sự kiện. Có thể bị pause sau thời gian không hoạt động (thường 7 ngày). Không bảo đảm SLA hoặc latency.

Dự toán: 50 round x tối đa 4 snapshot updates/round (draw, male, female, confirm) x 150 kết nối = khoảng 30.000 Postgres Changes messages, chưa tính start/complete, reconnect, heartbeat/overhead. 150 kết nối là **mục tiêu kỹ thuật dự phòng**, không phải số Viewer đã xác nhận; giới hạn 200 tính mọi kết nối, tab và app cùng project. Kiểm tra rate limit và bandwidth thực tế; không stress test dịch vụ public tùy tiện. Nếu dự kiến >150 concurrent, phải đánh giá lại trước ngày event; không tự mua gói, không hạ realtime C khi chưa có quyết định. Asset phục vụ Vercel CDN, không upload trùng vào Supabase Storage; kiểm tra egress/asset size. Không polling thường xuyên khi Realtime khỏe.

Triển khai:
1. Tạo Supabase Free project (region gần Việt Nam nếu có, ví dụ Singapore), thiết lập Auth Host, migrations, grants/RLS/RPC, enable publication chỉ live_state. Seed singleton và mock ở môi trường test, không commit dữ liệu thật.
2. Deploy Edge Function; kiểm tra secret env, JWT signing/API key tương thích phiên bản Supabase hiện hành. Smoke test quyền, state, recovery, concurrent requests. Chạy advisors/security checks; không có anonymous write/private leak.
3. Build Vite, import GitHub repo vào Vercel, root repo, Vite preset, npm run build, output dist; env public URL/key, HTTPS, domain *.vercel.app. Verify cả index.html và admin.html. Không thay frontend hosting nếu chưa được yêu cầu.
4. Test bằng dữ liệu giả ở local/preview hoặc project test tách biệt nếu quota cho phép; không chạy thử draw trên event thật. Trước sự kiện kiểm tra project không pause, login Host, socket/clock, desktop/mobile, quota; export danh sách backup riêng và rehearsal. Chỉ nhập roster/rules thật vào production sau nghiệm thu; start một lần.
5. Sau event complete, export history và giữ read-only theo thời hạn đã công bố. Chỉ reset khi Host xác nhận dữ liệu hiện tại là test và dùng đúng quy trình reset đã mô tả; không reset production, không xóa Host/schema hoặc upgrade.

Tham chiếu chính thức (kiểm tra lại khi implement):
- https://supabase.com/pricing
- https://supabase.com/docs/guides/realtime/limits
- https://supabase.com/docs/guides/realtime/postgres-changes
- https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/functions
- https://supabase.com/docs/guides/auth
- https://vercel.com/docs/plans/hobby

## 11. Checklist nghiệm thu bắt buộc

- [ ] DB: schema, FK gender/event, unique pair/round/request, partial unique pending/rules, transactional rollback; invalid rule rejected; no duplicate matched/reserved.
- [ ] Pairing: random không rule, mixed, rule-only, giữ chỗ, pool lệch, nữ tự do hết nhưng còn rule, empty pool, withdrawn, duplicate display name; không bỏ người hợp lệ vì chọn sai pool; từng người tối đa một lần.
- [ ] Concurrency: 2 draw khác request đồng thời chỉ một pending; retry cùng request_id không tạo round mới kể cả response bị mất; male/female reveal gần đồng thời, both retry, stale pair, confirm lặp, confirm trước thời điểm hợp lệ bị chặn. Thử rollback giữa pair và projection.
- [ ] Security: anon/authenticated non-admin không thể mutate, call RPC, đọc raw participants/pairs/rules, subscribe private data; Host mới thực hiện command; JWT giả/hết hạn từ chối; secrets không có trong build/repo. Inspect network/Realtime/DOM trước khi mở từng thẻ: không thấy identity thẻ chưa mở hay rule mapping, roster không đánh dấu reserved. Test XSS/CSV injection.
- [ ] Full Realtime C: Host desktop + Viewer mobile và desktop cùng nhìn 2 riffle pass, flight, face-down, mở nam trước/nữ trước/both, one then both, xác nhận/lịch sử. Hai thẻ mở cùng tick nếu both; không tự flip. Đo skew trên mạng ổn định; test 150 kết nối hoặc mức thực tế đã được duyệt, theo giới hạn provider; không tuyên bố capacity PASS nếu chưa đo.
- [ ] Recovery: late join từng phase, refresh khi shuffle/face-down/one opened/both opened/confirmed, socket reconnect, dropped/out-of-order/duplicate update, mất response draw, tab hidden/resize/motion off/renderer error, Host mất mạng trước confirm; cùng kết quả, không replay round cũ, không trùng history. Fallback polling chỉ degraded.
- [ ] Admin: email/password, CSV UTF-8 BOM/quoted/malformed/duplicate/retry, direct paste import, draft edit/withdraw/delete (delete removes related rules atomically), validation rule, start freeze, complete guard, export. Avatar: upload JPG/PNG/WebP, WebP resize limit, Host-only Storage RLS, one-person attachment for single-name entry, per-person edit/remove, Zoom/Offset persistence, photo clip/fallback, no avatar path before reveal, public-consent checkbox. Reset trạng thái người chơi chỉ nhận Host/completed, expected_version đúng và confirmation=RESET; xóa pairs/history, đặt mọi participant available, giữ roster/avatar/rules, rollback atomically. Xóa trắng chỉ nhận Host/draft/completed và xóa roster/rules/pairs/history. Cả hai reject active/stale/non-Host; giữ Host/schema; không reset production. Viewer CTA disabled và không gửi command.
- [ ] UI regression: giữ toàn bộ UI_SPEC đã duyệt (320/360/390/768/1366/1920 px, click/tap/keyboard, không tràn ngang, card dimensions, motion timings, logo 1..20->1). Kiểm tra fallback khi không WebGPU (VGPU chưa tích hợp), screenshot browser thật desktop/mobile.
- [ ] Deployment: npm install/build, dist có cả hai page, không lỗi asset 404/JS, Edge endpoints hoạt động, DB advisors, Auth/RLS checks, Supabase quotas/Realtime và Vercel deployment thật; smoke test trên URL production với môi trường test trước khi nhập dữ liệu thật.

## 12. Thứ tự thực hiện

Database/migrations + constraints/RLS/Storage -> SQL pairing/avatar RPC + tests -> Edge Auth/API -> admin import/rules/avatar crop -> app.js adapter và Realtime renderer -> rehearsal + deploy. Giữ số file/dependency tối thiểu. Không thêm phase/gate/ADR/enterprise framework. Agent đọc UI_SPEC và BACKEND_SPEC trước khi sửa.

Bàn giao mỗi đợt: file thay đổi, commit/branch, build và test thực tế PASS/FAIL/NOT TESTED, screenshots nếu thay UI, lỗi/giới hạn còn lại. Không tuyên bố production-ready nếu chưa kiểm thử đồng thời, quyền và recovery.

Các thông số kỹ thuật mặc định chưa được xác nhận riêng: public Viewer không login (cần đồng ý công khai tên), một tài khoản Host, freeze roster/rules sau start, dự phòng 150 kết nối, lead time shuffle 500 ms/reveal 300 ms và mục tiêu skew 500 ms. Đây là mặc định triển khai đơn giản, không thay đổi sáu quyết định đã khóa. Số Viewer thực tế, quyền công khai tên, thời hạn lưu dữ liệu, domain và tài khoản Supabase/Vercel phải xác nhận trước khi vận hành thật.


## 13. Avatar UI và bảo mật

- Admin nhập một tên có thể chọn một ảnh ngay trong form Thêm/dán danh sách; một file chỉ áp dụng cho đúng một participant. Khi dán nhiều tên, không gán chung một ảnh; sau khi lưu, Host dùng Sửa để thêm avatar riêng cho từng người. CSV vẫn import theo tên/giới tính, không nhúng ảnh.
- Crop editor có preview theo đúng hex frame, Zoom 1–3×, Offset X/Y −50%..50%, reset và xóa avatar. Crop không cắt phá hủy file; chỉ lưu metadata. Mỗi ảnh lỗi/không có ảnh dùng emblem mặc định theo vòng.
- Ảnh thật nằm dưới `.avatar-frame`, trong một `.avatar-clip` có clip-path cố định. Phần ảnh thừa bị ẩn bởi clip container; frame SVG nằm trên cùng. Không đổi kích thước card, Motion V3 hoặc layout.
- Storage public-read nghĩa là bất kỳ ai có URL đều xem được ảnh; checkbox đồng ý công khai tên cần bao gồm cả avatar và thời hạn lưu. Không tải ảnh nhạy cảm hoặc ảnh chưa được phép công khai.
