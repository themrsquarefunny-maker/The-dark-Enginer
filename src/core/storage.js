// core/storage.js — the single owner of persisted state.
// localStorage-backed with an in-memory fallback for contexts where
// storage is blocked (e.g. sandboxed previews). Throws {code:'quota'}
// when a write fails so callers can show honest feedback.

import { bus } from './events.js';
import { normalizeProject, uid } from './project.js';

const INDEX_KEY = 'tde.index.v1';
const PROJ_PREFIX = 'tde.project.v1.';

const memMap = new Map();

export const storageAvailable = (() => {
  try{
    const k = 'tde.__probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  }catch(err){ return false; }
})();

function getJSON(key, fallback){
  try{
    if(!storageAvailable){
      const v = memMap.get(key);
      return v === undefined ? fallback : v;
    }
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  }catch(err){ return fallback; }
}

function setJSON(key, val){
  if(!storageAvailable){ memMap.set(key, val); return true; }
  try{ localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch(err){ return false; }
}

function removeKey(key){
  if(storageAvailable){ try{ localStorage.removeItem(key); }catch(err){} }
  else memMap.delete(key);
}

// ---------- low-level (used by settings.js) ----------
export { getJSON, setJSON };

// ---------- project index ----------
export function getIndex(){ return getJSON(INDEX_KEY, []); }

function setIndex(list){ setJSON(INDEX_KEY, list); bus.emit('projects:changed', {}); }

// ---------- project CRUD ----------
export function loadProject(id){
  if(!id) return null;
  const raw = getJSON(PROJ_PREFIX + id, null);
  return raw ? normalizeProject(raw) : null;
}

export function saveProject(project, thumbnail = null){
  const data = JSON.parse(JSON.stringify(project));
  data.updatedAt = Date.now();
  if(!setJSON(PROJ_PREFIX + project.id, data)){
    const err = new Error('storage full');
    err.code = 'quota';
    throw err;
  }
  const idx = getIndex();
  const i = idx.findIndex(e => e.id === project.id);
  const prev = i >= 0 ? idx[i] : null;
  const entry = {
    id: project.id,
    name: data.name,
    updatedAt: data.updatedAt,
    createdAt: data.createdAt,
    nodeCount: Array.isArray(data.nodes) ? data.nodes.length : 0,
    thumbnail: thumbnail || (prev ? prev.thumbnail : null),
  };
  if(i >= 0) idx[i] = entry; else idx.push(entry);
  if(!setJSON(INDEX_KEY, idx)){
    const err = new Error('storage full');
    err.code = 'quota';
    throw err;
  }
  bus.emit('projects:changed', {});
}

export function deleteProject(id){
  removeKey(PROJ_PREFIX + id);
  setIndex(getIndex().filter(e => e.id !== id));
}

export function duplicateProject(id){
  const src = loadProject(id);
  if(!src) return null;
  const now = Date.now();
  // remap node ids AND script associations so duplicated projects never
  // carry dangling script→node references
  const idMap = new Map();
  const nodes = src.nodes.map(n => {
    const newId = uid('node');
    idMap.set(n.id, newId);
    return { ...n, id: newId };
  });
  // remap hierarchy parents too (same reason as scripts: never dangle)
  for(const n of nodes){
    if(n.parentId) n.parentId = idMap.get(n.parentId) || null;
  }
  const scripts = (src.scripts || []).map(s => ({
    ...s,
    targetNodeId: idMap.get(s.targetNodeId) || null,
  }));
  const copy = {
    ...src,
    id: uid('prj'),
    name: (src.name + ' Copy').slice(0,60),
    createdAt: now,
    updatedAt: now,
    nodes,
    scripts,
  };
  const prevEntry = getIndex().find(e => e.id === id);
  const thumb = (prevEntry && prevEntry.thumbnail) || null;
  saveProject(copy, thumb);
  return copy;
}

export function renameProject(id, name){
  const p = loadProject(id);
  if(!p) return null;
  p.name = String(name || '').trim().slice(0,60) || p.name;
  saveProject(p);
  return p;
}

export function touchOpened(id){
  const idx = getIndex();
  const e = idx.find(x => x.id === id);
  if(!e) return;
  e.lastOpenedAt = Date.now();
  setJSON(INDEX_KEY, idx);
}

// ---------- maintenance ----------
export function storageUsage(){
  if(!storageAvailable) return null;
  let bytes = 0;
  try{
    for(let i = 0; i < localStorage.length; i++){
      const k = localStorage.key(i);
      if(!k || !k.startsWith('tde.')) continue;
      bytes += (k.length + (localStorage.getItem(k) || '').length) * 2; // UTF-16
    }
  }catch(err){ return null; }
  return bytes;
}

export function clearAllProjects(){
  for(const e of getIndex()) removeKey(PROJ_PREFIX + e.id);
  setIndex([]);
}
