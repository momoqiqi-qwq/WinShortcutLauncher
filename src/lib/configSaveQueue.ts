/**
 * Capture each config snapshot at request time, then serialize writes to the
 * same Windows path across manual exports and auto-save sessions.
 * The disk writer decides whether an identical file really exists; the UI
 * must not trust a cached copy after deletion or external modification.
 */
export function createConfigSaveQueue(write: (path: string, serialized: string, skipIfUnchanged: boolean) => Promise<boolean>) {
  const tails = new Map<string, Promise<void>>();

  return function enqueue(path: string, serialized: string, skipIfUnchanged = false): Promise<boolean> {
    const key = path.replace(/\\/g, '/').toLowerCase();
    const previous = tails.get(key) ?? Promise.resolve();
    const result = previous.then(() => write(path, serialized, skipIfUnchanged));
    const tail = result.then(() => undefined, () => undefined);
    tails.set(key, tail);
    void tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
    return result;
  };
}
