import { runSharedSceneTour } from "./shared-scene-tour.js?v=jindi-room-finish";
import { bindFullscreenImageZoom } from "./shared-scene-image-zoom.js";
import { bindWalkJoystick, drawWalkMinimap } from "./shared-scene-walk-hud.js?v=walk-hud-light";

const element = id => document.getElementById(id);
const viewer = document.querySelector(".viewer");
const walkStage = element("walk-stage");
const walkHud = element("walk-hud");
const walkStatus = element("walk-status");
const walkJoystick = element("walk-joystick");
const walkMinimap = element("walk-minimap");
const message = element("message");
const previewStage = element("preview-stage");
const overviewStage = element("overview-stage");
const image = element("preview-image");
const caption = element("caption");
const angles = element("angle-controls");
const guideButton = element("guide");
const walkRetry = element("walk-retry");
const fullscreen = element("fullscreen");
const touchNavigation = matchMedia("(pointer: coarse), (max-width: 640px)");
const zoomControls = element("image-zoom");
const manifestUrl = new URL("../assets/projects/jindi-v2-walk/manifest.json?v=jindi-room-finish", location.href);
const assetUrl = name => new URL(name, manifestUrl).href;
const layoutUrl = () => assetUrl(`${bundle.layout.url}?v=${bundle.layout.sha256}`);

let mode = "preview";
let bundle;
let walker;
let loadingWalk;
let overview;
let guide;
let guideStatus;
let walkRoom;
let walkNotice = "";
let requestedView;
let fullscreenActive = false;
let designAreas = [];
let activeAreaIndex = 0;
const walkViews = new Map();
const resetJoystick = bindWalkJoystick(walkJoystick, (side, forward) => walker?.setWalkVector(side, forward));
const imageZoom = bindFullscreenImageZoom(document.querySelector(".stage"), {
  getImage: () => mode === "overview" ? overviewStage.querySelector("img") : image,
  onSwipe: direction => { if (mode === "preview") stepArea(direction); },
  zoomIn: element("zoom-in"),
  zoomOut: element("zoom-out"),
});
const designRevision = "jindi-bath-tile";
const designReferences = [
  { id: "living", angle: "客厅望向餐厅", walkView: "living-to-dining", revision: "jindi-entry-rounding" },
  { id: "sofa", roomId: "living", thumbnailLabel: "沙发与洗晒区", angle: "背墙与窗边通道", walkView: "detail-sofa", revision: "wall-joint" },
  { id: "dining", angle: "餐厅望向客厅与江景", walkView: "dining", revision: "clear-right-glazing" },
  { id: "kitchen", angle: "橱柜与操作台" },
  { id: "entry", angle: "入户与收纳", revision: "jindi-room-finish" },
  { id: "master", angle: "床头与弧形落地窗", walkView: "room-master" },
  { id: "guest", angle: "床头与窗边", revision: "jindi-room-finish" },
  { id: "flex", angle: "床头与窗边", revision: "jindi-room-finish" },
  { id: "child", angle: "卧室过道门与洗晒区移门", walkView: "child-from-hall", revision: "jindi-room-finish" },
  { id: "child-study", roomId: "child", thumbnailLabel: "儿童房书桌", angle: "床、书桌与衣柜", walkView: "child", revision: "jindi-room-finish" },
  { id: "hall", angle: "过道与公卫入口" },
  { id: "laundry", angle: "落地窗、洗衣机与晾衣架", walkView: "laundry" },
  { id: "master-bath", angle: "门口视角 · 干湿区", revision: "bath-model-view" },
  { id: "public-bath", angle: "门口视角 · 干湿区", revision: "bath-model-view" },
];

async function readJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("暂时无法读取方案资源");
  return response.json();
}

function announce(text = "") {
  message.textContent = text;
  message.hidden = !text;
}

function setWalkStatus(text = walkNotice) {
  walkNotice = text;
  const movement = fullscreenActive ? "拖动摇杆移动" : touchNavigation.matches ? "全屏后可用摇杆移动" : "WASD 或方向键移动";
  const hint = `${movement}，拖动转向${bundle.doors?.length ? "，点门扇开关门" : ""}`;
  walkStatus.toggleAttribute("data-notice", Boolean(text));
  walkStatus.textContent = [walkRoom, text || guideStatus || hint].filter(Boolean).join(" · ");
}

