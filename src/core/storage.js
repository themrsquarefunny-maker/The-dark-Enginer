// core/storage.js — the single owner of persisted state (Alpha 0.3.8).
//
// STORAGE ARCHITECTURE
// The 0.3.7-and-earlier format stored each whole project (nodes + scripts +
// base64 images) as one JSON blob in localStorage. That is the real cause of
// the old "Storage is full" error: localStorage caps at ~5 MB, a single
// imported image can consume most of it as base64, and every save
// re-serialized the entire project. It was never the device running out of
// physical storage.
//
// The new architecture uses IndexedDB (large quota, structured writes) with
// logically separated object stores:
//   meta     — project metadata + thumbnails (the project index)
//   projects — project documents: canvas, settings, nodes (no scripts, no image data)
//   scripts  — visual scripts, one document per project
//   assets   — asset records per project (name/ext/mime/size/hash; NO binary)
//   blobs    — content-addressed binary store (SHA-256). Identical resources
//              are stored exactly once, shared across projects.
//   kv       — internal markers (migration flag, folder handle)
//
// localStorage remains only for tiny app settings. Legacy data is MIGRATED,
// never deleted: the original localStorage keys are left untouched so the
// migration stays reversible. Nothing in this module ever deletes projects
// or assets automatically.
//
// All APIs are async. A memory backend keeps the app working (session-only,
// honestly reported) where IndexedDB is unavailable, e.g. sandboxed previews.

import { bus } from './events.js';
import { normalizeProject, uid } from './project.js';
import { sanitizeScripts } from './scripts.js';

const DB_NAME = 'tde-engine';
const DB_VERSION = 1;
const LS_INDEX_KEY = 'tde.index.v1';     // legacy — read for migration, never written
const LS_PROJ_PREFIX = 'tde.project.v1.'; // legacy — read for migration, never written
const MIGRATION_KEY = 'migrated.v2';

// ---------------------------------------------------------------------------
// Backends
// ---------------------------------------------------------------------------

export const backendName = (() => {
  try{ return (typeof indexedDB !== 'undefined' && indexedDB) ? 'indexeddb' : 'memory'; }
  catch(err){ return 'memory'; }
})();

// Promise wrapper over IndexedDB. Rejects honestly on errors so callers can
// surface them; a failed write never partially overwrites (single transaction).
function withStore(mode, stores, fn){
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    const res = fn(tx);
    if(res && typeof res.then === 'function'){ res.then(r => { result = r; }); }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('indexeddb transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexeddb transaction aborted'));
  }));
}

let dbPromise = null;
function openDb(){
  if(backendName !== 'indexeddb') return Promise.reject(new Error('indexeddb unavailable'));
  if(dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if(!db.objectStoreNames.contains('meta')){
        const s = db.createObjectStore('meta', { keyPath:'id' }); s.createIndex('updatedAt','updatedAt');
      }
      if(!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath:'id' });
      if(!db.objectStoreNames.contains('scripts')) db.createObjectStore('scripts', { keyPath:'projectId' });
      if(!db.objectStoreNames.contains('assets')){
        const s = db.createObjectStore('assets', { keyPath:'id' });
        s.createIndex('projectId','projectId'); s.createIndex('hash','hash');
      }
      if(!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath:'hash' });
      if(!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath:'k' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('indexeddb open failed')); };
    req.onblocked = () => { dbPromise = null; reject(new Error('indexeddb blocked by another open version')); };
  });
  return dbPromise;
}

function reqAsPromise(req){
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexeddb request failed'));
  });
}

// Memory fallback — session-only. Same call signatures as the IDB backend.
const mem = { meta:new Map(), projects:new Map(), scripts:new Map(), assets:new Map(), blobs:new Map(), kv:new Map() };

function memAll(store){ return [...mem[store].values()]; }

// ---------------------------------------------------------------------------
// Tiny settings still live in localStorage (they are a few bytes).
// Kept for settings.js; honest in-memory fallback when storage is blocked.
// ---------------------------------------------------------------------------

