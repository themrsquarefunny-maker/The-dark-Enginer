// core/history.js — undo/redo stack of reversible entries.
// Entries are {label, undo(), redo()} closures created by the editor
// controller; the stack never touches the model itself.
export class History {
  constructor(limit = 60){
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
  }
  commit(entry){
    this.undoStack.push(entry);
    if(this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
  }
  canUndo(){ return this.undoStack.length > 0; }
  canRedo(){ return this.redoStack.length > 0; }
  undo(){
    const e = this.undoStack.pop();
    if(!e) return null;
    e.undo();
    this.redoStack.push(e);
    return e;
  }
  redo(){
    const e = this.redoStack.pop();
    if(!e) return null;
    e.redo();
    this.undoStack.push(e);
    return e;
  }
  clear(){ this.undoStack.length = 0; this.redoStack.length = 0; }
}
