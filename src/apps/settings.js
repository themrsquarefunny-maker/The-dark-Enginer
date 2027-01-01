// apps/settings.js — app settings (every control is functional).
import { el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { confirmDialog } from '../ui/modal.js';
import { navigate } from './router.js';
import { loadSettings, updateSetting } from '../core/settings.js';
import { storageAvailable, storageUsage, clearAllProjects, getIndex } from '../core/storage.js';
import { fmtBytes } from '../ui/dom.js';

export function mount(root){
  const s = loadSettings();
  const usage = storageUsage();
  const count = getIndex().length;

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

  const clearBtn = el('button', { class:'btn', type:'button', text:'Clear all project data', onclick: async () => {
    const ok = await confirmDialog({
      title:'Clear all project data?',
      message:`All ${count} project(s) will be permanently removed from this device. Settings are kept. This cannot be undone.`,
      confirmLabel:'Delete everything',
    });
    if(ok){ clearAllProjects(); toast('All project data cleared.', { kind:'success' }); }
  } });

  const storageDesc = storageAvailable
    ? (usage != null ? `${fmtBytes(usage)} used by The Dark Enginer · ${count} project(s) stored.` : `${count} project(s) stored locally.`)
    : 'Local storage is unavailable here — projects live in session memory only.';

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
        el('div', { class:'row' },
          el('div', { class:'row-main' },
            el('div', { class:'row-title', text:'Local storage' }),
            el('div', { class:'row-desc', text: storageDesc })),
          clearBtn
        )
      )
    )
  ));

  return { destroy(){} };
}
