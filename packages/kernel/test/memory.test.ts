import { describe, it, assert } from "vitest";
import { MemoryKernel } from "../src/memory-kernel.ts";
import { canonicalState } from "../src/types.ts";

function stateField(s: ReturnType<MemoryKernel["fold"]>, path: string, key: string): number | undefined {
  return s.nodes.get(path)?.get(key);
}

describe("MemoryKernel", () => {
  it("append + fold: set writes i64 fields into the folded state", () => {
    const k = MemoryKernel.empty()
      .append({ t: 1, writer: "human", kind: "set", path: "doc/title", fields: { size: 28 } })
      .append({ t: 2, writer: "human", kind: "set", path: "doc/title", fields: { weight: 600 } });
    const state = k.fold();
    assert.equal(stateField(state, "doc/title", "size"), 28);
    assert.equal(stateField(state, "doc/title", "weight"), 600);
  });

  it("remove drops a whole node when no fields are named", () => {
    let k = MemoryKernel.empty().append({ t: 1, writer: "human", kind: "set", path: "a", fields: { x: 1 } });
    assert.equal(stateField(k.fold(), "a", "x"), 1);
    k = k.append({ t: 2, writer: "human", kind: "remove", path: "a", fields: {} });
    assert.equal(stateField(k.fold(), "a", "x"), undefined);
  });

  it("history: commit / undo / redo walk the journal", () => {
    let k = MemoryKernel.empty();
    k = k.commit("add title", { id: "op1", name: "add title", eventCount: 1 });
    k = k.commit("add body", { id: "op2", name: "add body", eventCount: 1 });
    assert.equal(k.canUndo, true);
    assert.equal(k.canRedo, false);

    const undo = k.undo();
    assert.equal(undo.undone, "add body");
    assert.equal(undo.kernel.canRedo, true);

    const redo = undo.kernel.redo();
    assert.equal(redo.redone, "add body");
  });

  it("fold is deterministic (canonical rendering matches)", () => {
    const k = MemoryKernel.empty()
      .append({ t: 1, writer: "human", kind: "set", path: "doc", fields: { b: 2, a: 1 } });
    const c1 = canonicalState(k.fold());
    const c2 = canonicalState(k.fold());
    assert.equal(c1, c2);
    assert.match(c1, /a=1/);
    assert.match(c1, /b=2/);
  });
});
