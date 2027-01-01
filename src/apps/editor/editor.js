// apps/editor/editor.js — editor controller (single owner of editor state).
// Model mutations go through this controller only; viewport, node panel
// and navbar subscribe to the editor-local event bus and update their own
// DOM in targeted ways (no full re-renders on every change).
import { EventBus } from '../../core/events.js';
import { History } from '../../core/history.js';
import { loadProject, saveProject, touchOpened } from '../../core/storage.js';
import { loadSettings } from '../../core/settings.js';
import { createNode } from '../../core/project.js';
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
import { processImageFile } from './imageimport.js';

export function mount(root, { id, play = false } = {}){
  const project = loadProject(id);
  if(!project){
    toast('Project could not be loaded.', { kind:'warn' });
    navigate('library');
    return { destroy(){} };
  }
  touchOpened(id);

  const busE = new EventBus();
  const history = new History();
  const state = {
    selectedId:null, dirty:false, exiting:false,
    mode: play ? 'preview' : 'edit',
    tool: 'select',
    toolOpts: { keepRatio:false, snapRotate:false },
  };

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
    if(state.selectedId === nid) select(null);
    busE.emit('np:changed', { kind:'remove', id: nid });
    markDirty();
    return { node, index: i };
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
    addImageNode({ src, w, h, name }){
      const node = createNode('image', {
        src, w, h, name,
        x: Math.round(project.canvas.width / 2 - w / 2),
        y: Math.round(project.canvas.height / 2 - h / 2),
      });
      addNodeRaw(node, project.nodes.length);
      select(node.id);
      const idx = project.nodes.indexOf(node);
      commit({
        label:'Add image',
        undo: () => removeNodeRaw(node.id),
        redo: () => addNodeRaw(node, idx),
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
        undo: () => addNodeRaw(r.node, r.index),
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
    addImageFlow(){
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if(!f) return;
        try{
          const r = await processImageFile(f);
          const s = Math.min(1, (project.canvas.width * 0.45) / r.w, (project.canvas.height * 0.45) / r.h);
          ctrl.addImageNode({
            src: r.src,
            w: Math.max(16, Math.round(r.w * s)),
            h: Math.max(16, Math.round(r.h * s)),
            name: (f.name.replace(/\.[^.]+$/, '').slice(0,40)) || 'Image',
          });
        }catch(err){
          if(err && err.code === 'too-large') toast('Image is too large for local storage — try a smaller file.', { kind:'warn' });
          else toast('Could not import this image.', { kind:'warn' });
        }
      };
      inp.click();
    },

    // save / exit / workspaces
    save: (quiet) => save(quiet),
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

  async function save(quiet){
    try{
      const thumb = await renderThumbnail(project);
      saveProject(project, thumb);
      state.dirty = false;
      busE.emit('dirty:changed', { dirty:false });
      if(!quiet) toast('Project saved.', { kind:'success' });
      return true;
    }catch(err){
      if(!quiet) toast('Storage is full — remove old projects or large images, then save again.', { kind:'warn' });
      return false;
    }
  }

  async function exitToMenu(){
    if(state.exiting) return;
    if(!state.dirty){ navigate('menu'); return; }
    if(loadSettings().autosaveOnExit){
      const ok = await save(true);
      if(ok){ navigate('menu'); return; }
      toast('Autosave failed — storage is full.', { kind:'warn' });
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
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
      try{ vpApi.destroy(); }catch(err){}
      try{ pvApi.destroy(); }catch(err){}
    }
  };
}
