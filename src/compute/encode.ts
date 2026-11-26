import type { TileFormat } from '../net/protocol';

// JPEG reduce cada trozo de 16 KB (RGBA) a ~3–5 KB: el coordinador recibe todo el tráfico.
// Un lienzo por llamada: las compresiones se solapan con el cálculo del trozo siguiente.
export async function encodeTile(px: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): Promise<{ format: TileFormat; data: ArrayBuffer }> {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.putImageData(new ImageData(px, w, h), 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
        if (blob.type === 'image/jpeg') return { format: 'jpeg', data: await blob.arrayBuffer() };
      }
    } catch {
      // Sin JPEG: se envía en RGBA.
    }
  }
  return { format: 'rgba', data: px.buffer };
}

export async function decodeTile(format: TileFormat, data: ArrayBuffer, w: number, h: number): Promise<CanvasImageSource | ImageData> {
  if (format === 'jpeg') return createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
  return new ImageData(new Uint8ClampedArray(data), w, h);
}
