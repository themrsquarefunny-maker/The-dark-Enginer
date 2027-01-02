// core/scripts.js — Visual Scripting data model (EDITING ONLY).
// Scripts and blocks are pure data for the visual editor. Nothing in this
// module executes behavior; runtime support is future work and must never
// be implied. Imports nothing from project.js to stay cycle-free.
//
// Alpha 0.3.8: typed variables (`var name: int|float|string|bool|resource`),
// the optional @see / @atload annotations, a structured expression model
// (literals, variables, single-level operations, preload()/load() resource
// expressions), conditional blocks (if/elif/else) with real nesting,
// variable assignment/modification, function return, and node
// position/rotation/property operations. All block compatibility and
// validation rules stay centralized here.
//
// Expression model (structured — users edit fields, they never type syntax):
//   {k:'lit', t:'int'|'float'|'string'|'bool', v:string}
//   {k:'var', name}                                       — variable read
//   {k:'op',  op, a:[expr, expr]}                         — ONE operation level
//   {k:'res', ref, mode:'preload'|'load'}                 — resource expression
// Operands of an operation are literals/variables/resources only (no nested
// operations) — a documented, deliberate boundary of this alpha.

export const SIGNALS = {
  pulsar:   { nodeTypes: ['button'],         hint: 'button press' },
  alternar: { nodeTypes: ['button', 'control'], hint: 'toggled state' },
};
export const CONNECT_SIGNALS = Object.keys(SIGNALS);

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

// ---------- typed variables ----------

export const VAR_TYPES = ['int', 'float', 'string', 'bool', 'resource'];

export const VAR_TYPE_INFO = {
  int:      { label: 'int',      hint: 'integer numbers (…-1, 0, 42)' },
  float:    { label: 'float',    hint: 'decimal numbers (3.14, 180.5)' },
  string:   { label: 'string',   hint: 'text ("Player")' },
  bool:     { label: 'bool',     hint: 'true / false' },
  resource: { label: 'resource', hint: 'reference to a project asset' },
};

// Annotations (optional, combinable; duplicates are prevented by the UI —
// they are toggles, not text):
//   @see    → expose the variable in the assigned node's Properties
//             inspector (like Godot's @export).
//   @atload → mark the variable for initialization when its node becomes
//             ready (like Godot's @onready). Initialization ORDER respects
//             declaration order; runtime honoring arrives with runtime.
export const ANNOTATIONS = {
  see:    { id: 'see',    badge: '@see',    label: 'Show in Properties',    description: 'Expose this variable in the node Properties inspector (SCRIPT VARIABLES section) so it can be edited without opening the script.' },
  atload: { id: 'atload', badge: '@atload', label: 'Initialize at ready',   description: 'Mark for initialization when the assigned node becomes ready. Declaration order defines initialization order.' },
};

export function isValidVarType(t){ return VAR_TYPES.indexOf(t) >= 0; }

export function isIntStr(v){ return /^[+-]?\d+$/.test(String(v == null ? '' : v).trim()); }
export function isFloatStr(v){ const s = String(v == null ? '' : v).trim(); return s !== '' && Number.isFinite(Number(s)); }
export function isBoolStr(v){ const s = String(v == null ? '' : v).trim().toLowerCase(); return s === 'true' || s === 'false'; }

// Initial-value type check for a typed variable. Returns an error string or
// null. `assetNames` (optional Set) enables missing-asset detection.
export function validateVarValue(vtype, value, assetNames){
  const v = String(value == null ? '' : value);
  switch(vtype){
    case 'int':
      if(!isIntStr(v)) return 'Initial value must be an integer (e.g. 100).';
      return null;
    case 'float':
      if(!isFloatStr(v)) return 'Initial value must be a number (e.g. 180.5).';
      return null;
    case 'string':
      return null; // any text is a valid string (length-capped at edit time)
    case 'bool':
      if(!isBoolStr(v)) return 'Initial value must be true or false.';
      return null;
    case 'resource': {
      if(!isResourceRef(v)) return 'Pick a project asset (res://Assets/…) for this resource variable.';
      if(assetNames && !assetNames.has(v.slice('res://Assets/'.length))){
        return 'Missing asset: "' + v.slice('res://Assets/'.length) + '" is not in the project assets.';
      }
      return null;
    }
    default:
      return 'Unknown variable type.';
  }
}

export function isResourceRef(v){
  return typeof v === 'string' && v.startsWith('res://Assets/') && v.length > 'res://Assets/'.length;
}

