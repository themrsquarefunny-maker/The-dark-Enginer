// apps/editor/viewport.js — editable canvas workspace with editing tools.
// Tools: navigate (pan) · select · move · scale · rotate.
// The project canvas has a logical size; the view is a fit/zoom/pan
// transform (cheap translate+scale). Node gestures are rAF-batched and
// committed to history once per gesture. Pinch-zoom and wheel-zoom are
// supported; two-finger input always wins over single-pointer gestures.
import { el, clear, clamp } from '../../ui/dom.js';
import { assetImgEl } from '../../core/assets.js';
import { icon } from '../../ui/icons.js';
import { loadSettings } from '../../core/settings.js';
import { nodeAbsOffset, drawOrder } from '../../core/project.js';

const TOOL_LIST = ['pan', 'select', 'move', 'scale', 'rotate'];

// off = absolute offset of the node's parent chain (children are relative to it)
export function applyNodeStyle(elm, n, off){
  const o = off || { ax:0, ay:0 };
  const sx = n.sx == null ? 1 : n.sx;
  const sy = n.sy == null ? 1 : n.sy;
  elm.style.transform = 'translate(' + (o.ax + n.x) + 'px, ' + (o.ay + n.y) + 'px) rotate(' + (n.rot || 0) + 'deg) scale(' + sx + ',' + sy + ')';
  // handle counter-scaling (keeps handles constant-size under node scale)
  elm.style.setProperty('--nsx', sx);
  elm.style.setProperty('--nsy', sy);
  elm.style.width = n.w + 'px';
  elm.style.height = n.h + 'px';
}

// type-aware content for a node element (shared by editor viewport + preview)
// 0.3.8: node.src is an asset reference (res://Assets/…) resolved through
// the shared, deduplicated asset store; plain URLs pass through untouched.
export function nodeContentEl(n, projectId){
  if(n.type === 'image'){
    if(n.src) return assetImgEl(projectId || n.__pid || '', n.src, { alt: n.name });
    return el('div', { class:'vp-emptyimg' },
      el('span', { html: icon('image', 20) }),
      el('span', { text:'No image assigned' }));
  }
  if(n.type === 'control'){
    // UI container: invisible in the running project. No rectangle, no
    // background — editor selection guides are added via the .sel class.
    return el('div', { class:'vp-ctrl' });
  }
  if(n.type === 'button'){
    return el('div', { class:'vp-btn', style:{ background: n.color || '#f2f2f4', color: n.textColor || '#0b0b0d' }, text: n.text || 'Button' });
  }
  return el('div', { class:'vp-emptyimg' }, el('span', { text: n.name }));
}

export function buildNodeEl(node, { interactive = false, onPointerDown, onHandleDown, onRotateDown, offset, projectId } = {}){
  const d = el('div', { class:'vp-node t-' + node.type, dataset:{ id: node.id } });
  applyNodeStyle(d, node, offset);
  d.append(nodeContentEl(node, projectId));
  if(interactive){
    d.addEventListener('pointerdown', (e) => onPointerDown(e, node, d));
    const corners = ['tl', 'tr', 'bl', 'br'];
    for(const c of corners){
      const h = el('div', { class:'vp-handle', dataset:{ corner: c } });
      h.addEventListener('pointerdown', (e) => onHandleDown(e, node, d, c));
      d.append(h);
    }
    const rh = el('div', { class:'vp-rot' });
    rh.addEventListener('pointerdown', (e) => onRotateDown(e, node, d));
    d.append(rh);
  }
  return d;
}

