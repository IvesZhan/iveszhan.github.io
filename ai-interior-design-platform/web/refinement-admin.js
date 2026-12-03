import { APP_CONFIG } from "./config.js";
import { makeRealtimeStudioUrl, REALTIME_SESSION_KEY, requestRealtime } from "./realtime-projects.js";
import { showRefinementImages } from "./refinement-images.js";

const el = id => document.getElementById(id);
const base = APP_CONFIG.api.realtimeBaseUrl.replace(/\/$/, "");
const endpoint = "/refinement-requests";
const labels = { submitted: "待接单", in_progress: "制作中", delivered: "已交付" };
const query = new URLSearchParams(location.search);
const requestedId = /^rr-[a-f0-9]{32}$/.test(query.get("request")) ? query.get("request") : null;
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });

let rows = [], nextCursor, listCall, detailCall, activeId = requestedId, current, busy = false;
let worksheetCall;
const drafts = new Map();
const previewUrls = [];
const dateLabel = date => date ? dateFormat.format(new Date(date)) : "—";

function message(id, text = "", error = false) {
  el(id).textContent = text;
  el(id).dataset.error = String(error);
}

function handleError(id, error) {
  if (error.name === "AbortError") return;
  if ([401, 403].includes(error.status)) {
    if (error.status === 401) sessionStorage.removeItem(REALTIME_SESSION_KEY);
    detailCall?.abort();
    clearWorksheet();
    feedbackCall?.abort();
    el("case-feedback").hidden = true;
    el("case-feedback").open = false;
    el("feedback-entries").replaceChildren();
    el("feedback-project").replaceChildren();
    el("workspace").hidden = true;
    el("login").hidden = error.status !== 401;
    const login = new URL("./", location.href);
    login.searchParams.set("view", "refinement-admin");
    if (activeId) login.searchParams.set("request", activeId);
    el("login").href = login.href;
    message("page-status", error.status === 401 ? "请登录管理员账号后打开制作后台。" : "当前账号没有制作后台权限。", true);
    return;
  }
  message(id, error.message || "网络请求未完成，请重试。", true);
}

function badge(tag, status) {
  tag.className = "state";
  tag.dataset.status = status;
  tag.textContent = labels[status];
  return tag;
}

function renderList() {
  el("requests").replaceChildren();
  for (const row of rows) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "request-row";
    button.disabled = busy;
    if (row.id === activeId) button.setAttribute("aria-current", "true");
    const head = document.createElement("span");
    head.className = "row-head";
    const title = document.createElement("strong");
    title.textContent = row.projectTitle;
    head.append(title, badge(document.createElement("span"), row.status));
    const summary = document.createElement("small");
    summary.textContent = [`V${row.versionNumber}`, row.roomName || "全屋", row.styleName].join(" · ");
    const date = document.createElement("small");
    date.textContent = dateLabel(row.createdAt);
    button.append(head, summary, date);
    button.onclick = () => selectRequest(row.id, true);
    el("requests").append(button);
  }
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "empty-list";
    empty.textContent = el("filter").value ? `暂无${labels[el("filter").value]}申请。` : "暂无精修申请。";
    el("requests").append(empty);
  }
  el("more").hidden = !nextCursor;
}

async function loadList({ more = false, preferred } = {}) {
  listCall?.abort();
  const signal = (listCall = new AbortController()).signal;
  el("more").disabled = el("refresh").disabled = true;
  const params = new URLSearchParams({ scope: "admin" });
  if (el("filter").value) params.set("status", el("filter").value);
  if (more && nextCursor) params.set("before", nextCursor);
  try {
    const data = await requestRealtime(base, endpoint + "?" + params, { signal });
    if (signal.aborted) return;
    if (!data.canManage) throw Object.assign(new Error("当前账号没有制作后台权限。"), { status: 403 });
    el("login").hidden = true;
    el("workspace").hidden = false;
    el("case-feedback").hidden = false;
    if (!more && el("case-feedback").open) loadCaseFeedback({ refresh: true });
    message("page-status");
    rows = more ? rows.concat(data.requests) : data.requests;
    nextCursor = data.nextCursor;
    renderList();
    if (!more) await selectRequest(preferred || rows[0]?.id || null);
  } catch (error) {
    if (!signal.aborted) handleError("page-status", error);
  } finally {
    if (!signal.aborted) el("more").disabled = el("refresh").disabled = busy;
  }
}

