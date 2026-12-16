# Open City: experience audit and implementation prompts

Reviewed: 16 December 2026

## Requested direction

Keep the Games screen card simple: **Open City** and the Play button. Move **Explore the waterfront** from that card into the game loading screen, below the title. Keep the existing loading screen's cinematic composition.

Improve the entire experience, including onboarding, controls, missions, saves, sound, world detail, and visual consistency. Aim for a believable, cohesive mobile city with lightweight rendering. Photorealistic loading artwork is a mood reference; matching all of its reflections and lighting on a low-end phone is not a realistic acceptance condition.

**This file is an audit and a set of implementation prompts. The proposed changes below have not been implemented by creating this document.** Earlier performance changes already present in the working tree are treated as the baseline.

## What I inspected

- Games screen card, loading component, game screen, controls, map, navigation, missions, save handling, audio, pedestrians, vehicles, and render loop.
- Asset generators, model preparation script, and the structure of the bundled GLB files.
- Both bundled images: `open_city_loading.jpg` and `open_city_cover.jpg`.
- Existing game tests and the validation results from the preceding performance work.

No Android device or emulator was connected during this review. Findings below distinguish code/asset evidence from effects that need playtesting. The generated cover is a preview illustration, **not an in-game screenshot**. I have not measured live frame rate, heat, touch latency, or visual clipping on a phone.

## Overall assessment

The game already has a substantial foundation: walking/running, swimming, jumping and held-jump flight, road/boat/helicopter travel, traffic and pedestrians, combat, a galleria with activities, eleven campaign missions, vehicle purchases, map routing, records, medals, and local saves.

The biggest opportunity is to connect these systems into a clear, consistent experience. Improve the first minute, reduce visual mismatches between assets, make interactions readable, and give actions satisfying feedback. Expanding the map or adding many new systems should come later.

For richer visuals at low cost, start with surface variation, baked shading, vehicle silhouettes, stable lighting, and carefully placed landmarks. More polygons alone would miss several of the current problems.

## Measured asset facts

These figures were read from the current GLB files. Triangle counts sum indexed triangle primitives across the asset's mesh definitions. They are not measurements of visible geometry per frame, GPU time, resident memory, or draw calls. Referenced mesh copies and runtime instances can change rendered totals.

| Asset | File size, approximately | Triangles in mesh definitions | Mesh primitives | Observation |
| --- | ---: | ---: | ---: | --- |
| Static city | 11.28 MiB | 121,627 | 184 | Already split into spatial chunks; profile visibility before changing that structure. |
| Main car | 2.78 MiB | 115,999 | 51 | Nearly the city's triangle count in one vehicle asset; strongest geometry optimization candidate. |
| Supercar fleet | 2.89 MiB | 44,876 | 360 | Many primitives; measure submission cost and simplify material splits where practical. |
| Hero | 0.49 MiB | 1,888 | 9 | Character geometry is already light; polish motion and appearance first. |
| Courier | 0.44 MiB | 1,854 | 6 | Instanced pedestrian animation work matters more than this single mesh's polygon count. |
| Runner | 0.46 MiB | 2,004 | 10 | Same consideration as courier. |
| Four placeholder bikes and riders | 0.19 MiB | 2,768 | 33 | Lightweight, but no animation clips; improve silhouette and rider integration selectively. |

The city data contains 18 districts, 49 buildings, and 5 parks. The scene loads 19 model assets. Its generator already includes road markings, windows, signs, palms, benches, a fountain, waterfront rails, and helipads. These are existing details to refine, rather than missing features to add again.

## Findings and priority

P0 = correctness and first entry. P1 = strongest improvement to play and presentation. P2 = content and polish after the foundation is stable.

