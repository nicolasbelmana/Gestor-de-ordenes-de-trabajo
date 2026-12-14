export async function compressImage(file: File, maxBytes = 250 * 1024): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo procesar la imagen");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  let quality = 0.82;
  let result = await canvasToBlob(canvas, "image/webp", quality);
  while (result.size > maxBytes && quality > 0.45) {
    quality -= 0.1;
    result = await canvasToBlob(canvas, "image/webp", quality);
  }
  bitmap.close();
  return result;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("No se pudo comprimir la imagen")),
      type,
      quality
    );
  });
}
