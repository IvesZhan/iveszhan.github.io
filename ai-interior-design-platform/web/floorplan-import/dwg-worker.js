// SPDX-License-Identifier: GPL-3.0-or-later
import { Dwg_File_Type, LibreDwg } from "./vendor/libredwg-0.9.9/dist/libredwg-web.js";

import { extractDwgEvidence, paddedDwgViewBox } from "./dwg-evidence.js?v=native-opening-returns";

self.addEventListener("message", async ({ data: { bytes, dxf } }) => {
  let parser;
  let drawing;
  try {
    const wasmDirectory = new URL("./vendor/libredwg-0.9.9/wasm", import.meta.url).href;
    parser = await LibreDwg.create(wasmDirectory);
    drawing = parser.dwg_read_data(bytes, dxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
    if (!drawing) throw new Error("CAD decode failed");
    const database = parser.convert(drawing);
    const svg = parser.dwg_to_svg(database);
    let evidence;
    const attributes = svg.match(/\bviewBox="([^"]+)"/)?.[1].trim().split(/\s+/).map(Number);
    if (attributes?.length === 4 && attributes.every(Number.isFinite) && attributes[2] > 0 && attributes[3] > 0) {
      try { evidence = extractDwgEvidence(database, paddedDwgViewBox(attributes)); }
      catch { /* The preview still supports recognition when native evidence is unavailable. */ }
    }
    self.postMessage({ svg, evidence });
  } catch {
    self.postMessage({ error: "无法读取此 CAD 图纸的模型空间，请重新导出或改用 PDF。" });
  } finally {
    if (drawing) parser.dwg_free(drawing);
  }
}, { once: true });
