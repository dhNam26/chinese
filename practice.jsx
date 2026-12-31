import React, { useState, useRef, useEffect } from "react";
import HanziWriter from "hanzi-writer";
import { api, speak } from "./client.js";
import { stamp, attachInk } from "./ink.js";

const pens = { round: "Bút tròn", marker: "Bút dạ", brush: "Thư pháp" };
function PenTools({ settings, dark }) {
  const [{ pen, width }, set] = useState(settings.current);
  const group = useRef(null);
  function change(next) {
    settings.current = next;
    set(next);
    localStorage.setItem("hanzi-pen", next.pen);
    localStorage.setItem("hanzi-width", next.width);
  }
  useEffect(() => {
    for (const button of group.current.children) {
      const ctx = button.querySelector("canvas").getContext("2d");
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, 52, 24);
      for (let i = 0; i <= 36; i++)
        stamp(
          ctx,
          button.dataset.pen,
          8 + i,
          15 - i / 6,
          width * 0.55,
          Math.sin((Math.PI * i) / 36),
        );
    }
  }, [width, dark]);
  return (
    <div className="pen-tools">
      <div
        ref={group}
        role="group"
        aria-label="Kiểu bút"
        className="pen-options"
      >
        {Object.entries(pens).map(([key, label]) => (
          <button
            key={key}
            data-pen={key}
            aria-pressed={pen === key}
            onClick={() => change({ pen: key, width })}
          >
            <canvas width="104" height="48" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <label>
        Độ dày{" "}
        <input
          type="range"
          min="4"
          max="28"
          value={width}
          onChange={(e) => change({ pen, width: e.target.valueAsNumber })}
        />
        <output>{width} px</output>
      </label>
    </div>
  );
}
function colors(dark) {
  return dark
    ? { strokeColor: "#f0f7f6", outlineColor: "#526664" }
    : { strokeColor: "#17212b", outlineColor: "#d4d9d8" };
}
function Cell({
  glyph,
  index,
  dark,
  settings,
  controls,
  onCorrect,
  onMistake,
  notify,
}) {
  const target = useRef(null);
  useEffect(() => {
    const node = target.current;
    let disposed = false,
      count = 0,
      total = 0;
    const writer = HanziWriter.create(node, glyph, {
      width: 180,
      height: 180,
      padding: 18,
      showOutline: true,
      showCharacter: false,
      ...colors(dark),
      drawingWidth: 0,
      charDataLoader: async (char) => {
        const data = await api("hanzi/" + encodeURIComponent(char));
        total = data.strokes.length;
        return data;
      },
      onLoadCharDataError: () => notify("Không tải được chữ " + glyph),
    });
    function quiz() {
      if (disposed) return;
      if (total && count === total) {
        writer.cancelQuiz();
        writer.showCharacter();
        return;
      }
      writer.quiz({
        quizStartStrokeNum: count,
        showHintAfterMisses: 2,
        acceptBackwardsStrokes: false,
        highlightOnComplete: true,
        onMistake: (data) => onMistake(data.strokeNum),
        onCorrectStroke: (data) => {
          count = data.strokeNum + 1;
          onCorrect(index, glyph, data, count === total);
        },
        onComplete: () => notify("Hoàn thành " + glyph),
      });
    }
    const detach = attachInk(node, settings);
    controls.current[index] = {
      guide: () =>
        writer.animateCharacter({
          onComplete: (r) => {
            if (!r.canceled) quiz();
          },
        }),
      reset: (n) => {
        count = n;
        quiz();
      },
      writer,
    };
    quiz();
    return () => {
      disposed = true;
      writer.cancelQuiz();
      detach();
      node.replaceChildren();
      delete controls.current[index];
    };
  }, [glyph, index]);
  useEffect(() => {
    for (const [key, value] of Object.entries(colors(dark)))
      controls.current[index].writer.updateColor(key, value, { duration: 0 });
  }, [dark]);
  return (
    <div className="writer-cell">
      <div className="writer-target" ref={target} data-glyph={glyph} />
    </div>
  );
}
export function Practice({ items, attempt, dark, notify, back, finish }) {
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const controls = useRef([]);
  const settings = useRef({
    pen: Object.hasOwn(pens, localStorage.getItem("hanzi-pen"))
      ? localStorage.getItem("hanzi-pen")
      : "brush",
    width: Math.min(
      28,
      Math.max(4, Number(localStorage.getItem("hanzi-width")) || 14),
    ),
  });
  const pending = useRef(Promise.resolve());
  const history = useRef([]);
  const mistakes = useRef(0);
  const [stats, setStats] = useState({ count: 0, errors: 0, done: 0 });
  const item = items[index],
    glyphs = [...item.glyph],
    last = index === items.length - 1;
  function refresh() {
    setStats({
      count: history.current.length,
      errors: mistakes.current,
      done: history.current.filter((s) => s.complete).length,
    });
  }
  function save(action, data, method = "POST") {
    if (!attempt) return Promise.resolve(true);
    setSaving(true);
    const job = pending.current.then(() =>
      api("attempts/" + attempt.id + "/" + action, method, data),
    );
    pending.current = job;
    return job
      .then(
        () => true,
        (e) => {
          setFailed(true);
          notify("Không lưu được. " + e.message);
          return false;
        },
      )
      .finally(() => {
        if (job === pending.current) setSaving(false);
      });
  }
  function correct(cellIndex, glyph, data, complete) {
    history.current.push({ cellIndex, complete });
    refresh();
    save("strokes", {
      strokeId: crypto.randomUUID(),
      itemId: item.id,
      cellIndex,
      glyph,
      strokeNumber: data.strokeNum,
      points: data.drawnPath.points.map((p) => ({
        x: p.x / 1024,
        y: (900 - p.y) / 1024,
        t: 0,
      })),
      score: Math.max(0, 100 - mistakes.current * 10),
      correct: true,
      mistakes: data.mistakesOnStroke,
      isBackwards: data.isBackwards,
    });
  }
  function mistake(n) {
    mistakes.current++;
    refresh();
    notify("Chưa đúng nét " + (n + 1) + ". Hãy thử lại.");
  }
  function reset() {
    history.current = [];
    mistakes.current = 0;
    refresh();
  }
  function clear() {
    reset();
    controls.current.forEach((c) => c.reset(0));
    save("strokes", { itemId: item.id }, "DELETE");
  }
  function undo() {
    const s = history.current.pop();
    if (!s) return;
    controls.current[s.cellIndex].reset(
      history.current.filter((t) => t.cellIndex === s.cellIndex).length,
    );
    refresh();
    save("undo", { itemId: item.id });
  }
  async function next() {
    if (last) {
      if (await save("finish", { allowEarly: false })) finish();
    } else {
      reset();
      setIndex(index + 1);
      window.scrollTo(0, 0);
    }
  }
  return (
    <section className="page practice-page">
      <div className="practice-head">
        <div>
          <button className="back-btn" onClick={back}>
            ← {attempt ? "Tất cả bài học" : "Từ điển"}
          </button>
          <h1>
            {glyphs.length > 1 ? "Cụm từ: " : "Luyện viết: "}
            {item.glyph}
          </h1>
          <p>
            {attempt ? index + 1 + " / " + items.length : item.topic} · Hanzi
            Writer · chấm thứ tự và hướng nét
          </p>
        </div>
        {attempt && items.length <= 5 && (
          <div className="stepper">
            {items.map((x, i) => (
              <span key={x.id} className={i <= index ? "active" : ""} />
            ))}
          </div>
        )}
      </div>
      <div className="practice-content">
        <div className="writing-area">
          <div className="item-meta">
            <span className="hanzi-large">{item.glyph}</span>
            <div>
              <div className="pinyin">{item.pinyin}</div>
              <div className="meaning">{item.meaning}</div>
            </div>
            <button
              className="tool-btn"
              aria-label="Nghe"
              onClick={() => speak(item.glyph)}
            >
              🔊
            </button>
          </div>
          <PenTools settings={settings} dark={dark} />
          <div className="writer-grid" key={item.glyph}>
            {glyphs.map((glyph, i) => (
              <Cell
                key={i}
                glyph={glyph}
                index={i}
                dark={dark}
                settings={settings}
                controls={controls}
                onCorrect={correct}
                onMistake={mistake}
                notify={notify}
              />
            ))}
          </div>
          <p className="canvas-note">
            Kéo chuột, ngón tay hoặc bút cảm ứng theo nét mẫu.
          </p>
          <div className="toolbar">
            <button
              className="tool-btn"
              data-guide
              onClick={() => controls.current.forEach((c) => c.guide())}
            >
              ◉ Xem thứ tự nét
            </button>
            <button className="tool-btn" data-clear onClick={clear}>
              ↺ Xóa nét
            </button>
            <button
              className="tool-btn"
              data-undo
              disabled={!stats.count}
              onClick={undo}
            >
              ⌫ Hoàn tác
            </button>
          </div>
          <div className="next-row">
            <small id="scoreText" role="status">
              {failed
                ? "Lỗi lưu. Hãy mở lại bài học."
                : saving
                  ? "Đang lưu…"
                  : stats.count || stats.errors
                    ? "Điểm hiện tại: " +
                      Math.max(0, 100 - stats.errors * 10) +
                      "/100 · " +
                      stats.errors +
                      " lỗi"
                    : "Chưa có điểm"}
            </small>
            {attempt ? (
              <button
                className="primary-btn"
                disabled={failed || saving || stats.done !== glyphs.length}
                onClick={next}
              >
                {last ? "Hoàn thành bài" : "Bài tiếp theo"} →
              </button>
            ) : (
              <button className="primary-btn" onClick={back}>
                Tra từ khác →
              </button>
            )}
          </div>
        </div>
        <aside className="side-card">
          <h3>Chấm nét tự động</h3>
          <ul className="stroke-list">
            {["Thứ tự nét", "Hướng nét", "Điểm đầu/cuối", "Độ gần nét mẫu"].map(
              (t, i) => (
                <li key={t}>
                  <b>{i + 1}</b>
                  {t}
                </li>
              ),
            )}
          </ul>
          <div className="tip">
            <strong>
              {stats.done} / {glyphs.length} chữ hoàn thành
            </strong>
            {attempt
              ? "Viết đủ các nét của từng chữ để tiếp tục."
              : "Luyện tự do, không tính vào tiến độ bài học."}
          </div>
        </aside>
      </div>
    </section>
  );
}
