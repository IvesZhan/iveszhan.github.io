// Eight original gouaches share one texture and one matte paper finish.
export async function riverbankPrints(T) {
  const url = new URL("./assets/finishes/riverbank-picture-books.webp", import.meta.url);
  const atlas = await new T.TextureLoader().loadAsync(url.href).catch(() => null);
  if (!atlas) return null;
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  const paper = new T.MeshStandardMaterial({ map: atlas, roughness: .96 });
  const cellW = atlas.image.width / 4, cellH = atlas.image.height / 2;
  return function print(parent, index, width, height) {
    const plane = new T.PlaneGeometry(width, height);
    const uv = plane.attributes.uv;
    // Preserve the drawing's proportions and inset the crop from adjacent pages.
    const cropW = Math.min(cellW - 6, (cellH - 6) * width / height);
    const cropH = cropW * height / width;
    const cx = (index % 4 + .5) / 4, cy = 1 - (Math.floor(index / 4) + .5) / 2;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, cx + (uv.getX(i) - .5) * cropW / atlas.image.width,
        cy + (uv.getY(i) - .5) * cropH / atlas.image.height);
    }
    const face = new T.Mesh(plane, paper);
    face.receiveShadow = true;
    parent.add(face);
    return face;
  };
}
