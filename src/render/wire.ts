import {
  BufferGeometry,
  Color,
  EdgesGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

/** All line materials, so their resolution can follow the window size. */
const lineMaterials = new Set<{ mat: LineMaterial; width: number }>();
let pixelRatio = 1;

export function setLineResolution(width: number, height: number, ratio: number): void {
  pixelRatio = ratio;
  for (const { mat, width: w } of lineMaterials) {
    mat.resolution.set(width * ratio, height * ratio);
    mat.linewidth = w * ratio;
  }
}

export function lineMaterial(color: number | Color, width = 1.6): LineMaterial {
  const mat = new LineMaterial({ color, linewidth: width * pixelRatio, worldUnits: false });
  lineMaterials.add({ mat, width });
  return mat;
}

/** Dark fill shared by all wireframe objects: it hides lines behind them. */
const fillMaterial = new MeshBasicMaterial({
  color: 0x03050b,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});

/**
 * A wireframe object with hidden lines removed: a dark solid body
 * (which blocks anything behind it) plus antialiased glowing edges.
 */
export function wireObject(
  geometry: BufferGeometry,
  color: number,
  options: { width?: number; edgeAngle?: number } = {},
): Group {
  const group = new Group();
  group.add(new Mesh(geometry, fillMaterial));
  const edges = new EdgesGeometry(geometry, options.edgeAngle ?? 8);
  const lines = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(edges), lineMaterial(color, options.width));
  group.add(lines);
  return group;
}
