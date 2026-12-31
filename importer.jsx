import React, { useRef, useState } from "react";
import { api } from "./client.js";

export function Importer({ refresh }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const file = useRef(null);
  const csv = useRef("");
  async function process(commit) {
    setBusy(true);
    setStatus("");
    setError("");
    try {
      if (!commit) {
        setPreview(null);
        const source = file.current.files[0];
        if (!source) return;
        if (source.size > 3000000)
          throw new Error("Tệp lớn hơn 3 MB. Hãy chia thành nhiều tệp.");
        csv.current = await source.text();
      }
      const data = await api("dictionary/import", "POST", {
        csv: csv.current,
        commit,
      });
      if (commit) {
        setStatus(
          "Đã thêm " +
            data.count +
            " từ. Bỏ qua " +
            data.skipped +
            " từ trùng.",
        );
        setPreview(null);
        file.current.value = "";
        csv.current = "";
        await refresh();
      } else setPreview(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="importer">
      <summary>Nhập từ vựng từ CSV</summary>
      <p>
        Chọn CSV UTF-8 có 4 cột <code>glyph, pinyin, meaning, topic</code> hoặc{" "}
        <code>Chữ Hán, Phiên âm, Nghĩa, Chủ đề</code>. Có thể đổi thứ tự cột.
      </p>
      <p>
        Dùng dấu phẩy, dấu chấm phẩy hoặc tab. Đặt nội dung chứa dấu phân cách
        trong ngoặc kép. Pinyin có thể viết nǐ hǎo hoặc ni3 hao3.
      </p>
      <p>
        Chủ đề mới sẽ tạo bài học mới. Từ trùng chữ Hán được bỏ qua. Nếu có dòng
        lỗi, toàn bộ tệp sẽ chưa được nhập.
      </p>
      <div className="quiz-actions">
        <a href="/mau-tu-vung.csv" download>
          Tải CSV mẫu
        </a>
        <input
          aria-label="Chọn tệp CSV"
          ref={file}
          type="file"
          accept=".csv,.tsv,text/csv"
          disabled={busy}
          onChange={() => process(false)}
        />
      </div>
      {preview && (
        <>
          <h3>
            Xem trước · {preview.count} từ mới · {preview.skipped} từ trùng
          </h3>
          {preview.sample.map((w) => (
            <div className="review-word" key={w.glyph}>
              <strong>{w.glyph}</strong> {w.pinyin} · {w.meaning} · {w.topic}
            </div>
          ))}
          {preview.missing > 0 && (
            <p>
              {preview.missing} từ chưa có mẫu nét. Bạn vẫn có thể luyện pinyin
              và kiểm tra nghĩa.
            </p>
          )}
          {preview.count > 0 && (
            <button
              disabled={busy}
              className="primary-btn"
              onClick={() => process(true)}
            >
              Nhập {preview.count} từ
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? "Đang xử lý…" : status}</p>
    </details>
  );
}