// Legacy `var` blocks (0.3.5) had a free-text value and no type — infer the
// type so old scripts keep working with their values preserved.
export function inferVarType(value){
  const v = String(value == null ? '' : value);
  if(isIntStr(v)) return 'int';
  if(isFloatStr(v)) return 'float';
  if(isBoolStr(v)) return 'bool';
  return 'string';
}

// ---------- expressions ----------

export const OP_ARITH = ['+', '-', '*', '/'];
export const OP_COMPARE = ['==', '!=', '<', '<=', '>', '>='];
export const OP_LOGIC = ['and', 'or'];
export const ALL_OPS = [...OP_ARITH, ...OP_COMPARE, ...OP_LOGIC];

export function makeLit(t, v){ return { k:'lit', t, v: String(v == null ? '' : v) }; }
export function makeVarExpr(name){ return { k:'var', name: String(name || '') }; }
export function makeOpExpr(op){ return { k:'op', op: ALL_OPS.indexOf(op) >= 0 ? op : '+', a: [makeLit('int', '0'), makeLit('int', '0')] }; }
export function makeResExpr(mode){ return { k:'res', ref:'', mode: (mode === 'load') ? 'load' : 'preload' }; }

export function sanitizeExpr(raw){
  if(!raw || typeof raw !== 'object') return null;
  if(raw.k === 'lit'){
    const t = VAR_TYPES.indexOf(raw.t) >= 0 && raw.t !== 'resource' ? raw.t : 'string';
    return { k:'lit', t, v: clip(raw.v, 200) };
  }
  if(raw.k === 'var') return { k:'var', name: clip(raw.name, 40) };
  if(raw.k === 'res') return { k:'res', ref: clip(raw.ref, 160), mode: raw.mode === 'load' ? 'load' : 'preload' };
  if(raw.k === 'op'){
    if(ALL_OPS.indexOf(raw.op) < 0) return null;
    const a = Array.isArray(raw.a) ? raw.a : [];
    const left = a[0] ? sanitizeExpr(a[0]) : makeLit('int', '0');
    const right = a[1] ? sanitizeExpr(a[1]) : makeLit('int', '0');
    if(!left || !right) return null;
    return { k:'op', op: raw.op, a: [left, right] };
  }
  return null;
}

// Structural expression errors (type-aware where the variable types are
// known). Returns an error string or null. `assets` = optional Set of names.
export function validateExpr(expr, { vars = new Map(), assets = null, allowUnknownVar = true } = {}){
  if(!expr) return null;
  if(expr.k === 'lit'){
    if(expr.t === 'int' && !isIntStr(expr.v)) return 'Integer literal expected (e.g. 100).';
    if(expr.t === 'float' && !isFloatStr(expr.v)) return 'Number literal expected (e.g. 180.5).';
    if(expr.t === 'bool' && !isBoolStr(expr.v)) return 'Boolean literal must be true or false.';
    return null;
  }
  if(expr.k === 'var'){
    if(!IDENT_RE.test(expr.name || '')) return 'Invalid variable name in expression.';
    if(vars.size && !vars.has(expr.name) && !allowUnknownVar) return 'Unknown variable "' + expr.name + '" — declare it first.';
    return null;
  }
  if(expr.k === 'res'){
    if(!isResourceRef(expr.ref)) return 'Pick a project asset for this resource expression.';
    if(assets && !assets.has(expr.ref.slice('res://Assets/'.length))){
      return 'Missing asset: "' + expr.ref.slice('res://Assets/'.length) + '" is not in the project assets.';
    }
    return null;
  }
  if(expr.k === 'op'){
    if(OP_ARITH.indexOf(expr.op) >= 0 || OP_COMPARE.indexOf(expr.op) >= 0 || OP_LOGIC.indexOf(expr.op) >= 0){
      for(const side of expr.a){
        const e2 = validateExpr(side, { vars, assets });
        if(e2) return e2;
      }
      // arithmetic needs numeric (or unknown) operand types
      if(OP_ARITH.indexOf(expr.op) >= 0){
        for(const side of expr.a){
          const t = exprType(side, vars);
          if((t === 'string' || t === 'bool' || t === 'resource')){
            return 'Operation "' + expr.op + '" needs numbers — "' + t + '" is not numeric.';
          }
        }
      }
      if(OP_LOGIC.indexOf(expr.op) >= 0){
        for(const side of expr.a){
          const t = exprType(side, vars);
          if(t !== 'bool' && t !== 'unknown') return 'Operation "' + expr.op + '" needs true/false operands.';
        }
      }
      return null;
    }
    return 'Unknown operation.';
  }
  return null;
}