| Priority | Finding | Evidence and likely player impact | Proposed fix |
| --- | --- | --- | --- |
| P0 | Card description belongs inside loading | `GamesScreen.tsx` shows “Explore the waterfront”; `CityLoading.tsx` has the title but no description. | Move that exact subtitle into loading. Retain the card title and accessible Play label. |
| P0 | Simulation can run behind loading | `introDone` gates HUD/audio, but simulation pause conditions do not include intro completion. A resumed timed mission can progress before controls appear. | Separate scene readiness from permission to advance gameplay. Render a first frame and report ready while gameplay remains suspended; unlock after reveal. |
| P0 | Location and mission snapshots can diverge | Location saves periodically and on lifecycle changes; active mission remaining time is updated on checkpoint changes. | Save a consistent mission/location snapshot on background/exit and at a bounded interval. Validate attempt identity and preserve reward idempotence. |
| P1 | Artwork and world have different visual languages | Loading art depicts detailed reflective streets; the generator and world preview show simpler repeated building forms and flat water. | Use a warm coastal palette and coherent materials in the world. Keep artwork aspirational without promising identical rendering. |
| P1 | Main car detail is disproportionate | Main car GLB contains 115,999 triangles; the static city contains 121,627. | Produce lighter vehicle variants with preserved wheel pivots, scale, and silhouette. Profile before/after. |
| P1 | Surfaces lack detailed material response | Generator uses small base-color textures and metallic/roughness factors; its generated materials do not provide normal or occlusion maps. | Improve roughness variation, baked vertex shading, and a few shared surface atlases. Add normal detail only where it survives the normal gameplay camera. |
| P1 | Lighting changes abruptly | Three lighting phases advance on a 90-second interval. Real-time shadowing is explicitly off. | Interpolate light/sky changes slowly; add inexpensive contact shading and baked crevice shading. Profile an optional richer preset separately. |
| P1 | Water has little continuous motion | Water texture is generated statically; swimming ripple effects already exist. | Add restrained local water motion or a supported lightweight material effect, plus boat wake feedback. Keep the existing ripple system. |
| P1 | First-minute teaching is limited | There is no dedicated persisted onboarding sequence or control settings panel in the reviewed flow. | Teach movement, camera, first vehicle interaction, map, and first job through short contextual hints. |
| P1 | Controls hide important behavior | Brake also reverses; Jump also enables held-jump flight. These mechanics are clearer in accessibility labels/source than in visible captions. | Teach both behaviors visibly. Decide whether held-jump flight is an intended feature and give it an appropriate visual cue. |
| P1 | Fixed HUD placement needs device review | Controls and loading Back button use fixed offsets; the game screen does not apply safe-area insets to those placements. | Account for landscape cutouts, gesture areas, short displays, and font scaling. Reduce overlapping competing prompts. |
| P1 | Bike presentation exposes implementation details | Bike HUD/garage display “Primitive placeholder,” raw color hex, and handling/acceleration values; rider geometry is static. | Improve assets, then use player-facing names and simple handling descriptions. Do not relabel unfinished models as finished. |
| P1 | Vehicle impact feedback is sparse | Road collision handling sets speed to zero; current audio cue set has no dedicated collision or tire feedback. | Add throttled impact feedback, skid feedback where appropriate, subtle camera response, and optional haptics. |
| P1 | Soundscape is underused | `street_ambience.wav` is bundled but not loaded by `audio.ts`; road vehicles and boats share the engine sample. | Add quiet ambience and mode-appropriate sound variation using a bounded mixer. Keep mute/pause behavior reliable. |
| P2 | Mission presentation is mostly functional | Briefings list objectives; records and medals already exist, but new goals/unlock benefits are not presented as a clear next step. | Improve objective verbs, completion feedback, unlock explanations, and the next suggested activity. |
| P2 | Exploration lacks a persistent discovery layer | Districts, parks, landmarks, and routing exist; there is no discovered-landmark collection in `Progress`. | Add a small optional sightseeing loop using existing locations, with one-time rewards and no new always-running simulation. |
| P2 | NPC and traffic behavior has room for polish | Traffic loops and pedestrian conversations/counterattacks already exist. No traffic signal state or general civilian danger-reaction system appears in reviewed code. | Improve selected nearby behaviors before increasing population: stopping cues, reactions, and deterministic variation. |
| P2 | Some interiors are mostly activity hotspots | Galleria activities and one arcade are implemented; the city is not a general enterable-building system. | Make the existing galleria more legible and interactive before designing additional interiors. |

