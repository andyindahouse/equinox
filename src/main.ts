import './style.css';
import { renderHome } from './ui/home';
import { renderSolo } from './ui/solo';
import { renderCoordinator } from './coordinator/view';
import { renderWorker } from './worker/view';

// Rutas por fragmento (#host=sala, #join=sala) para no enviar la sala a ningún servidor.
function route(): void {
  const params = new URLSearchParams(location.hash.slice(1));
  const host = params.get('host');
  const join = params.get('join');
  if (params.has('solo')) renderSolo();
  else if (host) renderCoordinator(host);
  else if (join) renderWorker(join);
  else renderHome();
}

window.addEventListener('hashchange', () => location.reload());
route();