// Best-effort static type of an expression ('unknown' when not derivable).
export function exprType(expr, vars = new Map()){
  if(!expr) return 'unknown';
  if(expr.k === 'lit') return expr.t;
  if(expr.k === 'var') return vars.get(expr.name) || 'unknown';
  if(expr.k === 'res') return 'resource';
  if(expr.k === 'op'){
    if(OP_COMPARE.indexOf(expr.op) >= 0 || OP_LOGIC.indexOf(expr.op) >= 0) return 'bool';
    if(OP_ARITH.indexOf(expr.op) >= 0){
      const tl = exprType(expr.a[0], vars), tr = exprType(expr.a[1], vars);
      if(tl === 'float' || tr === 'float' || expr.op === '/') return 'float';
      if(tl === 'int' && tr === 'int') return 'int';
      if(tl === 'unknown' || tr === 'unknown') return 'unknown';
      return 'unknown';
    }
  }
  return 'unknown';
}

// Is a value of type `from` assignable to a variable of type `to`?
export function assignable(from, to){
  if(from === 'unknown' || to === 'unknown') return true;
  if(from === to) return true;
  if(from === 'int' && to === 'float') return true; // widening is safe
  return false;
}

// ---------- block registry ----------

// Block registry — the extension point for future block types.
export const BLOCK_DEFS = {
  extend: {
    id: 'extend',
    category: 'function',
    label: 'Extend Node',
    container: true,
    mandatory: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Mandatory first block. Declares which node type the script extends — determined automatically by the assigned node (Properties → SCRIPT DEL NODO).',
  },
  func_iniciar: {
    id: 'func_iniciar',
    category: 'function',
    label: 'func _iniciar():',
    container: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Initialization function. Contents are intended to run when the node initializes (runtime in a future alpha).',
  },
  func_custom: {
    id: 'func_custom',
    category: 'function',
    label: 'func name(parameters):',
    container: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Custom function declaration — func name(parameters): may contain a Return block.',
  },
  var: {
    id: 'var',
    category: 'content',
    label: 'Variable (typed)',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Typed declaration — var name: type = initial value. Optional @see / @atload annotations.',
  },
  var_set: {
    id: 'var_set',
    category: 'content',
    label: 'Set variable',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Assigns a value to a declared variable — name = expression.',
  },
  var_modify: {
    id: 'var_modify',
    category: 'content',
    label: 'Modify variable',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Applies + − × ÷ to a numeric variable — name += expression.',
  },
  if: {
    id: 'if',
    category: 'content',
    label: 'if condition:',
    container: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Conditional execution — runs its contents when the condition holds.',
  },
  elif: {
    id: 'elif',
    category: 'content',
    label: 'elif condition:',
    container: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Alternative branch — must directly follow an if or elif block.',
  },
  else: {
    id: 'else',
    category: 'content',
    label: 'else:',
    container: true,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Fallback branch — must directly follow an if or elif block.',
  },
  return: {
    id: 'return',
    category: 'content',
    label: 'Return',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Returns from a custom function, optionally passing a value.',
  },
  preload: {
    id: 'preload',
    category: 'content',
    label: 'preload()',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Resource prepared before runtime — assigned into a resource variable. Path must exist in project assets.',
  },
  load: {
    id: 'load',
    category: 'content',
    label: 'load()',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Dynamic resource request at evaluation time — assigned into a resource variable.',
  },
  node_getpos: {
    id: 'node_getpos',
    category: 'content',
    label: 'Read position',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Reads the assigned node position (x or y) into a numeric variable.',
  },
  node_setpos: {
    id: 'node_setpos',
    category: 'content',
    label: 'Change position',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Sets the assigned node position from two number expressions (x, y).',
  },
  node_getrot: {
    id: 'node_getrot',
    category: 'content',
    label: 'Read rotation',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Reads the assigned node rotation (degrees) into a numeric variable.',
  },
  node_setrot: {
    id: 'node_setrot',
    category: 'content',
    label: 'Change rotation',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Sets the assigned node rotation from a number expression (degrees).',
  },
  node_getprop: {
    id: 'node_getprop',
    category: 'content',
    label: 'Read property',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Reads a supported node property (x, y, rot, w, h, text…) into a variable.',
  },
  node_setprop: {
    id: 'node_setprop',
    category: 'content',
    label: 'Set property',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Sets a supported node property (x, y, rot, w, h, text…) from an expression.',
  },
  connect: {
    id: 'connect',
    category: 'content',
    label: 'Connector (.conectar)',
    container: false,
    nodeTypes: ['button', 'control'],
    description: 'Signal connection — signal.conectar(target). Available signals depend on the assigned node type.',
  },
};

