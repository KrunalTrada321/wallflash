# Open City improvement roadmap

## My assessment

Open City is a playable third-person sandbox inside WallFlash. It has enough working pieces to build a good game around. The biggest gap is the experience between activities. You can drive, swim, jump, fight, and finish a delivery, but there are few reasons to turn down an unfamiliar street, remember a particular character, or come back tomorrow.

I would build **one complete waterfront neighborhood** around a working mall, a night market, and the existing harbor. Give it recurring characters, jobs with different objectives, a good driving route, and an interactive map. Expand with a hill district and a reachable island once the waterfront is enjoyable and runs smoothly on the target phones.

This assessment comes from the current workspace and the public references below. The feel of the controls and the actual frame pacing on phones still need physical-device playtesting.

## What the current build offers

| Area | In the workspace today | What would improve the experience |
| --- | --- | --- |
| City | A waterfront grid roughly 488 × 480 world units, 18 named districts, an outer loop, parks, and a swimmable coast | Distinct street layouts, memorable destinations, enterable buildings, and places with a purpose at different times of day |
| Player | Third-person movement, swipe camera, analog sprint, steerable autorun, jumping, swimming, fists, and two visible arcade blasters | A more predictable camera near walls, smoother movement over curbs and stairs, readable hit reactions, and adjustable touch controls |
| Vehicles | One player-driveable Ferrari with nitro and eight traffic cars using three original supercar models | Several driveable vehicle classes, more convincing grip and suspension, traffic rules, and reasons to choose different vehicles |
| NPCs | Sidewalk routes, look-at reactions, fleeing, knockdowns, and recovery | People with destinations and routines, nearby dialogue, and changes in behavior that other NPCs notice |
| Activities | A 90-second checkpoint delivery with saved payouts and best time | A short campaign, repeatable jobs with different rules, and discoveries worth finding between missions |
| Map | Minimap and full-city overview showing the player, parked Ferrari, and active checkpoints | Pinch zoom, drag, recenter, waypoint routing, meaningful places, and floor plans inside large buildings |
| Presentation | Cinematic loading art, arcade HUD, a daylit waterfront, bundled audio, and adaptive rendering settings | Consistent in-game art direction, richer animation and sound, quality presets, and measured frame pacing on Android |

The original project plan describes an earlier build. The current sources give the baseline for this roadmap. [City data](src/Games/OpenCity/waterfront.json) · [City map](src/Games/OpenCity/CityMap.tsx) · [Scene](src/Games/OpenCity/CityScene.tsx) · [NPCs and traffic](src/Games/OpenCity/streetLife.ts) · [Save data](src/Games/OpenCity/progress.ts)

## What to take from the references

