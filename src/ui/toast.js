// ui/toast.js — lightweight transient feedback (opacity/transform only).
import { icon } from './icons.js';

let host = null;

function ensureHost(){
  if(host) return host;
  host = document.createElement('div');
  host.className = 'toasts';
  document.body.append(host);
  return host;
}

export function toast(message, { kind = 'info', timeout = 2600 } = {}){
  const h = ensureHost();
  const iconName = kind === 'success' ? 'check' : kind === 'warn' ? 'alert' : 'info';
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = `<span class="t-ic">${icon(iconName, 14)}</span>`;
  const span = document.createElement('span');
  span.textContent = message;
  t.append(span);
  h.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, timeout);
}
