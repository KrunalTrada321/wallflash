# Open City missions, coins, and vehicle ownership

## The player loop

**Open the map → pick a mission → travel to its start ring → accept the job → earn coins → buy a vehicle → call it when you need it.**

Start with Marina Dispatch, Harbor Galleria, and the ferry terminal. Give the player reasons to revisit familiar characters and go to new districts. Vice City is a reference for choosing activities in an open city and following recurring characters. Give Open City its own locations, cast, objectives, artwork, and UI. [Rockstar’s Vice City overview](https://www.rockstargames.com/games/vicecity)

Open City already has a zoomable map, street waypoints, an enterable mall, a waterfront handoff, a checkpoint run, and saved cash. Build on these systems and keep the existing Ferrari available as the starter car. [City map](src/Games/OpenCity/CityMap.tsx) · [Routing](src/Games/OpenCity/navigation.ts) · [Local progress](src/Games/OpenCity/progress.ts) · [Improvement roadmap](OPEN_CITY_IMPROVEMENT_ROADMAP.md)

## 1. Map markers and mission start rings

| State | Map | In the city |
| --- | --- | --- |
| Available | Category icon with name, reward, and start location in the detail card | An illuminated ground ring appears nearby |
| Active | Pinned objective with a route to the current step | A goal marker, interactable, or checkpoint gate appears at the relevant location |
| Completed | Checkmark, best time or medal, and Replay if supported | An eligible replay is available at the same location |
| Locked | Dimmed icon for discovered locations, with the unlock requirement in the detail card | The location stays visible and becomes usable when requirements are met |

Use icons and text for Story, Race, Delivery, Service, Boat, Air, and Exploration. Add category filters and a list for accessibility. Show major missions at city zoom and the exact entrances, parking bays, or docks at street zoom. For an indoor start, include the floor in the detail card and link it to the building floor plan.

1. **Select a mission.** Tap its pin to see the objective, expected duration, coin award, and whether a vehicle is provided. **Set route** gives directions to the start. The mission starts from its ring in the world.
2. **Arrive at the ring.** Place it on a safe, walkable surface with a clear approach. Start with a pedestrian radius of about 2 m. A driving start can be wider and require a stopped or slow vehicle. Fade the ring in nearby, display its icon and name, and show **Start mission** in range. Moving away dismisses the prompt.
3. **Accept the job.** Tapping Start validates requirements, saves a start checkpoint, and opens a short briefing. Use subtitles and allow players to skip repeated scenes. Start any timer when control returns to the player.
4. **Follow one objective at a time.** Keep the next step and any necessary time or vehicle information on the HUD. Route to the correct door, dock, or helipad. Use a distinct shape for driving checkpoint gates so they read differently from start rings.
5. **Finish or recover.** Save completion and its reward together. Show coins earned, records, and unlocks, then offer Continue, Replay, or Retry as appropriate. Restore the last safe checkpoint after failure. Abandoning from Pause returns to free roam with the player’s saved coins and vehicles.

Keep one active mission at a time. The player can still preview other missions and explicitly abandon the current job. During a mission, use the next objective as the default route. Clearing a manual pin restores that route. Protect the player from starting a mission accidentally while passing through the ring, driving at speed, jumping, or on the wrong floor.

## 2. Mission lineup

Each job should give the player a different reason to visit its location, a clear win condition, and a safe retry. These are **proposed first-clear awards**.

| Mission | Start ring | What the player does | Coins | When it opens |
| --- | --- | --- | ---: | --- |
| Harbor Handoff | Marina Dispatch | Collect a parcel, park at Harbor Galleria, and deliver it to the information desk | 180 | Intro |
| Checkpoint Run | Marina Row pull-off | Complete the existing nine-checkpoint course and record a time | 120 | Intro |
| Last Ferry | Ferry terminal | Deliver one item before departure using the waterfront road or a shorter foot route | 160 | After Harbor Handoff |
| Market Pickup | Market entrance | Collect two orders on foot and deliver them to different stalls | 210 | After Harbor Handoff |
| Switchback Cup | Hillview turnout | Race a hill route with tight turns and optional medals | 260 | Hillview road available |
| Breakwater Service | Service depot | Borrow a van, collect supplies, and park in a marked service bay | 320 | Depot and ground vehicle selection ready |
| Glass Quarter Sprint | Galleria parking | Beat a point-to-point time using an eligible owned or loaner car | 350 | Driving checkpoint recovery ready |
| Rough Water | Dock office | Borrow a boat, cross the harbor with cargo, and dock at the destination | 440 | Boat and working dock available |
| Festival Line | Night market | Make three supply stops as the waterfront lights come on | 590 | Night market and service jobs ready |
| Rooftop Relief | Ferry helipad | Use an assisted loaner helicopter to deliver equipment between prepared pads | 650 | Flight tutorial and roof landings ready |
| Lighthouse After the Storm | Harbor control | Carry supplies to the lighthouse with an eligible boat or helicopter and return safely | 700 | Island and water or air access ready |

Ship Harbor Handoff, Checkpoint Run, and Last Ferry first. Reuse the current waterfront, the car, and the mall for those jobs. Introduce a dispatcher who sends the player out, a mall attendant who receives the first parcel, and a ferry crew member who offers later work. Keep later jobs behind the locations and controls they need.

Define missions with stable IDs, category, start location and control mode, prerequisites, objective steps, checkpoint poses, time limits, allowed vehicle classes, loaners, and rewards. Reuse objective types such as Reach, Interact, Collect, Deliver, Park, Pass checkpoints, Dock, and Land. Test gates in sequence and check the relevant parcel, seat, dock, or stationary vehicle before marking a step complete.

Save a retry checkpoint at meaningful boundaries. Restore the item, timer, character, and vehicle state together. Borrowed vehicles remain available for eligible retries and return to their provider when the job ends. An owned vehicle used for a job remains owned afterward.

## 3. Coin economy

Use **Open City Coins** as the game’s single currency. Migrate existing saved cash to coins at **1 to 1**. Preserve the old balance, harbor stage, completed deliveries, engine level, and best time. Mark Harbor Handoff and Checkpoint Run as first-clear paid for players who completed them before the migration. Record that the migration ran so reopening the game cannot add the balance twice.

| Source | Starting rule |
| --- | --- |
| First mission clear | Pay the full authored award once. Preserve mission earnings offline. |
| Eligible replay | Pay a smaller award, around 20–30% of the first clear. Start Checkpoint Run replays at 35 coins per completed run. |
| Medals and discoveries | Give small one-time awards for first medals or discoveries. Record their IDs separately from repeat clear statistics. |
| Optional rewarded ad | Offer a fixed 40 coins per earned reward, with up to three granted bonuses per day as a starting playtest setting. |

Four early first clears total **670 coins**, enough for the proposed 450-coin scooter. The 11 listed first clears total **3,980 coins**, enough for both the proposed **700-coin coupe and 3,200-coin helicopter** through missions alone. Story jobs provide an eligible loaner whenever they need a special vehicle. This lets players spend coins on a vehicle they like without stopping campaign progress. Tune awards, prices, repeat payouts, and time to first purchase after playtesting.

Show the balance in Pause, the vehicle catalog, and mission results. During play, show a brief notification when coins change. Keep a recent history of credits and purchases so players can see how they earned or spent their coins.

## 4. Optional rewarded ads

Offer **Watch ad · +40 coins** in the wallet and optionally on mission results after the normal payout is saved. The player opts in each time and can continue if the offer is skipped or unavailable. Coins and vehicles are usable by the same player inside Open City. Keep them separate from wallpaper premium and exclude cash redemption, gifting, and trading. [Google AdMob rewarded-ad policy](https://support.google.com/admob/answer/7313578)

1. **Prepare.** Use a dedicated game rewarded placement and use test ads during development. Load asynchronously outside the game loop. Show only from the wallet or results when another fullscreen ad is absent. Keep existing app-open ad suppression during the game. [Google’s Android rewarded-ad guide](https://developers.google.com/admob/android/rewarded) · [WallFlash ad manager](src/Components/AppOpenAdManager.ts) · [Existing wallpaper reward](src/Components/RewardedPremiumAd.tsx)
2. **Show.** Create a one-use reward attempt ID that includes the promised amount and placement. Pause the world, clear held inputs, and remember the safe return screen before opening the ad. Display the reward configured for that placement.
3. **Grant.** The SDK’s earned-reward event triggers the credit. Save the coins and the used attempt ID in one update before showing the confirmed balance. Dismissal restores the UI. Keep the two events independent and handle duplicate callbacks safely. [Google’s reward and dismissal callbacks](https://developers.google.com/admob/android/rewarded)
4. **Recover.** Early dismissal, lost connectivity, no fill, and show errors return to the wallet or results with the base mission award intact. Show a clear unavailable or retry state. If an earned reward encounters a save error while the app is running, retain a pending credit and retry safely. Count only saved credits toward the cap.

For the offline single-player version, the wallet can remain local. If a future release adds a connected economy or cross-device synchronization, use a backend with server-side verification and unique transaction IDs. Choose an authoritative ledger before synchronization so a client event and a server callback cannot both credit one ad. [Google server-side reward verification](https://developers.google.com/admob/android/ssv)

## 5. Vehicle catalog and purchase

Use a marked **Vehicle Depot** for road vehicles and the harbor **Helipad Office** for aircraft. Show both on the city map. The depot or office opens a preview catalog. **Pause → My Vehicles** shows ownership and access without bringing back the removed Garage option.

| Vehicle | Starting price | Why to own it | Unlock |
| --- | ---: | --- | --- |
| Existing Ferrari | Included | Keep the fast starter and saved engine upgrades | From the start |
| Marina scooter | 450 | Easy to park and useful on short trips | Harbor Handoff |
| Touring coupe | 700 | Stable everyday handling and useful in road jobs | Last Ferry |
| Service pickup | 1,000 | Secure cargo and better handling on rough lanes | Breakwater Service |
| Apex supercar | 1,850 | High-speed racing and strong boost response | Switchback Cup |
| Harbor speedboat | 1,500 | Direct access to docks, island routes, and water jobs | Rough Water |
| Harbor helicopter | 3,200 | Rooftop travel, island access, and flight jobs | Rooftop Relief and flight tutorial |

Each listing shows a preview, handling summary, exact price, unlock requirement, and **Buy** or **Owned**. Offer a loaner test drive or training flight at the correct venue. A helicopter purchase should include a clearly marked first pickup at the harbor helipad.

Recheck the price, unlock, and balance at confirmation. Debit and add the model to the player’s inventory in one saved update before showing success. Treat duplicate taps as one purchase. Record a stable vehicle ID, individual customization, and the ownership transaction. If a later model requires a download, show the status before purchase and provide a safe pickup once it is ready.

An owned vehicle remains owned after a crash, mission failure, or restart. Keep early recovery free. Add optional spending on paint or appearance once the base fleet works. Give each vehicle a clear handling or access reason to use it.

## 6. Call an owned vehicle during play

Provide **Pause → My Vehicles → Call vehicle**. Add a small contextual shortcut when the player is safely on foot in free roam. Show the selected vehicle’s position and offer **Track** or **Recall**. Leave the player and their camera where they are.

| Situation | What happens |
| --- | --- |
| Call a road vehicle outdoors | Reserve a nearby curb or turnout with a clear approach, safe heading, and open space. Prepare the car and mark the pickup on the map. |
| Call a boat | Offer the closest discovered compatible dock and route to its boarding point. |
| Call a helicopter | Offer the nearest unlocked helipad and let the player choose another eligible pad. Deliver the aircraft to the pad and route to its entrance. |
| Inside the mall or on an elevated walkway | Choose an exterior pickup reachable from an available exit. Keep the floor plan visible until the player leaves. |
| The nearest space is blocked | Select the next compatible curb, depot, dock, or helipad. Explain the changed pickup location in the HUD. |
| A mission accepts an owned vehicle | Allow a call at its start or a designated service checkpoint. Pause the mission timer there only if that job allows it. |
| A race is underway or a mission requires a particular loaner | Explain the restriction and show the next place where a call is permitted. Provide checkpoint recovery or restore the loaner when appropriate. |
| An owned vehicle overturns, sinks, or is destroyed | Offer recovery at a safe pickup. Restore the same model, paint, and saved upgrades. |

1. **Reserve a destination.** Use authored pickup points connected to the road, dock, or flight network. Select by travel time and access so a depot across the harbor does not win just because it is close in a straight line. Check ground clearance, space, traffic, bodies nearby, scene readiness, and roof clearance for aircraft.
2. **Prepare and place.** Show Queued, Preparing, or Ready for pickup. The first version can use an out-of-sight spawn at the reserved spot. Add animated delivery later where it can use existing vehicle routes. Recheck the space before spawning. If it becomes blocked, try the next eligible spot or return a useful failure state.
3. **Preserve existing vehicles.** Allow one active personal vehicle and one pending call in the first release. A mission loaner can coexist with a parked personal car. Replace a personal vehicle only after its replacement is ready and the previous one is unoccupied. Leave the previous vehicle available if the call fails or is canceled.
4. **Recover after interruption.** Save a location or pickup anchor and the selected vehicle ID. On app restart, reconcile any incomplete delivery with that record and prevent duplicate parked copies. A short cooldown after a completed call can reduce spawn churn. Recovery, tracking, and normal ownership stay available offline.

## 7. Implementation and acceptance checks

| Step | Deliverable | Verify before moving on |
| --- | --- | --- |
| 1. Mission starts and wallet | Mission catalog, map layers, start rings, checkpoints, and a coin ledger | Start both existing jobs from the map, finish and retry, and verify the correct saved stage, balance, and one-time award after restart |
| 2. Ground fleet | Vehicle Depot, inventory, two buyable vehicles, and road dispatch | Buy with mission coins, call from two districts, recover from a blocked pickup, and preserve ownership and customization after restart |
| 3. Rewarded ads | Optional game placement and wallet history | Use test ads to check earned, skipped, failed, duplicate, late, and reordered callbacks. Verify one earned credit and the full normal mission reward. |
| 4. Mission variety | Ferry, pickup, service, and race jobs with loaners | Finish the available campaign without ads or purchased vehicles. Check that first-clear and medal awards are paid once and retries restore the right state. |
| 5. Boats and helicopters | Docks, flight handling, helipads, and dispatch by vehicle class | Borrow a helicopter for Rooftop Relief, buy one with earned coins, call it to a safe pad, and use it in an eligible mission |

Use the existing simulation for proximity checks, objective state, and placement. Keep the catalog, briefing, wallet, ad handling, and saved transactions outside the frame loop. Render only nearby 3D start rings and the active objective. Preload one upcoming mission or called vehicle and reuse visible marker effects. Before expanding the fleet, profile map opening, first call, first mission start, and sustained ground and air sessions on an Android release build.

### Saved state and transaction rules

| Record | Minimum data |
| --- | --- |
| Wallet | Integer coin balance, processed transaction IDs, recent visible history, and rewarded-ad count for the current local day |
| Mission progress | Completed mission IDs, first-clear awards already paid, best times and medals, active attempt ID, objective index, and last safe checkpoint |
| Owned vehicles | Personal vehicle IDs, model IDs, customization, selected vehicle, and a safe parking or pickup anchor |
| Dispatch | Request ID, selected vehicle, pickup candidate, and last completed request so a restart can resume or safely cancel |

Use one serialized save path for mission rewards, ad rewards, and purchases. Key a first clear by mission ID, a replay by attempt ID, an ad by reward attempt ID, and a purchase by its stable inventory item or transaction ID. Write the balance, affected unlocks, and processed ID together. Save the active attempt before handing control to the simulation. A local release can recover events that it saved before termination. Reliable recovery for an earned ad event the app never received depends on server-side verification and reconciliation. [Google server-side reward verification](https://developers.google.com/admob/android/ssv)

Check app backgrounding during a reward, double tapping Buy, aborting a mission with a loaner, and calling a vehicle while loading a new district. Verify offline earnings and the migration from the current save. Check that wallpapers and Twins Connect still open normally.

## First playable version

A player taps **Marina Dispatch** on the map, reaches the lit ring, starts Harbor Handoff, and sees **180 coins** saved after finishing. They earn more coins through Checkpoint Run and Last Ferry, with an optional rewarded ad available in the wallet. At the Vehicle Depot they buy a scooter or coupe. On their next outing they call it, follow its pickup marker, and drive it into an eligible mission. The helicopter uses the same ownership and request flow when flight and helipads are ready.
