// apps/editor/assetpicker.js — full-screen project Assets browser (0.3.8).
// One consistent interface for: importing image resources (PNG/JPG/JPEG/
// WEBP), browsing with exact filenames and extensions, selecting an asset
// (resource pickers), replacing content in place, and removing assets that
// are provably unused. Deletion is user-initiated only — nothing is removed
// automatically, and in-use assets are blocked with an explanation.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { confirmDialog } from '../../ui/modal.js';
import { bus } from '../../core/events.js';
import {
  listProjectAssets, backendName,
} from '../../core/storage.js';
import {
  importImageFile, replaceAsset, removeUnusedAsset, resolveAssetUrl,
  scanProjectRefs, makeRef, ACCEPT_ATTR,
} from '../../core/assets.js';

function fmtSize(bytes){
  if(bytes == null) return '';
  if(bytes < 1024) return bytes + ' B';
  if(bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

export function openAssetBrowser({ project, mode = 'manage', currentRef = null, onPick } = {}){
  let closed = false;
  const refs = scanProjectRefs(project);

  const importBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>Import images</span>' });
  const fileIn = el('input', { type:'file', accept: ACCEPT_ATTR, multiple:true, style:{ display:'none' } });
  importBtn.addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', async () => {
    const files = [...(fileIn.files || [])];
    fileIn.value = '';
    if(!files.length) return;
    let okN = 0, failN = 0;
    for(const f of files){
      try{
        await importImageFile(project.id, f);
        okN++;
      }catch(err){
        failN++;
        if(err && err.code === 'unsupported-format') toast('"' + f.name + '" is not PNG/JPG/JPEG/WEBP.', { kind:'warn' });
        else toast('Could not import "' + f.name + '".', { kind:'warn' });
      }
    }
    if(okN){
      toast(okN + (okN === 1 ? ' asset imported.' : ' assets imported.'), { kind:'success' });
      bus.emit('assets:changed', { projectId: project.id });
      render('');
    }
    if(failN && !okN) render('');
  });

  const search = el('input', {
    class:'input lib-search-in', type:'search', placeholder:'Search assets…', 'aria-label':'Search assets',
  });

  const grid = el('div', { class:'as-body' });

  function card(asset){
    const ref = makeRef(asset.name);
    const used = refs.get(ref) || 0;
    const isCurrent = currentRef === ref;
    const thumb = el('div', { class:'as-thumb' });
    resolveAssetUrl(project.id, ref).then((url) => {
      if(closed) return;
      if(url) thumb.append(el('img', { src:url, alt:asset.name, decoding:'async' }));
      else thumb.append(el('span', { class:'as-thumb-missing', html: icon('alert', 22) }));
    }).catch(() => {});

    const pickBtn = (mode === 'pick')
      ? el('button', { class:'btn sm' + (isCurrent ? ' ghost' : ''), type:'button',
          disabled: isCurrent,
          onclick: () => { if(closed) return; close(); if(onPick) onPick({ asset, ref }); } },
          el('span', { text: isCurrent ? 'Selected' : 'Select' }))
      : null;

    const replaceBtn = el('button', { class:'btn ghost sm', type:'button', title:'Replace file content (same name, references stay valid)',
      html: icon('pencil', 13) + '<span>Replace</span>',
      onclick: () => replaceFlow(asset) });
    const delBtn = el('button', { class:'btn ghost sm', type:'button', title: used
        ? 'In use by ' + used + (used === 1 ? ' reference' : ' references') + ' — cannot be removed'
        : 'Not referenced anywhere — safe to remove',
      html: icon('trash', 13) + '<span>Remove</span>',
      disabled: used > 0,
      onclick: () => removeFlow(asset) });

    const c = el('div', { class:'as-card' + (isCurrent ? ' current' : '') },
      thumb,
      el('div', { class:'as-main' },
        el('div', { class:'as-name', text: asset.name }),
        el('div', { class:'as-meta', text:
          '.' + asset.ext + ' · ' + fmtSize(asset.size)
          + (asset.w ? (' · ' + asset.w + '×' + asset.h) : '')
          + (used ? (' · used ×' + used) : ' · unused') })),
      el('div', { class:'as-actions' },
        ...(pickBtn ? [pickBtn] : []),
        mode === 'manage' ? replaceBtn : null,
        mode === 'manage' ? delBtn : null));
    return c;
  }

  async function replaceFlow(asset){
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = ACCEPT_ATTR;
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if(!f) return;
      try{
        const r = await replaceAsset(project.id, asset.id, f);
        if(r.ok){
          toast('"' + asset.name + '" replaced — references stay valid.', { kind:'success' });
          bus.emit('assets:changed', { projectId: project.id });
          render('');
        } else toast(r.reason, { kind:'warn' });
      }catch(err){
        toast(err && err.code === 'unsupported-format'
          ? 'The file is not PNG/JPG/JPEG/WEBP.' : 'Could not replace the asset.', { kind:'warn' });
      }
    };
    inp.click();
  }

  async function removeFlow(asset){
    const ok = await confirmDialog({
      title:'Remove asset?',
      message:`"${asset.name}" will be removed from the project assets. Shared binary data still referenced by other projects is never removed.`,
      confirmLabel:'Remove asset',
    });
    if(!ok) return;
    const r = await removeUnusedAsset(project, asset.id);
    if(r.ok){
      toast('Asset removed.', { kind:'success' });
      bus.emit('assets:changed', { projectId: project.id });
      render('');
    } else {
      toast(r.reason, { kind:'warn' });
    }
  }

  async function render(filter){
    clear(grid);
    const assets = (await listProjectAssets(project.id))
      .slice().sort((a, b) => a.name.localeCompare(b.name));
    const q = String(filter || '').trim().toLowerCase();
    const list = q ? assets.filter(a => a.name.toLowerCase().includes(q)) : assets;
    if(!list.length){
      grid.append(el('div', { class:'np-empty' },
        el('div', { class:'e-ic', html: icon('image', 34) }),
        el('div', { text: assets.length ? 'No assets match' : 'No assets yet' }),
        el('div', { class:'hint', text: assets.length
          ? 'Try a different search term.'
          : 'Import PNG, JPG, JPEG or WEBP images — they are stored once, deduplicated by content, and referenced as res://Assets/<filename>.' })));
      return;
    }
    grid.append(...list.map(card));
  }
  search.addEventListener('input', () => render(search.value));

  const backBtn = el('button', { class:'btn ghost', type:'button',
    html: icon('back', 16) + '<span>Back</span>', onclick: () => close() });

  const overlay = el('div', { class:'aslib', role:'dialog', 'aria-modal':'true', 'aria-label':'Assets' },
    el('header', { class:'bl-head' },
      backBtn,
      el('div', { class:'bl-title-wrap' },
        el('div', { class:'bl-title', text: mode === 'pick' ? 'Select asset' : 'Project assets' }),
        el('div', { class:'hint', text: 'Content-deduplicated storage · ' + (backendName === 'indexeddb' ? 'IndexedDB' : 'session memory') + ' · nothing leaves this device' })),
      search, importBtn, fileIn),
    grid);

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
