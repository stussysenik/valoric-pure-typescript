// SDF Canvas — integrates the SDF renderer into the web app.
//
// This component creates a WebGL canvas and uses the SDF renderer to draw
// IR documents. The canvas is appended to the workspace view and re-renders
// whenever the model's irDoc changes.
//
// The SDF canvas replaces the DOM-based IR preview with GPU-accelerated
// rendering: crisp shapes at any resolution, anti-aliased edges, drop
// shadows, and real-time text rendering — all running on the GPU at 60fps.

import type { IRDocument } from "@valoric/core";
import { irToScene } from "@valoric/sdf";
import { SDFRenderer } from "@valoric/sdf";

export class SDFCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: SDFRenderer;
  private currentScene: ReturnType<typeof irToScene> | null = null;

  constructor(width: number, height: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.style.borderRadius = "6px";
    this.renderer = new SDFRenderer(this.canvas);
  }

  /** Render an IR document to the canvas. */
  render(irDoc: IRDocument): void {
    this.currentScene = irToScene(irDoc, this.canvas.width, this.canvas.height);
    this.renderer.render(this.currentScene);
  }

  /** Resize the canvas and re-render if there's a current scene. */
  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    if (this.currentScene) {
      this.renderer.render(this.currentScene);
    }
  }

  /** Get the canvas element to append to the DOM. */
  getElement(): HTMLCanvasElement {
    return this.canvas;
  }

  /** Clean up GPU resources. */
  dispose(): void {
    this.renderer.dispose();
  }
}
