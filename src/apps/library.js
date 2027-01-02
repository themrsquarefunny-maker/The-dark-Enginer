// apps/library.js — project manager: search, sort, project cards, actions.
import { el, clear, relTime } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { confirmDialog, promptDialog, openPopover } from '../ui/modal.js';
import { navigate } from './router.js';
import { bus } from '../core/events.js';
import { listProjects, initStorage, renameProject, duplicateProject, deleteProject, backendName } from '../core/storage.js';
import { createProjectFlow } from './create-project.js';

const SORTERS = {
  modified:  { label:'Last modified', fn: (a, b) => b.updatedAt - a.updatedAt },
  created:   { label:'Date created',  fn: (a, b) => b.createdAt - a.createdAt },
  'name-asc':  { label:'Name A–Z', fn: (a, b) => a.name.localeCompare(b.name) },
  'name-desc': { label:'Name Z–A', fn: (a, b) => b.name.localeCompare(a.name) },
};

export function mount(root){
  const state = { q:'', sort:'modified' };

  const searchInput = el('input', {
    class:'input', type:'search', placeholder:'Search projects…', 'aria-label':'Search projects',
    oninput: () => { state.q = searchInput.value.trim().toLowerCase(); render(); },
  });
  const sortSelect = el('select', { class:'input', 'aria-label':'Sort projects', onchange: () => { state.sort = sortSelect.value; render(); } },
    ...Object.entries(SORTERS).map(([k, v]) => el('option', { value: k, text: v.label }))
  );

  const grid = el('div', { class:'lib-grid' });
  const body = el('div', { class:'lib-body' }, grid);

  function emptyState(iconName, title, text, ...extra){
    return el('div', { class:'empty' },
      el('div', { class:'e-ic', html: icon(iconName, 44) }),
      el('h3', { text: title }),
      el('p', { text }),
      ...extra
    );
  }

  function openEditor(id, play){ navigate('editor', { id, play: !!play }); }

  function card(entry){
    const initial = (entry.name || 'U').trim().charAt(0).toUpperCase() || 'U';
    const thumb = entry.thumbnail
      ? el('img', { class:'card-thumb', src: entry.thumbnail, alt:'', loading:'lazy', decoding:'async' })
      : el('div', { class:'card-thumb-ph', text: initial });

    const playBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Play', 'aria-label':'Play ' + entry.name,
      html: icon('play', 16), onclick: (e) => { e.stopPropagation(); openEditor(entry.id, true); } });
    const editBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Edit in editor', 'aria-label':'Edit ' + entry.name,
      html: icon('layout', 16), onclick: (e) => { e.stopPropagation(); openEditor(entry.id); } });
    const moreBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'More options', 'aria-label':'More options for ' + entry.name,
      html: icon('more', 16), onclick: (e) => { e.stopPropagation(); showMore(moreBtn, entry); } });

    const c = el('article', {
      class:'card', tabindex:'0', role:'button', 'aria-label':'Open project ' + entry.name,
      onclick: () => openEditor(entry.id),
      onkeydown: (e) => { if(e.key === 'Enter'){ e.preventDefault(); openEditor(entry.id); } },
    },
      thumb,
      el('div', { class:'card-body' },
        el('div', { class:'card-name', text: entry.name }),
        el('div', { class:'card-meta', text:
          relTime(entry.updatedAt) + ' · ' + (entry.nodeCount || 0) + ((entry.nodeCount === 1) ? ' node' : ' nodes')
        })
      ),
      el('div', { class:'card-actions' }, playBtn, editBtn, el('span', { class:'spacer' }), moreBtn)
    );
    return c;
  }

  function showMore(anchor, entry){
    openPopover(anchor, [
      { label:'Rename', icon:'pencil', onClick: async () => {
          const v = await promptDialog({ title:'Rename Project', value: entry.name, confirmLabel:'Rename' });
          if(v && v !== entry.name){
            try{ await renameProject(entry.id, v); }
            catch(err){ toast('Could not rename — ' + (err && err.message ? err.message : 'storage error') + '.', { kind:'warn' }); }
          }
        } },
      { label:'Duplicate / Copy', icon:'copy', onClick: async () => {
          try{ await duplicateProject(entry.id); toast('Project duplicated.', { kind:'success' }); }
          catch(err){ toast('Could not duplicate — ' + (err && err.message ? err.message : 'storage error') + '.', { kind:'warn' }); }
        } },
      { type:'sep' },
      { label:'Delete', icon:'trash', danger:true, onClick: async () => {
          const ok = await confirmDialog({
            title:'Delete project?',
            message:`“${entry.name}” and all of its saved data will be permanently removed. This cannot be undone.`,
            confirmLabel:'Delete project',
          });
          if(ok){
            try{ await deleteProject(entry.id); toast('Project deleted.', { kind:'success' }); }
            catch(err){ toast('Could not delete — ' + (err && err.message ? err.message : 'storage error') + '.', { kind:'warn' }); }
          }
        } },
    ]);
  }

  async function render(){
    await initStorage();
    const all = await listProjects();
    let list = all;
    if(state.q) list = list.filter(e => e.name.toLowerCase().includes(state.q));
    list = list.slice().sort((SORTERS[state.sort] || SORTERS.modified).fn);

    clear(grid);
    if(!all.length){
      clear(body);
      body.append(emptyState('layout', 'No projects yet',
        backendName === 'indexeddb'
          ? 'Create your first project to start building in the editor.'
          : 'Persistent storage is unavailable in this context — projects last for this session only.',
        el('button', { class:'btn primary', type:'button', onclick: () => createProjectFlow() },
          el('span', { html: icon('plus', 16) }), el('span', { text:'Create Project' }))
      ));
      grid.style.display = 'none';
      return;
    }
    if(!list.length){
      clear(body);
      body.append(emptyState('search', `No projects match “${state.q}”`,
        'Try a different name, or clear the search.',
        el('button', { class:'btn', type:'button', onclick: () => { state.q = ''; searchInput.value = ''; render(); } },
          el('span', { text:'Clear search' }))
      ));
      grid.style.display = 'none';
      return;
    }
    grid.style.display = '';
    for(const e of list) grid.append(card(e));
  }

  root.append(el('div', { class:'screen lib' },
    el('header', { class:'lib-head' },
      el('button', { class:'btn ghost', type:'button', onclick: () => navigate('menu'),
        html: icon('back', 16) + '<span>Menu</span>' }),
      el('h2', { class:'lib-title', text:'Project Library' }),
      el('span', { class:'spacer' }),
      el('div', { class:'lib-search' }, el('span', { html: icon('search', 15) }), searchInput),
      sortSelect
    ),
    body
  ));

  const off = bus.on('projects:changed', () => { render(); });
  const offReady = bus.on('storage:ready', () => { render(); });
  render();
  return { destroy(){ off(); offReady(); } };
}
