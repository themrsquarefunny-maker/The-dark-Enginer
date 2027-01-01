// apps/editor/imageimport.js — image file → storage-safe data URL.
// Very large images are downscaled to a 1024px long edge before storage
// so local saves stay small and load fast on low-end devices.
const LONG_EDGE = 1024;
const BUDGET = 2800000; // max dataURL characters

export function processImageFile(file){
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('read-failed'));
    fr.onload = () => {
      const dataUrl = String(fr.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('decode-failed'));
      img.onload = () => {
        let w = img.naturalWidth || 1;
        let h = img.naturalHeight || 1;
        let src = dataUrl;
        const tooBig = w > LONG_EDGE || h > LONG_EDGE || dataUrl.length > BUDGET * 0.5;
        if(tooBig){
          const s = Math.min(1, LONG_EDGE / Math.max(w, h), (BUDGET * 0.5) / dataUrl.length);
          const tw = Math.max(1, Math.round(w * s));
          const th = Math.max(1, Math.round(h * s));
          const c = document.createElement('canvas');
          c.width = tw; c.height = th;
          const g = c.getContext('2d');
          if(!g){ reject(new Error('canvas-failed')); return; }
          g.drawImage(img, 0, 0, tw, th);
          const mime = (file.type && file.type.includes('png')) ? 'image/png' : 'image/jpeg';
          try{
            src = c.toDataURL(mime, mime === 'image/png' ? undefined : 0.85);
          }catch(err){ reject(new Error('encode-failed')); return; }
          w = tw; h = th;
        }
        if(src.length > BUDGET){
          const err = new Error('too-large');
          err.code = 'too-large';
          reject(err);
          return;
        }
        resolve({ src, w, h });
      };
      img.src = dataUrl;
    };
    fr.readAsDataURL(file);
  });
}