export function mountViewport(host, ctrl){
  const project = ctrl.project;
  let cw = project.canvas.width;
  let ch = project.canvas.height;

  // ----- view state (editor viewport ≠ project canvas size) -----
  let s = 1;             // zoom
  let ox = 0, oy = 0;    // fit offsets (computed)
  let px = 0, py = 0;    // user pan offsets
  let zoomMode = loadSettings().fitOnOpen ? 'fit' : 'free';
  if(zoomMode === 'free'){ s = 1; }

  const emptyEl = el('div', { class:'cnv-empty', text:'Canvas is empty — add an Image node from the Nodes panel.' });
  const cnv = el('div', { class:'cnv' }, emptyEl);
  cnv.style.width = cw + 'px';
  cnv.style.height = ch + 'px';
  cnv.style.setProperty('--canvas-bg', project.canvas.background);
  if(!loadSettings().showGrid) cnv.classList.add('no-grid');
  const chip = el('div', { class:'vp-chip', text:'' });
  const rotChip = el('div', { class:'vp-rotchip', text:'' });
  rotChip.style.display = 'none';
  const stage = el('div', { class:'vp-stage' }, cnv, chip, rotChip);
  host.append(stage);

  // ---------- view transform ----------
  function setView(){
    cnv.style.transform = 'translate(' + (ox + px) + 'px, ' + (oy + py) + 'px) scale(' + s + ')';
    cnv.style.setProperty('--vs', s);
    chip.textContent = Math.round(s * 100) + '%' + (zoomMode === 'fit' ? ' · fit' : '');
    ctrl.busE.emit('view:changed', { zoom: s, mode: zoomMode });
  }
  function fitOffsets(){
    const r = stage.getBoundingClientRect();
    ox = Math.round((r.width - cw * s) / 2);
    oy = Math.round((r.height - ch * s) / 2);
  }
  function fit(){
    const r = stage.getBoundingClientRect();
    const pad = 28;
    let ns = Math.min((r.width - pad * 2) / cw, (r.height - pad * 2) / ch, 1);
    if(!Number.isFinite(ns) || ns <= 0) ns = 0.05;
    s = ns;
    px = 0; py = 0;
    zoomMode = 'fit';
    fitOffsets();
    setView();
  }
  function zoomTo(ns, cx, cy){
    ns = clamp(ns, 0.05, 8);
    const r = stage.getBoundingClientRect();
    if(cx == null){ cx = r.width / 2; cy = r.height / 2; }
    const ex = ox + px, ey = oy + py;
    const k = ns / s;
    px = (cx - (cx - ex) * k) - ox;
    py = (cy - (cy - ey) * k) - oy;
    s = ns;
    zoomMode = 'free';
    setView();
  }
  function stageToCanvas(clientX, clientY){
    const r = stage.getBoundingClientRect();
    return {
      x: (clientX - r.left - (ox + px)) / s,
      y: (clientY - r.top - (oy + py)) / s,
    };
  }

  // ---------- node elements ----------
  const els = new Map();
  function syncSelection(){
    const sel = ctrl.selectedId();
    for(const [id, e] of els) e.classList.toggle('sel', id === sel);
  }
  function updateEmpty(){ emptyEl.style.display = project.nodes.length ? 'none' : 'flex'; }
  function byIdMap(){ return new Map(project.nodes.map(n => [n.id, n])); }
  function makeEl(node){
    return buildNodeEl(node, {
      interactive:true,
      onPointerDown: onNodeDown,
      onHandleDown: onHandleDown,
      onRotateDown: onRotateDown,
      offset: nodeAbsOffset(node, byIdMap()),
      projectId: project.id,
    });
  }
  // re-append elements in draw order (parents before children, siblings in
  // array order) so nested nodes always stack above their parents
  function syncOrder(){
    for(const n of drawOrder(project.nodes)){
      const e = els.get(n.id);
      if(e) cnv.append(e);
    }
  }
  // recompute styles for a node's whole subtree (parent moved/resized)
  function restyleSubtree(node){
    const map = byIdMap();
    const walk = (parent, depth) => {
      if(depth > 100) return;
      for(const c of project.nodes){
        if(c.parentId !== parent.id) continue;
        const ce = els.get(c.id);
        if(ce) applyNodeStyle(ce, c, nodeAbsOffset(c, map));
        walk(c, depth + 1);
      }
    };
    walk(node, 0);
  }
  function renderAll(){
    for(const e of els.values()) e.remove();
    els.clear();
    for(const n of drawOrder(project.nodes)){
      const e = makeEl(n);
      els.set(n.id, e);
      cnv.append(e);
    }
    syncSelection();
    updateEmpty();
  }

  // ---------- gesture plumbing ----------
  let activeGesture = null; // { cancel() } — canceled by tool switch / pinch

  // Generic single-pointer drag. compute(dx, dy, ev) -> {node, patch}|null.
  // Base values are captured at gesture start; a screen-space dead zone
  // (default 4px) separates clicks/taps from drags so selecting or tapping
  // a node never modifies it; the final frame is flushed synchronously on
  // release, then committed to history once.
  function track(targetEl, e, compute, before, label, threshold = 4){
    try{ targetEl.setPointerCapture(e.pointerId); }catch(err){}
    const sx = e.clientX, sy = e.clientY;
    let moved = false, raf = 0, pending = null;
    const flush = () => {
      raf = 0;
      if(!pending) return;
      ctrl.liveUpdate(pending.node, pending.patch);
      pending = null;
    };
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if(!moved && Math.hypot(dx, dy) < threshold) return; // tap/click, not a drag
      moved = true;
      const next = compute(dx, dy, ev);
      if(next){ pending = next; if(!raf) raf = requestAnimationFrame(flush); }
    };
    const finish = (commit) => {
      targetEl.removeEventListener('pointermove', move);
      targetEl.removeEventListener('pointerup', up);
      targetEl.removeEventListener('pointercancel', up);
      if(raf){ cancelAnimationFrame(raf); raf = 0; }
      if(pending && commit){ ctrl.liveUpdate(pending.node, pending.patch); pending = null; }
      if(moved && commit) ctrl.endTransform(before.node, before.patch, label);
      if(activeGesture === g) activeGesture = null;
    };
    const up = () => finish(true);
    const g = {
      cancel(){ finish(true); },
      discard(){ finish(false); },
    };
    targetEl.addEventListener('pointermove', move);
    targetEl.addEventListener('pointerup', up);
    targetEl.addEventListener('pointercancel', up);
    activeGesture = g;
    return g;
  }

  // ---------- tools ----------
  // Node pointerdowns intentionally DO NOT start canvas pan and DO NOT stop
  // propagation: the stage-level handler is the single pan initiator (tool
  // must be 'pan'), so a drag over a node can never double-attach a pan.
  function onNodeDown(e, node, elm){
    if(ctrl.mode() !== 'edit') return;
    if(e.pointerType === 'mouse' && e.button !== 0) return;
    const tool = ctrl.tool();
    if(tool === 'pan') return; // stage handler pans; selection untouched
    if(!els.get(node.id)) return;
    ctrl.select(node.id);
    if(tool === 'move'){
      const orig = { x: node.x, y: node.y };
      // children are contained by their parent's layout area (never disconnect)
      const p = node.parentId ? byIdMap().get(node.parentId) : null;
      const bW = p ? p.w : cw;
      const bH = p ? p.h : ch;
      track(stage, e,
        (dx, dy) => ({ node, patch: {
          x: clamp(Math.round(orig.x + dx / s), 0, Math.max(0, bW - node.w)),
          y: clamp(Math.round(orig.y + dy / s), 0, Math.max(0, bH - node.h)),
        } }),
        { node, patch: orig }, 'Move node');
    }
    // select / scale / rotate: body tap only selects; handles drive gestures
  }

  function onHandleDown(e, node, elm, corner){
    if(ctrl.mode() !== 'edit' || ctrl.tool() !== 'scale') return;
    e.preventDefault();
    const orig = { x: node.x, y: node.y, w: node.w, h: node.h };
    // children resize within their parent's layout area
    const p = node.parentId ? byIdMap().get(node.parentId) : null;
    const bW = p ? p.w : cw;
    const bH = p ? p.h : ch;
    const minW = Math.max(16, node.minW || 0);
    const minH = Math.max(16, node.minH || 0);
    const dirX = corner.indexOf('l') >= 0 ? -1 : 1;
    const dirY = corner.indexOf('t') >= 0 ? -1 : 1;
    const ax = dirX < 0 ? orig.x + orig.w : orig.x;  // anchor (opposite corner)
    const ay = dirY < 0 ? orig.y + orig.h : orig.y;
    track(stage, e,
      (dx, dy) => {
        let w = clamp(orig.w + (dx / s) * dirX, minW, dirX > 0 ? bW - ax : ax);
        let h = clamp(orig.h + (dy / s) * dirY, minH, dirY > 0 ? bH - ay : ay);
        if(ctrl.toolOptions().keepRatio){
          // dominant axis drives the ratio so the gesture feels predictable
          let f = Math.abs(dx) >= Math.abs(dy) ? w / orig.w : h / orig.h;
          if(!Number.isFinite(f) || f <= 0) f = 1;
          w = orig.w * f; h = orig.h * f;
          const maxW = dirX > 0 ? bW - ax : ax;
          const maxH = dirY > 0 ? bH - ay : ay;
          if(w > maxW || w < minW) w = clamp(w, minW, maxW), h = w / orig.w * orig.h;
          if(h > maxH || h < minH) h = clamp(h, minH, maxH), w = h / orig.h * orig.w;
        }
        w = Math.round(w); h = Math.round(h);
        return { node, patch: {
          x: dirX < 0 ? Math.round(ax - w) : ax,
          y: dirY < 0 ? Math.round(ay - h) : ay,
          w, h,
        } };
      },
      { node, patch: orig }, 'Resize node');
  }

  function onRotateDown(e, node, elm){
    if(ctrl.mode() !== 'edit' || ctrl.tool() !== 'rotate') return;
    e.preventDefault();
    const orig = { rot: node.rot || 0 };
    const cx = node.x + node.w / 2;
    const cy = node.y + node.h / 2;
    let chipShown = false;
    track(stage, e,
      (dx, dy, ev) => {
        if(!chipShown){ rotChip.style.display = 'block'; chipShown = true; }
        const p = stageToCanvas(ev.clientX, ev.clientY);
        let deg = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
        if(ctrl.toolOptions().snapRotate) deg = Math.round(deg / 15) * 15;
        deg = Math.round(deg * 10) / 10;
        const r = stage.getBoundingClientRect();
        rotChip.style.left = clamp(ev.clientX - r.left + 14, 8, r.width - 60) + 'px';
        rotChip.style.top = clamp(ev.clientY - r.top - 30, 8, r.height - 30) + 'px';
        rotChip.textContent = Math.round(deg) + '°';
        return { node, patch: { rot: deg } };
      },
      { node, patch: orig }, 'Rotate node', 6); // larger dead zone: taps never twist the node
    // hide chip when the gesture ends for any reason
    const done = () => { rotChip.style.display = 'none'; stage.removeEventListener('pointerup', done); stage.removeEventListener('pointercancel', done); };
    stage.addEventListener('pointerup', done);
    stage.addEventListener('pointercancel', done);
  }

  function startPan(e){
    if(ctrl.mode() !== 'edit') return;
    if(e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    try{ stage.setPointerCapture(e.pointerId); }catch(err){}
    const last = { x: e.clientX, y: e.clientY };
    const move = (ev) => {
      px += ev.clientX - last.x;
      py += ev.clientY - last.y;
      last.x = ev.clientX; last.y = ev.clientY;
      zoomMode = 'free';
      setView();
    };
    const up = () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      if(activeGesture === g) activeGesture = null;
    };
    const g = { cancel(){ up(); }, discard(){ up(); } };
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    activeGesture = g;
  }

  // ---------- stage-level pointers: deselect + pinch zoom/pan ----------
  const pointers = new Map();
  let pinch = null; // { d0, s0, ex0, ey0, mid0 }

  stage.addEventListener('pointerdown', (e) => {
    if(ctrl.mode() !== 'edit') return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const onEmpty = e.target === stage || e.target === cnv;
    if(pointers.size === 1){
      if(ctrl.tool() === 'pan') startPan(e);
      else if(onEmpty && ctrl.tool() !== 'pan') ctrl.select(null);
      return;
    }
    if(pointers.size === 2){
      // second finger joins: pinch wins, single gestures are committed & released
      if(activeGesture) activeGesture.cancel();
      activeGesture = null;
      const pts = [...pointers.values()];
      pinch = {
        d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        s0: s,
        ex0: ox + px, ey0: oy + py,
        mid0: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      };
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if(!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if(pinch && pointers.size >= 2){
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const r = stage.getBoundingClientRect();
      zoomTo(clamp(pinch.s0 * d / pinch.d0, 0.05, 8), mid.x - r.left, mid.y - r.top);
      px += mid.x - pinch.mid0.x;
      py += mid.y - pinch.mid0.y;
      pinch.mid0 = mid;
      setView();
    }
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if(pinch && pointers.size < 2) pinch = null;
  };
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);

  stage.addEventListener('wheel', (e) => {
    if(ctrl.mode() !== 'edit') return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * 0.0015);
    zoomTo(s * factor, e.clientX - r.left, e.clientY - r.top);
  }, { passive:false });

  // ---------- tool switching ----------
  function applyTool(t){
    cnv.dataset.tool = TOOL_LIST.indexOf(t) >= 0 ? t : 'select';
    if(activeGesture){ activeGesture.cancel(); activeGesture = null; } // no accidental modifications
  }
  const offTool = ctrl.busE.on('tool:changed', (d) => applyTool(d.tool));
  applyTool(ctrl.tool());

  // ---------- editor prefs ----------
  const offPrefs = ctrl.busE.on('prefs:changed', () => {
    cnv.classList.toggle('no-grid', !loadSettings().showGrid);
  });

  // ---------- resize / canvas changes ----------
  function onResize(){
    if(zoomMode === 'fit') fit();
    else { fitOffsets(); setView(); } // keep the fit offsets fresh for centering
  }
  let ro = null;
  function scheduleResize(){ requestAnimationFrame(onResize); }
  if(window.ResizeObserver){ ro = new ResizeObserver(scheduleResize); ro.observe(stage); }
  else window.addEventListener('resize', scheduleResize); // older WebViews

  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(d.kind === 'add'){
      const e2 = makeEl(d.node);
      els.set(d.node.id, e2);
      cnv.append(e2);
      syncOrder();
      syncSelection();
      updateEmpty();
    } else if(d.kind === 'remove'){
      const e2 = els.get(d.id);
      if(e2){ e2.remove(); els.delete(d.id); }
      syncOrder();
      updateEmpty();
    } else if(d.kind === 'update'){
      const e2 = els.get(d.id);
      const n = ctrl.nodeById(d.id);
      if(e2 && n){
        applyNodeStyle(e2, n, nodeAbsOffset(n, byIdMap()));
        // content-affecting properties (image src, button text/colors) must
        // refresh the element's content, not just its transform
        const CONTENT_KEYS = ['src', 'text', 'color', 'textColor'];
        if(d.patch && Object.keys(d.patch).some(k => CONTENT_KEYS.indexOf(k) >= 0)){
          if(e2.firstChild) e2.removeChild(e2.firstChild);
          e2.insertBefore(nodeContentEl(n, ctrl.project.id), e2.firstChild);
        }
        // hierarchy changes: re-order; position/size changes: keep the whole
        // subtree glued to its parent (children never disconnect)
        if(d.patch && Object.keys(d.patch).indexOf('parentId') >= 0) syncOrder();
        if(d.patch && ['x', 'y', 'w', 'h', 'rot', 'sx', 'sy', 'parentId'].some(k => Object.keys(d.patch).indexOf(k) >= 0)){
          restyleSubtree(n);
        }
      }
    } else if(d.kind === 'canvas'){
      cw = project.canvas.width;
      ch = project.canvas.height;
      cnv.style.width = cw + 'px';
      cnv.style.height = ch + 'px';
      cnv.style.setProperty('--canvas-bg', project.canvas.background);
      requestAnimationFrame(() => { if(zoomMode === 'fit') fit(); else { fitOffsets(); setView(); } });
    } else if(d.kind === 'reload'){
      renderAll();
    }
  });
  const offSel = ctrl.busE.on('sel:changed', syncSelection);
  const offMode = ctrl.busE.on('mode:changed', (m) => { if(m.mode === 'edit') requestAnimationFrame(onResize); });

  // ---------- initial view + public api ----------
  if(zoomMode === 'fit') requestAnimationFrame(fit);
  else requestAnimationFrame(() => { fitOffsets(); setView(); });
  renderAll();

  return {
    setZoom(z){ zoomTo(z); },
    zoomBy(f){ zoomTo(s * f); },
    zoom(){ return s; },
    fit,
    reset(){ px = 0; py = 0; fit(); },
    destroy(){
      if(ro) ro.disconnect(); else window.removeEventListener('resize', scheduleResize);
      offNp(); offSel(); offMode(); offTool(); offPrefs();
    },
  };
}
