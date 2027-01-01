// apps/editor/scripteditor.js — Scripts section: script list + visual
// script workspace. Scripts are edited exclusively through real visual
// blocks (no text editor). Editing only — nothing executes; runtime
// support is future work and the UI says so.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { openPopover, promptDialog, confirmDialog } from '../../ui/modal.js';
import {
  BLOCK_DEFS, CONNECT_SIGNALS, createBlock, createScript, validateScript, isIdentifier,
} from '../../core/scripts.js';

const MAX_SCRIPTS = 50;
const MAX_BLOCKS = 300;

export function mountScriptsSection(host, ctrl){
  const project = ctrl.project;

  let openId = null;          // open script id (null = list view)
  let selectedBlockId = null; // block selection inside the workspace
  let errors = [];            // [{blockId|null, message}]

  // ---------- scaffolding (both views stay mounted) ----------
  const listView = el('div', { class:'scr-listview' });
  const workspace = el('div', { class:'scr-workspace' });
  workspace.style.display = 'none';
  host.append(listView, workspace);

  // ================= LIST VIEW =================
  const newListBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>New Script</span>', onclick: createScriptFlow });

  const scrListEl = el('div', { class:'scr-list', role:'listbox', 'aria-label':'Project scripts' });
  const scrEmpty = el('div', { class:'np-empty' },
    el('div', { class:'e-ic', html: icon('script', 34) }),
    el('div', { text:'No scripts yet' }),
    el('div', { class:'hint', text:'Scripts extend a node. Create one, then add blocks.' })
  );
  listView.append(
    el('div', { class:'np-head' },
      el('span', { class:'sect-label', text:'Visual scripts' }),
      newListBtn),
    el('div', { class:'np-cap', text:'Each script extends one node of this project.' }),
    el('div', { class:'np-listwrap' }, scrListEl, scrEmpty)
  );

  function scriptByName(name){
    const q = String(name || '').trim().toLowerCase();
    return project.scripts.find(s => s.name.toLowerCase() === q) || null;
  }

  function createScriptFlow(){
    if(project.scripts.length >= MAX_SCRIPTS){ toast('Script limit reached (50).', { kind:'warn' }); return; }
    promptDialog({ title:'New Script', label:'Script name', value:'', placeholder:'PlayerLogic', confirmLabel:'Create',
      validate: (v) => {
        if(!v) return 'Please enter a name.';
        if(scriptByName(v)) return 'A script with this name already exists.';
        return null;
      } }).then(v => {
        if(!v) return;
        const s = createScript({ name: v, targetNodeId: ctrl.selectedId() });
        project.scripts.push(s);
        ctrl.markDirty();
        ctrl.busE.emit('scripts:changed', {});
        renderList();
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
      ctrl.markDirty();
      ctrl.busE.emit('scripts:changed', {});
      renderList();
    });
  }

  function targetName(s){
    const n = s.targetNodeId ? ctrl.nodeById(s.targetNodeId) : null;
    return n ? n.name : 'no node';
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
      toast(errors.slice(0, 3).map(e2 => e2.message).join(' · '), { kind:'warn', timeout: 5000 });
    } });

  const addBlockBtn = el('button', { class:'btn sm', type:'button',
    html: icon('plus', 15) + '<span>Add Block</span>', onclick: () => showAddBlockMenu(addBlockBtn) });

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

  function syncWorkspaceHeader(){
    const s = currentScript();
    wsName.firstChild.textContent = s ? s.name : '';
  }

  function syncValidationUi(){
    const s = currentScript();
    errors = s ? validateScript(s, project) : [];
    warnBtn.classList.toggle('bad', errors.length > 0);
    warnBtn.querySelector('span').textContent = errors.length ? errors.length + (errors.length === 1 ? ' issue' : ' issues') : 'valid';
    // per-block error states (targeted updates, no rebuild)
    for(const pair of blockEls){
      const [blockId, refs] = pair;
      const msgs = errors.filter(e2 => e2.blockId === blockId).map(e2 => e2.message);
      refs.root.classList.toggle('err', msgs.length > 0);
      refs.errBox.textContent = msgs[0] || '';
    }
    if(errors.some(e2 => e2.blockId === null)){
      // script-level messages surface on the toolbar button (click to read)
      warnBtn.title = errors.filter(e2 => e2.blockId === null).map(e2 => e2.message).join(' · ');
    } else {
      warnBtn.title = 'Validation';
    }
  }

  // ---------- block rendering ----------
  const blockEls = new Map(); // blockId -> {root, errBox}

  function blockCard(b, parentScript, parentBlock){
    const def = BLOCK_DEFS[b.type];
    const errBox = el('div', { class:'blk-err' });
    let root;

    if(b.type === 'extend'){
      root = el('div', { class:'blk function extend', dataset:{ id: b.id } },
        headRow(b, 'Extend Node', false),
        el('div', { class:'blk-body' },
          el('div', { class:'field' },
            el('label', { class:'field-label', text:'Extends node' }),
            targetSelect(parentScript))),
        childrenArea(b, 'Declarations', 'var'),
        errBox);
    } else if(b.type === 'func_iniciar'){
      root = el('div', { class:'blk function', dataset:{ id: b.id } },
        headRow(b, 'func _iniciar():', true),
        childrenArea(b, 'Contents', 'var+connect'),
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
          el('div', { class:'blk-decl', onclick: (e) => { if(e.target === root.querySelector('.blk-decl')) selectBlock(b.id); } },
            el('span', { class:'tok', text:'func ' }), nameIn,
            el('span', { class:'tok', text:' ( ' }), paramIn,
            el('span', { class:'tok', text:' ) :' })),
          delBtnFor(b)),
        childrenArea(b, 'Contents', 'var+connect'),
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
      const sigSel = el('select', { class:'input tok-in', 'aria-label':'Signal',
        onchange: () => { b.signal = sigSel.value; ctrl.markDirty(); syncValidationUi(); } },
        el('option', { value:'', text:'— signal —' }),
        ...CONNECT_SIGNALS.map(sg => el('option', { value: sg, text: sg, selected: b.signal === sg ? '' : null })));
      sigSel.value = CONNECT_SIGNALS.indexOf(b.signal) >= 0 ? b.signal : '';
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

  function headRow(b, titleText, isDecl){
    return el('div', { class:'blk-head' },
      el('span', { class:'blk-badge', text:'FUNCTION' }),
      el('div', { class:'blk-decl' + (isDecl ? '' : ' clickable'),
        onclick: (e) => { if(isDecl || e.target.classList.contains('blk-decl')) selectBlock(b.id); } },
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

  function targetSelect(script){
    const sel = el('select', { class:'input', 'aria-label':'Extend target node',
      onchange: () => {
        script.targetNodeId = sel.value || null;
        ctrl.markDirty();
        syncValidationUi();
        renderList();
      } });
    sel.append(el('option', { value:'', text:'— choose a node —' }));
    for(const n of project.nodes){
      const o = el('option', { value: n.id, text: n.name + ' (' + n.type + ')' });
      if(script.targetNodeId === n.id) o.selected = true;
      sel.append(o);
    }
    return sel;
  }

  function childrenArea(b, label, allowed){
    const kids = el('div', { class:'blk-children' },
      el('div', { class:'blk-children-label', text: label }));
    if(!b.children.length){
      kids.append(el('div', { class:'blk-empty-hint', text:'Empty — add blocks here.' }));
    }
    for(const c of b.children){
      kids.append(blockCard(c, currentScript(), b));
    }
    if(allowed === 'var'){
      kids.append(el('button', { class:'btn ghost sm blk-add', type:'button',
        html: icon('plus', 13) + '<span>Variable</span>',
        onclick: () => insertInto(b, 'var') }));
    } else {
      kids.append(el('button', { class:'btn ghost sm blk-add', type:'button',
        html: icon('plus', 13) + '<span>Content</span>',
        onclick: (e) => showContentMenu(e.currentTarget, b) }));
    }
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
    for(const b of s.blocks) blocksEl.append(blockCard(b, s, null));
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
    if(!container.children) return;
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

  // ---------- Add Block (toolbar) ----------
  function showAddBlockMenu(anchor){
    const s = currentScript();
    if(!s) return;
    if(countBlocks(s) >= MAX_BLOCKS){ toast('Block limit reached (300 per script).', { kind:'warn' }); return; }
    const hasExtend = s.blocks.some(b => b.type === 'extend');
    openPopover(anchor, [
      { type:'label', label:'Function' },
      { label:'Extend Node', icon:'blocks', disabled: hasExtend,
        title: hasExtend ? 'Already present — one per script' : 'Mandatory first block',
        onClick: () => insertFunction('extend') },
      { label:'func _iniciar():', icon:'blocks', onClick: () => insertFunction('func_iniciar') },
      { label:'func name(parameters):', icon:'blocks', onClick: () => insertFunction('func_custom') },
      { type:'sep' },
      { type:'label', label:'Content' },
      { label:'Variable', icon:'script', onClick: () => insertContent('var') },
      { label:'Connector (.conectar)', icon:'script', onClick: () => insertContent('connect') },
    ], { align:'start' });
  }

  function showContentMenu(anchor, container){
    openPopover(anchor, [
      { type:'label', label:'Content' },
      { label:'Variable', icon:'script', onClick: () => insertInto(container, 'var') },
      { label:'Connector (.conectar)', icon:'script', onClick: () => insertInto(container, 'connect') },
    ], { align:'start' });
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
    // placement rules: inside the selected container, the parent of the
    // selected content block, or the first function; extend accepts only vars
    const sel = selectedBlockId ? findBlock(s, selectedBlockId) : null;
    let container = null;
    if(sel && BLOCK_DEFS[sel.type] && BLOCK_DEFS[sel.type].container && accepts(sel, type)) container = sel;
    else if(sel){
      const parent = findParent(s, sel.id);
      if(parent && accepts(parent, type)) container = parent;
    }
    if(!container){
      const fn = s.blocks.find(b => b.type === 'func_iniciar' || b.type === 'func_custom');
      if(fn && accepts(fn, type)) container = fn;
      else {
        const ext = s.blocks.find(b => b.type === 'extend');
        if(ext && accepts(ext, type)) container = ext;
      }
    }
    if(!container){
      toast(type === 'var'
        ? 'Add a function block first, or select the Extend Node declaration area.'
        : 'Connectors go inside a function — add or select one first.', { kind:'warn' });
      return;
    }
    insertInto(container, type);
  }

  function accepts(container, type){
    if(container.type === 'extend') return type === 'var';
    return type === 'var' || type === 'connect';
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
  function syncView(){
    const s = currentScript();
    listView.style.display = openId ? 'none' : '';
    workspace.style.display = openId ? '' : 'none';
    if(openId && s){
      syncWorkspaceHeader();
      rerenderBlocks();
    }
    renderList();
  }

  // ---------- public api ----------
  renderList();

  return {
    refreshTargets(){
      // node list/names changed — refresh extend selectors and list subtitles
      renderList();
      if(openId) rerenderBlocks();
    },
    destroy(){},
  };
}
