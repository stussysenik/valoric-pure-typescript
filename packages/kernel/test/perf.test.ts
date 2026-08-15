// Performance test: verify the kernel handles 1000s of events.
import { describe, it, expect } from "vitest";
import { MemoryKernel } from "../src/memory-kernel.ts";

describe("MemoryKernel perf", () => {
  const N = 5000;

  it(`appends ${N} events and folds within budget`, () => {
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
    const appendMs = t1 - t0;
    console.log(`  append ${N} events: ${appendMs.toFixed(2)}ms (${(appendMs / N).toFixed(4)}ms/event)`);

    const t2 = performance.now();
    const state = k.fold();
    const t3 = performance.now();
    const foldMs = t3 - t2;
    console.log(`  fold ${N} events: ${foldMs.toFixed(2)}ms`);
    console.log(`  state nodes: ${state.nodes.size}`);

    // Assertions: should complete in reasonable time
    expect(appendMs).toBeLessThan(5000); // < 5s for 5000 appends
    expect(foldMs).toBeLessThan(1000);  // < 1s for fold
    expect(state.nodes.size).toBe(100); // 100 unique paths
  });

  it("commits 100 ops and walks undo/redo", () => {
    let k = MemoryKernel.empty();
    for (let i = 0; i < 1000; i++) {
      k = k.append({ t: i, writer: "human", kind: "set", path: `n/${i}`, fields: { v: i } });
    }

    const M = 100;
    const t4 = performance.now();
    for (let i = 0; i < M; i++) {
      k = k.commit(`op-${i}`, { id: `op-${i}`, name: `op-${i}`, eventCount: 1 });
    }
    const t5 = performance.now();
    const commitMs = t5 - t4;
    console.log(`  commit ${M} ops: ${commitMs.toFixed(2)}ms (${(commitMs / M).toFixed(4)}ms/op)`);

    const t6 = performance.now();
    for (let i = 0; i < M; i++) k = k.undo().kernel;
    const t7 = performance.now();
    const undoMs = t7 - t6;
    console.log(`  undo ${M} ops: ${undoMs.toFixed(2)}ms (${(undoMs / M).toFixed(4)}ms/op)`);

    const t8 = performance.now();
    for (let i = 0; i < M; i++) k = k.redo().kernel;
    const t9 = performance.now();
    const redoMs = t9 - t8;
    console.log(`  redo ${M} ops: ${redoMs.toFixed(2)}ms (${(redoMs / M).toFixed(4)}ms/op)`);

    expect(commitMs).toBeLessThan(1000);
    expect(undoMs).toBeLessThan(500);
    expect(redoMs).toBeLessThan(500);
  });

  it("time-travels to every version in a 100-deep branch", () => {
    let k = MemoryKernel.empty();
    for (let i = 0; i < 100; i++) {
      k = k.commit(`op-${i}`, { id: `op-${i}`, name: `op-${i}`, eventCount: 1 });
    }

    const branch = k.branch;
    const t10 = performance.now();
    for (const v of branch) k.stateAt(v.id);
    const t11 = performance.now();
    const stateAtMs = t11 - t10;
    console.log(`  stateAt ${branch.length} versions: ${stateAtMs.toFixed(2)}ms`);

    expect(stateAtMs).toBeLessThan(500);
  });
});