function updateSelection(id) {
  activeId = id;
  const url = new URL(location.href);
  if (id) url.searchParams.set("request", id);
  else url.searchParams.delete("request");
  history.replaceState(null, "", url);
  renderList();
}

function stashDraft() {
  if (current?.status === "in_progress" && !el("production").hidden) {
    drafts.set(current.id, { files: el("files").files, note: el("note").value, version: el("work-version").value });
  }
}

function clearPreviews() {
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  el("file-preview").replaceChildren();
}

function fileSelection() {
  const files = Array.from(el("files").files);
  const mb = 1024 * 1024;
  let error = "";
  if (files.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type))) error = "请选择 JPG、PNG 或 WebP 图片。";
  else if (files.length > 8 || files.some(f => !f.size || f.size > 8 * mb) || files.reduce((sum, f) => sum + f.size, 0) > 16 * mb) {
    error = "请选择 1–8 张有效图片，每张最多 8 MB，合计最多 16 MB。";
  }
  el("deliver").disabled = busy || !files.length || Boolean(error) || !el("work-version").value || el("work-version").disabled;
  return error;
}

function previewFiles() {
  clearPreviews();
  const error = fileSelection();
  message("upload-status", error, Boolean(error));
  if (error) return;
  for (const file of el("files").files) {
    const url = URL.createObjectURL(file);
    previewUrls.push(url);
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.alt = "";
    img.src = url;
    const caption = document.createElement("figcaption");
    caption.textContent = file.name;
    figure.append(img, caption);
    el("file-preview").append(figure);
  }
}

function studioLink(request, versionId) {
  const url = new URL(makeRealtimeStudioUrl(request.workProjectId, versionId));
  url.searchParams.set("refinement", request.id);
  return url.href;
}

function clearWorksheet() {
  worksheetCall?.abort();
  worksheetCall = null;
  el("worksheet").value = "";
  el("worksheet").hidden = el("copy-worksheet").hidden = true;
  message("worksheet-status");
}

function updateWorksheetActions() {
  el("build-worksheet").disabled = busy || Boolean(worksheetCall) || el("work-version").disabled || !el("work-version").value;
  el("copy-worksheet").disabled = busy;
}

async function generateWorksheet() {
  const request = current;
  const versionId = el("work-version").value;
  if (!request?.workProjectId || !versionId || el("build-worksheet").disabled) return;
  clearWorksheet();
  const signal = (worksheetCall = new AbortController()).signal;
  updateWorksheetActions();
  message("worksheet-status", "正在读取制作版本并检查动线、门洞和柜前空间…");
  try {
    const [{ buildRefinementWorksheet }, { version }] = await Promise.all([
      import("./refinement-workflow.js?v=refinement-workflow"),
      requestRealtime(base, `/realtime-projects/${request.workProjectId}/versions/${versionId}`, { signal }),
    ]);
    if (signal.aborted) return;
    const worksheet = await buildRefinementWorksheet(request, version);
    if (signal.aborted) return;
    el("worksheet").value = worksheet;
    el("worksheet").hidden = el("copy-worksheet").hidden = false;
    message("worksheet-status", "工作单已生成，含平面初筛和全屋精修标准。");
  } catch (error) {
    if (!signal.aborted) handleError("worksheet-status", error);
  } finally {
    if (!signal.aborted) worksheetCall = null;
    updateWorksheetActions();
  }
}

