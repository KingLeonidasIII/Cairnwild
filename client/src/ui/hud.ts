import { BLOCKS, blockId } from '../../../shared/src/blocks.ts';
import { RECIPES, canCraft, craft, type Save } from '../../../shared/src/rules.ts';
import { TILE } from '../engine/textures.ts';
import { ATLAS_COLS } from '../engine/mesher.ts';

const CSS = `
:root { --panel: #111b1ee0; --line: #f3e3bd33; --gold: #f0b95a; --text: #f6ecd2; }
body button { background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 14px; font-weight: 600;
  box-shadow: 0 4px 14px #0006, inset 0 1px #ffffff14; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); cursor: pointer; }
body button:active { transform: scale(.94); border-color: var(--gold); }
body button[hidden], #bag[hidden], #bar[hidden] { display: none; }
#bar { position: fixed; bottom: calc(8px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); display: flex; gap: 4px;
  padding: 6px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); box-shadow: 0 8px 24px #0007; }
#bar button, #grid button { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 5px 2px 3px; }
#bar button { width: min(66px, 10vw); height: 74px; box-shadow: none; }
#bar button.on { border: 2px solid var(--gold); background: #f0b95a30; transform: translateY(-5px); }
#bar img, #grid img { width: min(40px, 7vw); aspect-ratio: 1; image-rendering: pixelated; pointer-events: none; }
.name { font-size: 10px; line-height: 1.1; font-weight: 500; text-align: center; overflow: hidden; max-height: 22px; pointer-events: none; }
.count { position: absolute; right: 4px; top: 3px; font-size: 12px; text-shadow: 0 1px 2px #000; pointer-events: none; }
#bag { position: fixed; inset: 10px 10px 104px; margin: auto; max-width: 860px; display: flex; flex-direction: column; gap: 10px; padding: 14px;
  border-radius: 20px; background: var(--panel); border: 1px solid var(--line); color: var(--text); box-shadow: 0 16px 48px #000a; }
#bag header { display: flex; gap: 8px; flex-wrap: wrap; }
#bag header button, #tabs button { position: static; padding: 8px 14px; }
#find { flex: 1; min-width: 120px; font: inherit; padding: 8px 14px; border-radius: 14px; border: 1px solid var(--line); background: #0007; color: var(--text); }
#tabs { display: flex; flex-wrap: wrap; gap: 6px; }
#tabs button.on { background: var(--gold); color: #201505; }
#grid, #craft { overflow: auto; flex: 1; touch-action: pan-y; display: grid; align-content: start; gap: 8px; }
#grid { grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); }
#grid button { height: 84px; touch-action: pan-y; box-shadow: none; }
#craft { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
#craft button { position: static; display: flex; align-items: center; gap: 10px; padding: 8px; text-align: left; touch-action: pan-y; }
#craft button:disabled { opacity: .45; }
#craft img { width: 36px; height: 36px; image-rendering: pixelated; pointer-events: none; }
#craft small { display: block; font-weight: 400; opacity: .8; }
#grid[hidden], #craft[hidden] { display: none; }
body .act { position: fixed; right: 32px; width: 76px; height: 76px; border-radius: 50%; }
#break { bottom: 148px; } #place { bottom: 234px; }
body #jump { border-radius: 50%; }
#dot { width: 6px; height: 6px; margin: -3px; border-radius: 50%; border: 1px solid #000a; }
#hearts { font-size: 20px; letter-spacing: 2px; bottom: 100px !important; }
#menu { background: radial-gradient(circle at 50% 30%, #2c4a50ee, #0b1214f5); overflow: auto; align-content: safe center; padding: 24px; }
#menu h1 { margin: 0; font: 800 clamp(40px, 8vw, 72px)/1.1 Georgia, serif; letter-spacing: 3px; color: var(--gold); text-shadow: 0 4px 0 #0008; }
#menu p { max-width: 34em; margin: 12px auto; opacity: .8; font-size: 14px; }
.play { justify-self: center; margin: 4px 0 14px; padding: 14px 64px; border-radius: 40px; background: var(--gold); color: #201505;
  font-weight: 800; font-size: 20px; box-shadow: 0 6px 0 #8a621f; }
body #menu button { border-color: var(--line) !important; border-radius: 12px; padding: 10px 16px !important; }
input[placeholder^="Chat"] { border-radius: 10px; border: 1px solid var(--line); background: var(--panel); color: var(--text); padding: 6px 10px; }
`;

const TABS: [string, RegExp][] = [
  ['All', /./], ['Ground', /turf|loam|clay$|sand$|gravel|snow|ice|peat|ash$|magma/],
  ['Stone', /slate|chalk|basalt|cobble|sandstone|brick|cinder/], ['Wood', /trunk|planks|leaves|slab/],
  ['Nature', /grass|reeds|wort|bell|orchid|bloom|poppy|cactus|glowcap|crystal$/],
  ['Decor', /glass|lantern|lamp|cloth|block$|bookshelf|crate|thatch|hay|ore|vein|tide/],
];
const title = (name: string) => name.replace(/\b\w/g, (c) => c.toUpperCase());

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
    <div id="bag" hidden><header><input id="find" placeholder="Search blocks"><button id="mode"></button>
    <button id="close">Close</button></header><div id="tabs"></div><div id="grid"></div><div id="craft" hidden></div></div>`);
  const el = (name: string) => document.getElementById(name)!;
  const tabs = el('tabs');
  let tab = 'All';
  document.querySelector('#menu p')?.insertAdjacentHTML('afterend', '<div class="play">Play</div>');
  const bar = el('bar'), bag = el('bag'), grid = el('grid'), find = el('find') as HTMLInputElement;

  const tile = (id: number) => (id ? `<img src="${icon.get(id)}" alt=""><span class="name">${title(BLOCKS[id].name)}</span>${creative ? '' : `<span class="count">${counts.get(id) ?? 0}</span>`}` : '');
  function draw() {
    bar.innerHTML = slots.map((id, i) => `<button data-slot="${i}" class="${i === selected ? 'on' : ''}">${tile(id)}</button>`).join('');
    const wanted = find.value.toLowerCase(), group = TABS.find(([n]) => n === tab)?.[1];
    tabs.innerHTML = [...TABS.map(([n]) => n), 'Crafting'].map((n) => `<button data-tab="${n}" class="${n === tab ? 'on' : ''}">${n}</button>`).join('');
    grid.hidden = tab === 'Crafting';
    el('craft').hidden = !grid.hidden;
    grid.innerHTML = items.filter((b) => b.name.includes(wanted) && (wanted || !group || group.test(b.name)) && (creative || counts.get(b.id)))
      .map((b) => `<button data-id="${b.id}">${tile(b.id)}</button>`).join('') || 'Nothing here yet.';
    el('craft').innerHTML = RECIPES.map((r, i) => BLOCKS[r.out].name.includes(wanted) ? `<button data-r="${i}" ${!creative && canCraft(counts, r) ? '' : 'disabled'}><img src="${icon.get(r.out)}" alt=""><span>${r.count} × ${title(BLOCKS[r.out].name)}<small>${r.needs.map(([id, n]) => `${n} ${title(BLOCKS[id].name)}`).join(' + ')}</small></span></button>` : '').join('');
    el('mode').textContent = creative ? 'Creative' : 'Survival';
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
  tabs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) { tab = b.dataset.tab!; draw(); }
  });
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
