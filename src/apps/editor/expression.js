// apps/editor/expression.js — structured expression editor (0.3.8).
// Expressions are data ({k:'lit'|'var'|'op'|'res'}), never typed syntax.
// The editor offers four value sources: literal, variable, one operation
// (operands: literal/variable), or a preload()/load() resource expression.
// The single operation level is a documented alpha boundary, shown in the UI.
import { el } from '../../ui/dom.js';
import { openAssetBrowser } from './assetpicker.js';
import {
  ALL_OPS, VAR_TYPES, sanitizeExpr, isResourceRef,
} from '../../core/scripts.js';

const KIND_LABELS = [
  ['lit', 'Value'],
  ['var', 'Variable'],
  ['op', 'Operation'],
  ['res', 'Resource'],
];

// Build/normalize an expression of a given kind with neutral fields.
function neutral(kind, current){
  if(kind === 'lit'){
    const t = (current && current.k === 'lit' && VAR_TYPES.includes(current.t)) ? current.t : 'int';
    return { k:'lit', t, v: current && current.k === 'lit' ? current.v : (t === 'bool' ? 'true' : t === 'string' ? '' : '0') };
  }
  if(kind === 'var') return { k:'var', name: current && current.k === 'var' ? current.name : '' };
  if(kind === 'res') return { k:'res', ref: current && current.k === 'res' ? current.ref : '', mode: current && current.k === 'res' ? current.mode : 'preload' };
  return sanitizeExpr({ k:'op', op: current && current.k === 'op' ? current.op : '+', a: current && current.k === 'op' ? current.a : [makeOperand(), makeOperand()] })
    || { k:'op', op:'+', a:[{k:'lit',t:'int',v:'0'},{k:'lit',t:'int',v:'0'}] };
}
function makeOperand(){
  return { k:'lit', t:'int', v:'0' };
}

