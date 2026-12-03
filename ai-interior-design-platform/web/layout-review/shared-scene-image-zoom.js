const maxScale = 4;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const pointOf = ({ clientX: x, clientY: y }) => ({ x, y });
const centerOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distanceBetween = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function bindFullscreenImageZoom(stage, { getImage, onSwipe, zoomIn, zoomOut }) {
  const pointers = new Map();
  let enabled = false;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let swipeStart;

  function render() {
    const image = getImage();
    if (image?.naturalWidth && image.naturalHeight) {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight);
      const limitX = Math.max(0, (image.naturalWidth * fit * scale - width) / 2);
      const limitY = Math.max(0, (image.naturalHeight * fit * scale - height) / 2);
      offsetX = clamp(offsetX, -limitX, limitX);
      offsetY = clamp(offsetY, -limitY, limitY);
    } else {
      offsetX = offsetY = 0;
    }
    stage.style.setProperty("--image-zoom", scale);
    stage.style.setProperty("--image-x", `${offsetX}px`);
    stage.style.setProperty("--image-y", `${offsetY}px`);
    zoomIn.disabled = scale >= maxScale;
    zoomOut.disabled = scale <= 1;
  }

  function zoomTo(next, origin, focus = origin) {
    const rect = stage.getBoundingClientRect();
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const from = origin ?? center;
    const to = focus ?? center;
    next = clamp(next, 1, maxScale);
    const ratio = next / scale;
    offsetX = (offsetX - from.x + center.x) * ratio + to.x - center.x;
    offsetY = (offsetY - from.y + center.y) * ratio + to.y - center.y;
    scale = next;
    render();
  }

  function release(id) {
    pointers.delete(id);
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }

  function reset() {
    swipeStart = undefined;
    for (const id of pointers.keys()) release(id);
    scale = 1;
    offsetX = offsetY = 0;
    render();
  }

  stage.addEventListener("pointerdown", event => {
    if (!enabled || event.button !== 0 || event.target.closest("button") || pointers.size >= 2) return;
    const point = pointOf(event);
    swipeStart = pointers.size === 0 && scale === 1 ? point : undefined;
    pointers.set(event.pointerId, point);
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = pointOf(event);
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const before = distanceBetween(previous, other);
      if (before > 0) zoomTo(scale * distanceBetween(point, other) / before,
        centerOf(previous, other), centerOf(point, other));
    } else if (scale > 1) {
      offsetX += point.x - previous.x;
      offsetY += point.y - previous.y;
      render();
    }
    pointers.set(event.pointerId, point);
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    stage.addEventListener(type, event => {
      if (!pointers.has(event.pointerId)) return;
      const start = swipeStart;
      swipeStart = undefined;
      release(event.pointerId);
      if (event.type !== "pointerup" || !start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.35) onSwipe(dx < 0 ? 1 : -1);
    });
  }

  stage.addEventListener("wheel", event => {
    if (!enabled || event.target.closest("button")) return;
    event.preventDefault();
    zoomTo(scale * Math.exp(-event.deltaY * 0.0018), pointOf(event));
  }, { passive: false });
  zoomIn.addEventListener("click", () => { if (enabled) zoomTo(scale * 1.32); });
  zoomOut.addEventListener("click", () => { if (enabled) zoomTo(scale / 1.32); });
  new ResizeObserver(() => { if (enabled) render(); }).observe(stage);

  return {
    reset,
    setEnabled(value) {
      if (enabled === value) return;
      enabled = value;
      reset();
    },
  };
}
