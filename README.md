# Facebook Group Assistant (v0.7.3)

Đăng bài/comment theo template trong Facebook Groups.

- **Tự động đăng** (mặc định): điền nội dung → bấm "Đăng" → nghỉ → bài/nhóm kế.
- Tắt ở SETTINGS → "Tự động bấm Đăng" để tự kiểm tra và tự bấm.
- **Không tự bấm** (chờ bạn) khi: thiếu ảnh, nội dung không khớp, không thấy nút "Đăng", comment chỉ có ảnh, đang cooldown.
- Mỗi tác vụ chỉ tự bấm 1 lần. Facebook không phản hồi thì chờ bạn kiểm tra.

> ⚠️ Tự động đăng có thể vi phạm điều khoản Facebook và làm tài khoản bị hạn chế.

## Cài đặt
1. `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục này.
2. Mở Facebook, bấm icon extension hoặc mũi tên ở mép để bật/tắt sidebar.
3. Cập nhật code: **Reload** extension rồi tải lại trang (giữ nguyên thư mục để không mất dữ liệu).

## Dùng
- **Template** (SETTINGS): nội dung, link, ảnh. Biến: `{{date}} {{datetime}} {{group_name}} {{custom_text}}`.
  Link mặc định ở cuối bài; chọn "Đầu bài" hoặc chèn `{{links}}` / `{{link1}}`.
- **Đăng bài – Nhóm hiện tại**: bấm Bắt đầu.
- **Đăng bài – Nhiều nhóm**: ở trang chủ Facebook → "Quét nhóm trên trang này" → tick → Bắt đầu. Chỉ chạy trên tab đã bắt đầu.
- **Comment – Danh sách đã chọn**: "Quét danh sách bài" → tick → Bắt đầu.
- **Comment – Tất cả từ trên xuống**: mọi bài có ô bình luận.
- Ô đang có chữ: không ghi đè, tạm dừng. Xóa rồi bấm **Tiếp tục**.
- Có Tạm dừng / Tiếp tục / Bỏ qua / Dừng. Ảnh từ URL cần cấp quyền ở Options.

## Chuyển trang / tải lại
- Danh sách đã quét và ô tick được giữ lại.
- Nhiều nhóm: tự chạy tiếp sau khi chuyển nhóm. Bạn tự bấm sang trang khác thì tạm dừng hoặc quay về nhóm đang làm.
- Comment: rời nhóm thì tạm dừng, tải lại trang thì mở đúng nhóm rồi bấm **Tiếp tục**.
- Phiên đã dừng mà còn việc: bấm **Tiếp tục**. **Reset** để xóa.

## An toàn & giới hạn
- Nghỉ giữa bài/nhóm, giới hạn số lượng mỗi phiên, bỏ qua nội dung đã đăng, cooldown khi bị cảnh báo.
- Đủ giới hạn phiên: đếm ngược nghỉ giữa phiên rồi **tự chạy tiếp**. Giữ tab mở. Cooldown không tự chạy tiếp.
- Mặc định nhiều nhóm: nghỉ 120–300s, tối đa 3 nhóm/phiên. Chỉnh ở SETTINGS.
- Giới hạn phiên và nghỉ giữa phiên không áp dụng cho "Nhóm hiện tại".

## Khi Facebook đổi giao diện
SETTINGS → "Nhận diện giao diện Facebook" → **Kiểm tra** → mục ✗ thì **Chọn lại**.
**Chẩn đoán** tạo báo cáo cấu trúc trang khi nhận diện bài sai.

## Lịch sử, sao lưu
- Tab **LỊCH SỬ**: lọc, tìm, xuất JSON, xóa. Lưu 200 dòng gần nhất.
- SETTINGS → **Sao lưu & khôi phục**: xuất/nhập JSON, chọn **Gộp** hoặc **Thay thế**. Không chứa mật khẩu/cookie.

## Kiểm thử
```
npm install      # cài jsdom
npm test
```

## Cấu trúc
```
manifest.json
icons/                               icon extension
src/background/service-worker.js     khởi tạo, click icon, tải ảnh URL, nhận biết tab
src/options/                         trang cấp quyền tải ảnh URL
src/shared/constants.js              hằng số, mặc định
src/shared/storage.js                chrome.storage.local + chuẩn hóa cấu hình
src/shared/templates.js              template: validate, biến, link, compose, CRUD
src/shared/history.js                lịch sử, băm nội dung, kiểm tra trùng
src/content/registry.js              selector theo role/aria-label, học selector mới
src/content/context.js               nhận diện nhóm, theo dõi điều hướng SPA
src/content/targets.js               nhận diện bài viết
src/content/filler.js                điền text, đính kèm ảnh
src/content/runner.js                1 tác vụ: điền, gửi, xác nhận
src/content/walker.js                comment lần lượt các bài
src/content/groups.js                đọc danh sách nhóm
src/content/multi.js                 đăng lần lượt nhiều nhóm
src/content/backup.js                xuất/nhập sao lưu
src/content/view-*.js, sidebar.js    giao diện
tests/                               jsdom tests
```
