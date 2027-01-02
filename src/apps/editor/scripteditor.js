// apps/editor/scripteditor.js — Scripts section: script list + visual
// script workspace. Scripts are edited exclusively through real visual
// blocks (no text editor). Editing only — nothing executes; runtime
// support is future work and the UI says so.
// Alpha 0.3.5: Extend Node has no editable selector — it reflects the
// type of the assigned node (assignment happens in Properties →
// SCRIPT DEL NODO). Add Block opens the full-screen block library.
// Alpha 0.3.8: typed variables with @see/@atload annotations, structured
// expressions, if/elif/else, variable set/modify, return, preload()/load(),
// node position/rotation/property operations — all with centralized
// validation (including missing-asset detection).
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { promptDialog, confirmDialog } from '../../ui/modal.js';
import { openBlockLibrary } from './blocklibrary.js';
import { openAssetBrowser } from './assetpicker.js';
import { bus } from '../../core/events.js';
import { listProjectAssets } from '../../core/storage.js';
import {
  BLOCK_DEFS, CONNECT_SIGNALS, SIGNALS, createBlock, createScript, validateScript,
  extendTypeName, signalIsCompatible, collectVars, varTypeMap,
  VAR_TYPES, VAR_TYPE_INFO, ANNOTATIONS, NODE_PROPS,
} from '../../core/scripts.js';
import { varValueInput, coerceVarValue } from './varvalue.js';
import { expressionEditor } from './expression.js';
import { isResourceRef } from '../../core/scripts.js';

const MAX_SCRIPTS = 50;
const MAX_BLOCKS = 300;

// content blocks a function/conditional container can host
const CONTENT_TYPES = ['var', 'var_set', 'var_modify', 'if', 'elif', 'else',
  'return', 'preload', 'load', 'node_getpos', 'node_setpos',
  'node_getrot', 'node_setrot', 'node_getprop', 'node_setprop', 'connect'];

