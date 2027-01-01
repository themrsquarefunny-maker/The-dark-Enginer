// ui/dom.js — tiny DOM helpers shared across screens.
export function el(tag, attrs = {}, ...kids){
  const n = document.createElement(tag);
  for(const [k, v] of Object.entries(attrs)){
    if(v == null || v === false) continue;
    if(k === 'class') n.className = v;
    else if(k === 'text') n.textContent = v;
    else if(k === 'html') n.innerHTML = v;
    else if(k === 'dataset' && typeof v === 'object'){
      for(const [dk, dv] of Object.entries(v)) n.dataset[dk] = dv;
    }
    else if(k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if(k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for(const kid of flatten(kids, [])){
    if(kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
}

export function clear(node){
  while(node.firstChild) node.removeChild(node.firstChild);
}

// ES2019-safe replacement for Element.replaceChildren() / Array.flat().
export function setChildren(node, kids){
  clear(node);
  appendAll(node, kids);
}

function flatten(list, out){
  for(let i = 0; i < list.length; i++){
    const k = list[i];
    if(Array.isArray(k)) flatten(k, out);
    else out.push(k);
  }
  return out;
}

export function appendAll(node, kids){
  const flat = flatten(kids || [], []);
  for(const kid of flat){
    if(kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
}

export function clamp(n, min, max){ return Math.min(max, Math.max(min, n)); }

export function debounce(fn, ms){
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function relTime(ts){
  if(!(ts > 0)) return '—';
  const d = Date.now() - ts;
  if(d < 45e3) return 'just now';
  const m = Math.round(d / 6e4);
  if(m < 60) return m + 'm ago';
  const h = Math.round(d / 36e5);
  if(h < 36) return h + 'h ago';
  const days = Math.round(d / 864e5);
  if(days < 7) return days + 'd ago';
  return new Date(ts).toLocaleDateString(undefined, { month:'short', day:'numeric' });
}

export function fmtBytes(b){
  if(b == null) return '—';
  if(b < 1024) return b + ' B';
  if(b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(1) + ' MB';
}
