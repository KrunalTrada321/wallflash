# Jungle Run

## 1. Game concept

- **Working title** — Jungle Run
- **Format** — Portrait, one-thumb, endless 3D running inside WallFlash
- **Setting** — A rainforest canopy with hanging gardens, rope bridges, waterfalls, and abandoned waterworks
- **First release** — Android, with iOS validation scheduled separately

Play as a jungle ranger racing ahead of a rising flood. Follow safe paths to build distance, or take riskier canopy routes to collect more coins. The camera follows behind the ranger. Obstacles, landing points, and trail choices must be readable before the player needs to react.

**Signature mechanic.** At marked forks, swipe toward the lower trail for a safer route or toward the canopy trail for denser coin lines and harder jumps. The routes reconnect so the runner can keep moving. A painted trail marker, a distinct route silhouette, and a preview of the first obstacle communicate the choice. Early forks teach the mechanic before introducing harder routes.

The ranger, environments, routes, UI, animation, and sound will be original to Jungle Run. Reuse WallFlash’s rendering, asset preparation, and ad infrastructure.

## 2. Controls and run flow

| Input | Action |
| --- | --- |
| Swipe left or right | Change lanes on ordinary paths. Choose a branch when entering a marked fork. |
| Swipe up | Jump gaps, roots, and low barriers. |
| Swipe down | Slide under branches, fallen beams, and stone gates. |
| Tap Pause | Freeze the run and open Resume, Restart, and Quit. |

Use three lanes on wide trails and one or two clearly marked safe lanes on narrower sections. Begin with four obstacles: a root to jump, a branch to slide under, a damaged lane to leave, and a bridge gap. Add readable moving hazards once players have learned those actions. Coin lines can hint at safe routes, and riskier lines should pay better.

The first run begins with short prompts at safe practice obstacles. After the tutorial, a run starts within two taps from the Games tab. A run ends when the player hits an obstacle or falls. Show distance, score, coins collected, and any completed challenge. Offer **Continue** when eligible, with **End Run** and then **Play Again** easy to reach.

Difficulty rises through speed, longer obstacle sequences, and more demanding branches. Set a maximum speed that preserves readable timing on a phone. Build with hand-authored track segments, then assemble them by seed. Each connection needs a reachable sequence of inputs from a valid entry state, including time to recover after a jump, slide, or lane shift. Leave breathing room after demanding sequences.

## 3. Modes and progression

| Mode | How it works |
| --- | --- |
| Endless | New routes each run. Coins count toward the wallet, and paid continues count toward the personal distance record. |
| Daily Trail | Everyone gets the same dated seed and rules. Save the best result locally for launch. Keep this mode free of continues to preserve score comparability. |
| First-run tutorial | One short route covering lane switches, jumping, sliding, and a safe fork. It can be replayed from Settings. |

Track separate personal bests for all Endless runs and for runs completed without a continue. Score uses distance plus obstacle and route bonuses. The wallet records coins independently, so a larger balance does not change score. Daily Trail uses a versioned UTC seed and can be generated offline. If a run starts before midnight, its result belongs to the start date.

Give players one simple daily challenge, such as collecting 80 trail coins across all runs. Unlock a Jungle Run wallpaper through a distance or district milestone. Keep missed days from taking away rewards the player has already earned. Add a new trail set or outfit periodically after launch. Review demand before building leaderboard, ghost replays, or account sync.

## 4. Coin economy

Use a dedicated Jungle Run wallet. The starting numbers below are for playtesting and can change before launch.

| Action | Coins | Rule |
| --- | ---: | --- |
| Pick up one coin | +1 | Target 25–45 coins for a typical first-minute run after the tutorial. |
| Complete the tutorial | +50 | Once per player. |
| Complete the daily challenge | +75 | Once per UTC day. |
| Finish a rewarded video | +100 | Up to 3 earned ad rewards per UTC day. |
| First continue in an Endless run | −75 | Restore the runner to a safe checkpoint. |
| Second continue in the same run | −150 | Same rules, with a maximum of two continues. |
| Buy an outfit | −250, −500, or −900 | One purchase per outfit. Outfits are cosmetic. |
| Buy a cosmetic trail or backpack | −200 to −500 | Add after the initial outfit shop is balanced. |

