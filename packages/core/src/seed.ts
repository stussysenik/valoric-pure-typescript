import type { Msg } from "./msg.js";

/**
 * Seed events that populate the document with demo visual elements.
 * These are dispatched on startup so the workspace canvas has something
 * to render — a frame, a text element, and a button. The paths follow
 * the convention: node/<id>/<field> → i64 value.
 */
export function seedEvents(): readonly Msg[] {
  return [
    // Frame container
    { type: "DocumentSet", path: "node/frame-1/kind", field: "v", value: hash("frame"), writer: "import" },
    { type: "DocumentSet", path: "node/frame-1/x", field: "v", value: 40, writer: "import" },
    { type: "DocumentSet", path: "node/frame-1/y", field: "v", value: 40, writer: "import" },
    { type: "DocumentSet", path: "node/frame-1/w", field: "v", value: 320, writer: "import" },
    { type: "DocumentSet", path: "node/frame-1/h", field: "v", value: 200, writer: "import" },
    { type: "DocumentSet", path: "node/frame-1/name", field: "v", value: hash("Card"), writer: "import" },

    // Text element inside the frame
    { type: "DocumentSet", path: "node/text-1/kind", field: "v", value: hash("text"), writer: "import" },
    { type: "DocumentSet", path: "node/text-1/x", field: "v", value: 60, writer: "import" },
    { type: "DocumentSet", path: "node/text-1/y", field: "v", value: 60, writer: "import" },
    { type: "DocumentSet", path: "node/text-1/text", field: "v", value: hash("Hello Valoric"), writer: "import" },
    { type: "DocumentSet", path: "node/text-1/size", field: "v", value: 20, writer: "import" },

    // Button element
    { type: "DocumentSet", path: "node/button-1/kind", field: "v", value: hash("button"), writer: "import" },
    { type: "DocumentSet", path: "node/button-1/x", field: "v", value: 60, writer: "import" },
    { type: "DocumentSet", path: "node/button-1/y", field: "v", value: 140, writer: "import" },
    { type: "DocumentSet", path: "node/button-1/w", field: "v", value: 120, writer: "import" },
    { type: "DocumentSet", path: "node/button-1/h", field: "v", value: 36, writer: "import" },
    { type: "DocumentSet", path: "node/button-1/text", field: "v", value: hash("Get Started"), writer: "import" },
  ];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >> 0;
}
