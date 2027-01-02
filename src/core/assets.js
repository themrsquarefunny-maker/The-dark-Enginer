// core/assets.js — project asset system (Alpha 0.3.8).
// Assets are real binary resources stored once in IndexedDB (content-
// addressed by SHA-256 in the shared `blobs` store — identical files are
// never duplicated). Projects reference them by stable path strings of the
// form `res://Assets/<exact filename with extension>`, resolved relative to
// the project's asset directory. Nothing here executes game behavior; this
// is editing-time resource management plus object-URL resolution for render.
//
// Honest boundaries: this is browser storage, not a native filesystem.

import { uid } from './project.js';
import { listProjectAssets, putAsset, findAssetByName, getBlob, getBytes, hashBytes } from './storage.js';

const REF_PREFIX = 'res://Assets/';

export function makeRef(name){ return REF_PREFIX + name; }
export function refName(ref){
  return (typeof ref === 'string' && ref.startsWith(REF_PREFIX)) ? ref.slice(REF_PREFIX.length) : '';
}
export function isRef(v){ return typeof v === 'string' && v.startsWith(REF_PREFIX) && refName(v).length > 0; }

const SUPPORTED = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const ACCEPT_ATTR = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';

function extFromName(name){
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

function mimeFromName(name){
  const e = extFromName(name);
  if(e === 'jpg' || e === 'jpeg') return 'image/jpeg';
  if(e === 'webp') return 'image/webp';
  return 'image/png';
}

// Ensure a unique filename within the project: `a.png` conflicts → `a-2.png`.
async function uniqueName(projectId, wanted){
  let base = String(wanted || 'asset').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'asset';
  const ext = extFromName(base);
  if(ext) base = base.slice(0, base.length - ext.length - 1);
  let candidate = ext ? base + '.' + ext : base;
  let n = 2;
  while(await findAssetByName(projectId, candidate)){
    candidate = base + '-' + n + (ext ? '.' + ext : '');
    n++;
    if(n > 999) return candidate + '-' + uid('x');
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// Blob URL cache — editor/preview render through object URLs. One URL per
// (projectId, ref); populated lazily and reused everywhere.
// ---------------------------------------------------------------------------

const urlCache = new Map(); // `${projectId}|${ref}` -> { url, state: 'ok'|'missing' }

export async function resolveAssetUrl(projectId, ref){
  const key = projectId + '|' + ref;
  const hit = urlCache.get(key);
  if(hit) return hit.url;
  const name = refName(ref);
  if(!name) return null;
  const asset = await findAssetByName(projectId, name);
  if(!asset){ urlCache.set(key, { url: null, state: 'missing' }); return null; }
  const blob = await getBlob(asset.hash);
  if(!blob){ urlCache.set(key, { url: null, state: 'missing' }); return null; }
  const url = URL.createObjectURL(blob);
  urlCache.set(key, { url, state: 'ok' });
  return url;
}

export function cachedAssetUrl(projectId, ref){
  const hit = urlCache.get(projectId + '|' + ref);
  return hit ? hit.url : null;
}

export function assetIsMissing(projectId, ref){
  const hit = urlCache.get(projectId + '|' + ref);
  return !!hit && hit.state === 'missing';
}

export function invalidateAssetUrls(projectId, ref){
  if(ref == null){ for(const k of [...urlCache.keys()]) if(!projectId || k.startsWith(projectId + '|')) urlCache.delete(k); }
  else urlCache.delete(projectId + '|' + ref);
}

// An <img> whose src resolves through the asset system. Renders nothing
// until the URL resolves (avoids broken-image flashes); resolves `missing`
// assets to an empty image so the editor shows the placeholder instead.
export function assetImgEl(projectId, ref, attrs = {}){
  const img = document.createElement('img');
  img.alt = attrs.alt || '';
  img.decoding = 'async';
  img.draggable = false;
  if(attrs.className) img.className = attrs.className;
  const cached = cachedAssetUrl(projectId, ref);
  if(cached){ img.src = cached; }
  else if(ref){
    resolveAssetUrl(projectId, ref).then((url) => {
      if(url && img.isConnected) img.src = url;
    }).catch(() => {});
  }
  return img;
}

// ---------------------------------------------------------------------------
// Import pipeline
// ---------------------------------------------------------------------------

const LONG_EDGE = 1024; // same downscale policy as 0.3.5, now blob-based

function readFileBytes(file){
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('read-failed'));
    fr.onload = () => resolve(new Uint8Array(fr.result));
    fr.readAsArrayBuffer(file);
  });
}

function decodeImage(blobOrUrl){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('decode-failed'));
    img.onload = () => resolve(img);
    img.src = blobOrUrl;
  });
}

function canvasToBlob(canvas, mime, quality){
  return new Promise((resolve, reject) => {
    try{
      canvas.toBlob((b) => {
        if(b) resolve(b); else reject(new Error('encode-failed'));
      }, mime, quality);
    }catch(err){ reject(err); }
  });
}

