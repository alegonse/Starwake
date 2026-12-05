import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { STATION_GEOMETRY } from '../sim/world';
import { wireObject } from './wire';

/** Palette for wireframe lines. */
export const COLORS = {
  station: 0x8fe8ff,
  stationAccent: 0xffd27a,
  courier: 0x9dffb0,
  freighter: 0xffb86b,
  engine: 0xff9a3c,
};

const pts = (list: number[][]) => list.map(([x, y, z]) => new Vector3(x, y, z));
/** Mirror points across the ship's centre line (x -> -x). */
const mirrored = (list: number[][]) => pts([...list, ...list.filter(([x]) => x !== 0).map(([x, y, z]) => [-x, y, z])]);

function engineGlow(width: number, height: number, z: number, x = 0): Mesh {
  const glow = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ color: COLORS.engine, blending: AdditiveBlending, transparent: true, depthWrite: false }),
  );
  glow.position.set(x, 0, z);
  return glow;
}

/** Courier: a small, fast arrowhead. Nose points to -Z. About 40 m long. */
export function makeCourier(): Group {
  const hull = new ConvexGeometry(
    mirrored([
      [0, 0, -24],
      [0, 4.5, 4],
      [0, -3, 6],
      [15, -0.5, 13],
      [6, 3, 13],
      [6, -2.5, 13],
      [3.5, 1, -8],
    ]),
  );
  const g = wireObject(hull, COLORS.courier);
  g.add(engineGlow(7, 3, 13.3, 0));
  return g;
}

/** Freighter: a long, boxy hauler with a stepped nose. About 90 m long. */
export function makeFreighter(): Group {
  const hull = new ConvexGeometry(
    mirrored([
      [7, 5, -46],
      [7, -5, -46],
      [13, 9, -30],
      [13, -9, -30],
      [16, 10, 34],
      [16, -10, 34],
      [11, 13, 20],
      [11, -12, 28],
    ]),
  );
  const g = wireObject(hull, COLORS.freighter);
  // Cargo pods along the spine.
  for (const z of [-14, 4, 22]) {
    const pod = wireObject(new BoxGeometry(14, 7, 14), COLORS.freighter);
    pod.position.set(0, 15.5, z);
    g.add(pod);
  }
  g.add(engineGlow(9, 6, 34.4, -7), engineGlow(9, 6, 34.4, 7));
  return g;
}

/**
 * Ostara Ring: a spinning wheel station. Its axis is local Z; the docking
 * slot is on the hub's +Z face.
 */
export function makeStation(): Group {
  const s = STATION_GEOMETRY;
  const g = new Group();

  // Round parts are finely divided so their outlines are smooth arcs.
  const hub = new CylinderGeometry(s.hubRadius, s.hubRadius, s.hubLength, 96, 1);
  hub.rotateX(Math.PI / 2);
  g.add(wireObject(hub, COLORS.station, { smooth: true }));

  // Hub collars where the spokes join.
  const collar = new CylinderGeometry(s.hubRadius * 1.25, s.hubRadius * 1.25, 50, 96, 1);
  collar.rotateX(Math.PI / 2);
  g.add(wireObject(collar, COLORS.station, { smooth: true }));

  const ring = new TorusGeometry(s.ringRadius, s.ringTube, 40, 160);
  g.add(wireObject(ring, COLORS.station, { smooth: true }));

  const spokeLen = s.ringRadius - s.hubRadius * 1.25;
  for (let i = 0; i < 4; i++) {
    const spoke = wireObject(new BoxGeometry(26, spokeLen, 26), COLORS.station);
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const r = s.hubRadius * 1.25 + spokeLen / 2;
    spoke.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    spoke.rotation.z = a - Math.PI / 2;
    g.add(spoke);
  }

  // Docking slot: a glowing letterbox on the front of the hub.
  const slot = new Mesh(
    new PlaneGeometry(80, 22),
    new MeshBasicMaterial({ color: COLORS.stationAccent, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  slot.position.set(0, 0, s.hubLength / 2 + 0.6);
  g.add(slot);

  // Guide lights around the slot.
  const lightMat = new MeshBasicMaterial({ color: COLORS.stationAccent });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const light = new Mesh(new BoxGeometry(6, 6, 2), lightMat);
    light.position.set(Math.cos(a) * 70, Math.sin(a) * 70, s.hubLength / 2 + 1);
    g.add(light);
  }

  // Habitat windows along the ring: small warm lights.
  const windowMat = new MeshBasicMaterial({ color: 0xfff1c2 });
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * Math.PI * 2;
    const w = new Mesh(new BoxGeometry(10, 4, 1), windowMat);
    const r = s.ringRadius;
    w.position.set(Math.cos(a) * r, Math.sin(a) * r, s.ringTube + 0.5);
    w.rotation.z = a;
    g.add(w);
  }
  return g;
}