### Existing strengths to preserve

- Fixed 60 Hz simulation with interpolation and bounded recovery work.
- Spatial lookup for building collisions; pedestrian model pools; throttled crowd updates.
- Reusable crowd-selection buffers, reduced animated crowd budgets, adaptive resolution, and background surface suspension added in the preceding work.
- Saved graphics choices; low-memory defaults for players without a stored graphics preference.
- Mission loaners, owned vehicle restoration, stop-before-exit behavior, checkpoint retries, and reward receipt safeguards.
- Optional rewarded videos in the wallet. App-open ad suppression already recognizes game route names; verify that behavior rather than adding a second competing mechanism.
- Existing art credits and the distinction between placeholder and finished assets.

## A lightweight visual direction

### 1. Ground objects in the world

Use baked vertex darkening around building bases, window recesses, pavement joints, and prop contact points. Prototype a small reusable contact-shading mesh under the player and nearby vehicles. Adapt it to the ground height; hide it in water and when inappropriate for airborne actors. Avoid a separate large transparent quad for every prop.

### 2. Improve materials before adding mesh density

Give asphalt subtle wear and roughness variation, pavement consistent scale, metal a restrained highlight, and glass a coherent tint. Keep atlas/material counts small. Use decals sparingly and merge static detail into existing nearby batches where this preserves useful culling. Verify texture filtering and mipmaps in the actual bundled runtime.

### 3. Spend geometry where the player notices it

Simplify the main car while retaining wheel arches, roofline, lights, and visible cabin silhouette. Improve the bikes' wheel/tank/seat proportions and rider pose without converting them into high-poly assets. Keep character geometry light and improve animation transitions, hand placement, and foot contact first.

### 4. Add local identity

Refine one small area at a time: Marina Dispatch, the galleria entrance, West Depot, and the waterfront. Use a few readable signs, curb ramps, drains, bollards, awnings, and purposeful prop clusters. Decorative geometry must agree with walk/drive collision rules; do not block crossings or door prompts accidentally.

### 5. Make the world move subtly

Smooth daylight changes, restrained water movement, a short boat wake, brake-light changes, and a few nearby animated details can improve the scene without adding more crowds. Avoid synchronizing all props to the same visible cycle.

### 6. Keep quality scalable

Performance mode should retain road markings, readable missions, stable controls, and core contact cues. Balanced mode can use richer nearby geometry/material detail after measurement. Keep dynamic shadows, screen-space reflections, heavy bloom, depth of field, motion blur, rain, and dense transparent particles out of the initial visual pass.

## Proposed budgets and measurement gate

These are **initial engineering targets**, not measured results or promises. Record current numbers on the same phones and route before choosing final limits.

| Area | Initial target / guardrail |
| --- | --- |
| Low-end playability | Target stable 30 FPS during a repeatable 10-minute play route on representative 2–3 GB Android phones. Log device, GPU, OS, resolution, and release build. |
| Frame consistency | Record median/p95/p99 frame times and count frames over 100 ms. Aim for p95 at or below 50 ms; investigate every repeatable multi-frame stall. Separate first-load work from steady gameplay. |
| Main car | Evaluate a near model around 15–25k triangles, mid around 4–8k, and far around 1–2k. These are candidates; keep only variants that preserve appearance and reduce measured cost. |
| Materials and texture memory | Begin with shared 512–1024 px atlases for new environment details, smaller distant assets, and a recorded decoded texture-memory estimate. File size alone is insufficient. |
| Scene submission | Measure visible primitives/draw submissions and GPU time. The GLB primitive totals above are a baseline inventory, not per-frame budgets. |
| Added content | State triangle, material, texture, and packaged-size deltas for each asset pass. Set numeric caps after the baseline run. |
| Long sessions | Run a 20-minute route for thermal degradation and retained-memory growth; repeat background/resume and game entry/exit at least 10 times. |
| Startup | Record tap-to-first-frame and tap-to-controls. Improve the baseline; never add an artificial loading delay to display tips. |

