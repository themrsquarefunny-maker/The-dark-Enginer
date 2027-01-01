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
        g.drawImage(im, n.x * scale, n.y * scale, n.w * scale, n.h * scale);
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
