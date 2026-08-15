// SDF Renderer — WebGL2-accelerated scene graph drawing.
//
// This is the "gaming rendering" layer: every shape is a signed distance
// function evaluated per-pixel in a fragment shader. The result is
// resolution-independent, anti-aliased shapes with real-time drop shadows,
// gradients, and borders — all running on the GPU at 60fps.
//
// Pipeline:
//   SceneGraph → flatten() → drawCalls() → shaderProgram → WebGL2 → Canvas
//
// The renderer batches draw calls by shader to minimize state changes.
// Text is rendered via canvas texture upload (simpler than SDF font atlas
// for dynamic content). Shapes are rendered via SDF fragment shaders.

import type { Scene, SceneNode } from "./scene-graph.js";

const VERT_SHADER = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
uniform vec2 u_resolution;
uniform vec2 u_offset;
uniform vec2 u_size;

void main() {
  v_uv = a_uv;
  vec2 pos = u_offset + a_pos * u_size;
  vec2 clip = (pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const FRAG_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform vec4 u_fill;
uniform vec4 u_border;
uniform float u_borderWidth;
uniform float u_cornerRadius;
uniform vec2 u_size;
uniform vec4 u_shadow;
uniform vec2 u_shadowOffset;
uniform float u_shadowBlur;
uniform float u_opacity;
uniform int u_shape; // 0=roundrect, 1=circle, 2=rect

float sdRoundRect(vec2 p, vec2 b, float r) {
  vec2 d = abs(p) - b + vec2(r);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - r;
}

void main() {
  vec2 p = (v_uv - 0.5) * u_size;
  float d;
  
  if (u_shape == 1) {
    d = length(p) - min(u_size.x, u_size.y) * 0.5;
  } else if (u_shape == 2) {
    vec2 d2 = abs(p) - u_size * 0.5;
    d = min(max(d2.x, d2.y), 0.0) + length(max(d2, 0.0));
  } else {
    d = sdRoundRect(p, u_size * 0.5, u_cornerRadius);
  }
  
  // Anti-aliased edge using smoothstep on the SDF.
  float aa = 1.0; // 1px anti-aliasing
  float fillAlpha = 1.0 - smoothstep(-aa, aa, d);
  
  // Border: alpha is high where |d| < borderWidth.
  float borderAlpha = smoothstep(-u_borderWidth - aa, -u_borderWidth + aa, d) 
                     * (1.0 - smoothstep(-aa, aa, d));
  
  // Shadow: offset SDF evaluation.
  float shadowD = sdRoundRect(p - u_shadowOffset, u_size * 0.5, u_cornerRadius);
  float shadowAlpha = (1.0 - smoothstep(-u_shadowBlur, u_shadowBlur, shadowD)) * u_shadow.a;
  shadowAlpha *= step(0.001, u_shadowBlur); // skip if no shadow
  
  // Compose: shadow behind, fill, then border.
  vec4 col = vec4(u_shadow.rgb, shadowAlpha * u_opacity);
  col = mix(col, vec4(u_fill.rgb, fillAlpha * u_opacity), fillAlpha);
  col = mix(col, vec4(u_border.rgb, borderAlpha * u_opacity), borderAlpha);
  
  fragColor = vec4(col.rgb, col.a * u_opacity);
}
`;

const TEXT_VERT_SHADER = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
uniform vec2 u_offset;
uniform vec2 u_size;
uniform vec2 u_resolution;

void main() {
  v_uv = a_uv;
  vec2 pos = u_offset + a_pos * u_size;
  vec2 clip = (pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const TEXT_FRAG_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec4 u_color;

void main() {
  vec4 tex = texture(u_texture, v_uv);
  fragColor = vec4(u_color.rgb, tex.a * u_color.a);
}
`;

function createShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vert = createShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = createShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  if (!program) throw new Error("Failed to create program");
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${log}`);
  }
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  return program;
}

function rgbaToVec4(c: { r: number; g: number; b: number; a: number }): [number, number, number, number] {
  return [c.r, c.g, c.b, c.a];
}

export class SDFRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly shapeProgram: WebGLProgram;
  private readonly textProgram: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly texCache: Map<string, WebGLTexture> = new Map();

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error("WebGL2 not available");
    this.gl = gl;
    this.shapeProgram = createProgram(gl, VERT_SHADER, FRAG_SHADER);
    this.textProgram = createProgram(gl, TEXT_VERT_SHADER, TEXT_FRAG_SHADER);
    
    // Full-screen quad VAO.
    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Failed to create VAO");
    this.vao = vao;
    gl.bindVertexArray(vao);
    
    const vertices = new Float32Array([
      0, 0, 0, 0,
      1, 0, 1, 0,
      0, 1, 0, 1,
      1, 1, 1, 1,
    ]);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    
    // Shape program attribs.
    const aPos = gl.getAttribLocation(this.shapeProgram, "a_pos");
    const aUv = gl.getAttribLocation(this.shapeProgram, "a_uv");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
    
    // Text program attribs.
    const tPos = gl.getAttribLocation(this.textProgram, "a_pos");
    const tUv = gl.getAttribLocation(this.textProgram, "a_uv");
    if (tPos >= 0) {
      gl.enableVertexAttribArray(tPos);
      gl.vertexAttribPointer(tPos, 2, gl.FLOAT, false, 16, 0);
    }
    if (tUv >= 0) {
      gl.enableVertexAttribArray(tUv);
      gl.vertexAttribPointer(tUv, 2, gl.FLOAT, false, 16, 8);
    }
    
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Resize the drawing buffer to match the canvas size and DPR. */
  resize(width: number, height: number, dpr: number): void {
    const gl = this.gl;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (gl.canvas.width !== w || gl.canvas.height !== h) {
      gl.canvas.width = w;
      gl.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  }

  /** Clear the canvas. */
  clear(r = 0.055, g = 0.055, b = 0.063, a = 1.0): void {
    const gl = this.gl;
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Render a scene graph to the canvas. */
  render(scene: Scene): void {
    const gl = this.gl;
    this.resize(scene.width, scene.height, scene.dpr);
    this.clear();
    
    // Flatten scene graph to draw calls.
    const calls: DrawCall[] = [];
    this.flatten(scene.root, calls);
    
    // Sort: shapes first, then text, to minimize shader switches.
    calls.sort((a, b) => (a.kind === "shape" ? 0 : 1) - (b.kind === "shape" ? 0 : 1));
    
    let currentProgram: WebGLProgram | null = null;
    
    for (const call of calls) {
      if (call.kind === "shape") {
        if (currentProgram !== this.shapeProgram) {
          gl.useProgram(this.shapeProgram);
          currentProgram = this.shapeProgram;
        }
        this.drawShape(call);
      } else {
        if (currentProgram !== this.textProgram) {
          gl.useProgram(this.textProgram);
          currentProgram = this.textProgram;
        }
        this.drawText(call);
      }
    }
  }

  private flatten(node: SceneNode, calls: DrawCall[]): void {
    if (node.kind === "shape") {
      calls.push({
        kind: "shape",
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        fill: node.fill,
        border: node.border,
        cornerRadius: node.cornerRadius,
        shape: node.shape === "circle" ? 1 : node.shape === "rect" ? 2 : 0,
        shadow: node.shadow,
        opacity: node.opacity,
      });
    } else if (node.kind === "text") {
      calls.push({
        kind: "text",
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        content: node.content,
        fontFamily: node.fontFamily,
        fontSize: node.fontSize,
        fontWeight: node.fontWeight,
        color: node.color,
        align: node.align,
      });
    }
    
    for (const child of node.children) {
      this.flatten(child, calls);
    }
  }

  private drawShape(call: ShapeDrawCall): void {
    const gl = this.gl;
    const p = this.shapeProgram;
    
    gl.uniform2f(gl.getUniformLocation(p, "u_resolution"), gl.canvas.width, gl.canvas.height);
    gl.uniform2f(gl.getUniformLocation(p, "u_offset"), call.x * (gl.canvas.width / 800), call.y * (gl.canvas.height / 600));
    gl.uniform2f(gl.getUniformLocation(p, "u_size"), call.w * (gl.canvas.width / 800), call.h * (gl.canvas.height / 600));
    
    if (call.fill) {
      const [r, g, b, a] = rgbaToVec4(call.fill);
      gl.uniform4f(gl.getUniformLocation(p, "u_fill"), r, g, b, a);
    } else {
      gl.uniform4f(gl.getUniformLocation(p, "u_fill"), 0, 0, 0, 0);
    }
    
    if (call.border) {
      const [r, g, b, a] = rgbaToVec4(call.border.color);
      gl.uniform4f(gl.getUniformLocation(p, "u_border"), r, g, b, a);
      gl.uniform1f(gl.getUniformLocation(p, "u_borderWidth"), call.border.width);
    } else {
      gl.uniform4f(gl.getUniformLocation(p, "u_border"), 0, 0, 0, 0);
      gl.uniform1f(gl.getUniformLocation(p, "u_borderWidth"), 0);
    }
    
    gl.uniform1f(gl.getUniformLocation(p, "u_cornerRadius"), call.cornerRadius);
    gl.uniform1f(gl.getUniformLocation(p, "u_opacity"), call.opacity);
    gl.uniform1i(gl.getUniformLocation(p, "u_shape"), call.shape);
    
    if (call.shadow) {
      const [r, g, b, a] = rgbaToVec4(call.shadow.color);
      gl.uniform4f(gl.getUniformLocation(p, "u_shadow"), r, g, b, a);
      gl.uniform2f(gl.getUniformLocation(p, "u_shadowOffset"), call.shadow.offsetX, call.shadow.offsetY);
      gl.uniform1f(gl.getUniformLocation(p, "u_shadowBlur"), call.shadow.blur);
    } else {
      gl.uniform4f(gl.getUniformLocation(p, "u_shadow"), 0, 0, 0, 0);
      gl.uniform2f(gl.getUniformLocation(p, "u_shadowOffset"), 0, 0);
      gl.uniform1f(gl.getUniformLocation(p, "u_shadowBlur"), 0);
    }
    
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawText(call: TextDrawCall): void {
    const gl = this.gl;
    const p = this.textProgram;
    
    const texture = this.getTextTexture(call);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(gl.getUniformLocation(p, "u_texture"), 0);
    
    const [r, g, b, a] = rgbaToVec4(call.color);
    gl.uniform4f(gl.getUniformLocation(p, "u_color"), r, g, b, a);
    
    gl.uniform2f(gl.getUniformLocation(p, "u_resolution"), gl.canvas.width, gl.canvas.height);
    gl.uniform2f(gl.getUniformLocation(p, "u_offset"), call.x * (gl.canvas.width / 800), call.y * (gl.canvas.height / 600));
    gl.uniform2f(gl.getUniformLocation(p, "u_size"), call.w * (gl.canvas.width / 800), call.h * (gl.canvas.height / 600));
    
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private getTextTexture(call: TextDrawCall): WebGLTexture {
    const key = `${call.fontFamily}-${call.fontSize}-${call.fontWeight}-${call.content}-${call.align}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;
    
    // Render text to an offscreen 2D canvas, then upload as texture.
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context failed");
    
    const scale = 2; // render at 2x for crisp text
    const w = Math.max(call.w * scale, call.fontSize * call.content.length);
    const h = Math.max(call.h * scale, call.fontSize * 2);
    canvas.width = w;
    canvas.height = h;
    
    ctx.clearRect(0, 0, w, h);
    ctx.font = `${call.fontWeight} ${call.fontSize * scale}px ${call.fontFamily}`;
    ctx.fillStyle = "white";
    ctx.textAlign = call.align;
    ctx.textBaseline = "middle";
    
    const x = call.align === "center" ? w / 2 : call.align === "right" ? w : 0;
    ctx.fillText(call.content, x, h / 2);
    
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) throw new Error("Failed to create texture");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    
    this.texCache.set(key, texture);
    return texture;
  }

  /** Clean up GPU resources. */
  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.shapeProgram);
    gl.deleteProgram(this.textProgram);
    gl.deleteVertexArray(this.vao);
    for (const tex of this.texCache.values()) {
      gl.deleteTexture(tex);
    }
    this.texCache.clear();
  }
}

type ShapeDrawCall = {
  kind: "shape";
  x: number;
  y: number;
  w: number;
  h: number;
  fill: { r: number; g: number; b: number; a: number } | null;
  border: { color: { r: number; g: number; b: number; a: number }; width: number } | null;
  cornerRadius: number;
  shape: number;
  shadow: { offsetX: number; offsetY: number; blur: number; spread: number; color: { r: number; g: number; b: number; a: number }; inset: boolean } | undefined;
  opacity: number;
};

type TextDrawCall = {
  kind: "text";
  x: number;
  y: number;
  w: number;
  h: number;
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: { r: number; g: number; b: number; a: number };
  align: "left" | "center" | "right";
};

type DrawCall = ShapeDrawCall | TextDrawCall;
