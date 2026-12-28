import { BLOCKS, blockId } from '../../../shared/src/blocks.ts';
import { RECIPES, canCraft, craft, type Save } from '../../../shared/src/rules.ts';
import { TILE } from '../engine/textures.ts';
import { ATLAS_COLS } from '../engine/mesher.ts';

const CSS = `
#bar { position: fixed; bottom: 8px; left: 50%; transform: translateX(-50%); display: flex; gap: 4px; }
#bar button, #grid button { position: relative; width: 44px; height: 44px; padding: 4px; border: 2px solid transparent; border-radius: 8px; }
#bar button.on { border-color: #f3e3bd; }
#bar img, #grid img { width: 100%; image-rendering: pixelated; pointer-events: none; }
#bar span, #grid span { position: absolute; right: 3px; bottom: 0; font-size: 12px; pointer-events: none; }
#bag { position: fixed; inset: 8px 8px 64px; overflow: auto; padding: 12px; border-radius: 12px; background: #17262bee; color: #f3e3bd; }
#bag[hidden], #bar[hidden], .act[hidden] { display: none; }
#bag input { font: inherit; padding: 6px; }
#bag button.tool { position: static; margin-left: 8px; padding: 6px 12px; border: 1px solid #f3e3bd; }
#grid { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; touch-action: pan-y; }
#grid button { touch-action: pan-y; }
.act { width: 72px; height: 72px; border-radius: 50%; right: 32px; }
#break { bottom: 148px; } #place { bottom: 232px; }`;

export function createHud(atlas: HTMLCanvasElement, onClose: () => void) {
  const water = blockId('water');
  const items = BLOCKS.filter((b) => b.id && b.shape !== 'liquid');
  const icons = items.map((b) => {
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    c.getContext('2d')!.drawImage(atlas, (b.id % ATLAS_COLS) * TILE, Math.floor(b.id / ATLAS_COLS) * TILE, TILE, TILE, 0, 0, TILE, TILE);
    return [b.id, c.toDataURL()] as const;
  });
  const icon = new Map(icons);
  const counts = new Map<number, number>();
  const slots = ['moss turf', 'slate', 'amber planks', 'slate brick', 'clear glass', 'lantern', 'thatch', 'slate slab', 'sunwort'].map(blockId);
  let selected = 0, creative = true;

  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  document.body.insertAdjacentHTML('beforeend', `<div id="bar" hidden></div>
    <button class="act" id="break" hidden>Break</button><button class="act" id="place" hidden>Place</button>
    <div id="bag" hidden><input id="find" placeholder="Search blocks"><button class="tool" id="mode"></button>
    <button class="tool" id="close">Close</button><div id="grid"></div><h3>Crafting (Survival)</h3><div id="craft"></div></div>`);
  const el = (name: string) => document.getElementById(name)!;
  const bar = el('bar'), bag = el('bag'), grid = el('grid'), find = el('find') as HTMLInputElement;

  const tile = (id: number) => (id ? `<img src="${icon.get(id)}" alt="${BLOCKS[id].name}">${creative ? '' : `<span>${counts.get(id) ?? 0}</span>`}` : '');
  function draw() {
    bar.innerHTML = slots.map((id, i) => `<button data-slot="${i}" class="${i === selected ? 'on' : ''}">${tile(id)}</button>`).join('');
    const wanted = find.value.toLowerCase();
    grid.innerHTML = items.filter((b) => b.name.includes(wanted) && (creative || counts.get(b.id)))
      .map((b) => `<button data-id="${b.id}" title="${b.name}">${tile(b.id)}</button>`).join('') || 'Nothing here yet.';
    el('craft').innerHTML = RECIPES.map((r, i) => `<button class="tool" data-r="${i}" ${!creative && canCraft(counts, r) ? '' : 'disabled style="opacity:.4"'}>${r.count} ${BLOCKS[r.out].name} ← ${r.needs.map(([id, n]) => `${n} ${BLOCKS[id].name}`).join(' + ')}</button>`).join('');
    el('mode').textContent = creative ? 'Creative: every block' : 'Survival: collected only';
  }
  const select = (i: number) => { selected = (i + 9) % 9; draw(); };
  const toggle = (open = bag.hidden) => {
    bag.hidden = !open;
    draw();
    if (!open) { find.blur(); onClose(); }
  };
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) select(Number(b.dataset.slot));
  });
  grid.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) { slots[selected] = Number(b.dataset.id); draw(); }
  });
  find.addEventListener('input', draw);
  el('craft').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const r = RECIPES[Number(b.dataset.r)];
    if (craft(counts, r) && !slots.includes(r.out)) slots[selected] = r.out;
    draw();
  });
  el('mode').addEventListener('click', () => { creative = !creative; draw(); });
  el('close').addEventListener('click', () => toggle(false));
  draw();

  return {
    select, toggle,
    get creative() { return creative; },
    state: (): Save['inventory'] => ({ counts: [...counts], slots: [...slots], selected, creative }),
    restore(v: Save['inventory']) {
      counts.clear();
      v.counts.forEach(([id, n]) => counts.set(id, n));
      slots.splice(0, 9, ...v.slots);
      ({ selected, creative } = v);
      draw();
    },
    get selected() { return selected; },
    get open() { return !bag.hidden; },
    /** The block to place, or 0 if there is none to use. */
    held: () => (creative || counts.get(slots[selected]) ? slots[selected] : 0),
    used(id: number) { if (!creative) counts.set(id, counts.get(id)! - 1); draw(); },
    collect(id: number) {
      if (id === water) return;
      counts.set(id, (counts.get(id) ?? 0) + 1);
      if (!slots.includes(id) && !creative) {
        const free = slots.findIndex((s) => !s || !counts.get(s));
        if (free >= 0) slots[free] = id;
      }
      draw();
    },
    show(on: boolean, touch: boolean) {
      bar.hidden = !on;
      el('break').hidden = el('place').hidden = !on || !touch;
      if (!on) bag.hidden = true;
    },
  };
}
