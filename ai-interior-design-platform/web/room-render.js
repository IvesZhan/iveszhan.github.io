import { APP_CONFIG } from "./config.js";
import { makeRefinementUrl, requestRealtime, REALTIME_SESSION_KEY } from "./realtime-projects.js?v=manual-refinement";
import { loadLayoutScene } from "./layout-review/scene.js";
import { planCreamRoomCamera } from "./layout-review/cream-room-camera.js";

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const projectId = query.get("project"), versionId = query.get("version");
const refinement = /^rr-[a-f0-9]{32}$/.test(query.get("refinement") || "") ? query.get("refinement") : null;
const api = APP_CONFIG.api.realtimeBaseUrl.replace(/\/$/, "");
const path = `/realtime-projects/${projectId}/versions/${versionId}`;
const endpoint = path + "/perspectives";
let version, layout, renderer, selection, imageUrl, poll;
const page = new AbortController();

function display(blob, description) {
  const next = URL.createObjectURL(blob);
  const roomName = el("rooms").selectedOptions[0].textContent;
  const label = `${roomName} · V${version.number} · ${description}`;
  const roomId = el("rooms").value;
  const unresolved = layout.openings.filter((opening) => opening.excludedReason && opening.roomIds.includes(roomId));

  el("picture").src = next;
  el("picture").alt = label;
  el("picture").hidden = false;
  el("caption").textContent = unresolved.length ? `${label}　·　该空间有 ${unresolved.length} 处门窗定位待核对` : label;
  el("download").href = next;
  el("download").download = `${label}.jpg`;
  el("download").hidden = false;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = next;
}

async function readJob(current) {
  const { roomId, signal } = current;
  clearTimeout(poll);
  try {
    const scope = { roomId, revision: version.revision ?? 1 };
    const result = await requestRealtime(api, endpoint + "?" + new URLSearchParams(scope), { signal });
    if (signal.aborted) return;
    const job = result.job;
    if (job?.status === "complete") {
      const url = new URL(job.imageUrl);
      if (url.origin !== new URL(api).origin) throw new Error("云端返回的图片地址无效。");
      const response = await fetch(url, { headers: {Authorization: "Bearer " + sessionStorage.getItem(REALTIME_SESSION_KEY)}, signal, redirect: "error", cache: "no-store" });
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/jpeg")) throw new Error("云端图片暂时无法读取。");
      const blob = await response.blob();
      if (signal.aborted) return;
      current.completed = true;
      display(blob, "云端渲染");
      el("status").textContent = el("cloud-status").textContent = "";
    } else if (job?.status === "queued" || job?.status === "running") {
      el("cloud-status").textContent = job.status === "queued" ? "云端已排队，关闭页面后仍会继续。" : "云端渲染中，完成后可回到此版本查看。";
      current.polling = true;
      poll = setTimeout(() => readJob(current), 5000);
    } else {
      current.polling = false;
      el("cloud-status").textContent = job?.error || "";
    }
  } catch (error) {
    if (signal.aborted) return;
    el("cloud-status").textContent = error.status === 404 ? "" : error.message;
    if (current.polling && (!error.status || error.status >= 500)) poll = setTimeout(() => readJob(current), 10000);
  }
}

function selectRoom() {
  selection?.controller.abort();
  clearTimeout(poll);
  const roomId = el("rooms").value;
  const controller = new AbortController();
  const current = { roomId, controller, signal: controller.signal, completed: false };
  selection = current;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;
  el("picture").removeAttribute("src");
  el("download").removeAttribute("href");
  el("picture").hidden = el("download").hidden = true;
  if (!refinement) {
    el("refinement").href = makeRefinementUrl(projectId, versionId);
    el("refinement").hidden = false;
  }
  el("caption").textContent = el("cloud-status").textContent = "";
  el("status").textContent = "正在按当前家具布局生成机位预览…";
  query.set("room", roomId);
  history.replaceState(null, "", "?" + query);
  readJob(current);
  (async () => {
    try {
      const camera = planCreamRoomCamera(layout, roomId);
      const viewer = await renderer;
      if (current.signal.aborted || current.completed) return;
      const blob = await viewer.captureRoom(roomId, camera);
      if (current.signal.aborted || current.completed) return;
      display(blob, "实时渲染预览");
      el("status").textContent = "";
    } catch (error) {
      if (!current.signal.aborted && !current.completed) el("status").textContent = error.message;
    }
  })();
}

async function start() {
  if (!/^rt-[a-f0-9]{32}$/.test(projectId || "") || !/^rv-[a-f0-9]{32}$/.test(versionId || "")) throw new Error("请从已保存的方案版本进入效果图。");
  const back = new URL(refinement ? "./studio-workspace.html" : "./", location.href);
  back.search = new URLSearchParams({ project: projectId, version: versionId });
  if (refinement) {
    back.searchParams.set("refinement", refinement);
    el("back").textContent = "← 返回制作工作台";
  }
  el("back").href = back;
  ({ version } = await requestRealtime(api, path, { signal: page.signal }));
  if (version.styleId !== "cream") throw new Error("房间效果图目前支持奶油风版本。");
  layout = loadLayoutScene(version.layout);
  el("title").textContent = layout.name;
  el("version").textContent = `V${version.number} · 奶油风效果图`;
  const rooms = layout.rooms.filter((room) => !room.excludeFromRoutes);
  if (!rooms.length) throw new Error("此户型没有可取景的室内空间。");
  el("rooms").replaceChildren(...rooms.map((room) => new Option(room.name, room.id)));
  const first = rooms.find((room) => room.id === query.get("room")) || rooms.find((room) => /客厅|客餐厅|living/i.test(room.name)) || rooms[0];
  el("rooms").value = first.id;
  el("rooms").disabled = false;
  renderer = (async () => {
    const [{createLayoutViewer}, response] = await Promise.all([
      import("./layout-review/viewer.js?v=room-render-1"),
      fetch(new URL("./layout-review/assets/cream-collection.json", import.meta.url), { signal: page.signal }),
    ]);
    if (!response.ok) throw new Error("奶油风资产目录暂时无法读取。");
    const collection = await response.json();
    if (page.signal.aborted) throw new DOMException("已离开页面", "AbortError");
    const viewer = createLayoutViewer(document.createElement("div"), { styleId: "cream", visualProfile: "cream-v7", collection });
    page.signal.addEventListener("abort", () => viewer.dispose(), { once: true });
    viewer.setMode("walk");
    viewer.update(layout, { reset: true });
    return viewer;
  })();
  renderer.catch(() => {}); // Room framing can fail before a renderer is needed.
  el("rooms").addEventListener("change", selectRoom);
  selectRoom();
}
window.addEventListener("pagehide", () => {
  selection?.controller.abort();
  page.abort();
  clearTimeout(poll);
  if (imageUrl) URL.revokeObjectURL(imageUrl);
});
window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
start().catch((error) => { el("status").textContent = error.message || "无法打开效果图。"; });
