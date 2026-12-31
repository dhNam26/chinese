import { parse } from "csv-parse/sync";
import { accented } from "./pinyin.js";
const aliases = {
  glyph: ["glyph", "hanzi", "chữ hán", "từ", "汉字"],
  pinyin: ["pinyin", "phiên âm", "拼音"],
  meaning: ["meaning", "nghĩa", "nghĩa tiếng việt", "vietnamese"],
  topic: ["topic", "chủ đề", "category"],
};
function invalid(message) {
  throw Object.assign(new Error(message), { status: 422, code: "INVALID_CSV" });
}
export function readCSV(csv, existing) {
  if (typeof csv !== "string" || !csv.trim()) invalid("Tệp CSV trống.");
  const header = csv.split(/\r?\n/, 1)[0];
  const delimiter = [";", ",", "\t"].sort(
    (a, b) => header.split(b).length - header.split(a).length,
  )[0];
  let rows;
  try {
    rows = parse(csv, {
      bom: true,
      delimiter,
      trim: true,
      skip_empty_lines: true,
      info: true,
    });
  } catch (e) {
    invalid(
      "Không đọc được CSV ở dòng " +
        (e.lines || 1) +
        ". Kiểm tra dấu phân cách và dấu ngoặc kép.",
    );
  }
  if (rows.length < 2) invalid("Cần tiêu đề và ít nhất một từ.");
  const fields = rows
    .shift()
    .record.map((h) => h.trim().normalize().toLowerCase());
  const columns = Object.entries(aliases).map(([key, names]) => [
    key,
    fields.findIndex((h) => names.includes(h)),
  ]);
  if (columns.some(([, i]) => i < 0))
    invalid("Cần bốn cột glyph, pinyin, meaning, topic.");
  const seen = new Set(existing.map((w) => w.glyph));
  const topics = new Map(existing.map((w) => [w.topic.toLowerCase(), w.topic]));
  const words = [];
  let skipped = 0;
  for (const { record, info } of rows) {
    const w = Object.fromEntries(
      columns.map(([key, i]) => [key, record[i].normalize().trim()]),
    );
    if (Object.values(w).some((v) => !v || v.includes("\ufffd")))
      invalid("Dòng " + info.lines + ": thiếu dữ liệu hoặc sai mã hóa UTF-8.");
    if (!/^\p{Script=Han}+$/u.test(w.glyph))
      invalid("Dòng " + info.lines + ": cột glyph chỉ chứa chữ Hán.");
    w.pinyin = accented(w.pinyin);
    if (
      !/^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿê]+(?:[\s’\x27-]+[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿê]+)*$/u.test(
        w.pinyin,
      )
    )
      invalid("Dòng " + info.lines + ": pinyin không hợp lệ.");
    if (seen.has(w.glyph)) {
      skipped++;
      continue;
    }
    seen.add(w.glyph);
    const key = w.topic.toLowerCase();
    w.topic = topics.get(key) || w.topic;
    topics.set(key, w.topic);
    words.push(w);
  }
  return { words, skipped };
}
