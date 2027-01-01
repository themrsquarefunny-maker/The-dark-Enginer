// apps/editor/thumbnail.js — project card thumbnails rendered on save.
// Renders the scene into a small offscreen canvas (cheap, only on save).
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

    const imageNodes = project.nodes.filter(n => n.type === 'image' && n.src);
    if(!imageNodes.length){
      finish();
      return;
    }
    let pending = imageNodes.length;
    let cancelled = false;
    for(const n of imageNodes){
      const im = new Image();
      im.onload = () => {
        if(cancelled) return;
        // position + rotation + scale (rotation pivots on the node center)
        const sx = n.sx == null ? 1 : n.sx;
        const sy = n.sy == null ? 1 : n.sy;
        g.save();
        g.translate((n.x + n.w / 2) * scale, (n.y + n.h / 2) * scale);
        g.rotate(((n.rot || 0) * Math.PI) / 180);
        g.drawImage(im, (-n.w * sx / 2) * scale, (-n.h * sy / 2) * scale, n.w * sx * scale, n.h * sy * scale);
        g.restore();
        if(--pending === 0) finish();
      };
      im.onerror = () => { if(--pending === 0) finish(); };
      im.src = n.src;
    }
    function finish(){
      if(cancelled) return;
      cancelled = true;
      try{ resolve(c.toDataURL('image/jpeg', 0.72)); }
      catch(err){ resolve(null); }
    }
  });
}
