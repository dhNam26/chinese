export function stamp(ctx, type, x, y, width, force) {
  const radius = width / 2;
  ctx.fillStyle =
    document.documentElement.dataset.theme === "dark" ? "#60e5cb" : "#167d73";
  ctx.beginPath();
  if (type === "marker")
    ctx.ellipse(x, y, radius, radius * 0.42, -Math.PI / 3, 0, Math.PI * 2);
  else
    ctx.arc(
      x,
      y,
      radius * (type === "brush" ? 0.12 + 0.88 * force : 1),
      0,
      Math.PI * 2,
    );
  ctx.fill();
}

// Only paint live ink here. Hanzi Writer owns the quiz and commits accepted strokes.
export function attachInk(target, settings) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  target.after(canvas);
  const ctx = canvas.getContext("2d");
  const events = new AbortController();
  let last;
  target.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0 || last) return;
      const rect = target.getBoundingClientRect();
      canvas.width = Math.round(rect.width * devicePixelRatio);
      canvas.height = Math.round(rect.height * devicePixelRatio);
      ctx.scale(canvas.width / rect.width, canvas.height / rect.height);
      target.querySelector("svg").setPointerCapture(event.pointerId);
      last = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        force: 0.25,
        left: rect.left,
        top: rect.top,
        type: settings.current.pen,
        width: settings.current.width,
      };
    },
    { signal: events.signal },
  );
  target.addEventListener(
    "pointermove",
    (event) => {
      if (last?.id !== event.pointerId) return;
      const dx = event.clientX - last.x,
        dy = event.clientY - last.y;
      const distance = Math.hypot(dx, dy);
      const speed = distance / Math.max(1, event.timeStamp - last.time);
      const pressure =
        event.pointerType === "pen"
          ? Math.sqrt(event.pressure)
          : 1 / (1 + speed * 0.85);
      const force = last.force * 0.55 + pressure * 0.45;
      const steps = Math.ceil(distance * 2);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        stamp(
          ctx,
          last.type,
          last.x - last.left + dx * t,
          last.y - last.top + dy * t,
          last.width,
          last.force + (force - last.force) * t,
        );
      }
      Object.assign(last, {
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        force,
      });
    },
    { signal: events.signal },
  );
  target.addEventListener(
    "lostpointercapture",
    (event) => {
      if (last?.id !== event.pointerId) return;
      last = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    { signal: events.signal },
  );
  return () => {
    events.abort();
    canvas.remove();
  };
}