At 35 coins per run, the 250-coin outfit takes about eight runs without bonuses or ads. After earning the tutorial bonus and one daily reward, it takes about four such runs. Check these rates with real run lengths before choosing final prices.

### Continue and purchase rules

- Show the current balance, exact price, and the remaining continue count. If the player is short, offer the same optional **Watch video · +100 coins** action available in the shop when a video is ready. Once the coins arrive, restore the results screen and let the player confirm the coin spend.
- Save a safe resume point on stable ground ahead of the collision, with already-collected coins marked as collected. Resume with a short countdown and up to two seconds of protection that ends before the next required obstacle action.
- Save the continue debit, usage count, and resume location together. If persistence fails, leave the wallet and run offer as they were. If the app closes after a successful debit, restore that paid continuation on the next entry.
- At failure or completion, commit that attempt’s earned pickups once. If the player continues, settle only the additional pickups at the next result. If the app closes while an unpaid run is active, settle the last persisted pickup count on next entry.
- Keep outfit ownership and coin debits in the same save. Allow previews before purchase and free switching among owned outfits.

## 5. Ads and revenue

Start with one dedicated AdMob rewarded placement for coin grants, surfaced in the shop and in the Endless continue flow when coins are short. Preload at menus or result screens. Keep gameplay, tutorial, and score screens usable offline and keep retry available while an ad loads, fails, or has no fill.

| Placement | Offer | Behavior after the ad |
| --- | --- | --- |
| Shop | **Watch video · +100 coins** | Credit the wallet and return to the shop. |
| Continue screen with insufficient coins | **Watch video · +100 coins** | Credit the wallet and return to the continue choice. |

