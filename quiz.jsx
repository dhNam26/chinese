import React, { useState, useRef } from "react";
import { api, speak } from "./client.js";
import { matchesPinyin } from "./pinyin.js";

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function questions(lesson, words) {
  const pool = [...new Set(lesson.items.map((w) => w.meaning))];
  const choices =
    pool.length >= 4
      ? pool
      : [...new Set([...pool, ...words.map((w) => w.meaning)])];
  return shuffle(lesson.items).map((w) => ({
    ...w,
    choices: shuffle([
      w.meaning,
      ...shuffle(choices.filter((x) => x !== w.meaning)).slice(0, 3),
    ]),
  }));
}
export function Quiz({ lesson, mode, words, back, refresh }) {
  const typing = mode === "pinyin";
  const [deck, setDeck] = useState(() => questions(lesson, words));
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [input, setInput] = useState("");
  const [strict, setStrict] = useState(false);
  const [end, setEnd] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const w = deck[index],
    response = answers[index];
  const missed = answers.filter((a) => !a.ok);
  const score = answers.length - missed.length;
  function check(value) {
    if (response || !value.trim()) return;
    const ok = typing
      ? matchesPinyin(value, w.pinyin, strict)
      : value === w.meaning;
    setAnswers([...answers, { id: w.id, answer: value.trim(), ok }]);
  }
  async function next() {
    if (!response || lock.current) return;
    if (index + 1 < deck.length) {
      setIndex(index + 1);
      setInput("");
      return;
    }
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      await api("results", "POST", {
        lessonId: lesson.id,
        mode,
        strict,
        answers,
      });
      setEnd(true);
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }
  function restart(onlyMistakes) {
    const wrong = new Set(missed.map((a) => a.id));
    setDeck(
      questions(lesson, words).filter((q) => !onlyMistakes || wrong.has(q.id)),
    );
    setInput("");
    setAnswers([]);
    setIndex(0);
    setEnd(false);
  }
  return (
    <section className="page quiz">
      <button className="back-btn" onClick={back}>
        ← Tất cả bài học
      </button>
      <h1>{lesson.title}</h1>
      <div className="quiz-meta">
        <b>{typing ? "Gõ pinyin" : "Kiểm tra nghĩa"}</b>
        <span>
          {end ? "Kết quả" : "Câu " + (index + 1) + " / " + deck.length}
        </span>
      </div>
      <progress max={deck.length} value={answers.length} />
      {end ? (
        <div className="writing-area">
          <div className="eyebrow">Đã lưu kết quả</div>
          <h2>
            Đúng {score} / {deck.length} câu
          </h2>
          {missed.length > 0 && (
            <>
              <h3>Từ cần ôn</h3>
              {deck.map(
                (q, i) =>
                  !answers[i].ok && (
                    <div className="review-word" key={q.id}>
                      <strong>{q.glyph}</strong> {q.pinyin} · {q.meaning}
                      <small>Bạn trả lời “{answers[i].answer}”</small>
                    </div>
                  ),
              )}
            </>
          )}
          <div className="quiz-actions">
            {missed.length > 0 && (
              <button className="primary-btn" onClick={() => restart(true)}>
                Ôn {missed.length} từ sai
              </button>
            )}
            <button className="tool-btn" onClick={() => restart(false)}>
              Làm lại cả bài
            </button>
            <button className="tool-btn" onClick={back}>
              Chọn bài khác
            </button>
          </div>
        </div>
      ) : (
        <div className="writing-area">
          <div className="prompt">
            <strong lang="zh-Hans">{w.glyph}</strong>
            {typing && <span>{w.meaning}</span>}
          </div>
          {typing ? (
            <form
              key={index}
              onSubmit={(e) => {
                e.preventDefault();
                response ? next() : check(input);
              }}
            >
              <label htmlFor="pinyin">Gõ pinyin của từ trên</label>
              <input
                id="pinyin"
                autoFocus
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                readOnly={!!response}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  strict
                    ? "nǐ hǎo hoặc ni3 hao3"
                    : "ni hao, nǐ hǎo hoặc ni3 hao3"
                }
              />
              <label className="tone-setting">
                <input
                  type="checkbox"
                  checked={strict}
                  disabled={answers.length > 0}
                  onChange={(e) => setStrict(e.target.checked)}
                />{" "}
                Bắt buộc đúng thanh điệu
              </label>
              <small>
                Gõ v thay cho ü.{" "}
                {strict
                  ? "Thanh nhẹ dùng 5 hoặc bỏ số."
                  : "Có thể bỏ hết dấu. Nếu nhập dấu hoặc số, cần đúng thanh."}
              </small>
              {!response && (
                <button disabled={!input.trim()} className="primary-btn">
                  Kiểm tra
                </button>
              )}
            </form>
          ) : (
            <>
              <p>Chọn nghĩa tiếng Việt</p>
              <div className="choices">
                {w.choices.map((choice, i) => (
                  <button
                    key={choice}
                    disabled={!!response}
                    className={
                      response
                        ? choice === w.meaning
                          ? "correct"
                          : choice === response.answer
                            ? "incorrect"
                            : ""
                        : ""
                    }
                    onClick={() => check(choice)}
                  >
                    <b>{"ABCD"[i]}</b>
                    {choice}
                  </button>
                ))}
              </div>
            </>
          )}
          {response && (
            <div
              className={"feedback " + (response.ok ? "correct" : "incorrect")}
              role="status"
            >
              <strong>{response.ok ? "Chính xác" : "Chưa đúng"}</strong>
              <p>
                {w.glyph} · {w.pinyin} · {w.meaning}
              </p>
              <div className="quiz-actions">
                <button className="tool-btn" onClick={() => speak(w.glyph)}>
                  Nghe phát âm
                </button>
                <button
                  className="primary-btn"
                  disabled={saving}
                  onClick={next}
                >
                  {saving
                    ? "Đang lưu…"
                    : index === deck.length - 1
                      ? "Xem kết quả"
                      : "Câu tiếp theo →"}
                </button>
              </div>
            </div>
          )}
          {error && <p role="alert">{error} Hãy thử lưu lại.</p>}
        </div>
      )}
    </section>
  );
}
