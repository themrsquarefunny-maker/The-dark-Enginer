// apps/editor/scripteditor.js — Scripts section: script list + visual
// script workspace. Scripts are edited exclusively through real visual
// blocks (no text editor). Editing only — nothing executes; runtime
// support is future work and the UI says so.
// Alpha 0.3.5: Extend Node has no editable selector — it reflects the
// type of the assigned node (assignment happens in Properties →
// SCRIPT DEL NODO). Add Block opens the full-screen block library.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { promptDialog, confirmDialog } from '../../ui/modal.js';
import { openBlockLibrary } from './blocklibrary.js';
import {
  BLOCK_DEFS, CONNECT_SIGNALS, SIGNALS, createBlock, createScript, validateScript,
  extendTypeName, signalIsCompatible,
} from '../../core/scripts.js';

const MAX_SCRIPTS = 50;
const MAX_BLOCKS = 300;

function cap(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

export function mountScriptsSection(host, ctrl){
  const project = ctrl.project;

  let openId = null;          // open script id (null = list view)
  let selectedBlockId = null; // block selection inside the workspace
  let errors = [];            // [{blockId|null, message}]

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
    if(document.querySelector('.blklib, .mo, .pop')) return;
    e.stopPropagation();
    exitScript();
  }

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
    errors = s ? validateScript(s, project) : [];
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

  // Build the item list for the block library.
  function libraryItems(contentOnly, container){
    const s = currentScript();
    const hasExtend = s ? s.blocks.some(b => b.type === 'extend') : false;
    const previews = {
      extend:'Extend Image',
      func_iniciar:'func _iniciar():',
      func_custom:'func name(params):',
      var:'var name = value',
      connect:'pulsar.conectar(target)',
    };
    const out = [];
    for(const def of Object.values(BLOCK_DEFS)){
      if(contentOnly && def.category !== 'content') continue;
      let { disabled, reason } = compatFor(def.id);
      if(def.id === 'extend' && !disabled) { /* assignable */ }
      if(!contentOnly && def.category === 'content'){
        // toolbar-level content: needs a compatible container to land in
        const place = findPlacement(s, def.id);
        if(!place){
          disabled = true;
          reason = 'Add a function block first — content blocks live inside functions.';
        }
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
    return b.type;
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
        childrenArea(b, 'Declarations', 'var'),
        errBox);
    } else if(b.type === 'func_iniciar'){
      root = el('div', { class:'blk function', dataset:{ id: b.id } },
        headRow(b, 'func _iniciar():', true),
        childrenArea(b, 'Contents', 'func'),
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
        childrenArea(b, 'Contents', 'func'),
        errBox);
    } else if(b.type === 'var'){
      const nameIn = el('input', { class:'input tok-in', type:'text', maxlength:'40', value: b.name,
        placeholder:'variable_name', 'aria-label':'Variable name',
        onchange: () => { b.name = nameIn.value.trim().slice(0,40); ctrl.markDirty(); syncValidationUi(); } });
      const valIn = el('input', { class:'input tok-in', type:'text', maxlength:'100', value: b.value,
        placeholder:'initial value', 'aria-label':'Variable initial value',
        onchange: () => { b.value = valIn.value.slice(0,100); ctrl.markDirty(); syncValidationUi(); } });
      root = el('div', { class:'blk content', dataset:{ id: b.id } },
        el('div', { class:'blk-head' },
          el('span', { class:'blk-badge content', text:'CONTENT' }),
          el('div', { class:'blk-decl' },
            el('span', { class:'tok', text:'var ' }), nameIn,
            el('span', { class:'tok', text:' = ' }), valIn),
          delBtnFor(b)),
        errBox);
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

  function childrenArea(b, label, allowed){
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

  // ---------- selection & editing ----------
  function selectBlock(id){
    selectedBlockId = id;
    for(const [bid, refs] of blockEls) refs.root.classList.toggle('sel', bid === id);
  }

  function deleteBlock(b){
    const s = currentScript();
    if(!s) return;
    if(b.type === 'extend'){
      toast('Extend Node is mandatory — it cannot be deleted.', { kind:'warn' });
      return;
    }
    const isTop = s.blocks.indexOf(b) >= 0;
    if(isTop) s.blocks = s.blocks.filter(x => x.id !== b.id);
    else for(const top of s.blocks){
      if(top.children) top.children = top.children.filter(x => x.id !== b.id);
    }
    if(selectedBlockId === b.id) selectedBlockId = null;
    ctrl.markDirty();
    rerenderBlocks();
  }

  function insertInto(container, type){
    if(!container || !container.children) return;
    if(countBlocks(currentScript()) >= MAX_BLOCKS){ toast('Block limit reached (300 per script).', { kind:'warn' }); return; }
    container.children.push(createBlock(type));
    ctrl.markDirty();
    rerenderBlocks();
    const added = container.children[container.children.length - 1];
    selectBlock(added.id);
  }

  function countBlocks(s){
    let n = 0;
    for(const b of (s ? s.blocks : [])){ n++; if(b.children) n += b.children.length; }
    return n;
  }

  // ---------- insertion placement ----------
  function accepts(container, type){
    if(container.type === 'extend') return type === 'var';
    return type === 'var' || type === 'connect';
  }
  function findPlacement(s, type){
    if(!s) return null;
    const sel = selectedBlockId ? findBlock(s, selectedBlockId) : null;
    if(sel && BLOCK_DEFS[sel.type] && BLOCK_DEFS[sel.type].container && accepts(sel, type)) return sel;
    if(sel){
      const parent = findParent(s, sel.id);
      if(parent && accepts(parent, type)) return parent;
    }
    const fn = s.blocks.find(b => b.type === 'func_iniciar' || b.type === 'func_custom');
    if(fn && accepts(fn, type)) return fn;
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
      toast(type === 'var'
        ? 'Add a function block first, or select the Extend Node declaration area.'
        : 'Connectors go inside a function — add or select one first.', { kind:'warn' });
      return;
    }
    insertInto(place, type);
  }

  function findBlock(s, id){
    for(const b of s.blocks){
      if(b.id === id) return b;
      for(const c of (b.children || [])) if(c.id === id) return c;
    }
    return null;
  }
  function findParent(s, id){
    for(const b of s.blocks){
      for(const c of (b.children || [])) if(c.id === id) return b;
    }
    return null;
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
      unmountOverlay();
      document.removeEventListener('keydown', onOverlayEsc, true);
    },
  };
}
