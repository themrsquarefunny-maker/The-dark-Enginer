// apps/editor/toolbar.js — editing toolbar between navbar and viewport.
// Groups: undo/redo | object editing tools | contextual tool options |
// viewport zoom. Active tool is visually distinct; switching tools
// cancels in-flight gestures (viewport side) so nothing is modified
// by accident.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';

const TOOLS = [
  { id:'pan',    icon:'hand',   label:'Navigate (pan the canvas)' },
  { id:'select', icon:'cursor', label:'Select objects' },
  { id:'move',   icon:'move',   label:'Move objects' },
  { id:'scale',  icon:'expand', label:'Scale objects (corner handles)' },
  { id:'rotate', icon:'rotcw',  label:'Rotate objects (rotation handle)' },
];

export function buildToolbar(host, ctrl){
  const toolBtns = new Map();

  // undo / redo (editing-group)
  const undoBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Undo (Ctrl+Z)', 'aria-label':'Undo',
    html: icon('undo', 16), onclick: () => ctrl.undo() });
  const redoBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Redo (Ctrl+Y)', 'aria-label':'Redo',
    html: icon('redo', 16), onclick: () => ctrl.redo() });
  let hist = { canUndo:false, canRedo:false };

  // tools
  for(const t of TOOLS){
    const b = el('button', { class:'btn ghost iconbtn sm tbtn', type:'button', title:t.label, 'aria-label':t.label,
      'aria-pressed':'false', html: icon(t.icon, 16),
      onclick: () => ctrl.setTool(t.id) });
    toolBtns.set(t.id, b);
  }

  // contextual options for the active tool
  const options = el('div', { class:'tb-options' });
  function renderOptions(tool){
    clear(options);
    if(tool === 'scale'){
      options.append(switchOption('Keep ratio', !!ctrl.toolOptions().keepRatio, (v) => ctrl.setToolOptions({ keepRatio:v })));
    } else if(tool === 'rotate'){
      options.append(switchOption('Snap 15°', !!ctrl.toolOptions().snapRotate, (v) => ctrl.setToolOptions({ snapRotate:v })));
    }
  }
  function switchOption(label, checked, onChange){
    const input = el('input', { type:'checkbox', checked: !!checked, 'aria-label': label,
      onchange: () => onChange(input.checked) });
    return el('label', { class:'tb-opt' },
      el('span', { text: label }),
      el('span', { class:'switch sm' }, input, el('span', { class:'knob' })));
  }

  // zoom group
  const pctBtn = el('button', { class:'btn ghost tb-pct', type:'button', title:'Zoom to 100%', 'aria-label':'Zoom to 100%',
    text:'100%', onclick: () => ctrl.vp && ctrl.vp.setZoom(1) });
  const zoomOut = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Zoom out', 'aria-label':'Zoom out',
    html: icon('minus', 16), onclick: () => ctrl.vp && ctrl.vp.zoomBy(0.8) });
  const zoomIn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Zoom in', 'aria-label':'Zoom in',
    html: icon('plus', 16), onclick: () => ctrl.vp && ctrl.vp.zoomBy(1.25) });
  const fitBtn = el('button', { class:'btn ghost sm tb-txt', type:'button', title:'Fit canvas to the workspace', 'aria-label':'Fit canvas',
    html: icon('maximize', 15) + '<span>Fit</span>', onclick: () => ctrl.vp && ctrl.vp.fit() });
  const resetBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Reset viewport (fit, recenter)', 'aria-label':'Reset viewport',
    html: icon('refresh', 16), onclick: () => ctrl.vp && ctrl.vp.reset() });

  function syncTool(t){
    for(const [id, b] of toolBtns){
      const on = id === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    renderOptions(t);
  }
  function syncHist(){
    undoBtn.disabled = ctrl.mode() !== 'edit' || !hist.canUndo;
    redoBtn.disabled = ctrl.mode() !== 'edit' || !hist.canRedo;
  }
  function syncMode(m){
    const editing = m.mode === 'edit';
    for(const b of toolBtns.values()) b.disabled = !editing;
    zoomOut.disabled = zoomIn.disabled = pctBtn.disabled = fitBtn.disabled = resetBtn.disabled = !editing;
    syncHist();
  }

  ctrl.busE.on('tool:changed', (d) => syncTool(d.tool));
  ctrl.busE.on('hist:changed', (h) => { hist = h; syncHist(); });
  ctrl.busE.on('mode:changed', syncMode);
  ctrl.busE.on('view:changed', (v) => { pctBtn.textContent = Math.round(v.zoom * 100) + '%'; });
  syncTool(ctrl.tool());
  syncHist();

  host.append(
    undoBtn, redoBtn, el('span', { class:'sep' }),
    ...TOOLS.map(t => toolBtns.get(t.id)),
    options, el('span', { class:'grow' }),
    zoomOut, pctBtn, zoomIn, el('span', { class:'sep' }), fitBtn, resetBtn
  );
}