Do not assume a glTF extension, shader hook, compressed texture format, or runtime LOD API is supported. Check the installed Filament version and validate a small prototype before building the asset pipeline around it. Keep a working asset fallback.

## Implementation prompts

Use these one at a time. Every prompt inherits these constraints: preserve existing uncommitted work, existing progress and owned items, the Android game route, and the performance baseline. Keep player-facing language clear. Report files changed, relevant checks, and anything still requiring device validation. Do not claim phone FPS gains from desktop unit tests.

### Prompt 1 — Move the card subtitle into loading

```text
In this repository, simplify only the Open City card in
src/Screens/GamesScreen.tsx: keep its image, Open City title, accessible
Play label, Play button, and navigation. Remove the subtitle
"Explore the waterfront" from that card and show that exact text below
OPEN CITY in src/Games/OpenCity/CityLoading.tsx.

Preserve the current loading composition, animations, progress, Retry,
and Back behavior. Make the subtitle readable on short landscape screens
and with increased font size, without colliding with progress or Back.
Use the existing image and dependencies. Do not rename the game or alter
Twins Connect. Verify TypeScript and inspect the two screen layouts.
```

### Prompt 2 — Fix readiness, loading, and resume behavior

```text
Audit CityLoading.tsx, CityScene.tsx, and OpenCityGame.tsx. Introduce a
clear distinction between rendering enough of the scene to become ready
and permission to advance gameplay. Movement, mission timers, combat,
and consumables must not advance until the loading reveal is complete.

Avoid a readiness deadlock: the current first HUD publication depends
on render-loop work that the paused branch currently skips. Provide an
explicit readiness path or initial HUD snapshot while gameplay is paused.
Centralize pause causes: loading, app background, lost focus, and overlays.
Clear held controls on every interruption. Preserve resume-gap handling.

Keep progress based on actual loading milestones; do not present its
current asset-count-derived percentage as a byte-accurate download meter.
Make long-load messaging actionable and Retry release the old scene
without duplicating listeners or losing saved progress.

Test cold entry, saved timed-mission entry, Retry, leaving during load,
backgrounding during reveal, and returning from an overlay. Demonstrate
that timers do not advance behind loading and readiness still completes.
```

### Prompt 3 — Make saves consistent

```text
Review progress.ts and OpenCityGame.tsx. Persist a consistent snapshot of
player location, personal/loaner vehicle state, active mission identity,
checkpoint, and remaining time on background/exit and at a bounded
autosave interval. The current location and active-job timers use
different update schedules; eliminate stale combinations on restore.

Prefer a versioned single snapshot or a validated commit marker over
assuming independent writes are atomic together. Migrate existing data
without resetting cash, ownership, medals, or records. Preserve the
intended checkpoint-retry policy and reward idempotence. Show concise
save-failure feedback and retain a retryable in-memory snapshot.

Test interruption between saves, malformed/older data, mission loaners,
timed missions, failed storage writes, and repeated reward delivery.
```

### Prompt 4 — Teach the first minute and improve touch controls

