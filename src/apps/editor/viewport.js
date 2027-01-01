// apps/editor/viewport.js — editable canvas workspace.
// The project canvas has a logical size and is scaled to fit the stage;
// nodes are absolutely positioned DOM elements moved with GPU-cheap
// transforms. Drag/resize updates are rAF-batched and committed to
// history once per gesture.
import { el, clear, clamp } from '../../ui/dom.js';

export function buildNodeEl(node, { interactive = false, onPointerDown, onHandleDown } = {}){
  const d = el('div', { class:'vp-node', dataset:{ id: node.id } });
  applyStyle(d, node);
  d.append(el('img', { src: node.src || '', alt: node.name, decoding:'async', draggable:'false' }));
  if(interactive){
    d.addEventListener('pointerdown', (e) => onPointerDown(e, node, d));
    const h = el('div', { class:'vp-handle' });
    h.addEventListener('pointerdown', (e) => onHandleDown(e, node, d));
    d.append(h);
  }
  return d;
}

function applyStyle(elm, n){
  elm.style.transform = `translate(${n.x}px, ${n.y}px)`;
  elm.style.width = n.w + 'px';
  elm.style.height = n.h + 'px';
}

// Scales the logical canvas to fit inside the stage (never upscaled past 1:1).
export function fitCanvas(stageEl, cnvEl, cw, ch){
  const r = stageEl.getBoundingClientRect();
  const pad = 28;
  let s = Math.min((r.width - pad * 2) / cw, (r.height - pad * 2) / ch, 1);
  if(!Number.isFinite(s) || s <= 0) s = 0.05;
  const ox = Math.round((r.width - cw * s) / 2);
  const oy = Math.round((r.height - ch * s) / 2);
  cnvEl.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  return s;
}

export function mountViewport(host, ctrl){
  const project = ctrl.project;
  let cw = project.canvas.width;
  let ch = project.canvas.height;
  let scale = 1;

  const emptyEl = el('div', { class:'cnv-empty', text:'Canvas is empty — add an Image node from the Nodes panel.' });
  const cnv = el('div', { class:'cnv' }, emptyEl);
  cnv.style.width = cw + 'px';
  cnv.style.height = ch + 'px';
  cnv.style.setProperty('--canvas-bg', project.canvas.background);
  const chip = el('div', { class:'vp-chip', text:'' });
  const stage = el('div', { class:'vp-stage' }, cnv, chip);
  host.append(stage);

  const els = new Map();

  function fit(){
    scale = fitCanvas(stage, cnv, cw, ch);
    chip.textContent = Math.round(scale * 100) + '% · fit';
  }
  function scheduleFit(){ requestAnimationFrame(fit); }
  let ro = null;
  if(window.ResizeObserver){ ro = new ResizeObserver(scheduleFit); ro.observe(stage); }
  else window.addEventListener('resize', scheduleFit); // older WebViews
  requestAnimationFrame(fit);

  function updateEmpty(){ emptyEl.style.display = project.nodes.length ? 'none' : 'flex'; }
  function syncSelection(){
    const sel = ctrl.selectedId();
    for(const [id, e] of els) e.classList.toggle('sel', id === sel);
  }
  function makeEl(node){
    return buildNodeEl(node, { interactive:true, onPointerDown: onNodeDown, onHandleDown: onHandleDown });
  }
  function renderAll(){
    for(const e of els.values()) e.remove();
    els.clear();
    for(const n of project.nodes){
      const e = makeEl(n);
      els.set(n.id, e);
      cnv.append(e);
    }
    syncSelection();
    updateEmpty();
  }

  // ----- pointer interactions -----
  // compute(origDx, origDy) -> {node, patch}; before = {node, patch: original values}.
  // Base values are captured at gesture start (never the mutating node fields),
  // and the final frame is flushed synchronously on release before committing.
  function track(elm, e, compute, before){
    try{ elm.setPointerCapture(e.pointerId); }catch(err){}
    const sx = e.clientX, sy = e.clientY;
    let moved = false, raf = 0, pending = null;
    const flush = () => {
      raf = 0;
      if(!pending) return;
      ctrl.liveUpdate(pending.node, pending.patch);
      pending = null;
    };
    const move = (ev) => {
      if(!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      const next = compute((ev.clientX - sx) / scale, (ev.clientY - sy) / scale);
      if(next){ pending = next; if(!raf) raf = requestAnimationFrame(flush); }
    };
    const up = () => {
      elm.removeEventListener('pointermove', move);
      elm.removeEventListener('pointerup', up);
      elm.removeEventListener('pointercancel', up);
      if(raf){ cancelAnimationFrame(raf); raf = 0; }
      if(pending){ ctrl.liveUpdate(pending.node, pending.patch); pending = null; }
      if(moved) ctrl.endTransform(before.node, before.patch);
    };
    elm.addEventListener('pointermove', move);
    elm.addEventListener('pointerup', up);
    elm.addEventListener('pointercancel', up);
  }

  function onNodeDown(e, node, elm){
    if(ctrl.mode() !== 'edit') return;
    if(e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    ctrl.select(node.id);
    const orig = { x: node.x, y: node.y };
    track(elm, e,
      (dx, dy) => ({ node, patch: {
        x: clamp(Math.round(orig.x + dx), 0, Math.max(0, cw - node.w)),
        y: clamp(Math.round(orig.y + dy), 0, Math.max(0, ch - node.h)),
      } }),
      { node, patch: orig }
    );
  }

  function onHandleDown(e, node, elm){
    if(ctrl.mode() !== 'edit') return;
    e.stopPropagation();
    e.preventDefault();
    const orig = { w: node.w, h: node.h };
    track(elm, e,
      (dx, dy) => ({ node, patch: {
        w: clamp(Math.round(orig.w + dx), 16, Math.max(16, cw - node.x)),
        h: clamp(Math.round(orig.h + dy), 16, Math.max(16, ch - node.y)),
      } }),
      { node, patch: orig }
    );
  }

  stage.addEventListener('pointerdown', (e) => {
    if(ctrl.mode() !== 'edit') return;
    if(e.target === stage || e.target === cnv) ctrl.select(null);
  });

  // ----- model → view (targeted updates only) -----
  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(d.kind === 'add'){
      const e2 = makeEl(d.node);
      els.set(d.node.id, e2);
      cnv.append(e2);
      syncSelection();
      updateEmpty();
    } else if(d.kind === 'remove'){
      const e2 = els.get(d.id);
      if(e2){ e2.remove(); els.delete(d.id); }
      updateEmpty();
    } else if(d.kind === 'update'){
      const e2 = els.get(d.id);
      const n = ctrl.nodeById(d.id);
      if(e2 && n) applyStyle(e2, n);
    } else if(d.kind === 'canvas'){
      cw = project.canvas.width;
      ch = project.canvas.height;
      cnv.style.width = cw + 'px';
      cnv.style.height = ch + 'px';
      cnv.style.setProperty('--canvas-bg', project.canvas.background);
      requestAnimationFrame(fit);
    } else if(d.kind === 'reload'){
      renderAll();
    }
  });
  const offSel = ctrl.busE.on('sel:changed', syncSelection);
  const offMode = ctrl.busE.on('mode:changed', (m) => { if(m.mode === 'edit') requestAnimationFrame(fit); });

  renderAll();

  return {
    destroy(){
      if(ro) ro.disconnect(); else window.removeEventListener('resize', scheduleFit);
      offNp(); offSel(); offMode();
    }
  };
}
