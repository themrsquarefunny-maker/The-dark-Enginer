// core/project.js — headless project + node data model.
// The node-type registry is the extension point for future node
// types: add an entry, and the panel/viewport/player pick it up.
// No DOM access here — pure data and validation.

export const CANVAS_PRESETS = [
  { id:'16-9',  label:'Landscape 16:9', width:1280, height:720 },
  { id:'4-3',   label:'Classic 4:3',    width:1024, height:768 },
  { id:'16-10', label:'Laptop 16:10',   width:1280, height:800 },
  { id:'1-1',   label:'Square 1:1',     width:1080, height:1080 },
  { id:'9-16',  label:'Portrait 9:16',  width:720,  height:1280 },
];

export const NODE_TYPES = {
  image: {
    id:'image',
    label:'Image',
    icon:'image',
    description:'Displays an image on the canvas. Created empty — assign the image in Properties.',
    defaults(){ return { w:320, h:180 }; },
    hasImage: true,
  },
  control: {
    id:'control',
    label:'Control',
    icon:'layout',
    description:'UI layout and container node. Organizes and contains child UI nodes; invisible in the running project.',
    defaults(){ return { w:280, h:160 }; },
    container:true,
  },
  button: {
    id:'button',
    label:'Button',
    icon:'button',
    description:'Pressable button node with text.',
    defaults(){ return { w:200, h:48, text:'Button', color:'#f2f2f4', textColor:'#0b0b0d' }; },
  },
};

export function listNodeTypes(){ return Object.values(NODE_TYPES); }

export function uid(prefix){
  return (prefix||'id') + '_' + Math.random().toString(36).slice(2,9) + Date.now().toString(36).slice(-4);
}

