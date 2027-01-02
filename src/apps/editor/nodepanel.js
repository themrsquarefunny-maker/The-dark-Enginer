// apps/editor/nodepanel.js — three-section panel: NODES · SCRIPTS · PROPERTIES.
// All sections stay mounted and are shown/hidden, so switching sections
// never loses state (including open script editors).
// Alpha 0.3.5: the inspector adapts to the node type (only relevant
// properties are shown), Image nodes get an image-resource section, and a
// SCRIPT DEL NODO category manages script assignment.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { openPopover } from '../../ui/modal.js';
import { listNodeTypes, NODE_TYPES, drawOrder } from '../../core/project.js';
import { mountScriptsSection } from './scripteditor.js';
import { bus } from '../../core/events.js';
import { listProjectAssets } from '../../core/storage.js';
import { importImageFile, replaceAsset, assetImgEl, scanProjectRefs, makeRef, ACCEPT_ATTR } from '../../core/assets.js';
import { collectVars, VAR_TYPES, VAR_TYPE_INFO, ANNOTATIONS } from '../../core/scripts.js';
import { varValueInput, coerceVarValue } from './varvalue.js';
import { openAssetBrowser } from './assetpicker.js';

function fmtSize(bytes){
  if(bytes == null) return '';
  if(bytes < 1024) return bytes + ' B';
  if(bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

// Node-type creation flows (registry-driven). Image nodes are created
// EMPTY — the image is assigned afterwards in Properties.
const CREATE_FLOWS = {
  image: (ctrl) => ctrl.addNode('image'),
  control: (ctrl) => ctrl.addNode('control'),
  button: (ctrl) => ctrl.addNode('button'),
};

function nodeDepth(n, byId){
  let depth = 0, cur = n, guard = 0;
  while(cur && cur.parentId && guard < 100){
    const p = byId.get(cur.parentId);
    if(!p) break;
    depth++; cur = p; guard++;
  }
  return depth;
}

export function mountPanel(host, ctrl){
  const project = ctrl.project;
  let scriptApi = null; // assigned after mount; actions run lazily
  let assetNamesSet = new Set();
  async function refreshAssetNames(){
    const assets = await listProjectAssets(project.id);
    assetNamesSet = new Set(assets.map(a => a.name));
  }
  refreshAssetNames();
  const offAssets = bus.on('assets:changed', () => { refreshAssetNames(); });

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
    el('div', { class:'hint', text:'Use “Add Node” to place your first node.' })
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
      (NODE_TYPES[n.type] || {}).container
        ? el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Add child node', 'aria-label':'Add child node',
            html: icon('plus', 14),
            onclick: (e) => { e.stopPropagation(); addChildFlow(e.currentTarget, n); } })
        : null,
      el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Move under…', 'aria-label':'Move node under another node',
        html: icon('move', 14),
        onclick: (e) => { e.stopPropagation(); moveUnderFlow(e.currentTarget, n); } }),
      el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Remove', 'aria-label':'Remove node',
        html: icon('trash', 14),
        onclick: (e) => { e.stopPropagation(); ctrl.removeNodeFlow(n); } })
    ));
    return r;
  }

  // add a child node inside a container (Control), centered in its area
  function addChildFlow(anchor, parent){
    openPopover(anchor, listNodeTypes().map(t => ({
      label: t.label,
      icon: t.icon,
      title: t.description,
      onClick: () => {
        ctrl.addNode(t.id, {
          parentId: parent.id,
          x: Math.max(0, Math.round((parent.w - ((t.id === 'image') ? 320 : (t.id === 'button') ? 200 : 280)) / 2)),
          y: Math.max(0, Math.round((parent.h - ((t.id === 'image') ? 180 : (t.id === 'button') ? 48 : 160)) / 2)),
        });
      },
    })), { align:'start' });
  }

  // reparent: pick a new parent (never the node itself or a descendant)
  function moveUnderFlow(anchor, n){
    const isDescendant = (candidate) => {
      let cur = candidate, guard = 0;
      while(cur && cur.parentId && guard < 100){
        if(cur.parentId === n.id) return true;
        cur = ctrl.nodeById(cur.parentId); guard++;
      }
      return false;
    };
    const candidates = project.nodes.filter(x => x.id !== n.id && !isDescendant(x));
    const items = [];
    if(n.parentId){
      items.push({ label:'Top level (no parent)', icon:'layout', onClick: () => ctrl.reparentNode(n, null) });
      items.push({ type:'sep' });
    }
    for(const c of candidates){
      const current = c.id === n.parentId;
      items.push({
        label: c.name + ' (' + c.type + ')' + (current ? ' — current' : ''),
        icon: (NODE_TYPES[c.type] || {}).icon || 'layout',
        disabled: current,
        onClick: () => ctrl.reparentNode(n, c.id),
      });
    }
    openPopover(anchor, items, { align:'start' });
  }

  function renderList(){
    clear(listEl);
    rows.clear();
    const byId = new Map(project.nodes.map(n => [n.id, n]));
    // tree order: parents before children, siblings in draw order;
    // depth drives the indentation so parent-child structure is visible
    for(const n of drawOrder(project.nodes)){
      const depth = nodeDepth(n, byId);
      const r = rowFor(n);
      r.style.marginLeft = (depth * 16) + 'px';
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
  // C. PROPERTIES — type-aware grouped inspector
  // =========================================================
  const propsBody = el('div', { class:'props-body' });
  propsSec.append(
    el('div', { class:'np-head' }, el('span', { class:'sect-label', text:'Inspector' })),
    propsBody
  );

  let fields = null; // { node, inputs: {key: input} }

  function numField(label, input, hint){
    return el('div', { class:'field' },
      el('label', { class:'field-label', text: label }), input,
      hint ? el('span', { class:'hint', style:{ fontSize:'11px' }, text: hint }) : null);
  }
  function mkNum(node, key, min, max, dec, onApply){
    const step = dec ? (dec >= 2 ? '0.01' : '0.1') : '1';
    const input = el('input', { class:'input', type:'number', step, value: node[key], min, max,
      'aria-label': key.toUpperCase(),
      onchange: () => {
        const raw = Number(input.value);
        if(!Number.isFinite(raw)){ input.value = node[key]; return; }
        const f = Math.pow(10, dec || 0);
        const v = Math.round(Math.max(min, Math.min(max, raw)) * f) / f;
        if(onApply) onApply(v); else ctrl.commitProps(node, { [key]: v });
      } });
    return input;
  }
  function group(title, note, ...kids){
    return el('div', { class:'prop-group' },
      el('div', { class:'prop-group-title', text: title }),
      note ? el('div', { class:'hint', style:{ margin:'-4px 0 8px 2px' }, text: note }) : null,
      ...kids);
  }

  // ---- IMAGE resource section (Image nodes only) ----
  // 0.3.8: images are project ASSETS (content-deduplicated, stored once in
  // IndexedDB and referenced as res://Assets/<exact filename>). Importing,
  // choosing, replacing and removing all act on the real asset store.
  function imageSection(n){
    const body = el('div', { class:'prop-img' });
    if(n.src){
      body.append(assetImgEl(project.id, n.src, { className:'prop-img-thumb', alt:'Assigned image' }));
      const info = el('div', { class:'prop-img-info hint', text: n.src });
      if(n.src.startsWith('res://Assets/')){
        listProjectAssets(project.id).then((list) => {
          const a = list.find(x => makeRef(x.name) === n.src);
          if(a){ info.textContent = a.name + ' · .' + a.ext + ' · ' + fmtSize(a.size) + (a.w ? (' · ' + a.w + '×' + a.h) : ''); }
          else { info.textContent = 'Missing asset — “' + n.src.slice(11) + '” is not in the project assets. Choose a replacement below.'; info.classList.add('missing'); }
        });
      }
      body.append(info);
      body.append(el('div', { class:'prop-img-actions' },
        el('button', { class:'btn sm', type:'button', onclick: () => importImage(n) },
          el('span', { html: icon('image', 14) }), el('span', { text:'Replace with file' })),
        el('button', { class:'btn ghost sm', type:'button', onclick: () => chooseAsset(n) },
          el('span', { text:'Choose asset…' })),
        el('button', { class:'btn ghost sm', type:'button', onclick: () => {
            ctrl.clearNodeImage(n.id);
            renderInspector();
          } }, el('span', { text:'Remove image' }))));
    } else {
      body.append(el('div', { class:'prop-img-empty' },
        el('span', { class:'e-ic', html: icon('image', 26) }),
        el('span', { text:'No image assigned' }),
        el('span', { class:'hint', text:'Import a file (PNG/JPG/JPEG/WEBP) or pick an existing project asset.' }),
        el('button', { class:'btn sm', type:'button', onclick: () => importImage(n) },
          el('span', { html: icon('plus', 14) }), el('span', { text:'Import image' })),
        el('button', { class:'btn ghost sm', type:'button', onclick: () => chooseAsset(n) },
          el('span', { text:'Choose asset…' }))));
    }
    return group('Image', 'Stored once in the project assets and deduplicated by content — identical files never take space twice.', body);
  }

  function importImage(n){
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = ACCEPT_ATTR;
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if(!f) return;
      try{
        // replacing an existing assignment with a NEW file goes through the
        // asset store; the reference always uses the exact filename
        const { ref } = await importImageFile(project.id, f);
        ctrl.setNodeImage(n.id, ref);
        renderInspector();
        toast('Image assigned as ' + ref.slice(11) + '.', { kind:'success' });
      }catch(err){
        if(err && err.code === 'unsupported-format') toast('The file is not PNG/JPG/JPEG/WEBP.', { kind:'warn' });
        else toast('Could not import this image.', { kind:'warn' });
      }
    };
    inp.click();
  }

  function chooseAsset(n){
    openAssetBrowser({
      project, mode:'pick', currentRef: n.src,
      onPick: ({ ref }) => {
        ctrl.setNodeImage(n.id, ref);
        renderInspector();
        toast('Asset assigned.', { kind:'success' });
      },
    });
  }

  // ---- appearance (Control / Button) ----
  const SWATCHES = ['#1a1a1e', '#26262c', '#0e0e10', '#3c3d46', '#b2b3bb', '#f2f2f4'];
  function colorRow(labelText, node, key, onApply){
    const sw = el('div', { class:'swatches' });
    for(const c of SWATCHES){
      const b = el('button', { class:'swatch' + (node[key] === c ? ' checked' : ''), type:'button',
        style:{ background: c }, title: c, 'aria-label': labelText + ' ' + c });
      b.addEventListener('click', () => {
        for(const x of [...sw.children]) x.classList.remove('checked');
        b.classList.add('checked');
        if(onApply) onApply(c); else ctrl.commitProps(node, { [key]: c });
      });
      sw.append(b);
    }
    return el('div', { class:'field' }, el('label', { class:'field-label', text: labelText }), sw);
  }

  // ---- SCRIPT DEL NODO ----
  function scriptSection(n){
    const assigned = (project.scripts || []).filter(s => s.targetNodeId === n.id);
    const body = el('div', { class:'prop-scripts' });

    if(assigned.length){
      for(const s of assigned){
        body.append(el('div', { class:'scr-row' },
          el('span', { class:'n-ic', html: icon('script', 14) }),
          el('span', { class:'scr-main' },
            el('span', { class:'n-name', text: s.name }),
            el('span', { class:'scr-target', text: 'Extend ' + cap(s.targetNodeId === n.id ? n.type : '?') })),
          el('span', { class:'n-act' },
            el('button', { class:'btn ghost sm', type:'button',
              html: icon('layout', 13) + '<span>Open</span>',
              onclick: () => { show('scripts'); if(scriptApi) scriptApi.openScript(s.id); } }),
            el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Remove association', 'aria-label':'Remove script association',
              html: icon('close', 13),
              onclick: () => {
                s.targetNodeId = null;
                ctrl.markDirty();
                ctrl.busE.emit('scripts:changed', {});
                renderInspector();
                toast('Script association removed.', { kind:'success' });
              } }))));
      }
    } else {
      body.append(el('div', { class:'hint', style:{ padding:'2px 2px 6px' },
        text: (project.scripts || []).length
          ? 'No script assigned to this node yet.'
          : 'No scripts exist yet — create the first one for this node.' }));
    }

    const actions = el('div', { class:'prop-script-actions' },
      el('button', { class:'btn sm', type:'button',
        html: icon('plus', 14) + '<span>New script</span>',
        onclick: () => {
          if(!scriptApi) return;
          scriptApi.createScriptFor(n);   // creates + assigns + opens
          renderInspector();
        } }),
      el('button', { class:'btn ghost sm', type:'button',
        html: icon('script', 14) + '<span>Assign existing…</span>',
        onclick: () => {
          const others = (project.scripts || []).filter(s => s.targetNodeId !== n.id);
          if(!others.length){ toast('No other scripts to assign — create one first.', { kind:'warn' }); return; }
          openPopover(propsBody, others.map(s => ({
            label: s.name + (s.targetNodeId ? ' (→ ' + (ctrl.nodeById(s.targetNodeId) || { name:'?' }).name + ')' : ' (unassigned)'),
            icon:'script',
            onClick: () => {
              s.targetNodeId = n.id;      // (re)assign — also moves it from another node
              ctrl.markDirty();
              ctrl.busE.emit('scripts:changed', {});
              renderInspector();
              toast('“' + s.name + '” assigned to ' + n.name + '.', { kind:'success' });
            },
          })), { align:'start' });
        } }));
    body.append(actions);

    return group('SCRIPT DEL NODO', 'Scripts extend this node; their Extend block reflects its type automatically.', body);
  }

  // ---- SCRIPT VARIABLES (@see integration) ----
  // Variables declared with the @see annotation in scripts assigned to this
  // node are exposed here — name, type and current value, with the right
  // editor per type. Editing updates the block (and the open script editor
  // through scripts:changed); removing @see removes the row without
  // touching the stored value.
  function exposedVars(n){
    const out = [];
    for(const s of (project.scripts || [])){
      if(s.targetNodeId !== n.id) continue;
      for(const v of collectVars(s)){
        if(v.ann && v.ann.see) out.push({ script: s, ...v });
      }
    }
    return out;
  }

  function scriptVariablesSection(n){
    const vars = exposedVars(n);
    const body = el('div', { class:'prop-scriptvars' });
    if(!vars.length){
      body.append(el('div', { class:'hint', style:{ padding:'2px 2px 4px' },
        text:'None — add a Variable block with the @see annotation to expose it here.' }));
      return group('Script variables', 'Variables marked @see in this node’s scripts are editable without opening the script editor.', body);
    }
    for(const v of vars){
      const row = el('div', { class:'sv-row' });
      row.append(el('div', { class:'sv-head' },
        el('span', { class:'sv-name', text: v.name }),
        el('span', { class:'sv-type', text: v.vtype }),
        v.ann.atload ? el('span', { class:'ann-badge sv-atload', title: ANNOTATIONS.atload.description, text:'@atload' }) : null,
        el('span', { class:'sv-script hint', text: v.script.name })));
      const editor = varValueInput({
        project,
        vtype: v.vtype,
        value: v.value,
        assetNames: assetNamesSet,
        onChange: (val) => {
          const block = findBlockById(v.script, v.blockId);
          if(!block) return;
          block.value = val;
          ctrl.markDirty();
          ctrl.busE.emit('scripts:changed', { source:'inspector' });
        },
      });
      row.append(el('div', { class:'sv-editor' }, editor));
      body.append(row);
    }
    return group('Script variables', 'Variables marked @see in this node’s scripts are editable without opening the script editor.', body);
  }

  function findBlockById(script, blockId){
    const walk = (blocks) => {
      for(const b of blocks){
        if(b.id === blockId) return b;
        if(b.children){
          const r = walk(b.children);
          if(r) return r;
        }
      }
      return null;
    };
    return walk(script.blocks || []);
  }

  // rebuild only the Script variables group (keeps other inputs + focus)
  function syncScriptVariables(){
    const n = fields && fields.node;
    if(!n) return;
    const old = propsBody.querySelector('.prop-scriptvars');
    if(!old) return;
    if(old.contains(document.activeElement)) return; // never interrupt typing
    const fresh = scriptVariablesSection(n);
    old.parentNode.replaceChild(fresh, old);
  }

  // ---- inspector render ----
  function renderInspector(){
    clear(propsBody);
    fields = null;
    const n = ctrl.nodeById(ctrl.selectedId());
    if(!n){
      propsBody.append(el('div', { class:'insp-hint', style:{ padding:'18px 8px' },
        text:'Select a node to inspect its properties.' }));
      return;
    }
    const inputs = {};
    const nameIn = el('input', { class:'input', type:'text', maxlength:'60', value: n.name, 'aria-label':'Node name',
      onchange: () => {
        const v = nameIn.value.trim();
        if(v && v !== n.name) ctrl.renameNode(n, v);
        else nameIn.value = n.name;
      } });
    inputs.name = nameIn;

    // parent info (hierarchy context)
    const parent = n.parentId ? ctrl.nodeById(n.parentId) : null;
    const parentHint = parent
      ? ('Child of “' + parent.name + '” (' + parent.type + ') — position is relative to it.')
      : 'Top-level node — positioned on the project canvas.';

    const parts = [group('Node', parentHint, el('div', { class:'prop-grid' },
      el('div', { class:'field', style:{ gridColumn:'1 / -1' } },
        el('label', { class:'field-label', text:'Name' }), nameIn)))];

    // node-type specific sections FIRST, so type resources lead the inspector
    if(n.type === 'image') parts.push(imageSection(n));
    if(n.type === 'button'){
      const textIn = el('input', { class:'input', type:'text', maxlength:'60', value: n.text, 'aria-label':'Button text',
        onchange: () => ctrl.commitProps(n, { text: textIn.value.trim().slice(0,60) || 'Button' }) });
      inputs.text = textIn;
      parts.push(group('Text', null, el('div', { class:'prop-grid' },
        el('div', { class:'field', style:{ gridColumn:'1 / -1' } },
          el('label', { class:'field-label', text:'Label' }), textIn))));
    }
    // Control is a UI container: NO decorative color properties. Only the
    // interactive Button keeps visual color options.
    if(n.type === 'button'){
      parts.push(group('Appearance', null, colorRow('Background', n, 'color'), colorRow('Text color', n, 'textColor')));
    }

    // transform — relative to the parent when nested
    const parent2 = n.parentId ? ctrl.nodeById(n.parentId) : null;
    const bW = parent2 ? parent2.w : project.canvas.width;
    const bH = parent2 ? parent2.h : project.canvas.height;
    const xIn = mkNum(n, 'x', 0, Math.max(0, bW - n.w));
    const yIn = mkNum(n, 'y', 0, Math.max(0, bH - n.h));
    const rotIn = mkNum(n, 'rot', -360, 360, 1);
    inputs.x = xIn; inputs.y = yIn; inputs.rot = rotIn;
    parts.push(group('Transform', parent2 ? 'Relative to the parent’s layout area.' : null, el('div', { class:'prop-grid' },
      numField('Position X', xIn), numField('Position Y', yIn),
      numField('Rotation °', rotIn, 'Degrees; positive = clockwise'))));

    // size — scale applies to Image nodes (content multiplier);
    // Control/Button render from w/h, so scale would be misleading: hidden.
    const wIn = mkNum(n, 'w', Math.max(16, n.minW || 0), Math.max(16, bW));
    const hIn = mkNum(n, 'h', Math.max(16, n.minH || 0), Math.max(16, bH));
    inputs.w = wIn; inputs.h = hIn;
    const sizeKids = [numField('Width', wIn), numField('Height', hIn)];
    if(n.type === 'image'){
      const sxIn = mkNum(n, 'sx', 0.05, 20, 2);
      const syIn = mkNum(n, 'sy', 0.05, 20, 2);
      inputs.sx = sxIn; inputs.sy = syIn;
      sizeKids.push(numField('Scale X', sxIn, 'Content multiplier (1 = original)'), numField('Scale Y', syIn));
    }
    if((NODE_TYPES[n.type] || {}).container){
      // raising a minimum size also grows the current size to satisfy it and
      // updates the W/H inputs' floor live (single source of truth: the node)
      const applyMin = (key, sizeKey, sizeIn, v) => {
        const patch = { [key]: v };
        const max = Number(sizeIn.max) || 4096;
        if(n[sizeKey] < v) patch[sizeKey] = Math.min(v, max);
        ctrl.commitProps(n, patch);
        sizeIn.min = String(Math.max(16, v));
        if(document.activeElement !== sizeIn) sizeIn.value = n[sizeKey];
      };
      const minWIn = mkNum(n, 'minW', 0, 4096, 0, (v) => applyMin('minW', 'w', wIn, v));
      const minHIn = mkNum(n, 'minH', 0, 4096, 0, (v) => applyMin('minH', 'h', hIn, v));
      inputs.minW = minWIn; inputs.minH = minHIn;
      sizeKids.push(numField('Min width', minWIn), numField('Min height', minHIn));
    }
    parts.push(group('Size', null, el('div', { class:'prop-grid' }, ...sizeKids)));

    // container behavior (Control): stated honestly — free placement
    if((NODE_TYPES[n.type] || {}).container){
      parts.push(group('Container', 'Layout behavior: free placement. Children keep their own position relative to this node and follow it when it moves.', el('div', { class:'hint', style:{ padding:'0 2px' }, text:'Child UI nodes are added from the node’s row in the Nodes section. Anchors and offset layouts are not part of this alpha.' })));
    }

    parts.push(scriptSection(n));
    parts.push(scriptVariablesSection(n));
    parts.push(el('div', { class:'insp-hint', text:'Values apply on Enter or blur. Editing tools live above the viewport.' }));

    fields = { node: n, inputs };
    for(const p of parts) if(p) propsBody.append(p);
  }

  function syncInspector(patchKeys){
    if(!fields) return;
    const n = fields.node;
    if(ctrl.nodeById(ctrl.selectedId()) !== n){ renderInspector(); return; }
    const keys = patchKeys || Object.keys(fields.inputs);
    for(const k of keys){
      const input = fields.inputs[k];
      if(input && document.activeElement !== input) input.value = n[k];
    }
  }

  // =========================================================
  // B. SCRIPTS — list + visual script workspace (scripteditor.js)
  // =========================================================
  scriptApi = mountScriptsSection(scriptsSec, ctrl);

  // ---------- subscriptions ----------
  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(d.kind === 'add' || d.kind === 'remove' || d.kind === 'reload'){
      renderList();
      renderInspector();
    } else if(d.kind === 'update'){
      // a parentId patch changes the tree shape (indent/rows) — rebuild the list
      if(d.patch && ('parentId' in d.patch)){
        renderList();
        syncSelectionNodes();
        renderInspector();
        return;
      }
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
  const offScripts = ctrl.busE.on('scripts:changed', (d) => {
    if(d && d.source === 'edit'){
      // block-level edits inside the script workspace: refresh only the
      // @see variables shown in the inspector (never a full rebuild)
      if(active === 'props') syncScriptVariables();
      return;
    }
    // script assignments changed — refresh extend headers + subtitles,
    // and the inspector's SCRIPT DEL NODO section
    if(scriptApi) scriptApi.refreshTargets();
    if(active === 'props' && !(fields && propsBody.contains(document.activeElement))) renderInspector();
  });

  renderList();
  renderInspector();
  show('nodes');

  return { destroy(){ offNp(); offSel(); offScripts(); offAssets(); if(scriptApi) scriptApi.destroy(); } };
}

function cap(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
