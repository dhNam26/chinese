import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { dictionary } from "./dictionary.js";

export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "hanzi.sqlite"));
  db.exec(`PRAGMA foreign_keys=ON;
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS attempts (
 id TEXT PRIMARY KEY, lessonId TEXT NOT NULL, lessonVersion INTEGER NOT NULL,
 itemIds TEXT NOT NULL, status TEXT NOT NULL, currentItemId TEXT,
 revision INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS strokes (
 attemptId TEXT REFERENCES attempts(id), strokeId TEXT NOT NULL, itemId TEXT NOT NULL,
 sequence INTEGER NOT NULL, points TEXT NOT NULL, createdAt TEXT NOT NULL,
 metadata TEXT NOT NULL, PRIMARY KEY(attemptId,strokeId));
 CREATE TABLE IF NOT EXISTS words (
 glyph TEXT PRIMARY KEY,pinyin TEXT NOT NULL,meaning TEXT NOT NULL,topic TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS quiz_results (
 id INTEGER PRIMARY KEY, lessonId TEXT NOT NULL, mode TEXT NOT NULL, score INTEGER NOT NULL,
 total INTEGER NOT NULL, createdAt TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY);`);
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const insertAttempt = db.prepare(
    "INSERT INTO attempts VALUES(?,?,?,?,?,?,?,?,?)",
  );
  function create(a) {
    insertAttempt.run(
      a.id,
      a.lessonId,
      a.lessonVersion,
      JSON.stringify(a.itemIds),
      a.status,
      a.currentItemId,
      a.revision,
      a.createdAt,
      a.updatedAt,
    );
  }
  const insertStroke = db.prepare("INSERT INTO strokes VALUES(?,?,?,?,?,?,?)");
  function add(
    id,
    { strokeId, itemId, sequence, points, createdAt, ...metadata },
  ) {
    insertStroke.run(
      id,
      strokeId,
      itemId,
      sequence,
      JSON.stringify(points),
      createdAt,
      JSON.stringify(metadata),
    );
  }
  transaction(() => {
    if (!db.prepare("SELECT 1 FROM migrations WHERE name='json-v1'").get()) {
      const path = join(dir, "database.json");
      if (existsSync(path)) {
        const legacy = JSON.parse(
          readFileSync(path, "utf8").replace(/^\uFEFF/, ""),
        );
        for (const a of Object.values(legacy.attempts)) create(a);
        for (const [id, list] of Object.entries(legacy.strokes))
          for (const s of list) add(id, s);
      }
      db.exec("INSERT INTO migrations VALUES('json-v1')");
    }
    const seed = db.prepare("INSERT OR IGNORE INTO words VALUES(?,?,?,?)");
    for (const w of dictionary) seed.run(w.glyph, w.pinyin, w.meaning, w.topic);
  });
  function get(id) {
    const a = db.prepare("SELECT * FROM attempts WHERE id=?").get(id);
    if (!a) return null;
    a.itemIds = JSON.parse(a.itemIds);
    a.strokes = db
      .prepare(
        "SELECT strokeId,itemId,sequence,points,createdAt,metadata FROM strokes WHERE attemptId=? ORDER BY sequence,rowid",
      )
      .all(id)
      .map(({ points, metadata, ...s }) => ({
        ...s,
        points: JSON.parse(points),
        ...JSON.parse(metadata),
      }));
    a.progress = a.itemIds.map((itemId) => {
      const strokeCount = a.strokes.filter((s) => s.itemId === itemId).length;
      return { itemId, strokeCount, complete: strokeCount > 0 };
    });
    return a;
  }
  return {
    transaction,
    create,
    add,
    get,
    words: () => db.prepare("SELECT * FROM words ORDER BY rowid").all(),
    importWords(words) {
      transaction(() => {
        const insert = db.prepare("INSERT INTO words VALUES(?,?,?,?)");
        for (const w of words)
          insert.run(w.glyph, w.pinyin, w.meaning, w.topic);
      });
    },
    saveResult(lessonId, mode, score, total) {
      db.prepare(
        "INSERT INTO quiz_results(lessonId,mode,score,total,createdAt) VALUES(?,?,?,?,?)",
      ).run(lessonId, mode, score, total, new Date().toISOString());
    },
    results: () =>
      db
        .prepare(
          "SELECT * FROM quiz_results WHERE id IN (SELECT MAX(id) FROM quiz_results GROUP BY lessonId,mode)",
        )
        .all(),
    progress: () =>
      db
        .prepare(
          "SELECT lessonId,count(*) AS sessions,max(lessonVersion) AS version,max(updatedAt) AS lastCompleted FROM attempts WHERE status='completed' GROUP BY lessonId",
        )
        .all(),
    update(id, status, itemId) {
      db.prepare(
        "UPDATE attempts SET status=?,currentItemId=?,revision=revision+1,updatedAt=? WHERE id=?",
      ).run(status, itemId, new Date().toISOString(), id);
    },
    undo(id, strokeId) {
      db.prepare("DELETE FROM strokes WHERE attemptId=? AND strokeId=?").run(
        id,
        strokeId,
      );
    },
    clear(id, itemId) {
      db.prepare(
        "DELETE FROM strokes WHERE attemptId=? AND (? IS NULL OR itemId=?)",
      ).run(id, itemId, itemId);
    },
  };
}