const memLS = new Map();
export const localStorageAvailable = (() => {
  try{
    const k = 'tde.__probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  }catch(err){ return false; }
})();

export function getJSON(key, fallback){
  try{
    if(!localStorageAvailable){
      const v = memLS.get(key);
      return v === undefined ? fallback : v;
    }
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  }catch(err){ return fallback; }
}

export function setJSON(key, val){
  if(!localStorageAvailable){ memLS.set(key, val); return true; }
  try{ localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch(err){ return false; }
}

// ---------------------------------------------------------------------------
// Init + migration (runs once; legacy data is preserved, never deleted)
// ---------------------------------------------------------------------------

let initPromise = null;
export function initStorage(){
  if(initPromise) return initPromise;
  initPromise = (async () => {
    if(backendName !== 'indexeddb'){ bus.emit('storage:ready', {}); return; }
    try{
      const done = await kvGet(MIGRATION_KEY);
      if(!done) await migrateLegacy();
    }catch(err){
      console.warn('[storage] init failed — legacy data left untouched:', err);
    }
    bus.emit('storage:ready', {});
  })();
  return initPromise;
}

async function kvGet(k){
  return withStore('readonly', ['kv'], (tx) => reqAsPromise(tx.objectStore('kv').get(k)));
}
async function kvPut(k, v){
  return withStore('readwrite', ['kv'], (tx) => reqAsPromise(tx.objectStore('kv').put({ k, v })));
}

// sha-256 hex of a byte array; small FNV fallback when WebCrypto is missing.
export async function hashBytes(bytes){
  try{
    const subtle = (globalThis.crypto && globalThis.crypto.subtle)
      ? globalThis.crypto.subtle
      : (typeof crypto !== 'undefined' && crypto && crypto.subtle) ? crypto.subtle : null;
    if(subtle){
      const buf = await subtle.digest('SHA-256', bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
  }catch(err){ /* fall through */ }
  let h = 0x811c9dc5;
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for(let i = 0; i < u8.length; i++){ h ^= u8[i]; h = (h * 0x01000193) >>> 0; }
  return 'fnv_' + h.toString(16) + '_' + u8.length.toString(16);
}

function lsJSON(key){
  try{
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }catch(err){ return null; }
}

function guessExt(mime){
  if(!mime) return 'png';
  if(mime.includes('jpeg')) return 'jpg';
  if(mime.includes('webp')) return 'webp';
  return 'png';
}

// Decode a data: URL into {bytes, mime}. Uses fetch (supports data: URLs);
// falls back to atob parsing when fetch is unavailable.
async function dataUrlToBytes(dataUrl){
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUrl);
  const mime = (m && m[1]) || 'image/png';
  const isB64 = !!(m && m[2]);
  const payload = m ? m[3] : '';
  if(typeof fetch === 'function'){
    try{
      const blob = await (await fetch(dataUrl)).blob();
      const buf = new Uint8Array(await blob.arrayBuffer());
      if(buf.length) return { bytes: buf, mime: blob.type || mime };
    }catch(err){ /* fall through */ }
  }
  if(isB64){
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, mime };
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mime };
}

async function migrateLegacy(){
  const index = lsJSON(LS_INDEX_KEY) || [];
  if(!Array.isArray(index) || !index.length){
    await kvPut(MIGRATION_KEY, { at: Date.now(), projects: 0 });
    return;
  }
  let migrated = 0;
  for(const entry of index){
    if(!entry || !entry.id) continue;
    const raw = lsJSON(LS_PROJ_PREFIX + entry.id);
    if(!raw) continue;
    try{
      const project = normalizeProject(raw);
      const scripts = sanitizeScripts(raw.scripts || [], project.nodes);
      const assets = [];
      // extract embedded images into the shared, deduplicated blob store
      let imgSeq = 0;
      for(const n of project.nodes){
        if(n.type === 'image' && typeof n.src === 'string' && n.src.startsWith('data:')){
          imgSeq++;
          const { bytes, mime } = await dataUrlToBytes(n.src);
          const hash = await hashBytes(bytes);
          await withStore('readwrite', ['blobs'], (tx) =>
            reqAsPromise(tx.objectStore('blobs').put({ hash, mime, bytes })));
          const name = 'imagen-' + imgSeq + '.' + guessExt(mime);
          const asset = {
            id: uid('asst'), projectId: project.id, name, ext: guessExt(mime), mime,
            size: bytes.length, w: null, h: null, hash, createdAt: Date.now(), origin: 'migration',
          };
          await withStore('readwrite', ['assets'], (tx) => reqAsPromise(tx.objectStore('assets').put(asset)));
          assets.push(asset);
          n.src = 'res://Assets/' + name;
        } else if(n.type === 'image' && typeof n.src === 'string' && !n.src.startsWith('res://')){
          n.src = ''; // foreign/invalid reference — drop the broken value
        }
      }
      const now = Date.now();
      const meta = {
        id: project.id,
        name: project.name,
        createdAt: project.createdAt || now,
        updatedAt: entry.updatedAt || project.updatedAt || now,
        lastOpenedAt: entry.lastOpenedAt || null,
        nodeCount: project.nodes.length,
        thumbnail: entry.thumbnail || null,
      };
      await withStore('readwrite', ['projects', 'scripts', 'meta'], (tx) => {
        tx.objectStore('projects').put({
          id: project.id,
          name: project.name,
          createdAt: meta.createdAt,
          updatedAt: meta.updatedAt,
          settings: project.settings,
          canvas: project.canvas,
          nodes: project.nodes,
        });
        tx.objectStore('scripts').put({ projectId: project.id, scripts });
        tx.objectStore('meta').put(meta);
      });
      migrated++;
    }catch(err){
      console.warn('[storage] migration skipped a project (original preserved):', entry && entry.name, err);
    }
  }
  await kvPut(MIGRATION_KEY, { at: now2(), projects: migrated });
}
function now2(){ return Date.now(); }

// ---------------------------------------------------------------------------
// Project index / metadata
// ---------------------------------------------------------------------------

export async function listProjects(){
  if(backendName !== 'indexeddb') return memAll('meta');
  try{
    return await withStore('readonly', ['meta'], (tx) => reqAsPromise(tx.objectStore('meta').getAll()));
  }catch(err){ return []; }
}

async function getMeta(id){
  if(backendName !== 'indexeddb') return mem.meta.get(id) || null;
  return withStore('readonly', ['meta'], (tx) => reqAsPromise(tx.objectStore('meta').get(id)));
}

export async function touchOpened(id){
  try{
    const m = await getMeta(id);
    if(!m) return;
    m.lastOpenedAt = Date.now();
    await withStore('readwrite', ['meta'], (tx) => reqAsPromise(tx.objectStore('meta').put(m)));
  }catch(err){ /* best effort */ }
}

// ---------------------------------------------------------------------------
// Project load / save
// ---------------------------------------------------------------------------

export async function loadProject(id){
  if(!id) return null;
  try{
    if(backendName !== 'indexeddb'){
      const doc = mem.projects.get(id);
      const sc = mem.scripts.get(id);
      if(!doc) return null;
      return assemble({ id, ...doc }, sc ? sc.scripts : []);
    }
    const [doc, sc] = await withStore('readonly', ['projects', 'scripts'], (tx) => Promise.all([
      reqAsPromise(tx.objectStore('projects').get(id)),
      reqAsPromise(tx.objectStore('scripts').get(id)),
    ]));
    if(!doc) return null;
    return assemble({ id, ...doc }, sc ? sc.scripts : []);
  }catch(err){
    console.warn('[storage] load failed for', id, err);
    return null;
  }
}

function assemble(doc, scripts){
  const project = normalizeProject({
    id: doc.id,
    name: (doc.name || 'Project'),
    createdAt: doc.createdAt || Date.now(),
    updatedAt: doc.updatedAt || Date.now(),
    canvas: doc.canvas,
    nodes: doc.nodes || [],
    scripts: scripts || [],
    settings: doc.settings || {},
  });
  return project;
}

// Atomic-ish save: project document, scripts and metadata commit in one
// transaction — a failure aborts the whole write and preserves the last
// valid saved version. Throws {code:'storage'} errors to callers.
export async function saveProject(project, thumbnail = null, opts = {}){
  const data = JSON.parse(JSON.stringify(project));
  data.updatedAt = Date.now();
  const scripts = data.scripts || [];
  const prev = await getMeta(data.id).catch(() => null);
  const doc = {
    id: data.id,
    name: data.name,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    settings: data.settings || {},
    canvas: data.canvas,
    nodes: data.nodes,
  };
  const meta = {
    id: data.id,
    name: data.name,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    lastOpenedAt: prev ? prev.lastOpenedAt : null,
    nodeCount: Array.isArray(data.nodes) ? data.nodes.length : 0,
    thumbnail: thumbnail || (prev ? prev.thumbnail : null),
  };
  if(backendName !== 'indexeddb'){
    mem.projects.set(data.id, doc);
    mem.scripts.set(data.id, { projectId: data.id, scripts });
    mem.meta.set(data.id, meta);
    bus.emit('projects:changed', {});
    return { updatedAt: data.updatedAt };
  }
  try{
    await withStore('readwrite', ['projects', 'scripts', 'meta'], (tx) => {
      tx.objectStore('projects').put(doc);
      tx.objectStore('scripts').put({ projectId: data.id, scripts });
      tx.objectStore('meta').put(meta);
    });
  }catch(err){
    const e = new Error('project save failed: ' + (err && err.message ? err.message : err));
    e.code = 'storage';
    throw e;
  }
  bus.emit('projects:changed', {});
  return { updatedAt: data.updatedAt };
}

export async function deleteProject(id){
  // user-confirmed deletions only, and only the working copies: the legacy
  // localStorage backup from migration is intentionally never touched.
  // Assets of this project are removed with it; blobs survive when any
  // other project still references the same content.
  const assets = await listProjectAssets(id).catch(() => []);
  if(backendName !== 'indexeddb'){
    mem.projects.delete(id); mem.scripts.delete(id); mem.meta.delete(id);
    for(const a of assets){ mem.assets.delete(a.id); }
    await gcBlobs();
    bus.emit('projects:changed', {});
    return;
  }
  try{
    // the project's asset ROWS always go with it; the shared BINARY blobs
    // survive while any other project references the same content hash
    const others = (await withStore('readonly', ['assets'], (tx) => reqAsPromise(tx.objectStore('assets').getAll())))
      .filter(a => a.projectId !== id);
    const liveHashes = new Set(others.map(a => a.hash));
    const doomedBlobs = [...new Set(assets.filter(a => !liveHashes.has(a.hash)).map(a => a.hash))];
    await withStore('readwrite', ['projects', 'scripts', 'meta', 'assets', 'blobs'], (tx) => {
      tx.objectStore('projects').delete(id);
      tx.objectStore('scripts').delete(id);
      tx.objectStore('meta').delete(id);
      for(const a of assets){ tx.objectStore('assets').delete(a.id); }
      for(const h of doomedBlobs){ tx.objectStore('blobs').delete(h); }
    });
  }catch(err){
    const e = new Error('project delete failed: ' + (err && err.message ? err.message : err));
    e.code = 'storage';
    throw e;
  }
  bus.emit('projects:changed', {});
}

// ---------------------------------------------------------------------------
// Duplicate / rename
// ---------------------------------------------------------------------------

export async function duplicateProject(id){
  const src = await loadProject(id);
  if(!src) return null;
  const now = Date.now();
  const idMap = new Map();
  const nodes = src.nodes.map(n => {
    const newId = uid('node');
    idMap.set(n.id, newId);
    return { ...n, id: newId };
  });
  for(const n of nodes){
    if(n.parentId) n.parentId = idMap.get(n.parentId) || null;
  }
  const scripts = (src.scripts || []).map(s => ({
    ...s,
    targetNodeId: idMap.get(s.targetNodeId) || null,
  }));
  const newId = uid('prj');
  const copy = {
    ...src,
    id: newId,
    name: (src.name + ' Copy').slice(0, 60),
    createdAt: now,
    updatedAt: now,
    nodes,
    scripts,
  };
  // asset rows are COPIES pointing at the same content hash — the binary
  // data itself is shared, never duplicated
  const srcAssets = await listProjectAssets(id).catch(() => []);
  const meta = await getMeta(id).catch(() => null);
  await saveProject(copy, meta ? meta.thumbnail : null);
  if(srcAssets.length){
    const rows = srcAssets.map(a => ({ ...a, id: uid('asst'), projectId: newId, createdAt: now }));
    if(backendName !== 'indexeddb'){
      for(const r of rows) mem.assets.set(r.id, r);
    } else {
      await withStore('readwrite', ['assets'], (tx) => {
        for(const r of rows) tx.objectStore('assets').put(r);
      });
    }
  }
  bus.emit('projects:changed', {});
  return copy;
}

export async function renameProject(id, name){
  const p = await loadProject(id);
  if(!p) return null;
  p.name = String(name || '').trim().slice(0, 60) || p.name;
  await saveProject(p);
  return p;
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export async function listProjectAssets(projectId){
  if(backendName !== 'indexeddb'){
    return memAll('assets').filter(a => a.projectId === projectId);
  }
  try{
    return await withStore('readonly', ['assets'], (tx) =>
      reqAsPromise(tx.objectStore('assets').index('projectId').getAll(projectId)));
  }catch(err){ return []; }
}

// `bytes` is a Uint8Array (universally structured-cloneable — safest for
// IndexedDB across WebViews); it is converted to a Blob only on read.
export async function putAsset(asset, bytes){
  if(backendName !== 'indexeddb'){
    mem.assets.set(asset.id, asset);
    mem.blobs.set(asset.hash, { hash: asset.hash, mime: asset.mime, bytes });
    return;
  }
  await withStore('readwrite', ['assets', 'blobs'], (tx) => {
    tx.objectStore('assets').put(asset);
    tx.objectStore('blobs').put({ hash: asset.hash, mime: asset.mime, bytes });
  });
}

export async function getBlob(hash){
  const bytes = await getBytes(hash);
  if(!bytes) return null;
  const mime = await getBlobMime(hash);
  return new Blob([bytes], { type: mime });
}

// Raw bytes out of the content-addressed store (mime travels with it).
export async function getBytes(hash){
  if(backendName !== 'indexeddb'){
    const b = mem.blobs.get(hash);
    return b ? b.bytes : null;
  }
  const row = await withStore('readonly', ['blobs'], (tx) => reqAsPromise(tx.objectStore('blobs').get(hash)));
  return row ? row.bytes : null;
}

async function getBlobMime(hash){
  if(backendName !== 'indexeddb'){
    const b = mem.blobs.get(hash);
    return b ? b.mime : '';
  }
  const row = await withStore('readonly', ['blobs'], (tx) => reqAsPromise(tx.objectStore('blobs').get(hash)));
  return row ? row.mime : '';
}

export async function findAssetByName(projectId, name){
  const list = await listProjectAssets(projectId);
  const q = String(name || '').toLowerCase();
  return list.find(a => a.name.toLowerCase() === q) || null;
}

export async function findAssetByHash(projectId, hash){
  const list = await listProjectAssets(projectId);
  return list.find(a => a.hash === hash) || null;
}

// Remove a specific asset (user action from the asset browser only — never
// automatic). The shared blob survives while any other asset references it.
export async function deleteAsset(assetId){
  if(backendName !== 'indexeddb'){
    const a = mem.assets.get(assetId);
    if(!a) return;
    mem.assets.delete(assetId);
    const still = memAll('assets').some(x => x.hash === a.hash);
    if(!still) mem.blobs.delete(a.hash);
    return;
  }
  const a = await withStore('readonly', ['assets'], (tx) => reqAsPromise(tx.objectStore('assets').get(assetId)));
  if(!a) return;
  const all = await withStore('readonly', ['assets'], (tx) => reqAsPromise(tx.objectStore('assets').getAll()));
  const still = all.some(x => x.hash === a.hash && x.id !== assetId);
  await withStore('readwrite', ['assets', 'blobs'], (tx) => {
    tx.objectStore('assets').delete(assetId);
    if(!still) tx.objectStore('blobs').delete(a.hash);
  });
}

async function gcBlobs(){
  // delete-project helper: drop blobs no remaining asset references.
  if(backendName !== 'indexeddb'){
    const live = new Set(memAll('assets').map(a => a.hash));
    for(const h of [...mem.blobs.keys()]) if(!live.has(h)) mem.blobs.delete(h);
    return;
  }
  const all = await withStore('readonly', ['assets'], (tx) => reqAsPromise(tx.objectStore('assets').getAll()));
  const live = new Set(all.map(a => a.hash));
  const blobs = await withStore('readonly', ['blobs'], (tx) => reqAsPromise(tx.objectStore('blobs').getAllKeys()));
  const doomed = blobs.filter(h => !live.has(h));
  if(doomed.length){
    await withStore('readwrite', ['blobs'], (tx) => { for(const h of doomed) tx.objectStore('blobs').delete(h); });
  }
}

// ---------------------------------------------------------------------------
// Storage health (for the Settings screen — honest numbers only)
// ---------------------------------------------------------------------------

export async function storageEstimate(){
  const out = { backend: backendName, usage: null, quota: null, persisted: null, legacyBytes: null };
  try{
    if(navigator.storage && navigator.storage.estimate){
      const est = await navigator.storage.estimate();
      out.usage = est.usage != null ? est.usage : null;
      out.quota = est.quota != null ? est.quota : null;
    }
    if(navigator.storage && navigator.storage.persisted){
      out.persisted = await navigator.storage.persisted();
    }
  }catch(err){ /* estimates are best-effort */ }
  if(localStorageAvailable){
    try{
      let bytes = 0;
      for(let i = 0; i < localStorage.length; i++){
        const k = localStorage.key(i);
        if(!k || !k.startsWith('tde.')) continue;
        bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
      out.legacyBytes = bytes;
    }catch(err){ /* ignore */ }
  }
  return out;
}

// Explicit, user-initiated request for persistent storage (best effort —
// browsers decide; the result is always reported honestly).
export async function requestPersistentStorage(){
  try{
    if(navigator.storage && navigator.storage.persist){
      return await navigator.storage.persist();
    }
  }catch(err){ /* ignore */ }
  return false;
}

// ---------------------------------------------------------------------------
// Optional project folder (File System Access API where supported).
// The browser database stays the working store; when a folder is chosen and
// the browser grants access, saves are mirrored there as plain files
// (project.json + Assets/). Remembered via an IndexedDB-stored handle.
// ---------------------------------------------------------------------------

export const folderSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

export async function getDirHandle(){ return kvGet('projectDir').then(r => (r ? r.v : null)).catch(() => null); }
export async function setDirHandle(handle){ return kvPut('projectDir', handle); }
export async function clearDirHandle(){ return kvPut('projectDir', null); }

async function writableFor(dirHandle, pathParts){
  let dir = dirHandle;
  for(const part of pathParts){
    dir = await dir.getDirectoryHandle(part, { create: true });
  }
  return dir;
}

async function writeTextFile(dir, name, text){
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(new Blob([text]));
  await w.close();
}
async function writeBlobFile(dir, name, blob){
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
}

const safeName = (s) => String(s || 'project').replace(/[^\w\- .]+/g, '_').slice(0, 48) || 'project';

// Mirror one project into the chosen folder. Returns {written, errors:[…]}.
// Best-effort and non-destructive: failures are reported, never thrown.
export async function mirrorProjectToFolder(project){
  const out = { written: 0, errors: [] };
  try{
    const handle = await getDirHandle();
    if(!handle) return out;
    const opts = { mode: 'readwrite' };
    if(handle.queryPermission && (await handle.queryPermission(opts)) !== 'granted'){
      if(!(handle.requestPermission && (await handle.requestPermission(opts)) === 'granted')){
        out.errors.push('Folder permission not granted — project not mirrored.');
        return out;
      }
    }
    const root = await writableFor(handle, ['TheDark Enginer', safeName(project.name)]);
    const assetsDir = await writableFor(root, ['Assets']);
    const scripts = project.scripts || [];
    const doc = {
      format: 'the-dark-enginer/project',
      alpha: '0.3.8',
      exportedAt: new Date().toISOString(),
      id: project.id,
      name: project.name,
      canvas: project.canvas,
      settings: project.settings || {},
      nodes: project.nodes,
      scripts,
    };
    await writeTextFile(root, 'project.json', JSON.stringify(doc, null, 2));
    out.written++;
    for(const n of project.nodes){
      if(n.type !== 'image' || !n.src || !n.src.startsWith('res://Assets/')) continue;
      const name = n.src.slice('res://Assets/'.length);
      const asset = await findAssetByName(project.id, name);
      if(!asset){ out.errors.push('Missing asset: ' + name); continue; }
      const blob = await getBlob(asset.hash);
      if(!blob){ out.errors.push('Missing data for: ' + name); continue; }
      await writeBlobFile(assetsDir, name, blob);
      out.written++;
    }
  }catch(err){
    out.errors.push('Folder write failed: ' + (err && err.message ? err.message : err));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export function clearAllProjects(){
  // user-invoked, explicitly confirmed elsewhere; working copies only
  if(backendName !== 'indexeddb'){
    mem.projects.clear(); mem.scripts.clear(); mem.meta.clear(); mem.assets.clear(); mem.blobs.clear();
    bus.emit('projects:changed', {});
    return Promise.resolve();
  }
  return withStore('readwrite', ['projects', 'scripts', 'meta'], (tx) => {
    tx.objectStore('projects').clear();
    tx.objectStore('scripts').clear();
    tx.objectStore('meta').clear();
  }).then(() => { bus.emit('projects:changed', {}); });
}
