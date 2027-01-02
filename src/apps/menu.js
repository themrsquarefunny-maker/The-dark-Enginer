// apps/menu.js — main menu screen.
import { el, clear, relTime } from '../ui/dom.js';
import { icon, logo } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { navigate } from './router.js';
import { listProjects, initStorage } from '../core/storage.js';
import { createProjectFlow } from './create-project.js';

export function mount(root){
  const chev = el('span', { class:'chev', html: icon('chev', 15) });
  const recentWrap = el('div', { class:'menu-sub' });
  recentWrap.hidden = true;

  async function renderRecent(){
    clear(recentWrap);
    await initStorage();
    const rec = (await listProjects())
      .slice()
      .sort((a, b) => (b.lastOpenedAt || b.updatedAt) - (a.lastOpenedAt || a.updatedAt))
      .slice(0, 4);
    if(!rec.length){
      recentWrap.append(el('div', { class:'menu-recent-empty hint', text:'No recent projects yet.' }));
      return;
    }
    for(const e of rec){
      recentWrap.append(el('button', { class:'menu-recent', type:'button', onclick: () => navigate('editor', { id: e.id }) },
        el('span', { class:'n-ic', html: icon('layout', 15) }),
        el('span', { class:'r-name', text: e.name }),
        el('span', { class:'rt', text: relTime(e.lastOpenedAt || e.updatedAt) })
      ));
    }
  }

  const recentBtn = el('button', { class:'btn', type:'button', onclick: () => {
    const open = recentWrap.hidden;
    recentWrap.hidden = !open;
    recentBtn.classList.toggle('open', open);
    if(open) renderRecent();
  } },
    el('span', { html: icon('clock', 16) }),
    el('span', { text:'Recent Projects' }),
    el('span', { class:'spacer' }),
    chev
  );

  function exitApp(){
    window.close();
    setTimeout(() => toast('The browser blocked scripted exit — close this tab to quit.', { kind:'warn' }), 180);
  }

  const list = el('div', { class:'menu-list' },
    el('button', { class:'btn primary', type:'button', onclick: () => createProjectFlow() },
      el('span', { html: icon('plus', 16) }), el('span', { text:'Create Project' })),
    recentBtn,
    recentWrap,
    el('button', { class:'btn', type:'button', onclick: () => navigate('library') },
      el('span', { html: icon('layout', 16) }), el('span', { text:'Project Library' })),
    el('button', { class:'btn', type:'button', onclick: () => navigate('settings') },
      el('span', { html: icon('gear', 16) }), el('span', { text:'Settings' })),
    el('button', { class:'btn', type:'button', onclick: () => navigate('about') },
      el('span', { html: icon('info', 16) }), el('span', { text:'About' })),
    el('button', { class:'btn ghost', type:'button', onclick: exitApp },
      el('span', { html: icon('power', 16) }), el('span', { text:'Exit Application' })),
  );

  root.append(el('div', { class:'screen menu' },
    el('div', { class:'menu-inner' },
      el('div', { class:'menu-logo', html: logo(84) }),
      el('h1', { class:'menu-title', text:'The Dark Enginer' }),
      el('div', { class:'menu-ver', text:'Alpha 0.3.8' }),
      list,
      el('div', { class:'menu-foot hint', text:'Projects and assets are stored locally on this device (IndexedDB). Nothing leaves your browser.' })
    )
  ));

  return { destroy(){} };
}
