# Open City model sources

These are offline build inputs. They are outside the Android runtime asset directory
and are not imported by Metro. Keep them so the supplied packs can be reprocessed.
Only the prepared models under `src/assets/game/open-city/scene` and the GLBs
referenced by `CityScene.tsx` under `runtime/open-city` are used by the game.

- `vehicles/low_poly_cars_part_2.glb`: user-supplied Qualix_studio pack, 18 variants.
- `characters/20_npc_characters_pack_-_lowpoly.glb`: user-supplied NPC pack.
- `characters/hero.glb`, `courier.glb`, `runner.glb`: animated donor rigs used to
  regenerate the 20 pedestrians and player, including the custom action clips.

Asset attribution is in `src/assets/game/open-city/CREDITS.md`.

## Prepare the car fleet

Provide a tools workspace containing `@gltf-transform/core`,
`@gltf-transform/extensions`, and `@gltf-transform/functions` 4.3.0:

```sh
node scripts/prepare_open_city_cars.mjs /path/to/tools-workspace
```

This regenerates `car_pack_fleet.glb`, `supercars.json`, and `ownedCars.json`.
It preserves all source triangles, texture colours, and materials and extracts
wheel islands for steering and rotation. Repeated variants share meshes. The
existing Ferrari asset is not an output of this command.

## Prepare the characters

The same tools workspace also needs `meshoptimizer` and `sharp`:

```sh
node scripts/rig_open_city_npcs.mjs /path/to/tools-workspace
```

The Python scenery builder reads donor rigs from this source directory, never
from the shipped runtime asset folder. It does not generate the retired
procedural car fleet, pickup, or scooter.
