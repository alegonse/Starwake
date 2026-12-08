// Turn Natural Earth's land outlines (public domain, via the world-atlas
// package) into plain lists of [longitude, latitude] rings.
// Usage: node extract-land.mjs <path to land-50m.json> <output.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const [input, output] = process.argv.slice(2);
const topo = JSON.parse(readFileSync(input, 'utf8'));
const land = feature(topo, topo.objects.land);
const rings = [];
for (const f of land.features ?? [land]) {
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of polys) for (const ring of poly) rings.push(ring);
}
writeFileSync(output, JSON.stringify(rings));
console.log(`${rings.length} rings`);
