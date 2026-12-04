/**
 * Converts any browser-readable image File/Blob (PNG, JPG, WebP, GIF, clipboard paste)
 * into a crisp, compact JPEG Data URL (max 240x240 on white background, ~8-18KB)
 * so it embeds cleanly in pdf-lib while keeping Supabase DB usage ultra-light.
 */
export async function normalizeImageFileToDataUrl(fileOrBlob, maxDim = 240) {
  const objectUrl = URL.createObjectURL(fileOrBlob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image file'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function extractClipboardImageFile(clipboardData) {
  if (!clipboardData?.items) return null;
  for (const item of clipboardData.items) {
    if (item.type && item.type.startsWith('image/')) {
      return item.getAsFile();
    }
  }
  return null;
}