async function renderDetail(req, signal) {
  clearWorksheet();
  current = req;
  el("title").textContent = req.projectTitle;
  el("requester").textContent = req.requesterId;
  badge(el("state"), req.status);
  el("scope").textContent = req.roomName || "全屋";
  el("style").textContent = req.styleName;
  el("source").textContent = `V${req.versionNumber} · 修订 ${req.revision}`;
  el("date").textContent = dateLabel(req.createdAt);
  el("brief").textContent = req.brief;
  el("claim").hidden = req.status !== "submitted";
  el("production").hidden = req.status !== "in_progress" || !req.workProjectId;
  el("delivered").hidden = req.status !== "delivered";
  el("detail").hidden = false;
  message("detail-status");
  if (req.status === "delivered") {
    el("delivered-at").textContent = `${dateLabel(req.deliveredAt)} 交付 · ${req.images.length} 张`;
    el("delivery-note").textContent = req.note;
    showRefinementImages(el("images"), req, signal);
  }
  if (req.status !== "in_progress") return;
  if (!req.workProjectId) {
    message("detail-status", "此申请由其他管理员制作中。");
    return;
  }
  const select = el("work-version");
  select.replaceChildren();
  select.disabled = true;
  updateWorksheetActions();
  const draft = drafts.get(req.id);
  el("delivery-form").reset();
  if (draft?.files) el("files").files = draft.files;
  el("note").value = draft?.note || "";
  previewFiles();
  el("open-studio").href = studioLink(req, req.workVersionId);
  try {
    const data = await requestRealtime(base, `/realtime-projects/${req.workProjectId}`, { signal });
    if (signal.aborted) return;
    for (const v of data.versions) {
      const option = new Option(`V${v.number} · 修订 ${v.revision}`, v.id);
      option.dataset.revision = v.revision;
      select.add(option);
    }
    select.value = data.versions.some(v => v.id === draft?.version) ? draft.version : data.project.activeVersionId;
    select.disabled = busy;
    updateWorksheetActions();
    el("open-studio").href = studioLink(req, select.value);
    fileSelection();
  } catch (error) {
    if (!signal.aborted) handleError("upload-status", error);
  }
}

async function selectRequest(id, focus = false) {
  if (busy) return;
  stashDraft();
  detailCall?.abort();
  clearWorksheet();
  const signal = (detailCall = new AbortController()).signal;
  clearPreviews();
  current = null;
  el("detail").hidden = true;
  updateSelection(id);
  if (!id) return;
  message("page-status", "正在读取申请详情…");
  try {
    const data = await requestRealtime(base, `${endpoint}/${encodeURIComponent(id)}`, { signal });
    if (signal.aborted) return;
    if (!data.canManage) throw Object.assign(new Error("当前账号没有制作后台权限。"), { status: 403 });
    message("page-status");
    await renderDetail(data.request, signal);
    if (focus && !signal.aborted) el("title").focus();
  } catch (error) {
    if (!signal.aborted) handleError("page-status", error);
  }
}

function lock(value) {
  busy = value;
  for (const id of ["refresh", "more", "filter", "claim", "files", "note"]) el(id).disabled = value;
  el("work-version").disabled = value || !el("work-version").options.length;
  el("open-studio").inert = value;
  updateWorksheetActions();
  fileSelection();
  renderList();
}

async function processRequest(action, body) {
  if (busy || !current) return;
  const id = current.id;
  listCall?.abort();
  lock(true);
  message("detail-status", action === "claim" ? "正在接单并创建制作副本…" : "正在上传成品图…");
  let updated;
  try {
    ({ request: updated } = await requestRealtime(base, `${endpoint}/${id}/${action}`, { method: "POST", body }));
  } catch (error) {
    handleError("detail-status", error);
  } finally { lock(false); }
  if (!updated) return;
  if (action === "deliver") {
    el("delivery-form").reset();
    clearPreviews();
    drafts.delete(id);
  }
  rows = rows.map(row => row.id === id ? updated : row);
  renderList();
  if (el("filter").value && el("filter").value !== updated.status) {
    el("filter").value = updated.status;
    current = null;
    el("detail").hidden = true;
    await loadList({ preferred: id });
  } else {
    detailCall?.abort();
    const signal = (detailCall = new AbortController()).signal;
    await renderDetail(updated, signal);
  }
  if (current?.id === id && !busy) {
    message("detail-status", action === "claim" ? "已接单，可以进入工作台继续制作。" : "成品已交付，用户可以在申请中查看。");
  }
}

