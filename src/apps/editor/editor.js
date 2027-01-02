// apps/editor/editor.js — editor controller (single owner of editor state).
// Model mutations go through this controller only; viewport, node panel
// and navbar subscribe to the editor-local event bus and update their own
// DOM in targeted ways (no full re-renders on every change).
import { EventBus } from '../../core/events.js';
import { History } from '../../core/history.js';
import { loadProject, saveProject, touchOpened, initStorage, mirrorProjectToFolder } from '../../core/storage.js';
import { loadSettings } from '../../core/settings.js';
import { createNode, nodeAbsOffset } from '../../core/project.js';
import { navigate } from '../router.js';
import { toast } from '../../ui/toast.js';
import { openModal, confirmDialog, promptDialog } from '../../ui/modal.js';
import { el, clamp } from '../../ui/dom.js';


import { buildNavbar } from './navbar.js';
import { buildToolbar } from './toolbar.js';
import { mountPanel } from './nodepanel.js';
import { mountViewport } from './viewport.js';
import { mountPreview } from './preview.js';
import { renderThumbnail } from './thumbnail.js';

// Projects load asynchronously from IndexedDB (Alpha 0.3.8): the screen
// mounts instantly with a loading shell, then builds the editor once the
// document arrives. A cancelled navigation never builds a stale editor.
export function mount(root, { id, play = false } = {}){
  let api = null;
  let cancelled = false;
  const shell = el('div', { class:'ed-loading', 'aria-live':'polite' },
    el('div', { class:'hint', text:'Loading project…' }));
  root.append(shell);
  (async () => {
    await initStorage();
    if(cancelled) return;
    const project = await loadProject(id);
    if(cancelled) return;
    shell.remove();
    if(!project){
      toast('Project could not be loaded.', { kind:'warn' });
      navigate('library');
      return;
    }
    touchOpened(id);
    api = buildEditor(root, project, { play });
  })().catch((err) => {
    if(cancelled) return;
    shell.remove();
    toast('Project could not be loaded — ' + (err && err.message ? err.message : 'storage error') + '.', { kind:'warn' });
    navigate('library');
  });
  return {
    destroy(){
      cancelled = true;
      if(api) api.destroy();
    },
  };
}

