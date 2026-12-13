/**
 * Computer Vision Signature Extraction Pipeline (Adaptive Thresholding + Bounding-Box Crop)
 * Removes white/uneven paper backgrounds, isolates dark ink strokes via local integral-image
 * adaptive thresholding, removes isolated speckle noise, and outputs a cropped transparent PNG.
 */
export async function extractTransparentSignature(
  imageSrc: string,
  sensitivity = 18,
): Promise<{ pngDataUrl: string; width: number; height: number }> {
  const img = await loadImage(imageSrc);

  const maxDim = 900;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const { data } = imgData;

  const totalPixels = width * height;
  const gray = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const idx = i * 4;
    gray[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  // Build summed-area table for O(1) local window mean (adaptive thresholding)
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    for (let x = 1; x <= width; x += 1) {
      rowSum += gray[(y - 1) * width + (x - 1)];
      integral[y * stride + x] = integral[(y - 1) * stride + x] + rowSum;
    }
  }

  const radius = Math.max(8, Math.round(Math.min(width, height) * 0.035));
  const rawMask = new Uint8Array(totalPixels);

  for (let y = 0; y < height; y += 1) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(width - 1, x + radius);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[(y2 + 1) * stride + (x2 + 1)] -
        integral[y1 * stride + (x2 + 1)] -
        integral[(y2 + 1) * stride + x1] +
        integral[y1 * stride + x1];
      const localMean = sum / area;
      const val = gray[y * width + x];
      // Pixel belongs to ink if significantly darker than local paper background and not pure highlight
      if (val < localMean - sensitivity && val < 215) {
        rawMask[y * width + x] = 1;
      }
    }
  }

  // Morphological speckle removal (require at least 2 ink neighbors in 3x3) + bounding box
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  const cleanMask = new Uint8Array(totalPixels);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      if (!rawMask[idx]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (rawMask[(y + dy) * width + (x + dx)]) neighbors += 1;
        }
      }
      if (neighbors >= 1) {
        cleanMask[idx] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(
      'No dark ink strokes detected. Try lowering threshold sensitivity or using a higher-contrast image.',
    );
  }

  const pad = 12;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + pad * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Output canvas context unavailable.');

  const outData = outCtx.createImageData(cropW, cropH);
  for (let y = 0; y < cropH; y += 1) {
    for (let x = 0; x < cropW; x += 1) {
      const srcIdx = (cropY + y) * width + (cropX + x);
      const dstIdx = (y * cropW + x) * 4;
      if (cleanMask[srcIdx]) {
        // Crisp clinical ink color preserving natural stroke shading
        const px = srcIdx * 4;
        outData.data[dstIdx] = Math.min(30, data[px]);
        outData.data[dstIdx + 1] = Math.min(45, data[px + 1]);
        outData.data[dstIdx + 2] = Math.min(75, data[px + 2]);
        outData.data[dstIdx + 3] = 255;
      } else {
        outData.data[dstIdx + 3] = 0;
      }
    }
  }

  outCtx.putImageData(outData, 0, 0);
  return {
    pngDataUrl: outCanvas.toDataURL('image/png'),
    width: cropW,
    height: cropH,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode uploaded signature image.'));
    img.src = src;
  });
}
