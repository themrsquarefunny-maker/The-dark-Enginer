// apps/router.js — screen registry and navigation.
// Each screen mounts into #app and may return {destroy()} for cleanup,
// so switching screens never leaks listeners or observers.
const registry = new Map();
let active = null;

export function register(name, mount){
  registry.set(name, mount);
}

export function currentScreen(){ return active ? active.name : null; }

export function navigate(name, params = {}){
  const mount = registry.get(name);
  if(!mount){ console.warn('Unknown screen:', name); return; }
  if(active && active.destroy){
    try{ active.destroy(); }catch(err){ console.warn(err); }
  }
  const app = document.getElementById('app');
  while(app.firstChild) app.removeChild(app.firstChild);
  const api = mount(app, params) || {};
  active = { name, destroy: api.destroy };
}
