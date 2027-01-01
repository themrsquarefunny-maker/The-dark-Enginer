// apps/editor/navbar.js — Godot-inspired top navigation bar.
// Back · Save · Undo/Redo · Play · Stop · workspace selector ·
// project settings · Exit. Every control is wired to a real action.
import { el, clamp } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { openModal } from '../../ui/modal.js';
import { CANVAS_PRESETS } from '../../core/project.js';

const BG_CHOICES = ['#0e0e10', '#060607', '#1a1a1e', '#26262c', '#f2f2f4'];

export function buildNavbar(host, ctrl){
  const project = ctrl.project;

  // left: back + project name
  const backBtn = el('button', { class:'btn ghost', type:'button', title:'Back to main menu', 'aria-label':'Back to main menu',
    onclick: () => ctrl.exitToMenu() },
    el('span', { html: icon('back', 16) }),
    el('span', { class:'hide-sm', text:'Menu' })
  );
  const nameSpan = el('span', { text: project.name });
  const nameBtn = el('button', { class:'name-btn', type:'button', title:'Rename project',
    onclick: () => ctrl.renameProjectFlow() }, nameSpan);

  // right: save / undo / redo / play / stop / settings / exit
  const saveDot = el('span', { class:'dirty-dot' });
  const saveBtn = el('button', { class:'btn ghost iconbtn save-btn', type:'button', title:'Save (Ctrl+S)', 'aria-label':'Save',
    html: icon('save', 17), onclick: () => ctrl.save() }, saveDot);
  const undoBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Undo (Ctrl+Z)', 'aria-label':'Undo',
    html: icon('undo', 17), onclick: () => ctrl.undo() });
  const redoBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Redo (Ctrl+Y)', 'aria-label':'Redo',
    html: icon('redo', 17), onclick: () => ctrl.redo() });
  const playBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Play', 'aria-label':'Play',
    html: icon('play', 17), onclick: () => ctrl.enterPlay() });
  const stopBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Stop', 'aria-label':'Stop',
    html: icon('stop', 17), onclick: () => ctrl.exitPlay() });
  const setBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Project settings', 'aria-label':'Project settings',
    html: icon('gear', 17), onclick: openProjectSettings });
  const exitBtn = el('button', { class:'btn ghost iconbtn', type:'button', title:'Exit to main menu', 'aria-label':'Exit to main menu',
    html: icon('power', 17), onclick: () => ctrl.exitToMenu() });

  // center: workspace selector — only modes that actually exist
  const seg2d = el('button', { class:'btn', type:'button', onclick: () => ctrl.exitPlay() },
    el('span', { html: icon('layout', 15) }), el('span', { class:'seg-label', text:'2D Editor' }));
  const segPlay = el('button', { class:'btn', type:'button', onclick: () => ctrl.enterPlay() },
    el('span', { html: icon('play', 15) }), el('span', { class:'seg-label', text:'Game Preview' }));
  const seg = el('div', { class:'seg', role:'tablist', 'aria-label':'Editor workspace' }, seg2d, segPlay);

  let hist = { canUndo:false, canRedo:false };
  function sync(){
    const playing = ctrl.mode() === 'play';
    seg2d.classList.toggle('on', !playing);
    segPlay.classList.toggle('on', playing);
    playBtn.disabled = playing;
    stopBtn.disabled = !playing;
    saveBtn.disabled = playing;
    setBtn.disabled = playing;
    undoBtn.disabled = playing || !hist.canUndo;
    redoBtn.disabled = playing || !hist.canRedo;
  }
  ctrl.busE.on('mode:changed', sync);
  ctrl.busE.on('hist:changed', (h) => { hist = h; sync(); });
  ctrl.busE.on('dirty:changed', (d) => saveDot.classList.toggle('on', d.dirty));
  ctrl.busE.on('proj:changed', (p) => { nameSpan.textContent = p.name; });
  sync();

  function openProjectSettings(){
    const c = project.canvas;
    let chosenPreset = CANVAS_PRESETS.find(p => p.width === c.width && p.height === c.height) || null;
    let chosenBg = c.background;

    const radios = CANVAS_PRESETS.map(p => {
      const input = el('input', { type:'radio', name:'tde-canvas-size', checked: chosenPreset === p, 'aria-label': p.label });
      const row = el('label', { class:'radio-row' + (chosenPreset === p ? ' checked' : '') },
        input,
        el('span', { class:'row-main' }, el('span', { class:'row-title', text: p.label })),
        el('span', { class:'hint', text: `${p.width}×${p.height}` })
      );
      input.addEventListener('change', () => {
        if(input.checked){
          chosenPreset = p;
          radios.forEach(r => r.classList.remove('checked'));
          row.classList.add('checked');
        }
      });
      return row;
    });

    const swatches = BG_CHOICES.map(bg => {
      const b = el('button', { class:'swatch' + (bg === chosenBg ? ' checked' : ''), type:'button',
        style:{ background: bg }, title: bg, 'aria-label':'Background ' + bg });
      b.addEventListener('click', () => {
        chosenBg = bg;
        swatches.forEach(s => s.classList.remove('checked'));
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
        el('div', { class:'field', style:{ marginTop:'16px' } },
          el('span', { class:'field-label', text:'Background' }),
          el('div', { class:'swatches' }, ...swatches))
      ),
      actions: [
        { label:'Cancel', kind:'ghost' },
        { label:'Apply', kind:'primary', onClick: (close) => {
            ctrl.setCanvas({
              width: chosenPreset ? chosenPreset.width : null,
              height: chosenPreset ? chosenPreset.height : null,
              background: chosenBg,
            });
            close();
          } },
      ],
    });
  }

  host.append(backBtn, el('span', { class:'sep' }), nameBtn,
    el('span', { class:'grow' }), seg, el('span', { class:'grow' }),
    saveBtn, undoBtn, redoBtn, el('span', { class:'sep' }),
    playBtn, stopBtn, el('span', { class:'sep' }),
    setBtn, exitBtn);
}