export function listBlockTypes(){ return Object.values(BLOCK_DEFS); }

export function signalIsCompatible(signal, nodeType){
  const s = SIGNALS[signal];
  return !!(s && nodeType && s.nodeTypes.indexOf(nodeType) >= 0);
}

// "Image" / "Control" / "Button" — the type name shown by the Extend block.
export function extendTypeName(script, project){
  if(!script || !script.targetNodeId || !project) return null;
  const n = (project.nodes || []).find(x => x.id === script.targetNodeId);
  return n ? n.type : null;
}

// Node properties addressable by node_getprop / node_setprop, with the
// variable type they map to and the node types they apply to.
export const NODE_PROPS = {
  x:   { vtype: 'int',    nodeTypes: ['image', 'control', 'button'] },
  y:   { vtype: 'int',    nodeTypes: ['image', 'control', 'button'] },
  rot: { vtype: 'float',  nodeTypes: ['image', 'control', 'button'] },
  w:   { vtype: 'int',    nodeTypes: ['image', 'control', 'button'] },
  h:   { vtype: 'int',    nodeTypes: ['image', 'control', 'button'] },
  text:      { vtype: 'string', nodeTypes: ['button'] },
  color:     { vtype: 'string', nodeTypes: ['button'] },
  textColor: { vtype: 'string', nodeTypes: ['button'] },
};

// All declared variables in a script (declaration order preserved) —
// [{blockId, name, vtype, value, ann, containerId}] — used by expression
// editors, validation and the Properties @see integration.
export function collectVars(script){
  const out = [];
  const walk = (blocks, containerId) => {
    for(const b of blocks){
      if(b.type === 'var'){
        out.push({
          blockId: b.id,
          name: b.name,
          vtype: b.vtype || inferVarType(b.value),
          value: b.value,
          ann: b.ann || {},
          containerId: containerId || null,
        });
      }
      if(b.children && b.children.length) walk(b.children, b.id);
    }
  };
  if(script && script.blocks) walk(script.blocks, null);
  return out;
}

export function varTypeMap(script){
  const m = new Map();
  for(const v of collectVars(script)) if(!m.has(v.name)) m.set(v.name, v.vtype);
  return m;
}

// ---------- block construction ----------

let seq = 0;
function suid(prefix){
  seq = (seq + 1) % 10000;
  return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4) + seq;
}

function clip(v, n){ return String(v == null ? '' : v).slice(0, n); }

function inferVTypeFromValue(v){
  return inferVarType(v);
}

export function createBlock(type, opts = {}){
  const def = BLOCK_DEFS[type];
  if(!def) throw new Error('Unknown block type: ' + type);
  const b = { id: suid('blk'), type };
  switch(type){
    case 'func_custom':
      b.name = clip(opts.name, 40);
      b.params = clip(opts.params, 80);
      break;
    case 'var': {
      b.name = clip(opts.name, 40);
      b.vtype = isValidVarType(opts.vtype) ? opts.vtype : (opts.vtype === undefined ? inferVTypeFromValue(opts.value) : 'int');
      b.value = clip(opts.value, 200);
      // a brand-new typed block starts with its type's neutral value so it
      // is valid immediately (empty value is NOT valid for int/bool/…)
      if(b.value === '' && opts.value === undefined){
        b.value = { int:'0', float:'0', bool:'true', string:'', resource:'' }[b.vtype] || '0';
      }
      b.ann = {
        see: opts.ann ? opts.ann.see === true : false,
        atload: opts.ann ? opts.ann.atload === true : false,
      };
      break;
    }
    case 'connect':
      b.signal = CONNECT_SIGNALS.indexOf(opts.signal) >= 0 ? opts.signal : '';
      b.target = clip(opts.target, 60);
      break;
    case 'var_set':
      b.name = clip(opts.name, 40);
      b.expr = sanitizeExpr(opts.expr) || makeLit('string', '');
      break;
    case 'var_modify':
      b.name = clip(opts.name, 40);
      b.op = OP_ARITH.indexOf(opts.op) >= 0 ? opts.op : '+';
      b.expr = sanitizeExpr(opts.expr) || makeLit('int', '1');
      break;
    case 'if':
    case 'elif':
      b.cond = sanitizeExpr(opts.cond) || makeLit('bool', 'true');
      break;
    case 'return':
      b.expr = opts.expr ? sanitizeExpr(opts.expr) : null;
      break;
    case 'preload':
    case 'load':
      b.target = clip(opts.target, 40);
      b.ref = clip(opts.ref, 160);
      break;
    case 'node_getpos':
      b.axis = opts.axis === 'y' ? 'y' : 'x';
      b.into = clip(opts.into, 40);
      break;
    case 'node_setpos':
      b.x = sanitizeExpr(opts.x) || makeLit('int', '0');
      b.y = sanitizeExpr(opts.y) || makeLit('int', '0');
      break;
    case 'node_getrot':
      b.into = clip(opts.into, 40);
      break;
    case 'node_setrot':
      b.deg = sanitizeExpr(opts.deg) || makeLit('float', '0');
      break;
    case 'node_getprop':
      b.prop = NODE_PROPS[opts.prop] ? opts.prop : 'x';
      b.into = clip(opts.into, 40);
      break;
    case 'node_setprop':
      b.prop = NODE_PROPS[opts.prop] ? opts.prop : 'x';
      b.expr = sanitizeExpr(opts.expr) || makeLit('int', '0');
      break;
  }
  if(def.container) b.children = [];
  return b;
}

