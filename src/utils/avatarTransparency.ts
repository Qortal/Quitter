const SOLID_BLACK_MAX = 24;
const SOFT_BLACK_MAX = 64;

/** Knock near-black pixels out of an avatar so logo-style PNGs sit cleanly on the chrome. */
export function knockOutNearBlackPixels(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 0) continue;

    const brightest = Math.max(data[i], data[i + 1], data[i + 2]);
    if (brightest <= SOLID_BLACK_MAX) {
      data[i + 3] = 0;
      continue;
    }
    if (brightest < SOFT_BLACK_MAX) {
      data[i + 3] = Math.round(
        alpha * ((brightest - SOLID_BLACK_MAX) / (SOFT_BLACK_MAX - SOLID_BLACK_MAX))
      );
    }
  }
}

export function knockOutNearBlackFromImage(
  img: CanvasImageSource & { naturalWidth?: number; width?: number; naturalHeight?: number; height?: number }
): string | null {
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;
  if (!width || !height) return null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, width, height);
    const image = ctx.getImageData(0, 0, width, height);
    knockOutNearBlackPixels(image.data);
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