let feedbackCall;
let feedbackCursor = null;
async function loadCaseFeedback({ refresh = false, more = false } = {}) {
  feedbackCall?.abort();
  const signal = (feedbackCall = new AbortController()).signal;
  const select = el("feedback-project");
  const list = el("feedback-entries");
  const moreButton = el("feedback-more");
  if (!more) list.replaceChildren();
  moreButton.hidden = true;
  message("feedback-status", "正在读取案例反馈…");
  try {
    if (refresh) {
      const { projects } = await requestRealtime(base, "/case-feedback", { signal });
      if (signal.aborted) return;
      const previous = select.value;
      select.replaceChildren(...projects.map(p => new Option(`${p.title}（${p.count}）`, p.id)));
      if (projects.some(p => p.id === previous)) select.value = previous;
    }
    if (!select.value) { message("feedback-status", "暂时没有案例反馈。"); return; }
    const params = new URLSearchParams({ project: select.value });
    if (more && feedbackCursor) params.set("before", feedbackCursor);
    const { feedback, nextCursor } = await requestRealtime(base, "/case-feedback?" + params, { signal });
    if (signal.aborted) return;
    for (const entry of feedback) {
      const li = document.createElement("li");
      const meta = document.createElement("small");
      meta.textContent = [`V${entry.versionNumber}`, dateLabel(entry.createdAt), entry.author, entry.roomId, entry.itemId].filter(Boolean).join(" · ");
      const body = document.createElement("p");
      body.className = "preserve-lines";
      body.textContent = entry.message;
      li.append(meta, body);
      list.append(li);
    }
    feedbackCursor = nextCursor;
    moreButton.hidden = !nextCursor;
    message("feedback-status", list.childElementCount ? "" : "此案例暂无反馈。");
  } catch (error) { if (!signal.aborted) handleError("feedback-status", error); }
}

el("case-feedback").ontoggle = () => {
  if (el("case-feedback").open) loadCaseFeedback({ refresh: true });
  else feedbackCall?.abort();
};
el("feedback-project").onchange = () => loadCaseFeedback();
el("feedback-more").onclick = () => loadCaseFeedback({ more: true });
el("refresh").onclick = () => loadList({ preferred: activeId });
el("filter").onchange = () => loadList();
el("more").onclick = () => loadList({ more: true });
el("claim").onclick = () => processRequest("claim");
el("files").onchange = previewFiles;
el("work-version").onchange = () => {
  clearWorksheet();
  if (current?.workProjectId) el("open-studio").href = studioLink(current, el("work-version").value);
  updateWorksheetActions();
  fileSelection();
};
el("build-worksheet").onclick = generateWorksheet;
el("copy-worksheet").onclick = async () => {
  const worksheet = el("worksheet");
  if (worksheet.hidden) return;
  const value = worksheet.value;
  try {
    await navigator.clipboard.writeText(value);
    if (worksheet.value === value) message("worksheet-status", "已复制精修工作单。");
  } catch {
    if (worksheet.value !== value) return;
    worksheet.focus();
    worksheet.select();
    message("worksheet-status", "已选中工作单文字，可手动复制。");
  }
};
el("delivery-form").onsubmit = event => {
  event.preventDefault();
  if (fileSelection() || el("deliver").disabled) return;
  const payload = new FormData();
  for (const file of el("files").files) payload.append("files", file, file.name);
  payload.set("note", el("note").value.trim());
  payload.set("versionId", el("work-version").value);
  payload.set("revision", el("work-version").selectedOptions[0].dataset.revision);
  processRequest("deliver", payload);
};
window.addEventListener("pagehide", () => { listCall?.abort(); detailCall?.abort(); clearWorksheet(); clearPreviews(); });
window.addEventListener("pageshow", event => { if (event.persisted) loadList({ preferred: activeId }); });
loadList({ preferred: requestedId });
