import { Engine, seedEvents, buildGenerationResult } from "@valoric/core";
import { MemoryKernel, type KernelEvent } from "@valoric/kernel";
import { renderViewTree } from "./dom-renderer.js";
import { SDFCanvas } from "./sdf-canvas.js";
import { examples } from "./examples.js";
import { SyncManager } from "./sync-manager.js";

// SDF canvas instance — created once, re-attached on every render.
let sdfCanvas: SDFCanvas | null = null;

// Load saved log from localStorage, or start fresh.
function loadKernel() {
  try {
    const saved = localStorage.getItem("valoric-log");
    if (saved) {
      const { events } = JSON.parse(saved) as { events: readonly KernelEvent[] };
      if (events.length > 0) {
        return MemoryKernel.fromEvents(events);
      }
    }
  } catch { /* corrupt data — start fresh */ }
  return null;
}

const kernel = loadKernel() ?? MemoryKernel.empty();

let engine: Engine | null = null;
engine = new Engine({
  kernel,
  runtime: {
    persist: async (log: string) => {
      try { localStorage.setItem("valoric-log", log); } catch { /* noop */ }
    },
    now: () => performance.now(),
    // No llmApiKey here — the browser calls /api/generate which proxies
    // to Cerebras server-side. The key stays in .env.local, never shipped
    // to the client.
    dispatch: () => {}, // injected by engine
  },
  onRender: (tree) => {
    const root = document.getElementById("app");
    if (root) renderViewTree(root, tree);
    // Sync the model's themeMode to the html element so :root selectors resolve.
    if (engine) {
      document.documentElement.dataset.theme = engine.current().themeMode;
      // Render IR document using SDF canvas if present.
      const irDoc = engine.current().irDoc;
      const irPreviewEl = document.querySelector(".ir-preview-wrap");
      if (irDoc && irPreviewEl) {
        if (!sdfCanvas) sdfCanvas = new SDFCanvas(800, 600);
        const rect = irPreviewEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) sdfCanvas.resize(rect.width, rect.height);
        sdfCanvas.render(irDoc);
        irPreviewEl.replaceChildren(sdfCanvas.getElement());
      }
    }
  },
});

// Set the initial theme on page load.
document.documentElement.dataset.theme = engine!.current().themeMode;

// Seed the document with demo events on startup only if no saved data.
if (!loadKernel()) {
  for (const evt of seedEvents()) engine!.dispatch(evt);
}

// Initialize sync manager for real-time multiplayer.
const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('room') ?? 'default-room';
const userId = crypto.randomUUID();
const userName = `User ${userId.slice(0, 4)}`;

const syncManager = new SyncManager({
  url: 'ws://localhost:4647',
  room: roomId,
  clientId: userId,
  userName,
  engine: {
    dispatch: (msg: any) => engine!.dispatch(msg),
    current: () => engine!.current(),
  },
  onPresenceChange: (clients) => {
    console.log('Presence:', clients);
    updatePresenceUI(clients);
  },
});
syncManager.start();

function updatePresenceUI(clients: readonly any[]) {
  let presenceEl = document.getElementById('presence-indicator');
  if (!presenceEl) {
    presenceEl = document.createElement('div');
    presenceEl.id = 'presence-indicator';
    presenceEl.style.cssText = 'position:fixed;top:8px;right:8px;display:flex;gap:4px;z-index:1000;';
    document.body.appendChild(presenceEl);
  }
  presenceEl.innerHTML = clients.map(c => 
    `<div style="width:32px;height:32px;border-radius:50%;background:${c.color || '#666'};display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:600;" title="${c.name || c.clientId}">${(c.name || '?').slice(0,2)}</div>`
  ).join('');
}

// Wrap dispatch to sync local changes.
const originalDispatch = engine!.dispatch.bind(engine);
(engine as any).dispatch = (msg: any) => {
  originalDispatch(msg);
  // Only sync if the message produces kernel events.
  if (msg.type === 'DocumentSet' || msg.type === 'DocumentRemove' || msg.type === 'Propose' || msg.type === 'GenIRReady' || msg.type === 'DiffApply') {
    syncManager.syncLocalChanges();
  }
};

