// core/scripts.js — Visual Scripting data model (EDITING ONLY).
// Scripts and blocks are pure data for the visual editor. Nothing in this
// module executes behavior; runtime support is future work and must never
// be implied. Imports nothing from project.js to stay cycle-free.
//
// Alpha 0.3.5: block compatibility system. Every block declares its
// category, allowed placement and supported node types; connectors declare
// per-signal node compatibility. Extend Node has NO editable selector —
// its declaration reflects the type of the node the script is assigned to
// (assignment lives in Properties → SCRIPT DEL NODO).

export const SIGNALS = {
  pulsar:   { nodeTypes: ['button'],         hint: 'button press' },
  alternar: { nodeTypes: ['button', 'control'], hint: 'toggled state' },
};
export const CONNECT_SIGNALS = Object.keys(SIGNALS);

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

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
    description: 'Custom function declaration — func name(parameters):',
  },
  var: {
    id: 'var',
    category: 'content',
    label: 'Variable',
    container: false,
    nodeTypes: ['image', 'control', 'button'],
    description: 'Variable declaration with an initial value.',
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

let seq = 0;
function suid(prefix){
  seq = (seq + 1) % 10000;
  return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4) + seq;
}

function clip(v, n){ return String(v == null ? '' : v).slice(0, n); }

export function createBlock(type, opts = {}){
  const def = BLOCK_DEFS[type];
  if(!def) throw new Error('Unknown block type: ' + type);
  const b = { id: suid('blk'), type };
  if(type === 'func_custom'){
    b.name = clip(opts.name, 40);
    b.params = clip(opts.params, 80);
  } else if(type === 'var'){
    b.name = clip(opts.name, 40);
    b.value = clip(opts.value, 100);
  } else if(type === 'connect'){
    b.signal = CONNECT_SIGNALS.indexOf(opts.signal) >= 0 ? opts.signal : '';
    b.target = clip(opts.target, 60);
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

function sanitizeBlock(raw, depth){
  if(!raw || typeof raw !== 'object') return null;
  const def = BLOCK_DEFS[raw.type];
  if(!def) return null; // unknown future/invalid types are dropped safely
  if(depth > 1) return null; // containers never nest deeper than 1
  const b = { id: String(raw.id || suid('blk')), type: raw.type };
  if(raw.type === 'func_custom'){
    b.name = clip(raw.name, 40);
    b.params = clip(raw.params, 80);
  } else if(raw.type === 'var'){
    b.name = clip(raw.name, 40);
    b.value = clip(raw.value, 100);
  } else if(raw.type === 'connect'){
    b.signal = CONNECT_SIGNALS.indexOf(raw.signal) >= 0 ? raw.signal : '';
    b.target = clip(raw.target, 60);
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

// Structural + compatibility validation.
// Returns [{blockId|null, message}] — empty = valid.
// Purely editorial rules; no behavioral semantics are claimed.
export function validateScript(script, project){
  const errors = [];
  const blocks = (script && script.blocks) || [];
  const nodes = (project && project.nodes) || [];
  const nodeIds = new Set(nodes.map(n => n.id));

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
    (b.children || []).forEach((c) => {
      const cdef = BLOCK_DEFS[c.type];
      if(!cdef) return;
      if(cdef.category === 'function'){
        errors.push({ blockId: c.id, message: 'Function blocks cannot be nested inside other blocks.' });
      }
      if(c.type === 'var' && !IDENT_RE.test(c.name || '')){
        errors.push({ blockId: c.id, message: 'Invalid variable name — use letters, numbers or _, not starting with a digit.' });
      }
      if(c.type === 'connect'){
        if(b.type === 'extend'){
          errors.push({ blockId: c.id, message: 'Connectors belong inside functions, not the declaration area.' });
        }
        if(CONNECT_SIGNALS.indexOf(c.signal) < 0){
          errors.push({ blockId: c.id, message: 'Connection must start from "pulsar" or "alternar".' });
        } else if(assigned && !signalIsCompatible(c.signal, assigned.type)){
          errors.push({ blockId: c.id,
            message: '"' + c.signal + '" requires a ' + SIGNALS[c.signal].nodeTypes.join('/') +
              ' node — this script is assigned to a ' + assigned.type + ' node.' });
        }
        if(!String(c.target || '').trim()){
          errors.push({ blockId: c.id, message: 'Connection target is required inside the parentheses.' });
        }
      }
    });
  });

  return errors;
}

export function isIdentifier(v){ return IDENT_RE.test(String(v || '')); }
