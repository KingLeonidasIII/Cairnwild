import { parseSave, type Save } from '../../../shared/src/rules.ts';

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('cairnwild', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('saves');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('saves', mode);
      const request = run(tx.objectStore('saves'));
      tx.oncomplete = () => { open.result.close(); resolve(request.result); };
      tx.onerror = () => reject(tx.error);
    };
  });
}
export const writeSave = (save: Save) => store('readwrite', (s) => s.put(JSON.stringify(save), 'world'));
export async function readSave(): Promise<Save | null> {
  const text = await store('readonly', (s) => s.get('world'));
  return text ? parseSave(text as string) : null;
}
const clearSave = () => store('readwrite', (s) => s.delete('world'));

/** Buttons on the pause screen. `beforeReload` stops autosave from overwriting the change. */
export function saveMenu(menu: HTMLElement, current: () => Save, beforeReload: () => void) {
  const box = document.createElement('div');
  menu.append(box);
  box.addEventListener('click', (e) => e.stopPropagation());
  const button = (label: string, action: () => unknown) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'position:static;margin:4px;padding:8px 12px;border:1px solid #f3e3bd';
    b.onclick = () => Promise.resolve(action()).catch((e) => alert(`Could not do that: ${e.message}`));
    box.append(b);
  };
  const load = async (text: string) => {
    const save = parseSave(text);
    beforeReload();
    await writeSave(save);
    location.reload();
  };
  button('Export file', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(current())], { type: 'application/json' }));
    a.download = 'cairnwild-save.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  button('Import file', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = () => input.files?.[0]?.text().then(load).catch((e) => alert(`Could not import: ${e.message}`));
    input.click();
  });
  button('Copy save text', () => navigator.clipboard.writeText(JSON.stringify(current())));
  button('Paste save text', () => { const t = prompt('Paste your save text'); return t ? load(t) : null; });
  button('New world', async () => {
    if (!confirm('Delete this world and start a new one? Export it first if you want to keep it.')) return;
    beforeReload();
    await clearSave();
    location.href = `?seed=${1 + Math.floor(Math.random() * 1e6)}`;
  });
}
