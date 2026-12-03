import { APP_CONFIG } from "./config.js";
import { REALTIME_SESSION_KEY, requestRealtime } from "./realtime-projects.js?v=manual-refinement";
import { refinementStyles } from "./refinement-styles.js";
import { showRefinementImages } from "./refinement-images.js";

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
if (window.parent !== window && query.get("embedded") === "1") {
  document.querySelector(".refine-header").hidden = true;
  el("login").addEventListener("click", event => {
    event.preventDefault();
    parent.postMessage("refinement-login", location.origin);
  });
}
const projectId = query.get("project");
const versionId = query.get("version");
const base = APP_CONFIG.api.realtimeBaseUrl.replace(/\/$/, "");
const api = (path, options) => requestRealtime(base, path, options);
const states = { submitted: "待接单", in_progress: "制作中", delivered: "已交付" };
const formatTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
let source;
let submission;
let listGeneration = 0;
let listEvents = new AbortController();
let lastPage = "";
let before = null;

function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function message(id, value, error = false) {
  el(id).textContent = value;
  el(id).toggleAttribute("data-error", error);
}

function savedVersionLabel(number, revision) {
  return "V" + number + (revision > 1 ? "（第 " + revision + " 次保存）" : "");
}

function handleError(error, id = "feedback") {
  if (error.name === "AbortError") return;
  if (error.status === 401) {
    sessionStorage.removeItem(REALTIME_SESSION_KEY);
    listEvents.abort();
    el("list").replaceChildren();
    el("more").hidden = true;
    el("application").hidden = true;
    el("another").hidden = true;
    el("source").textContent = "";
    const url = new URL("./", location.href);
    url.search = new URLSearchParams(location.search);
    url.searchParams.set("view", "refinement");
    el("login").href = url;
    el("login").hidden = false;
    el("fields").disabled = true;
    message(id, "请登录后查看或提交本人的精修申请。", true);
  } else {
    message(id, error.message || "暂时无法读取，请稍后再试。", true);
  }
}

function updateStyle() {
  const style = el("style").selectedOptions[0];
  el("style-cover").src = "./assets/style-covers/" + style.value + ".jpg";
  el("style-caption").textContent = style.textContent + " · 风格参考";
}

async function loadSource() {
  const priorStyle = el("style").value;
  el("fields").disabled = true;
  el("reload").hidden = true;
  message("feedback", "正在读取已保存的布局…");
  try {
    const { project, version } = await api("/refinement-requests/source?" + new URLSearchParams({ projectId, versionId }));
    source = version;
    el("title").textContent = "申请全屋精修出图";
    el("source").textContent = project.title + " · " + savedVersionLabel(version.number, version.revision) + " · 按此版本已保存的家具布局制作";
    el("style").replaceChildren(...refinementStyles.map(({ id, label }) => new Option(label, id)));
    const defaultStyle = priorStyle || version.styleId;
    if (refinementStyles.some(({ id }) => id === defaultStyle)) el("style").value = defaultStyle;
    updateStyle();
    el("fields").disabled = false;
    el("application").hidden = false;
    message("feedback", "");
  } catch (error) {
    handleError(error);
    if (error.status !== 401) el("reload").hidden = false;
  }
}

async function submit(event) {
  event.preventDefault();
  if (!source || el("fields").disabled) return;
  const brief = el("brief").value.trim();
  if (!brief) {
    el("brief").setCustomValidity("请填写希望设计师补充或调整的内容。");
    el("brief").reportValidity();
    return;
  }
  const body = { projectId, versionId, revision: source.revision ?? 1, styleId: el("style").value, brief };
  const signature = JSON.stringify(body);
  if (submission?.signature !== signature) submission = { signature, id: crypto.randomUUID() };
  el("fields").disabled = true;
  el("submit").textContent = "正在提交…";
  message("feedback", "");
  try {
    const result = await api("/refinement-requests", { method: "POST", body: { ...body, submissionId: submission.id } });
    el("application").hidden = true;
    el("another").hidden = false;
    el("brief").value = "";
    submission = null;
    message("feedback", "申请已提交。设计师接单后，可在下方查看制作进度和成品。");
    await loadList(result.request.id);
  } catch (error) {
    handleError(error);
    if (error.status === 409) {
      el("reload").hidden = error.code !== "version_conflict";
      await loadList();
    }
  } finally {
    el("fields").disabled = !el("login").hidden || !el("reload").hidden;
    el("submit").textContent = "提交精修申请";
  }
}

