import QRCode from 'qrcode';
import { h } from './dom';

export function qrCanvas(text: string, size: number): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'qr' });
  void QRCode.toCanvas(canvas, text, { width: size, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0b0d17', light: '#ffffff' } });
  return canvas;
}

// QR a pantalla completa: pensado para compartir pantalla en Teams y que la gente lo escanee desde su móvil.
export function showBigQr(url: string, room: string, extra?: HTMLElement): void {
  const size = Math.min(window.innerWidth, window.innerHeight) * 0.7;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  const overlay = h(
    'div',
    { class: 'qr-overlay', onclick: close },
    h('h2', {}, 'Escanea y aporta tu dispositivo'),
    qrCanvas(url, Math.round(size)),
    h('p', { class: 'qr-url' }, `${location.host}  ·  código `, h('strong', {}, room)),
    extra,
  );
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
}
