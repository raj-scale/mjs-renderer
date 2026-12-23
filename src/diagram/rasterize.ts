/**
 * An SVG image as a PNG, so a shared icon can be used as an image prop (props are raster images). Drawn through an `<img>`, which never
 * runs an SVG's scripts. The longer side is `size` pixels.
 */
export async function svgToPng(svg: Blob, size = 512): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([await svg.text()], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w0 = img.naturalWidth || 256, h0 = img.naturalHeight || 256;
    const k = size / Math.max(w0, h0);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * k));
    canvas.height = Math.max(1, Math.round(h0 * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("The browser cannot draw the image.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("The image could not be converted."))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