```text
Add short, dismissible, persisted contextual onboarding to Open City:
move, drag to look, recenter, enter/exit a vehicle, brake/reverse, open
the map, and start the first mission. Only show a hint when its action
is available; allow replay from Pause. Keep gameplay readable during hints.

Review GameControls.tsx, JumpButton, RifleTrigger, and HUD placement.
Apply landscape safe-area insets and avoid prompt/control overlap on
short screens. Add persisted camera sensitivity and a small number of
control-size presets; do not add per-frame React state updates.

Explain that held Jump currently enables flight, or separate that feature
into an explicit control while preserving the existing capability.
Explain hold-Brake-to-reverse visually. Provide accessible alternatives
for gesture-only actions, including release/cancel behavior. Respect
reduced-motion settings for nonessential UI animation.

Verify simultaneous steering/throttle, joystick/camera, interruptions,
font scaling, screen readers, and cutout/gesture-navigation layouts.
```

### Prompt 5 — Optimize vehicles and align their visual quality

```text
Inventory the bundled car/fleet/bike GLBs and preparation scripts. Start
with the main car, whose current mesh definitions total 115,999 triangles.
Create reproducible lighter variants and compare silhouettes at the
actual chase-camera distance. Evaluate near/mid/far candidates from the
audit's provisional budgets; measure rather than assuming LOD is free.

Preserve required node names, wheel turn/spin pivots, vehicle scale,
model origins, exhaust locations, and simulation collision dimensions.
Use supported runtime features; do not invent a Filament LOD API or add
unverified asset extensions. Avoid runtime remounts to switch detail.

Refine bike proportions and static rider integration, then add a minimal
steering/rider response only where visible. Retain ownership and handling.
After assets are improved, replace developer placeholder/hex-value copy
with honest player-facing descriptions. Maintain original asset credits.

Report geometry/material/file-size deltas and compare release-device
CPU/GPU frame time, appearance, and memory on the same route.
```

### Prompt 6 — Improve environment materials and grounding

```text
Improve scripts/build_open_city_assets.py and the scene's appearance
using existing spatial batching and a warm coastal palette. Begin with
one small representative area and compare it at gameplay camera distance.

Add baked vertex shading at bases/recesses, restrained road/pavement
wear, consistent surface scale, coherent glass tint, and shared texture
atlases. Prototype inexpensive contact shading for the player and nearby
vehicles; handle ground height, water, flight, and depth overlap correctly.
Use small normal/roughness detail only if the installed loader supports
it and a device comparison shows worthwhile results.

Keep material count, transparency, texture memory, and culling cost
bounded. Do not add real-time shadows or reflections in this pass.
Keep generator output reproducible and collision/visual geometry aligned.
Provide same-camera comparisons, asset deltas, and device profiling.
```

### Prompt 7 — Smooth lighting and add restrained water feedback

```text
Replace abrupt three-phase lighting jumps in CityScene.tsx with gradual
transitions that preserve readable characters, roads, and markers.
Inspect installed Filament APIs before implementation. Avoid repeatedly
reloading the environment texture or rebuilding lights during blending.
Keep the existing lightweight path and pause lifecycle intact.

Prototype a cheap water-motion treatment and a pooled short boat wake.
Retain swimming ripples. Limit effects to relevant nearby activity and
ensure no surface shimmer, shore clipping, excessive transparency, or
unbounded effect creation. Performance mode must have a restrained fallback.
Treat screen-space reflections and full water simulation as out of scope.

Compare daytime/evening/night and water traversal on a low-end device;
report frame-time and memory cost before retaining each effect.
```

### Prompt 8 — Improve world detail and existing activities

```text
Polish Marina Dispatch, the galleria entrance/interior, West Depot, and
the waterfront using a small reusable prop/sign kit. Refine existing
benches, palms, road markings, fountain, and rails rather than duplicating
them. Add selective curb ramps, drains, shopfront variation, and readable
wayfinding where the player actually walks and drives.

Keep crossings, mission rings, boarding/exit points, and ramps usable.
Declare collisions deliberately; decorative props must not produce
invisible blockers or allow obvious traversal through large solid objects.
Prefer shared materials and local batching that preserves useful culling.

Make galleria activity affordances clear: what can be used, why, and what
changed afterward. Add a small persisted discovered-landmark checklist
using existing locations and one-time reward IDs only after navigation
and save correctness are stable. Do not expand the map in this pass.
```

