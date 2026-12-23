# Facebook Group Assistant (v0.7.3)

Công cụ hỗ trợ chuẩn bị nội dung đăng bài/comment theo template trong Facebook Groups.
**Semi-auto**: extension điền sẵn nội dung, bạn tự kiểm tra và tự bấm "Đăng". Extension không bao giờ tự bấm gửi.

## Cài đặt
1. `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục này.
2. Mở Facebook. Sidebar xuất hiện bên phải; bấm icon extension hoặc mũi tên ở mép để bật/tắt.
3. Cập nhật code: bấm **Reload** ở chrome://extensions rồi tải lại trang Facebook (giữ nguyên thư mục để không mất dữ liệu).

## Dùng
- **Template** (SETTINGS): nội dung + link + ảnh. Biến: `{{date}} {{datetime}} {{group_name}} {{custom_text}}`.
  Link: mặc định ở cuối bài; chọn "Đầu bài", hoặc chèn `{{links}}` / `{{link1}}`… để đặt link đúng chỗ.
- **Đăng bài – Nhóm hiện tại**: Bắt đầu → extension mở hộp soạn, điền sẵn → bạn bấm Đăng.
- **Đăng bài – Nhiều nhóm**: mở trang chủ Facebook (cột trái có danh sách nhóm) → "Quét nhóm trên trang này" → tick nhóm → Bắt đầu.
  Lần lượt từng nhóm: mở nhóm → điền sẵn → bạn bấm Đăng → nghỉ → nhóm kế. Chạy tiếp được sau mỗi lần chuyển nhóm (chỉ tab đã bắt đầu).
- **Comment – Danh sách đã chọn**: "Quét danh sách bài" → tick bài → Bắt đầu. Chỉ đi tới các bài đã tick, bạn bấm Đăng ở từng bài.
- **Comment – Tất cả từ trên xuống**: đi qua mọi bài có ô bình luận.
- Ô soạn/ô bình luận đang có nội dung (ví dụ bản nháp cũ): extension **không báo lỗi, không ghi đè** — tạm dừng, bạn xóa nội dung rồi bấm **Tiếp tục** để thử lại đúng bài/nhóm đó.
- Đăng nhiều nhóm: mỗi nhóm hiển thị rõ "đang chờ BẠN bấm Đăng" (⏳). Giờ nghỉ chỉ bắt đầu SAU khi bạn đã bấm Đăng và hộp soạn đóng.
- Giá trị `{{custom_text}}`, nội dung chỉnh tạm (theo từng template) và tên nhóm nhập tay được lưu lại, còn nguyên sau khi chuyển nhóm / tải lại trang.
- Có Tạm dừng / Tiếp tục / Bỏ qua / Dừng. Ảnh từ URL cần cấp quyền ở trang Options (chuột phải icon → Options).

## An toàn & giới hạn
Nghỉ giữa các bài/nhóm, số bài/nhóm tối đa mỗi phiên, nghỉ giữa các phiên, tự bỏ qua nội dung đã đăng, dừng + cooldown khi Facebook cảnh báo.
Mặc định đăng nhiều nhóm chặt hơn bình luận (nghỉ 120–300s, tối đa 3 nhóm/phiên). Chỉnh ở SETTINGS.

## Khi Facebook đổi giao diện
SETTINGS → "Nhận diện giao diện Facebook" → **Kiểm tra ngay** → mục nào ✗ thì **Chọn lại** rồi bấm vào đúng phần tử trên Facebook.
"Chẩn đoán bảng tin" tạo báo cáo cấu trúc trang để gửi khi nhận diện bài sai.

## Lịch sử, sao lưu
- Tab **LỊCH SỬ**: danh sách tác vụ (thời gian, nhóm, loại, template, trạng thái, lỗi), lọc, tìm, xuất JSON, xóa. Lưu tối đa 200 dòng gần nhất.
- SETTINGS → **Sao lưu & khôi phục**: xuất JSON (template kèm ảnh, cấu hình, nhận diện, tùy chọn lịch sử); nhập có kiểm tra/làm sạch,
  chọn **Gộp** hoặc **Thay thế** cho từng loại dữ liệu. Dữ liệu chỉ nằm trên máy bạn, không có mật khẩu/cookie.

## Kiểm thử
```
npm install      # cài jsdom
npm test
```

## Cấu trúc
```
manifest.json
icons/                               icon extension (16/32/48/128)
src/background/service-worker.js     khởi tạo, click icon, tải ảnh URL (cần quyền), nhận biết tab
src/options/                         trang cấp quyền tải ảnh URL
src/shared/constants.js              hằng số, mặc định
src/shared/storage.js                chrome.storage.local + chuẩn hóa cấu hình
src/shared/templates.js              template: validate, biến, link, compose, CRUD
src/shared/history.js                lịch sử, băm nội dung, kiểm tra trùng
src/content/registry.js              selector theo role/aria-label, kiểm tra, học selector mới
src/content/context.js               nhận diện nhóm hiện tại, theo dõi điều hướng SPA
src/content/targets.js               nhận diện bài viết (khối bài, khóa bài, quét danh sách, chẩn đoán)
src/content/filler.js                điền text (paste/execCommand), đính kèm ảnh
src/content/runner.js                máy trạng thái 1 tác vụ + theo dõi xác nhận
src/content/walker.js                chạy lần lượt các bài: giới hạn phiên, nghỉ, chống trùng, cảnh báo, nhật ký
src/content/groups.js                đọc danh sách nhóm trên trang
src/content/multi.js                 đăng lần lượt nhiều nhóm, sống sót qua việc tải lại trang
src/content/backup.js                xuất/nhập sao lưu
src/content/view-*.js, sidebar.js    giao diện (TASK, SETTINGS, LỊCH SỬ)
tests/                               jsdom tests
```