function selectArea(area) {
  const { id, roomId, label, angle, walkView, revision = designRevision } = area;
  activeAreaIndex = designAreas.indexOf(area);
  imageZoom.reset();
  requestedView = walkView ?? `room-${roomId}`;
  const description = `${label} · ${angle}`;
  image.alt = `${description}设计参考图`;
  image.src = assetUrl(`design-references/${id}.webp?v=${revision}`);
  image.hidden = false;
  caption.textContent = `${description} · 设计参考`;
  caption.hidden = false;
  for (const button of angles.children) {
    const selected = button.dataset.area === id;
    button.setAttribute("aria-pressed", String(selected));
    if (selected && angles.clientWidth) {
      const strip = angles.getBoundingClientRect();
      const tab = button.getBoundingClientRect();
      if (tab.left < strip.left) angles.scrollLeft += tab.left - strip.left - 8;
      else if (tab.right > strip.right) angles.scrollLeft += tab.right - strip.right + 8;
    }
  }
  if (mode === "preview") announce();
}

function stepArea(direction) {
  const next = designAreas[activeAreaIndex + direction];
  if (next) selectArea(next);
}

function updateImageControls() {
  const show = fullscreenActive && mode !== "walk";
  zoomControls.hidden = !show;
  imageZoom.setEnabled(show);
}

async function showMode(next) {
  if (!bundle || mode === next) return;
  mode = next;
  const walk = next === "walk";
  viewer.classList.toggle("is-walking", walk);
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === next));
  }
  walkStage.hidden = walkHud.hidden = walkStatus.hidden = !walk;
  previewStage.hidden = angles.hidden = mode !== "preview";
  overviewStage.hidden = mode !== "overview";
  imageZoom.reset();
  updateImageControls();
  announce();
  if (!walk) {
    guide?.abort();
    resetJoystick();
    walker?.clearInput();
    if (mode === "overview" && !overview) {
      try {
        const [{ mountFloorplanPreview }, scene] = await Promise.all([
          import("../floorplan-studio/preview-image.js"), readJson(layoutUrl()),
        ]);
        if (mode === "overview" && !overview) overview = mountFloorplanPreview(overviewStage, { scene, styleId: "cream" });
      } catch {
        if (mode === "overview") announce("鸟瞰图载入失败，请切换视图后重试。");
      }
    }
    return;
  }
  if (!walker) {
    await loadWalk();
  } else if (requestedView) {
    const pose = walkViews.get(requestedView);
    if (pose) walker.setViewpoint(pose);
    requestedView = undefined;
  }
}

async function loadWalk() {
  guideButton.hidden = walkRetry.hidden = true;
  guideButton.textContent = "沿路线参观";
  const pending = loadingWalk ??= mountWalk();
  try {
    const instance = await pending;
    walker = instance;
    if (mode === "walk") walkStage.querySelector("canvas")?.focus({ preventScroll: true });
    guideButton.hidden = walkJoystick.hidden = walkMinimap.hidden = false;
  } catch (error) {
    if (mode === "walk") {
      setWalkStatus("3D 漫游暂时无法打开");
      walkRetry.hidden = false;
    }
    console.error(error);
  } finally {
    if (loadingWalk === pending) loadingWalk = undefined;
  }
}

function preloadWalkMaterial(url, type) {
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = type;
  link.crossOrigin = "anonymous";
  link.fetchPriority = "low";
  link.href = url;
  document.head.append(link);
  return link;
}

