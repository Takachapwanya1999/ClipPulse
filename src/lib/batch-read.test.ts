import assert from "node:assert/strict";
import test from "node:test";
import { batchRead } from "./batch-read";

test("concurrent reads are bounded, deduplicated and matched by key", async () => {
  const batches: string[][] = [];
  const read = batchRead(async keys => {
    batches.push(keys);
    return new Map(keys.filter(key => key !== "missing").reverse().map(key => [key, "row-" + key]));
  });
  const keys = ["same", "missing", "same", ...Array.from({ length: 80 }, (_, n) => String(n))];
  const results = await Promise.all(keys.map(read));
  assert.deepEqual(results, keys.map(key => key === "missing" ? undefined : "row-" + key));
  assert.deepEqual(batches.map(batch => batch.length), [31, 32, 19]);
});

test("neither successful nor failed batches are reused", async () => {
  let version = 0;
  const read = batchRead(async keys => {
    if (++version === 2) throw new Error("offline");
    return new Map(keys.map(key => [key, version]));
  });
  assert.equal(await read("one"), 1);
  await Promise.all([assert.rejects(read("one"), /offline/), assert.rejects(read("two"), /offline/)]);
  assert.equal(await read("one"), 3);
});
