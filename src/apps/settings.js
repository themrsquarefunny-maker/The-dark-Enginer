// apps/settings.js — app settings (every control is functional).
// Alpha 0.3.8: real Storage section — backend info, honest quota numbers,
// explicit persistent-storage request, optional project folder (File System
// Access API where the platform supports it, honest fallback otherwise).
import { el, clear } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { confirmDialog } from '../ui/modal.js';
import { navigate } from './router.js';
import { loadSettings, updateSetting } from '../core/settings.js';
import {
  clearAllProjects, initStorage, listProjects, storageEstimate,
  requestPersistentStorage, backendName,
  folderSupported, getDirHandle, setDirHandle, clearDirHandle, mirrorProjectToFolder,
} from '../core/storage.js';
import { loadProject } from '../core/storage.js';
import { fmtBytes } from '../ui/dom.js';

export function mount(root){
  const s = loadSettings();

  function toggleRow(title, desc, key){
    const input = el('input', { type:'checkbox', checked: !!s[key], 'aria-label': title,
      onchange: () => { updateSetting(key, input.checked); toast(input.checked ? 'Enabled.' : 'Disabled.'); } });
    return el('div', { class:'row' },
      el('div', { class:'row-main' },
        el('div', { class:'row-title', text: title }),
        el('div', { class:'row-desc', text: desc })),
      el('label', { class:'switch' }, input, el('span', { class:'knob' }))
    );
  }

  // ---------- storage section ----------
  const usageLine = el('div', { class:'row-desc', text:'Reading storage…' });
  const persistBtn = el('button', { class:'btn sm', type:'button', text:'Keep data persistent',
    title:'Ask the browser to never evict The Dark Enginer data under storage pressure',
    onclick: async () => {
      const granted = await requestPersistentStorage();
      toast(granted
        ? 'Persistent storage granted — data will not be evicted automatically.'
        : 'The browser declined persistent storage — data still persists normally; eviction is only possible under severe disk pressure.',
        { kind: granted ? 'success' : 'warn' });
      renderUsage();
    } });
  const clearBtn = el('button', { class:'btn', type:'button', text:'Clear all project data' });
  clearBtn.addEventListener('click', async () => {
    await initStorage();
    const metas = await listProjects();
    const ok = await confirmDialog({
      title:'Clear all project data?',
      message:`All ${metas.length} project(s) and their assets will be permanently removed from this device. Settings are kept. This cannot be undone.`,
      confirmLabel:'Delete everything',
    });
    if(ok){ await clearAllProjects(); toast('All project data cleared.', { kind:'success' }); renderUsage(); }
  });

  async function renderUsage(){
    const est = await storageEstimate();
    const metas = await listProjects();
    const parts = [];
    parts.push(est.backend === 'indexeddb'
      ? 'IndexedDB (browser database — not the ~5 MB localStorage).'
      : 'Session memory — persistent storage is unavailable in this context, projects last for this session only.');
    if(est.usage != null){
      parts.push(fmtBytes(est.usage) + ' used' + (est.quota != null ? (' of about ' + fmtBytes(est.quota) + ' available') : '') + '.');
    }
    parts.push(metas.length + (metas.length === 1 ? ' project' : ' projects') + ' · assets deduplicated by content.');
    if(est.legacyBytes != null && est.legacyBytes > 0){
      parts.push('Legacy localStorage backup from migration: ' + fmtBytes(est.legacyBytes) + ' (kept for safety).');
    }
    if(est.persisted != null) parts.push(est.persisted ? 'Persistent storage: granted.' : 'Persistent storage: best-effort.');
    usageLine.textContent = parts.join(' ');
  }

  // ---------- project folder ----------
  const folderRow = el('div', { class:'row' },
    el('div', { class:'row-main' },
      el('div', { class:'row-title', text:'Project folder' }),
      el('div', { class:'row-desc', id:'folder-desc', text:'' })));
  const folderActions = el('div', { class:'folder-actions' });

  async function renderFolder(){
    clear(folderActions);
    const desc = folderRow.querySelector('#folder-desc');
    if(!folderSupported){
      desc.textContent = 'This browser or WebView does not support folder access. Projects and assets live in the app\'s secure browser storage (IndexedDB) — data is saved reliably inside the app.';
      const pick = el('button', { class:'btn sm', type:'button', text:'Choose folder…', disabled:true,
        title:'Not supported in this browser' });
      folderActions.append(pick);
      return;
    }
    const handle = await getDirHandle();
    if(handle){
      desc.textContent = 'Saves are mirrored to "' + (handle.name || 'chosen folder') + '/TheDark Enginer/<project>/project.json + Assets/". The working copy always lives in browser storage.';
      const saveNow = el('button', { class:'btn sm', type:'button', text:'Mirror latest save now', onclick: async () => {
        const metas = await listProjects();
        let any = false;
        for(const m of metas){
          const p = await loadProject(m.id);
          if(!p) continue;
          const r = await mirrorProjectToFolder(p);
          if(r.written){ any = true; }
          for(const e2 of r.errors) toast(e2, { kind:'warn', timeout: 5000 });
        }
        toast(any ? 'Projects mirrored to the folder.' : 'Nothing written — check folder permission.', { kind: any ? 'success' : 'warn' });
      } });
      const forget = el('button', { class:'btn ghost sm', type:'button', text:'Remove folder', onclick: async () => {
        await clearDirHandle();
        toast('Folder deselected.', { kind:'success' });
        renderFolder();
      } });
      folderActions.append(saveNow, forget);
    } else {
      desc.textContent = 'Choose a folder and every save also writes plain project.json + Assets/ files there (a real backup you can open). The working copy always lives in browser storage — the app never pretends this is a native filesystem.';
      const pick = el('button', { class:'btn sm', type:'button', text:'Choose folder…', onclick: async () => {
        try{
          const handle = await window.showDirectoryPicker({ id:'tde-project-dir', mode:'readwrite' });
          await setDirHandle(handle);
          toast('Folder selected: ' + (handle.name || 'folder') + '.', { kind:'success' });
        }catch(err){
          if(err && err.name === 'AbortError') return;
          toast('Folder selection failed — ' + (err && err.message ? err.message : err), { kind:'warn' });
        }
        renderFolder();
      } });
      folderActions.append(pick);
    }
  }

  root.append(el('div', { class:'screen page' },
    el('header', { class:'page-head' },
      el('button', { class:'btn ghost', type:'button', onclick: () => navigate('menu'),
        html: icon('back', 16) + '<span>Menu</span>' }),
      el('h2', { class:'page-title', text:'Settings' })
    ),
    el('div', { class:'page-body' },
      el('div', { class:'page-narrow' },
        toggleRow('Autosave on exit', 'Save changes automatically when you leave the editor.', 'autosaveOnExit'),
        toggleRow('Reduced motion', 'Disable UI transitions and animations (helps on low-end devices).', 'reducedMotion'),
        el('div', { class:'sect-label', style:{ margin:'18px 0 6px' }, text:'Storage' }),
        el('div', { class:'row' },
          el('div', { class:'row-main' },
            el('div', { class:'row-title', text:'Project storage' }),
            usageLine),
          el('div', { style:{ display:'flex', flexDirection:'column', gap:'8px' } },
            persistBtn, clearBtn)),
        el('div', { style:{ marginTop:'10px' } }, folderRow),
        folderActions
      )
    )
  ));

  initStorage().then(() => { renderUsage(); renderFolder(); });
  renderFolder();

  return { destroy(){} };
}
