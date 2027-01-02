// apps/editor/navbar.js — top navigation bar, grouped by function:
//   1. Project navigation & saving   (Back · Save)
//   2. Workspace selection           (2D Editor / Game Preview)
//   3. Project & editor settings     (Project settings · Editor settings)
// Previous duplicates removed: exit button (Back does the same), navbar
// Play/Stop (Game Preview + the preview toolbar own playback).
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { openModal } from '../../ui/modal.js';
import { CANVAS_PRESETS } from '../../core/project.js';
import { loadSettings, updateSetting } from '../../core/settings.js';
import { openAssetBrowser } from './assetpicker.js';

const BG_CHOICES = ['#0e0e10', '#060607', '#1a1a1e', '#26262c', '#f2f2f4'];

export function buildNavbar(host, ctrl){
  const project = ctrl.project;

  // ----- group 1: project navigation & saving -----
  const backBtn = el('button', { class:'btn ghost', type:'button', title:'Back to main menu', 'aria-label':'Back to main menu',
    onclick: () => ctrl.exitToMenu() },
    el('span', { html: icon('back', 16) }),
    el('span', { class:'hide-sm', text:'Menu' })
  );
  const saveDot = el('span', { class:'dirty-dot' });
  const saveBtn = el('button', { class:'btn ghost iconbtn save-btn', type:'button', title:'Save (Ctrl+S)', 'aria-label':'Save',
    html: icon('save', 17), onclick: () => ctrl.save() }, saveDot);
  // autosave / manual save status: Saving… · Saved HH:MM · Save failed
  const saveState = el('button', { class:'btn ghost sm save-state', type:'button', title:'Save status', 'aria-label':'Save status',
    onclick: () => ctrl.save() }, el('span', { class:'save-state-txt', text:'' }));
  const fmtTime = (ts) => {
    const d = new Date(ts);
    return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
  };
  ctrl.busE.on('save:state', (s2) => {
    const txt = saveState.querySelector('.save-state-txt');
    saveState.classList.remove('bad', 'busy');
    if(s2.phase === 'saving'){ txt.textContent = 'Saving…'; saveState.classList.add('busy'); }
    else if(s2.phase === 'saved'){
      txt.textContent = 'Saved ' + (s2.at ? fmtTime(s2.at) : '');
      if(s2.error){ txt.textContent = 'Saved · folder sync issue'; saveState.classList.add('bad'); }
    }
    else if(s2.phase === 'failed'){ txt.textContent = 'Save failed'; saveState.classList.add('bad'); }
    else txt.textContent = '';
  });

  const nameSpan = el('span', { text: project.name });
  const nameBtn = el('button', { class:'name-btn', type:'button', title:'Rename project',
    onclick: () => ctrl.renameProjectFlow() }, nameSpan);

  // ----- group 2: workspace selection -----
  const seg2d = el('button', { class:'btn', type:'button', title:'2D Editor workspace',
    onclick: () => ctrl.exitPlay() },
    el('span', { html: icon('layout', 15) }), el('span', { class:'seg-label', text:'2D Editor' }));
  const segPlay = el('button', { class:'btn', type:'button', title:'Open the game preview',
    onclick: () => ctrl.enterPlay() },
    el('span', { html: icon('play', 15) }), el('span', { class:'seg-label', text:'Game Preview' }));
  const seg = el('div', { class:'seg', role:'tablist', 'aria-label':'Editor workspace' }, seg2d, segPlay);

  // ----- group 3: project & editor settings -----
  const assetsBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Assets (project resource browser)',
    'aria-label':'Assets', html: icon('image', 17), onclick: () => openAssetBrowser({ project, mode:'manage' }) });
  const projBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Project settings (canvas, background, autosave)',
    'aria-label':'Project settings', html: icon('gear', 17), onclick: openProjectSettings });
  const editBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Editor settings (grid, zoom behavior)',
    'aria-label':'Editor settings', html: icon('sliders', 17), onclick: openEditorSettings });

  function sync(){
    const playing = ctrl.mode() === 'preview';
    seg2d.classList.toggle('on', !playing);
    segPlay.classList.toggle('on', playing);
    seg2d.disabled = playing;
    segPlay.disabled = playing;
    saveBtn.disabled = playing;
    assetsBtn.disabled = playing;
    projBtn.disabled = playing;
    editBtn.disabled = playing;
    backBtn.disabled = playing;
  }
  ctrl.busE.on('mode:changed', sync);
  ctrl.busE.on('dirty:changed', (d) => saveDot.classList.toggle('on', d.dirty));
  ctrl.busE.on('proj:changed', (p) => { nameSpan.textContent = p.name; });
  sync();

  // ---------- project settings (canvas + background) ----------
  function openProjectSettings(){
    const c = project.canvas;
    let chosen = CANVAS_PRESETS.find(p => p.width === c.width && p.height === c.height) || null;
    let chosenBg = c.background;

    const errRef = el('div', { class:'form-err' });
    const autoIn = el('input', { type:'checkbox', checked: (project.settings && project.settings.autosaveEnabled !== false), 'aria-label':'Autosave enabled' });
    const wIn = el('input', { class:'input', type:'number', min:'64', max:'4096', step:'1', value: c.width, 'aria-label':'Custom canvas width' });
    const hIn = el('input', { class:'input', type:'number', min:'64', max:'4096', step:'1', value: c.height, 'aria-label':'Custom canvas height' });
    const customRow = el('div', { class:'insp-grid' },
      el('div', { class:'field' }, el('label', { class:'field-label', text:'Width' }), wIn),
      el('div', { class:'field' }, el('label', { class:'field-label', text:'Height' }), hIn));

    const rows = [];
    const radios = CANVAS_PRESETS.map(p => {
      const input = el('input', { type:'radio', name:'tde-canvas-size', checked: chosen === p, 'aria-label': p.label });
      const row = el('label', { class:'radio-row' + (chosen === p ? ' checked' : '') },
        input,
        el('span', { class:'row-main' }, el('span', { class:'row-title', text: p.label })),
        el('span', { class:'hint', text: p.width + '×' + p.height }));
      input.addEventListener('change', () => {
        if(input.checked) chosen = p;
      });
      rows.push(row);
      return row;
    });

    const customRadio = el('input', { type:'radio', name:'tde-canvas-size', checked: !chosen, 'aria-label':'Custom size' });
    const customLabel = el('label', { class:'radio-row' + (!chosen ? ' checked' : '') },
      customRadio,
      el('span', { class:'row-main' }, el('span', { class:'row-title', text:'Custom size' })),
      el('span', { class:'hint', text:'free' }));
    customRadio.addEventListener('change', () => { if(customRadio.checked) chosen = null; });
    rows.push(customLabel);
    for(const r of rows){
      r.addEventListener('click', () => {
        for(const x of rows) x.classList.remove('checked');
        r.classList.add('checked');
      });
    }
    function markCustom(){
      chosen = null;
      customRadio.checked = true;
      for(const x of rows) x.classList.remove('checked');
      customLabel.classList.add('checked');
    }
    wIn.addEventListener('input', markCustom);
    hIn.addEventListener('input', markCustom);

    const swatches = BG_CHOICES.map(bg => {
      const b = el('button', { class:'swatch' + (bg === chosenBg ? ' checked' : ''), type:'button',
        style:{ background: bg }, title: bg, 'aria-label':'Background ' + bg });
      b.addEventListener('click', () => {
        chosenBg = bg;
        for(const s2 of swatches) s2.classList.remove('checked');
        b.classList.add('checked');
      });
      return b;
    });

    openModal({
      title:'Project Settings',
      body: el('div', {},
        el('div', { class:'field' },
          el('span', { class:'field-label', text:'Canvas size' }),
          el('div', { style:{ display:'flex', flexDirection:'column', gap:'8px' } }, ...radios)),
        el('div', { class:'field', style:{ marginTop:'12px' } },
          customLabel, customRow),
        errRef,
        el('div', { class:'field', style:{ marginTop:'8px' } },
          el('span', { class:'field-label', text:'Background' }),
          el('div', { class:'swatches' }, ...swatches)),
        el('div', { class:'field', style:{ marginTop:'12px' } },
          el('span', { class:'field-label', text:'Autosave' }),
          el('div', { class:'row' },
            el('div', { class:'row-main' },
              el('div', { class:'row-title', text:'Save automatically every 5 minutes' }),
              el('div', { class:'row-desc', text:'Only when the project changed. Manual Save always stays available.' })),
            el('label', { class:'switch' }, autoIn, el('span', { class:'knob' })))),
        el('div', { class:'hint', style:{ marginTop:'10px' } },
          'The canvas is the real project resolution — the editor viewport zooms and pans independently.')
      ),
      actions: [
        { label:'Cancel', kind:'ghost' },
        { label:'Apply', kind:'primary', onClick: (close) => {
            let w, h;
            if(chosen){ w = chosen.width; h = chosen.height; }
            else {
              w = Math.round(Number(wIn.value)); h = Math.round(Number(hIn.value));
              if(!Number.isFinite(w) || !Number.isFinite(h) || w < 64 || h < 64 || w > 4096 || h > 4096){
                errRef.textContent = 'Custom size must be between 64 and 4096 pixels.';
                return;
              }
            }
            ctrl.setCanvas({ width: w, height: h, background: chosenBg });
            ctrl.setProjectSettings({ autosaveEnabled: autoIn.checked });
            close();
          } },
      ],
    });
  }

  // ---------- editor settings (viewport behavior) ----------
  function openEditorSettings(){
    const s = loadSettings();
    const grid = el('input', { type:'checkbox', checked: !!s.showGrid, 'aria-label':'Show grid' });
    const fit = el('input', { type:'checkbox', checked: !!s.fitOnOpen, 'aria-label':'Fit zoom on open' });
    openModal({
      title:'Editor Settings',
      body: el('div', { style:{ display:'flex', flexDirection:'column', gap:'10px' } },
        settingRow('Show grid', 'Dotted reference grid behind the canvas.', grid),
        settingRow('Fit zoom on open', 'Fit the canvas to the workspace when a project opens.', fit),
        el('div', { class:'hint', text:'Zoom controls, Fit and Reset live in the editing toolbar above the viewport.' })
      ),
      actions: [
        { label:'Done', kind:'primary', onClick: (close) => {
            updateSetting('showGrid', grid.checked);
            updateSetting('fitOnOpen', fit.checked);
            ctrl.busE.emit('prefs:changed', {});
            close();
          } },
      ],
    });
  }

  function settingRow(title, desc, input){
    return el('div', { class:'row' },
      el('div', { class:'row-main' },
        el('div', { class:'row-title', text: title }),
        el('div', { class:'row-desc', text: desc })),
      el('label', { class:'switch' }, input, el('span', { class:'knob' })));
  }

  host.append(backBtn, el('span', { class:'sep' }), nameBtn,
    el('span', { class:'grow' }), seg, el('span', { class:'grow' }),
    saveBtn, saveState, el('span', { class:'sep' }),
    assetsBtn, projBtn, editBtn);
}
