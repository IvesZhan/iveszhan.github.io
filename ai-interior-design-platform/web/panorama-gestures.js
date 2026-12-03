export function bindPanoramaGestures(stage, { rotate, readFov, writeFov }) {
  if (!stage) return null;
  const pointers = new Map();
  const pinchDistance = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const release = (id) => {
    pointers.delete(id);
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  };

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("button, a")) return;
    if (pointers.size && (pointers.size !== 1 || event.pointerType !== "touch" ||
        pointers.values().next().value.type !== "touch")) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
  });

  stage.addEventListener("pointermove", (event) => {
    const point = pointers.get(event.pointerId);
    if (!point) return;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    const before = pointers.size === 2 ? pinchDistance() : 0;
    point.x = event.clientX;
    point.y = event.clientY;
    if (pointers.size === 2) {
      const after = pinchDistance();
      if (before > 0 && after > 0) {
        const halfAngle = readFov() * Math.PI / 360;
        writeFov(Math.atan(Math.tan(halfAngle) * before / after) * 360 / Math.PI);
      }
    } else {
      rotate(-dx / Math.max(stage.clientWidth, 1) * Math.PI * 1.7,
        dy / Math.max(stage.clientHeight, 1) * Math.PI * 0.85);
    }
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    stage.addEventListener(type, (event) => {
      if (pointers.has(event.pointerId)) release(event.pointerId);
    });
  }

  stage.addEventListener("wheel", (event) => {
    event.preventDefault();
    writeFov(readFov() + Math.sign(event.deltaY) * 5);
  }, { passive: false });

  return {
    get active() { return pointers.size > 0; },
    reset() { for (const id of pointers.keys()) release(id); },
  };
}
