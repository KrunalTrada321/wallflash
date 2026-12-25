# Jungle Run assets

The gameplay kit uses ready-made textured models and photo-based materials. WallFlash assembles them around the route and collision layout. The coin is original prototype geometry.

- The canopy track uses Rico Cilliers' Modular Wooden Pier. Ferns, shrubs, mossy rocks, a photographed rock face, and stumps are sourced from Poly Haven. The tree canopy textures are baked from the detailed Island Tree source meshes. [Modular Wooden Pier](https://polyhaven.com/a/modular_wooden_pier) · [Fern 02](https://polyhaven.com/a/fern_02) · [Shrub 02](https://polyhaven.com/a/shrub_02) · [Shrub 03](https://polyhaven.com/a/shrub_03) · [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) · [Rock Face 02](https://polyhaven.com/a/rock_face_02) · [Tree Stump 01](https://polyhaven.com/a/tree_stump_01) · [Island Tree 01](https://polyhaven.com/a/island_tree_01) · [Island Tree 02](https://polyhaven.com/a/island_tree_02)
- The waterfall and ruin landmarks are ready-made CC0 models from Mint. [Stone Archway](https://mint.gg/free-3d-models/stone-archway) · [Jungle Temple Ruins](https://mint.gg/free-3d-models/jungle-temple-ruins) · [Rocky Waterfall](https://mint.gg/free-3d-models/rocky-waterfall)
- Obstacles use Dead Tree Trunk 02 and Wooden Crate 01. The ruins and timber supports use Mossy Stone Wall and Moss Wood materials. Poly Haven releases these models and materials under CC0. [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02) · [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) · [Mossy Stone Wall](https://polyhaven.com/a/mossy_stone_wall) · [Moss Wood](https://polyhaven.com/a/moss_wood) · [Poly Haven license](https://polyhaven.com/license)
- The runner uses the CC0 rigged Jungle Explorer from Grab3D. WallFlash reduces the mesh, keeps the run animation and skinning, and recolors gear for the three purchasable outfits. [Jungle Explorer model and license](https://grab3d.com/models/characters/jungle-explorer/)
- The banks use forest floor and wet soil textures instead of wall textures. A tileable wave normal and a pebble base layer make up the river surface. [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) · [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) · [Dry River Pebbles](https://polyhaven.com/a/dry_river_pebbles)
- The sky and lighting use the photographed Rainforest Trail panorama by Dimitrios Savva and Jarod Guest. The build converts it into a sky cubemap and a filtered Filament lighting cubemap. [Rainforest Trail HDRI](https://polyhaven.com/a/rainforest_trail)

## Rebuild

Run these commands from the repository root with Node.js and Python 3 with Pillow, NumPy, OpenCV, and ModernGL installed. The foliage bake needs a desktop OpenGL 3.3 context.

```powershell
$jungleTools = Join-Path $env:TEMP 'wallflash-jungle-tools'
$jungleSources = Join-Path $env:TEMP 'wallflash-jungle-sources'
npm.cmd install --prefix $jungleTools --no-save @gltf-transform/core@4.3.0 @gltf-transform/extensions@4.3.0 @gltf-transform/functions@4.3.0 gltfpack@1.3.0
python scripts/fetch_jungle_run_sources.py $jungleSources
python scripts/bake_jungle_run_foliage.py $jungleSources
node scripts/prepare_jungle_run_graphics.mjs $jungleTools $jungleSources
python scripts/prepare_jungle_run_lighting.py (Join-Path $jungleSources 'rainforest_trail.hdr')
```

The download stage keeps original files out of the app bundle. The build batches scenery by material, simplifies geometry, resizes embedded texture maps, and writes Meshopt-compressed GLBs and a size manifest. The lighting stage writes the two KTX1 cubemaps to the Android asset directory. The game pools instances across segments and switches to lower-detail forest meshes away from the active segment. Performance mode keeps the river material static and disables canopy shadows and ambient occlusion. The [legacy prototype builder](../../../scripts/build_jungle_run_assets.py) outputs to `artifacts/jungle-run-prototype/geometry`.

## Card and wallpaper art

The Games card is a landscape crop of an offline render of the gameplay GLBs. The unlockable wallpaper uses the original portrait concept art produced with the built-in ImageGen tool.

> Original polished stylized 3D environment key art, vertical portrait wallpaper for Jungle Run, a mobile rainforest game. Absolutely no text, humans, symbols, UI or logos. A sturdy old plank bridge running away from the camera at foreground center toward a beautifully weathered stone sluice arch with rust-red painted wooden gate framing an opening in the midground; immense rainforest trees with roots and hanging ferns, small brilliant teal waterfall on the right and deep layers of green mountain jungle in background. Lime leaves and bright warm morning sunlight breaking through haze. Richly detailed sculpted stylized shapes and physically based 3D materials, painterly textures, clear silhouette and crisp focus, strong sunlight. Distinct original setting of overgrown jungle waterworks, no gold idols, no existing game assets. Center the main bridge and background arch to work well as a center crop in a landscape card, with generous foliage top and bottom as portrait wallpaper.
