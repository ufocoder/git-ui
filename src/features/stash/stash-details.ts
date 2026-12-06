// A stash object is immutable. Share pending/results between list metadata and preview.
export function createStashDetailsCache<T>(fetch: (id: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>();
  const queue: Array<{ run: () => void; cancel: () => void }> = [];
  let active = 0, disposed = false;
  const cancelled = () => new Error("Stash preview disposed");
  function drain() { while (!disposed && active < 2 && queue.length) queue.shift()!.run(); }
  function load(id: string): Promise<T> {
    if (disposed) return Promise.reject(cancelled());
    const cached = cache.get(id);
    if (cached) return cached;
    const result = new Promise<T>((resolve, reject) => {
      queue.push({ cancel: () => reject(cancelled()), run: () => {
        active++;
        void Promise.resolve().then(() => { if (disposed) throw cancelled(); return fetch(id); })
          .then(resolve, error => { cache.delete(id); reject(error); }).finally(() => { active--; drain(); });
      } });
    });
    cache.set(id, result); drain(); return result;
  }
  return Object.assign(load, { dispose() { disposed = true; for (const job of queue.splice(0)) job.cancel(); cache.clear(); } });
}
export function stashPresentation(message: string): { title: string; branch?: string } {
  const match = /^(WIP on|On) ([^:]+):\s*([\s\S]*)$/.exec(message);
  if (!match) return { title: message };
  const title = match[1] === "WIP on" ? match[3].replace(/^[a-f0-9]{7,64}\s+/, "") : match[3];
  return { title: title || message, branch: match[2] };
}
