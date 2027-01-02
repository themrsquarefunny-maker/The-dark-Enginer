// apps/editor/preview.js — advanced Game Preview system.
// A dedicated preview panel, fully separate from the editor viewport:
// session clock with Play/Pause/Resume/Restart/Stop, resizable window,
// orientation display modes, fit/fill/stretch scaling and fullscreen
// (with an honest fallback where the platform lacks it). The project
// canvas resolution is preserved — only the display is scaled.
import { el, clear, clamp } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { toast } from '../../ui/toast.js';
import { openModal } from '../../ui/modal.js';
import { buildNodeEl } from './viewport.js';
import { nodeAbsOffset, drawOrder } from '../../core/project.js';

export function mountPreview(host, ctrl){
  const project = ctrl.project;
  let cw = project.canvas.width;
  let ch = project.canvas.height;

  // session state
  let session = 'stopped';   // stopped | running | paused
  let elapsed = 0;
  let lastTick = 0;
  let rafId = 0;

  // display options
  let orientation = 'auto';  // auto | landscape | portrait
  let scaling = 'fit';       // fit | fill | stretch

  // ---------- DOM ----------
  const clock = el('span', { class:'pv-clock', text:'00:00.0', 'aria-label':'Session time' });

  const runBtn = el('button', { class:'btn sm', type:'button', onclick: toggleRun });
  function syncRunBtn(){
    runBtn.textContent = '';
    if(session === 'running'){
      runBtn.append(el('span', { html: icon('pause', 15) }), el('span', { text:'Pause' }));
    } else if(session === 'paused'){
      runBtn.append(el('span', { html: icon('play', 15) }), el('span', { text:'Resume' }));
    } else {
      runBtn.append(el('span', { html: icon('play', 15) }), el('span', { text:'Play' }));
    }
  }

  const restartBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Restart session', 'aria-label':'Restart session',
    html: icon('refresh', 15), onclick: () => { elapsed = 0; setSession('running'); } });
  const stopBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Stop session', 'aria-label':'Stop session',
    html: icon('stop', 15), onclick: () => { elapsed = 0; setSession('stopped'); } });

  // orientation + scaling selectors (display-only; never alters the project)
  const orientBtns = {};
  const orientSeg = el('div', { class:'seg', role:'group', 'aria-label':'Preview orientation' },
    segBtn('auto', 'Auto', orientBtns), segBtn('landscape', 'Land.', orientBtns), segBtn('portrait', 'Port.', orientBtns));
  const scaleBtns = {};
  const scaleSeg = el('div', { class:'seg', role:'group', 'aria-label':'Preview scaling mode' },
    segBtn('fit', 'Fit', scaleBtns), segBtn('fill', 'Fill', scaleBtns), segBtn('stretch', 'Stretch', scaleBtns));
  function segBtn(id, label, map){
    const b = el('button', { class:'btn', type:'button', text: label,
      onclick: () => {
        if(map === orientBtns) orientation = id; else scaling = id;
        syncSegs(); renderAll();
      } });
    map[id] = b;
    return b;
  }
  function syncSegs(){
    for(const b of [...Object.values(orientBtns), ...Object.values(scaleBtns)]) b.classList.remove('on');
    orientBtns[orientation].classList.add('on');
    scaleBtns[scaling].classList.add('on');
  }

  // custom window size
  const sizeBtn = el('button', { class:'btn ghost sm', type:'button', title:'Custom preview window size',
    html: icon('expand', 14) + '<span>Size</span>',
    onclick: () => {
      const wIn = el('input', { class:'input', type:'number', min:'300', max:'2000', value: Math.round(win.offsetWidth), 'aria-label':'Window width' });
      const hIn = el('input', { class:'input', type:'number', min:'220', max:'2000', value: Math.round(win.offsetHeight), 'aria-label':'Window height' });
      openModal({
          title:'Preview Window Size',
          body: el('div', {},
            el('div', { class:'insp-grid' },
              el('div', { class:'field' }, el('label', { class:'field-label', text:'Width' }), wIn),
              el('div', { class:'field' }, el('label', { class:'field-label', text:'Height' }), hIn)),
            el('div', { class:'hint', style:{ marginTop:'8px' }, text:'Screen size of the preview window in pixels. Does not change the project resolution.' })),
          actions: [
            { label:'Cancel', kind:'ghost' },
            { label:'Apply', kind:'primary', onClick: (close) => {
                const w = clamp(Math.round(Number(wIn.value) || 0), 300, window.innerWidth - 24);
                const h = clamp(Math.round(Number(hIn.value) || 0), 220, window.innerHeight - 24);
                win.style.width = w + 'px';
                win.style.height = h + 'px';
                close(); renderAll();
              } },
          ],
        });
    } });

  const closeBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title:'Close preview (Esc)', 'aria-label':'Close preview',
    html: icon('close', 15), onclick: () => ctrl.exitPlay() });

  const spacer = el('span', { class:'grow' });
  const toolbar = el('div', { class:'pv-toolbar' },
    el('span', { class:'sect-label', text:'Preview' }),
    clock, el('span', { class:'sep' }),
    runBtn, restartBtn, stopBtn, el('span', { class:'sep' }),
    orientSeg, scaleSeg, sizeBtn,
    spacer,
    closeBtn);

  const cnv = el('div', { class:'cnv' });
  const rotator = el('div', { class:'pv-rotator' }, cnv);
  const stage = el('div', { class:'pv-stage' }, rotator);
  const resizeHandle = el('div', { class:'pv-resize', title:'Resize preview window' });
  const win = el('div', { class:'pv-win' }, toolbar, stage, resizeHandle);
  host.append(win);

  // fullscreen when the platform supports it; honest message when it doesn't
  const canFullscreen = !!(win.requestFullscreen || document.documentElement.requestFullscreen);
  const fsBtn = el('button', { class:'btn ghost iconbtn sm', type:'button', title: canFullscreen ? 'Fullscreen preview' : 'Fullscreen is not supported on this device',
    'aria-label':'Fullscreen preview', html: icon('maximize', 15),
    onclick: () => {
      if(!canFullscreen){ toast('Fullscreen is not supported on this device — the window can still be resized.', { kind:'warn' }); return; }
      if(document.fullscreenElement){ document.exitFullscreen().catch(() => {}); }
      else (win.requestFullscreen ? win.requestFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
    } });
  toolbar.insertBefore(fsBtn, spacer);

  // ---------- session clock ----------
  function fmt(t){
    const m = Math.floor(t / 60000);
    const s = Math.floor((t % 60000) / 1000);
    const d = Math.floor((t % 1000) / 100);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + d;
  }
  function setSession(state){
    session = state;
    if(state === 'running'){ lastTick = performance.now(); loop(); }
    else cancelAnimationFrame(rafId);
    if(state === 'stopped') clock.textContent = 'stopped';
    syncRunBtn();
  }
  function toggleRun(){
    if(session === 'running') setSession('paused');
    else setSession('running');
  }
  function loop(){
    cancelAnimationFrame(rafId);
    const tick = (now) => {
      if(session !== 'running' || ctrl.mode() !== 'preview') return;
      elapsed += now - lastTick;
      lastTick = now;
      clock.textContent = fmt(elapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  // ---------- rendering (project resolution preserved) ----------
  function renderAll(){
    clear(cnv);
    const byId = new Map(project.nodes.map(n => [n.id, n]));
    // draw order: parents before children; children positioned relative to
    // their parent (Control containers render invisible — nodeContentEl)
    for(const n of drawOrder(project.nodes)){
      cnv.append(buildNodeEl(n, { offset: nodeAbsOffset(n, byId), projectId: project.id }));
    }
    applyDisplay();
  }
  function applyDisplay(){
    cnv.style.width = cw + 'px';
    cnv.style.height = ch + 'px';
    cnv.style.setProperty('--canvas-bg', project.canvas.background);
    const r = stage.getBoundingClientRect();
    const pad = 16;
    const availW = Math.max(40, r.width - pad * 2);
    const availH = Math.max(40, r.height - pad * 2);
    const rot = (orientation === 'portrait' && cw > ch) || (orientation === 'landscape' && ch > cw);
    const dw = rot ? ch : cw;   // displayed logical size after rotation
    const dh = rot ? cw : ch;
    let k, kx, ky;
    if(scaling === 'stretch'){ kx = availW / cw; ky = availH / ch; k = 1; }
    else {
      k = (scaling === 'fill' ? Math.max(availW / dw, availH / dh) : Math.min(availW / dw, availH / dh));
      kx = ky = k;
    }
    if(rot){
      // rotate 90° about the top-left corner, then translate into view
      if(scaling === 'stretch'){
        rotator.style.transform = 'translate(' + ((availW + pad) + (ky * ch - availW) / 2 + 0) + 'px,' + (pad + (availH - kx * cw) / 2) + 'px) rotate(90deg) scale(' + kx + ',' + ky + ')';
      } else {
        rotator.style.transform = 'translate(' + (pad + (availW + k * ch) / 2) + 'px,' + (pad + (availH - k * cw) / 2) + 'px) rotate(90deg) scale(' + k + ')';
      }
    } else {
      if(scaling === 'stretch'){
        rotator.style.transform = 'translate(' + pad + 'px,' + pad + 'px) scale(' + kx + ',' + ky + ')';
      } else {
        rotator.style.transform = 'translate(' + (pad + (availW - k * cw) / 2) + 'px,' + (pad + (availH - k * ch) / 2) + 'px) scale(' + k + ')';
      }
    }
  }

  // ---------- window resizing ----------
  function clampWin(w, h){
    return {
      w: clamp(Math.round(w), 300, window.innerWidth - 20),
      h: clamp(Math.round(h), 220, window.innerHeight - 20),
    };
  }
  resizeHandle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try{ resizeHandle.setPointerCapture(e.pointerId); }catch(err){}
    const sw = win.offsetWidth, sh = win.offsetHeight;
    const sx = e.clientX, sy = e.clientY;
    let raf = 0, pending = null;
    const move = (ev) => { pending = { w: sw + ev.clientX - sx, h: sh + ev.clientY - sy }; if(!raf) raf = requestAnimationFrame(flush); };
    const flush = () => {
      raf = 0;
      if(!pending) return;
      const c = clampWin(pending.w, pending.h);
      win.style.width = c.w + 'px'; win.style.height = c.h + 'px';
      pending = null;
      applyDisplay();
    };
    const up = () => {
      resizeHandle.removeEventListener('pointermove', move);
      resizeHandle.removeEventListener('pointerup', up);
      resizeHandle.removeEventListener('pointercancel', up);
      if(raf) cancelAnimationFrame(raf);
    };
    resizeHandle.addEventListener('pointermove', move);
    resizeHandle.addEventListener('pointerup', up);
    resizeHandle.addEventListener('pointercancel', up);
  });

  const onFsChange = () => {
    win.classList.toggle('fs', document.fullscreenElement === win);
    requestAnimationFrame(applyDisplay);
  };
  document.addEventListener('fullscreenchange', onFsChange);
  window.addEventListener('resize', onWinResize);
  function onWinResize(){
    if(document.fullscreenElement === win) return; // fullscreen CSS handles it
    const c = clampWin(win.offsetWidth, win.offsetHeight);
    win.style.width = c.w + 'px'; win.style.height = c.h + 'px';
    requestAnimationFrame(applyDisplay);
  }

  // ---------- lifecycle ----------
  const offNp = ctrl.busE.on('np:changed', (d) => {
    if(ctrl.mode() !== 'preview') return; // hidden preview does no work; re-renders on open
    if(d.kind === 'canvas'){
      cw = project.canvas.width; ch = project.canvas.height;
    }
    renderAll();
  });
  const offMode = ctrl.busE.on('mode:changed', (m) => {
    if(m.mode === 'preview'){
      elapsed = 0;
      setSession('running');
      requestAnimationFrame(() => { renderAll(); });
    } else {
      setSession('stopped');
      if(document.fullscreenElement === win && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
  });

  syncRunBtn(); syncSegs();

  return {
    destroy(){
      cancelAnimationFrame(rafId);
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', onWinResize);
      offNp(); offMode();
    },
  };
}
