// core/events.js — minimal pub/sub bus.
// Screens create their own isolated bus instances; the shared `bus`
// below is only for app-wide signals (settings, project index).
export class EventBus {
  constructor(){ this.map = new Map(); }
  on(ev, fn){
    if(!this.map.has(ev)) this.map.set(ev, new Set());
    this.map.get(ev).add(fn);
    return () => this.off(ev, fn);
  }
  off(ev, fn){ const s = this.map.get(ev); if(s) s.delete(fn); }
  emit(ev, payload){ const s = this.map.get(ev); if(s) for(const fn of [...s]) fn(payload); }
}

export const bus = new EventBus();
