# Hanzi Learning App

Ứng dụng luyện viết tiếng Trung dùng React 19, Node.js và SQLite. Hanzi Writer chấm nét bằng dữ liệu chữ Hán lưu tại máy.

## Chạy ứng dụng

Cần Node.js 24 trở lên để dùng `node:sqlite`. Cài các gói khi thiết lập lần đầu rồi chạy ứng dụng.

```bash
npm ci
npm start
```

Mở `http://127.0.0.1:4173`.

`npm start` tự build React bằng esbuild trước khi mở máy chủ. Dùng `npm run dev` để theo dõi thay đổi khi phát triển và tải lại trang sau khi sửa. Mã giao diện nằm ở `app.jsx` và `practice.jsx`. Mô-đun `ink.js` vẽ mực trực tiếp lên canvas.

## Backend API

- `GET /api/health`
- `GET /api/dictionary` — danh sách từ vựng
- `POST /api/dictionary/import` — xem trước với `{csv, commit:false}` hoặc lưu với `commit:true`
- `GET /api/results` — kết quả gần nhất theo bài và chế độ
- `POST /api/results` — chấm và lưu câu trả lời gõ pinyin hoặc chọn nghĩa
- `GET /api/progress` — số lượt hoàn thành theo bài
- `GET /api/lessons`
- `GET /api/lessons/:lessonId`
- `POST /api/attempts` — tạo attempt cố định theo lesson/version
- `GET /api/attempts/:attemptId`
- `POST /api/attempts/:attemptId/strokes` — thêm stroke, validate điểm 0..1, idempotency theo strokeId
- `POST /api/attempts/:attemptId/undo` — xóa stroke cuối trong item
- `DELETE /api/attempts/:attemptId/strokes` — xóa theo item hoặc toàn bộ
- `POST /api/attempts/:attemptId/finish` — hoàn tất hoặc kết thúc sớm

## Bài học và nhập CSV

Hai bài nhập môn giữ nguyên mã để bảo toàn tiến độ. Mỗi chủ đề trong bảng `words` tạo thêm một bài. Gõ pinyin chấp nhận dấu hoặc số thanh, ví dụ `nǐ hǎo` và `ni3 hao3`. Mặc định có thể gõ `ni hao`. Chọn chấm thanh điệu trước câu đầu nếu muốn bắt buộc nhập đúng dấu. Kiểm tra từ gồm bốn lựa chọn nghĩa tiếng Việt. Kết quả lưu vào `quiz_results` khi xem kết quả ở câu cuối.

Mở **Từ điển → Nhập từ vựng từ CSV**, chọn tệp rồi xem trước và bấm nhập. Có thể tải [CSV mẫu](./mau-tu-vung.csv). Dùng UTF-8, có hoặc không BOM, tối đa 3 MB. Dấu phân cách là dấu phẩy, chấm phẩy hoặc tab. Bao trường có dấu phân cách bằng ngoặc kép, viết hai dấu ngoặc kép liên tiếp để biểu diễn một dấu trong trường.

| Cột | Tiêu đề được hỗ trợ |
| --- | --- |
| Chữ Hán | glyph, hanzi, Chữ Hán, Từ, 汉字 |
| Phiên âm | pinyin, Phiên âm, 拼音 |
| Nghĩa | meaning, Nghĩa, Nghĩa tiếng Việt, vietnamese |
| Chủ đề | topic, Chủ đề, category |

Bốn cột bắt buộc có thể đổi thứ tự. Từ trùng chữ Hán giữ bản đầu, không ghi đè. Một dòng không hợp lệ sẽ chặn nhập toàn bộ tệp. Từ chưa có mẫu nét vẫn học được ở hai chế độ kiểm tra.

## Dữ liệu

`storage.js` tạo `data/hanzi.sqlite` và nhập lượt luyện cùng nét viết từ `data/database.json` một lần trong giao dịch. Tệp JSON gốc được giữ nguyên và không nhận dữ liệu mới. Từ điển được nạp từ `dictionary.js` khi khởi động. Biến `HANZI_DATA_DIR` cho phép đổi thư mục dữ liệu người học.

Ứng dụng dùng chung một hồ sơ trên máy chủ. Giao diện đọc thêm tiến độ cũ từ `hanzi-completed` trong trình duyệt. Lựa chọn giao diện và bút được lưu ở trình duyệt. Luyện từ điển không ghi vào lịch sử bài học.

## Kiểm thử nhanh

```bash
npm run build
npm run test:api
```

Kiểm thử API chạy trên cổng tự cấp và thư mục tạm, bao gồm nhập dữ liệu cũ, ghi nét, hoàn tác, xóa, hoàn thành và đọc lại sau khi khởi động lại máy chủ.

Nguồn yêu cầu sản phẩm: [swirling-mixing-flute.md](./swirling-mixing-flute.md).
