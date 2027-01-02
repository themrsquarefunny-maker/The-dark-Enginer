// apps/editor/varvalue.js — typed variable value editors (0.3.8).
// One editor per variable type; changing the type changes the editor.
// Incompatible values are rejected at edit time (type validation), and
// resource values resolve through the project Assets browser — never
// free-typed paths.
import { el } from '../../ui/dom.js';
import { openAssetBrowser } from './assetpicker.js';
import { isIntStr, isBoolStr, isResourceRef } from '../../core/scripts.js';

// Coerce an old value to a new type when the type selector changes.
// Loses nothing convertible; falls back to the type's neutral default.
export function coerceVarValue(oldV, toType){
  const v = String(oldV == null ? '' : oldV).trim();
  switch(toType){
    case 'int':
      if(isIntStr(v)) return String(parseInt(v, 10));
      if(isFloatStr(v)) return String(Math.round(Number(v)));
      return '0';
    case 'float':
      if(isFloatStr(v)) return String(Number(v));
      return '0';
    case 'bool':
      if(isBoolStr(v)) return v.trim().toLowerCase();
      return 'true';
    case 'string':
      return v;
    case 'resource':
      return isResourceRef(v) ? v : '';
    default:
      return v;
  }
}

// Build the value editor for one variable type. Returns an element.
// `onChange(newValue)` fires with the canonical string value.
export function varValueInput({ project, vtype, value, assetNames, onChange }){
  const wrap = el('span', { class:'vv' });
  const build = () => {
    while(wrap.firstChild) wrap.removeChild(wrap.firstChild);
    if(vtype === 'int' || vtype === 'float'){
      const inp = el('input', {
        class:'input tok-in', type:'number',
        step: vtype === 'int' ? '1' : 'any',
        value: String(value == null ? '' : value),
        placeholder: vtype === 'int' ? '100' : '180.5',
        'aria-label': 'Initial value (' + vtype + ')',
        onchange: () => {
          const raw = inp.value.trim();
          const ok = vtype === 'int' ? isIntStr(raw) : (raw !== '' && Number.isFinite(Number(raw)));
          if(!ok){ inp.value = String(value); return; } // reject incompatible
          value = raw;
          onChange(value);
        },
      });
      wrap.append(inp);
    } else if(vtype === 'bool'){
      const sel = el('select', { class:'input tok-in', 'aria-label':'Initial value (bool)',
        onchange: () => { value = sel.value; onChange(value); } });
      for(const o of ['true', 'false']){
        const oe = el('option', { value:o, text:o });
        if(String(value).trim().toLowerCase() === o) oe.selected = true;
        sel.append(oe);
      }
      wrap.append(sel);
    } else if(vtype === 'resource'){
      const path = el('input', {
        class:'input tok-in res-path', type:'text', readonly:true,
        value: String(value || ''), placeholder:'res://Assets/…', 'aria-label':'Resource path',
        title:'Pick a project asset — paths are never typed by hand',
      });
      const browse = el('button', { class:'btn ghost sm', type:'button', title:'Browse project assets',
        onclick: () => openAssetBrowser({
          project, mode:'pick', currentRef: value,
          onPick: ({ ref }) => {
            value = ref;
            path.value = ref;
            path.classList.remove('missing');
            onChange(value);
          },
        }) }, el('span', { text:'Browse…' }));
      path.classList.toggle('missing', !!value && !isResourceRef(value));
      wrap.append(path, browse);
    } else { // string
      const inp = el('input', {
        class:'input tok-in', type:'text', maxlength:'200',
        value: String(value == null ? '' : value),
        placeholder:'"Player"', 'aria-label':'Initial value (string)',
        onchange: () => { value = inp.value.slice(0, 200); onChange(value); },
      });
      wrap.append(inp);
    }
  };
  build();
  return wrap;
}
