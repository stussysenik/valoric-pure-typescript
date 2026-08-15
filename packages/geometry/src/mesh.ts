// Triangle mesh — the output of the geometry fold.
//
// A NURBS surface tessellated becomes a triangle mesh. This is the
// universal format that every 3D renderer (Three.js, Blender, USD, glTF)
// consumes. The mesh is plain immutable data — the renderer decides how
// to draw it.

import { type Vec3, v3 } from "./vec.js";

export interface Vertex {
  readonly position: Vec3;
  readonly normal: Vec3;
  readonly uv: { readonly u: number; readonly v: number };
}

export interface Triangle {
  readonly i0: number;
  readonly i1: number;
  readonly i2: number;
}

export interface Mesh {
  readonly vertices: readonly Vertex[];
  readonly triangles: readonly Triangle[];
}

/**
 * Build a triangle mesh from a tessellated NURBS surface grid.
 * grid[i][j] is the point at parameter (u_i, v_j).
 */
export function gridToMesh(
  grid: readonly (readonly Vec3[])[],
  uSegments: number,
  vSegments: number
): Mesh {
  const vertices: Vertex[] = [];
  const triangles: Triangle[] = [];

  // Create vertices from the grid.
  for (let i = 0; i <= uSegments; i++) {
    for (let j = 0; j <= vSegments; j++) {
      const p = grid[i]![j]!;
      const u = j / vSegments;
      const v = i / uSegments;

      vertices.push({
        position: p,
        normal: v3(0, 0, 1), // Placeholder — computed below
        uv: { u, v },
      });
    }
  }

  // Create two triangles per grid cell.
  for (let i = 0; i < uSegments; i++) {
    for (let j = 0; j < vSegments; j++) {
      const a = i * (vSegments + 1) + j;
      const b = a + 1;
      const c = (i + 1) * (vSegments + 1) + j;
      const d = c + 1;

      triangles.push({ i0: a, i1: c, i2: b });
      triangles.push({ i0: b, i1: c, i2: d });
    }
  }

  // Compute per-vertex normals by averaging adjacent face normals.
  const normals: Vec3[] = vertices.map(() => v3(0, 0, 0));
  for (const tri of triangles) {
    const p0 = vertices[tri.i0]!.position;
    const p1 = vertices[tri.i1]!.position;
    const p2 = vertices[tri.i2]!.position;

    const e1 = v3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    const e2 = v3(p2.x - p0.x, p2.y - p0.y, p2.z - p0.z);
    const n = v3(
      e1.y * e2.z - e1.z * e2.y,
      e1.z * e2.x - e1.x * e2.z,
      e1.x * e2.y - e1.y * e2.x
    );

    normals[tri.i0] = v3(normals[tri.i0]!.x + n.x, normals[tri.i0]!.y + n.y, normals[tri.i0]!.z + n.z);
    normals[tri.i1] = v3(normals[tri.i1]!.x + n.x, normals[tri.i1]!.y + n.y, normals[tri.i1]!.z + n.z);
    normals[tri.i2] = v3(normals[tri.i2]!.x + n.x, normals[tri.i2]!.y + n.y, normals[tri.i2]!.z + n.z);
  }

  // Normalize the accumulated normals.
  const normalizedNormals = normals.map(n => {
    const len = Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z);
    if (len < 1e-10) return v3(0, 0, 1);
    return v3(n.x / len, n.y / len, n.z / len);
  });

  return {
    vertices: vertices.map((v, i) => ({
      position: v.position,
      normal: normalizedNormals[i]!,
      uv: v.uv,
    })),
    triangles,
  };
}

/**
 * Generate Wavefront OBJ format from a mesh.
 * This is the simplest 3D file format — readable by Blender, Three.js, etc.
 */
export function meshToObj(mesh: Mesh): string {
  const lines: string[] = [];

  for (const v of mesh.vertices) {
    lines.push(`v ${v.position.x} ${v.position.y} ${v.position.z}`);
  }
  for (const v of mesh.vertices) {
    lines.push(`vn ${v.normal.x} ${v.normal.y} ${v.normal.z}`);
  }
  for (const v of mesh.vertices) {
    lines.push(`vt ${v.uv.u} ${v.uv.v}`);
  }
  for (const t of mesh.triangles) {
    const a = t.i0 + 1;
    const b = t.i1 + 1;
    const c = t.i2 + 1;
    lines.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
  }

  return lines.join("\n");
}