// Import one image file into the project's assets.
// Returns { asset, ref }. Deduplicates by content: re-importing identical
// bytes creates NO new binary copy (the blob store is shared by hash).
export async function importImageFile(projectId, file){
  const mime = (file.type || '').toLowerCase();
  if(!SUPPORTED[mime]){
    const err = new Error('unsupported-format');
    err.code = 'unsupported-format';
    throw err;
  }
  let bytes = await readFileBytes(file);
  let outMime = mime;
  let w = 0, h = 0;

  // downscale oversized images so editor memory stays sane on phones
  try{
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    // decode probe is best-effort: environments without real image decoding
    // (jsdom tests, blocked blob URLs) must never hang the import
    const img = await Promise.race([
      decodeImage(blobUrl),
      new Promise((r) => setTimeout(() => r(null), 1500)),
    ]).catch(() => null);
    if(img){ w = img.naturalWidth || 1; h = img.naturalHeight || 1; }
    const needsScale = img && (w > LONG_EDGE || h > LONG_EDGE || bytes.length > 1400000);
    if(needsScale){
      const s = Math.min(1, LONG_EDGE / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      const g = c.getContext('2d');
      if(g){
        g.drawImage(img, 0, 0, c.width, c.height);
        outMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
        const blob2 = await canvasToBlob(c, outMime, outMime === 'image/jpeg' ? 0.85 : undefined);
        bytes = new Uint8Array(await blob2.arrayBuffer());
        w = c.width; h = c.height;
      }
    }
    try{ URL.revokeObjectURL(blobUrl); }catch(err2){ /* noop */ }
  }catch(err){ w = 0; h = 0; /* dimension probe is best-effort */ }

  const hash = await hashBytes(bytes);
  const blob = new Blob([bytes], { type: outMime });
  const ext = SUPPORTED[outMime];
  const name = await uniqueName(projectId, (file.name || ('asset.' + ext)));
  const asset = {
    id: uid('asst'),
    projectId,
    name,
    ext,
    mime: outMime,
    size: bytes.length,
    w: w || null,
    h: h || null,
    hash,
    createdAt: Date.now(),
    origin: 'import',
  };
  await putAsset(asset, blob);
  return { asset, ref: makeRef(name) };
}

// Replace an asset's content in place: the SAME asset id/name keeps all
// existing references valid; only the underlying bytes/hash change. The old
// blob is dropped only when no other asset references its content hash.
export async function replaceAsset(projectId, assetId, file){
  const assets = await listProjectAssets(projectId);
  const target = assets.find(a => a.id === assetId);
  if(!target) return { ok:false, reason:'Asset not found.' };
  const res = await importImageFile(projectId, file); // deduped + downscaled
  const { deleteAsset } = await import('./storage.js');
  // if the new content already exists as another asset, reuse it: drop the
  // target and let references migrate to the existing name? No — references
  // use the target NAME, so instead point the target's blob at the existing
  // content and remove the just-created duplicate row.
  const duplicate = (res.asset.hash === target.hash) ? null
    : assets.find(a => a.hash === res.asset.hash && a.id !== assetId && a.id !== res.asset.id);
  if(duplicate){
    target.hash = duplicate.hash;
    target.mime = duplicate.mime;
    target.ext = duplicate.ext;
    target.size = duplicate.size;
    target.w = duplicate.w; target.h = duplicate.h;
    // normalize extension in name only when the mime family changed
    const { putAsset } = await import('./storage.js');
    await putAsset(target, await getBytes(target.hash));
    await deleteAsset(res.asset.id); // remove the duplicate row we just made
  } else {
    target.hash = res.asset.hash;
    target.mime = res.asset.mime;
    target.ext = res.asset.ext;
    target.size = res.asset.size;
    target.w = res.asset.w; target.h = res.asset.h;
    await putAsset(target, await getBytes(target.hash));
    if(res.asset.id !== target.id) await deleteAsset(res.asset.id);
  }
  invalidateAssetUrls(projectId, makeRef(target.name));
  return { ok:true, asset: target, ref: makeRef(target.name) };
}

// ---------------------------------------------------------------------------
// Usage scan + removal + missing detection
// ---------------------------------------------------------------------------

// Collect every asset reference held by a project: image nodes, resource
// variables (initial values), preload()/load() blocks. Returns Map ref -> count.
export function scanProjectRefs(project){
  const counts = new Map();
  const bump = (ref) => {
    if(!isRef(ref)) return;
    counts.set(ref, (counts.get(ref) || 0) + 1);
  };
  for(const n of (project.nodes || [])){
    if(n.type === 'image') bump(n.src);
  }
  for(const s of (project.scripts || [])){
    for(const b of iterBlocks(s.blocks || [])){
      if(b.type === 'var' && b.vtype === 'resource') bump(b.value);
      if(b.type === 'preload' || b.type === 'load') bump(b.ref);
    }
  }
  return counts;
}

function* iterBlocks(blocks){
  for(const b of blocks){
    yield b;
    if(b.children && b.children.length) yield* iterBlocks(b.children);
  }
}

// Refs that point at files which do not exist in the project's assets.
export async function missingRefs(project){
  const assets = await listProjectAssets(project.id);
  const known = new Set(assets.map(a => a.name));
  const missing = [];
  for(const ref of scanProjectRefs(project).keys()){
    if(!known.has(refName(ref))) missing.push(ref);
  }
  return missing;
}

// Remove an asset after verifying it is truly unused in THIS project.
// Returns {ok} or {ok:false, reason}. Never called automatically.
export async function removeUnusedAsset(project, assetId){
  const assets = await listProjectAssets(project.id);
  const asset = assets.find(a => a.id === assetId);
  if(!asset) return { ok: false, reason: 'Asset not found.' };
  const ref = makeRef(asset.name);
  const used = scanProjectRefs(project).get(ref) || 0;
  if(used > 0){
    return { ok: false, reason: 'In use by ' + used + (used === 1 ? ' reference' : ' references') + ' — remove those first.' };
  }
  const { deleteAsset } = await import('./storage.js');
  await deleteAsset(assetId);
  invalidateAssetUrls(project.id, ref);
  return { ok: true };
}
