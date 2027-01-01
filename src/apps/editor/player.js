// apps/editor/player.js — "Game Preview" workspace (Play mode).
// Renders the scene read-only on a black stage with a Stop control.
// Same node rendering as the editor viewport, without editing chrome.
import { el, clear } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { buildNodeEl, fitCanvas } from './viewport.js';

export function mountPlayer(host, ctrl){
  const project = ctrl.project;
  let cw = project.canvas.width;
  let ch = project.canvas.height;

  const cnv = el('div', { class:'cnv' });
  cnv.style.width = cw + 'px';
  cnv.style.height = ch + 'px';
  cnv.style.setProperty('--canvas-bg', project.canvas.background);
  const stage = el('div', { class:'vp-stage' }, cnv);
  const stop = el('button', { class:'btn ghost player-stop', type:'button', onclick: () => ctrl.exitPlay() },
    el('span', { html: icon('stop', 15) }),
    el('span', { text:'Stop' })
  );
  host.append(stage, stop);

  function renderAll(){
    clear(cnv);
    for(const n of project.nodes) cnv.append(buildNodeEl(n));
  }
  function fit(){
    if(!stage.offsetWidth || !stage.offsetHeight) return; // hidden workspace
    fitCanvas(stage, cnv, cw, ch);
  }
  function scheduleFit(){ requestAnimationFrame(fit); }
  let ro = null;
  if(window.ResizeObserver){ ro = new ResizeObserver(scheduleFit); ro.observe(stage); }
  else window.addEventListener('resize', scheduleFit); // older WebViews

  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(d.kind === 'canvas'){
      cw = project.canvas.width;
      ch = project.canvas.height;
      cnv.style.width = cw + 'px';
      cnv.style.height = ch + 'px';
      cnv.style.setProperty('--canvas-bg', project.canvas.background);
    }
    renderAll();
    requestAnimationFrame(fit);
  });
  const offMode = ctrl.busE.on('mode:changed', (m) => { if(m.mode === 'play') requestAnimationFrame(fit); });

  renderAll();

  return {
    destroy(){
      if(ro) ro.disconnect(); else window.removeEventListener('resize', scheduleFit);
      offNp(); offMode();
    }
  };
}