function clampInt(v, min, max, fallback){
  const n = Math.round(Number(v));
  if(!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function createNode(type, opts = {}){
  const t = NODE_TYPES[type];
  if(!t) throw new Error('Unknown node type: ' + type);
  const d = t.defaults();
  return {
    // preserve the persisted id when present (scripts reference node ids);
    // only brand-new nodes get a generated id
    id: (typeof opts.id === 'string' && opts.id) ? opts.id.slice(0, 40) : uid('node'),
    type,
    name: String(opts.name || t.label).slice(0,60),
    x: clampInt(opts.x == null ? 0 : opts.x, 0, 8192, 0),
    y: clampInt(opts.y == null ? 0 : opts.y, 0, 8192, 0),
    w: clampInt(opts.w == null ? d.w : opts.w, 8, 4096, d.w),
    h: clampInt(opts.h == null ? d.h : opts.h, 8, 4096, d.h),
    // UI container support: children are positioned relative to their parent
    parentId: (typeof opts.parentId === 'string' && opts.parentId) ? opts.parentId.slice(0, 40) : null,
    // minimum size (Control): the editor never lets the node shrink below it
    minW: clampInt(opts.minW == null ? (d.minW || 0) : opts.minW, 0, 4096, d.minW || 0),
    minH: clampInt(opts.minH == null ? (d.minH || 0) : opts.minH, 0, 4096, d.minH || 0),
    rot: clampRot(opts.rot),
    sx: clampNum(opts.sx == null ? 1 : opts.sx, 0.05, 20, 1, 2),
    sy: clampNum(opts.sy == null ? 1 : opts.sy, 0.05, 20, 1, 2),
    text: clip(opts.text != null ? opts.text : (d.text || ''), 60),
    // invalid/missing colors fall back to the type default
    color: pickHex(opts.color, '') || pickHex(d.color, ''),
    textColor: pickHex(opts.textColor, '') || pickHex(d.textColor, ''),
    src: typeof opts.src === 'string' ? opts.src : '',
  };
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
function pickHex(v, fallback){
  return HEX_RE.test(String(v || '')) ? v : fallback;
}

function clip(v, n){ return String(v == null ? '' : v).trim().slice(0, n); }

// rotation in degrees, kept in (-360, 360), rounded to 0.1
function clampRot(v){
  const n = Math.round(Number(v) * 10) / 10;
  if(!Number.isFinite(n)) return 0;
  return Math.max(-360, Math.min(360, n)) || 0;
}

// decimal clamp helper (scale factors etc.)
function clampNum(v, min, max, fallback, dec){
  const n = Number(v);
  if(!Number.isFinite(n)) return fallback;
  const f = Math.pow(10, dec || 0);
  const r = Math.round(Math.max(min, Math.min(max, n)) * f) / f;
  return r || fallback;
}

export function createProject({ name = 'Untitled Project', presetId = '16-9' } = {}){
  const preset = CANVAS_PRESETS.find(p => p.id === presetId) || CANVAS_PRESETS[0];
  const now = Date.now();
  return {
    id: uid('prj'),
    name: String(name).trim().slice(0,60) || 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    canvas: { width: preset.width, height: preset.height, background: '#0e0e10' },
    nodes: [],
    scripts: [],
    settings: defaultProjectSettings(),
  };
}

// Per-project settings (Alpha 0.3.8): autosave defaults to ON, every 5
// minutes. Stored with the project document; edited in Project Settings.
export function defaultProjectSettings(){
  return { autosaveEnabled: true, autosaveMinutes: 5 };
}

// Sanitizes persisted data before it reaches the app (bad files,
// partial writes, unknown future node types are dropped safely).
import { sanitizeScripts } from './scripts.js';

export function normalizeProject(raw){
  const p = (raw && typeof raw === 'object') ? raw : {};
  const now = Date.now();
  const canvas = p.canvas || {};
  const nodes = Array.isArray(p.nodes)
    ? p.nodes.filter(n => n && NODE_TYPES[n.type]).map(n => createNode(n.type, n))
    : [];
  validateParents(nodes);
  return {
    id: String(p.id || uid('prj')),
    name: String(p.name || 'Untitled Project').trim().slice(0,60) || 'Untitled Project',
    createdAt: clampInt(p.createdAt, 0, 8.64e15, now),
    updatedAt: clampInt(p.updatedAt, 0, 8.64e15, now),
    canvas: {
      width: clampInt(canvas.width, 64, 4096, 1280),
      height: clampInt(canvas.height, 64, 4096, 720),
      background: /^#[0-9a-fA-F]{6}$/.test(String(canvas.background||'')) ? canvas.background : '#0e0e10',
    },
    nodes,
    scripts: sanitizeScripts(p.scripts, nodes),
    settings: sanitizeSettings(p.settings),
  };
}

function sanitizeSettings(raw){
  const s = (raw && typeof raw === 'object') ? raw : {};
  const d = defaultProjectSettings();
  const minutes = clampInt(s.autosaveMinutes, 1, 60, d.autosaveMinutes);
  return {
    autosaveEnabled: s.autosaveEnabled !== false,
    autosaveMinutes: minutes,
  };
}

// children must reference existing, non-self, acyclic parents
function validateParents(nodes){
  const byId = new Map(nodes.map(n => [n.id, n]));
  for(const n of nodes){
    if(n.parentId && (n.parentId === n.id || !byId.has(n.parentId))) n.parentId = null;
  }
  for(const n of nodes){
    const seen = new Set();
    let cur = n;
    while(cur && cur.parentId){
      if(seen.has(cur.id)){ cur.parentId = null; break; } // break cycles
      seen.add(cur.id);
      cur = byId.get(cur.parentId);
    }
  }
}

export function cloneNodes(nodes){ return JSON.parse(JSON.stringify(nodes)); }

// ---------- hierarchy helpers ----------
// Children are positioned relative to their parent; these helpers walk the
// parent chain (cycle-safe) and derive draw order (parents before children).

export function nodeAbsOffset(n, byId){
  let ax = 0, ay = 0, cur = n, guard = 0;
  while(cur && cur.parentId && guard < 100){
    const p = byId.get(cur.parentId);
    if(!p) break;
    ax += p.x; ay += p.y;
    cur = p; guard++;
  }
  return { ax, ay };
}

export function drawOrder(nodes){
  const childrenOf = new Map();
  for(const n of nodes){
    const k = n.parentId || null;
    if(!childrenOf.has(k)) childrenOf.set(k, []);
    childrenOf.get(k).push(n);
  }
  const out = [];
  const visit = (parentId, depth) => {
    if(depth > 100) return;
    for(const n of (childrenOf.get(parentId) || [])){
      out.push(n);
      visit(n.id, depth + 1);
    }
  };
  visit(null, 0);
  // safety: include any nodes missed by pruned cycles
  for(const n of nodes) if(out.indexOf(n) < 0) out.push(n);
  return out;
}

export { validateParents };
