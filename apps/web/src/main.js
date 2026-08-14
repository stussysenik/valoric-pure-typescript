import { Engine, seedEvents } from "@valoric/core";
import { MemoryKernel } from "@valoric/kernel";
import { renderViewTree } from "./dom-renderer.js";
const kernel = MemoryKernel.empty();
const engine = new Engine({
    kernel,
    runtime: {
        persist: async (log) => {
            try {
                localStorage.setItem("valoric-log", log);
            }
            catch { /* noop */ }
        },
        now: () => performance.now(),
    },
    onRender: (tree) => {
        const root = document.getElementById("app");
        if (root)
            renderViewTree(root, tree);
    },
});
// Seed the document with demo events on startup.
for (const evt of seedEvents())
    engine.dispatch(evt);
// Wire data-action buttons.
document.addEventListener("click", (e) => {
    const target = e.target;
    const action = target.closest("[data-action]")?.getAttribute("data-action");
    if (!action)
        return;
    switch (action) {
        case "chat-send":
            engine.dispatch({ type: "ChatSend" });
            break;
        case "chat-clear":
            engine.dispatch({ type: "ChatClear" });
            break;
        case "toggle-theme":
            engine.dispatch({ type: "ToggleTheme" });
            break;
        case "toggle-sidebar":
            engine.dispatch({ type: "ToggleSidebar" });
            break;
        case "undo":
            engine.dispatch({ type: "Undo" });
            break;
        case "redo":
            engine.dispatch({ type: "Redo" });
            break;
        case "set-section": {
            const section = target.getAttribute("data-section");
            if (section === "chat" || section === "generate" || section === "diff" || section === "history") {
                engine.dispatch({ type: "SetSection", section });
            }
            break;
        }
        case "history-select": {
            const eventId = target.getAttribute("data-event-id") || null;
            engine.dispatch({ type: "HistorySelect", id: eventId });
            break;
        }
        case "gen-start":
            engine.dispatch({ type: "GenStart" });
            break;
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
            const original = document.querySelector('[data-bind="diff-original"]')?.value || "";
            const modified = document.querySelector('[data-bind="diff-modified"]')?.value || "";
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
    const target = e.target;
    const bind = target.getAttribute("data-bind");
    if (bind === "prompt") {
        engine.dispatch({ type: "SetPrompt", text: target.value });
    }
    else if (bind === "history-filter") {
        engine.dispatch({ type: "HistoryFilter", filter: target.value });
    }
    else if (bind === "diff-original" || bind === "diff-modified") {
        // Diff inputs are handled by the diff-load button, not live.
    }
});
// Expose for devtools.
window.engine = engine;
//# sourceMappingURL=main.js.map