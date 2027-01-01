// ui/modal.js — modal dialogs and popovers (focus-aware, dismissible).
import { el, clear, clamp } from './dom.js';
import { icon } from './icons.js';

let overlay = null;

function ensureOverlay(){
  if(overlay) return overlay;
  overlay = el('div', { class:'mo', role:'dialog', 'aria-modal':'true' });
  document.body.append(overlay);
  return overlay;
}

export function openModal({ title, body, actions = [], onClose, dismissible = true, wide = false } = {}){
  const ov = ensureOverlay();
  clear(ov);
  let closed = false;
  const close = () => {
    if(closed) return;
    closed = true;
    document.removeEventListener('keydown', onEsc, true);
    ov.remove();
    overlay = null;
    if(onClose) onClose();
  };
  const onEsc = (e) => { if(e.key === 'Escape' && dismissible){ e.stopPropagation(); close(); } };

  const head = el('div', { class:'mo-head' },
    el('div', { class:'mo-title', text: title || '' }),
    dismissible ? el('button', { class:'btn ghost iconbtn sm', type:'button', 'aria-label':'Close', html: icon('close', 16), onclick: close }) : null
  );
  const bodyEl = el('div', { class:'mo-body' });
  if(body) bodyEl.append(body);
  const actionsEl = el('div', { class:'mo-actions' });
  let primaryBtn = null;
  for(const a of actions){
    if(!a) continue;
    const b = el('button', {
      class: 'btn ' + (a.kind || 'ghost'),
      type: 'button',
      text: a.label,
      onclick: () => a.onClick ? a.onClick(close) : close(),
    });
    if(a.kind === 'primary') primaryBtn = b;
    actionsEl.append(b);
  }
  const box = el('div', { class:'modal', style: wide ? { maxWidth:'560px' } : {} }, head, bodyEl, actionsEl);
  ov.append(box);
  if(dismissible){
    ov.addEventListener('pointerdown', (e) => { if(e.target === ov) close(); });
    document.addEventListener('keydown', onEsc, true);
  }
  requestAnimationFrame(() => {
    const first = box.querySelector('input, textarea, select') || primaryBtn || box.querySelector('button');
    if(first) first.focus();
  });
  return { close, root: box };
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel' } = {}){
  return new Promise((res) => {
    let done = false;
    openModal({
      title,
      body: el('p', { class:'confirm-msg', text: message }),
      actions: [
        { label: cancelLabel, kind:'ghost', onClick: (c) => { done = true; c(); res(false); } },
        { label: confirmLabel, kind:'primary', onClick: (c) => { done = true; c(); res(true); } },
      ],
      onClose: () => { if(!done) res(false); },
    });
  });
}

export function promptDialog({ title, label = 'Name', value = '', placeholder = '', confirmLabel = 'Save', validate } = {}){
  return new Promise((res) => {
    let done = false;
    let submit = null;
    const errRef = el('div', { class:'form-err' });
    const inputRef = el('input', { class:'input', type:'text', maxlength:'60', value, placeholder });
    const body = el('div', {},
      el('div', { class:'field' },
        el('label', { class:'field-label', text: label }),
        inputRef
      ),
      errRef
    );
    const m = openModal({
      title,
      body,
      actions: [
        { label:'Cancel', kind:'ghost', onClick: (c) => { done = true; c(); res(null); } },
        { label: confirmLabel, kind:'primary', onClick: () => submit && submit() },
      ],
      onClose: () => { if(!done) res(null); },
    });
    submit = () => {
      const v = inputRef.value.trim();
      const err = validate ? validate(v) : (v ? null : 'Please enter a value.');
      if(err){ errRef.textContent = err; inputRef.focus(); return; }
      done = true;
      m.close();
      res(v);
    };
    inputRef.addEventListener('keydown', (e) => {
      if(e.key === 'Enter'){ e.preventDefault(); submit(); }
    });
    requestAnimationFrame(() => inputRef.focus());
  });
}

// Popover menu anchored to a button. Items: {label, icon, onClick, danger, disabled}
// | {type:'sep'} | {type:'label', label} (non-clickable section header).
export function openPopover(anchor, items, { align = 'end' } = {}){
  const pop = el('div', { class:'pop', role:'menu' });
  for(const it of items){
    if(!it) continue;
    if(it.type === 'sep'){ pop.append(el('div', { class:'pop-sep' })); continue; }
    if(it.type === 'label'){ pop.append(el('div', { class:'pop-label', text: it.label })); continue; }
    const b = el('button', { class:'pop-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : ''), type:'button', role:'menuitem' });
    if(it.disabled) b.disabled = true;
    if(it.icon) b.append(el('span', { html: icon(it.icon, 15) }));
    b.append(el('span', { text: it.label }));
    b.addEventListener('click', () => { if(it.disabled) return; close(); if(it.onClick) it.onClick(); });
    pop.append(b);
  }
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = align === 'end' ? r.right - pw : r.left;
  let top = r.bottom + 6;
  left = clamp(left, 8, window.innerWidth - pw - 8);
  if(top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  const close = () => {
    document.removeEventListener('pointerdown', onOut, true);
    document.removeEventListener('keydown', onEsc, true);
    window.removeEventListener('resize', close);
    pop.remove();
  };
  const onOut = (e) => {
    if(!pop.contains(e.target) && !anchor.contains(e.target)) close();
  };
  const onEsc = (e) => { if(e.key === 'Escape'){ e.stopPropagation(); close(); } };
  setTimeout(() => {
    document.addEventListener('pointerdown', onOut, true);
    document.addEventListener('keydown', onEsc, true);
    window.addEventListener('resize', close);
  }, 0);
  return close;
}
