import { APP_CONFIG } from "./config.js";
import { REALTIME_SESSION_KEY } from "./realtime-projects.js";

export function showRefinementImages(container, { id, images }, signal) {
  container.replaceChildren();
  for (const file of images) {
    const item = document.createElement("details");
    item.className = "refinement-image";
    const heading = document.createElement("summary");
    const filename = document.createElement("strong");
    filename.textContent = file.name;
    const size = document.createElement("small");
    size.textContent = file.size < 1024 * 1024 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`;
    heading.append(filename, size);
    const content = document.createElement("div");
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "重新加载";
    retry.hidden = true;
    content.append(status, retry);
    item.append(heading, content);
    container.append(item);

    let loading = false;
    let blobUrl;
    async function load() {
      if (loading || blobUrl || !item.open || signal.aborted) return;
      loading = true;
      retry.hidden = true;
      status.textContent = "正在打开图片…";
      try {
        const token = sessionStorage.getItem(REALTIME_SESSION_KEY);
        if (!token) throw new Error("请重新登录后查看图片。");
        const base = APP_CONFIG.api.realtimeBaseUrl.replace(/\/$/, "");
        const response = await fetch(`${base}/api/v1/refinement-requests/${encodeURIComponent(id)}/images/${encodeURIComponent(file.id)}`, {
          signal, headers: { Authorization: `Bearer ${token}` }, redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.detail || "图片暂时无法读取。");
        }
        if (!/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get("Content-Type") || "")) {
          throw new Error("服务器返回的图片格式无效。");
        }
        const blob = await response.blob();
        if (signal.aborted) return;
        blobUrl = URL.createObjectURL(blob);
        signal.addEventListener("abort", () => URL.revokeObjectURL(blobUrl), { once: true });
        const image = document.createElement("img");
        image.src = blobUrl;
        image.alt = file.name;
        const original = document.createElement("a");
        original.href = blobUrl;
        original.target = "_blank";
        original.rel = "noopener";
        original.textContent = "查看原寸";
        const download = document.createElement("a");
        download.href = blobUrl;
        download.download = file.name;
        download.textContent = "下载原图";
        const actions = document.createElement("div");
        actions.className = "refinement-image-actions";
        actions.append(original, download);
        content.replaceChildren(image, actions);
      } catch (error) {
        if (signal.aborted) return;
        status.textContent = error.message || "图片暂时无法读取。";
        retry.hidden = false;
      } finally {
        loading = false;
      }
    }
    item.addEventListener("toggle", load, { signal });
    retry.addEventListener("click", load, { signal });
  }
}
