## Escape to Jungle assets

The Flooded Gate reuses the textured rainforest kit and adds original geometry for the pressure plate, guide rails, chain, sluice, drawbridge, and ranger clearing. The collision layout and the block builder read the same [level definition](../../../src/Games/EscapeToJungle/floodedGate.json). The ranger retains the Run clip for older uses and also includes Walk from the original explorer rig.

- **Wild boar by Animundo (animundo.app), CC BY 4.0.** The bundled copy uses Meshopt compression. The 800 triangles and the eat, idle, run, sleep, and walk clips are retained. The scene uses idle and walk. [Model and attribution](https://animundo.app/en-us/animals/wild_boar/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Kingfisher and monkey by Mint, CC0 1.0.** Both are static perches. The mobile copies retain the base color, normal, and metallic-roughness maps, resized to 512 pixels maximum. The kingfisher uses 3,676 triangles and the monkey uses 4,344. [Kingfisher](https://mint.gg/free-3d-models/common-kingfisher) · [Monkey](https://mint.gg/free-3d-models/monkey)
- **Cover art.** The [Games card illustration](../../../src/assets/game/escape-to-jungle/cover.jpg) was created with the built-in ImageGen tool and encoded as a JPEG. It is key art for the level.

### Rebuild Escape to Jungle

Download the licensed wildlife GLBs as boar.glb, kingfisher.glb, and monkey.glb from the source pages above into a local work directory. The imported GLBs and original source models stay outside the app. The earlier Jungle Run rebuild commands set up the asset tools used here.

```powershell
python scripts/build_escape_to_jungle.py
node scripts/prepare_jungle_run_graphics.mjs $jungleTools $jungleSources --ranger-only
node scripts/prepare_escape_wildlife.mjs $jungleTools $wildlifeDownloads
```

The cover prompt was:

> Create landscape 3:2 environmental cover art for the original mobile 3D puzzle adventure Escape to Jungle, level The Flooded Gate. Textured realistic-stylized isometric-to-eye-level game key art with physically believable mossy stone, deep rainforest layers, hazy filtered morning light. A weathered abandoned jungle waterworks service gate, a bronze chain and timber crate in the yard, and a weathered narrow drawbridge above luminous teal sluice water beyond. Put the clearly readable gate and teal drawbridge on the right two-thirds and preserve a broad low-contrast shaded deep-green left third for separately rendered title text. Art must crop well into a wide short game card. Grounded mobile game visual style, muted olive moss and warm bronze, turquoise water as the single bright accent. No words, letters, symbols, graphic layout, frame, logo, UI, people, weapons or recognizable existing-game assets. Full bleed.
