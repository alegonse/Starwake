import {
  BufferGeometry,
  Color,
  EdgesGeometry,
  Group,
  InterleavedBufferAttribute,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { SmoothSurface } from './surfaces';

/** Default line width in CSS pixels: fine, like a vector illustration. */
export const LINE_WIDTH = 0.28;

/**
 * Haze for wireframe objects: instead of tinting towards a colour, distant
 * lines and bodies become see-through, so they melt into whatever is behind
 * them (space or the planet). Uses the scene's fog settings.
 */
const HAZE_FRAGMENT = /* glsl */ `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float hazeAmount = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float hazeAmount = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    #ifdef SOLID_HAZE
      // Solid bodies stay solid up close and only turn see-through once
      // their lines have mostly faded, so you never see a planet through
      // the station's hull.
      hazeAmount = hazeAmount * hazeAmount * hazeAmount * hazeAmount;
    #endif
    gl_FragColor.a *= 1.0 - hazeAmount;
  #endif
`;

/**
 * Make a material fade out (rather than darken) with distance. Lines fade
 * with the haze; `solid` surfaces (the dark fill of ships and the station)
 * fade much later.
 */
export function fadeWithHaze<T extends Material>(mat: T, solid = false): T {
  (mat as unknown as { fog: boolean }).fog = true;
  mat.transparent = true;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      (solid ? '#define SOLID_HAZE\n' : '') + HAZE_FRAGMENT,
    );
  };
  mat.customProgramCacheKey = () => (solid ? 'haze-fade-solid' : 'haze-fade');
  return mat;
}

/** All line materials, so their resolution can follow the window size. */
const lineMaterials = new Set<{ mat: LineMaterial; width: number }>();
let pixelRatio = 1;
let viewWidth = 1;
let viewHeight = 1;

export function setLineResolution(width: number, height: number, ratio: number): void {
  pixelRatio = ratio;
  viewWidth = width;
  viewHeight = height;
  for (const { mat, width: w } of lineMaterials) {
    mat.resolution.set(width * ratio, height * ratio);
    applyWidth(mat, w);
  }
}

/**
 * Lines thinner than one physical pixel break up into dots, so they are drawn
 * one pixel wide but fainter in proportion: they read as thinner, yet stay
 * continuous and crisp.
 */
function applyWidth(mat: LineMaterial, width: number): void {
  const device = width * pixelRatio;
  // Always transparent: lines also fade out with distance (haze).
  mat.transparent = true;
  if (device < 1) {
    mat.linewidth = 1;
    mat.opacity = Math.max(0.35, device);
  } else {
    mat.linewidth = device;
    mat.opacity = 1;
  }
}

export function lineMaterial(color: number | Color, width = LINE_WIDTH): LineMaterial {
  const mat = fadeWithHaze(new LineMaterial({ color, linewidth: 1, worldUnits: false }));
  applyWidth(mat, width);
  mat.resolution.set(viewWidth * pixelRatio, viewHeight * pixelRatio);
  lineMaterials.add({ mat, width });
  return mat;
}

/**
 * A line material for short-lived things (beams, debris). Not tracked for
 * window resizes, so it can be thrown away; it uses the current resolution.
 */
export function transientLineMaterial(color: number | Color, width = LINE_WIDTH): LineMaterial {
  const mat = fadeWithHaze(new LineMaterial({ color, linewidth: 1, worldUnits: false }));
  applyWidth(mat, width);
  mat.transparent = true;
  mat.resolution.set(viewWidth * pixelRatio, viewHeight * pixelRatio);
  return mat;
}

/** Current drawing size in CSS pixels and the device pixel ratio. */
export function currentResolution(): { width: number; height: number; ratio: number } {
  return { width: viewWidth, height: viewHeight, ratio: pixelRatio };
}

/** Dark fill shared by all wireframe objects: it hides lines behind them. */
const fillMaterial = fadeWithHaze(
  new MeshBasicMaterial({
    color: 0x03050b,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  }),
  true,
);

/**
 * Outline of a smooth, curved object as seen from the camera.
 *
 * A curved surface has no real edges, so its outline depends on where you
 * look from: it is where the surface turns from facing you to facing away.
 * Every frame we find those places on a finely divided mesh and draw them,
 * which gives smooth, clean arcs from any angle.
 */
export class Silhouette {
  readonly lines: LineSegments2;
  private readonly geometry: LineSegmentsGeometry;
  private readonly buffer: Float32Array;
  private readonly positions: Float32Array;
  /** Per edge: vertex a, vertex b, face 1, face 2. */
  private readonly edges: Int32Array;
  private readonly faceNormals: Float32Array;
  private readonly faceCentres: Float32Array;
  private readonly facing: Uint8Array;
  private readonly local = new Vector3();