### Prompt 9 — Improve sound, feedback, and mission clarity

```text
Review audio.ts, campaign.ts, simulation.ts, and the HUD. Add quiet,
bounded street/harbor/indoor ambience; street_ambience.wav is currently
bundled but unused by the mixer. Differentiate boat, bike, car, and rotor
sound using a small reusable sample set. Smooth transitions and keep
simultaneous sources capped. Pause/mute/exit must stop all relevant audio.

Add throttled collision/tire feedback and optional haptics. Avoid repeated
impact spam while stationary against an obstacle; keep camera movement
subtle and optional. Make objective instructions show the next action,
required vehicle/mode, distance, and stop/land requirement when relevant.

Improve completion/failure feedback and explain newly unlocked missions
or vehicles. Preserve existing missions, records, medals, loaners, retry
rules, and optional wallet ads. Verify interrupted ads and no unsolicited
app-open ad over active gameplay. Avoid adding economy grind or forced ads.
```

### Prompt 10 — Release verification and performance gate

```text
Validate the implemented Open City changes using release builds and a
repeatable route: cold entry, walk/look, enter car, drive through traffic,
visit the galleria, use arcade, ride a bike, take a boat, fly/land, finish
a mission, background/resume, and leave/reenter the game.

Use representative 2–3 GB and midrange Android phones. Record frame-time
distribution, repeated stalls, memory, startup times, and thermal changes.
Run a 20-minute session and 10 entry/background cycles. Compare every
quality preset and preserve the earlier background/crowd optimizations.

Run targeted tests, TypeScript, changed-file lint, and Android release
bundling; use a native build when native or asset-loader changes require
it. The root App.test.tsx previously failed because Jest could not parse
React Navigation's ESM module. Reproduce and fix the test configuration
or report the remaining blocker explicitly; do not call the full suite green.

Inspect touch layouts on short/wide landscape screens, cutouts, larger
fonts, and accessibility modes. Attach measurements and same-camera
screenshots. List any untested device behavior and asset limitations.
```

## Recommended order

1. Move the subtitle and fix loading/readiness and save consistency.
2. Capture a release-device baseline before introducing richer visuals.
3. Improve onboarding, touch layout, and control explanations.
4. Reduce main-car cost and align vehicle presentation.
5. Improve materials/contact shading in one representative district.
6. Add smooth lighting, restrained water effects, and local world detail.
7. Improve sound, mission feedback, and optional discovery goals.
8. Complete device verification before expanding content or quality presets.

## Main source references

- [Games screen](src/Screens/GamesScreen.tsx)
- [Loading screen](src/Games/OpenCity/CityLoading.tsx)
- [Game screen and lifecycle](src/Screens/games/OpenCityGame.tsx)
- [Rendering, camera, and animation](src/Games/OpenCity/CityScene.tsx)
- [Performance helpers](src/Games/OpenCity/runtime.ts)
- [Touch controls](src/Games/OpenCity/GameControls.tsx)
- [Bike presentation](src/Games/OpenCity/BikeHud.tsx)
- [Simulation and collisions](src/Games/OpenCity/simulation.ts)
- [NPCs and traffic](src/Games/OpenCity/streetLife.ts)
- [Missions and vehicles](src/Games/OpenCity/campaign.ts)
- [Progress and rewards](src/Games/OpenCity/progress.ts)
- [Map](src/Games/OpenCity/CityMap.tsx) and [routing](src/Games/OpenCity/navigation.ts)
- [Audio mixer](src/Games/OpenCity/audio.ts)
- [World asset generator](scripts/build_open_city_assets.py)
- [Vehicle/character preparation](scripts/prepare_open_city_models.mjs)
- [Bike asset generator](scripts/build_open_city_bikes.py)
- [Asset credits](src/assets/game/open-city/CREDITS.md)
