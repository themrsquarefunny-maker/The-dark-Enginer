// apps/editor/blocklibrary.js — full-screen block selection interface.
// A complete screen (not a popup) that covers the whole workspace: header
// with back button and search, organized categories with visual previews,
// compatibility states with explanations, and touch-friendly cards.
// Pure UI: the caller supplies the (possibly disabled) item list and the
// pick callback, so compatibility rules stay in one place.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';

export function openBlockLibrary({ items, title = 'Block Library', subtitle = '', onPick } = {}){
  let closed = false;
  const search = el('input', {
    class:'input lib-search-in', type:'search', placeholder:'Search blocks…',
    'aria-label':'Search blocks',
  });

  const groups = el('div', { class:'bl-body' });

  function card(it){
    const disabled = !!it.disabled;
    const c = el('button', {
      class:'bl-card' + (disabled ? ' disabled' : ''),
      type:'button', disabled,
      'aria-label': it.label + (disabled ? ' (unavailable: ' + it.reason + ')' : ''),
      onclick: () => {
        if(disabled || closed) return;
        close();
        if(onPick) onPick(it);
      },
    },
      el('span', { class:'bl-preview' }, previewEl(it)),
      el('span', { class:'bl-main' },
        el('span', { class:'bl-name', text: it.label }),
        el('span', { class:'bl-desc', text: it.reason ? it.reason : it.description })),
      el('span', { class:'bl-state' },
        disabled
          ? el('span', { class:'bl-unavail', html: icon('alert', 15) })
          : el('span', { class:'bl-add', html: icon('plus', 15) }))
    );
    return c;
  }

  function render(filter){
    clear(groups);
    const q = String(filter || '').trim().toLowerCase();
    const cats = [
      { id:'function', label:'Function blocks', note:'Structure and entry points of the script' },
      { id:'content', label:'Content blocks', note:'Placed inside functions or the declaration area' },
    ];
    let any = false;
    for(const cat of cats){
      const list = items.filter(it => it.category === cat.id
        && (!q || (it.label + ' ' + it.description).toLowerCase().includes(q)));
      if(!list.length) continue;
      any = true;
      groups.append(
        el('div', { class:'bl-cat' },
          el('div', { class:'bl-cat-head' },
            el('span', { class:'sect-label', text: cat.label }),
            el('span', { class:'hint', text: cat.note })),
          el('div', { class:'bl-grid' }, ...list.map(card)))
      );
    }
    if(!any){
      groups.append(el('div', { class:'np-empty' },
        el('div', { text:'No blocks match' }),
        el('div', { class:'hint', text:'Try a different search term.' })));
    }
  }
  search.addEventListener('input', () => render(search.value));

  const backBtn = el('button', { class:'btn ghost', type:'button',
    html: icon('back', 16) + '<span>Back</span>', onclick: () => close() });

  const overlay = el('div', { class:'blklib', role:'dialog', 'aria-modal':'true', 'aria-label': title },
    el('header', { class:'bl-head' },
      backBtn,
      el('div', { class:'bl-title-wrap' },
        el('div', { class:'bl-title', text: title }),
        subtitle ? el('div', { class:'hint', text: subtitle }) : null),
      search),
    groups);

  function onEsc(e){ if(e.key === 'Escape'){ e.stopPropagation(); close(); } }
  function close(){
    if(closed) return;
    closed = true;
    document.removeEventListener('keydown', onEsc, true);
    overlay.remove();
  }
  document.addEventListener('keydown', onEsc, true);
  document.body.append(overlay);
  requestAnimationFrame(() => search.focus());
  render('');

  return { close };
}

// Small non-interactive block preview rendered inside a library card.
function previewEl(it){
  const text = it.preview || it.label;
  return el('span', { class:'blk-mini', text });
}