  constructor(source: BufferGeometry, color: number, width = LINE_WIDTH) {
    // Weld duplicated vertices (at seams) so neighbouring faces share edges.
    const bare = new BufferGeometry();
    bare.setAttribute('position', source.getAttribute('position'));
    if (source.getIndex()) bare.setIndex(source.getIndex());
    const g = mergeVertices(bare, 1e-3);
    const pos = g.getAttribute('position').array as Float32Array;
    const index = g.getIndex()!.array;
    this.positions = new Float32Array(pos);

    const faceCount = index.length / 3;
    this.faceNormals = new Float32Array(faceCount * 3);
    this.faceCentres = new Float32Array(faceCount * 3);
    this.facing = new Uint8Array(faceCount);
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const edgeFaces = new Map<number, number[]>();
    const vertexCount = pos.length / 3;
    for (let f = 0; f < faceCount; f++) {
      const ia = index[f * 3];
      const ib = index[f * 3 + 1];
      const ic = index[f * 3 + 2];
      a.fromArray(pos, ia * 3);
      b.fromArray(pos, ib * 3);
      c.fromArray(pos, ic * 3);
      const n = new Vector3().subVectors(c, b).cross(new Vector3().subVectors(a, b)).normalize();
      this.faceNormals.set([n.x, n.y, n.z], f * 3);
      this.faceCentres.set([(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3], f * 3);
      for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]]) {
        const key = Math.min(u, v) * vertexCount + Math.max(u, v);
        const list = edgeFaces.get(key);
        if (list) list.push(f);
        else edgeFaces.set(key, [f]);
      }
    }
    const edgeList: number[] = [];
    for (const [key, faces] of edgeFaces) {
      if (faces.length !== 2) continue;
      edgeList.push(Math.floor(key / vertexCount), key % vertexCount, faces[0], faces[1]);
    }
    this.edges = new Int32Array(edgeList);

    // One reusable buffer, big enough for every edge at once.
    this.buffer = new Float32Array((this.edges.length / 4) * 6);
    this.geometry = new LineSegmentsGeometry();
    this.geometry.setPositions(this.buffer);
    this.geometry.instanceCount = 0;
    this.lines = new LineSegments2(this.geometry, lineMaterial(color, width));
    this.lines.frustumCulled = false;
  }

  /** Recompute the outline for the current camera position (world space). */
  update(camera: Vector3, object: Object3D): void {
    const local = object.worldToLocal(this.local.copy(camera));
    const n = this.faceNormals;
    const c = this.faceCentres;
    for (let f = 0; f < this.facing.length; f++) {
      const i = f * 3;
      const d = n[i] * (local.x - c[i]) + n[i + 1] * (local.y - c[i + 1]) + n[i + 2] * (local.z - c[i + 2]);
      this.facing[f] = d > 0 ? 1 : 0;
    }
    let count = 0;
    const e = this.edges;
    const p = this.positions;
    const out = this.buffer;
    for (let k = 0; k < e.length; k += 4) {
      if (this.facing[e[k + 2]] === this.facing[e[k + 3]]) continue;
      const va = e[k] * 3;
      const vb = e[k + 1] * 3;
      const o = count * 6;
      out[o] = p[va];
      out[o + 1] = p[va + 1];
      out[o + 2] = p[va + 2];
      out[o + 3] = p[vb];
      out[o + 4] = p[vb + 1];
      out[o + 5] = p[vb + 2];
      count++;
    }
    (this.geometry.getAttribute('instanceStart') as InterleavedBufferAttribute).data.needsUpdate = true;
    this.geometry.instanceCount = count;
  }
}

/**
 * A wireframe object with hidden lines removed: a dark solid body
 * (which blocks anything behind it) plus antialiased edges.
 *
 * - Flat-sided objects draw their real edges (where faces meet at an angle).
 * - With `smooth: true`, curved objects also get a live outline (Silhouette),
 *   and only sharp creases (like the rim of a cylinder) are drawn as edges.
 */
export function wireObject(
  geometry: BufferGeometry,
  color: number,
  options: { width?: number; edgeAngle?: number; smooth?: boolean } = {},
): Group {
  const group = new Group();
  group.add(new Mesh(geometry, fillMaterial));
  const edgeAngle = options.edgeAngle ?? (options.smooth ? 35 : 8);
  const edges = new EdgesGeometry(geometry, edgeAngle);
  if (edges.getAttribute('position').count > 0) {
    group.add(new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(edges), lineMaterial(color, options.width)));
  }
  if (options.smooth) {
    const outline = new Silhouette(geometry, color, options.width);
    group.add(outline.lines);
    group.userData.silhouette = outline;
  }
  return group;
}

/**
 * A smooth surface in the "NURBS model" style: dark body, exact curve lines
 * showing the surface's topology, and a live outline. See surfaces.ts.
 */
export function smoothObject(surface: SmoothSurface, color: number, width = LINE_WIDTH): Group {
  const group = new Group();
  group.add(new Mesh(surface.fill, fillMaterial));
  const curves = new LineSegmentsGeometry();
  curves.setPositions(surface.curves);
  group.add(new LineSegments2(curves, lineMaterial(color, width)));
  const outline = new Silhouette(surface.outline, color, width);
  group.add(outline.lines);
  group.userData.silhouette = outline;
  return group;
}

/** Update the live outlines of every smooth object under `root`. */
export function updateSilhouettes(root: Object3D, camera: Vector3): void {
  root.traverse((obj) => {
    const outline = obj.userData.silhouette as Silhouette | undefined;
    if (outline) outline.update(camera, obj);
  });
}
