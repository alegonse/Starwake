# Earth map tool

Makes `public/textures/earth.png`, Starwake's flat, cartoon-style map of
Earth.

- Coastlines come from [Natural Earth](https://www.naturalearthdata.com/)
  (public domain), via the `world-atlas` npm package.
- Deserts, steppes, forests, tundra and ice are our own rough approximations,
  drawn as simple shapes in `make-map.py`.

To rebuild the map (only needed if the style changes):

```bash
npm install --no-save world-atlas@2 topojson-client@3
node tools/earth-map/extract-land.mjs node_modules/world-atlas/land-50m.json /tmp/land-rings.json
python3 tools/earth-map/make-map.py /tmp/land-rings.json public/textures/earth.png
```
