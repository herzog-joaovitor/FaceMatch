// Canvas helpers for turning webcam frames and photos into uploadable JPEGs.

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't encode the image"))),
      "image/jpeg",
      0.9,
    ),
  );
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  mirror: boolean,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  if (mirror) {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** Capture the current frame of a playing video, mirrored like the on-screen preview. */
export function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  return canvasToBlob(drawToCanvas(video, video.videoWidth, video.videoHeight, true));
}

/** Return a mirrored, slightly smaller copy, so a sample isn't byte-identical to the original. */
export async function mirroredCopy(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  const scale = 0.85;
  const canvas = drawToCanvas(
    bitmap,
    Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale),
    true,
  );
  bitmap.close();
  return canvasToBlob(canvas);
}

/**
 * Crop a region of the current video frame (in video pixels, unmirrored), scaled down so its
 * longer side is at most ``maxSide`` pixels.
 */
export function captureRegion(
  video: HTMLVideoElement,
  region: { x: number; y: number; w: number; h: number },
  maxSide = 480,
): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(region.w, region.h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(region.w * scale);
  canvas.height = Math.round(region.h * scale);
  canvas
    .getContext("2d")!
    .drawImage(video, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas);
}
