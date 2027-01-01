// main.js — application entrypoint: registers screens and boots the menu.
import { register, navigate } from './apps/router.js';
import { mount as mountMenu } from './apps/menu.js';
import { mount as mountLibrary } from './apps/library.js';
import { mount as mountSettings } from './apps/settings.js';
import { mount as mountAbout } from './apps/about.js';
import { mount as mountEditor } from './apps/editor/editor.js';
import { storageAvailable } from './core/storage.js';
import { loadSettings } from './core/settings.js';
import { bus } from './core/events.js';
import { toast } from './ui/toast.js';

register('menu', mountMenu);
register('library', mountLibrary);
register('settings', mountSettings);
register('about', mountAbout);
register('editor', mountEditor);

function applyMotion(){
  document.body.classList.toggle('rm', !!loadSettings().reducedMotion);
}
applyMotion();
bus.on('settings:changed', applyMotion);

navigate('menu');

if(!storageAvailable){
  setTimeout(() => {
    toast('Local storage is unavailable in this context — projects will last for this session only.', { kind:'warn', timeout: 6000 });
  }, 800);
}
