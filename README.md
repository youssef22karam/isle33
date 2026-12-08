# Isle 32 — Watercolour Islands

A WebGPU archipelago (storm sea, surf, rivers, lakes, wetlands, kelp forests, a boat) on its own small
engine. This edition repaints the land: **every tree, plant and blade of grass is now a watercolour
paper-cut** — cheap to draw, lit and shadowed by the scene's own sun.

## What changed

Removed (heavy):

- alpha-tested leaf cards with canvas-painted leaf textures (`FloraTextures.js`, `FloraGeometry.js`)
- the software-baked imposter atlases and their screen-door LOD cross-fade (`Imposter.js`)
- ~20 flora materials and 2 grass materials, each with its own pipelines
- the dense grass: up to 102 000 clumps, ~1.2 million triangles on the high tier

Added (light):

| file | what it is |
| --- | --- |
| `src/isle/vegetation/WatercolorGeometry.js` | the models: leaf *blobs*, folded *fronds*, grass *blades*, trunk / stilt-root *tubes*, faceted *rocks* — palms, broadleaf trees, tree ferns, banana fans, mangroves, bald cypress, snags, shrubs, ferns, sedge, reeds, lily pads, horsetails, cypress knees, logs, boulders, coconuts, grass tufts |
| `src/isle/vegetation/WatercolorMaterial.js` | the one material that paints all of them |
| `src/isle/vegetation/IslandFlora.js` | trees, understory, props: the island's own habitat rules (unchanged) feeding the new models |
| `src/isle/vegetation/GrassCover.js` | the sward: the island's own grass rules (unchanged) feeding painted tufts |

### Why it is light

- **No textures, no alpha test, no `discard`.** Opaque triangles only: early depth rejection in the main
  pass, and no fragment stage at all in the shadow pass.
- **One material, one vertex layout** for all 78 vegetation meshes: one pipeline per pass.
- **Tiny models.** A near palm is 274 triangles, a far tree 9–46, a grass tuft 13 (near) or 3 (far).
- **Levels of detail cut over in the vertex shader**, staggered per plant — nothing fades per pixel.
- **Wind is three sines per vertex**; the shading uses the 5-tap shadow filter, never the 21-load one.
- No load-time texture painting or imposter baking.

Measured on the generated home island (`node tools/flora-place-check.mjs <quality>`), all land vegetation
together, at the busiest spot:

| quality | triangles | of which cast shadows |
| --- | --- | --- |
| high | ~530 000 | ~170 000 |
| balanced | ~320 000 | ~110 000 |
| light | ~130 000 | (shadows off) |

### Why it looks painted

- Light falls in **three flat washes** (shade, light, warm highlight) instead of a smooth gradient.
- The edge between them **wanders like a brush stroke**, and pigment **pools** in a darker line along it.
- **Warm lights, cool shadows**, on top of the real sun and sky colour of the hour (dawn, storm, moonlight
  all carry over), with real cascaded sun shadows from every near and mid-distance plant.
- **Leaves glow** where the sun stands behind them; fronds are folded so one half takes the light.
- Every plant carries a slow **drift of hue** across it — a wash never dries evenly.

## Tools

```
node tools/flora-check.mjs out.png [sunAzimuth] [sunElevation] [sheet|jungle|swamp|beach]
```
Paints the models with a small software rasteriser that mirrors the shader (no GPU needed).

```
npm i --prefix /tmp/wg webgpu
node tools/flora-gpu-check.mjs      # compiles the vegetation pipelines on Dawn's validating null backend
node tools/flora-place-check.mjs    # plants the real island and reports instances / triangles per band
```

## Build

```
npm install
npm run build
```

Sources over 30 KB are also kept as byte parts (`*.parts/`); after editing a whole file run
`node tools/split.mjs`.
