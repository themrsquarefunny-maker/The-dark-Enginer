// apps/create-project.js — "Create Project" flow (menu + library).
import { el } from '../ui/dom.js';
import { toast } from '../ui/toast.js';
import { openModal } from '../ui/modal.js';
import { navigate } from './router.js';
import { createProject, CANVAS_PRESETS } from '../core/project.js';
import { saveProject, initStorage } from '../core/storage.js';

export function createProjectFlow(){
  let preset = CANVAS_PRESETS[0];

  const nameInput = el('input', { class:'input', type:'text', maxlength:'60', value:'Untitled Project', 'aria-label':'Project name' });

  const radios = CANVAS_PRESETS.map((p, i) => {
    const input = el('input', { type:'radio', name:'tde-canvas', checked: i === 0, 'aria-label': p.label });
    const row = el('label', { class:'radio-row' + (i === 0 ? ' checked' : '') },
      input,
      el('span', { class:'row-main' }, el('span', { class:'row-title', text: p.label })),
      el('span', { class:'hint', text: `${p.width}×${p.height}` })
    );
    input.addEventListener('change', () => {
      if(input.checked){
        preset = p;
        radios.forEach(r => r.classList.remove('checked'));
        row.classList.add('checked');
      }
    });
    return row;
  });

  const create = async (close) => {
    const name = nameInput.value.trim() || 'Untitled Project';
    const project = createProject({ name, presetId: preset.id });
    try{
      await initStorage();
      await saveProject(project);
    }
    catch(err){
      toast('The project could not be created — ' + (err && err.message ? err.message : 'storage error') + '.', { kind:'warn' });
      return;
    }
    close();
    navigate('editor', { id: project.id });
  };

  const m = openModal({
    title:'Create Project',
    body: el('div', {},
      el('div', { class:'field' },
        el('label', { class:'field-label', text:'Name' }),
        nameInput,
        nameInput.addEventListener('keydown', (e) => { if(e.key === 'Enter'){ e.preventDefault(); create(m.close); } })
      ),
      el('div', { class:'field', style:{ marginTop:'16px' } },
        el('span', { class:'field-label', text:'Canvas size' }),
        el('div', { style:{ display:'flex', flexDirection:'column', gap:'8px' } }, ...radios)
      )
    ),
    actions: [
      { label:'Cancel', kind:'ghost' },
      { label:'Create Project', kind:'primary', onClick: create },
    ],
  });

  requestAnimationFrame(() => {
    nameInput.focus();
    nameInput.select();
  });
}
