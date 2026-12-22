# Open City 60 FPS optimization plan

**Goal.** Sustain 60 presented gameplay frames per second on the lowest supported Android device that passes the quality bar. Keep the current artwork, nearby model detail, texture sizes, lighting, material appearance, post-processing, anti-aliasing, and scene density. Compare builds at the same render resolution and settings. Run a fixed 1.0-scale pass to show what the engine can deliver at full resolution separately from the existing graphics presets.

## Setup

Reviewed all five pages of `60fps_react_native_filament_guide.pdf`. The guide's frame, draw-call, triangle, and memory figures are starting points for measurement. Its optional libraries and asset transformations depend on what the game needs and what the traces show.

- Open City already has Filament 1.11.0, Worklets Core 1.6.3, Reanimated 3.17.0, Gesture Handler, MMKV, and the supporting UI, device, and audio packages. Hermes, New Architecture, Metro `.glb` support, and the Reanimated worklet Babel option are already configured. Existing runtime dependency versions were verified. [React Native Filament setup](https://margelo.github.io/react-native-filament/docs/guides)
- Installed glTF Transform CLI and SDK 4.3.0, meshoptimizer 1.0.1, and Khronos KTX-Software 4.4.2 in the Windows user's `WallflashTools` directory. The existing asset scripts accept the `gltf-transform` tools directory as their argument. This workspace uses Node 24 for the asset tools. The CLI has transitive npm audit findings and is intended for local inspection and conversion of project assets. Verified a test UASTC conversion to a temporary GLB and confirmed the KTX2 extension with `inspect`. [Khronos glTF Transform workflow](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/subpages/KTXArtistGuide_glTF-Transform.md)
- Zustand now holds Open City's saved progress in memory. The React screen subscribes to the displayed fields, so saving a checkpoint or parking location alone can skip a screen render. MMKV still writes the existing save format. Physics, controls, and rendering stay on the existing worklets. [Zustand store subscriptions](https://zustand.docs.pmnd.rs/reference/hooks/use-store)
- Android Studio Profiler and Perfetto cover the first profiling pass. Use Android GPU Inspector for individual GPU frames on supported devices when the trace shows a GPU bottleneck. The scene already uses a prebuilt IBL. If custom materials or lighting assets are introduced, use `matc` or `cmgen` matched to the bundled Filament runtime. [Android GPU Inspector](https://developer.android.com/agi) [Filament tools](https://google.github.io/filament/)

```powershell
$gltfTools = "$env:LOCALAPPDATA\WallflashTools\gltf-transform"
$env:Path = "$env:LOCALAPPDATA\WallflashTools\KTX-Software-4.4.2\bin;$env:Path"
& "$gltfTools\node_modules\.bin\gltf-transform.cmd" inspect src/assets/game/open-city/runtime/open-city/city_block.glb
toktx --version
```

## 1. Measure a release-build baseline

Use physical Android phones from the lowest supported tier and the mid-range tier, with different GPU families where available. Record the device, Android version, graphics backend, refresh rate, graphics preset, and effective render scale. Keep the camera path, vehicle, time of day, and route comparable between builds. Capture the garage and wallet flow, dense downtown driving, a crowded walk through the mall, night driving, and an airport flight with a wide view of the city. Capture startup separately. Repeat the busiest route after 15–30 minutes of continuous play.

Track p50, p95, and p99 frame times and missed presentation deadlines. Separate React JS and UI work, Filament worklet/simulation time, native render CPU time, and GPU completion. Measure presented buffers for the game's render surface. Use SurfaceFlinger layer timing when the game surface lacks usable app FrameTimeline slices. Track draw calls, visible geometry, texture and process memory, and thermal state where the device exposes them. At 60 Hz the budget is 16.67 ms per frame. Aim for enough headroom that the hot run also holds the target. [Perfetto FrameTimeline](https://perfetto.dev/docs/data-sources/frametimeline)

## 2. Reduce CPU work while preserving motion and detail

1. Add profiling markers around physics, traffic, pedestrian AI, camera, transform submission, HUD publication, route calculation, and saves. Keep the existing 60 Hz player simulation and 20 Hz traffic simulation with render interpolation. Use traces to find catch-up spikes and costly interactions before changing update cadences.
2. Prioritize fewer repeated terrain, collision, and transform calculations. Cache stable results and avoid native pose writes for objects whose transforms have not changed. Update offscreen AI less frequently where needed and preserve collision and interactions near the player. Check camera turns and high-speed movement for visible lag.
3. Separate immediate gameplay events from periodic HUD values and measure how often React actually receives updates. The scene already has a periodic HUD publish path and multiple event-triggered paths. Target roughly 10 Hz for continuous values such as speed and position, with immediate delivery of actions, vehicle calls, and mission changes. Profile waypoint routing and synchronous saves for spikes while preserving save timing guarantees.

## 3. Cut GPU and memory costs without lowering the quality bar

The first offline audit found these costs in individual GLBs. Mesh primitives are candidates for batching and are distinct from measured runtime draw calls. Triangle counts below count stored meshes once, before instancing, culling, and render passes.

| Asset | File size | Mesh primitives | Stored triangles | First investigation |
| --- | ---: | ---: | ---: | --- |
| `city_block.glb` | 8.75 MiB | 207 | 121,635 | Find opaque, same-material surfaces that can be batched within city blocks |
| `car_pack_fleet.glb` | 5.64 MiB | 90 | 109,290 | Measure body and wheel draw calls and look for shared materials or textures |
| `player_bikes.glb` | 4.35 MiB | 11 | 38,068 | Inspect texture memory and upload cost before changing geometry |
| `traffic_distance.glb` | 1.88 MiB | 90 | 32,678 | Check whether distant traffic is limited by draw calls and verify transitions visually |

1. Start with deduplication, safe pruning, and batching compatible static surfaces by material and spatial cell. Retain useful culling bounds and keep animated wheels, traffic lights, escalators, rigs, and scene-named nodes functional. Test instancing of repeated static props only after confirming loader support and measuring the change with existing automatic instancing enabled.
2. Test Meshopt separately for file size, decode cost, and load time. Trial high-quality UASTC KTX2 at original dimensions on an individual texture set and compare fixed-camera screenshots and video. Check sharp decals, normal maps, reflections, small text, and mip transitions. Validate the exact Filament build on target GPU families before substituting any compressed asset. Keep original assets as the source and retain original encodings where the trade-off fails. [Khronos texture compression workflow](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/subpages/KTXArtistGuide_glTF-Transform.md)
3. Profile model decode, texture upload, and first-use shader stalls during cold entry. Keep work off the driving and walking paths. If startup needs staging, preload nearby content and any tested shader variants before handing over control. Gate distant asset staging on peak memory and checks for visible pop-in. Measure the existing crowd and traffic visibility paths before considering any additional distant LODs.

## 4. Release criteria

- At least 99% of frames meet their 60 Hz presentation deadlines on the agreed minimum device in the repeatable routes, including after the thermal run. Report results separately for each device and graphics preset. Report lower sustained performance explicitly where hardware misses the target at the agreed quality.
- Matched stills and moving captures pass visual review at full scale and in the existing presets. Reject visible regressions in detail, material appearance, lighting, silhouettes, or motion, including LOD pop-in and blurred textures.
- Run gameplay checks for vehicle calls from the wallet, claim and exit, missions, collisions, saving and resuming, background and foreground transitions, and orientation changes. Track startup and peak memory alongside frame time so an optimization does not move stalls into another part of the experience.

The tooling and offline asset audit are complete. The Zustand progress subscription is in place. Device traces, graphics comparisons, and the remaining optimization stages are pending. No emulator was started.
