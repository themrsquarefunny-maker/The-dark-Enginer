// apps/editor/thumbnail.js — project card thumbnails rendered on save.
// Renders the scene into a small offscreen canvas (cheap, only on save).
// Type-aware: Image (with rotation/scale) and Button; Control containers
// are invisible in output — but their children still draw at absolute
// (hierarchy-resolved) positions.
import { nodeAbsOffset, drawOrder } from '../../core/project.js';
import { resolveAssetUrl } from '../../core/assets.js';

export function renderThumbnail(project, width = 320){
  return new Promise((resolve) => {
    const scale = width / project.canvas.width;
    const W = width;
    const H = Math.max(1, Math.round(project.canvas.height * scale));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if(!g){ resolve(null); return; }
    g.fillStyle = project.canvas.background;
    g.fillRect(0, 0, W, H);

    const byId = new Map(project.nodes.map(n => [n.id, n]));
    const drawList = drawOrder(project.nodes).filter(n => n.type === 'control' ? false : (n.type === 'image' ? !!n.src : true));
    if(!drawList.length){
      finish();
      return;
    }
    let pending = 0;
    let cancelled = false;
    for(const n of drawList){
      if(n.type === 'image'){
        pending++;
        resolveAssetUrl(project.id, n.src).then((url) => {
          if(cancelled) return;
          if(!url){ if(--pending === 0) finish(); return; }
          const im = new Image();
          im.onload = () => {
            if(cancelled) return;
            drawNode(n, im);
            if(--pending === 0) finish();
          };
          im.onerror = () => { if(--pending === 0) finish(); };
          im.src = url;
        }).catch(() => { if(--pending === 0) finish(); });
      } else {
        drawNode(n, null);
      }
    }
    if(pending === 0) finish();

    function drawNode(n, im){
      const sx = n.sx == null ? 1 : n.sx;
      const sy = n.sy == null ? 1 : n.sy;
      const off = nodeAbsOffset(n, byId);
      const cx = (off.ax + n.x + n.w / 2) * scale;
      const cy = (off.ay + n.y + n.h / 2) * scale;
      g.save();
      g.translate(cx, cy);
      g.rotate(((n.rot || 0) * Math.PI) / 180);
      const w = n.w * sx * scale, h = n.h * sy * scale;
      if(n.type === 'image' && im){
        g.drawImage(im, -w / 2, -h / 2, w, h);
      } else if(n.type === 'control'){
        g.fillStyle = n.color || '#1a1a1e';
        roundRect(g, -w / 2, -h / 2, w, h, Math.min(8, h / 6));
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,.25)';
        g.lineWidth = 1;
        roundRect(g, -w / 2, -h / 2, w, h, Math.min(8, h / 6));
        g.stroke();
      } else if(n.type === 'button'){
        g.fillStyle = n.color || '#f2f2f4';
        roundRect(g, -w / 2, -h / 2, w, h, Math.min(10, h / 3));
        g.fill();
        g.fillStyle = n.textColor || '#0b0b0d';
        const fs = Math.max(7, Math.min(h * 0.42, 18));
        g.font = '600 ' + fs + 'px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n.text || 'Button').slice(0, 24), 0, 0, w - 8);
      }
      g.restore();
    }

    function roundRect(g2, x, y, w, h, r){
      const rr = Math.max(0, Math.min(r, w / 2, h / 2));
      g2.beginPath();
      g2.moveTo(x + rr, y);
      g2.lineTo(x + w - rr, y);
      g2.arcTo(x + w, y, x + w, y + rr, rr);
      g2.lineTo(x + w, y + h - rr);
      g2.arcTo(x + w, y + h, x + w - rr, y + h, rr);
      g2.lineTo(x + rr, y + h);
      g2.arcTo(x, y + h, x, y + h - rr, rr);
      g2.lineTo(x, y + rr);
      g2.arcTo(x, y, x + rr, y, rr);
      g2.closePath();
    }

    function finish(){
      if(cancelled) return;
      cancelled = true;
      try{ resolve(c.toDataURL('image/jpeg', 0.72)); }
      catch(err){ resolve(null); }
    }
  });
}
