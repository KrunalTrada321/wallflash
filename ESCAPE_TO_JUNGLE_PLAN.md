# Escape to Jungle -- five-level plan

**The Flooded Gate** stays as Level 1. Each new level will be longer than the last and introduce a new mechanic. The landscape camera and controls stay familiar. Difficulty increases through the puzzles, routes, and timing.

| Level | Mission | What changes | First-clear target |
|---|---|---|---|
| **1. The Flooded Gate** | Escape the abandoned waterworks and reach the ranger marker. | Move a timber crate onto the pressure plate, redirect the sluice to lower the drawbridge, and wait for the boar to clear the trail. | **5-8 min** |
| **2. Canopy Freight** | Restore a freight lift and reach the upper canopy station. | Two baskets share a counterweight. Load the lower basket, ride up, then use a ledge bypass to release the brake from above. The first lift teaches the rule in a safe yard. The second requires choosing what to bring along. | **8-12 min** |
| **3. Sunken Observatory** | Find and open a sealed passage beneath an abandoned observatory. | Rotate mirrors to send a beam across the ruins. The first beam teaches alignment. Later, opening a shutter changes which mirror receives light. The player can see the beam's path and walk both routes to inspect the mechanism. | **12-16 min** |
| **4. Storm Ridge** | Secure a route across an exposed ridge during a storm. | Gusts push the ranger on exposed paths. Moving flags and loose leaves warn before each gust. Cross between stone shelters and fasten three braces to create a permanent safe route. The longer crossings require reading the wind and planning where to stop. | **16-22 min** |
| **5. The Three-Seal Vault** | Restore three signal stations and open the final vault. | Three branches reuse familiar tools in new layouts. Each activates a symbol on a central signal board. The final puzzle uses that board to connect all three signals at once. The branches can be tackled in any order, and each completed branch becomes a checkpoint. | **22-28 min** |

The clear times are design targets. Each level unlocks the next on completion, supports **Play, Resume, and Replay**, and awards its first-clear bonus once. Retries stay free. A checkpoint restores solved mechanisms and collected coins so a mistake in the last section won't force the player through the whole level again.

## Paid hints

Tapping **Hint** opens the current puzzle's panel and shows the coin price before purchase. Each puzzle offers a **Clue** and a more direct **Show next action** hint.

| Level | Clue | Show next action |
|---|---:|---:|
| The Flooded Gate | 5 coins | 10 coins |
| Canopy Freight | 5 coins | 10 coins |
| Sunken Observatory | 6 coins | 12 coins |
| Storm Ridge | 7 coins | 14 coins |
| The Three-Seal Vault | 8 coins | 16 coins |

The direct hint names the object, explains what to do, and highlights it in the scene. Example hints:

- **Canopy Freight.** Put the marked weight in the basket on the ground. When the upper basket comes down, step onto it and release the brake.
- **Sunken Observatory.** Open the east shutter first. Then rotate the middle mirror until the beam hits the crescent receiver.
- **Storm Ridge.** Wait in this alcove until the flag drops. Cross to the second shelter and fasten the brace on its left wall.
- **The Three-Seal Vault.** The leaf and river signals are connected. Rotate the upper tile to bring the mountain signal into the center socket.

A purchased hint updates as the player advances through that puzzle. The player pays once and can reopen it for free. The wallet debit and hint unlock save together. If the player is short on coins, the panel shows the shortfall. **Every level remains solvable offline without buying hints or watching ads.**

## Implementation order

1. **Expand the level and save system.** Replace the single-level assumptions with a shared level registry for unlocks, checkpoints, hints, and rewards. Preserve existing Level 1 progress.
2. **Build Levels 2-5 in order.** Give each its own route, scenery, and puzzle state. Reuse the landscape controls and Open City-style HUD. Load each level's assets when it opens and stage larger areas as the player approaches.
3. **Connect the hint panel and results screens.** Tie each hint to the actual puzzle step. Add **Next Level** on clears and a final escape screen after Level 5.
