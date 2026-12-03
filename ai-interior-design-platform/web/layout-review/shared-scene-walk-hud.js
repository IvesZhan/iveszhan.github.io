import { getLayoutBounds } from "./scene.js";

function svgElement(tag, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

export function drawWalkMinimap(svg, layout) {
  const { minX, maxX, minZ, maxZ } = getLayoutBounds(layout);
  const padding = 0.55;
  const bounds = {
    x: minX - padding, y: minZ - padding,
    width: maxX - minX + padding * 2, height: maxZ - minZ + padding * 2,
  };
  svg.setAttribute("viewBox", Object.values(bounds).join(" "));

  const rooms = layout.rooms.map(({ polygon }) => svgElement("polygon", {
    points: polygon.map(point => point.join(",")).join(" "),
    class: "minimap-floor",
  }));
  const walls = layout.walls.map(({ start, end, thicknessM }) => svgElement("line", {
    x1: start[0], y1: start[1], x2: end[0], y2: end[1],
    "stroke-width": thicknessM, class: "minimap-wall",
  }));
  const wallsById = new Map(layout.walls.map(wall => [wall.id, wall]));
  const mask = svgElement("mask", {
    id: "walk-minimap-wall-mask", maskUnits: "userSpaceOnUse", ...bounds,
  });
  mask.append(svgElement("rect", { ...bounds, fill: "white" }));
  const windows = [];
  for (const { segment, kind, wallId, excludedReason } of layout.openings) {
    if (excludedReason) continue;
    const [start, end] = segment;
    const wall = wallsById.get(wallId);
    const line = svgElement("line", {
      x1: start[0], y1: start[1], x2: end[0], y2: end[1],
      "stroke-width": (wall?.thicknessM ?? 0.12) + 0.05,
      stroke: "black",
    });
    if (wall) mask.append(line);
    if (kind === "window") {
      const glazing = line.cloneNode();
      glazing.setAttribute("class", "minimap-window");
      glazing.removeAttribute("stroke");
      windows.push(glazing);
    }
  }
  const wallLayer = svgElement("g", { mask: "url(#walk-minimap-wall-mask)" });
  wallLayer.append(...walls);
  const marker = svgElement("circle", { r: 0.29, class: "minimap-position", visibility: "hidden" });
  svg.replaceChildren(mask, ...rooms, wallLayer, ...windows, marker);
  return (x, z) => {
    marker.setAttribute("cx", x);
    marker.setAttribute("cy", z);
    marker.removeAttribute("visibility");
  };
}

export function bindWalkJoystick(control, onMove) {
  const thumb = control.querySelector(".walk-joystick-thumb");
  let pointerId = null;

  function reset() {
    if (pointerId === null) return;
    const id = pointerId;
    pointerId = null;
    if (control.hasPointerCapture(id)) control.releasePointerCapture(id);
    thumb.style.transform = "";
    onMove(0, 0);
  }

  function update(event) {
    if (event.pointerId !== pointerId) return;
    const { left, top, width, height } = control.getBoundingClientRect();
    const radius = (width - thumb.offsetWidth) / 2;
    if (radius <= 0) return;
    const dx = (event.clientX - left - width / 2) / radius;
    const dy = (event.clientY - top - height / 2) / radius;
    const distance = Math.hypot(dx, dy);
    const bounded = Math.min(1, distance) / (distance || 1);
    thumb.style.transform = `translate(${dx * bounded * radius}px, ${dy * bounded * radius}px)`;
    const deadZone = 0.12;
    const speed = Math.max(0, Math.min(1, (distance - deadZone) / (1 - deadZone)));
    onMove(dx * speed / (distance || 1), -dy * speed / (distance || 1));
  }

  control.addEventListener("pointerdown", event => {
    if (pointerId !== null || event.button !== 0) return;
    event.preventDefault();
    pointerId = event.pointerId;
    control.setPointerCapture(pointerId);
    update(event);
  });
  control.addEventListener("pointermove", update);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    control.addEventListener(type, event => {
      if (event.pointerId === pointerId) reset();
    });
  }
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  return reset;
}
