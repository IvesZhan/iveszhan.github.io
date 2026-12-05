// SPDX-License-Identifier: GPL-3.0-or-later
import { Dwg_File_Type, LibreDwg } from "./vendor/libredwg-0.9.9/dist/libredwg-web.js";

self.addEventListener("message", async ({ data }) => {
  let parser;
  let drawing;
  try {
    const wasmDirectory = new URL("./vendor/libredwg-0.9.9/wasm", import.meta.url).href;
    parser = await LibreDwg.create(wasmDirectory);
    drawing = parser.dwg_read_data(data, Dwg_File_Type.DWG);
    if (!drawing) throw new Error("DWG decode failed");
    const database = parser.convert(drawing);
    const svg = parser.dwg_to_svg(database);
    self.postMessage({ svg });
  } catch {
    self.postMessage({ error: "无法读取此 DWG 的模型空间，请重新导出 DWG 或改用 DXF、PDF。" });
  } finally {
    if (drawing) parser.dwg_free(drawing);
  }
}, { once: true });
