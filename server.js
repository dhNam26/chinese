import http from "node:http";
import { readFile } from "node:fs/promises";
import { openStore } from "./storage.js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { readCSV } from "./imports.js";
import { matchesPinyin } from "./pinyin.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, "data");
const store = openStore(process.env.HANZI_DATA_DIR || DATA_DIR);
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";

const starterLessons = [
  {
    id: "lesson-01",
    version: 1,
    title: "Chào hỏi cơ bản",
    subtitle: "Những nét chữ đầu tiên",
    items: [
      { id: "shi", glyph: "是", pinyin: "shì", meaning: "là, thì, đúng" },
      { id: "bu", glyph: "不", pinyin: "bù", meaning: "không, chẳng" },
    ],
  },
  {
    id: "lesson-02",
    version: 1,
    title: "Lịch sự & giao tiếp",
    subtitle: "Nói lời xin lỗi",
    items: [
      {
        id: "duibuqi",
        glyph: "对不起",
        pinyin: "duì bu qǐ",
        meaning: "xin lỗi",
      },
      {
        id: "darao",
        glyph: "打扰一下",
        pinyin: "dǎ rǎo yí xià",
        meaning: "xin làm phiền một chút",
      },
    ],
  },
];

function strokePath(glyph) {
  const file = path.join(DATA_DIR, "hanzi", glyph + ".json");
  return existsSync(file)
    ? file
    : path.join(ROOT, "node_modules", "hanzi-writer-data", glyph + ".json");
}
function canWrite(word) {
  return [...word.glyph].every((c) => existsSync(strokePath(c)));
}
function buildCatalog() {
  const groups = new Map();
  const words = store.words().map((w) => ({ ...w, writable: canWrite(w) }));
  for (const w of words) {
    if (!groups.has(w.topic))
      groups.set(w.topic, {
        id: "topic-" + Buffer.from(w.topic).toString("base64url"),
        title: w.topic,
        items: [],
      });
    groups.get(w.topic).items.push({ ...w, id: w.glyph });
  }
  const lessons = [
    ...starterLessons,
    ...Array.from(groups.values(), (g) => ({
      ...g,
      version: g.items.length,
      subtitle: g.items.length + " từ và cụm từ",
    })),
  ];
  return { words, lessons };
}
let catalog = buildCatalog();
function id() {
  return crypto.randomUUID();
}
function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}
function notFound(res) {
  send(res, 404, { error: "NOT_FOUND", message: "Không tìm thấy tài nguyên" });
}
async function body(req) {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4000000)
      fail(413, "TOO_LARGE", "Dữ liệu quá lớn. Hãy chia nhỏ tệp.");
  }
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("JSON không hợp lệ"), {
      status: 400,
      code: "INVALID_JSON",
    });
  }
}
function lesson(idValue) {
  return catalog.lessons.find((x) => x.id === idValue);
}
function validatePoints(points) {
  if (!Array.isArray(points) || points.length < 2)
    throw Object.assign(new Error("Nét viết cần ít nhất 2 điểm"), {
      status: 422,
      code: "INVALID_STROKE",
    });
  const normalized = points.map((p) => ({
    x: Math.max(0, Math.min(1, Number(p.x))),
    y: Math.max(0, Math.min(1, Number(p.y))),
    t: Number(p.t || 0),
    pressure: p.pressure == null ? null : Number(p.pressure),
  }));
  if (normalized.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    throw Object.assign(new Error("Điểm tọa độ không hợp lệ"), {
      status: 422,
      code: "INVALID_STROKE",
    });
  if (
    !normalized.some(
      (p, i) =>
        (i && p.x !== normalized[0].x) || (i && p.y !== normalized[0].y),
    )
  )
    throw Object.assign(new Error("Nét viết phải có hai điểm khác nhau"), {
      status: 422,
      code: "INVALID_STROKE",
    });
  return normalized;
}
async function staticFile(req, res) {
  const requested = new URL(req.url, `http://${HOST}`).pathname;
  const files = new Map([
    ["/", "index.html"],
    ["/index.html", "index.html"],
    ["/style.css", "style.css"],
    ["/app.js", "dist/app.js"],
    ["/mau-tu-vung.csv", "mau-tu-vung.csv"],
  ]);
  if (!files.has(requested)) return notFound(res);
  const file = path.join(ROOT, files.get(requested));
  try {
    const data = await readFile(file);
    const ext = path.extname(file);
    const type =
      ext === ".csv"
        ? "text/csv"
        : ext === ".html"
          ? "text/html"
          : ext === ".css"
            ? "text/css"
            : "application/javascript";
    res.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
    res.end(data);
  } catch {
    notFound(res);
  }
}
async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    return res.end();
  }
  const url = new URL(req.url, `http://${HOST}`);
  const parts = url.pathname.split("/").filter(Boolean);
  try {
    if (parts[0] !== "api") return staticFile(req, res);
    if (req.method === "GET" && parts[1] === "health")
      return send(res, 200, {
        ok: true,
        service: "hanzi-api",
        time: new Date().toISOString(),
      });
    if (req.method === "GET" && parts[1] === "lessons" && parts[2]) {
      const l = lesson(parts[2]);
      return l ? send(res, 200, { data: l }) : notFound(res);
    }
    if (req.method === "GET" && parts[1] === "lessons")
      return send(res, 200, { data: catalog.lessons });
    if (req.method === "GET" && parts[1] === "hanzi" && parts[2]) {
      const glyph = decodeURIComponent(parts[2]);
      if (!/^\p{Script=Han}$/u.test(glyph)) return notFound(res);
      try {
        const data = await readFile(strokePath(glyph), "utf8");
        return send(res, 200, { data: JSON.parse(data) });
      } catch {
        return send(res, 404, {
          error: "HANZI_DATA_NOT_FOUND",
          message: "Chưa có dữ liệu stroke cho chữ này",
        });
      }
    }
    if (
      req.method === "POST" &&
      parts[1] === "attempts" &&
      parts.length === 2
    ) {
      const input = await body(req);
      const l = lesson(input.lessonId || "lesson-01");
      if (!l) return notFound(res);
      const attempt = {
        id: id(),
        lessonId: l.id,
        lessonVersion: l.version,
        itemIds: l.items.filter((x) => x.writable !== false).map((x) => x.id),
        status: "active",
        currentItemId: l.items.find((x) => x.writable !== false)?.id,
        revision: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (!attempt.itemIds.length)
        fail(422, "NO_STROKES", "Chủ đề chưa có dữ liệu nét.");
      store.create(attempt);
      return send(res, 201, { data: store.get(attempt.id) });
    }
    if (req.method === "GET" && url.pathname === "/api/dictionary")
      return send(res, 200, { data: catalog.words });
    if (req.method === "POST" && url.pathname === "/api/dictionary/import") {
      const { csv, commit } = await body(req);
      const { words, skipped } = readCSV(csv, catalog.words);
      const missing = words.filter((w) => !canWrite(w)).length;
      if (commit === true && words.length) {
        store.importWords(words);
        catalog = buildCatalog();
      }
      return send(res, 200, {
        data: {
          count: words.length,
          skipped,
          missing,
          sample: words.slice(0, 5),
        },
      });
    }
    if (url.pathname === "/api/results") {
      if (req.method === "GET")
        return send(res, 200, { data: store.results() });
      if (req.method === "POST") {
        const { lessonId, mode, answers, strict } = await body(req);
        const l = lesson(lessonId);
        if (
          !l ||
          !["pinyin", "meaning"].includes(mode) ||
          !Array.isArray(answers) ||
          !answers.length ||
          answers.length > l.items.length
        )
          fail(422, "INVALID_QUIZ", "Bài kiểm tra không hợp lệ.");
        const byId = new Map(l.items.map((x) => [x.id, x]));
        let score = 0;
        for (const entry of answers) {
          const w = byId.get(entry?.id);
          if (!w || typeof entry.answer !== "string")
            fail(422, "INVALID_ANSWER", "Câu trả lời không hợp lệ.");
          byId.delete(entry.id);
          if (
            mode === "pinyin"
              ? matchesPinyin(entry.answer, w.pinyin, strict === true)
              : entry.answer === w.meaning
          )
            score++;
        }
        store.saveResult(l.id, mode, score, answers.length);
        return send(res, 201, { data: { score, total: answers.length } });
      }
    }
    if (req.method === "GET" && url.pathname === "/api/progress")
      return send(res, 200, { data: store.progress() });
    if (parts[1] === "attempts" && parts[2]) {
      if (req.method === "GET" && parts.length === 3) {
        const data = store.get(parts[2]);
        return data ? send(res, 200, { data }) : notFound(res);
      }
      if (parts.length !== 4) return notFound(res);
      const input = await body(req);
      const result = store.transaction(() =>
        mutate(parts[2], req.method + " " + parts[3], input),
      );
      return send(res, result.status, {
        data: store.get(parts[2]),
        idempotent: result.idempotent,
      });
    }
    return notFound(res);
  } catch (error) {
    send(res, error.status || 500, {
      error: error.code || "INTERNAL_ERROR",
      message: error.message || "Lỗi máy chủ",
    });
  }
}
function fail(status, code, message) {
  throw Object.assign(new Error(message), { status, code });
}
function mutate(id, action, input) {
  const a = store.get(id);
  if (!a) fail(404, "NOT_FOUND", "Không tìm thấy lượt luyện");
  if (a.status !== "active") fail(409, "READ_ONLY", "Lượt luyện đã kết thúc");
  const { itemId } = input;
  if (
    (action === "POST strokes" || itemId != null) &&
    !a.itemIds.includes(itemId)
  )
    fail(422, "INVALID_ITEM", "Mục không thuộc bài học");
  let status = a.status;
  switch (action) {
    case "POST strokes": {
      const points = validatePoints(input.points);
      const existing = a.strokes.find((s) => s.strokeId === input.strokeId);
      if (existing) {
        if (
          existing.itemId !== itemId ||
          JSON.stringify(existing.points) !== JSON.stringify(points)
        )
          fail(409, "CONFLICTING_STROKE", "Mã nét đã tồn tại");
        return { status: 200, idempotent: true };
      }
      const {
        score,
        correct,
        mistakes,
        strokeNumber,
        isBackwards,
        glyph,
        cellIndex,
      } = input;
      store.add(id, {
        strokeId: input.strokeId || crypto.randomUUID(),
        itemId,
        sequence: (a.strokes.at(-1)?.sequence ?? 0) + 1,
        points,
        createdAt: new Date().toISOString(),
        score,
        correct,
        mistakes,
        strokeNumber,
        isBackwards,
        glyph,
        cellIndex,
      });
      break;
    }
    case "POST undo": {
      const last = a.strokes.findLast((s) => s.itemId === itemId);
      if (!last) return { status: 200 };
      store.undo(id, last.strokeId);
      break;
    }
    case "DELETE strokes":
      store.clear(id, itemId ?? null);
      break;
    case "POST finish":
      status = input.allowEarly === true ? "ended_early" : "completed";
      break;
    default:
      fail(404, "NOT_FOUND", "Không tìm thấy thao tác");
  }
  store.update(id, status, itemId ?? a.currentItemId);
  return { status: action === "POST strokes" ? 201 : 200 };
}
const server = http.createServer(handler);
server.listen(PORT, HOST, () =>
  console.log(`Hanzi API running at http://${HOST}:${server.address().port}`),
);
