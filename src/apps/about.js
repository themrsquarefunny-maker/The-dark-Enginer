// apps/about.js — about screen (real, versioned information).
import { el } from '../ui/dom.js';
import { icon, logo } from '../ui/icons.js';
import { navigate } from './router.js';

export function mount(root){
  root.append(el('div', { class:'screen about' },
    el('div', { class:'about-inner' },
      el('div', { class:'menu-logo', html: logo(72) }),
      el('h1', { class:'menu-title', text:'The Dark Enginer' }),
      el('div', { class:'menu-ver', text:'Alpha 0.3.8' }),
      el('p', { text:'An experimental game engine built around a block-based Visual Scripting system, a future native scripting language, and an optimized runtime. This build is the first functional interface: main menu, project manager and the initial editor.' }),
      el('ul', { class:'about-list' },
        li('Main menu with project library, recents and search'),
        li('Storage Alpha 0.3.8 — IndexedDB projects, content-deduplicated assets, 5-minute autosave with status, optional project folder'),
        li('Visual Scripting Alpha 0.3.8 — typed variables (int/float/string/bool/resource), @see/@atload, if/elif/else, operations, preload()/load(), node property ops (editing only)'),
        li('Assets browser — import/replace/remove PNG, JPG, JPEG and WEBP resources with exact filenames'),
        li('Editor Alpha 0.3.7 — Control container nodes with parent-child hierarchy'),
        li('Visual Scripting — full-screen block library, node-typed Extend, compatibility rules (editing only; runtime in a future alpha)'),
        li('Node system — Image (assign/replace/remove images), Control and Button nodes with type-aware properties'),
        li('Visual Scripting foundation — Extend Node, func _iniciar(), custom functions, variables and pulsar/alternar connectors (editing only; runtime in a future alpha)'),
        li('Editor Alpha 0.2 — Image nodes with move, scale, rotate and navigate tools'),
        li('Game Preview with session controls, orientation and scaling modes'),
        li('Undo/redo, autosave and local project saving'),
        li('Monochrome interface designed for comfort on low-end devices')
      ),
      el('div', { class:'about-foot hint', text:'Runs entirely in your browser. No network calls, no trackers — everything stays on this device.' }),
      el('button', { class:'btn ghost', type:'button', style:{ marginTop:'16px' }, onclick: () => navigate('menu'), text:'Back to menu' })
    )
  ));

  function li(text){
    return el('li', {}, el('span', { html: icon('check', 14) }), el('span', { text }));
  }
  return { destroy(){} };
}
