import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Practice } from "./practice.jsx";

import { api, speak } from "./client.js";
const tabs = { home: "Bài học", dictionary: "Từ điển", progress: "Tiến độ" };
import { Quiz } from "./quiz.jsx";
import { Importer } from "./importer.jsx";
function App() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  const [page, setPage] = useState("home");
  const [session, setSession] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [filter, setFilter] = useState({ query: "", topic: "" });
  const position = useRef(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(""), 2600);
      return () => clearTimeout(t);
    }
  }, [message]);
  async function load() {
    setError("");
    try {
      const [lessons, words, history, results] = await Promise.all(
        ["lessons", "dictionary", "progress", "results"].map((p) => api(p)),
      );
      const legacy = JSON.parse(
        localStorage.getItem("hanzi-completed") || "{}",
      );
      const cards = lessons.map((l, index) => {
        const sessions =
          history.find((h) => h.lessonId === l.id)?.sessions || 0;
        const done = l.items.map((_, i) =>
          Boolean(
            (sessions &&
              (!l.id.startsWith("topic-") ||
                history.find((h) => h.lessonId === l.id)?.version >=
                  l.version)) ||
            (index < 2 && legacy[index * 2 + i]),
          ),
        );
        return {
          ...l,
          done,
          results: results.filter((r) => r.lessonId === l.id),
          writable: l.items.filter((w) => w.writable !== false),
          sessions,
          progress: Math.round(
            (done.filter(Boolean).length * 100) / l.items.length,
          ),
          chars: l.items
            .slice(0, 4)
            .map((x) => x.glyph)
            .join(" · "),
        };
      });
      setCatalog({ cards, words });
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("hanzi-theme", theme);
    setDark(!dark);
  }
  function go(dest) {
    setSession(null);
    setPage(dest);
    window.scrollTo(0, 0);
  }
  async function study(l, mode) {
    if (mode !== "writing") {
      setSession({ lesson: l, mode });
      window.scrollTo(0, 0);
      return;
    }
    setBusy(true);
    try {
      const attempt = await api("attempts", "POST", { lessonId: l.id });
      setSession({ items: l.writable, attempt });
      window.scrollTo(0, 0);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  function lookup(word) {
    position.current = window.scrollY;
    setSession({ items: [word] });
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!session && page === "dictionary") {
      window.scrollTo(0, position.current);
      position.current = 0;
    }
  }, [session, page]);
  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => go("home")}>
          <span className="brand-mark">汉</span>
          <span>
            Hanzi<span className="brand-dot">·</span>
          </span>
        </button>
        <nav className="main-nav" aria-label="Điều hướng">
          {Object.entries(tabs).map(([id, label]) => (
            <button
              key={id}
              data-action={id}
              className={"nav-link " + (page === id ? "active" : "")}
              disabled={busy}
              onClick={() => go(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <button
            id="theme"
            aria-label="Chế độ tối"
            aria-pressed={dark}
            title={dark ? "Chế độ sáng" : "Chế độ tối"}
            onClick={toggle}
          >
            {dark ? "☀" : "☾"}
          </button>
          <div className="avatar">N</div>
        </div>
      </header>
      <main id="app">
        {error ? (
          <section className="page" role="alert">
            {error}{" "}
            <button className="tool-btn" onClick={load}>
              Thử lại
            </button>
          </section>
        ) : !catalog ? (
          <section className="page">Đang tải…</section>
        ) : session?.mode ? (
          <Quiz
            {...session}
            words={catalog.words}
            back={() => go("home")}
            refresh={load}
          />
        ) : session ? (
          <Practice
            key={session.attempt?.id || session.items[0].glyph}
            {...session}
            dark={dark}
            notify={setMessage}
            back={() => go(page)}
            finish={() => {
              go("progress");
              load();
            }}
          />
        ) : page === "dictionary" ? (
          <Dictionary
            words={catalog.words}
            filter={filter}
            setFilter={setFilter}
            lookup={lookup}
            refresh={async () => {
              setFilter({ query: "", topic: "" });
              await load();
            }}
          />
        ) : page === "progress" ? (
          <Progress cards={catalog.cards} />
        ) : (
          <Home cards={catalog.cards} study={study} busy={busy} />
        )}
      </main>
      <div
        id="toast"
        role="status"
        className={"toast " + (message ? "show" : "")}
      >
        {message}
      </div>
    </div>
  );
}
function Home({ cards, study, busy }) {
  return (
    <section className="page">
      <div className="hero">
        <div>
          <div className="eyebrow">Không gian luyện chữ</div>
          <h1>Học chậm, nhớ lâu.</h1>
          <p>Luyện viết, gõ pinyin và kiểm tra nghĩa theo chủ đề.</p>
        </div>
        <div className="hero-art">
          <span>學</span>
          <span>一</span>
        </div>
      </div>
      <div className="section-label">
        <h2>Lộ trình của bạn</h2>
        <span>{cards.length} bài học khả dụng</span>
      </div>
      <div className="lesson-grid">
        {cards.map((l, i) => (
          <article className="lesson-card" key={l.id}>
            <div className="card-top">
              <span className="lesson-number">
                BÀI {String(i + 1).padStart(2, "0")}
              </span>
              <span className="status">{l.items.length} từ</span>
            </div>
            <h3>{l.title}</h3>
            <p>
              {l.chars}
              {l.items.length > 4 ? " …" : ""}
            </p>
            {l.writable.length !== l.items.length && (
              <p>{l.writable.length} từ có mẫu nét</p>
            )}
            <Scores card={l} />
            <div className="lesson-modes">
              <button
                disabled={busy || !l.writable.length}
                className="primary-btn"
                data-lesson={String(i + 1).padStart(2, "0")}
                onClick={() => study(l, "writing")}
              >
                Luyện viết
              </button>
              <button
                disabled={busy}
                className="tool-btn"
                onClick={() => study(l, "pinyin")}
              >
                Gõ pinyin
              </button>
              <button
                disabled={busy}
                className="tool-btn"
                onClick={() => study(l, "meaning")}
              >
                Kiểm tra từ
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
function Scores({ card }) {
  return (
    <div className="mode-scores">
      {card.sessions > 0 && <span>Viết · {card.sessions} lượt</span>}
      {card.results.map((r) => (
        <span key={r.mode}>
          {r.mode === "pinyin" ? "Pinyin" : "Nghĩa"} · {r.score}/{r.total}
        </span>
      ))}
    </div>
  );
}
function Progress({ cards }) {
  return (
    <section className="page summary">
      <div className="eyebrow">Báo cáo học tập</div>
      <h1>Tiến độ của bạn</h1>
      {cards.map((l) => (
        <div className="summary-card" key={l.id}>
          <div className="summary-card-header">
            <div>
              <h3>{l.title}</h3>
              <Scores card={l} />
            </div>
            <span className="result-badge">Viết · {l.progress}%</span>
          </div>
          <div className="summary-chars">
            {l.items.map((x, i) => (
              <div
                key={x.id}
                className={"summary-char " + (l.done[i] ? "done" : "")}
              >
                {x.glyph}
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
function fold(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[\s'’]+/g, "");
}
function Dictionary({ words, filter, setFilter, lookup, refresh }) {
  const { query, topic } = filter,
    key = fold(query);
  const results = words
    .filter((w) => !topic || w.topic === topic)
    .map((w) => {
      const fields = [
        w.glyph,
        fold(w.pinyin),
        ...w.meaning.split(",").map(fold),
      ];
      return {
        w,
        rank: Math.min(
          ...fields.map((f) =>
            f === key ? 0 : f.startsWith(key) ? 1 : f.includes(key) ? 2 : 3,
          ),
        ),
      };
    })
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank);
  return (
    <section className="page dictionary">
      <div className="eyebrow">Tiếng Trung · Tiếng Việt</div>
      <h1>Từ điển</h1>
      <Importer refresh={refresh} />
      <div className="filters">
        <input
          type="search"
          aria-label="Tìm từ"
          placeholder="Chữ Hán, pinyin hoặc nghĩa tiếng Việt"
          value={query}
          onChange={(e) => setFilter({ ...filter, query: e.target.value })}
        />
        <select
          aria-label="Chủ đề"
          value={topic}
          onChange={(e) => setFilter({ ...filter, topic: e.target.value })}
        >
          <option value="">Tất cả chủ đề</option>
          {[...new Set(words.map((w) => w.topic))].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <p className="count" role="status">
        {results.length
          ? results.length + " / " + words.length + " từ và cụm từ"
          : "Không tìm thấy từ. Thử từ khóa khác hoặc chọn tất cả chủ đề."}
      </p>
      <div className="words">
        {results.map(({ w }) => (
          <article className="word" key={w.glyph}>
            <button
              className="lookup"
              disabled={!w.writable}
              onClick={() => lookup(w)}
            >
              <strong lang="zh-Hans">{w.glyph}</strong>
              <span>
                <b>{w.pinyin}</b>
                {w.meaning}
              </span>
              <small>{w.writable ? "Luyện viết →" : "Chưa có mẫu nét"}</small>
            </button>
            <button
              className="tool-btn"
              aria-label={"Nghe " + w.glyph}
              onClick={() => speak(w.glyph)}
            >
              🔊
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);