| Reference | What it offers | How Open City can use the idea |
| --- | --- | --- |
| Vice City | Distinct neighborhoods, a strong period atmosphere, a character-led campaign, and mobile controls and graphics settings | Give the waterfront an original identity and recurring characters. Let players customize touch input and graphics on their phones. [Rockstar](https://www.rockstargames.com/games/vicecity) · [Google Play](https://play.google.com/store/apps/details?id=com.rockstargames.gtavc) |
| Car Parking Multiplayer | A driving-focused world with vehicle interiors, car services, customization, and varied challenges | Make each car worth driving and give places like a service station or parking deck a gameplay purpose. [Google Play](https://play.google.com/store/apps/details?id=com.olzhas.carparking.multyplayer) |
| Gangstar Vegas | A city with races, missions, fights, and different kinds of vehicles | Use a few well-developed activities to give different players reasons to explore the same streets. [Google Play](https://play.google.com/store/apps/details?id=com.gameloft.android.ANMP.GloftGGHM) |
| Off the Road | Walking, driving, boating, and helicopter travel open different parts of the landscape | Build an island route for boats and a hilltop or rooftop destination for aircraft so each mode changes where the player can go. [Google Play](https://play.google.com/store/apps/details?id=com.dogbytegames.offtheroad) |

Create original geography, missions, characters, vehicle designs, artwork, music, and interface elements for Open City.

## What a good session should feel like

- **First two minutes.** Spawn with a clear view of the car, the promenade, and a place worth visiting. Teach walking, camera movement, and interaction with short prompts the player can dismiss. Let players drive immediately or explore on foot. Introduce the map when they need directions.
- **First ten minutes.** Drive a job with a pickup and drop-off, enter the mall, and meet someone the player will see again. Offer another activity nearby and save progress when the first job ends.
- **Coming back.** Offer a route to beat, a vehicle to unlock, a new job from a familiar character, or a destination the player saw earlier and can now reach. Keep free roam useful after the available jobs are complete.

## 1. City layout, variety, and expansion

| Area | Signature landmark | What the player can do |
| --- | --- | --- |
| Marina Row and Old Town | A covered night market opening onto the promenade | Meet a dispatcher, make short foot deliveries, visit a café, and find a pedestrian shortcut to the ferry |
| Glass Quarter | Harbor Galleria, a two-floor mall with rooftop parking | Pick up jobs, browse a few shops, use the parking deck, and reach a roof with a distinct view |
| Breakwater and South Wharf | A working ferry terminal with a signal tower | Take harbor jobs, launch a boat, use swimming ladders, and explore an industrial driving route |
| Hillview | A ridge road ending at an observatory | Drive switchbacks, run a downhill time trial, visit a lookout, and land a helicopter |
| Harbor island | An old lighthouse and a short service road | Reach an isolated viewpoint, discover a side story, and return through a different route by boat or helicopter |

- **Make streets less uniform.** Keep the grid in the oldest blocks. Add a curved coastal road, irregular intersections, a narrow market lane, hill roads, and overpasses. Give the player natural boundaries such as sea walls, cliffs, fences, and working gates. Show blocked routes clearly.
- **Give places a history.** Use faded signs, patched pavement, shutters, loading doors, puddles, clutter, murals, and mismatched storefronts where they say something about the district. Keep cars, people, and important entrances readable in busy scenes.
- **Support different speeds.** Connect a wide driving loop to slower neighborhood streets. Add alleys and stairs that save time on foot, a service road under the highway, and a route recognizable from the air. Design intersections around sightlines, turning room, and places to get out safely.
- **Expand in connected pieces.** Finish the waterfront first. Extend it with a ridge road and a distinctive hill district, then add the island and harbor crossing. Drive each addition in both directions. Give it a destination, an activity, a memorable view, and a meaningful route choice before extending again.
- **Playtest the density.** On a main route, aim to pass something interesting every 20–40 seconds of ordinary driving. Observe how long players spend in empty stretches before deciding how much larger the map should become.

## 2. Zoomable city map and navigation

The full map is a fixed SVG overview. The active delivery line joins checkpoints directly, so it gives a direction without describing legal turns or obstacles. The next map should use the same world data for roads, bridges, doors, and routes. [Current map implementation](src/Games/OpenCity/CityMap.tsx)

1. **Add zoom and pan.** Open centered near the player. Pinch around the point under the fingers, drag with one finger, and clamp panning so the map stays reachable. Add zoom buttons, Center on me, and Fit city. Restore the view when players reopen it during the same session.
2. **Use three levels of detail.** At city zoom show districts, major roads, bridges, and landmarks. At neighborhood zoom show side streets, facilities, parked vehicles, and jobs. At close zoom show building and parking entrances, walkways, and stairs. Keep priorities and text size readable.
3. **Make markers usable.** Tap a destination for its name and available activities, then set a waypoint. Offer filters for Missions, Places, and Transport. Distinguish your own parked car from the player marker. Show an edge arrow on the minimap when a destination is outside its view.
4. **Route on the right network.** Use a road and path graph with direction, travel mode, street names, and elevation. Route cars to parking or drop-off entrances, pedestrians to doors or stairs, and boats to docks. Distinguish bridges from the roads underneath and reroute after a missed turn. Keep a clearly marked direct waypoint for destinations without a suitable route.
5. **Add interior plans.** Show a simplified mall floor plan when inside. Let players switch floors and find the stairs, entrances, exits, and rooftop parking. Use stable landmark IDs across the map, signs, jobs, and save files.
6. **Verify the full interaction.** Check panning, pinching, marker selection, world edges, floor changes, and bridge routes. Pause safely on opening. On close, clear held run, throttle, and fire inputs so the game resumes without a surprise action.

Cache the streets and footprints and update the map camera and small marker layer on gestures. Keep city-exploration tools in the expanded map and the driving minimap lightweight.

## 3. Enterable buildings and the mall

Build an enterable café first to prove transitions and indoor movement. Follow with **Harbor Galleria** as the first major interior. Give it a ground-floor arcade, a balcony, three usable storefronts, public stairs, a service corridor used by jobs, and rooftop parking. Provide a public street entrance, a loading entrance, and a legible way out.

- Mark usable doors clearly and show a short prompt only while nearby. Ordinary shutters, visible shop displays, and closed service doors can add character to the rest of the street.
- Preload an interior near its entrance. Use a compact interior scene or culled zone with a short door animation or fade if needed. Preserve the active mission, time of day, parked vehicle, and exit heading. Each door should return the player to a safe position.
- Tune indoor camera distance and wall clearance. Check stairs, landings, door frames, railings, and narrow aisles with the same movement controls. Save safely inside or recover to the nearest valid exit if a later update changes the layout.
- Give the mall its own behavior. Shoppers stop at displays, a shopkeeper remembers a delivery, sound changes between the atrium and the service corridor, and the roof serves a different purpose from the ground floor. Reuse the system for the ferry office, service depot, and observatory.

## 4. Vehicles, traffic, and travel variety

| Vehicle | Gameplay role | What should feel different |
| --- | --- | --- |
| Supercar and everyday coupe | Street races, free driving, and deliveries | Different traction, braking, steering, engine response, headlights, and cockpit details |
| Pickup or service van | Cargo and roadside jobs | Wider turns, heavier acceleration, better curb clearance, and a working cargo area |
| Scooter or motorcycle | Short trips through market streets | Light steering, lean, clear curb behavior, and forgiving mounting and dismounting |
| Speedboat and harbor utility boat | Island access, supply runs, and time trials | Buoyancy, wide turns at speed, wake and spray, dock assistance, and recovery if beached |
| Helicopter | Rooftop landings, sightseeing, and short rescue or supply jobs | Assisted hover, clear altitude and landing cues, rotor audio, and a new view of landmarks below |

- Make more vehicles driveable before increasing the fleet. Start with a coupe, a supercar, and a van. Build a reusable transition between walking, driving, boating, and flying that handles safe entry, seats, exits, cameras, missions, and saved vehicle selection. Preserve existing vehicle progress where compatible.
- Tune suspension and weight transfer, tire grip, turning at speed, braking, reverse, boost, and recovery after collisions. Use wheel animation, engine notes, body roll, and subtle haptics to communicate what the vehicle is doing. Add assisted steering for players who prefer it.
- Give traffic destinations and rules. Turn the current loops into lane routes with traffic lights, stop lines, yielding, and crossings. Add working lights, believable speeds, parked cars, and recovery for stuck traffic. Spawn and remove vehicles out of view and simulate nearby traffic in more detail.
- Start the helicopter at the ferry helipad. Teach ascent, descent, yaw, hover, and landing between two prepared pads. Check skyline detail, faster world streaming, roof collision, and safe exits before enabling free flight. Give boats a proper dock and an island destination. Revisit planes when the world can support a useful airstrip and longer approaches.

## 5. NPCs, interaction, and combat

- **Give pedestrians destinations and observable routines.** A barista opens a café, a commuter walks from the ferry to the mall, and a mechanic moves between service bays. Implement a small set of schedules first. Add waiting, sitting, browsing, checking traffic, crossing, and talking before increasing crowd size.
- **Make reactions coherent.** Let NPCs notice proximity, noise, a blocked path, fast traffic, or someone else’s reaction. Use readable transitions for noticing, looking, stepping aside, helping, fleeing, and returning to a routine. Keep simultaneous voices limited so a busy block still sounds intelligible.
- **Develop recurring characters.** Start with a dispatcher, a shopkeeper, a mechanic, and a harbor pilot. Give each a recognizable location, voice or subtitle style, and more than one activity. Show the result of a mission with a delivered item, changed dialogue, or a familiar character appearing somewhere new.
- **Improve arcade combat feedback.** Keep fists, Pulse, and Scatter as a small, readable set. Tune selection and aim feedback, punch windup and contact, knockdown and recovery, and occlusion around walls and floors. Give encounters simple objectives and a way to disengage. Deliveries and exploration should also support players who prefer peaceful free roam.
- **Simulate detail where it matters.** Near the player, use navigation data for sidewalks, crossings, interiors, and doors. Reserve full animation and richer reactions for visible or interactive characters. Track lightweight schedules farther away. Add simple fictional city responses to disruptions when basic routines work, such as a shop temporarily closing or a character remembering what happened.

## 6. Controls, camera, and clean HUD

| Mode | Primary actions | Improvements to ship |
| --- | --- | --- |
| On foot | Move, look, sprint, jump, interact | Fixed or floating stick, full-stick sprint and toggle Run, sensitivity and dead-zone options, a predictable facing direction, and easier action buttons to reach |
| Driving | Steer, accelerate, brake, boost, exit | Button and analog steering, optional assists, chase-camera distance, explicit reverse behavior, and a readable speed and boost display |
| Swimming and boating | Move, change direction, dock or climb out | Marked ladders and docks, a water-level camera, and a clear exit prompt |
| Flight | Turn, climb, descend, hover or land | Assisted and manual presets, altitude feedback, and control positions usable while holding two inputs at once |
| Map and menus | Pan, zoom, choose, recenter, close | Equivalent buttons for gestures, clear focus states, and Android Back closing the topmost view |

- Show the minimap, active goal, and context controls. Show weapons on foot, flight information while flying, and prompts only when an action is available. Offer a reduced HUD for sightseeing and photos.
- Improve the camera near walls and in tight alleys. Add smooth recentering, optional auto-follow, separate horizontal and vertical sensitivity, optional inversion, and reduced shake. Set different camera distances for walking, sprinting, driving, and interiors. Keep the player oriented when changing modes.
- Add a layout editor with safe-area snapping, button scale and opacity, and left-handed presets. Verify simultaneous joystick, camera, and action input, gesture cancellation, rotation, and pause. Provide hold and toggle alternatives, readable subtitles, icon-plus-text cues, and optional vibration and aim assistance. Controller support should cover menus as well as movement. [Xbox input and mobile accessibility guidance](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107)

## 7. Graphics, animation, and sound

- **Give the city an art direction.** Use salt-worn concrete and cool harbor water by day, then warm shop lights and deep teal or violet streets at night. Use original signs, typography, street furniture, and car finishes. Concentrate street-level detail where players slow down or get out of a car, and give landmarks strong silhouettes that read from a distance.
- **Improve lighting in layers.** Start with a consistent sky, baked ambient shading on walls and interiors, soft contact shadows under cars and people, and a few emissive signs. Add headlights, glass reflections, night lighting, and rainy pavement by quality tier. Maintain readable road markings and controls in sun, rain, and darkness.
- **Polish animation by usage.** Tune idle, walk, jog, and sprint blending and match foot cadence to actual speed. Add turning, stopping, stepping up, landing, swimming strokes, climbing onto a dock, and getting in and out of a car. Add hand and foot placement for the player and important nearby characters where it improves repeated interactions. [Epic locomotion blending reference](https://dev.epicgames.com/documentation/unreal-engine/locomotion-based-blending-in-unreal-engine)
- **Show vehicle motion clearly.** Give the player’s vehicles readable cabins, wheels, brakes, and lights. Build separate detail levels for nearby cars and distant traffic. Use spray, wake foam, and tire marks to show where the vehicle is making contact and how fast it is moving.
- **Build a soundscape that changes by place.** Mix nearby footsteps, water, wind, traffic, engines, interiors, and voices at separate volumes. Limit overlapping street dialogue. Add surface-specific steps and positional vehicle audio. Offer separate effects, dialogue, music, and ambience sliders, plus optional radio using original or appropriately cleared music.
- **Show the game players will get.** Keep the cinematic loading art and progress feedback. Use representative gameplay screenshots and videos for the Games card previews and any store listing.

## 8. Smoothness, architecture, and Android verification

Keep Filament for the first complete neighborhood. Profile a dense street, the mall, and an elevated overview before deciding whether to add heavier native physics, a navigation library, or a dedicated game engine. If collision, streaming, or authoring remains a bottleneck, compare a single small scene in the proposed alternative. Include build size, offline operation, input latency, and WallFlash integration in the decision.

- **Separate update rates.** Run movement and collision on a fixed simulation step and interpolate rendered poses. Update distant NPCs, traffic, and routes less frequently. Pass discrete events and throttled values to React for the HUD. Move texture decoding, model loading, shader preparation, and save writes away from the active frame loop.
- **Stream districts and interiors.** Use stable chunk IDs and preload neighboring chunks based on heading and speed. Use a larger preload range for flight and nitro. Share materials and textures, keep collision proxies separate from detail meshes, and pool traffic, NPCs, and effects. Keep coarse collision and navigation ready while detail loads, and unload distant interiors once the player has moved safely away.
- **Offer sustainable quality presets.** Performance can use lower render scale and fewer fully animated crowds and effects. Balanced should be the default candidate for midrange phones. High can add draw distance, shadows, and stronger weather effects. Keep mission timing, important characters, and road collision consistent across presets. Offer a stable 30 FPS mode for phones that cannot sustain 60 FPS. [Android game optimization](https://developer.android.com/games/optimize/overview) · [Android power and thermal guidance](https://developer.android.com/games/optimize/power)
- **Measure presented frames.** Budget about 33.3 ms per frame at 30 FPS and 16.7 ms at 60 FPS. Treat 90 or 120 FPS as optional modes to qualify later. Measure frame-time spikes, memory over repeated interior transitions, startup, CPU and GPU limits, battery, and temperature during sustained sessions. Report measured results by device and preset. [Android slow-session measurement](https://developer.android.com/games/optimize/vitals/slow-session)
- **Repeat the same stress routes.** Walk through a crowded mall, drive through wet intersections, switch between road and boat, and fly low over the city. Use release builds and representative low, midrange, and high-tier phones. Run sustained sessions of at least 15 minutes and check offline saves, background and resume, interruptions, repeated game launches, and returning to Wallpapers or Twins Connect.
- **Protect startup and download size.** Bundle the first neighborhood and core sounds for offline first play. Track sizes by district, benchmark the compression formats the renderer can use, and retire replaced assets. Consider optional Play Asset Delivery packs for later areas if size warrants it, with a clear path to continue playing when a pack is unavailable. [Play Asset Delivery](https://developer.android.com/guide/playcore/asset-delivery)

## 9. Missions, progression, and memorable moments

| Activity | What makes it distinct | Example |
| --- | --- | --- |
| Story job | A recurring person and a result the player can see | Pick up a package outside the mall, hand it over at the ferry desk, then see the market prepare for evening opening |
| Driving challenge | A route that rewards driving technique | The Switchback Cup rewards clean checkpoints and corner exits on a hill road |
| Service call | A problem solved through movement or vehicle choice | Deliver a battery to a stalled van before the last ferry leaves |
| Water or air job | A destination the road network cannot reach | Carry supplies to the lighthouse or pick up a harbor technician at a rooftop landing point |
| Exploration | An optional reward tied to visual clues | Follow old postcards from the market to a mural and then to the actual lookout in the picture |

- Build a short arc of roughly five to eight authored jobs around the same group of characters. Teach one major control at a time in a meaningful situation. Allow free roam between jobs, restart from a sensible checkpoint, and let players abandon or replay jobs quickly.
- Give players reasons to return with clean-driving medals, route best times, short NPC jobs, vehicle trials, photo spots, and discoveries. Reward exploration with car variants, outfits, route access, or upgrades at a physical service location. Keep the clean HUD and the removal of the Garage and Credits menu options. Retain attribution in the packaged documentation.
- Build three moments players might talk about. **Night Market Opening** changes the lights, sound, and crowd on the promenade. **Last Ferry** gives the player a timed handoff and a choice of waterfront or market routes. **Lighthouse After the Storm** ends a water or air trip with a view across the city. Give these scenes playable choices and keep their weather and crowd costs inside the performance budget.
- Version saves for location, safe spawn, mission stage, unlocked vehicles, records, settings, and rewards. Preserve existing saves. Commit completion and its reward together so retries cannot pay twice. Use a safe default when an update removes or repurposes a saved location.
- Preserve offline free roam and the main jobs. Keep maps, settings, retries, and short sessions uninterrupted. Consider optional purchases or rewarded placements after playtests show that players want to return. Measure how a standalone release would compare with maintaining Open City inside WallFlash before making that a product decision.

## 10. Build order and acceptance gates

| Phase | What ships | Move on when |
| --- | --- | --- |
| 1. Controls and navigation | Input and camera polish, zoomable map, waypoints and road routing, a graphics baseline, and save and resume fixes | A new player can walk, sprint, drive, set a destination, and finish a job without help. Map gestures and pause work reliably. The waterfront meets documented frame-pacing targets on the agreed phones. |
| 2. One complete waterfront district | Harbor Galleria, the café and ferry office, crossing and traffic rules, recurring characters, the night market, and the first short mission arc | Players can enter and leave interiors, discover an activity between jobs, and recognize at least two landmarks afterward. Saves survive re-entry and app restarts. |
| 3. Driving and city expansion | More driveable cars, improved handling, Hillview, coastal connectors, a race, and a service job | Each vehicle feels useful, routes have landmarks and choices, navigation works across districts, and a sustained drive meets the performance budget. |
| 4. Water and flight | An island, a working boat launch, an assisted helicopter, helipads, and jobs that use these routes | Land, water, and air trips have distinct destinations. Streaming and memory stay within budget, and recovery works around docks and rooftops. |
| 5. Release polish | Accessibility and quality presets, reliable offline saves, a complete audio mix, localization, device qualification, and store presentation | Fresh install, updates from old saves, offline play, background and resume, interruptions, and long sessions pass. Store media represents actual gameplay. |

**First build I would greenlight.** A player starts on Marina Row, opens the map and zooms in, sets Harbor Galleria as the destination, drives through a working intersection, parks, enters the mall, completes a handoff, and returns to their car. The game saves their progress and offers one new place worth visiting. That single trip exercises the controls, driving, map, NPCs, interior, audio, frame pacing, and mission flow that the larger game depends on.

### What to watch in playtests

- Where players first become lost, miss a usable door, or fail to find a control.
- Whether new players can finish the first trip without coaching and choose a second activity afterward.
- Which places players can describe later, where they voluntarily stop, and which sections feel empty during a long drive.
- Whether vehicles feel distinct, NPC reactions make sense, and map pins land where players expect.
- What changes after a graphics adjustment, thermal slowdown, offline resume, or leaving the game. Pair player reports with device, scene, preset, and frame-time measurements.