export function createScript({ name, targetNodeId, withDefaults = true } = {}){
  const s = {
    id: suid('scr'),
    name: clip(name, 60).trim() || 'Script',
    targetNodeId: targetNodeId || null,
    blocks: [],
  };
  if(withDefaults){
    // every script starts with its mandatory Extend Node declaration
    s.blocks.push(createBlock('extend'));
  }
  return s;
}

// ---------- persistence sanitization ----------
// Nesting: functions/extend (depth 0) → their contents (depth 1) may include
// conditionals whose contents nest further (depth ≤ 4). Deeper structures
// are dropped safely rather than corrupting data.

const MAX_DEPTH = 4;

function sanitizeBlock(raw, depth){
  if(!raw || typeof raw !== 'object') return null;
  const def = BLOCK_DEFS[raw.type];
  if(!def) return null; // unknown future/invalid types are dropped safely
  if(depth > MAX_DEPTH) return null;
  const b = { id: String(raw.id || suid('blk')), type: raw.type };
  switch(raw.type){
    case 'func_custom':
      b.name = clip(raw.name, 40);
      b.params = clip(raw.params, 80);
      break;
    case 'var': {
      b.name = clip(raw.name, 40);
      // legacy blocks (no vtype) keep their value by inferring the type
      b.vtype = isValidVarType(raw.vtype) ? raw.vtype : inferVTypeFromValue(raw.value);
      b.value = clip(raw.value, 200);
      const ann = raw.ann && typeof raw.ann === 'object' ? raw.ann : {};
      b.ann = { see: ann.see === true, atload: ann.atload === true };
      break;
    }
    case 'connect':
      b.signal = CONNECT_SIGNALS.indexOf(raw.signal) >= 0 ? raw.signal : '';
      b.target = clip(raw.target, 60);
      break;
    case 'var_set':
      b.name = clip(raw.name, 40);
      b.expr = sanitizeExpr(raw.expr) || makeLit('string', '');
      break;
    case 'var_modify':
      b.name = clip(raw.name, 40);
      b.op = OP_ARITH.indexOf(raw.op) >= 0 ? raw.op : '+';
      b.expr = sanitizeExpr(raw.expr) || makeLit('int', '1');
      break;
    case 'if':
    case 'elif':
      b.cond = sanitizeExpr(raw.cond) || makeLit('bool', 'true');
      break;
    case 'return':
      b.expr = raw.expr ? sanitizeExpr(raw.expr) : null;
      break;
    case 'preload':
    case 'load':
      b.target = clip(raw.target, 40);
      b.ref = clip(raw.ref, 160);
      break;
    case 'node_getpos':
      b.axis = raw.axis === 'y' ? 'y' : 'x';
      b.into = clip(raw.into, 40);
      break;
    case 'node_setpos':
      b.x = sanitizeExpr(raw.x) || makeLit('int', '0');
      b.y = sanitizeExpr(raw.y) || makeLit('int', '0');
      break;
    case 'node_getrot':
      b.into = clip(raw.into, 40);
      break;
    case 'node_setrot':
      b.deg = sanitizeExpr(raw.deg) || makeLit('float', '0');
      break;
    case 'node_getprop':
      b.prop = NODE_PROPS[raw.prop] ? raw.prop : 'x';
      b.into = clip(raw.into, 40);
      break;
    case 'node_setprop':
      b.prop = NODE_PROPS[raw.prop] ? raw.prop : 'x';
      b.expr = sanitizeExpr(raw.expr) || makeLit('int', '0');
      break;
  }
  if(def.container){
    b.children = Array.isArray(raw.children)
      ? raw.children.map(c => sanitizeBlock(c, depth + 1)).filter(Boolean).slice(0, 100)
      : [];
  }
  return b;
}

