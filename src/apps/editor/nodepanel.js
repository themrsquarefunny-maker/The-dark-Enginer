// apps/editor/nodepanel.js — three-section panel: NODES · SCRIPTS · PROPERTIES.
// All sections stay mounted and are shown/hidden, so switching sections
// never loses state (including open script editors). The Nodes section
// keeps the hierarchy + add/delete; Properties is a grouped inspector;
// Scripts (list + visual script workspace) live in scripteditor.js.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { openPopover } from '../../ui/modal.js';
import { listNodeTypes, NODE_TYPES } from '../../core/project.js';
import { mountScriptsSection } from './scripteditor.js';

// Node-type creation flows (registry-driven). New node types plug in here.
const CREATE_FLOWS = {
  image: (ctrl) => ctrl.addImageFlow(),
};

export function mountPanel(host, ctrl){
  const project = ctrl.project;

  // ---------- section nav ----------
  const SECTIONS = [
    { id:'nodes', label:'Nodes', icon:'layout' },
    { id:'scripts', label:'Scripts', icon:'script' },
    { id:'props', label:'Properties', icon:'sliders' },
  ];
  let active = 'nodes';
  const navBtns = new Map();
  const nav = el('div', { class:'pnav', role:'tablist', 'aria-label':'Panel sections' });
  for(const s of SECTIONS){
    const b = el('button', { class:'pnav-btn', type:'button', role:'tab',
      title: s.label, 'aria-label': s.label,
      html: icon(s.icon, 14) + '<span>' + s.label + '</span>',
      onclick: () => show(s.id) });
    navBtns.set(s.id, b);
    nav.append(b);
  }

  const nodesSec = el('div', { class:'psec', role:'tabpanel' });
  const scriptsSec = el('div', { class:'psec', role:'tabpanel' });
  const propsSec = el('div', { class:'psec', role:'tabpanel' });
  host.append(nav, nodesSec, scriptsSec, propsSec);

  function show(id){
    active = id;
    for(const [sid, b] of navBtns){
      const on = sid === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    nodesSec.hidden = id !== 'nodes';
    scriptsSec.hidden = id !== 'scripts';
    propsSec.hidden = id !== 'props';
  }

  // =========================================================
  // A. NODES — hierarchy + add/delete
  // =========================================================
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
  const emptyEl = el('div', { class:'np-empty' },
    el('div', { class:'e-ic', html: icon('image', 36) }),
    el('div', { text:'No nodes yet' }),
    el('div', { class:'hint', text:'Use “Add Node” to place your first Image.' })
  );
  nodesSec.append(
    el('div', { class:'np-head' },
      el('span', { class:'sect-label', text:'Hierarchy' }),
      addBtn, delBtn),
    el('div', { class:'np-cap', text:'Order = draw order — later nodes render on top.' }),
    el('div', { class:'np-listwrap' }, listEl, emptyEl)
  );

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

  function syncSelectionNodes(){
    const sel = ctrl.selectedId();
    for(const [id, r] of rows) r.classList.toggle('sel', id === sel);
    delBtn.disabled = !sel;
  }

  // =========================================================
  // C. PROPERTIES — grouped inspector (Godot-inspired)
  // =========================================================
  const propsBody = el('div', { class:'props-body' });
  propsSec.append(
    el('div', { class:'np-head' }, el('span', { class:'sect-label', text:'Inspector' })),
    propsBody
  );

  let fields = null;

  function numField(label, input, hint){
    return el('div', { class:'field' },
      el('label', { class:'field-label', text: label }), input,
      hint ? el('span', { class:'hint', style:{ fontSize:'11px' }, text: hint }) : null);
  }
  function mkNum(node, key, min, max, dec){
    const step = dec ? (dec >= 2 ? '0.01' : '0.1') : '1';
    const input = el('input', { class:'input', type:'number', step, value: node[key], min, max,
      'aria-label': key.toUpperCase(),
      onchange: () => {
        const raw = Number(input.value);
        if(!Number.isFinite(raw)){ input.value = node[key]; return; }
        const f = Math.pow(10, dec || 0);
        const v = Math.round(Math.max(min, Math.min(max, raw)) * f) / f;
        ctrl.commitProps(node, { [key]: v });
      } });
    return input;
  }
  function group(title, ...kids){
    return el('div', { class:'prop-group' },
      el('div', { class:'prop-group-title', text: title }),
      ...kids);
  }

  function renderInspector(){
    clear(propsBody);
    fields = null;
    const n = ctrl.nodeById(ctrl.selectedId());
    if(!n){
      propsBody.append(el('div', { class:'insp-hint', style:{ padding:'18px 8px' }, text:'Select a node to inspect its properties.' }));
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
    const rotIn = mkNum(n, 'rot', -360, 360, 1);
    const wIn = mkNum(n, 'w', 16, project.canvas.width);
    const hIn = mkNum(n, 'h', 16, project.canvas.height);
    const sxIn = mkNum(n, 'sx', 0.05, 20, 2);
    const syIn = mkNum(n, 'sy', 0.05, 20, 2);
    fields = { node:n, name:nameIn, x:xIn, y:yIn, w:wIn, h:hIn, rot:rotIn, sx:sxIn, sy:syIn };
    propsBody.append(
      group('Node', el('div', { class:'prop-grid' }, el('div', { class:'field', style:{ gridColumn:'1 / -1' } },
        el('label', { class:'field-label', text:'Name' }), nameIn))),
      group('Transform',
        el('div', { class:'prop-grid' },
          numField('Position X', xIn), numField('Position Y', yIn),
          numField('Rotation °', rotIn, 'Degrees; positive = clockwise'))),
      group('Size',
        el('div', { class:'prop-grid' },
          numField('Width', wIn), numField('Height', hIn),
          numField('Scale X', sxIn, 'Content multiplier (1 = original)'), numField('Scale Y', syIn))),
      el('div', { class:'insp-hint', text:'Values apply on Enter or blur. Editing tools live above the viewport.' })
    );
  }
  function syncInspector(patchKeys){
    if(!fields) return;
    const n = fields.node;
    if(ctrl.nodeById(ctrl.selectedId()) !== n){ renderInspector(); return; }
    const sync = (input, key) => {
      if(document.activeElement !== input) input.value = n[key];
    };
    const keys = patchKeys || Object.keys(fields).filter(k => k !== 'node');
    if(keys.includes('name')) sync(fields.name, 'name');
    if(keys.includes('x')) sync(fields.x, 'x');
    if(keys.includes('y')) sync(fields.y, 'y');
    if(keys.includes('w')) sync(fields.w, 'w');
    if(keys.includes('h')) sync(fields.h, 'h');
    if(keys.includes('rot')) sync(fields.rot, 'rot');
    if(keys.includes('sx')) sync(fields.sx, 'sx');
    if(keys.includes('sy')) sync(fields.sy, 'sy');
  }

  // =========================================================
  // B. SCRIPTS — list + visual script workspace (scripteditor.js)
  // =========================================================
  const scriptsApi = mountScriptsSection(scriptsSec, ctrl);

  // ---------- subscriptions ----------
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
  const offSel = ctrl.busE.on('sel:changed', () => {
    syncSelectionNodes();
    renderInspector();
  });
  const offScripts = ctrl.busE.on('scripts:changed', () => {
    // node list may have changed (renames/deletes) — keep extend selectors honest
    scriptsApi.refreshTargets();
  });

  renderList();
  renderInspector();
  show('nodes');

  return { destroy(){ offNp(); offSel(); offScripts(); scriptsApi.destroy(); } };
}