Make the reward explicit before the player opts in. Credit only an earned reward callback, with one credit per attempt. Handle duplicate events and a reward arriving after the close event. A skip or failed show gives no reward. An earned reward that arrives after navigation still credits the wallet. Coins stay inside Jungle Run and cannot be traded or redeemed for money. Use WallFlash’s existing consent and ad availability rules, and use test ad units in development. Validate the release placements against AdMob’s requirements. [AdMob rewarded-ad policy](https://support.google.com/admob/answer/7313578?hl=en-GB)

Reuse `src/Utils/useRewardedAction.ts` for the SDK lifecycle. Put the wallet credit in the game’s persistent store, outside the screen component, and use durable attempt IDs and a bounded deduplication record appropriate to the receipt retention window. An offline wallet is appropriate for the local launch. If account sync or a shared economy ships later, move ad credit and deduplication to the backend and evaluate AdMob’s server-side verification. [AdMob server-side verification](https://developers.google.com/admob/android/ssv)

Measure opt-in, shows, earned rewards, retry after failure, and actual revenue by placement. Review these alongside session length and next-day return. Keep interstitials out of the initial release. If evaluated later, test them only at a completed-run transition and compare their effect on repeat play.

## 6. Portrait presentation and art direction

- **Camera.** Low behind the runner with enough vertical space to reveal upcoming threats. Use gentle banking at turns and a small landing response. Offer reduced camera motion and haptics toggles. Maintain clearance over bridge railings and keep the character visible near the lower third.
- **Visual identity.** Use warm sandstone, red trail paint, moss, fern silhouettes, wet rock, and bright water against deep green backgrounds. Give each zone a different skyline and lighting profile. Keep landing edges and low ceilings readable even in shade.
- **Lighting.** Use baked ambient detail and scene lighting for background geometry. Concentrate dynamic lighting and shadows on the runner and the nearby track. Use water mist, canopy light shafts, and leaves selectively so they preserve obstacle visibility and the GPU budget.
- **Animation.** Build responsive run, jump, slide, land, stumble, and recovery clips on one original rig. Fit outfits to that rig and verify collision stays consistent across outfits. Ground contacts should match the camera and running speed.
- **HUD.** Keep distance, current run coins, pause, and the next optional challenge visible without covering the trail. Build text around portrait safe areas and test narrow and tall aspect ratios.
- **Audio.** Use original or licensed footsteps, water, birds, pickup cues, and failure cues. Give each major hazard a recognizable cue and make visual signals sufficient with sound muted.

### Zones and launch assets

| Asset group | Launch content |
| --- | --- |
| Fern Canopy | Root tunnels, broad trails, hanging bridges, sunny forks. The first playable build uses this zone. |
| Flooded Ruins | Stone channels, shallow water crossings, moving gates, and denser canopy routes. |
| Runner and shop | One rig, one default outfit, three purchasable outfits, and portrait outfit previews. |
| Shared interactions | Coins, trail markers, four starter obstacles, bridge modules, and checkpoint markers. |
| Polished launch target | Two zones, about 20 reusable route segments across both zones, and at least four authored branch pairs. Confirm segment counts from replay testing. |

## 7. Compressed GLB asset pipeline

Use the same toolchain approach documented in [the Open City optimization plan](OPEN_CITY_60_FPS_PLAN.md) and [its asset source notes](assets/sources/open-city/README.md). Keep editable source models, texture masters, and attribution under `assets/sources/jungle-run/`. Put generated assets under `src/assets/game/jungle-run/`. Use Open City’s vendored React Native Filament and the existing Metro GLB configuration.

1. **Build an asset kit.** Author modular bridge decks, trail edges, arches, rocks, foliage and obstacles. Establish meters, stable pivots, segment entry and exit sockets, and consistent node names. Keep collision and route metadata in JSON next to the visual assets.
2. **Export and inspect.** Export glTF 2.0 GLBs, validate each file, and record nodes, materials, primitives, skin joints, and animations. Deduplicate materials and textures, prune unused data, and weld where the resulting mesh and shading match.
3. **Optimize geometry.** Use Meshopt simplification for distant foliage, repeated props, and scenery meshes. Preserve nearby silhouettes and all required character animation. A/B test quantization and mesh compression against the pinned Filament build. Measure disk size, decode time, and upload time separately.
4. **Optimize textures.** Atlas repeated materials where practical, keep mipmaps, and test KTX2 with ETC1S for suitable color maps and UASTC for normals, packed material maps, and textures prone to compression artifacts. Compare on the target renderer and retain a compatible encoding where decode, visuals, or GPU memory miss the target. [Khronos texture compression workflow](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/subpages/KTXArtistGuide_glTF-Transform.md)
5. **Package shared assets once.** Load repeated props as instances when the installed renderer supports the required scene setup. Combine static same-material geometry within a segment when culling still works well. Ship separate visual LODs as needed. Inspect alpha overdraw in foliage and limit real-time shadow casters. [React Native Filament instancing](https://margelo.github.io/react-native-filament/docs/guides/instancing)
6. **Rebuild reproducibly.** Add a project-local Jungle Run preparation script with pinned tool versions and an output manifest. Record source and generated sizes, visual budgets, level of detail, GPU texture estimates, and source licenses. Review matched camera captures for compression artifacts, broken animation, and visible LOD transitions.

### Initial performance budgets

These are planning targets. Confirm them on representative Android devices before release.

| Metric | Starting target |
| --- | --- |
| Presented frame rate | 60 FPS on the reference midrange device. Offer a stable 30 FPS preset for lower-tier devices. |
| Visible geometry | Target 140k triangles or fewer in a typical view. Test the heaviest fork and foliage scenes separately. |
| Render submissions | Start with a budget of 90 visible draw submissions in typical play. Profile shadows and transparent materials separately. |
| Compressed game assets | Up to 24 MiB for the first zone and shared runner kit. Aim for 45 MiB total for the two-zone launch. |
| Texture residency | Target 96 MiB or less for active game textures on the default preset. Track process memory separately. |
| Gameplay ready | Target 3 seconds for a cold first run on the reference device. Time loading, decode, and first presentation. |
| Sustained play | Test 15-minute runs with retries. Track p95 and p99 frame times, load hitches, memory growth, and thermal behavior. |

Keep a small rolling pool of route segments ahead of and behind the player. Preload from the next region in a bounded queue and recycle segments, coins, hazards, and effects as they leave view. Bake environmental detail into authored assets before using additional real-time effects. Use the lower preset to reduce shadows, effects, and distant foliage before sacrificing nearby obstacle clarity.

## 8. WallFlash integration and implementation

| Area | Planned implementation |
| --- | --- |
| Navigation | Add a Jungle Run card in `src/Screens/GamesScreen.tsx` and a lazy route through `src/Navigation/StackNavigation.tsx`. Own the portrait orientation while focused, and restore the app’s expected orientation on exit. |
| UI | Use `src/Screens/games/JungleRunGame.tsx` for the entry point, backed by focused menu, HUD, results, settings, and shop components. Keep gameplay buttons and commerce state accessible to the React Native UI. |
| Runtime | Put deterministic movement, segments, collision, and scoring in `src/Games/JungleRun/`. Use fixed simulation steps and a Filament render callback or worklet for transforms. Publish HUD snapshots at a bounded rate so React avoids per-frame updates. |
| Collisions | Test simple swept hit volumes in track coordinates at segment seams and high speeds. Use data-defined lane occupancy and obstacle requirements. Validate segment choices against jump, slide, and lane-change timing. |
| Save | Store a versioned Jungle Run snapshot with MMKV and a Zustand store, using the Open City progress store as a reference. Include coins, owned outfits, records, daily state, unique transaction IDs, and a pending resume when applicable. Serialize writes through one action path. |
| Lifecycle | Pause simulation and sound when unfocused, backgrounded, or presenting an ad. Reset the frame clock before resuming. Release assets when leaving the game and verify that returning to Open City still enters landscape. |
| Diagnostics | Record aggregate run milestones, load timing, failure reason, coin source and sink, outfit purchases, and ad offer, show, and reward. Use WallFlash’s existing analytics path and avoid emitting individual pickup events. |

## 9. Milestones and acceptance

| Milestone | Deliverable | Accept when |
| --- | --- | --- |
| 1. Graybox | One portrait trail, swipe controls, camera, placeholders, and restart. | One thumb can clear every obstacle and choose both branches. Replaying a seed produces the same route sequence. |
| 2. Art and performance slice | Fern Canopy, runner animation, original asset set, and benchmark captures. | First-minute gameplay reads clearly, compressed GLBs load on the pinned renderer, and memory stabilizes over repeated runs. |
| 3. Economy and ads | Saved balance, coin revives, outfit shop, and rewarded video. | Coins, purchases, and resumes survive restart. Duplicate, skipped, failed, and late ad callbacks settle correctly. Offline play and retry work. |
| 4. Launch content | Flooded Ruins, Daily Trail, challenges, wallpapers, settings, and tutorial. | Zone changes play smoothly, both orientation flows work, and the whole launch experience can be completed without a video. |
| 5. Release validation | Android internal release, test ads, then staged rollout. | Compare the agreed device tiers, review licensed assets, validate consent and live ad configuration, and monitor first-run completion, crashes, next-day return, and revenue per active player. |

**Test coverage.** Add deterministic checks for impossible route transitions, collisions at speed, save migrations, insufficient coins, duplicate pickups and rewards, double taps on Continue, midnight crossing, and crash recovery. Include manual checks for portrait safe areas, backgrounding, audio focus, early ad close, no fill, and switching between Games, Jungle Run, and Open City. Run code and asset validation without a device first. Schedule physical-device profiling for the implementation phase because frame pacing and visual quality need measurement on target hardware.

**Post-launch order.** Tune the first minute and coin prices from observed runs. Then add one new district or obstacle set at a time. Prioritize replay rate, next-day return, and the proportion of players voluntarily choosing rewarded ads before expanding monetization.

## Implementation status

Jungle Run is available from the Android Games tab in the source build. It includes Fern Canopy, Flooded Ruins, Endless, Daily Trail, a tutorial, the coin wallet, paid continues, four outfit colorways with 3D previews, rewarded coins, and a distance-based 3D wallpaper unlock. The graphics revision integrates ready-made CC0 bridge, explorer, tree, foliage, ruin, and obstacle models with baked track layouts, pooled Meshopt-compressed GLBs, and two levels of rainforest detail. [Asset credits and rebuild instructions](assets/sources/jungle-run/README.md)

The rainforest update adds irregular soil banks, scanned cliff faces, layered canopy cutouts baked from detailed tree meshes, and a waterfall dressed with scanned rocks. A photographed HDR panorama lights the scene and reflects in the river. The higher-quality preset also enables moving river normals and canopy shadows.

Debug builds request AdMob test rewarded ads. Release builds use `jungleRun.rewardedAdUnitId` in [app.json](app.json) when configured. Otherwise they use WallFlash’s existing production rewarded unit. A dedicated unit allows Jungle Run’s revenue to be broken out in AdMob.

Target-device frame pacing, visual review, actual ad delivery, economy tuning, and staged rollout remain release checks.
