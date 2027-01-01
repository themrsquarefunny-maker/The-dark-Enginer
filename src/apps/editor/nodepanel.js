// apps/editor/nodepanel.js — node hierarchy + properties inspector.
// Left panel of the editor: Add Node / Delete Node, hierarchy with
// clear selected/unselected states, and position/size/rename fields
// for the selected node. Fully synchronized with the viewport through
// the editor event bus.
import { el, clear, clamp } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { openPopover } from '../../ui/modal.js';
import { listNodeTypes, NODE_TYPES } from '../../core/project.js';

// Node-type creation flows. New node types plug in here (registry-driven).
const CREATE_FLOWS = {
  image: (ctrl) => ctrl.addImageFlow(),
};

export function mountPanel(host, ctrl){
  const project = ctrl.project;
  const rows = new Map();

  const delBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Delete Node', 'aria-label':'Delete Node',
    html: icon('trash', 15),
    onclick: () => { const n = ctrl.nodeById(ctrl.selectedId()); if(n) ctrl.removeNodeFlow(n); } });

  const addBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>Add Node</span>',
    onclick: () => {
      openPopover(addBtn, listNodeTypes().map(t => ({
        label: t.label,
        icon: t.icon,
        title: t.description,
        onClick: () => {
          const flow = CREATE_FLOWS[t.id];
          if(flow) flow(ctrl);
          else toast('This node type is not implemented yet.', { kind:'warn' });
        },
      })), { align:'start' });
    } });

  const listEl = el('div', { class:'np-list', role:'listbox', 'aria-label':'Node hierarchy' });
  const emptyEl = el('div', { class:'np-empty', style:{ display:'none' } },
    el('div', { class:'e-ic', html: icon('image', 36) }),
    el('div', { text:'No nodes yet' }),
    el('div', { class:'hint', text:'Use “Add Node” to place your first Image.' })
  );
  const listWrap = el('div', { style:{ flex:'1', minHeight:'0', display:'flex', flexDirection:'column' } }, listEl, emptyEl);
  const insp = el('div', { class:'np-insp' });
  let fields = null;

  function rowFor(n){
    const r = el('div', { class:'np-row', role:'option', tabindex:'0', dataset:{ id:n.id },
      onclick: () => ctrl.select(n.id),
      onkeydown: (e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); ctrl.select(n.id); } } },
      el('span', { class:'n-ic', html: icon((NODE_TYPES[n.type] || {}).icon || 'image', 15) }),
      el('span', { class:'n-name', text: n.name })
    );
    r.append(el('span', { class:'n-act' },
      el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Rename', 'aria-label':'Rename node',
        html: icon('pencil', 14),
        onclick: (e) => { e.stopPropagation(); ctrl.renameNodeFlow(n); } }),
      el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Remove', 'aria-label':'Remove node',
        html: icon('trash', 14),
        onclick: (e) => { e.stopPropagation(); ctrl.removeNodeFlow(n); } })
    ));
    return r;
  }

  function renderList(){
    clear(listEl);
    rows.clear();
    for(const n of project.nodes){
      const r = rowFor(n);
      rows.set(n.id, r);
      listEl.append(r);
    }
    const has = project.nodes.length > 0;
    listEl.style.display = has ? '' : 'none';
    emptyEl.style.display = has ? 'none' : 'flex';
    delBtn.disabled = !ctrl.selectedId();
  }

  function syncSelection(){
    const sel = ctrl.selectedId();
    for(const [id, r] of rows) r.classList.toggle('sel', id === sel);
    delBtn.disabled = !sel;
    renderInspector();
  }

  // ----- inspector -----
  function numField(label, input){
    return el('div', { class:'field' }, el('label', { class:'field-label', text: label }), input);
  }
  function mkNum(node, key, min, max){
    const input = el('input', { class:'input', type:'number', step:'1', value: node[key], min, max,
      'aria-label': key.toUpperCase(),
      onchange: () => {
        const v = Math.round(Number(input.value));
        if(Number.isFinite(v)) ctrl.commitProps(node, { [key]: clamp(v, min, max) });
        else input.value = node[key];
      } });
    return input;
  }
  function renderInspector(){
    clear(insp);
    fields = null;
    const n = ctrl.nodeById(ctrl.selectedId());
    if(!n){
      insp.append(el('div', { class:'insp-hint', text:'Select a node to edit its properties.' }));
      return;
    }
    const nameIn = el('input', { class:'input', type:'text', maxlength:'60', value: n.name, 'aria-label':'Node name',
      onchange: () => {
        const v = nameIn.value.trim();
        if(v && v !== n.name) ctrl.renameNode(n, v);
        else nameIn.value = n.name;
      } });
    const xIn = mkNum(n, 'x', 0, Math.max(0, project.canvas.width - n.w));
    const yIn = mkNum(n, 'y', 0, Math.max(0, project.canvas.height - n.h));
    const wIn = mkNum(n, 'w', 16, project.canvas.width);
    const hIn = mkNum(n, 'h', 16, project.canvas.height);
    const rotIn = mkNum(n, 'rot', -360, 360);
    fields = { node:n, name:nameIn, x:xIn, y:yIn, w:wIn, h:hIn, rot:rotIn };
    insp.append(
      el('div', { class:'field' }, el('label', { class:'field-label', text:'Name' }), nameIn),
      el('div', { class:'insp-grid' },
        numField('X', xIn), numField('Y', yIn), numField('W', wIn), numField('H', hIn), numField('R°', rotIn)),
      el('div', { class:'insp-hint', text:'Values apply on Enter or blur. Tools: navigate, select, move, scale and rotate above the viewport.' })
    );
  }
  function syncInspector(patchKeys){
    if(!fields) return;
    const n = fields.node;
    const sync = (input, key) => {
      if(document.activeElement !== input) input.value = n[key];
    };
    if(!patchKeys || patchKeys.includes('name')) sync(fields.name, 'name');
    if(!patchKeys || patchKeys.includes('x')) sync(fields.x, 'x');
    if(!patchKeys || patchKeys.includes('y')) sync(fields.y, 'y');
    if(!patchKeys || patchKeys.includes('w')) sync(fields.w, 'w');
    if(!patchKeys || patchKeys.includes('h')) sync(fields.h, 'h');
    if(!patchKeys || patchKeys.includes('rot')) sync(fields.rot, 'rot');
  }

  // ----- subscriptions -----
  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(d.kind === 'add' || d.kind === 'remove' || d.kind === 'reload'){
      renderList();
      renderInspector();
    } else if(d.kind === 'update'){
      const r = rows.get(d.id);
      const n = ctrl.nodeById(d.id);
      if(r && n) r.querySelector('.n-name').textContent = n.name;
      syncInspector(d.patch ? Object.keys(d.patch) : null);
    }
  });
  const offSel = ctrl.busE.on('sel:changed', syncSelection);

  host.append(
    el('div', { class:'np-head' },
      el('span', { class:'sect-label', text:'Nodes' }),
      addBtn, delBtn),
    el('div', { class:'np-cap', text:'Order = draw order — later nodes render on top.' }),
    listWrap,
    insp
  );

  renderList();
  renderInspector();

  return { destroy(){ offNp(); offSel(); } };
}
