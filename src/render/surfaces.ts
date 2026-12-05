import { BufferGeometry, CylinderGeometry, TorusGeometry } from 'three';

/**
 * A smooth surface drawn in a "NURBS model" style:
 *
 * - `fill`: a dark solid body that hides lines behind it. It sits a hair
 *   inside the true surface, so the lines drawn on the surface are never
 *   hidden by the body's own flat facets.
 * - `outline`: a finely divided copy of the true surface, used to find the
 *   live outline (silhouette) from the camera's point of view.
 * - `curves`: the surface's curve lines (its topology), sampled from the exact
 *   mathematical surface densely enough to read as perfect arcs. Stored as
 *   line segment pairs: x1 y1 z1 x2 y2 z2 ...
 */
export interface SmoothSurface {
  fill: BufferGeometry;
  outline: BufferGeometry;
  curves: Float32Array;
}

/** Points along an exact curve, joined into segment pairs. */
function addCurve(out: number[], samples: number, closed: boolean, point: (t: number) => [number, number, number]): void {
  let prev = point(0);
  const steps = closed ? samples : samples - 1;
  for (let i = 1; i <= steps; i++) {
    const t = closed ? i / samples : i / (samples - 1);
    const p = point(t === 1 && closed ? 0 : t);
    out.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]);
    prev = p;
  }
}

const TAU = Math.PI * 2;
/** Samples per full circle: enough that no straight segment is ever visible. */
const CIRCLE_SAMPLES = 360;

/**
 * Torus around the Z axis, lying in the XY plane.
 * @param rings  curve lines running around the big circle
 * @param meridians  curve lines running around the tube
 */
export function torusSurface(R: number, r: number, rings = 6, meridians = 24): SmoothSurface {
  const curves: number[] = [];
  for (let k = 0; k < rings; k++) {
    const v = (k / rings) * TAU;
    addCurve(curves, CIRCLE_SAMPLES, true, (t) => {
      const u = t * TAU;
      const d = R + r * Math.cos(v);
      return [d * Math.cos(u), d * Math.sin(u), r * Math.sin(v)];
    });
  }
  for (let k = 0; k < meridians; k++) {
    const u = (k / meridians) * TAU;
    addCurve(curves, 96, true, (t) => {
      const v = t * TAU;
      const d = R + r * Math.cos(v);
      return [d * Math.cos(u), d * Math.sin(u), r * Math.sin(v)];
    });
  }
  return {
    fill: new TorusGeometry(R, r * 0.992, 48, 192),
    outline: new TorusGeometry(R, r, 64, 320),
    curves: new Float32Array(curves),
  };
}

/**
 * Cylinder along the Z axis, centred on the origin, with flat end caps.
 * @param rings  circles along its length (always including both rims)
 * @param rulings  straight lines along its length
 */
export function cylinderSurface(radius: number, length: number, rings = 2, rulings = 16): SmoothSurface {
  const curves: number[] = [];
  const half = length / 2;
  const ringCount = Math.max(2, rings);
  for (let k = 0; k < ringCount; k++) {
    const z = -half + (k / (ringCount - 1)) * length;
    addCurve(curves, CIRCLE_SAMPLES, true, (t) => [radius * Math.cos(t * TAU), radius * Math.sin(t * TAU), z]);
  }
  for (let k = 0; k < rulings; k++) {
    const a = (k / rulings) * TAU;
    const x = radius * Math.cos(a);
    const y = radius * Math.sin(a);
    curves.push(x, y, -half, x, y, half);
  }
  // A faint inner circle on each cap suggests the flat face.
  for (const z of [-half, half]) {
    addCurve(curves, CIRCLE_SAMPLES, true, (t) => [radius * 0.86 * Math.cos(t * TAU), radius * 0.86 * Math.sin(t * TAU), z]);
  }

  const fill = new CylinderGeometry(radius * 0.995, radius * 0.995, length * 0.998, 128, 1);
  fill.rotateX(Math.PI / 2);
  // Open-ended for the outline: the rims are already exact curves.
  const outline = new CylinderGeometry(radius, radius, length, 256, 1, true);
  outline.rotateX(Math.PI / 2);
  return { fill, outline, curves: new Float32Array(curves) };
}
