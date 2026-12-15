# SKY DIVE: POOL DROP — Shared Spec (all agents read this)

Browser 3D game, Three.js (ES module at `src/vendor/three.module.js`, import as `import * as THREE from './vendor/three.module.js'`).
Zero-dependency Python 3 asyncio HTTP+WebSocket server (`server.py`, PORT env, default 8095). No npm, no CDN, no external assets — all textures procedural (CanvasTexture), all audio WebAudio.
Visual target: modern 2027 look — ACES tone mapping, sRGB, soft shadows, PBR MeshStandard/Physical materials, bloom-like emissive glow, golden-hour sky gradient, fog, crisp UI with glassmorphism.

## Gameplay
- Up to 4 players (single player vs 0–3 AI bots, or private multiplayer room with code).
- Everyone starts on the rooftop of a tall skyscraper (roof at y = 120). Below, far off at ground level, is a SMALL rooftop-style swimming pool somewhere in a city plaza (pool water area ~6m x 4m, randomized position 25–60m away horizontally from the tower base each round, seeded so all MP clients match).
- Modes: `PARACHUTE` (press Space mid-air to deploy chute, then glide/steer with WASD; chute slows fall ~5 m/s, forward glide ~9 m/s) and `FREEFALL` (no chute; only limited air steering ~4 m/s horizontal, run-up jump from roof edge matters).
- Run on roof with WASD, mouse to look (pointer lock), Space to jump off edge. Third-person chase camera.
- Landing: if XZ inside pool water rect when y reaches water level → SPLASH = WIN (score by distance to pool center: bullseye bonus). Otherwise → SPLAT = LOSE (ragdoll-ish tumble, dust). Results screen ranks all players; round restarts on host "NEXT ROUND".
- Parachute landing too fast? not punished; freefall into pool is a win (it's a cartoon game).

## Module contracts (own ONLY your files)

### `src/world.js` — Visual Design Lead
`export function buildWorld(scene, renderer, seed)` returns
```
{ group: THREE.Group,
  roofY: 120, roofBounds: {minX,maxX,minZ,maxZ}, spawnPoints: [{x,z,yaw}x4],
  edgeDir: {x,z},  // unit vector pointing from roof center toward the open jump edge facing the pool
  pool: { x, z, w, d, waterY },   // small water rect (~6.2m x 4.4m), distance 28-48m from tower center, waterY ~ 0.6
  groundY: 0,
  colliders: [{minX,maxX,minY,maxY,minZ,maxZ}], // roof parapet (LEAVE JUMP EDGE OPEN!), rooftop props, surrounding skyscrapers
  update(dt, t),  // animate water caustics/ripples, clouds, glowing target ring, beacon, flags, city lights, particles
  splash(x,y,z),  // big water splash particle burst
  dust(x,y,z),    // impact dust puff particles
  dispose()       // cleanly removes group & fx from scene and disposes geometries/materials/textures
}
```
Includes: hero glass-curtain skyscraper (roof ~22m x 22m at y=120) with helipad markings, AC units, antenna, neon-lit parapet edge glow strip, sleek cantilevered jump platform/diving board extending slightly from the pool-facing jump edge (NO parapet collider blocking that jump edge!), surrounding city skyscrapers with lit procedural glass windows (keep a generous clear plaza radius >= 14m around the pool and clear flight corridor between tower jump edge and pool!), plaza with modern trees/lights, the small luxury swimming pool (mosaic tile texture, animated turquoise water with caustics, underwater glow, pulsing cyan/gold target ring & vertical light beacon clearly visible from 120m up), golden-hour sky dome gradient + sun disc + drifting clouds, directional + hemisphere lighting with 2048 soft shadows, ACES Filmic tone mapping + sRGB. Pool position derived deterministically from `seed`.

### `src/character.js` — Character Design Lead
`export function createCharacter({ color, name, isLocal })` returns
```
{ root: THREE.Group, // local origin y=0 at feet, faces -Z at yaw=0
  setPose(state, t, speed, tiltX, tiltZ), // state: 'idle'|'run'|'jump'|'fall'|'chute'|'splash'|'splat'|'cheer'
  setChute(open, progress), // open: bool, progress: 0..1 animated ram-air canopy unfurl
  setName(name),
  dispose()
}
```
Stylish modern 2027 stylized character (~1.8m tall, Fortnite/Apex-meets-arcade silhouette): aerodynamic helmet with reflective cyan/gold visor, athletic jumpsuit/wingsuit in player color with crisp white/neon accent stripes & knee/shoulder pads, tactical gloves, chunky modern boots, sleek parachute rig backpack with metallic clasps. Smooth procedural animation for every pose (idle breathing, athletic sprint limb swing, leap, arched X-spread skydive freefall with fluttering limbs, upright harness dangle under canopy with steering toggles in hands, celebratory arms-up jump cheer, flat cartoon splat tumble). Colorful 7-cell ram-air parachute canopy with ribs, air-intake vents, player-color accent stripes, and crisp taut suspension lines that smoothly unfurl from the backpack via `setChute(open, progress)`. Floating high-DPI CanvasTexture nameplate sprite (hidden or subtle for `isLocal`).

### `src/game.js`, `src/audio.js`, `index.html`, `style.css`, `server.py`, `render.yaml` — Gameplay & Netcode Engineer
Physics, input, camera, HUD (altitude meter, vertical/horizontal speed, wind indicator, 3D/HUD distance-to-pool arrow, chute deploy prompt, mode badge), modern 2027 glassmorphism menus (callsign, suit color, PARACHUTE vs FREEFALL mode select, solo 0–3 AI bots, create/join 4-letter room code, waiting lobby with ready-up + host-only mode/start), AI bots that run off the jump edge and steer/glide toward the pool (some nail it, some slightly miss for fun competition!), results podium screen ranking SPLASH winners (by bullseye distance to pool center) above SPLAT losers + host "NEXT ROUND" (new seed). WebSocket sync (20 Hz state, host-chosen `{seed, mode}` broadcast on `startRound`, server-collected `landed` results -> `roundResults`). Seeded wind per round. WebAudio SFX: dynamic wind rush scaling with speed, jump whoosh, crisp parachute pop + canopy flap, big water splash + crowd cheer on WIN, cartoon thud/splat on LOSE.
Server: zero-dependency Python 3 asyncio HTTP+WS (`PORT` env default `8095`, `/ws`, `/health`, no-cache static serving), rooms by 4-letter code, max 4 players, ready-up lobby, host-only start/next-round.
