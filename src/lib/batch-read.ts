// Combine concurrent reads for one event-loop turn. No results survive a
// batch, so subsequent reads always see new commits and session revocations.
export function batchRead<T>(read: (keys: string[]) => Promise<Map<string, T>>) {
  type Pending = {
    key: string;
    resolve: (value: T | undefined) => void;
    reject: (error: unknown) => void;
  };
  let pending: Pending[] = [];
  async function flush(batch: Pending[]) {
    if (batch === pending) pending = [];
    try {
      const rows = await read([...new Set(batch.map(item => item.key))]);
      for (const item of batch) item.resolve(rows.get(item.key));
    } catch (error) {
      for (const item of batch) item.reject(error);
    }
  }
  return (key: string) => new Promise<T | undefined>((resolve, reject) => {
    pending.push({ key, resolve, reject });
    if (pending.length === 1) setImmediate(flush, pending);
    if (pending.length === 32) pending = [];
  });
}
