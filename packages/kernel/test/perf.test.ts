// Performance test: verify the kernel handles 1000s of events.
// Run with: node --experimental-strip-types packages/kernel/test/perf.test.ts
import { MemoryKernel } from "../src/memory-kernel.ts";

const N = 5000;
console.log(`\n=== MemoryKernel perf: ${N} events ===\n`);

// 1. Append N events
let k = MemoryKernel.empty();
const t0 = performance.now();
for (let i = 0; i < N; i++) {
  k = k.append({
    t: i,
    writer: "human",
    kind: "set",
    path: `node/${i % 100}`,
    fields: { x: i, y: i * 2 },
  });
}
const t1 = performance.now();
console.log(`append ${N} events: ${(t1 - t0).toFixed(2)}ms (${((t1 - t0) / N).toFixed(4)}ms/event)`);

// 2. Fold
const t2 = performance.now();
const state = k.fold();
const t3 = performance.now();
console.log(`fold ${N} events: ${(t3 - t2).toFixed(2)}ms`);
console.log(`  state nodes: ${state.nodes.size}`);

// 3. Commit M ops
const M = 100;
const t4 = performance.now();
for (let i = 0; i < M; i++) {
  k = k.commit(`op-${i}`, { id: `op-${i}`, name: `op-${i}`, eventCount: 1 });
}
const t5 = performance.now();
console.log(`commit ${M} ops: ${(t5 - t4).toFixed(2)}ms (${((t5 - t4) / M).toFixed(4)}ms/op)`);

// 4. Undo/Redo
const t6 = performance.now();
for (let i = 0; i < M; i++) k = k.undo().kernel;
const t7 = performance.now();
console.log(`undo ${M} ops: ${(t7 - t6).toFixed(2)}ms (${((t7 - t6) / M).toFixed(4)}ms/op)`);

const t8 = performance.now();
for (let i = 0; i < M; i++) k = k.redo().kernel;
const t9 = performance.now();
console.log(`redo ${M} ops: ${(t9 - t8).toFixed(2)}ms (${((t9 - t8) / M).toFixed(4)}ms/op)`);

// 5. stateAt (time travel)
const branch = k.branch;
const t10 = performance.now();
for (const v of branch) k.stateAt(v.id);
const t11 = performance.now();
console.log(`stateAt ${branch.length} versions: ${(t11 - t10).toFixed(2)}ms`);

console.log(`\n=== ${N}-event doc: PASS ===\n`);