async function mountWalk() {
  setWalkStatus("正在载入 3D 场景…");
  const modelUrl = assetUrl(bundle.model.url);
  const modelRequest = fetch(modelUrl, { priority: "high" }).then(response => {
    if (!response.ok) throw new Error("暂时无法读取漫游模型");
    return response.arrayBuffer();
  });
  const layoutRequest = readJson(layoutUrl());
  const irradianceRequest = bundle.irradiance && readJson(assetUrl(bundle.irradiance.url));
  const walkModule = import("./shared-scene-walk.js?v=walk-fullscreen");
  const preloads = [];
  const lighting = bundle.walkPresentation?.bakedLighting;
  if (lighting?.floorContact) preloads.push(preloadWalkMaterial(new URL(lighting.floorContact, modelUrl), "image"));
  try {
    const [{ mountSharedSceneWalk }, layout, irradiance, modelBuffer] = await Promise.all([
      walkModule, layoutRequest, irradianceRequest, modelRequest,
    ]);
    if (bundle.walkPresentation?.livingDetails?.profile === "jindi-v2-cream") {
      // These finishes block the first complete frame even when they are used in another room.
      const finishes = ["magnolia-ivory-relief.jpg", "cream-still-life-and-leaves.jpg", "master-cotton-relief.png",
        "riverbank-picture-books.webp"];
      for (const surface of ["apricot-porcelain-800", "oak-plank", "oak-veneer", "ivory-stone", "wet-tile"]) {
        for (const channel of ["color", "normal", "roughness"]) finishes.push(`${surface}-${channel}.jpg`);
      }
      for (const fabric of ["jersey-bed-cotton", "oatmeal-chevron-knit", "seat-twill"]) {
        for (const channel of ["color", "normal"]) finishes.push(`${fabric}-${channel}.jpg`);
      }
      for (const file of finishes) {
        preloads.push(preloadWalkMaterial(new URL(`./assets/finishes/${file}`, import.meta.url), "image"));
      }
      for (const file of ["master-bed-drape.glb", "single-bed-drape.glb", "slouched-lumbar-cushion.glb"]) {
        preloads.push(preloadWalkMaterial(new URL(`./assets/models/${file}`, import.meta.url), "fetch"));
      }
    }
    for (const view of bundle.views) walkViews.set(view.id, view);
    for (const view of layout.viewpoints ?? []) {
      const saved = view.walkView;
      if (saved) walkViews.set("room-" + view.roomId, {
        roomId: view.roomId, position: saved.positionM, target: saved.targetM, verticalFov: saved.verticalFovDeg,
      });
    }
    const initialView = requestedView;
    const initialPose = walkViews.get(initialView) ?? bundle.walkStart ?? bundle.views[0];
    const updateMinimap = drawWalkMinimap(walkMinimap.querySelector("svg"), layout);
    const instance = await mountSharedSceneWalk(walkStage, {
      layout, irradiance, modelUrl, modelBuffer,
      initialPose, doors: bundle.doors,
      fixedPanels: bundle.fixedPanels, walkPresentation: bundle.walkPresentation,
      onRoomChange(_id, room) {
        walkRoom = room?.name;
        walkMinimap.setAttribute("aria-label", walkRoom ? `户型小地图，当前位置是${walkRoom}` : "户型小地图");
        setWalkStatus();
      },
      onPositionChange: updateMinimap,
      onStatus: setWalkStatus,
    });
    if (mode === "walk" && requestedView !== initialView && requestedView) {
      const latest = walkViews.get(requestedView);
      if (latest) instance.setViewpoint(latest);
    }
    if (mode === "walk") requestedView = undefined;
    return instance;
  } finally {
    for (const preload of preloads) preload.remove();
  }
}

async function guideTour() {
  if (!walker || fullscreenActive) return;
  if (guide) {
    guide.abort();
    return;
  }
  const controller = new AbortController();
  guide = controller;
  walker.clearInput();
  guideButton.textContent = "停止参观";
  walkStage.querySelector("canvas")?.focus({ preventScroll: true });
  let result;
  try {
    result = await runSharedSceneTour(walker, walkViews, controller.signal, text => {
      guideStatus = text;
      setWalkStatus();
    });
  } finally {
    guide = undefined;
    guideStatus = undefined;
    guideButton.textContent = "沿路线参观";
    setWalkStatus(fullscreenActive ? "" : result || "");
    if (mode === "walk" && document.activeElement === guideButton) {
      walkStage.querySelector("canvas")?.focus({ preventScroll: true });
    }
  }
}