function cap(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

export function mountScriptsSection(host, ctrl){
  const project = ctrl.project;

  let openId = null;          // open script id (null = list view)
  let selectedBlockId = null; // block selection inside the workspace
  let errors = [];            // [{blockId|null, message}]
  let assetNames = new Set(); // project asset file names (missing-asset detection)

  // ---------- scaffolding ----------
  // The list stays in the panel section; the workspace is a DEDICATED
  // FULL-SCREEN layer appended to <body> when a script opens (same proven
  // pattern as the preview and the block library), so the side panel can
  // never constrain its dimensions. It replaces the previous view visually
  // and returns to it on exit.
  const listView = el('div', { class:'scr-listview' });
  const workspace = el('div', { class:'se-overlay', role:'dialog', 'aria-label':'Visual script editor', hidden:true });
  let overlayMounted = false;
  host.append(listView);

  function mountOverlay(){
    if(overlayMounted) return;
    document.body.append(workspace);
    overlayMounted = true;
  }
  function unmountOverlay(){
    if(!overlayMounted) return;
    workspace.remove();
    overlayMounted = false;
  }
  function onOverlayEsc(e){
    if(e.key !== 'Escape') return;
    // yield Escape to higher layers (block library, dialogs, popovers):
    // only close the editor itself when nothing else is open
    if(document.querySelector('.blklib, .aslib, .mo, .pop')) return;
    e.stopPropagation();
    exitScript();
  }

  // keep the asset-name set current (missing-asset validation + pickers)
  async function refreshAssets(){
    const assets = await listProjectAssets(project.id);
    assetNames = new Set(assets.map(a => a.name));
    if(openId) syncValidationUi();
  }
  const offAssets = bus.on('assets:changed', () => { refreshAssets(); });
  refreshAssets();

  // ================= LIST VIEW =================
  const newListBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>New Script</span>', onclick: createScriptFlow });

  const scrListEl = el('div', { class:'scr-list', role:'listbox', 'aria-label':'Project scripts' });
  const scrEmpty = el('div', { class:'np-empty' },
    el('div', { class:'e-ic', html: icon('script', 34) }),
    el('div', { text:'No scripts yet' }),
    el('div', { class:'hint', text:'Assign scripts to a node in Properties → SCRIPT DEL NODO, or create one here.' })
  );
  listView.append(
    el('div', { class:'np-head' },
      el('span', { class:'sect-label', text:'Visual scripts' }),
      newListBtn),
    el('div', { class:'np-cap', text:'Each script is assigned to one node; its Extend block reflects that node’s type.' }),
    el('div', { class:'np-listwrap' }, scrListEl, scrEmpty)
  );

  function scriptByName(name){
    const q = String(name || '').trim().toLowerCase();
    return project.scripts.find(s => s.name.toLowerCase() === q) || null;
  }

  function createScriptFlow(targetNode){
    if(project.scripts.length >= MAX_SCRIPTS){ toast('Script limit reached (50).', { kind:'warn' }); return; }
    promptDialog({ title:'New Script', label:'Script name', value:'', placeholder:'PlayerLogic', confirmLabel:'Create',
      validate: (v) => {
        if(!v) return 'Please enter a name.';
        if(scriptByName(v)) return 'A script with this name already exists.';
        return null;
      } }).then(v => {
        if(!v) return;
        const s = createScript({ name: v, targetNodeId: targetNode ? targetNode.id : null });
        project.scripts.push(s);
        ctrl.markDirty();
        ctrl.busE.emit('scripts:changed', {});
        openScript(s.id);
      });
  }

  function renameScriptFlow(s){
    promptDialog({ title:'Rename Script', label:'Script name', value: s.name, confirmLabel:'Rename',
      validate: (v) => {
        if(!v) return 'Please enter a name.';
        const other = scriptByName(v);
        if(other && other.id !== s.id) return 'A script with this name already exists.';
        return null;
      } }).then(v => {
        if(!v || v === s.name) return;
        s.name = v;
        ctrl.markDirty();
        renderList();
        if(openId === s.id) syncWorkspaceHeader();
      });
  }

  function deleteScriptFlow(s){
    confirmDialog({
      title:'Delete script?',
      message:`“${s.name}” and all of its blocks will be removed from the project. This cannot be undone.`,
      confirmLabel:'Delete script',
    }).then(ok => {
      if(!ok) return;
      project.scripts = project.scripts.filter(x => x.id !== s.id);
      if(openId === s.id){ openId = null; syncView(); }
      else renderList();
      ctrl.markDirty();
      ctrl.busE.emit('scripts:changed', {});
    });
  }

  function targetName(s){
    const n = s.targetNodeId ? ctrl.nodeById(s.targetNodeId) : null;
    return n ? n.name : 'unassigned';
  }

  function renderList(){
    clear(scrListEl);
    const has = project.scripts.length > 0;
    scrListEl.style.display = has ? '' : 'none';
    scrEmpty.style.display = has ? 'none' : 'flex';
    for(const s of project.scripts){
      const row = el('div', { class:'scr-row', role:'option', tabindex:'0', dataset:{ id: s.id },
        onclick: () => openScript(s.id),
        onkeydown: (e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openScript(s.id); } } },
        el('span', { class:'n-ic', html: icon('script', 15) }),
        el('span', { class:'scr-main' },
          el('span', { class:'n-name', text: s.name }),
          el('span', { class:'scr-target', text: '→ ' + targetName(s) })),
        el('span', { class:'n-act' },
          el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Rename script', 'aria-label':'Rename script',
            html: icon('pencil', 14),
            onclick: (e) => { e.stopPropagation(); renameScriptFlow(s); } }),
          el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Delete script', 'aria-label':'Delete script',
            html: icon('trash', 14),
            onclick: (e) => { e.stopPropagation(); deleteScriptFlow(s); } }))
      );
      scrListEl.append(row);
    }
  }

  // ================= WORKSPACE =================
  const wsName = el('button', { class:'name-btn', type:'button', title:'Rename script', onclick: () => {
    const s = currentScript(); if(s) renameScriptFlow(s);
  } }, el('span', { text:'' }));

  const warnBtn = el('button', { class:'btn ghost sm se-warn', type:'button', title:'Validation', 'aria-label':'Validation issues',
    html: icon('alert', 14) + '<span></span>', onclick: () => {
      if(!errors.length){ toast('Script is valid.'); return; }
      toast(errors.slice(0, 3).map(e2 => e2.message).join(' · '), { kind:'warn', timeout: 6000 });
    } });

  const addBlockBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>Add Block</span>',
    onclick: () => showBlockLibrary() });

  const blocksEl = el('div', { class:'se-blocks' });

  workspace.append(
    el('div', { class:'se-toolbar' },
      el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Back to scripts', 'aria-label':'Back to scripts',
        html: icon('back', 15), onclick: () => { openId = null; syncView(); } }),
      wsName,
      el('span', { class:'grow' }),
      warnBtn, addBlockBtn),
    el('div', { class:'np-cap se-cap', text:'Blocks are data for the visual editor — nothing executes yet (runtime in a future alpha).' }),
    blocksEl
  );

  function currentScript(){
    return project.scripts.find(s => s.id === openId) || null;
  }
  function assignedNode(){
    const s = currentScript();
    return (s && s.targetNodeId) ? ctrl.nodeById(s.targetNodeId) : null;
  }

  function syncWorkspaceHeader(){
    const s = currentScript();
    wsName.firstChild.textContent = s ? s.name : '';
  }

  function syncValidationUi(){
    const s = currentScript();
    errors = s ? validateScript(s, project, { assetNames }) : [];
    warnBtn.classList.toggle('bad', errors.length > 0);
    warnBtn.querySelector('span').textContent = errors.length ? errors.length + (errors.length === 1 ? ' issue' : ' issues') : 'valid';
    for(const pair of blockEls){
      const [blockId, refs] = pair;
      const msgs = errors.filter(e2 => e2.blockId === blockId).map(e2 => e2.message);
      refs.root.classList.toggle('err', msgs.length > 0);
      refs.errBox.textContent = msgs[0] || '';
    }
    const scriptLevel = errors.filter(e2 => e2.blockId === null).map(e2 => e2.message);
    warnBtn.title = scriptLevel.length ? scriptLevel.join(' · ') : 'Validation';
  }

  // ---------- block compatibility ----------
  // Returns {disabled, reason} for a block type in the current script context.
  function compatFor(type){
    const s = currentScript();
    const def = BLOCK_DEFS[type];
    const node = assignedNode();
    if(type === 'extend' && s && s.blocks.some(b => b.type === 'extend')){
      return { disabled:true, reason:'Already present — one Extend Node per script.' };
    }
    if(node && def.nodeTypes.indexOf(node.type) < 0){
      return { disabled:true, reason:'Not compatible with ' + node.type + ' nodes — this script extends a ' + cap(node.type) + '.' };
    }
    if(!node){
      return { disabled:true, reason:'Assign this script to a node first (Properties → SCRIPT DEL NODO).' };
    }
    return { disabled:false, reason:'' };
  }

  // Contextual gate for inserting `type` into `container` (content blocks).
  function insertGate(container, type){
    const s = currentScript();
    const vars = collectVars(s);
    const hasVars = vars.length > 0;
    const hasResVar = vars.some(v => (v.vtype === 'resource'));
    if(container.type === 'extend'){
      if(type !== 'var') return { disabled:true, reason:'The Extend Node declaration area holds variable declarations only.' };
      return { disabled:false, reason:'' };
    }
    if(type === 'return'){
      const chain = chainOf(container);
      const inCustom = chain.some(b => b.type === 'func_custom');
      if(!inCustom) return { disabled:true, reason:'Return belongs inside a custom function (func name():).' };
      return { disabled:false, reason:'' };
    }
    if(type === 'elif' || type === 'else'){
      const last = container.children.length ? container.children[container.children.length - 1] : null;
      if(!last || (last.type !== 'if' && last.type !== 'elif')){
        return { disabled:true, reason:'"' + type + '" must directly follow an if or elif block.' };
      }
      return { disabled:false, reason:'' };
    }
    if(type === 'preload' || type === 'load'){
      if(!hasResVar) return { disabled:true, reason:'Declare a resource variable first — Variable block, type "resource".' };
      return { disabled:false, reason:'' };
    }
    if(type === 'var_set' || type === 'var_modify' || type === 'node_getpos' || type === 'node_getrot' || type === 'node_getprop'){
      if(!hasVars) return { disabled:true, reason:'Declare a variable first — add a Variable block.' };
      return { disabled:false, reason:'' };
    }
    return { disabled:false, reason:'' };
  }

  // Build the item list for the block library.
  function libraryItems(contentOnly, container){
    const s = currentScript();
    const hasExtend = s ? s.blocks.some(b => b.type === 'extend') : false;
    const previews = {
      extend:'Extend Image',
      func_iniciar:'func _iniciar():',
      func_custom:'func name(params):',
      var:'var health: int = 100',
      var_set:'health = 90',
      var_modify:'health += 10',
      if:'if health > 0:',
      elif:'elif health > 10:',
      else:'else:',
      return:'return value',
      preload:'x = preload("res://Assets/…")',
      load:'x = load("res://Assets/…")',
      node_getpos:'var p = node position',
      node_setpos:'node position = (x, y)',
      node_getrot:'var r = node rotation',
      node_setrot:'node rotation = deg',
      node_getprop:'var v = node property',
      node_setprop:'node property = value',
      connect:'pulsar.conectar(target)',
    };
    const out = [];
    for(const def of Object.values(BLOCK_DEFS)){
      if(contentOnly && def.category !== 'content') continue;
      let { disabled, reason } = compatFor(def.id);
      if(!contentOnly && def.category === 'content'){
        // toolbar-level content: needs a compatible container to land in
        const place = findPlacement(s, def.id);
        if(!place){
          disabled = true;
          reason = 'Add a function block first — content blocks live inside functions.';
        } else {
          const g = insertGate(place, def.id);
          if(g.disabled){ disabled = true; reason = g.reason; }
        }
      }
      if(contentOnly && container){
        const g = insertGate(container, def.id);
        if(g.disabled){ disabled = true; reason = g.reason; }
      }
      if(!contentOnly && def.id === 'extend' && hasExtend){
        disabled = true;
        reason = 'Already present — one Extend Node per script.';
      }
      out.push({
        type: def.id,
        category: def.category,
        label: def.label,
        description: def.description,
        preview: previews[def.id] || def.label,
        disabled, reason,
        container: container || null,
      });
    }
    return out;
  }

  function showBlockLibrary(container){
    const s = currentScript();
    if(!s) return;
    if(countBlocks(s) >= MAX_BLOCKS){ toast('Block limit reached (300 per script).', { kind:'warn' }); return; }
    const contentOnly = !!container;
    const subtitle = contentOnly
      ? 'Insert into: ' + blockTitle(container)
      : (assignedNode() ? ('Script extends ' + cap(assignedNode().type) + ' — ' + (assignedNode().name)) : 'Script not assigned to a node yet');
    openBlockLibrary({
      title: contentOnly ? 'Add Content Block' : 'Block Library',
      subtitle,
      items: libraryItems(contentOnly, container),
      onPick: (it) => {
        if(contentOnly) insertInto(container, it.type);
        else if(it.category === 'function') insertFunction(it.type);
        else insertContent(it.type);
      },
    });
  }

  function blockTitle(b){
    if(b.type === 'extend') return 'Extend ' + cap(extendTypeName(currentScript(), project) || '—');
    if(b.type === 'func_iniciar') return 'func _iniciar():';
    if(b.type === 'func_custom') return 'func ' + (b.name || '…') + '():';
    if(b.type === 'if') return 'if ' + condTitle(b) + ':';
    if(b.type === 'elif') return 'elif ' + condTitle(b) + ':';
    if(b.type === 'else') return 'else:';
    return BLOCK_DEFS[b.type] ? BLOCK_DEFS[b.type].label : b.type;
  }
  function condTitle(b){
    const c = b.cond || {};
    if(c.k === 'var') return c.name || '…';
    if(c.k === 'lit') return String(c.v) || '…';
    if(c.k === 'op') return '(operation)';
    if(c.k === 'res') return (c.mode || 'preload') + '(…)';
    return '…';
  }

  // ---------- block rendering ----------
  const blockEls = new Map(); // blockId -> {root, errBox}

  function headRow(b, titleText, deletable){
    return el('div', { class:'blk-head' },
      el('span', { class:'blk-badge', text:'FUNCTION' }),
      el('div', { class:'blk-decl' },
        el('span', { class:'tok strong', text: titleText })),
      b.type === 'extend'
        ? el('span', { class:'blk-lock', title:'Mandatory structural block — cannot be deleted', html: icon('check', 13) })
        : delBtnFor(b));
  }

  function delBtnFor(b){
    return el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Delete block', 'aria-label':'Delete block',
      html: icon('trash', 13),
      onclick: (e) => { e.stopPropagation(); deleteBlock(b); } });
  }

  // variable declaration block: name : type = value, with @see/@atload chips
  function varBlockEl(b, errBox){
    const nameIn = el('input', { class:'input tok-in', type:'text', maxlength:'40', value: b.name,
      placeholder:'variable_name', 'aria-label':'Variable name',
      onchange: () => { b.name = nameIn.value.trim().slice(0,40); ctrl.markDirty(); syncValidationUi(); notifyScriptsChanged(); } });

    const typeSel = el('select', { class:'input tok-in', 'aria-label':'Variable type', title:'Variable type',
      onchange: () => {
        const to = typeSel.value;
        if(to === b.vtype) return;
        b.vtype = to;
        b.value = coerceVarValue(b.value, to); // incompatible values are coerced or reset to the type default
        ctrl.markDirty();
        buildValue();
        syncValidationUi();
        notifyScriptsChanged();
      } });
    for(const t of VAR_TYPES){
      const oe = el('option', { value:t, text: t + ':' });
      if(b.vtype === t) oe.selected = true;
      typeSel.append(oe);
    }

    const valWrap = el('span', { class:'blk-val' });
    function buildValue(){
      while(valWrap.firstChild) valWrap.removeChild(valWrap.firstChild);
      valWrap.append(varValueInput({
        project,
        vtype: b.vtype,
        value: b.value,
        assetNames,
        onChange: (v) => { b.value = v; ctrl.markDirty(); syncValidationUi(); notifyScriptsChanged(); },
      }));
    }
    buildValue();

    // annotation toggles — optional, visually identifiable, never duplicated
    const annRow = el('div', { class:'blk-ann' });
    for(const key of ['see', 'atload']){
      const a = ANNOTATIONS[key];
      const chip = el('button', {
        class:'ann-chip' + (b.ann && b.ann[key] ? ' on' : ''),
        type:'button', title: a.description, 'aria-pressed': String(!!(b.ann && b.ann[key])),
        onclick: () => {
          b.ann = b.ann || { see:false, atload:false };
          b.ann[key] = !b.ann[key];
          chip.classList.toggle('on', b.ann[key]);
          chip.setAttribute('aria-pressed', String(b.ann[key]));
          ctrl.markDirty();
          syncValidationUi();
          notifyScriptsChanged();
        },
      }, el('span', { class:'ann-badge', text: a.badge }), el('span', { class:'ann-label', text: a.label }));
      annRow.append(chip);
    }

    return el('div', { class:'blk content varblk', dataset:{ id: b.id } },
      el('div', { class:'blk-head' },
        el('span', { class:'blk-badge content', text:'CONTENT' }),
        el('div', { class:'blk-decl' },
          el('span', { class:'tok', text:'var ' }), nameIn,
          el('span', { class:'tok', text:' : ' }), typeSel,
          el('span', { class:'tok', text:' = ' }), valWrap),
        delBtnFor(b)),
      annRow,
      errBox);
  }

  // resource assignment (preload/load): target resource variable + asset
  function resAssignEl(b, errBox){
    const vars = collectVars(currentScript()).filter(v => v.vtype === 'resource');
    const tgtSel = el('select', { class:'input tok-in', 'aria-label':'Resource variable',
      onchange: () => { b.target = tgtSel.value; ctrl.markDirty(); syncValidationUi(); } });
    tgtSel.append(el('option', { value:'', text:'— resource variable —' }));
    if(b.target && !vars.some(v => v.name === b.target)){
      tgtSel.append(el('option', { value:b.target, text: b.target + ' (?)' }));
    }
    for(const v of vars){
      const oe = el('option', { value:v.name, text: v.name });
      if(b.target === v.name) oe.selected = true;
      tgtSel.append(oe);
    }
    const path = el('input', { class:'input tok-in res-path', type:'text', readonly:true,
      value: b.ref || '', placeholder:'res://Assets/…', 'aria-label':'Resource path',
      title:'Exact filename and extension, resolved from the project assets' });
    path.classList.toggle('missing', !!b.ref && !isResourceRef(b.ref));
    const browse = el('button', { class:'btn ghost sm', type:'button', title:'Browse project assets',
      onclick: () => openAssetBrowser({
        project, mode:'pick', currentRef: b.ref,
        onPick: ({ ref }) => { b.ref = ref; path.value = ref; path.classList.remove('missing'); ctrl.markDirty(); syncValidationUi(); },
      }) }, el('span', { text:'Browse…' }));
    return el('div', { class:'blk content', dataset:{ id: b.id } },
      el('div', { class:'blk-head' },
        el('span', { class:'blk-badge content', text:'CONTENT' }),
        el('div', { class:'blk-decl' },
          tgtSel,
          el('span', { class:'tok', text:' = ' }),
          el('span', { class:'tok strong', text: b.type === 'preload' ? 'preload(' : 'load(' }),
          path,
          browse,
          el('span', { class:'tok', text:')' })),
        delBtnFor(b)),
      el('div', { class:'blk-note', text: b.type === 'preload'
        ? 'preload(): the resource is known in advance and prepared before runtime execution.'
        : 'load(): the resource is requested dynamically when this expression is evaluated.' }),
      errBox);
  }

  // node operations (position / rotation / property)
  function nodeOpEl(b, spec, errBox){
    // spec: {fields:[{key,label,kind:'expr'|'select'|'varTarget',options}], caption}
    const kids = [];
    for(const f of spec.fields){
      if(f.kind === 'expr'){
        kids.push(el('span', { class:'tok', text: f.label }));
        kids.push(expressionEditor({
          project,
          expr: b[f.key],
          varNames: collectVars(currentScript()),
          onChange: (ex) => { b[f.key] = ex; ctrl.markDirty(); syncValidationUi(); },
          compact: true,
        }));
      } else if(f.kind === 'select'){
        const sel = el('select', { class:'input tok-in', 'aria-label': f.label,
          onchange: () => { b[f.key] = sel.value; ctrl.markDirty(); syncValidationUi(); } });
        for(const o of f.options){
          const oe = el('option', { value:o.v, text:o.t });
          if(b[f.key] === o.v) oe.selected = true;
          sel.append(oe);
        }
        kids.push(el('span', { class:'tok', text: f.label }), sel);
      } else if(f.kind === 'varTarget'){
        const vars = collectVars(currentScript());
        const sel = el('select', { class:'input tok-in', 'aria-label': f.label,
          onchange: () => { b[f.key] = sel.value; ctrl.markDirty(); syncValidationUi(); } });
        sel.append(el('option', { value:'', text:'— variable —' }));
        if(b[f.key] && !vars.some(v => v.name === b[f.key])) sel.append(el('option', { value:b[f.key], text: b[f.key] + ' (?)' }));
        for(const v of vars){
          const oe = el('option', { value:v.name, text: v.name + ' · ' + v.vtype });
          if(b[f.key] === v.name) oe.selected = true;
          sel.append(oe);
        }
        kids.push(el('span', { class:'tok', text: f.label }), sel);
      }
    }
    return el('div', { class:'blk content', dataset:{ id: b.id } },
      el('div', { class:'blk-head' },
        el('span', { class:'blk-badge content', text:'CONTENT' }),
        el('div', { class:'blk-decl' }, ...kids),
        delBtnFor(b)),
      el('div', { class:'blk-note', text: spec.caption }),
      errBox);
  }

  function blockCard(b){
    const def = BLOCK_DEFS[b.type];
    const errBox = el('div', { class:'blk-err' });
    let root;

    if(b.type === 'extend'){
      const typeName = extendTypeName(currentScript(), project);
      root = el('div', { class:'blk function extend', dataset:{ id: b.id } },
        headRow(b, 'Extend ' + cap(typeName || '—'), false),
        el('div', { class:'blk-note' },
          typeName
            ? ('Automatically extends the ' + typeName + ' node this script is assigned to. Change it in Properties → SCRIPT DEL NODO.')
            : 'No node assigned yet — open Properties → SCRIPT DEL NODO to assign this script.'),
        childrenArea(b, 'Declarations'),
        errBox);
    } else if(b.type === 'func_iniciar'){
      root = el('div', { class:'blk function', dataset:{ id: b.id } },
        headRow(b, 'func _iniciar():', true),
        childrenArea(b, 'Contents'),
        errBox);
    } else if(b.type === 'func_custom'){
      const nameIn = el('input', { class:'input tok-in', type:'text', maxlength:'40', value: b.name,
        placeholder:'function_name', 'aria-label':'Function name',
        onchange: () => { b.name = nameIn.value.trim().slice(0,40); ctrl.markDirty(); syncValidationUi(); } });
      const paramIn = el('input', { class:'input tok-in', type:'text', maxlength:'80', value: b.params,
        placeholder:'paramA, paramB', 'aria-label':'Function parameters',
        onchange: () => { b.params = paramIn.value.trim().slice(0,80); ctrl.markDirty(); syncValidationUi(); } });
      root = el('div', { class:'blk function', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge', text:'FUNCTION' }),
          el('div', { class:'blk-decl' },
            el('span', { class:'tok', text:'func ' }), nameIn,
            el('span', { class:'tok', text:' ( ' }), paramIn,
            el('span', { class:'tok', text:' ) :' })),
          delBtnFor(b)),
        childrenArea(b, 'Contents'),
        errBox);
    } else if(b.type === 'var'){
      root = varBlockEl(b, errBox);
    } else if(b.type === 'var_set'){
      const vars = collectVars(currentScript());
      const sel = el('select', { class:'input tok-in', 'aria-label':'Variable',
        onchange: () => { b.name = sel.value; ctrl.markDirty(); syncValidationUi(); } });
      sel.append(el('option', { value:'', text:'— variable —' }));
      if(b.name && !vars.some(v => v.name === b.name)) sel.append(el('option', { value:b.name, text:b.name + ' (?)' }));
      for(const v of vars){
        const oe = el('option', { value:v.name, text: v.name + ' · ' + v.vtype });
        if(b.name === v.name) oe.selected = true;
        sel.append(oe);
      }
      root = el('div', { class:'blk content', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            sel,
            el('span', { class:'tok', text:' = ' }),
            expressionEditor({
              project, expr: b.expr, varNames: vars,
              onChange: (ex) => { b.expr = ex; ctrl.markDirty(); syncValidationUi(); }, compact:true })),
          delBtnFor(b)),
        errBox);
    } else if(b.type === 'var_modify'){
      const vars = collectVars(currentScript());
      const sel = el('select', { class:'input tok-in', 'aria-label':'Variable',
        onchange: () => { b.name = sel.value; ctrl.markDirty(); syncValidationUi(); } });
      sel.append(el('option', { value:'', text:'— variable —' }));
      if(b.name && !vars.some(v => v.name === b.name)) sel.append(el('option', { value:b.name, text:b.name + ' (?)' }));
      for(const v of vars){
        const oe = el('option', { value:v.name, text: v.name + ' · ' + v.vtype });
        if(b.name === v.name) oe.selected = true;
        sel.append(oe);
      }
      const opSel = el('select', { class:'input tok-in', 'aria-label':'Operation',
        onchange: () => { b.op = opSel.value; ctrl.markDirty(); syncValidationUi(); } });
      for(const o of ['+', '-', '*', '/']){
        const oe = el('option', { value:o, text:o + '=' });
        if(b.op === o) oe.selected = true;
        opSel.append(oe);
      }
      root = el('div', { class:'blk content', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            sel, opSel,
            expressionEditor({
              project, expr: b.expr, varNames: vars,
              onChange: (ex) => { b.expr = ex; ctrl.markDirty(); syncValidationUi(); }, compact:true })),
          delBtnFor(b)),
        errBox);
    } else if(b.type === 'if' || b.type === 'elif'){
      root = el('div', { class:'blk content cond', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            el('span', { class:'tok strong', text: b.type + ' ' }),
            expressionEditor({
              project, expr: b.cond, varNames: collectVars(currentScript()),
              onChange: (ex) => { b.cond = ex; ctrl.markDirty(); syncValidationUi(); }, compact:true }),
            el('span', { class:'tok', text:':' })),
          delBtnFor(b)),
        childrenArea(b, 'Contents'),
        errBox);
    } else if(b.type === 'else'){
      root = el('div', { class:'blk content cond', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' }, el('span', { class:'tok strong', text:'else:' })),
          delBtnFor(b)),
        childrenArea(b, 'Contents'),
        errBox);
    } else if(b.type === 'return'){
      const hasVal = !!b.expr;
      const toggle = el('input', { type:'checkbox', checked: hasVal, 'aria-label':'Return a value',
        onchange: () => {
          b.expr = toggle.checked ? { k:'lit', t:'int', v:'0' } : null;
          ctrl.markDirty(); rerenderOne(b); syncValidationUi();
        } });
      const valSpan = el('span', { class:'blk-val' });
      if(hasVal){
        valSpan.append(expressionEditor({
          project, expr: b.expr, varNames: collectVars(currentScript()),
          onChange: (ex) => { b.expr = ex; ctrl.markDirty(); syncValidationUi(); }, compact:true }));
      }
      root = el('div', { class:'blk content', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            el('span', { class:'tok strong', text:'return' }),
            el('label', { class:'switch sm' }, toggle, el('span', { class:'knob' })),
            el('span', { class:'tok', text:'value' }), valSpan),
          delBtnFor(b)),
        el('div', { class:'blk-note', text:'Returns from the enclosing custom function.' }),
        errBox);
    } else if(b.type === 'preload' || b.type === 'load'){
      root = resAssignEl(b, errBox);
    } else if(b.type === 'node_getpos'){
      root = nodeOpEl(b, {
        fields:[
          { key:'axis', label:'axis', kind:'select', options:[{v:'x',t:'x'},{v:'y',t:'y'}] },
          { key:'into', label:'→ variable', kind:'varTarget' },
        ],
        caption:'Reads the assigned node position into a numeric variable.',
      }, errBox);
    } else if(b.type === 'node_setpos'){
      root = nodeOpEl(b, {
        fields:[
          { key:'x', label:'x =', kind:'expr' },
          { key:'y', label:'y =', kind:'expr' },
        ],
        caption:'Changes the assigned node position.',
      }, errBox);
    } else if(b.type === 'node_getrot'){
      root = nodeOpEl(b, {
        fields:[{ key:'into', label:'→ variable', kind:'varTarget' }],
        caption:'Reads the assigned node rotation (degrees) into a numeric variable.',
      }, errBox);
    } else if(b.type === 'node_setrot'){
      root = nodeOpEl(b, {
        fields:[{ key:'deg', label:'degrees =', kind:'expr' }],
        caption:'Changes the assigned node rotation (degrees).',
      }, errBox);
    } else if(b.type === 'node_getprop' || b.type === 'node_setprop'){
      const node = assignedNode();
      const propOpts = Object.keys(NODE_PROPS)
        .filter(p => !node || NODE_PROPS[p].nodeTypes.indexOf(node.type) >= 0)
        .map(p => ({ v:p, t:p }));
      if(b.type === 'node_getprop'){
        root = nodeOpEl(b, {
          fields:[
            { key:'prop', label:'property', kind:'select', options: propOpts.length ? propOpts : [{v:'x',t:'x'}] },
            { key:'into', label:'→ variable', kind:'varTarget' },
          ],
          caption:'Reads a supported node property into a variable.',
        }, errBox);
      } else {
        root = nodeOpEl(b, {
          fields:[
            { key:'prop', label:'property', kind:'select', options: propOpts.length ? propOpts : [{v:'x',t:'x'}] },
            { key:'expr', label:'=', kind:'expr' },
          ],
          caption:'Sets a supported node property from an expression.',
        }, errBox);
      }
    } else { // connect
      const node = assignedNode();
      // compatibility-aware signal options: only signals valid for the
      // assigned node type; an incompatible stored value stays visible + flagged
      const opts = [];
      const stored = b.signal;
      const storedIncompatible = stored && node && !signalIsCompatible(stored, node.type);
      if(storedIncompatible) opts.push({ v: stored, label: stored + ' (incompatible)' });
      opts.push({ v:'', label:'— signal —' });
      for(const sg of CONNECT_SIGNALS){
        if(node && signalIsCompatible(sg, node.type)) opts.push({ v: sg, label: sg + ' — ' + SIGNALS[sg].hint });
      }
      const sigSel = el('select', { class:'input tok-in', 'aria-label':'Signal',
        onchange: () => { b.signal = sigSel.value; ctrl.markDirty(); syncValidationUi(); } });
      for(const o of opts){
        const oe = el('option', { value: o.v, text: o.label });
        if(o.v === stored) oe.selected = true;
        sigSel.append(oe);
      }
      const tgtIn = el('input', { class:'input tok-in', type:'text', maxlength:'60', value: b.target,
        placeholder:'target', 'aria-label':'Connection target',
        onchange: () => { b.target = tgtIn.value.trim().slice(0,60); ctrl.markDirty(); syncValidationUi(); } });
      root = el('div', { class:'blk content', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            sigSel,
            el('span', { class:'tok', text:' .conectar( ' }), tgtIn,
            el('span', { class:'tok', text:' )' })),
          delBtnFor(b)),
        errBox);
    }

    root.addEventListener('pointerdown', () => selectBlock(b.id));
    blockEls.set(b.id, { root, errBox });
    return root;
  }

  function rerenderOne(b){
    // re-render a single block in place (used when its editor structure changes)
    const refs = blockEls.get(b.id);
    if(!refs || !refs.root.parentNode){ rerenderBlocks(); return; }
    const fresh = blockCard(b);
    refs.root.parentNode.replaceChild(fresh, refs.root);
    if(b.children){
      // rebuild nested cards under the new root
      for(const c of b.children){
        const cr = blockEls.get(c.id);
        if(cr && cr.root) continue;
      }
      rerenderBlocks();
    }
  }

  function childrenArea(b, label){
    const kids = el('div', { class:'blk-children' },
      el('div', { class:'blk-children-label', text: label }));
    if(!b.children.length){
      kids.append(el('div', { class:'blk-empty-hint', text:'Empty — add blocks here.' }));
    }
    for(const c of b.children){
      kids.append(blockCard(c));
    }
    kids.append(el('button', { class:'btn ghost sm blk-add', type:'button',
      html: icon('plus', 13) + '<span>Add content block</span>',
      onclick: () => showBlockLibrary(b) }));
    return kids;
  }

  function rerenderBlocks(){
    clear(blocksEl);
    blockEls.clear();
    const s = currentScript();
    if(!s) return;
    if(!s.blocks.length){
      blocksEl.append(el('div', { class:'np-empty' },
        el('div', { text:'No blocks' }),
        el('div', { class:'hint', text:'Every script starts with an Extend Node block — add it with “Add Block”.' })));
    }
    for(const b of s.blocks) blocksEl.append(blockCard(b));
    syncValidationUi();
  }

  // notify listeners (Properties @see integration) that script data changed.
  // Tagged source:'edit' — the workspace itself must NOT rebuild on its own
  // edits (it would destroy the input the user is typing in).
  function notifyScriptsChanged(){
    ctrl.busE.emit('scripts:changed', { source:'edit' });
  }

  // ---------- selection & editing ----------
  function selectBlock(id){
    selectedBlockId = id;
    for(const [bid, refs] of blockEls) refs.root.classList.toggle('sel', bid === id);
  }

  function removeFromTree(blocks, id){
    for(let i = 0; i < blocks.length; i++){
      if(blocks[i].id === id){ blocks.splice(i, 1); return true; }
      const b = blocks[i];
      if(b.children && removeFromTree(b.children, id)) return true;
    }
    return false;
  }

  function deleteBlock(b){
    const s = currentScript();
    if(!s) return;
    if(b.type === 'extend'){
      toast('Extend Node is mandatory — it cannot be deleted.', { kind:'warn' });
      return;
    }
    removeFromTree(s.blocks, b.id);
    if(selectedBlockId === b.id) selectedBlockId = null;
    ctrl.markDirty();
    rerenderBlocks();
    notifyScriptsChanged();
  }

  function insertInto(container, type){
    if(!container || !container.children) return;
    if(countBlocks(currentScript()) >= MAX_BLOCKS){ toast('Block limit reached (300 per script).', { kind:'warn' }); return; }
    container.children.push(createBlock(type));
    ctrl.markDirty();
    rerenderBlocks();
    notifyScriptsChanged();
    const added = container.children[container.children.length - 1];
    selectBlock(added.id);
  }

  function countBlocks(s){
    let n = 0;
    const walk = (blocks) => { for(const b of blocks){ n++; if(b.children) walk(b.children); } };
    walk(s ? s.blocks : []);
    return n;
  }

  // ---------- insertion placement ----------
  function accepts(container, type){
    if(!CONTENTS_OK(type)) return false;
    if(container.type === 'extend') return type === 'var';
    if(container.type === 'func_iniciar' || container.type === 'func_custom') return true;
    if(container.type === 'if' || container.type === 'elif' || container.type === 'else') return true;
    return false;
  }
  function CONTENTS_OK(type){ return CONTENT_TYPES.indexOf(type) >= 0; }

  function* walkContainers(blocks){
    for(const b of blocks){
      if(b.children){
        yield b;
        yield* walkContainers(b.children);
      }
    }
  }

  function findPlacement(s, type){
    if(!s) return null;
    const sel = selectedBlockId ? findBlock(s, selectedBlockId) : null;
    if(sel && BLOCK_DEFS[sel.type] && BLOCK_DEFS[sel.type].container && accepts(sel, type)) return sel;
    if(sel){
      const parent = findParent(s, sel.id);
      if(parent && accepts(parent, type)) return parent;
    }
    for(const c of walkContainers(s.blocks)){
      if(c.type === 'func_iniciar' || c.type === 'func_custom') return c;
    }
    const ext = s.blocks.find(b => b.type === 'extend');
    return (ext && accepts(ext, type)) ? ext : null;
  }

  function insertFunction(type){
    const s = currentScript();
    if(!s) return;
    if(type === 'extend' && s.blocks.some(b => b.type === 'extend')){
      toast('Extend Node already exists — one per script.', { kind:'warn' });
      return;
    }
    const b = createBlock(type);
    if(type === 'extend') s.blocks.unshift(b);
    else s.blocks.push(b);
    ctrl.markDirty();
    rerenderBlocks();
    selectBlock(b.id);
  }

  function insertContent(type){
    const s = currentScript();
    if(!s) return;
    const place = findPlacement(s, type);
    if(!place){
      toast('Add a function block first — content blocks live inside functions.', { kind:'warn' });
      return;
    }
    const g = insertGate(place, type);
    if(g.disabled){ toast(g.reason, { kind:'warn' }); return; }
    insertInto(place, type);
  }

  function findBlock(s, id){
    const walk = (blocks) => {
      for(const b of blocks){
        if(b.id === id) return b;
        if(b.children){
          const r = walk(b.children);
          if(r) return r;
        }
      }
      return null;
    };
    return walk(s.blocks);
  }
  function findParent(s, id){
    const walk = (blocks, parent) => {
      for(const b of blocks){
        if(b.id === id) return parent;
        if(b.children){
          const r = walk(b.children, b);
          if(r !== undefined) return r;
        }
      }
      return undefined;
    };
    const r = walk(s.blocks, null);
    return r === undefined ? null : r;
  }
  // ancestor chain of a container block (for Return placement gating)
  function chainOf(container){
    const s = currentScript();
    const out = [];
    const walk = (blocks, chain) => {
      for(const b of blocks){
        const next = [...chain, b];
        if(b === container){ out.push(...next); return true; }
        if(b.children && walk(b.children, next)) return true;
      }
      return false;
    };
    if(s) walk(s.blocks, []);
    return out;
  }

  // ---------- view switching ----------
  function openScript(id){
    openId = id;
    selectedBlockId = null;
    syncView();
  }
  function exitScript(){
    openId = null;
    syncView();
  }
  function syncView(){
    const s = currentScript();
    if(openId && s){
      mountOverlay();
      workspace.hidden = false;
      syncWorkspaceHeader();
      rerenderBlocks();
      blocksEl.scrollTop = 0; // fresh script view starts at the top
      document.addEventListener('keydown', onOverlayEsc, true);
    } else {
      openId = null;
      workspace.hidden = true;
      unmountOverlay();
      document.removeEventListener('keydown', onOverlayEsc, true);
    }
    renderList();
  }

  // ---------- public api ----------
  renderList();

  // close the full-screen editor when the app leaves edit mode or the screen
  const offMode = ctrl.busE.on('mode:changed', (m) => { if(m.mode !== 'edit' && openId) exitScript(); });
  // External script-data changes (inspector @see edits, node deletions)
  // → refresh the open workspace. Self-emitted edits are ignored.
  const offScripts = ctrl.busE.on('scripts:changed', (d) => {
    if(d && d.source === 'edit') return;
    if(openId) rerenderBlocks();
  });

  return {
    openScript,
    createScriptFor(node){ createScriptFlow(node); },
    refreshTargets(){
      // node list/names changed — refresh list subtitles and extend headers
      renderList();
      if(openId) rerenderBlocks();
    },
    destroy(){
      offMode();
      offScripts();
      offAssets();
      unmountOverlay();
      document.removeEventListener('keydown', onOverlayEsc, true);
    },
  };
}
