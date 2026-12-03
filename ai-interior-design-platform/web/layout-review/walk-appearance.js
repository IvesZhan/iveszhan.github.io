import * as THREE from "./vendor/three.module.min.js";
import { stylePalettes } from "./style-palettes.js";

function swatch(color) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = color;
    context.fillRect(0, 0, 2, 2);
  }
  return canvas;
}

function materialTint(color, strength) {
  return new THREE.Color(0xffffff).lerp(new THREE.Color(color), strength).getHex();
}

export function createWalkAppearance(styleId, onChanged, { visualProfile, collection } = {}) {
  const cream = styleId === "cream";
  const v6 = cream && visualProfile === "cream-v6";
  const palette = collection ? [0xf3ece2, 0xbfa98c, 0xeae2d5, 0xd5cbbb] : v6 ? [0xf5d9bb, 0xca9e73, 0xddc5ab, 0xd2bfaa] : (stylePalettes[styleId] || stylePalettes.cream);
  const [wall, wood, tile, trim] = palette;
  const loader = new THREE.ImageLoader();
  const textures = [];
  const pending = [];
  const missingMaps = [];
  const normalPlaceholder = swatch("#8080ff");
  const roughnessPlaceholder = swatch("#dddddd");
  let disposed = false;

  function texture(name, placeholder, colorSpace) {
    const map = new THREE.CanvasTexture(placeholder);
    map.colorSpace = colorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    textures.push(map);
    const url = new URL(`./assets/finishes/${name}.jpg`, import.meta.url);
    pending.push(new Promise((settle) => {
      loader.load(url.href, (source) => {
        settle();
        if (disposed) return;
        // WebGL allocates immutable storage at the dimensions of the initial swatch.
        map.dispose();
        map.source = new THREE.Source(source);
        map.needsUpdate = true;
        onChanged?.();
      }, undefined, () => { missingMaps.push(name); settle(); });
    }));
    return map;
  }

  function surface(name, { color, fallback, repeatM, roughness, relief }, slot) {
    const spec = collection?.finishes[slot];
    if (spec) ({ maps: name, repeatM, roughness } = spec);
    return {
      color, repeatM, roughness,
      map: texture(`${name}-color`, swatch(fallback), THREE.SRGBColorSpace),
      roughnessMap: texture(`${name}-roughness`, roughnessPlaceholder, THREE.NoColorSpace),
      normalMap: texture(`${name}-normal`, normalPlaceholder, THREE.NoColorSpace),
      normalScale: new THREE.Vector2(relief, relief),
    };
  }

  const parquet = surface("oak-plank", {
    color: materialTint(wood, 0.2), fallback: "#c0ad91", repeatM: [2.08, 2.08], roughness: 0.85, relief: 0.28,
  }, "wood");
  const wetTile = surface("wet-tile", {
    color: materialTint(tile, 0.26), fallback: "#d5ccbd", repeatM: [1.2, 1.2], roughness: 0.9, relief: 0.51,
  }, "wet");
  const plaster = surface("chalk-plaster", {
    color: materialTint(wall, v6 ? 0.76 : 0.52), fallback: "#eeebe4", repeatM: [1, 1], roughness: 0.98, relief: 0.06,
  }, "wall");
  const stone = surface("ivory-stone", {
    color: materialTint(tile, 0.12), fallback: "#d8d2c7", repeatM: [1.35, 1.35], roughness: 0.82, relief: 0.14,
  });
  const millwork = surface("oak-veneer", {
    color: materialTint(wood, 0.27), fallback: "#ad9779", repeatM: [1.8, 1.8], roughness: 0.88, relief: 0.23,
  });
  const porcelain = collection ? surface("apricot-porcelain-800", {
    color: 0xffffff, fallback: "#e6dccd", relief: .14,
  }, "tile") : {
    ...stone, color: materialTint(v6 ? 0xf1ba90 : 0xe5cdb4, v6 ? 0.70 : 0.58), roughness: v6 ? 0.55 : 0.61,
    normalScale: new THREE.Vector2(0.11, 0.11), tileSizeM: 0.90,
  };
  const rug = cream ? surface("woven-cream-rug", {
    color: collection ? 0xf8f4ec : v6 ? 0xdbc0a6 : materialTint(0xc8af95, 0.28), fallback: "#c8b6a0",
    repeatM: [1.7, 1.7], roughness: 0.97, relief: v6 ? 0.75 : 0.62,
  }, "rug") : null;
  const travertine = v6 ? texture("v6-honed-travertine-color", swatch("#d8bc99"), THREE.SRGBColorSpace) : null;
  const furnitureStone = travertine ? {
    color: 0xfffaf2, repeatM: [0.70, 0.70], roughness: 0.66, map: travertine, bumpMap: travertine, bumpScale: 0.00085,
  } : stone;

  return {
    cream, collection, missingMaps, visualProfile, wall, trim, ceiling: collection ? 0xf6f2eb : v6 ? 0xf6e5ce : cream ? 0xf3eadc : 0xf6f3ed,
    stone, furnitureStone, wood: millwork, rug,
    ready: Promise.all(pending),
    floor(room) {
      const key = `${room?.name} ${room?.id}`;
      if (collection && room?.editorMaterial) {
        switch (room.editorMaterial) {
          case "wood": return parquet;
          case "walnut": return { ...parquet, color: 0x95765d };
          case "antislip": return wetTile;
          case "tile800": return porcelain;
          case "tile600": return { ...porcelain, repeatM: [1.2, 1.2] };
          case "marble": return stone;
          case "terrazzo": return wetTile;
          case "carpet": return rug;
        }
      }
      if (/卫|bath|toilet/i.test(key) || (!cream && /厨|kitchen/i.test(key))) return wetTile;
      const bedroom = /卧|儿童|bed/i.test(key) && !/过道|走廊|corridor|hall/i.test(key);
      return cream && !bedroom ? porcelain : parquet;
    },
    wallFinish(room) {
      return /卫|浴|bath|toilet/i.test(`${room?.name} ${room?.id}`) ? wetTile : plaster;
    },
    dispose() {
      disposed = true;
      textures.forEach((texture) => texture.dispose());
    },
  };
}
