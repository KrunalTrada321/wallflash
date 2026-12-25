# Jungle Run trail expansion

## Encounters

| Encounter | Player action | Placement |
| --- | --- | --- |
| Fallen stone and fire vents | Jump over low rubble or a flame. Pick a clear lane if the timing is tight. | Introduce rubble early and add flames in later ruins. |
| Hanging vines | Slide under the leafy curtain. | Alternate with roots and timber beams in the canopy. |
| Rope crossing | Jump toward a hanging rope. Catch it automatically and swing over a broken lane. | Introduce after normal jumps. Neighboring lanes remain available. |
| Floodgate | Time a lane change or pass through while the gate is raised. | Later ruins sections. The gate moves before the runner reaches it. |

Use original obstacle meshes and reuse the renderer's instance-pooling approach. Introduce the new encounters after the opening stretches of Endless and Daily Trail, and keep seeded routes deterministic. Place each new encounter with a usable alternate lane. Put an elevated coin trail on the rope route to reward catching it. Show a short hint before each special encounter and a specific hint after failure. Keep the existing tutorial, continuing rules, and coin wallet.

Verify collision timing, rope capture and release, gate phases, lane availability, TypeScript, and the Android asset bundle without launching the game on a device.
