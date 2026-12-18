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

## Prepare the downloaded city buildings

`city/kenney-commercial` contains the 19 GLB designs used in the city, their
palette texture, the original CC0 license, download provenance and the generated
49-lot placement manifest. The pack was obtained from the public OpenGameArt
archive linked in `SOURCE.json`. No unused GLB variants from the archive are kept.

With Python + Pillow and the glTF Transform tools workspace available:

```sh
OPEN_CITY_PYTHON=python3 node scripts/prepare_open_city_world.mjs /path/to/tools-workspace
```

This builds the existing waterfront ground and combines it with Kenney's
buildings into the runtime `city_block.glb`. Repeated designs share meshes and
materials. Textures are embedded in the resulting GLB. Building dimensions and
rooftop heights match `waterfront.json`, so road, mission, NPC and collision data
remain aligned. All 19 source designs are used across 49 lots, with facade
orientation chosen toward the closest street.

The general Python scenery builder now writes intermediate `city_ground.glb`
into a temporary folder rather than overwriting the final city with bare ground.
Its console output gives a path that can be passed to the same Node builder with
`--ground /path/to/city_ground.glb`.

## Regenerate the fighting animations

```sh
PYTHONDONTWRITEBYTECODE=1 python3 scripts/prepare_open_city_combat.py
node scripts/rig_open_city_npcs.mjs /path/to/tools-workspace
```

The donor clip revision is recorded in each GLB, making regeneration idempotent.
The boxing clips use a two-bone arm solve after the chest rotation, close the
hands, keep the rear fist in guard, and include full-body and upper-body variants.
The upper-body clips preserve walking legs. Both punches last 0.56 seconds and
reach contact at 0.20 seconds, matching the runtime melee timers. Hit reaction
clips last 0.32 seconds. All 20 pedestrians and the player include these clips.

## Prepare the ready-made sport bikes

`bikes/SOURCE.json` records the public download links, licence pages and hashes
for the red and blue sport-bike GLBs downloaded from Mint's free CC0 library.
These were existing downloads, not new paid model-generation requests.

```sh
OPEN_CITY_PYTHON=python3 node scripts/prepare_open_city_bikes.mjs /path/to/tools-workspace
```

This combines the two models with rider helpers and the existing non-sport bike
geometry into `player_bikes.glb`. Vortex Superbike and Comet R use the red design;
Apex RR uses the blue/white design. Public Apex RR and Comet R bikes share the
same meshes. IDs, prices and physics remain compatible with saved ownership.
The previous `player_bikes_placeholder.glb` is removed by this builder after the
new bundle has been written. Helpers are generated only in a temporary folder.
