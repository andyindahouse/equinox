import type { TileFormat } from '../net/protocol';

let canvas: OffscreenCanvas | null = null;

// JPEG reduce cada trozo de 16 KB (RGBA) a ~3–5 KB: el coordinador recibe todo el tráfico.
export async function encodeTile(px: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): Promise<{ format: TileFormat; data: ArrayBuffer }> {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      if (!canvas) canvas = new OffscreenCanvas(w, h);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.putImageData(new ImageData(px, w, h), 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
        if (blob.type === 'image/jpeg') return { format: 'jpeg', data: await blob.arrayBuffer() };
      }
    } catch {
      canvas = null;
    }
  }
  return { format: 'rgba', data: px.buffer };
}

export async function decodeTile(format: TileFormat, data: ArrayBuffer, w: number, h: number): Promise<CanvasImageSource | ImageData> {
  if (format === 'jpeg') return createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
  return new ImageData(new Uint8ClampedArray(data), w, h);
}
