import assert from "node:assert/strict";
import { spawn } from "node:child_process";

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { matchesPinyin } from "./pinyin.js";
import { readCSV } from "./imports.js";
import { readFileSync } from "node:fs";
for (const [answer, target] of [
  ["ni3hao3", "nǐ hǎo"],
  ["NV3 er2", "nǚ'ér"],
  ["xie4xie5", "xièxie"],
  ["liu2 shui3", "liú shuǐ"],
  ["lü4", "lǜ"],
]) {
  assert(matchesPinyin(answer, target, true));
}
assert(matchesPinyin("ni hao", "nǐ hǎo"));
assert(!matchesPinyin("ni hao", "nǐ hǎo", true));
assert(!matchesPinyin("ni2 hao3", "nǐ hǎo"));
for (const sep of [",", ";", "\t"]) {
  const csv =
    ["Chủ đề", "Chữ Hán", "Phiên âm", "Nghĩa"].join(sep) +
    "\r\n" +
    ["Địa điểm", "公园", "gong1yuan2", '"công viên, vườn hoa"'].join(sep);
  assert.deepEqual(readCSV(csv, []).words[0], {
    topic: "Địa điểm",
    glyph: "公园",
    pinyin: "gōngyuán",
    meaning: "công viên, vườn hoa",
  });
}
const dir = mkdtempSync(join(tmpdir(), "hanzi-test-"));
const old = {
  id: "legacy",
  lessonId: "lesson-01",
  lessonVersion: 1,
  itemIds: ["shi", "bu"],
  currentItemId: "shi",
  status: "active",
  revision: 1,
  createdAt: "2025",
  updatedAt: "2025",
};
writeFileSync(
  join(dir, "database.json"),
  JSON.stringify({
    attempts: { legacy: old },
    strokes: {
      legacy: [
        {
          strokeId: "old",
          itemId: "shi",
          sequence: 1,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
          createdAt: "2025",
        },
      ],
    },
  }),
);
let server, base;
async function start() {
  server = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1", HANZI_DATA_DIR: dir },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await once(server.stdout, "data", {
    signal: AbortSignal.timeout(8000),
  });
  base = line.toString().trim().split(" ").at(-1);
}
async function stop() {
  if (server && server.exitCode === null && !server.killed) {
    const exit = once(server, "exit");
    server.kill();
    await exit;
  }
}
async function request(path, options) {
  const response = await fetch(base + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  return { status: response.status, body: await response.json() };
}
try {
  await start();
  assert.equal((await request("/api/dictionary")).body.data.length, 200);
  const lessons = (await request("/api/lessons")).body.data;
  assert.equal(lessons.length, 12);
  assert(
    lessons
      .slice(2)
      .every(
        (l) =>
          l.items.length === 20 &&
          l.items.every((w) => w.topic === l.title && w.writable),
      ),
  );
  const post = (path, data) =>
    request(path, { method: "POST", body: JSON.stringify(data) });
  const csv =
    readFileSync("mau-tu-vung.csv", "utf8") + "\n你好,ni3 hao3,chào,Địa điểm";
  const upload = (text, commit) =>
    post("/api/dictionary/import", { csv: text, commit });
  assert.equal((await upload(csv, false)).body.data.count, 3);
  assert.equal((await upload(csv + "\n坏,,sai,Địa điểm", true)).status, 422);
  assert.equal((await request("/api/dictionary")).body.data.length, 200);
  assert.equal((await upload(csv, true)).body.data.skipped, 1);
  assert.equal((await upload(csv, true)).body.data.count, 0);
  const added = (await request("/api/lessons")).body.data.at(-1);
  assert.equal(added.title, "Địa điểm");
  assert.equal(added.items.length, 3);
  assert.equal((await request("/api/hanzi/图")).status, 200);
  for (const [mode, answer] of [
    ["meaning", "thư viện"],
    ["pinyin", "tu2 shu1 guan3"],
  ]) {
    const result = await post("/api/results", {
      lessonId: added.id,
      mode,
      answers: [
        { id: "图书馆", answer },
        { id: "公园", answer: "sai" },
      ],
    });
    assert.deepEqual(result.body.data, { score: 1, total: 2 });
  }
  assert.equal(
    (await request("/api/attempts/legacy")).body.data.strokes.length,
    1,
  );
  for (const path of [
    "/data/database.json",
    "/data/hanzi.sqlite",
    "/server.js",
  ])
    assert.equal((await request(path)).status, 404);
  assert.equal((await request("/api/health")).status, 200);
  assert.equal(
    (await request("/api/lessons/lesson-01")).body.data.id,
    "lesson-01",
  );
  const created = await request("/api/attempts", {
    method: "POST",
    body: JSON.stringify({ lessonId: "lesson-01" }),
  });
  assert.equal(created.status, 201);
  const attemptId = created.body.data.id;
  const points = [
    { x: -0.2, y: 0.2, t: 0 },
    { x: 0.8, y: 1.2, t: 100 },
  ];
  const stroke = await request(`/api/attempts/${attemptId}/strokes`, {
    method: "POST",
    body: JSON.stringify({ strokeId: "fixed-stroke", itemId: "shi", points }),
  });
  assert.equal(stroke.status, 201);
  assert.deepEqual(
    stroke.body.data.strokes[0].points.map(({ x, y }) => [x, y]),
    [
      [0, 0.2],
      [0.8, 1],
    ],
  );
  const duplicate = await request(`/api/attempts/${attemptId}/strokes`, {
    method: "POST",
    body: JSON.stringify({ strokeId: "fixed-stroke", itemId: "shi", points }),
  });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.idempotent, true);
  assert.equal(
    (
      await request(`/api/attempts/${attemptId}/undo`, {
        method: "POST",
        body: JSON.stringify({ itemId: "shi" }),
      })
    ).body.data.strokes.length,
    0,
  );
  await request(`/api/attempts/${attemptId}/strokes`, {
    method: "POST",
    body: JSON.stringify({ strokeId: "finish-stroke", itemId: "shi", points }),
  });
  const finished = await request(`/api/attempts/${attemptId}/finish`, {
    method: "POST",
    body: JSON.stringify({ allowEarly: false }),
  });
  assert.equal(finished.body.data.status, "completed");
  assert.equal(
    (
      await request(`/api/attempts/${attemptId}/strokes`, {
        method: "POST",
        body: JSON.stringify({ strokeId: "blocked", itemId: "shi", points }),
      })
    ).status,
    409,
  );
  await stop();
  await start();
  assert.equal((await request("/api/dictionary")).body.data.length, 203);
  assert.equal((await request("/api/results")).body.data.length, 2);
  assert.equal(
    (await request("/api/lessons/" + added.id)).body.data.items.length,
    3,
  );
  assert.equal(
    (await request("/api/attempts/legacy")).body.data.strokes.length,
    1,
  );
  assert.deepEqual(
    (await request("/api/attempts/" + attemptId)).body.data,
    finished.body.data,
  );
  assert.equal((await request("/api/progress")).body.data[0].sessions, 1);
  assert.equal(
    (
      await request("/api/attempts/legacy/strokes", {
        method: "DELETE",
        body: JSON.stringify({ itemId: "shi" }),
      })
    ).body.data.strokes.length,
    0,
  );
  console.log("API lifecycle, SQLite migration and restart tests passed");
} finally {
  await stop();
  rmSync(dir, { recursive: true, force: true });
}
