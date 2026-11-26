import { describeDevice, detectDevice } from '../compute/detect';
import { newRoomCode } from '../net/room';
import { h, mount } from './dom';

export function renderHome(): void {
  const code = h('input', { placeholder: 'lince-azul-42', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const device = h('p', { class: 'muted small' }, 'Detectando tu dispositivo…');

  const join = (e: Event) => {
    e.preventDefault();
    const room = code.value.trim().toLowerCase().replace(/.*#join=/, '');
    if (room) location.hash = `join=${room}`;
  };

  mount(
    h(
      'main',
      { class: 'home' },
      h('h1', {}, '🌗 Equinox'),
      h('p', { class: 'lead' }, 'Convierte los navegadores de la gente en un superordenador. Sin instalar nada, sin servidores propios.'),
      h(
        'div',
        { class: 'card' },
        h('h2', {}, 'Crear un enjambre'),
        h('p', { class: 'muted' }, 'Tu navegador coordina el trabajo y pinta el resultado. Ideal en un portátil con buena conexión.'),
        h('button', { class: 'primary', onclick: () => (location.hash = `host=${newRoomCode()}`) }, 'Crear enjambre'),
      ),
      h(
        'form',
        { class: 'card', onsubmit: join },
        h('h2', {}, 'Unirme a un enjambre'),
        h('p', { class: 'muted' }, 'Pega el código o el enlace que te han pasado.'),
        h('div', { class: 'row' }, code, h('button', { type: 'submit' }, 'Unirme')),
      ),
      device,
    ),
  );

  detectDevice().then((d) => (device.textContent = `Tu dispositivo: ${describeDevice(d)}`));
}