export function sanitizeScripts(raw, nodes){
  if(!Array.isArray(raw)) return [];
  const nodeIds = new Set((nodes || []).map(n => n.id));
  const out = [];
  for(const s of raw.slice(0, 50)){
    if(!s || typeof s !== 'object') continue;
    out.push({
      id: String(s.id || suid('scr')),
      name: clip(s.name, 60).trim() || 'Script',
      targetNodeId: (s.targetNodeId && nodeIds.has(s.targetNodeId)) ? s.targetNodeId : null,
      blocks: Array.isArray(s.blocks)
        ? s.blocks.map(b => sanitizeBlock(b, 0)).filter(Boolean).slice(0, 300)
        : [],
    });
  }
  return out;
}

// structural helpers used by validation
function* walkTree(blocks, ancestors = []){
  for(const b of blocks){
    yield { block: b, ancestors };
    if(b.children && b.children.length) yield* walkTree(b.children, [...ancestors, b]);
  }
}

function containerChainHas(entry, type){
  return entry.ancestors.some(a => a.type === type);
}

// ---------- validation ----------
// Structural + compatibility validation. Returns [{blockId|null, message}] —
// empty = valid. `opts.assetNames` (Set of asset file names) enables missing
// asset detection. Purely editorial rules; no behavioral semantics claimed.
export function validateScript(script, project, opts = {}){
  const errors = [];
  const blocks = (script && script.blocks) || [];
  const nodes = (project && project.nodes) || [];
  const assetNames = opts.assetNames || null;

  const extCount = blocks.filter(b => b.type === 'extend').length;
  if(extCount === 0){
    errors.push({ blockId: null, message: 'Extend Node block is required at the beginning of the script.' });
  }
  if(extCount > 1){
    errors.push({ blockId: null, message: 'Only one Extend Node block is allowed.' });
  }

  const assigned = script.targetNodeId && nodes.find(n => n.id === script.targetNodeId) ? nodes.find(n => n.id === script.targetNodeId) : null;
  const ext = blocks.find(b => b.type === 'extend');
  if(script.targetNodeId && !assigned){
    errors.push({ blockId: ext ? ext.id : null, message: 'The assigned node no longer exists — reassign this script in Properties → SCRIPT DEL NODO.' });
  }
  if(!script.targetNodeId){
    errors.push({ blockId: ext ? ext.id : null, message: 'This script is not assigned to a node. Assign it in Properties → SCRIPT DEL NODO.' });
  }

  const varTypes = varTypeMap(script);
  const seenVarNames = new Set();

  blocks.forEach((b, index) => {
    if(b.type === 'extend' && index !== 0){
      errors.push({ blockId: b.id, message: 'Extend Node must be the first block.' });
    }
    if(b.type === 'func_custom'){
      if(!IDENT_RE.test(b.name || '')){
        errors.push({ blockId: b.id, message: 'Invalid function name — use letters, numbers or _, not starting with a digit.' });
      }
      const params = String(b.params || '').trim();
      if(params){
        for(const part of params.split(',')){
          const p = part.trim();
          if(p && !IDENT_RE.test(p)){
            errors.push({ blockId: b.id, message: 'Invalid parameter: "' + p + '". Parameters are comma-separated names.' });
            break;
          }
        }
      }
    }
    // content blocks must live inside a container
    if(BLOCK_DEFS[b.type] && BLOCK_DEFS[b.type].category === 'content'){
      errors.push({ blockId: b.id, message: 'Content blocks must be placed inside a function or the Extend Node declaration area.' });
    }
  });

  // tree pass: per-block rules with ancestor context
  for(const entry of walkTree(blocks)){
    const b = entry.block;
    const parent = entry.ancestors[entry.ancestors.length - 1] || null;
    const def = BLOCK_DEFS[b.type];
    if(!def) continue;

    if(def.category === 'function' && entry.ancestors.length){
      errors.push({ blockId: b.id, message: 'Function blocks cannot be nested inside other blocks.' });
    }

    // declarations area (extend) accepts variable declarations only
    if(containerChainHas(entry, 'extend') && b.type !== 'var' && b.type !== 'extend'){
      errors.push({ blockId: b.id, message: 'The Extend Node declaration area holds variable declarations only.' });
    }

    switch(b.type){
      case 'var': {
        if(!IDENT_RE.test(b.name || '')){
          errors.push({ blockId: b.id, message: 'Invalid variable name — use letters, numbers or _, not starting with a digit.' });
        } else {
          if(seenVarNames.has(b.name)){
            errors.push({ blockId: b.id, message: 'Duplicate variable name "' + b.name + '" — variable names must be unique in the script.' });
          }
          seenVarNames.add(b.name);
        }
        const vt = b.vtype || inferVarType(b.value); // legacy blocks carry no type
        const ve = validateVarValue(vt, b.value, assetNames);
        if(ve) errors.push({ blockId: b.id, message: ve });
        break;
      }
      case 'var_set': {
        const t = varTypes.get(b.name);
        if(!t){
          errors.push({ blockId: b.id, message: 'Unknown variable "' + (b.name || '…') + '" — declare it with a Variable block first.' });
        } else {
          const et = exprType(b.expr, varTypes);
          if(!assignable(et, t)){
            errors.push({ blockId: b.id, message: 'Cannot assign a ' + et + ' value to ' + t + ' variable "' + b.name + '".' });
          }
        }
        const e2 = validateExpr(b.expr, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        break;
      }
      case 'var_modify': {
        const t = varTypes.get(b.name);
        if(!t){
          errors.push({ blockId: b.id, message: 'Unknown variable "' + (b.name || '…') + '" — declare it with a Variable block first.' });
        } else if(t !== 'int' && t !== 'float'){
          errors.push({ blockId: b.id, message: 'Modify needs a numeric variable — "' + b.name + '" is ' + t + '.' });
        }
        const et = exprType(b.expr, varTypes);
        if(et !== 'unknown' && et !== 'int' && et !== 'float'){
          errors.push({ blockId: b.id, message: 'Modify needs a number — the expression is ' + et + '.' });
        }
        const e2 = validateExpr(b.expr, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        break;
      }
      case 'if':
      case 'elif': {
        const ct = exprType(b.cond, varTypes);
        if(ct !== 'bool' && ct !== 'unknown'){
          errors.push({ blockId: b.id, message: 'Condition must be true/false — this expression is ' + ct + '.' });
        }
        const e2 = validateExpr(b.cond, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        // elif/else must directly follow if/elif in the same container
        if(b.type === 'elif' && parent){
          const i = parent.children.indexOf(b);
          const prev = i > 0 ? parent.children[i - 1] : null;
          if(!prev || (prev.type !== 'if' && prev.type !== 'elif')){
            errors.push({ blockId: b.id, message: '"elif" must directly follow an if or elif block.' });
          }
        }
        break;
      }
      case 'else': {
        if(parent){
          const i = parent.children.indexOf(b);
          const prev = i > 0 ? parent.children[i - 1] : null;
          if(!prev || (prev.type !== 'if' && prev.type !== 'elif')){
            errors.push({ blockId: b.id, message: '"else" must directly follow an if or elif block.' });
          }
        } else {
          errors.push({ blockId: b.id, message: '"else" must be placed inside a function.' });
        }
        break;
      }
      case 'return': {
        if(!containerChainHas(entry, 'func_custom')){
          errors.push({ blockId: b.id, message: 'Return belongs inside a custom function (func name():), not here.' });
        }
        const e2 = validateExpr(b.expr, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        break;
      }
      case 'preload':
      case 'load': {
        if(containerChainHas(entry, 'extend')){
          errors.push({ blockId: b.id, message: (b.type === 'preload' ? 'preload()' : 'load()') + ' belongs inside a function, not the declaration area.' });
        }
        const t = varTypes.get(b.target);
        if(!t){
          errors.push({ blockId: b.id, message: 'Unknown target variable "' + (b.target || '…') + '" — declare a resource variable first.' });
        } else if(t !== 'resource'){
          errors.push({ blockId: b.id, message: 'Target must be a resource variable — "' + b.target + '" is ' + t + '.' });
        }
        if(!isResourceRef(b.ref)){
          errors.push({ blockId: b.id, message: 'Pick a project asset for this ' + (b.type === 'preload' ? 'preload()' : 'load()') + '.' });
        } else if(assetNames && !assetNames.has(b.ref.slice('res://Assets/'.length))){
          errors.push({ blockId: b.id, message: 'Missing asset: "' + b.ref.slice('res://Assets/'.length) + '" is not in the project assets.' });
        }
        break;
      }
      case 'node_getpos':
      case 'node_getrot':
      case 'node_getprop': {
        if(containerChainHas(entry, 'extend')){
          errors.push({ blockId: b.id, message: 'Node operations belong inside functions, not the declaration area.' });
        }
        const propType = b.type === 'node_getpos' ? 'int'
          : b.type === 'node_getrot' ? 'float'
          : (NODE_PROPS[b.prop] ? NODE_PROPS[b.prop].vtype : 'int');
        if(b.type === 'node_getprop' && assigned){
          const np = NODE_PROPS[b.prop];
          if(np && np.nodeTypes.indexOf(assigned.type) < 0){
            errors.push({ blockId: b.id, message: 'Property "' + b.prop + '" applies to ' + np.nodeTypes.join('/') + ' nodes — this script extends a ' + assigned.type + '.' });
          }
        }
        const t = varTypes.get(b.into);
        if(!t){
          errors.push({ blockId: b.id, message: 'Unknown target variable "' + (b.into || '…') + '" — declare it first.' });
        } else if(!assignable(propType, t)){
          errors.push({ blockId: b.id, message: 'Cannot store a ' + propType + ' value in ' + t + ' variable "' + b.into + '".' });
        }
        break;
      }
      case 'node_setpos': {
        if(containerChainHas(entry, 'extend')){
          errors.push({ blockId: b.id, message: 'Node operations belong inside functions, not the declaration area.' });
        }
        for(const [label, ex] of [['x', b.x], ['y', b.y]]){
          const et = exprType(ex, varTypes);
          if(et !== 'unknown' && et !== 'int' && et !== 'float'){
            errors.push({ blockId: b.id, message: 'Position ' + label + ' must be a number.' });
          }
          const e2 = validateExpr(ex, { vars: varTypes, assets: assetNames });
          if(e2) errors.push({ blockId: b.id, message: e2 });
        }
        break;
      }
      case 'node_setrot': {
        if(containerChainHas(entry, 'extend')){
          errors.push({ blockId: b.id, message: 'Node operations belong inside functions, not the declaration area.' });
        }
        const et = exprType(b.deg, varTypes);
        if(et !== 'unknown' && et !== 'int' && et !== 'float'){
          errors.push({ blockId: b.id, message: 'Rotation must be a number (degrees).' });
        }
        const e2 = validateExpr(b.deg, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        break;
      }
      case 'node_setprop': {
        if(containerChainHas(entry, 'extend')){
          errors.push({ blockId: b.id, message: 'Node operations belong inside functions, not the declaration area.' });
        }
        const np = NODE_PROPS[b.prop];
        if(assigned && np && np.nodeTypes.indexOf(assigned.type) < 0){
          errors.push({ blockId: b.id, message: 'Property "' + b.prop + '" applies to ' + np.nodeTypes.join('/') + ' nodes — this script extends a ' + assigned.type + '.' });
        }
        const et = exprType(b.expr, varTypes);
        if(np && et !== 'unknown' && !assignable(et, np.vtype)){
          errors.push({ blockId: b.id, message: 'Property "' + b.prop + '" expects ' + np.vtype + ' — the expression is ' + et + '.' });
        }
        const e2 = validateExpr(b.expr, { vars: varTypes, assets: assetNames });
        if(e2) errors.push({ blockId: b.id, message: e2 });
        break;
      }
      case 'connect': {
        if(b.type === 'connect'){
          if(parent && parent.type === 'extend'){
            errors.push({ blockId: b.id, message: 'Connectors belong inside functions, not the declaration area.' });
          }
          if(CONNECT_SIGNALS.indexOf(b.signal) < 0){
            errors.push({ blockId: b.id, message: 'Connection must start from "pulsar" or "alternar".' });
          } else if(assigned && !signalIsCompatible(b.signal, assigned.type)){
            errors.push({ blockId: b.id,
              message: '"' + b.signal + '" requires a ' + SIGNALS[b.signal].nodeTypes.join('/') +
                ' node — this script is assigned to a ' + assigned.type + ' node.' });
          }
          if(!String(b.target || '').trim()){
            errors.push({ blockId: b.id, message: 'Connection target is required inside the parentheses.' });
          }
        }
        break;
      }
    }
  }

  return errors;
}

export function isIdentifier(v){ return IDENT_RE.test(String(v || '')); }
