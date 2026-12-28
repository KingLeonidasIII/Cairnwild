/** The page's side of the mesh worker. */
export function createBuilder(seed: number, edits: Record<string, number[]>) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, (result: any) => void>();
  let next = 0;
  worker.onmessage = ({ data }) => {
    waiting.get(data.job)?.(data);
    waiting.delete(data.job);
  };
  worker.onerror = (e) => console.error('Landscape worker failed:', e.message);
  worker.postMessage({ t: 'init', seed, edits });
  const ask = (message: object) => new Promise<any>((done) => {
    waiting.set(++next, done);
    worker.postMessage({ ...message, job: next });
  });
  return {
    set: (x: number, y: number, z: number, id: number) => worker.postMessage({ t: 'set', x, y, z, id }),
    chunk: (x: number, z: number, hidden: string[], cx: number, cz: number, keep: number) => ask({ t: 'chunk', x, z, hidden, cx, cz, keep }),
    far: (x: number, z: number, step: number) => ask({ t: 'far', x, z, step }),
    get busy() { return waiting.size; },
  };
}
export type Builder = ReturnType<typeof createBuilder>;