// `onChange(expr)` fires on every structural/value change with a sanitized
// expression object. `varNames` = [{name, vtype}] declared variables.
export function expressionEditor({ project, expr, varNames = [], onChange, compact = false } = {}){
  const root = el('span', { class:'exp' + (compact ? ' compact' : '') });
  let cur = sanitizeExpr(expr) || neutral('lit', null);

  function emit(){
    cur = sanitizeExpr(cur) || cur;
    onChange(cur);
  }

  function kindSelect(){
    const sel = el('select', { class:'input tok-in exp-kind', 'aria-label':'Expression kind',
      onchange: () => { cur = neutral(sel.value, cur); build(); emit(); } });
    for(const [k, label] of KIND_LABELS){
      const oe = el('option', { value:k, text: label });
      if(cur.k === k) oe.selected = true;
      sel.append(oe);
    }
    return sel;
  }

  function litFields(){
    const box = el('span', { class:'exp-fields' });
    const typeSel = el('select', { class:'input tok-in', 'aria-label':'Literal type',
      onchange: () => {
        const t = typeSel.value;
        cur = { k:'lit', t, v: t === 'bool' ? 'true' : (t === 'string' ? '' : cur.v) };
        build(); emit();
      } });
    for(const t of ['int', 'float', 'string', 'bool']){
      const oe = el('option', { value:t, text:t });
      if(cur.t === t) oe.selected = true;
      typeSel.append(oe);
    }
    box.append(typeSel);
    if(cur.t === 'bool'){
      const sel = el('select', { class:'input tok-in', 'aria-label':'Boolean value',
        onchange: () => { cur.v = sel.value; emit(); } });
      for(const o of ['true', 'false']){
        const oe = el('option', { value:o, text:o });
        if(String(cur.v).toLowerCase() === o) oe.selected = true;
        sel.append(oe);
      }
      box.append(sel);
    } else {
      const inp = el('input', {
        class:'input tok-in', type: (cur.t === 'string') ? 'text' : 'number',
        step: cur.t === 'float' ? 'any' : '1',
        value: cur.v, maxlength: cur.t === 'string' ? '200' : null,
        placeholder: cur.t === 'int' ? '100' : cur.t === 'float' ? '180.5' : '"Player"',
        'aria-label':'Literal value',
        onchange: () => { cur.v = inp.value.slice(0, 200); emit(); },
      });
      box.append(inp);
    }
    return box;
  }

  function varField(){
    const box = el('span', { class:'exp-fields' });
    const sel = el('select', { class:'input tok-in', 'aria-label':'Variable',
      onchange: () => { cur.name = sel.value; emit(); } });
    sel.append(el('option', { value:'', text:'— variable —' }));
    const known = varNames.some(v => v.name === cur.name);
    if(cur.name && !known) sel.append(el('option', { value: cur.name, text: cur.name + ' (?)' }));
    for(const v of varNames){
      const oe = el('option', { value:v.name, text: v.name + ' · ' + v.vtype });
      if(cur.name === v.name) oe.selected = true;
      sel.append(oe);
    }
    if(!varNames.length){
      const inp = el('input', { class:'input tok-in', type:'text', value: cur.name || '',
        placeholder:'variable_name', 'aria-label':'Variable name',
        onchange: () => { cur.name = inp.value.trim().slice(0,40); emit(); } });
      box.append(sel, inp);
    } else box.append(sel);
    return box;
  }

  function operandEditor(side, operand){
    const box = el('span', { class:'exp-operand' });
    const sel = el('select', { class:'input tok-in', 'aria-label':'Operand source',
      onchange: () => {
        if(sel.value === 'lit') operand.a[side] = { k:'lit', t:'int', v:'0' };
        else operand.a[side] = { k:'var', name:'' };
        build(); emit();
      } });
    for(const [k, label] of [['lit','Value'], ['var','Variable']]){
      const oe = el('option', { value:k, text: label });
      if(operand.a[side] && operand.a[side].k === k) oe.selected = true;
      sel.append(oe);
    }
    box.append(sel);
    const o = operand.a[side] || makeOperand();
    if(o.k === 'var'){
      const names = varNames.length ? varNames : [{ name:'', vtype:'' }];
      const vsel = el('select', { class:'input tok-in', 'aria-label':'Operand variable',
        onchange: () => { operand.a[side] = { k:'var', name: vsel.value }; emit(); } });
      vsel.append(el('option', { value:'', text:'— variable —' }));
      if(o.name && !names.some(v => v.name === o.name)) vsel.append(el('option', { value:o.name, text:o.name + ' (?)' }));
      for(const v of names){
        const oe = el('option', { value:v.name, text: v.name || '…' });
        if(o.name === v.name) oe.selected = true;
        vsel.append(oe);
      }
      box.append(vsel);
    } else {
      const isBoolish = operand.op === 'and' || operand.op === 'or' ||
        ['==','!=','<','<=','>','>='].indexOf(operand.op) >= 0 && false;
      const inp = el('input', {
        class:'input tok-in', type:'number', step:'any', value: o.v || '0',
        title:'Operand value (numbers only in this alpha)',
        'aria-label':'Operand value',
        onchange: () => { operand.a[side] = { k:'lit', t:'float', v: inp.value }; emit(); },
      });
      box.append(inp);
    }
    return box;
  }

  function opFields(){
    const box = el('span', { class:'exp-fields' });
    const opSel = el('select', { class:'input tok-in', 'aria-label':'Operation',
      onchange: () => { cur.op = opSel.value; build(); emit(); } });
    const groups = [
      ['Arithmetic', ['+', '-', '*', '/']],
      ['Compare', ['==', '!=', '<', '<=', '>', '>=']],
      ['Logic', ['and', 'or']],
    ];
    for(const [g, ops] of groups){
      const og = el('optgroup', { label: g });
      for(const o of ops){
        const oe = el('option', { value:o, text:o });
        if(cur.op === o) oe.selected = true;
        og.append(oe);
      }
      opSel.append(og);
    }
    box.append(opSel, operandEditor(0, cur), operandEditor(1, cur));
    return box;
  }

  function resFields(){
    const box = el('span', { class:'exp-fields' });
    const modeSel = el('select', { class:'input tok-in', 'aria-label':'Resource load mode',
      title:'preload(): prepared before runtime · load(): requested dynamically at evaluation',
      onchange: () => { cur.mode = modeSel.value; emit(); } });
    for(const [m, label] of [['preload','preload()'], ['load','load()']]){
      const oe = el('option', { value:m, text: label });
      if(cur.mode === m) oe.selected = true;
      modeSel.append(oe);
    }
    const path = el('input', { class:'input tok-in res-path', type:'text', readonly:true,
      value: cur.ref || '', placeholder:'res://Assets/…', 'aria-label':'Resource path' });
    path.classList.toggle('missing', !!cur.ref && !isResourceRef(cur.ref));
    const browse = el('button', { class:'btn ghost sm', type:'button', title:'Browse project assets',
      onclick: () => openAssetBrowser({
        project, mode:'pick', currentRef: cur.ref,
        onPick: ({ ref }) => { cur.ref = ref; path.value = ref; path.classList.remove('missing'); emit(); },
      }) }, el('span', { text:'Browse…' }));
    box.append(modeSel, path, browse);
    return box;
  }

  function build(){
    while(root.firstChild) root.removeChild(root.firstChild);
    root.append(kindSelect());
    if(cur.k === 'lit') root.append(litFields());
    else if(cur.k === 'var') root.append(varField());
    else if(cur.k === 'op') root.append(opFields());
    else root.append(resFields());
  }
  build();
  return root;
}