// Wire data-action buttons.
document.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const action = target.closest("[data-action]")?.getAttribute("data-action");
  if (!action) return;
  switch (action) {
    case "chat-send":
      engine!.dispatch({ type: "ChatSend" });
      break;
    case "chat-clear":
      engine!.dispatch({ type: "ChatClear" });
      break;
    case "toggle-theme":
      engine!.dispatch({ type: "ToggleTheme" });
      break;
    case "new-project":
      localStorage.removeItem("valoric-log");
      window.location.reload();
      break;
    case "toggle-sidebar":
      engine!.dispatch({ type: "ToggleSidebar" });
      break;
    case "undo":
      engine!.dispatch({ type: "Undo" });
      break;
    case "redo":
      engine.dispatch({ type: "Redo" });
      break;
    case "set-section": {
      const section = target.getAttribute("data-section");
      if (section === "workspace" || section === "chat" || section === "generate" || section === "diff" || section === "history" || section === "export") {
        engine.dispatch({ type: "SetSection", section });
      }
      break;
    }
    case "export-select": {
      const exportTarget = target.getAttribute("data-target");
      if (exportTarget === "typescript" || exportTarget === "rust" || exportTarget === "swift" || exportTarget === "html") {
        engine.dispatch({ type: "ExportSelect", target: exportTarget });
      }
      break;
    }
    case "export-copy": {
      const exportOutput = target.closest("[data-region='export-output']");
      const pre = exportOutput?.querySelector("pre");
      if (pre?.textContent) {
        navigator.clipboard.writeText(pre.textContent).then(() => {
          const btn = target.closest("button");
          if (btn) {
            const original = btn.textContent;
            btn.textContent = "Copied!";
            setTimeout(() => { btn.textContent = original; }, 1500);
          }
        }).catch(() => {});
      }
      break;
    }
    case "history-select": {
      const eventId = target.getAttribute("data-event-id") || null;
      engine.dispatch({ type: "HistorySelect", id: eventId });
      break;
    }
    case "select-element": {
      const id = target.getAttribute("data-element-id");
      if (id) engine.dispatch({ type: "SelectPath", path: id });
      break;
    }
    case "element-remove": {
      const id = engine.current().selectedPath;
      if (id) engine.dispatch({ type: "ElementRemove", id });
      break;
    }
    case "gen-start":
      engine.dispatch({ type: "GenStart" });
      break;
    case "load-example": {
      const actionEl = target.closest("[data-action]");
      const exampleId = actionEl?.getAttribute("data-example-id");
      const example = examples.find((e) => e.id === exampleId);
      if (example) {
        const result = buildGenerationResult(example.doc);
        engine.dispatch({ type: "GenIRReady", result });
        engine.dispatch({ type: "SetSection", section: "workspace" });
      }
      break;
    }
    case "gen-reset":
      engine.dispatch({ type: "GenReset" });
      break;
    case "gen-set-mode": {
      const mode = target.getAttribute("data-mode");
      if (mode === "greenfield" || mode === "brownfield") {
        engine.dispatch({ type: "GenSetMode", mode });
      }
      break;
    }
    case "gen-set-scope": {
      const scope = target.getAttribute("data-scope");
      if (scope === "minimal" || scope === "standard" || scope === "comprehensive") {
        engine.dispatch({ type: "GenSetScope", scope });
      }
      break;
    }
    case "gen-set-length": {
      const length = target.getAttribute("data-length");
      if (length === "brief" || length === "standard" || length === "detailed") {
        engine.dispatch({ type: "GenSetLength", length });
      }
      break;
    }
    case "diff-load": {
      const original = (document.querySelector('[data-bind="diff-original"]') as HTMLTextAreaElement)?.value || "";
      const modified = (document.querySelector('[data-bind="diff-modified"]') as HTMLTextAreaElement)?.value || "";
      engine.dispatch({ type: "DiffLoad", original, modified });
      break;
    }
    case "diff-apply":
      engine.dispatch({ type: "DiffApply" });
      break;
    case "diff-reject":
      engine.dispatch({ type: "DiffReject" });
      break;
  }
});

// Wire prompt input.
document.addEventListener("input", (e) => {
  const target = e.target as HTMLInputElement | HTMLTextAreaElement;
  const bind = target.getAttribute("data-bind");
  if (bind === "prompt") {
    engine.dispatch({ type: "SetPrompt", text: target.value });
  } else if (bind === "gen-prompt") {
    engine.dispatch({ type: "SetGenPrompt", text: target.value });
  } else if (bind === "history-filter") {
    engine.dispatch({ type: "HistoryFilter", filter: target.value });
  } else if (bind === "diff-original" || bind === "diff-modified") {
    // Diff inputs are handled by the diff-load button, not live.
  }
  const action = target.getAttribute("data-action");
  if (action === "inspector-set") {
    const path = target.getAttribute("data-path") ?? "";
    const field = target.getAttribute("data-field") ?? "v";
    const value = Number(target.value);
    if (path && Number.isFinite(value)) {
      engine.dispatch({ type: "DocumentSet", path, field, value, writer: "human" });
    }
  }
});

// Expose for devtools.
(window as unknown as { engine: Engine }).engine = engine;