function setupFullscreen() {
  const fallback = "is-viewport-fullscreen";
  const setFallback = (active) => {
    viewer.classList.toggle(fallback, active);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "shared-scene:viewport-fullscreen", active }, location.origin);
    }
  };
  const update = () => {
    const expanded = document.fullscreenElement === viewer || viewer.classList.contains(fallback);
    if (expanded !== fullscreenActive) {
      fullscreenActive = expanded;
      resetJoystick();
      walker?.clearInput();
      if (expanded && mode === "walk") {
        guide?.abort();
        walkStage.querySelector("canvas")?.focus({ preventScroll: true });
      }
      updateImageControls();
      if (mode === "walk") setWalkStatus();
    }
    fullscreen.textContent = expanded ? "退出全屏" : "全屏";
    fullscreen.setAttribute("aria-pressed", String(expanded));
  };
  fullscreen.addEventListener("click", async () => {
    if (document.fullscreenElement === viewer) await document.exitFullscreen();
    else if (viewer.classList.contains(fallback)) setFallback(false);
    // A narrow viewer inside a desktop preview should stay inside that phone viewport.
    else if (window.parent !== window && matchMedia("(max-width: 640px) and (pointer: fine)").matches) setFallback(true);
    else {
      try { await viewer.requestFullscreen({ navigationUI: "hide" }); }
      catch { setFallback(true); }
    }
    update();
  });
  document.addEventListener("fullscreenchange", update);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && viewer.classList.contains(fallback)) {
      setFallback(false);
      update();
      fullscreen.focus();
    } else if (fullscreenActive && mode === "preview" && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      stepArea(event.key === "ArrowRight" ? 1 : -1);
    }
  });
}

async function start() {
  bundle = await readJson(manifestUrl);
  if (bundle.schema !== "shared-interior-scene/v1" || !bundle.previews?.length) throw new Error("方案预览暂时不可用");
  designAreas = designReferences.map(reference => {
    const roomId = reference.roomId ?? reference.id;
    return { ...reference, roomId, label: bundle.previews.find(room => room.id === roomId).label };
  });
  for (const area of designAreas) {
    const button = document.createElement("button");
    const thumbnail = document.createElement("img");
    button.type = "button";
    button.dataset.area = area.id;
    thumbnail.alt = "";
    thumbnail.src = assetUrl(`design-references/${area.id}-thumb.webp?v=${area.revision ?? designRevision}`);
    button.append(thumbnail, area.thumbnailLabel ?? area.label);
    button.addEventListener("click", () => selectArea(area));
    angles.append(button);
  }
  image.addEventListener("error", () => {
    if (mode === "preview") announce("这张设计参考图暂时无法打开，可切换到其他区域");
  });
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => showMode(button.dataset.mode));
  }
  walkRetry.addEventListener("click", loadWalk);
  guideButton.addEventListener("click", guideTour);
  walkStage.addEventListener("pointerdown", () => guide?.abort());
  walkStage.addEventListener("keydown", event => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) guide?.abort();
  });
  setupFullscreen();
  const viewId = new URLSearchParams(location.hash.slice(1)).get("view");
  const matchesView = angle => viewId && (angle.id === viewId || angle.walkView === viewId);
  const room = bundle.previews.find(item => item.id === viewId?.replace(/^room-/, "") ||
    item.angles.some(matchesView));
  selectArea(designAreas.find(area => area.id === viewId || area.walkView === viewId) ??
    designAreas.find(area => area.id === room?.id) ?? designAreas[0]);
  if (new URLSearchParams(location.search).get("mode") === "walk") {
    const area = designAreas.find(area => area.id === viewId);
    requestedView = area?.walkView ?? room?.angles.find(matchesView)?.walkView ?? viewId ?? undefined;
    await showMode("walk");
  } else if (new URLSearchParams(location.search).get("mode") === "overview") {
    await showMode("overview");
  }
}

if (window.self === window.top) {
  const { benchmarkSchemeUrl } = await import("../benchmark-scheme.js");
  location.replace(benchmarkSchemeUrl(new URL(location.href)));
} else start().catch(error => {
  announce(error.message || "方案暂时无法打开");
  console.error(error);
});
