// The published snapshot belongs to this specific project revision.
export const benchmarkProjectId = "rt-9130433aaa4e4d669c901915200a079c";
export const benchmarkVersionId = "rv-0e08fc69f26140cb9f7048fafeb74ded";

export function benchmarkSchemeUrl(sceneUrl) {
  const url = new URL("./", import.meta.url);
  url.searchParams.set("project", benchmarkProjectId);
  url.searchParams.set("version", benchmarkVersionId);
  if (sceneUrl) {
    const mode = sceneUrl.searchParams.get("mode");
    if (mode === "walk" || mode === "overview") url.searchParams.set("mode", mode);
    const view = new URLSearchParams(sceneUrl.hash.slice(1)).get("view");
    if (view) url.hash = new URLSearchParams({view});
  }
  return url;
}