function buildEditor(root, project, { play = false } = {}){
  const busE = new EventBus();
  const history = new History();
  const state = {
    selectedId:null, dirty:false, exiting:false,
    mode: play ? 'preview' : 'edit',
    tool: 'select',
    toolOpts: { keepRatio:false, snapRotate:false },
    saving:false, lastSavedAt:null, lastSaveError:null,
    openedAt: Date.now(), lastAutoAt: Date.now(),
  };
  function emitSaveState(phase){
    busE.emit('save:state', {
      phase, at: state.lastSavedAt, error: state.lastSaveError,
      autosaveEnabled: (project.settings && project.settings.autosaveEnabled !== false),
    });
  }

  // ---------- DOM scaffold ----------
  const navHost = el('header', { class:'ed-nav' });
  const toolbarHost = el('div', { class:'ed-tools', role:'toolbar', 'aria-label':'Editing tools' });
  const panelHost = el('aside', { class:'ed-panel', 'aria-label':'Node panel' });
  const vpHost = el('section', { class:'ed-viewport', 'aria-label':'Viewport' });
  const pvHost = el('div', { class:'pv-root', 'aria-label':'Game preview' });
  vpHost.append(toolbarHost);
  const body = el('div', { class:'ed-body' }, panelHost, vpHost);
  const rootEl = el('div', { class:'editor' + (state.mode === 'preview' ? ' play' : '') }, navHost, body, pvHost);
  root.append(rootEl);

  // ---------- primitives ----------
  function emitHist(){ busE.emit('hist:changed', { canUndo: history.canUndo(), canRedo: history.canRedo() }); }
  function commit(entry){ history.commit(entry); emitHist(); }
  function markDirty(){
    if(state.dirty) return;
    state.dirty = true;
    busE.emit('dirty:changed', { dirty:true });
  }

  function addNodeRaw(node, index){
    const i = (index == null || index > project.nodes.length) ? project.nodes.length : index;
    project.nodes.splice(i, 0, node);
    busE.emit('np:changed', { kind:'add', node });
    markDirty();
  }
  function removeNodeRaw(nid){
    const i = project.nodes.findIndex(n => n.id === nid);
    if(i < 0) return null;
    const [node] = project.nodes.splice(i, 1);
    // reattach children one level up, preserving their absolute position so
    // they never disconnect when a parent is deleted
    const gp = node.parentId ? project.nodes.find(x => x.id === node.parentId) : null;
    const dx = node.x - (gp ? gp.x : 0);
    const dy = node.y - (gp ? gp.y : 0);
    const fixups = [];
    for(const c of project.nodes){
      if(c.parentId === nid){
        fixups.push({ id: c.id, dx, dy });
        c.x += dx; c.y += dy;
        c.parentId = node.parentId || null;
        busE.emit('np:changed', { kind:'update', id: c.id, patch: { x:c.x, y:c.y, parentId:c.parentId } });
      }
    }
    if(state.selectedId === nid) select(null);
    busE.emit('np:changed', { kind:'remove', id: nid });
    markDirty();
    return { node, index: i, fixups };
  }
  function patchNodeRaw(node, patch){
    Object.assign(node, patch);
    busE.emit('np:changed', { kind:'update', id: node.id, patch });
    markDirty();
  }

  function select(nid){
    if(state.selectedId === nid) return;
    state.selectedId = nid;
    busE.emit('sel:changed', { id: nid });
  }

  // ---------- controller (public surface for subcomponents) ----------
  const ctrl = {
    project,
    busE,
    mode: () => state.mode,
    selectedId: () => state.selectedId,
    nodeById: (nid) => project.nodes.find(n => n.id === nid) || null,
    select,
    markDirty,
    vp: null, // viewport api, assigned after mount

    // editing tools
    tool: () => state.tool,
    setTool(t){
      if(t === state.tool) return;
      state.tool = t;
      busE.emit('tool:changed', { tool: t });
    },
    toolOptions: () => state.toolOpts,
    setToolOptions(patch){
      Object.assign(state.toolOpts, patch);
    },

    undo(){ const e = history.undo(); emitHist(); if(e) markDirty(); },
    redo(){ const e = history.redo(); emitHist(); if(e) markDirty(); },

    // node ops (history-tracked)
    addNode(type, opts = {}){
      const node = createNode(type, {
        ...opts,
        x: opts.x != null ? opts.x : Math.round(project.canvas.width / 2 - (opts.w || 200) / 2),
        y: opts.y != null ? opts.y : Math.round(project.canvas.height / 2 - (opts.h || 100) / 2),
      });
      addNodeRaw(node, project.nodes.length);
      select(node.id);
      const idx = project.nodes.indexOf(node);
      commit({
        label:'Add ' + type + ' node',
        undo: () => removeNodeRaw(node.id),
        redo: () => addNodeRaw(node, idx),
      });
      return node;
    },
    // move a node under another parent (or to top level with null)
    reparentNode(node, newParentId){
      newParentId = newParentId || null;
      if(newParentId === node.id) return;
      if(newParentId){
        // forbid cycles: the new parent must not be the node itself or a descendant
        let cur = ctrl.nodeById(newParentId), guard = 0;
        while(cur && cur.parentId && guard < 100){
          if(cur.parentId === node.id){ toast('Cannot place a node inside its own child.', { kind:'warn' }); return; }
          cur = ctrl.nodeById(cur.parentId); guard++;
        }
      }
      const prev = node.parentId || null;
      if(newParentId === prev) return;
      // keep the node visually in place: re-express x/y relative to the new
      // parent so its absolute position does not jump ("Move under" relocates
      // it in the hierarchy, not on the canvas)
      const byId = new Map(project.nodes.map(n => [n.id, n]));
      const oldOff = nodeAbsOffset(node, byId); // ancestors only
      const np = newParentId ? byId.get(newParentId) : null;
      const npOff = np ? nodeAbsOffset(np, byId) : { ax:0, ay:0 };
      const newX = (node.x + oldOff.ax) - (np ? np.x + npOff.ax : 0);
      const newY = (node.y + oldOff.ay) - (np ? np.y + npOff.ay : 0);
      const prevX = node.x, prevY = node.y;
      patchNodeRaw(node, { parentId: newParentId, x: Math.round(newX), y: Math.round(newY) });
      commit({
        label:'Reparent node',
        undo: () => patchNodeRaw(node, { parentId: prev, x: prevX, y: prevY }),
        redo: () => patchNodeRaw(node, { parentId: newParentId, x: Math.round(newX), y: Math.round(newY) }),
      });
    },
    removeNodeFlow(node){
      confirmDialog({
        title:'Delete node?',
        message:`Remove “${node.name}” from the scene? You can undo this.`,
        confirmLabel:'Delete node',
      }).then(ok => { if(ok) ctrl.deleteNode(node.id); });
    },
    deleteNode(nid){
      const r = removeNodeRaw(nid);
      if(!r) return;
      // scripts extending this node lose their target (Extend block flags it)
      let touched = false;
      for(const s of project.scripts || []){
        if(s.targetNodeId === nid){ s.targetNodeId = null; touched = true; }
      }
      if(touched) busE.emit('scripts:changed', {});
      commit({
        label:'Delete node',
        undo: () => {
          addNodeRaw(r.node, r.index);
          for(const f of r.fixups){
            const c = ctrl.nodeById(f.id);
            if(!c) continue;
            c.x -= f.dx; c.y -= f.dy;
            c.parentId = nid;
            busE.emit('np:changed', { kind:'update', id: c.id, patch: { x:c.x, y:c.y, parentId:c.parentId } });
          }
        },
        redo: () => removeNodeRaw(nid),
      });
    },
    renameNode(node, name){
      const prev = node.name;
      const next = String(name).trim().slice(0,60) || prev;
      if(next === prev) return;
      patchNodeRaw(node, { name: next });
      commit({
        label:'Rename node',
        undo: () => patchNodeRaw(node, { name: prev }),
        redo: () => patchNodeRaw(node, { name: next }),
      });
    },
    renameNodeFlow(node){
      promptDialog({ title:'Rename Node', label:'Node name', value: node.name, confirmLabel:'Rename' })
        .then(v => { if(v && v !== node.name) ctrl.renameNode(node, v); });
    },
    // live drag updates (no history); history is committed once on release
    liveUpdate(node, patch){ patchNodeRaw(node, patch); },
    endTransform(node, before, label){
      const after = { x:node.x, y:node.y, w:node.w, h:node.h, rot:node.rot || 0 };
      const keys = Object.keys(before);
      if(!keys.some(k => after[k] !== before[k])) return;
      if(!label){
        label = ('w' in before || 'h' in before) ? 'Resize node'
          : ('rot' in before) ? 'Rotate node' : 'Move node';
      }
      commit({
        label,
        undo: () => patchNodeRaw(node, { ...before }),
        redo: () => patchNodeRaw(node, after),
      });
    },
    commitProps(node, patch){
      const before = {}, after = {};
      for(const k of Object.keys(patch)){ before[k] = node[k]; after[k] = patch[k]; }
      if(!Object.keys(patch).some(k => before[k] !== after[k])) return;
      patchNodeRaw(node, patch);
      commit({
        label:'Edit properties',
        undo: () => patchNodeRaw(node, before),
        redo: () => patchNodeRaw(node, after),
      });
    },

    // project-level ops
    renameProjectFlow(){
      promptDialog({ title:'Rename Project', label:'Project name', value: project.name, confirmLabel:'Rename' })
        .then(v => {
          if(!v || v === project.name) return;
          project.name = v.slice(0,60);
          busE.emit('proj:changed', { name: project.name });
          markDirty();
        });
    },
    setCanvas(patch){
      const c = project.canvas;
      const same = (patch.width == null || patch.width === c.width)
        && (patch.height == null || patch.height === c.height)
        && (patch.background == null || patch.background === c.background);
      if(same) return;
      if(patch.width != null) c.width = clamp(Math.round(Number(patch.width)) || c.width, 64, 4096);
      if(patch.height != null) c.height = clamp(Math.round(Number(patch.height)) || c.height, 64, 4096);
      if(patch.background != null) c.background = patch.background;
      busE.emit('np:changed', { kind:'canvas' });
      markDirty();
    },

    // image node creation (file import)
    // image resource assignment (Properties → Image). Not undoable:
    // data URLs are far too large for practical history snapshots.
    setNodeImage(nid, src){
      const n = ctrl.nodeById(nid);
      if(!n) return;
      patchNodeRaw(n, { src: String(src || '') });
      markDirty();
    },
    clearNodeImage(nid){
      const n = ctrl.nodeById(nid);
      if(!n) return;
      patchNodeRaw(n, { src: '' });
      markDirty();
    },

    // save / exit / workspaces
    save: (quiet) => save(quiet),
    lastSavedAt: () => state.lastSavedAt,
    setProjectSettings(patch){
      project.settings = project.settings || { autosaveEnabled:true, autosaveMinutes:5 };
      Object.assign(project.settings, patch);
      markDirty();
      busE.emit('proj:changed', { settings: { ...project.settings } });
    },
    enterPlay(){
      if(state.mode === 'preview') return;
      state.mode = 'preview';
      rootEl.classList.add('play');
      busE.emit('mode:changed', { mode:'preview' });
    },
    exitPlay(){
      if(state.mode !== 'preview') return;
      state.mode = 'edit';
      rootEl.classList.remove('play');
      busE.emit('mode:changed', { mode:'edit' });
    },
    exitToMenu,
  };

  async function save(quiet, { autosave = false } = {}){
    if(state.saving) return false; // never overlap writes
    state.saving = true;
    state.lastSaveError = null;
    emitSaveState('saving');
    try{
      const thumb = await renderThumbnail(project);
      const r = await saveProject(project, thumb);
      state.dirty = false;
      state.lastSavedAt = (r && r.updatedAt) || Date.now();
      busE.emit('dirty:changed', { dirty:false });
      emitSaveState('saved');
      if(!quiet) toast('Project saved.', { kind:'success' });
      // best-effort mirror into the user-chosen project folder (when one is
      // set and the browser grants access). Failures never block the save.
      mirrorProjectToFolder(project).then((m) => {
        if(m && m.errors.length){
          state.lastSaveError = m.errors[0];
          emitSaveState('saved');
        }
      }).catch(() => {});
      return true;
    }catch(err){
      // the failed write was aborted by the transaction — the last valid
      // saved version is intact; surface an honest error instead.
      state.lastSaveError = err && err.message ? err.message : 'storage error';
      emitSaveState('failed');
      if(!quiet) toast('Save failed — ' + state.lastSaveError + '. Your last saved version is intact.', { kind:'warn' });
      return false;
    }finally{
      state.saving = false;
    }
  }

  // ---------- autosave ----------
  // Saves every N minutes (project setting, default 5) ONLY when the project
  // has unsaved changes. A save in progress is never interrupted; a failed
  // autosave leaves the dirty flag set so the next tick (or manual save)
  // retries, and the status chip keeps showing the failure.
  const AUTOSAVE_GRANULARITY_MS = 30000;
  const autosaveTimer = setInterval(() => {
    if(state.exiting || state.saving) return;
    const s = project.settings || {};
    if(s.autosaveEnabled === false) return;
    if(!state.dirty) return;
    const mins = Number(s.autosaveMinutes) || 5;
    if(Date.now() - state.lastAutoAt < mins * 60000) return;
    state.lastAutoAt = Date.now();
    save(true, { autosave:true });
  }, AUTOSAVE_GRANULARITY_MS);

  async function exitToMenu(){
    if(state.exiting) return;
    if(!state.dirty){ navigate('menu'); return; }
    if(loadSettings().autosaveOnExit){
      const ok = await save(true);
      if(ok){ navigate('menu'); return; }
      toast('Autosave on exit failed — ' + (state.lastSaveError || 'storage error') + '.', { kind:'warn' });
    }
    state.exiting = true;
    openModal({
      title:'Unsaved changes',
      dismissible:false,
      body: el('p', { class:'confirm-msg', text:`Save changes to “${project.name}” before leaving the editor?` }),
      actions: [
        { label:'Save and exit', kind:'primary', onClick: (c) => { c(); save(true).then(() => navigate('menu')); } },
        { label:'Exit without saving', kind:'ghost', onClick: (c) => { c(); navigate('menu'); } },
        { label:'Cancel', kind:'ghost', onClick: (c) => { c(); state.exiting = false; } },
      ],
    });
  }

  // ---------- keyboard ----------
  function onKey(e){
    if(state.mode === 'preview'){
      if(e.key === 'Escape') ctrl.exitPlay();
      return;
    }
    if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){
      e.preventDefault();
      ctrl.save();
      return;
    }
    const t = e.target;
    if(t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    if((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z'){ e.preventDefault(); ctrl.undo(); }
    else if((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))){ e.preventDefault(); ctrl.redo(); }
    else if(e.key === 'Escape'){ ctrl.select(null); }
    else if((e.key === 'Delete' || e.key === 'Backspace')){
      const n = ctrl.nodeById(state.selectedId);
      if(n) ctrl.removeNodeFlow(n);
    }
  }
  function onBeforeUnload(e){
    if(state.dirty && state.mode === 'edit'){ e.preventDefault(); e.returnValue = ''; }
  }
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', onBeforeUnload);

  // ---------- subcomponents ----------
  buildNavbar(navHost, ctrl);
  buildToolbar(toolbarHost, ctrl);
  mountPanel(panelHost, ctrl);
  const vpApi = mountViewport(vpHost, ctrl);
  ctrl.vp = vpApi;
  const pvApi = mountPreview(pvHost, ctrl);
  emitHist();

  return {
    destroy(){
      clearInterval(autosaveTimer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
      try{ vpApi.destroy(); }catch(err){}
      try{ pvApi.destroy(); }catch(err){}
    }
  };
}
