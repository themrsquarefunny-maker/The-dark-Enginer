// core/settings.js — app-level settings (tiny, real, all wired).
import { getJSON, setJSON } from './storage.js';
import { bus } from './events.js';

const KEY = 'tde.settings.v1';
const DEFAULTS = {
  autosaveOnExit: true,   // save automatically when leaving the editor
  reducedMotion: false,   // disable UI transitions and animations
  showGrid: true,         // editor: dotted grid on the stage
  fitOnOpen: true,        // editor: fit viewport zoom when opening a project
};

let cached = null;

export function loadSettings(){
  if(cached) return { ...cached };
  const raw = getJSON(KEY, {});
  cached = {
    autosaveOnExit: raw.autosaveOnExit !== false,
    reducedMotion: raw.reducedMotion === true,
    showGrid: raw.showGrid !== false,
    fitOnOpen: raw.fitOnOpen !== false,
  };
  return { ...cached };
}

export function updateSetting(key, value){
  const s = { ...loadSettings(), [key]: value };
  cached = s;
  setJSON(KEY, s);
  bus.emit('settings:changed', { key, value });
  return { ...s };
}