function createTicket(request, signal, open) {
  const ticket = document.createElement("details");
  ticket.className = "refine-ticket";
  ticket.dataset.stage = request.status;
  ticket.dataset.request = request.id;
  const heading = document.createElement("summary");
  heading.append(text("strong", request.projectTitle + " · " + savedVersionLabel(request.versionNumber, request.revision) + " · " + (request.roomName || "全屋")),
    text("span", states[request.status] || "已提交", "phase"));
  const body = document.createElement("div");
  body.className = "refine-ticket-body";
  const when = new Date(request.createdAt);
  const style = request.styleName || refinementStyles.find(({ id }) => id === request.styleId)?.label;
  body.append(text("p", [style, Number.isNaN(when.getTime()) ? "" : formatTime.format(when) + " 提交"].filter(Boolean).join(" · "), "metadata"),
    text("p", request.brief));
  const files = document.createElement("div");
  body.append(files);
  let loading = false;
  let loaded = false;
  async function loadDelivery() {
    if (request.status !== "delivered" || loaded || loading || signal.aborted) return;
    loading = true;
    files.textContent = "正在读取交付成品…";
    try {
      const { request: detail } = await api("/refinement-requests/" + request.id, { signal });
      if (signal.aborted) return;
      files.replaceChildren();
      if (detail.note) files.append(text("p", detail.note));
      const images = document.createElement("div");
      files.append(images);
      showRefinementImages(images, detail, signal);
      loaded = true;
    } catch (error) {
      if (signal.aborted) return;
      files.textContent = error.message;
      const retry = text("button", "重新读取成品", "refine-secondary");
      retry.type = "button";
      retry.addEventListener("click", loadDelivery, { signal });
      files.append(retry);
      if (error.status === 401) handleError(error);
    } finally { loading = false; }
  }
  ticket.append(heading, body);
  ticket.addEventListener("toggle", () => { if (ticket.open) loadDelivery(); }, { signal });
  ticket.open = open;
  return ticket;
}

async function loadList(openId, append = false) {
  const sequence = ++listGeneration;
  const scope = new URLSearchParams();
  if (projectId && versionId) { scope.set("projectId", projectId); scope.set("versionId", versionId); }
  if (append && before) scope.set("before", before);
  message("list-status", "正在读取申请…");
  el("more").disabled = true;
  try {
    const { requests, nextCursor } = await api("/refinement-requests?" + scope);
    if (listGeneration !== sequence) return;
    const signature = JSON.stringify(requests);
    if (!append && !openId && lastPage === signature) {
      message("list-status", requests.length ? "" : "还没有精修申请。");
      return;
    }
    const openIds = new Set(Array.from(el("list").querySelectorAll(".refine-ticket[open]"), (node) => node.dataset.request));
    if (openId) openIds.add(openId);
    if (!append) {
      listEvents.abort();
      listEvents = new AbortController();
      el("list").replaceChildren();
      lastPage = signature;
    }
    el("list").append(...requests.map((request) => createTicket(request, listEvents.signal, openIds.has(request.id))));
    before = nextCursor;
    el("more").hidden = !before;
    message("list-status", requests.length ? "" : "还没有精修申请。");
  } catch (error) {
    if (listGeneration === sequence) handleError(error, "list-status");
  } finally { if (listGeneration === sequence) el("more").disabled = false; }
}

async function start() {
  el("back").href = "./";
  if (projectId || versionId) {
    if (!/^rt-[a-f0-9]{32}$/.test(projectId || "") || !/^rv-[a-f0-9]{32}$/.test(versionId || "")) {
      el("history").hidden = true;
      message("feedback", "请从已保存的方案版本打开精修申请。", true);
      return;
    }
    el("back").href = "./?" + new URLSearchParams({ project: projectId, version: versionId });
    el("back").textContent = "返回方案";
    el("history-heading").textContent = "此版本的申请记录";
    await Promise.all([loadSource(), loadList()]);
  } else {
    el("history-heading").textContent = "全部记录";
    await loadList();
  }
}

el("style").addEventListener("change", updateStyle);
el("brief").addEventListener("input", () => el("brief").setCustomValidity(""));
el("application").addEventListener("submit", submit);
el("reload").addEventListener("click", loadSource);
el("another").addEventListener("click", () => {
  el("another").hidden = true;
  loadSource().then(() => el("brief").focus());
});
el("refresh").addEventListener("click", () => { lastPage = ""; loadList(); });
el("more").addEventListener("click", () => loadList(null, true));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !el("history").hidden && sessionStorage.getItem(REALTIME_SESSION_KEY)) loadList();
});
window.addEventListener("pagehide", () => listEvents.abort());
window.addEventListener("pageshow", (event) => { if (event.persisted) { lastPage = ""; loadList(); } });
start();
