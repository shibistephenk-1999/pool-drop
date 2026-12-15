import * as THREE from './vendor/three.module.js';
import { buildWorld } from './world.js';
import { createCharacter } from './character.js';
import * as audio from './audio.js';

// ==================== CONSTANTS ====================
const SUIT_COLORS = [
  '#38bdf8', // Sky Cyan
  '#fb7185', // Sunset Coral
  '#fbbf24', // Solar Gold
  '#34d399', // Mint Emerald
  '#a78bfa', // Electric Violet
  '#fb923c', // Tangerine
  '#f472b6', // Neon Pink
  '#e2e8f0', // Arctic White
];

const BOT_PROFILES = [
  { name: 'NOVA',   color: '#fb7185' },
  { name: 'APEX',   color: '#fbbf24' },
  { name: 'ZEPHYR', color: '#34d399' },
  { name: 'BOLT',   color: '#a78bfa' },
  { name: 'DRIFT',  color: '#fb923c' },
];

const PLAYER_RADIUS = 0.38;
const PLAYER_HEIGHT = 1.8;
const ROOF_RUN_SPEED = 8.6;
const JUMP_VY = 7.2;
const FREEFALL_GRAVITY = -13.5;
const FREEFALL_TERM_VY = -26.0;
const FREEFALL_AIR_SPEED = 5.6;
const CHUTE_UNFURL_TIME = 0.45;
const CHUTE_GLIDE_SPEED = 10.5;
const CHUTE_SINK_VY = -5.5;
const STATE_SEND_HZ = 20;

// ==================== SEEDED PRNG ====================
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function computeSeededWind(seed) {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const angle = rng() * Math.PI * 2;
  const speed = 1.0 + rng() * 1.2; // 1.0 - 2.2 m/s gentle breeze
  return {
    angle,
    speed,
    x: Math.cos(angle) * speed,
    z: Math.sin(angle) * speed,
  };
}

function cardinalFromAngle(dx, dz) {
  // -Z = N, +X = E, +Z = S, -X = W
  const deg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

// ==================== DOM REFERENCES ====================
const $ = (id) => document.getElementById(id);

const DOM = {
  canvas: $('game-canvas'),
  menuOverlay: $('menu-overlay'),
  inputName: $('input-name'),
  colorSwatches: $('color-swatches'),
  modeParachute: $('mode-parachute'),
  modeFreefall: $('mode-freefall'),
  modeDesc: $('mode-desc'),
  sliderBots: $('slider-bots'),
  botsValue: $('bots-value'),
  btnPlaySolo: $('btn-play-solo'),
  inputRoomCode: $('input-room-code'),
  btnCreateRoom: $('btn-create-room'),
  btnJoinRoom: $('btn-join-room'),
  menuError: $('menu-error'),

  lobbyOverlay: $('lobby-overlay'),
  lobbyCode: $('lobby-code'),
  btnCopyLink: $('btn-copy-link'),
  copyToast: $('copy-toast'),
  lobbyModeHost: $('lobby-mode-host'),
  lobbyModeParachute: $('lobby-mode-parachute'),
  lobbyModeFreefall: $('lobby-mode-freefall'),
  lobbyModeDisplay: $('lobby-mode-display'),
  lobbyPlayers: $('lobby-players'),
  lobbyStatus: $('lobby-status'),
  btnReady: $('btn-ready'),
  btnStartDrop: $('btn-start-drop'),
  btnLeaveLobby: $('btn-leave-lobby'),

  hud: $('hud'),
  hudMode: $('hud-mode'),
  hudRound: $('hud-round'),
  hudWindArrow: $('hud-wind-arrow'),
  hudWindSpeed: $('hud-wind-speed'),
  btnMute: $('btn-mute'),
  hudCamPill: $('hud-cam-pill'),
  hudCompassArrow: $('hud-compass-arrow'),
  hudPoolDist: $('hud-pool-dist'),
  hudPoolBearing: $('hud-pool-bearing'),
  hudPlayers: $('hud-players'),
  hudAlt: $('hud-alt'),
  hudAltFill: $('hud-alt-fill'),
  hudSpeed: $('hud-speed'),
  hudVspeed: $('hud-vspeed'),
  hudPrompt: $('hud-prompt'),
  hudToast: $('hud-toast'),

  pauseOverlay: $('pause-overlay'),
  pauseTitle: $('pause-title'),
  pauseSub: $('pause-sub'),
  btnResume: $('btn-resume'),
  btnPauseRestart: $('btn-pause-restart'),
  btnPauseMenu: $('btn-pause-menu'),

  resultsOverlay: $('results-overlay'),
  resultsTitle: $('results-title'),
  resultsSubtitle: $('results-subtitle'),
  resultsModeTag: $('results-mode-tag'),
  resultsList: $('results-list'),
  resultsWaitMsg: $('results-wait-msg'),
  btnNextRound: $('btn-next-round'),
  btnResultsLobby: $('btn-results-lobby'),
  btnResultsMenu: $('btn-results-menu'),
};

// ==================== THREE.JS SETUP ====================
const renderer = new THREE.WebGLRenderer({
  canvas: DOM.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
if ('SRGBColorSpace' in THREE) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.2, 1200);
camera.position.set(22, 132, 22);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ==================== GAME STATE ====================
const state = {
  screen: 'menu', // 'menu' | 'lobby' | 'playing' | 'results'
  isMultiplayer: false,
  selectedColor: SUIT_COLORS[0],
  selectedMode: 'PARACHUTE',
  botCount: 3,

  // Active round info
  world: null,
  seed: 202701,
  mode: 'PARACHUTE',
  roundNum: 1,
  wind: computeSeededWind(202701),
  roundElapsed: 0,
  paused: false,
  downCam: false,
  soloFinishTimer: -1,
  toastTimer: 0,

  // Entities
  local: null,
  bots: [],
  remotes: new Map(), // id -> remote actor

  // Camera
  camYaw: 0,
  camPitch: -0.25,
  camPos: new THREE.Vector3(0, 126, 10),
  camLook: new THREE.Vector3(0, 121, 0),
  orbitAngle: 0,

  // Input
  keys: Object.create(null),
  pointerLocked: false,
  mouseDragging: false,
  lastMouseX: 0,
  lastMouseY: 0,

  // Multiplayer / WS
  ws: null,
  myId: null,
  roomCode: null,
  hostId: null,
  myReady: false,
  lobbyPlayers: [],
  lastStateSentAt: 0,
  pendingAction: null,
};

// ==================== WORLD LIFECYCLE ====================
function clearCharacters() {
  if (state.local?.char) {
    scene.remove(state.local.char.root);
    state.local.char.dispose();
  }
  state.local = null;

  for (const b of state.bots) {
    if (b.char) {
      scene.remove(b.char.root);
      b.char.dispose();
    }
  }
  state.bots = [];

  for (const r of state.remotes.values()) {
    if (r.char) {
      scene.remove(r.char.root);
      r.char.dispose();
    }
  }
  state.remotes.clear();
}

function loadWorld(seed) {
  if (state.world) {
    state.world.dispose();
    state.world = null;
  }
  state.seed = seed;
  state.wind = computeSeededWind(seed);
  state.world = buildWorld(scene, renderer, seed);
}

function getWorldMeta() {
  const w = state.world;
  const roofY = w?.roofY ?? 120;
  const groundY = w?.groundY ?? 0;
  const roofBounds = w?.roofBounds ?? { minX: -11, maxX: 11, minZ: -11, maxZ: 11 };
  const pool = w?.pool ?? { x: 0, z: -38, w: 6.2, d: 4.4, waterY: 0.6 };
  let edgeDir = w?.edgeDir;
  if (!edgeDir || (edgeDir.x === 0 && edgeDir.z === 0)) {
    const len = Math.hypot(pool.x, pool.z) || 1;
    edgeDir = { x: pool.x / len, z: pool.z / len };
  } else {
    const len = Math.hypot(edgeDir.x, edgeDir.z) || 1;
    edgeDir = { x: edgeDir.x / len, z: edgeDir.z / len };
  }
  const defaultYaw = Math.atan2(-edgeDir.x, -edgeDir.z);
  const rawSpawns = Array.isArray(w?.spawnPoints) && w.spawnPoints.length > 0
    ? w.spawnPoints
    : [
        { x: -3, z: 3, yaw: defaultYaw },
        { x: 3, z: 3, yaw: defaultYaw },
        { x: -3, z: -1, yaw: defaultYaw },
        { x: 3, z: -1, yaw: defaultYaw },
      ];
  return {
    roofY,
    groundY,
    roofBounds,
    pool,
    edgeDir,
    defaultYaw,
    spawnPoints: rawSpawns,
    colliders: Array.isArray(w?.colliders) ? w.colliders : [],
  };
}

// ==================== ACTOR CREATION ====================
function createActor({ id, name, color, isLocal, isBot, spawn }) {
  const char = createCharacter({ color, name, isLocal });
  const roofY = getWorldMeta().roofY;
  const yaw = typeof spawn.yaw === 'number' ? spawn.yaw : getWorldMeta().defaultYaw;
  char.root.position.set(spawn.x, roofY, spawn.z);
  char.root.rotation.y = yaw;
  char.setChute(false, 0);
  scene.add(char.root);

  return {
    id,
    name,
    color,
    isLocal: !!isLocal,
    isBot: !!isBot,
    char,
    x: spawn.x,
    y: roofY,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    tiltX: 0,
    tiltZ: 0,
    onRoof: true,
    coyoteTimer: 0.15,
    jumpLockTimer: 0,
    chuteOpen: false,
    chuteProg: 0,
    pose: 'idle',
    status: 'ROOF', // 'ROOF' | 'FALLING' | 'GLIDING' | 'SPLASH!' | 'SPLAT!'
    landed: false,
    win: false,
    bullseye: false,
    dist: 999,
    landTime: 0,
    // For smooth remote interpolation
    tx: spawn.x,
    ty: roofY,
    tz: spawn.z,
    tyaw: yaw,
    tchuteOpen: false,
    tchuteProg: 0,
    ttiltX: 0,
    ttiltZ: 0,
  };
}

// ==================== PHYSICS & COLLISION ====================
function isInsidePoolXZ(x, z, pool) {
  return (
    Math.abs(x - pool.x) <= pool.w * 0.5 &&
    Math.abs(z - pool.z) <= pool.d * 0.5
  );
}

function getPoolEdgeMissDist(x, z, pool) {
  const dx = Math.max(0, Math.abs(x - pool.x) - pool.w * 0.5);
  const dz = Math.max(0, Math.abs(z - pool.z) - pool.d * 0.5);
  return Math.hypot(dx, dz);
}

function resolveRoofSupport(actor, prevY, meta) {
  const { roofY, roofBounds, colliders } = meta;
  let supportY = null;

  // Main skyscraper roof deck
  const margin = 0.35;
  if (
    actor.x >= roofBounds.minX - margin &&
    actor.x <= roofBounds.maxX + margin &&
    actor.z >= roofBounds.minZ - margin &&
    actor.z <= roofBounds.maxZ + margin
  ) {
    if (prevY >= roofY - 0.55 && actor.y <= roofY + 0.18 && actor.vy <= 0) {
      supportY = roofY;
    }
  }

  // Walkable rooftop platforms / diving board / AC tops near roofY
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.maxY < roofY - 1.5 || c.maxY > roofY + 2.5) continue;
    if (
      actor.x + PLAYER_RADIUS > c.minX &&
      actor.x - PLAYER_RADIUS < c.maxX &&
      actor.z + PLAYER_RADIUS > c.minZ &&
      actor.z - PLAYER_RADIUS < c.maxZ
    ) {
      if (prevY >= c.maxY - 0.45 && actor.y <= c.maxY + 0.15 && actor.vy <= 0) {
        if (supportY === null || c.maxY > supportY) {
          supportY = c.maxY;
        }
      }
    }
  }
  return supportY;
}

function resolveColliders(actor, prevY, meta) {
  const { roofY, colliders } = meta;
  const feetY = actor.y;
  const headY = actor.y + PLAYER_HEIGHT;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (headY <= c.minY || feetY >= c.maxY - 0.05) continue;
    if (
      actor.x + PLAYER_RADIUS <= c.minX ||
      actor.x - PLAYER_RADIUS >= c.maxX ||
      actor.z + PLAYER_RADIUS <= c.minZ ||
      actor.z - PLAYER_RADIUS >= c.maxZ
    ) {
      continue;
    }

    // If actor is high up (on roof or jumping right off edge), gently slide horizontally
    if (actor.y >= roofY - 6.0) {
      // Allow stepping onto low ledge/platform
      if (prevY >= c.maxY - 0.35 && actor.vy <= 0) {
        actor.y = c.maxY;
        actor.vy = 0;
        actor.onRoof = true;
        continue;
      }
      const penL = actor.x + PLAYER_RADIUS - c.minX;
      const penR = c.maxX - (actor.x - PLAYER_RADIUS);
      const penF = actor.z + PLAYER_RADIUS - c.minZ;
      const penB = c.maxZ - (actor.z - PLAYER_RADIUS);
      const minPen = Math.min(penL, penR, penF, penB);
      if (minPen === penL) {
        actor.x = c.minX - PLAYER_RADIUS;
        if (actor.vx > 0) actor.vx = 0;
      } else if (minPen === penR) {
        actor.x = c.maxX + PLAYER_RADIUS;
        if (actor.vx < 0) actor.vx = 0;
      } else if (minPen === penF) {
        actor.z = c.minZ - PLAYER_RADIUS;
        if (actor.vz > 0) actor.vz = 0;
      } else {
        actor.z = c.maxZ + PLAYER_RADIUS;
        if (actor.vz < 0) actor.vz = 0;
      }
    } else {
      // Below roofY - 6m: hitting a surrounding building roof or wall = SPLAT!
      if (prevY >= c.maxY - 0.8 && actor.vy <= 0) {
        actor.y = c.maxY;
      } else {
        const penL = actor.x + PLAYER_RADIUS - c.minX;
        const penR = c.maxX - (actor.x - PLAYER_RADIUS);
        const penF = actor.z + PLAYER_RADIUS - c.minZ;
        const penB = c.maxZ - (actor.z - PLAYER_RADIUS);
        const minPen = Math.min(penL, penR, penF, penB);
        if (minPen === penL) actor.x = c.minX - PLAYER_RADIUS;
        else if (minPen === penR) actor.x = c.maxX + PLAYER_RADIUS;
        else if (minPen === penF) actor.z = c.minZ - PLAYER_RADIUS;
        else actor.z = c.maxZ + PLAYER_RADIUS;
      }
      return 'BUILDING_SPLAT';
    }
  }
  return null;
}

function triggerLanding(actor, win, impactY) {
  if (actor.landed) return;
  const meta = getWorldMeta();
  const pool = meta.pool;

  actor.landed = true;
  actor.win = win;
  actor.vx = 0;
  actor.vy = 0;
  actor.vz = 0;
  actor.chuteOpen = false;
  actor.chuteProg = 0;
  actor.tiltX = 0;
  actor.tiltZ = 0;
  actor.landTime = state.roundElapsed;
  actor.dist = Math.hypot(actor.x - pool.x, actor.z - pool.z);
  actor.bullseye = win && actor.dist < 1.0;

  if (win) {
    actor.y = pool.waterY - 0.25;
    actor.status = 'SPLASH!';
    actor.pose = 'cheer';
    state.world?.splash(actor.x, pool.waterY, actor.z);
    if (actor.isLocal) {
      audio.splash();
      audio.cheer();
      if (actor.bullseye) audio.bullseye();
      showToast(
        actor.bullseye
          ? `BULLSEYE SPLASH! ${actor.dist.toFixed(2)}m`
          : `SPLASH! ${actor.dist.toFixed(2)}m from center`,
        true
      );
    }
  } else {
    actor.y = impactY;
    actor.status = 'SPLAT!';
    actor.pose = 'splat';
    state.world?.dust(actor.x, impactY + 0.12, actor.z);
    if (actor.isLocal) {
      audio.splat();
      const miss = getPoolEdgeMissDist(actor.x, actor.z, pool);
      showToast(
        miss < 25 ? `SPLAT! Missed pool by ${miss.toFixed(1)}m` : 'SPLAT! Hit the city!',
        false
      );
    }
  }

  actor.char.setChute(false, 0);

  if (actor.isLocal) {
    // Release pointer lock cleanly so results/orbit feel great
    if (document.pointerLockElement === DOM.canvas) {
      document.exitPointerLock();
    }
    state.paused = false;
    DOM.pauseOverlay.classList.add('hidden');

    if (state.isMultiplayer) {
      sendLocalState(true);
      wsSend({
        type: 'landed',
        win: actor.win,
        dist: Number(actor.dist.toFixed(2)),
        time: Number(actor.landTime.toFixed(2)),
        x: Number(actor.x.toFixed(2)),
        y: Number(actor.y.toFixed(2)),
        z: Number(actor.z.toFixed(2)),
      });
    } else {
      // Solo: give remaining bots up to 5.5s to finish landing, or finalize right away if all landed
      if (state.bots.every((b) => b.landed)) {
        state.soloFinishTimer = 1.6;
      } else {
        state.soloFinishTimer = 5.5;
      }
    }
  }
}

function stepActorPhysics(actor, moveInputX, moveInputZ, desiredYaw, wantJump, wantChute, dt) {
  if (actor.landed) return;

  const meta = getWorldMeta();
  const prevY = actor.y;
  if (actor.jumpLockTimer > 0) actor.jumpLockTimer = Math.max(0, actor.jumpLockTimer - dt);

  // Normalize horizontal move input (already in world XZ space)
  let inLen = Math.hypot(moveInputX, moveInputZ);
  let dirX = inLen > 0.001 ? moveInputX / Math.max(1, inLen) : 0;
  let dirZ = inLen > 0.001 ? moveInputZ / Math.max(1, inLen) : 0;
  inLen = Math.min(1, inLen);

  // Can deploy chute?
  if (
    wantChute &&
    state.mode === 'PARACHUTE' &&
    !actor.onRoof &&
    !actor.chuteOpen &&
    actor.y < meta.roofY - 1.2
  ) {
    actor.chuteOpen = true;
    actor.chuteProg = 0;
    if (actor.isLocal) audio.chuteOpen();
  }

  if (actor.onRoof) {
    actor.coyoteTimer = 0.15;
    actor.status = 'ROOF';
    const targetVx = dirX * ROOF_RUN_SPEED;
    const targetVz = dirZ * ROOF_RUN_SPEED;
    const accel = inLen > 0.05 ? 36 : 24;
    actor.vx = lerp(actor.vx, targetVx, clamp(accel * dt, 0, 1));
    actor.vz = lerp(actor.vz, targetVz, clamp(accel * dt, 0, 1));

    if (inLen > 0.08) {
      const moveYaw = Math.atan2(-dirX, -dirZ);
      actor.yaw = lerpAngle(actor.yaw, moveYaw, clamp(12 * dt, 0, 1));
    }

    actor.tiltX = lerp(actor.tiltX, 0, clamp(10 * dt, 0, 1));
    actor.tiltZ = lerp(actor.tiltZ, 0, clamp(10 * dt, 0, 1));

    if (wantJump && actor.jumpLockTimer <= 0) {
      actor.vy = JUMP_VY;
      // Forward sprint leap boost off the skyscraper roof!
      actor.vx += dirX * 1.75;
      actor.vz += dirZ * 1.75;
      actor.onRoof = false;
      actor.coyoteTimer = 0;
      actor.jumpLockTimer = 0.25;
      actor.pose = 'jump';
      if (actor.isLocal) audio.jump();
    }
  } else {
    // Airborne!
    actor.coyoteTimer = Math.max(0, actor.coyoteTimer - dt);
    if (wantJump && actor.coyoteTimer > 0 && actor.jumpLockTimer <= 0) {
      actor.vy = JUMP_VY;
      actor.vx += dirX * 1.75;
      actor.vz += dirZ * 1.75;
      actor.coyoteTimer = 0;
      actor.jumpLockTimer = 0.25;
      if (actor.isLocal) audio.jump();
    }

    if (actor.chuteOpen) {
      actor.status = 'GLIDING';
      actor.chuteProg = Math.min(1, actor.chuteProg + dt / CHUTE_UNFURL_TIME);

      // Compute forward/right relative to actor yaw for banking feel
      const fwdX = -Math.sin(actor.yaw);
      const fwdZ = -Math.cos(actor.yaw);
      const rightX = Math.cos(actor.yaw);
      const rightZ = -Math.sin(actor.yaw);

      // Responsive glide steering + gentle forward drift when idle
      let targetVx, targetVz;
      if (inLen > 0.08) {
        targetVx = dirX * CHUTE_GLIDE_SPEED;
        targetVz = dirZ * CHUTE_GLIDE_SPEED;
        const steerYaw = Math.atan2(-dirX, -dirZ);
        actor.yaw = lerpAngle(actor.yaw, steerYaw, clamp(4.8 * dt, 0, 1));
      } else {
        // Soft neutral glide in current facing direction
        targetVx = fwdX * 3.0;
        targetVz = fwdZ * 3.0;
      }

      // Add seeded wind drift
      targetVx += state.wind.x * 0.85;
      targetVz += state.wind.z * 0.85;

      actor.vx = lerp(actor.vx, targetVx, clamp(3.6 * dt, 0, 1));
      actor.vz = lerp(actor.vz, targetVz, clamp(3.6 * dt, 0, 1));

      // Smoothly brake fall into gentle glide sink (~5.5 m/s)
      const fwdDot = dirX * fwdX + dirZ * fwdZ;
      const targetSink = fwdDot < -0.35 ? -4.5 : fwdDot > 0.45 ? -6.0 : CHUTE_SINK_VY;
      actor.vy = lerp(actor.vy, targetSink, clamp(6.2 * dt, 0, 1));

      // Expressive banking tilt under canopy
      const sideDot = dirX * rightX + dirZ * rightZ;
      actor.tiltZ = lerp(actor.tiltZ, -sideDot * 0.34, clamp(6 * dt, 0, 1));
      actor.tiltX = lerp(actor.tiltX, fwdDot * 0.22, clamp(6 * dt, 0, 1));
    } else {
      actor.status = actor.y < meta.roofY - 1.5 ? 'FALLING' : 'ROOF';
      // Freefall gravity & terminal velocity
      actor.vy = Math.max(FREEFALL_TERM_VY, actor.vy + FREEFALL_GRAVITY * dt);

      // Air steering: preserve initial roof run-up momentum while letting player steer
      const targetVx = dirX * FREEFALL_AIR_SPEED + state.wind.x * 0.45;
      const targetVz = dirZ * FREEFALL_AIR_SPEED + state.wind.z * 0.45;

      if (inLen > 0.08) {
        // Blend smoothly so run-up leap carries forward well for 28–50m pools!
        actor.vx = lerp(actor.vx, targetVx, clamp(1.35 * dt, 0, 1));
        actor.vz = lerp(actor.vz, targetVz, clamp(1.35 * dt, 0, 1));
        const airYaw = Math.atan2(-dirX, -dirZ);
        actor.yaw = lerpAngle(actor.yaw, airYaw, clamp(4.5 * dt, 0, 1));
      } else {
        // Gentle air drag + wind
        actor.vx = lerp(actor.vx, state.wind.x * 0.45, clamp(0.45 * dt, 0, 1));
        actor.vz = lerp(actor.vz, state.wind.z * 0.45, clamp(0.45 * dt, 0, 1));
      }

      if (typeof desiredYaw === 'number' && inLen <= 0.08) {
        actor.yaw = lerpAngle(actor.yaw, desiredYaw, clamp(2.0 * dt, 0, 1));
      }

      const fwdX = -Math.sin(actor.yaw);
      const fwdZ = -Math.cos(actor.yaw);
      const rightX = Math.cos(actor.yaw);
      const rightZ = -Math.sin(actor.yaw);
      const sideDot = dirX * rightX + dirZ * rightZ;
      const fwdDot = dirX * fwdX + dirZ * fwdZ;
      actor.tiltZ = lerp(actor.tiltZ, -sideDot * 0.45, clamp(6 * dt, 0, 1));
      actor.tiltX = lerp(actor.tiltX, fwdDot * 0.35, clamp(6 * dt, 0, 1));
    }
  }

  // Integrate position
  actor.x += actor.vx * dt;
  actor.y += actor.vy * dt;
  actor.z += actor.vz * dt;

  // Check roof deck support
  const supY = resolveRoofSupport(actor, prevY, meta);
  if (supY !== null) {
    actor.y = supY;
    actor.vy = 0;
    actor.onRoof = true;
    actor.chuteOpen = false;
    actor.chuteProg = 0;
  } else if (actor.onRoof) {
    // Stepped off the roof edge!
    actor.onRoof = false;
  }

  // Check rooftop/building colliders
  const hitRes = resolveColliders(actor, prevY, meta);
  if (hitRes === 'BUILDING_SPLAT') {
    triggerLanding(actor, false, actor.y);
    return;
  }

  // Check pool water & plaza ground landing
  const pool = meta.pool;
  if (actor.y <= pool.waterY && isInsidePoolXZ(actor.x, actor.z, pool)) {
    triggerLanding(actor, true, pool.waterY);
    return;
  }
  if (actor.y <= meta.groundY) {
    if (isInsidePoolXZ(actor.x, actor.z, pool)) {
      triggerLanding(actor, true, pool.waterY);
    } else {
      triggerLanding(actor, false, meta.groundY);
    }
    return;
  }

  // Update pose
  const hSpeed = Math.hypot(actor.vx, actor.vz);
  if (actor.onRoof) {
    actor.pose = hSpeed > 0.6 ? 'run' : 'idle';
  } else if (actor.chuteOpen) {
    actor.pose = 'chute';
  } else if (actor.vy > 1.2) {
    actor.pose = 'jump';
  } else {
    actor.pose = 'fall';
  }
}

// ==================== AI BOTS ====================
function spawnSoloBots(count) {
  const meta = getWorldMeta();
  const rng = mulberry32((state.seed ^ 0x51a7c3) >>> 0);
  const usedColors = new Set([state.selectedColor.toLowerCase()]);
  const pool = meta.pool;

  let profileIdx = 0;
  for (let i = 0; i < count; i++) {
    let prof = BOT_PROFILES[profileIdx % BOT_PROFILES.length];
    profileIdx++;
    while (usedColors.has(prof.color.toLowerCase()) && profileIdx < BOT_PROFILES.length + 5) {
      prof = BOT_PROFILES[profileIdx % BOT_PROFILES.length];
      profileIdx++;
    }
    usedColors.add(prof.color.toLowerCase());

    const sp = meta.spawnPoints[(i + 1) % meta.spawnPoints.length];
    const bot = createActor({
      id: `bot-${i + 1}`,
      name: prof.name,
      color: prof.color,
      isLocal: false,
      isBot: true,
      spawn: sp,
    });

    // Mix sharp bullseye bots and slightly wild bots for fun drama!
    const sharp = i === 0 ? rng() < 0.72 : rng() < 0.52;
    const errRadius = sharp ? 0.25 + rng() * 1.45 : 2.6 + rng() * 3.8;
    const errAng = rng() * Math.PI * 2;
    bot.ai = {
      delay: 0.25 + rng() * 0.75,
      aimX: pool.x + Math.cos(errAng) * errRadius,
      aimZ: pool.z + Math.sin(errAng) * errRadius,
      deployAlt: 48 + rng() * 44, // 48m - 92m
      jumped: false,
    };

    state.bots.push(bot);
  }
}

function updateBot(bot, dt) {
  if (bot.landed) return;
  const meta = getWorldMeta();
  const ai = bot.ai;

  if (state.roundElapsed < ai.delay) {
    stepActorPhysics(bot, 0, 0, bot.yaw, false, false, dt);
    return;
  }

  let mx = 0;
  let mz = 0;
  let wantJump = false;
  let wantChute = false;

  if (bot.onRoof) {
    // Run toward the open jump edge along edgeDir, staying centered on jump corridor
    const rb = meta.roofBounds;
    const cx = (rb.minX + rb.maxX) * 0.5;
    const cz = (rb.minZ + rb.maxZ) * 0.5;
    const ex = meta.edgeDir.x;
    const ez = meta.edgeDir.z;

    // Target point just past the open jump edge
    const halfSpan = Math.max(rb.maxX - rb.minX, rb.maxZ - rb.minZ) * 0.5 + 3.0;
    const jumpTargetX = cx + ex * halfSpan;
    const jumpTargetZ = cz + ez * halfSpan;

    // Gently pull laterally toward corridor center first so bot avoids parapet walls
    const relX = bot.x - cx;
    const relZ = bot.z - cz;
    const along = relX * ex + relZ * ez;
    const perpX = relX - along * ex;
    const perpZ = relZ - along * ez;
    const perpDist = Math.hypot(perpX, perpZ);

    if (along < 4.0 && perpDist > 3.2) {
      mx = (cx + ex * 4.5) - bot.x;
      mz = (cz + ez * 4.5) - bot.z;
    } else {
      mx = jumpTargetX - bot.x;
      mz = jumpTargetZ - bot.z;
    }

    // Leap when near the edge!
    const distFromCenter = Math.hypot(bot.x - cx, bot.z - cz);
    if (distFromCenter > (rb.maxX - rb.minX) * 0.42 && !ai.jumped) {
      wantJump = true;
      ai.jumped = true;
    }
  } else {
    // Steer toward personal aim point (with partial wind compensation)
    const dx = ai.aimX - bot.x;
    const dz = ai.aimZ - bot.z;
    const dist = Math.hypot(dx, dz);

    if (state.mode === 'PARACHUTE' && !bot.chuteOpen) {
      const needEarlyChute = dist > 26 && bot.y < meta.roofY - 12;
      if (bot.y <= ai.deployAlt || needEarlyChute) {
        wantChute = true;
      }
    }

    if (bot.chuteOpen) {
      // Smooth proportional homing + flare when directly over target
      const compX = dx - state.wind.x * 1.1;
      const compZ = dz - state.wind.z * 1.1;
      const clen = Math.hypot(compX, compZ);
      if (dist > 1.2) {
        const gain = clamp(clen / 7.0, 0.25, 1.0);
        mx = (compX / (clen || 1)) * gain;
        mz = (compZ / (clen || 1)) * gain;
      } else {
        // Brake/flare gently over target
        mx = -bot.vx * 0.25;
        mz = -bot.vz * 0.25;
      }
    } else {
      // Freefall steering toward target
      if (dist > 0.6) {
        const compX = dx - state.wind.x * 0.6;
        const compZ = dz - state.wind.z * 0.6;
        const clen = Math.hypot(compX, compZ) || 1;
        const gain = clamp(dist / 6.0, 0.2, 1.0);
        mx = (compX / clen) * gain;
        mz = (compZ / clen) * gain;
      }
    }
  }

  stepActorPhysics(bot, mx, mz, null, wantJump, wantChute, dt);
}

// ==================== CAMERA ====================
function updateCamera(dt, nowSec) {
  const meta = getWorldMeta();

  if (state.screen === 'menu' || state.screen === 'lobby') {
    // Cinematic golden-hour fly-around overlooking tower rooftop & glowing pool!
    state.orbitAngle += dt * 0.14;
    const pool = meta.pool;
    const midX = pool.x * 0.32;
    const midZ = pool.z * 0.32;
    const r = 46;
    const camX = midX + Math.cos(state.orbitAngle) * r;
    const camZ = midZ + Math.sin(state.orbitAngle) * r;
    const camY = meta.roofY + 12 + Math.sin(nowSec * 0.4) * 5;
    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), clamp(dt * 2.5, 0, 1));
    camera.lookAt(midX * 0.65, meta.roofY - 32, midZ * 0.65);
    camera.fov = lerp(camera.fov, 60, clamp(dt * 3, 0, 1));
    camera.updateProjectionMatrix();
    return;
  }

  const p = state.local;
  if (!p) return;

  if (p.landed || state.screen === 'results') {
    // Celebratory / comedic orbit around landing spot
    state.orbitAngle += dt * 0.55;
    const rad = 7.2;
    const desiredPos = new THREE.Vector3(
      p.x + Math.cos(state.orbitAngle) * rad,
      Math.max(meta.groundY + 2.2, p.y + 3.6),
      p.z + Math.sin(state.orbitAngle) * rad
    );
    const desiredLook = new THREE.Vector3(p.x, p.y + 1.1, p.z);
    state.camPos.lerp(desiredPos, clamp(dt * 4.5, 0, 1));
    state.camLook.lerp(desiredLook, clamp(dt * 6.0, 0, 1));
    camera.position.copy(state.camPos);
    camera.lookAt(state.camLook);
    camera.fov = lerp(camera.fov, 62, clamp(dt * 4, 0, 1));
    camera.updateProjectionMatrix();
    return;
  }

  // Active third-person chase camera
  let desiredPos;
  let desiredLook;

  if (state.downCam && p.onRoof) {
    // Rooftop Pool Peek: position camera cleanly past the +12.4m launch overhang looking straight at the pool!
    const edgePeekX = meta.edgeDir.x * 15.0 + meta.pool.x * 0.08;
    const edgePeekZ = meta.edgeDir.z * 15.0 + meta.pool.z * 0.08;
    desiredPos = new THREE.Vector3(edgePeekX, meta.roofY + 4.5, edgePeekZ);
    desiredLook = new THREE.Vector3(meta.pool.x, meta.pool.waterY + 1.5, meta.pool.z);
  } else {
    let targetPitch = state.camPitch;
    if (state.downCam && !p.onRoof) {
      // Mid-air Pool Peek: smoothly tilt camera down toward the pool target!
      const dx = meta.pool.x - p.x;
      const dz = meta.pool.z - p.z;
      const horiz = Math.hypot(dx, dz);
      const alt = Math.max(1, p.y - meta.pool.waterY);
      const angleToPool = -Math.atan2(alt, Math.max(3, horiz));
      targetPitch = clamp(angleToPool, -1.32, -0.35);
    } else if (!p.onRoof) {
      // Subtle downward look bias in air so the tiny pool below is easy to spot!
      targetPitch = clamp(state.camPitch - 0.16, -1.28, 0.45);
    }

    const dist = p.chuteOpen ? 8.6 : p.onRoof ? 4.8 : 6.8;
    const heightOffset = p.chuteOpen ? 3.2 : p.onRoof ? 3.0 : 2.7;

    // Offset behind camera yaw/pitch
    const cosP = Math.cos(targetPitch);
    const sinP = Math.sin(targetPitch);
    const backX = Math.sin(state.camYaw) * cosP;
    const backZ = Math.cos(state.camYaw) * cosP;

    const minCamY = p.onRoof ? meta.roofY + 2.4 : meta.groundY + 1.0;
    desiredPos = new THREE.Vector3(
      p.x + backX * dist,
      Math.max(minCamY, p.y + heightOffset - sinP * dist),
      p.z + backZ * dist
    );

    // Look slightly ahead & down from character
    const lookAhead = p.onRoof ? 3.0 : 3.0;
    desiredLook = new THREE.Vector3(
      p.x - Math.sin(state.camYaw) * lookAhead,
      p.y + (p.chuteOpen ? 1.6 : 1.45) + sinP * 2.6,
      p.z - Math.cos(state.camYaw) * lookAhead
    );
  }

  const spring = p.onRoof ? 11.0 : 8.5;
  state.camPos.lerp(desiredPos, clamp(dt * spring, 0, 1));
  state.camLook.lerp(desiredLook, clamp(dt * 12.0, 0, 1));

  camera.position.copy(state.camPos);
  camera.lookAt(state.camLook);

  // Dynamic FOV widening with speed for thrilling drop feel
  const speed = Math.hypot(p.vx, p.vy, p.vz);
  const targetFov = p.onRoof ? 64 : p.chuteOpen ? 68 : clamp(65 + speed * 0.65, 65, 83);
  camera.fov = lerp(camera.fov, targetFov, clamp(dt * 5.0, 0, 1));
  camera.updateProjectionMatrix();
}

// ==================== ROUND FLOW ====================
function showScreen(name) {
  state.screen = name;
  DOM.menuOverlay.classList.toggle('hidden', name !== 'menu');
  DOM.lobbyOverlay.classList.toggle('hidden', name !== 'lobby');
  DOM.hud.classList.toggle('hidden', name !== 'playing');
  DOM.resultsOverlay.classList.toggle('hidden', name !== 'results');
  if (name !== 'playing') {
    DOM.pauseOverlay.classList.add('hidden');
    state.paused = false;
  }
}

function showToast(text, isWin) {
  DOM.hudToast.textContent = text;
  DOM.hudToast.className = `hud-toast ${isWin ? 'win' : 'lose'}`;
  state.toastTimer = 3.8;
}

function startDropRound({ seed, mode, roundNum, mpPlayers }) {
  clearCharacters();
  loadWorld(seed);

  state.mode = mode;
  state.roundNum = roundNum || 1;
  state.roundElapsed = 0;
  state.soloFinishTimer = -1;
  state.downCam = false;
  state.paused = false;
  state.toastTimer = 0;
  DOM.hudToast.classList.add('hidden');
  DOM.hudCamPill.textContent = 'C: PEEK OFF';
  DOM.hudCamPill.classList.remove('active');

  const meta = getWorldMeta();
  const myName = getSanitizedName();

  if (state.isMultiplayer && Array.isArray(mpPlayers)) {
    const idx = Math.max(0, mpPlayers.findIndex((pl) => pl.id === state.myId));
    mpPlayers.forEach((pl, i) => {
      const sp = meta.spawnPoints[i % meta.spawnPoints.length];
      if (pl.id === state.myId) {
        state.local = createActor({
          id: pl.id,
          name: pl.name,
          color: pl.color,
          isLocal: true,
          isBot: false,
          spawn: sp,
        });
      } else {
        const rem = createActor({
          id: pl.id,
          name: pl.name,
          color: pl.color,
          isLocal: false,
          isBot: false,
          spawn: sp,
        });
        state.remotes.set(pl.id, rem);
      }
    });
    if (!state.local) {
      const sp = meta.spawnPoints[idx % meta.spawnPoints.length];
      state.local = createActor({
        id: state.myId || 'local',
        name: myName,
        color: state.selectedColor,
        isLocal: true,
        isBot: false,
        spawn: sp,
      });
    }
  } else {
    const sp0 = meta.spawnPoints[0];
    state.local = createActor({
      id: 'local',
      name: myName,
      color: state.selectedColor,
      isLocal: true,
      isBot: false,
      spawn: sp0,
    });
    spawnSoloBots(state.botCount);
  }

  // Align camera facing the open jump edge & pool
  state.camYaw = state.local.yaw;
  state.camPitch = -0.22;
  state.camPos.set(
    state.local.x + Math.sin(state.camYaw) * 6.5,
    state.local.y + 3.0,
    state.local.z + Math.cos(state.camYaw) * 6.5
  );
  state.camLook.set(state.local.x, state.local.y + 1.4, state.local.z);

  // Update static HUD badges
  DOM.hudMode.textContent = mode;
  DOM.hudMode.classList.toggle('freefall', mode === 'FREEFALL');
  DOM.hudRound.textContent = `ROUND ${state.roundNum}`;

  showScreen('playing');
  requestPointerLockSafe();
  renderHudPlayers();
}

function finalizeSoloRound() {
  const entries = [];
  const all = [state.local, ...state.bots].filter(Boolean);
  for (const a of all) {
    const meta = getWorldMeta();
    const dist = a.landed
      ? a.dist
      : Math.hypot(a.x - meta.pool.x, a.z - meta.pool.z);
    entries.push({
      id: a.id,
      name: a.name,
      color: a.color,
      win: a.landed ? a.win : false,
      bullseye: a.landed ? a.bullseye : false,
      dist: Number(dist.toFixed(2)),
      time: Number((a.landed ? a.landTime : state.roundElapsed).toFixed(2)),
      dnf: !a.landed,
    });
  }

  entries.sort((a, b) => {
    const ga = a.win ? 0 : !a.dnf ? 1 : 2;
    const gb = b.win ? 0 : !b.dnf ? 1 : 2;
    if (ga !== gb) return ga - gb;
    if (a.dist !== b.dist) return a.dist - b.dist;
    return a.time - b.time;
  });

  showResultsScreen(entries);
}

function showResultsScreen(ranked) {
  if (document.pointerLockElement === DOM.canvas) {
    document.exitPointerLock();
  }
  showScreen('results');

  DOM.resultsModeTag.textContent = state.mode;
  DOM.resultsTitle.textContent = `ROUND ${state.roundNum} RESULTS`;
  const winners = ranked.filter((r) => r.win);
  if (winners.length > 0) {
    const top = winners[0];
    DOM.resultsSubtitle.textContent = top.bullseye
      ? `BULLSEYE CHAMPION: ${top.name} (${top.dist.toFixed(2)}m)!`
      : `SPLASH WINNER: ${top.name} (${top.dist.toFixed(2)}m)!`;
  } else {
    DOM.resultsSubtitle.textContent = 'EVERYONE SPLATTED! TRY AGAIN!';
  }

  DOM.resultsList.innerHTML = '';
  ranked.forEach((r, idx) => {
    const row = document.createElement('div');
    row.className = `podium-row rank-${idx + 1} ${r.win ? 'winner' : ''}`;

    const left = document.createElement('div');
    left.className = 'podium-left';

    const rankBadge = document.createElement('div');
    rankBadge.className = 'rank-num';
    rankBadge.textContent = String(idx + 1);

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.background = r.color;
    dot.style.color = r.color;

    const info = document.createElement('div');
    const nameEl = document.createElement('div');
    nameEl.className = 'podium-name';
    nameEl.textContent = r.name + (r.id === state.local?.id ? ' (YOU)' : '');

    const detailEl = document.createElement('div');
    detailEl.className = 'podium-detail';
    if (r.dnf) {
      detailEl.textContent = 'Did not finish in time';
    } else if (r.win) {
      detailEl.textContent = `${r.dist.toFixed(2)}m from pool center • ${r.time.toFixed(1)}s`;
    } else {
      detailEl.textContent = `Missed by ${r.dist.toFixed(1)}m • ${r.time.toFixed(1)}s`;
    }
    info.appendChild(nameEl);
    info.appendChild(detailEl);

    left.appendChild(rankBadge);
    left.appendChild(dot);
    left.appendChild(info);

    const right = document.createElement('div');
    right.className = 'podium-right';
    if (r.bullseye) {
      const bs = document.createElement('span');
      bs.className = 'bullseye-badge';
      bs.textContent = 'BULLSEYE';
      right.appendChild(bs);
    }
    const status = document.createElement('span');
    status.className = `status-tag ${r.win ? 'st-splash' : 'st-splat'}`;
    status.textContent = r.win ? 'SPLASH!' : r.dnf ? 'DNF' : 'SPLAT!';
    right.appendChild(status);

    row.appendChild(left);
    row.appendChild(right);
    DOM.resultsList.appendChild(row);
  });

  // Host vs non-host controls
  const isHost = !state.isMultiplayer || state.hostId === state.myId;
  DOM.btnNextRound.classList.toggle('hidden', !isHost);
  DOM.resultsWaitMsg.classList.toggle('hidden', isHost);
  DOM.btnResultsLobby.classList.toggle('hidden', !(state.isMultiplayer && isHost));
}

// ==================== HUD RENDERING ====================
let lastHudRosterKey = '';

function renderHudPlayers() {
  const list = [];
  if (state.local) list.push(state.local);
  for (const b of state.bots) list.push(b);
  for (const r of state.remotes.values()) list.push(r);

  const key = list.map((a) => `${a.id}:${a.status}`).join('|');
  if (key === lastHudRosterKey) return;
  lastHudRosterKey = key;

  DOM.hudPlayers.innerHTML = '';
  for (const a of list) {
    const pill = document.createElement('div');
    pill.className = 'player-pill';

    const left = document.createElement('div');
    left.className = 'player-pill-left';
    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.background = a.color;
    dot.style.color = a.color;
    const nm = document.createElement('span');
    nm.textContent = a.isLocal ? `${a.name} (YOU)` : a.name;
    left.appendChild(dot);
    left.appendChild(nm);

    const tag = document.createElement('span');
    const stLower = a.status.toLowerCase();
    let cls = 'st-roof';
    if (stLower.includes('fall')) cls = 'st-falling';
    else if (stLower.includes('glid')) cls = 'st-gliding';
    else if (stLower.includes('splash')) cls = 'st-splash';
    else if (stLower.includes('splat')) cls = 'st-splat';
    tag.className = `status-tag ${cls}`;
    tag.textContent = a.status;

    pill.appendChild(left);
    pill.appendChild(tag);
    DOM.hudPlayers.appendChild(pill);
  }
}

function updateHud(dt) {
  if (state.screen !== 'playing' || !state.local) return;
  const p = state.local;
  const meta = getWorldMeta();

  // Altitude & speeds
  const alt = Math.max(0, p.y - meta.groundY);
  const altPct = clamp((alt / meta.roofY) * 100, 0, 100);
  DOM.hudAlt.textContent = `${Math.round(alt)}m`;
  DOM.hudAltFill.style.height = `${altPct.toFixed(1)}%`;

  const hSpeed = Math.hypot(p.vx, p.vz);
  const vSpeed = Math.abs(p.vy);
  DOM.hudSpeed.textContent = `${hSpeed.toFixed(1)} m/s`;
  DOM.hudVspeed.textContent = `${vSpeed.toFixed(1)} m/s`;

  // Wind indicator rotated relative to camera forward
  const windWorldYaw = Math.atan2(-state.wind.x, -state.wind.z);
  const relWindRad = state.camYaw - windWorldYaw;
  DOM.hudWindArrow.style.transform = `rotate(${(relWindRad * 180) / Math.PI}deg)`;
  DOM.hudWindSpeed.textContent = `${state.wind.speed.toFixed(1)} m/s ${cardinalFromAngle(state.wind.x, state.wind.z)}`;

  // Pool target compass arrow & horizontal distance
  const dx = meta.pool.x - p.x;
  const dz = meta.pool.z - p.z;
  const poolDist = Math.hypot(dx, dz);
  DOM.hudPoolDist.textContent = poolDist < 10 ? `${poolDist.toFixed(1)}m` : `${Math.round(poolDist)}m`;

  const targetYaw = Math.atan2(-dx, -dz);
  const relBearing = state.camYaw - targetYaw;
  DOM.hudCompassArrow.style.transform = `rotate(${(relBearing * 180) / Math.PI}deg)`;

  if (isInsidePoolXZ(p.x, p.z, meta.pool)) {
    DOM.hudPoolBearing.textContent = 'DIRECTLY BELOW!';
  } else {
    let deg = ((relBearing * 180) / Math.PI) % 360;
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    if (Math.abs(deg) < 22) DOM.hudPoolBearing.textContent = 'AHEAD';
    else if (Math.abs(deg) > 155) DOM.hudPoolBearing.textContent = 'BEHIND';
    else if (deg > 0) DOM.hudPoolBearing.textContent = 'RIGHT';
    else DOM.hudPoolBearing.textContent = 'LEFT';
  }

  // Dynamic center prompt
  if (p.landed) {
    DOM.hudPrompt.classList.add('hidden');
  } else if (p.onRoof) {
    DOM.hudPrompt.textContent = 'RUN & JUMP OFF THE GLOWING LEDGE  •  WASD + SPACE';
    DOM.hudPrompt.className = 'hud-prompt';
  } else if (state.mode === 'PARACHUTE' && !p.chuteOpen) {
    DOM.hudPrompt.textContent = 'PRESS [SPACE] TO OPEN PARACHUTE!';
    DOM.hudPrompt.className = 'hud-prompt urgent';
  } else if (p.chuteOpen) {
    DOM.hudPrompt.textContent = isInsidePoolXZ(p.x, p.z, meta.pool)
      ? 'OVER THE POOL! FLARE WITH [S] TO DROP STRAIGHT IN!'
      : 'GLIDING  •  STEER WITH WASD  •  [C] PEEK DOWN';
    DOM.hudPrompt.className = 'hud-prompt';
  } else {
    DOM.hudPrompt.textContent = 'FREEFALL! AIR-STEER WITH WASD  •  [C] PEEK DOWN';
    DOM.hudPrompt.className = 'hud-prompt';
  }

  // Toast timer
  if (state.toastTimer > 0) {
    state.toastTimer -= dt;
    if (state.toastTimer <= 0) {
      DOM.hudToast.classList.add('hidden');
    }
  }

  renderHudPlayers();
}

// ==================== MULTIPLAYER WEBSOCKET ====================
function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

function wsSend(obj) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(obj));
  }
}

function connectAndSend(actionObj) {
  hideMenuError();
  state.pendingAction = actionObj;

  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    wsSend(actionObj);
    state.pendingAction = null;
    return;
  }

  if (state.ws) {
    try { state.ws.close(); } catch {}
    state.ws = null;
  }

  const ws = new WebSocket(wsUrl());
  state.ws = ws;

  ws.onopen = () => {
    // Wait briefly for welcome OR send immediately (server reads welcome first then our message)
    if (state.pendingAction) {
      wsSend(state.pendingAction);
      state.pendingAction = null;
    }
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleWsMessage(msg);
  };

  ws.onerror = () => {
    showMenuError('Could not connect to multiplayer server. Start server.py or try again.');
  };

  ws.onclose = () => {
    if (state.isMultiplayer && state.screen !== 'menu') {
      state.isMultiplayer = false;
      state.roomCode = null;
      clearCharacters();
      showScreen('menu');
      showMenuError('Disconnected from room server.');
    }
  };
}

function handleWsMessage(msg) {
  switch (msg.type) {
    case 'welcome':
      state.myId = msg.id;
      break;

    case 'error':
      if (state.screen === 'lobby') {
        DOM.lobbyStatus.textContent = msg.message || 'Action blocked.';
      } else {
        showMenuError(msg.message || 'Room error.');
      }
      break;

    case 'roomJoined':
    case 'lobbyUpdate':
    case 'playerJoined':
    case 'playerLeft': {
      state.isMultiplayer = true;
      state.roomCode = msg.code || state.roomCode;
      state.hostId = msg.hostId || state.hostId;
      if (msg.mode) state.mode = msg.mode;
      state.lobbyPlayers = Array.isArray(msg.players) ? msg.players : state.lobbyPlayers;

      // Remove left player's 3D character if currently in a drop
      if (msg.type === 'playerLeft' && msg.id && state.remotes.has(msg.id)) {
        const rem = state.remotes.get(msg.id);
        if (rem?.char) {
          scene.remove(rem.char.root);
          rem.char.dispose();
        }
        state.remotes.delete(msg.id);
      }

      if (msg.state === 'lobby' || msg.type === 'roomJoined') {
        if (state.screen !== 'lobby' && msg.state !== 'playing') {
          showScreen('lobby');
        }
        renderLobby();
      } else if (state.screen === 'results') {
        // Update host buttons if host migrated while on results screen
        const isHost = state.hostId === state.myId;
        DOM.btnNextRound.classList.toggle('hidden', !isHost);
        DOM.resultsWaitMsg.classList.toggle('hidden', isHost);
        DOM.btnResultsLobby.classList.toggle('hidden', !isHost);
      }
      break;
    }

    case 'roundStarted':
      state.isMultiplayer = true;
      state.hostId = msg.hostId || state.hostId;
      state.lobbyPlayers = msg.players || state.lobbyPlayers;
      startDropRound({
        seed: msg.seed,
        mode: msg.mode,
        roundNum: msg.round || 1,
        mpPlayers: msg.players,
      });
      break;

    case 'state': {
      const rem = state.remotes.get(msg.id);
      if (!rem) break;
      rem.tx = msg.x;
      rem.ty = msg.y;
      rem.tz = msg.z;
      rem.tyaw = msg.yaw;
      rem.pose = msg.pose || 'idle';
      rem.tchuteOpen = !!msg.chuteOpen;
      rem.tchuteProg = Number(msg.chuteProg || 0);
      rem.ttiltX = Number(msg.tiltX || 0);
      rem.ttiltZ = Number(msg.tiltZ || 0);
      if (msg.status) rem.status = msg.status;
      break;
    }

    case 'playerLanded': {
      const rem = state.remotes.get(msg.id);
      if (rem) {
        rem.landed = true;
        rem.win = !!msg.win;
        rem.status = msg.status || (msg.win ? 'SPLASH!' : 'SPLAT!');
        rem.pose = msg.win ? 'cheer' : 'splat';
        rem.tchuteOpen = false;
        rem.tchuteProg = 0;
        if (typeof msg.x === 'number') {
          rem.tx = msg.x;
          rem.ty = msg.y;
          rem.tz = msg.z;
        }
        if (msg.win) {
          state.world?.splash(msg.x, getWorldMeta().pool.waterY, msg.z);
        } else {
          state.world?.dust(msg.x, (msg.y || 0) + 0.12, msg.z);
        }
      }
      renderHudPlayers();
      break;
    }

    case 'roundResults':
      state.hostId = msg.hostId || state.hostId;
      showResultsScreen(Array.isArray(msg.results) ? msg.results : []);
      break;
  }
}

function sendLocalState(force = false) {
  if (!state.isMultiplayer || !state.local || state.screen !== 'playing') return;
  const now = performance.now();
  if (!force && now - state.lastStateSentAt < 1000 / STATE_SEND_HZ) return;
  state.lastStateSentAt = now;

  const p = state.local;
  wsSend({
    type: 'state',
    x: Number(p.x.toFixed(2)),
    y: Number(p.y.toFixed(2)),
    z: Number(p.z.toFixed(2)),
    yaw: Number(p.yaw.toFixed(3)),
    pose: p.pose,
    chuteOpen: p.chuteOpen,
    chuteProg: Number(p.chuteProg.toFixed(2)),
    tiltX: Number(p.tiltX.toFixed(2)),
    tiltZ: Number(p.tiltZ.toFixed(2)),
    status: p.status,
  });
}

// ==================== LOBBY RENDERING ====================
function renderLobby() {
  DOM.lobbyCode.textContent = state.roomCode || '----';
  const isHost = state.hostId === state.myId;
  const players = state.lobbyPlayers || [];
  const me = players.find((p) => p.id === state.myId);
  state.myReady = !!me?.ready;

  // Mode controls
  DOM.lobbyModeHost.classList.toggle('hidden', !isHost);
  DOM.lobbyModeDisplay.classList.toggle('hidden', isHost);
  DOM.lobbyModeDisplay.textContent = state.mode;
  DOM.lobbyModeParachute.className = `pill-btn ${state.mode === 'PARACHUTE' ? 'active' : ''}`;
  DOM.lobbyModeFreefall.className = `pill-btn ${state.mode === 'FREEFALL' ? 'active-coral' : ''}`;

  // Player roster (up to 4 slots)
  DOM.lobbyPlayers.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const pl = players[i];
    const row = document.createElement('div');
    row.className = `roster-row ${pl ? '' : 'empty'}`;

    if (pl) {
      const left = document.createElement('div');
      left.className = 'roster-left';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.background = pl.color;
      dot.style.color = pl.color;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = pl.name + (pl.id === state.myId ? ' (YOU)' : '');
      left.appendChild(dot);
      left.appendChild(nameSpan);

      if (pl.id === state.hostId) {
        const hb = document.createElement('span');
        hb.className = 'badge-host';
        hb.textContent = 'HOST';
        left.appendChild(hb);
      }

      const readyBadge = document.createElement('span');
      readyBadge.className = `badge-ready ${pl.ready ? 'yes' : 'no'}`;
      readyBadge.textContent = pl.ready ? 'READY ✓' : 'NOT READY';

      row.appendChild(left);
      row.appendChild(readyBadge);
    } else {
      const left = document.createElement('div');
      left.className = 'roster-left';
      left.textContent = `Slot ${i + 1} — Open for friend`;
      row.appendChild(left);
    }

    DOM.lobbyPlayers.appendChild(row);
  }

  // Ready button & host Start Drop button
  DOM.btnReady.textContent = state.myReady ? 'UNREADY' : 'READY UP';
  DOM.btnReady.className = `btn ${state.myReady ? 'btn-secondary' : 'btn-primary'}`;

  const allReady = players.length >= 1 && players.every((p) => p.ready);
  DOM.btnStartDrop.classList.toggle('hidden', !isHost);
  DOM.btnStartDrop.disabled = !allReady;

  if (allReady) {
    DOM.lobbyStatus.textContent = isHost
      ? 'Everyone is ready! Click START DROP!'
      : 'Everyone is ready — waiting for host to start the drop...';
  } else {
    const rem = players.filter((p) => !p.ready).length;
    DOM.lobbyStatus.textContent = `Waiting for ${rem} jumper${rem === 1 ? '' : 's'} to click READY UP...`;
  }
}

// ==================== UI & INPUT WIRING ====================
function getSanitizedName() {
  const raw = (DOM.inputName.value || '').trim().slice(0, 16);
  return raw || 'SKYFOX';
}

function showMenuError(msg) {
  DOM.menuError.textContent = msg;
  DOM.menuError.classList.remove('hidden');
}

function hideMenuError() {
  DOM.menuError.classList.add('hidden');
}

function setMenuMode(mode) {
  state.selectedMode = mode;
  DOM.modeParachute.className = `pill-btn ${mode === 'PARACHUTE' ? 'active' : ''}`;
  DOM.modeFreefall.className = `pill-btn ${mode === 'FREEFALL' ? 'active-coral' : ''}`;
  DOM.modeDesc.textContent =
    mode === 'PARACHUTE'
      ? 'Press SPACE mid-air to deploy your 7-cell ram-air canopy & glide into the pool.'
      : 'No parachute! Nail your rooftop run-up jump and air-steer straight into the tiny pool!';
}

function initColorSwatches() {
  DOM.colorSwatches.innerHTML = '';
  SUIT_COLORS.forEach((hex, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch ${idx === 0 ? 'active' : ''}`;
    btn.style.background = hex;
    btn.style.color = hex;
    btn.title = hex;
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.uiClick();
      state.selectedColor = hex;
      DOM.colorSwatches.querySelectorAll('.swatch').forEach((el) => el.classList.remove('active'));
      btn.classList.add('active');
    });
    DOM.colorSwatches.appendChild(btn);
  });
}

function requestPointerLockSafe() {
  if (DOM.canvas.requestPointerLock) {
    try {
      const p = DOM.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }
}

function returnToMainMenu() {
  audio.uiClick();
  if (document.pointerLockElement === DOM.canvas) {
    document.exitPointerLock();
  }
  if (state.isMultiplayer) {
    wsSend({ type: 'leaveRoom' });
  }
  state.isMultiplayer = false;
  state.roomCode = null;
  state.hostId = null;
  state.myReady = false;
  clearCharacters();
  audio.updateWind(0, false, false);
  showScreen('menu');
}

function wireUI() {
  initColorSwatches();
  setMenuMode('PARACHUTE');

  // Auto-fill ?room=CODE from invite URL
  const params = new URLSearchParams(window.location.search);
  const urlRoom = (params.get('room') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (urlRoom) {
    DOM.inputRoomCode.value = urlRoom;
  }

  DOM.modeParachute.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    setMenuMode('PARACHUTE');
  });

  DOM.modeFreefall.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    setMenuMode('FREEFALL');
  });

  DOM.sliderBots.addEventListener('input', () => {
    state.botCount = parseInt(DOM.sliderBots.value, 10) || 0;
    DOM.botsValue.textContent = String(state.botCount);
  });

  DOM.btnPlaySolo.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    hideMenuError();
    state.isMultiplayer = false;
    state.roundNum = 1;
    const seed = Math.floor(10000 + Math.random() * 9000000);
    startDropRound({ seed, mode: state.selectedMode, roundNum: 1 });
  });

  DOM.btnCreateRoom.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    connectAndSend({
      type: 'createRoom',
      name: getSanitizedName(),
      color: state.selectedColor,
      mode: state.selectedMode,
    });
  });

  DOM.btnJoinRoom.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    const code = (DOM.inputRoomCode.value || '').trim().toUpperCase().slice(0, 4);
    if (code.length !== 4) {
      showMenuError('Enter a 4-letter room code to join.');
      return;
    }
    connectAndSend({
      type: 'joinRoom',
      code,
      name: getSanitizedName(),
      color: state.selectedColor,
    });
  });

  DOM.inputRoomCode.addEventListener('input', () => {
    DOM.inputRoomCode.value = DOM.inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  });

  // Lobby buttons
  DOM.btnCopyLink.addEventListener('click', () => {
    audio.uiClick();
    const url = `${location.origin}${location.pathname}?room=${state.roomCode || ''}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    DOM.copyToast.classList.remove('hidden');
    setTimeout(() => DOM.copyToast.classList.add('hidden'), 1800);
  });

  DOM.lobbyModeParachute.addEventListener('click', () => {
    audio.uiClick();
    wsSend({ type: 'configure', mode: 'PARACHUTE' });
  });

  DOM.lobbyModeFreefall.addEventListener('click', () => {
    audio.uiClick();
    wsSend({ type: 'configure', mode: 'FREEFALL' });
  });

  DOM.btnReady.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    wsSend({ type: 'setReady', ready: !state.myReady });
  });

  DOM.btnStartDrop.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    wsSend({ type: 'startRound', mode: state.mode });
  });

  DOM.btnLeaveLobby.addEventListener('click', returnToMainMenu);

  // HUD Mute
  DOM.btnMute.addEventListener('click', () => {
    audio.unlock();
    const next = !audio.isMuted();
    audio.setMuted(next);
    DOM.btnMute.textContent = next ? 'SFX OFF' : 'SFX ON';
  });

  // Pause overlay buttons
  DOM.btnResume.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    state.paused = false;
    DOM.pauseOverlay.classList.add('hidden');
    requestPointerLockSafe();
  });

  DOM.btnPauseRestart.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    if (!state.isMultiplayer) {
      const seed = Math.floor(10000 + Math.random() * 9000000);
      startDropRound({ seed, mode: state.mode, roundNum: state.roundNum + 1 });
    }
  });

  DOM.btnPauseMenu.addEventListener('click', returnToMainMenu);

  // Results buttons
  DOM.btnNextRound.addEventListener('click', () => {
    audio.unlock();
    audio.uiClick();
    if (state.isMultiplayer) {
      wsSend({ type: 'nextRound', mode: state.mode });
    } else {
      const seed = Math.floor(10000 + Math.random() * 9000000);
      startDropRound({ seed, mode: state.mode, roundNum: state.roundNum + 1 });
    }
  });

  DOM.btnResultsLobby.addEventListener('click', () => {
    audio.uiClick();
    if (state.isMultiplayer) {
      wsSend({ type: 'returnToLobby' });
    }
  });

  DOM.btnResultsMenu.addEventListener('click', returnToMainMenu);

  // Keyboard input
  let freshSpace = false;
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    state.keys[e.code] = true;

    if (e.code === 'Space') {
      if (state.screen === 'playing') e.preventDefault();
      if (!e.repeat) freshSpace = true;
    }

    if (e.code === 'KeyC' && !e.repeat && state.screen === 'playing') {
      state.downCam = !state.downCam;
      DOM.hudCamPill.textContent = state.downCam ? 'C: PEEK ON' : 'C: PEEK OFF';
      DOM.hudCamPill.classList.toggle('active', state.downCam);
      audio.uiClick();
    }

    if (e.code === 'Escape' && state.screen === 'playing' && !state.local?.landed) {
      if (!state.paused) {
        state.paused = true;
        DOM.pauseTitle.textContent = 'PAUSED';
        DOM.pauseSub.textContent = 'Click Resume to lock mouse and steer your drop.';
        DOM.btnPauseRestart.classList.toggle('hidden', state.isMultiplayer);
        DOM.pauseOverlay.classList.remove('hidden');
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys[e.code] = false;
  });

  // Expose fresh space consumer onto state
  state.consumeFreshSpace = () => {
    const v = freshSpace;
    freshSpace = false;
    return v;
  };

  // Pointer lock & mouse look
  document.addEventListener('pointerlockchange', () => {
    state.pointerLocked = document.pointerLockElement === DOM.canvas;
    if (!state.pointerLocked && state.screen === 'playing' && state.local && !state.local.landed) {
      state.paused = true;
      DOM.pauseTitle.textContent = 'PAUSED';
      DOM.pauseSub.textContent = 'Click Resume to re-lock mouse and continue your drop.';
      DOM.btnPauseRestart.classList.toggle('hidden', state.isMultiplayer);
      DOM.pauseOverlay.classList.remove('hidden');
    }
  });

  DOM.canvas.addEventListener('mousedown', (e) => {
    if (state.screen !== 'playing') return;
    audio.unlock();
    if (!state.pointerLocked && !state.paused && state.local && !state.local.landed) {
      requestPointerLockSafe();
    }
    state.mouseDragging = true;
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
  });

  window.addEventListener('mouseup', () => {
    state.mouseDragging = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (state.screen !== 'playing' || state.paused) return;
    let dx = 0;
    let dy = 0;
    if (state.pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (state.mouseDragging) {
      dx = e.clientX - state.lastMouseX;
      dy = e.clientY - state.lastMouseY;
      state.lastMouseX = e.clientX;
      state.lastMouseY = e.clientY;
    } else {
      return;
    }
    const sens = 0.0024;
    state.camYaw -= dx * sens;
    state.camPitch = clamp(state.camPitch - dy * sens, -1.25, 0.55);
  });
}

// ==================== MAIN LOOP ====================
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const t = now / 1000;

  if (state.world) {
    state.world.update(dt, t);
  }

  if (state.screen === 'playing') {
    const simActive = !state.paused || state.isMultiplayer;
    if (simActive) {
      state.roundElapsed += dt;

      // Local player input & physics
      if (state.local) {
        const p = state.local;
        const freshSpace = state.consumeFreshSpace();

        if (!state.paused && !p.landed) {
          let fwd = 0;
          let right = 0;
          if (state.keys.KeyW || state.keys.ArrowUp) fwd += 1;
          if (state.keys.KeyS || state.keys.ArrowDown) fwd -= 1;
          if (state.keys.KeyD || state.keys.ArrowRight) right += 1;
          if (state.keys.KeyA || state.keys.ArrowLeft) right -= 1;

          // World-space movement aligned to camera yaw
          const camFwdX = -Math.sin(state.camYaw);
          const camFwdZ = -Math.cos(state.camYaw);
          const camRightX = Math.cos(state.camYaw);
          const camRightZ = -Math.sin(state.camYaw);

          const mx = camFwdX * fwd + camRightX * right;
          const mz = camFwdZ * fwd + camRightZ * right;

          const wantJump = freshSpace && (p.onRoof || p.coyoteTimer > 0);
          const wantChute = freshSpace && !p.onRoof && !p.chuteOpen;

          stepActorPhysics(p, mx, mz, state.camYaw, wantJump, wantChute, dt);
        } else if (!p.landed) {
          // MP continues simulating gravity even if local paused
          stepActorPhysics(p, 0, 0, state.camYaw, false, false, dt);
        }

        // Sync local 3D character mesh & procedural pose
        const spd = Math.hypot(p.vx, p.vy, p.vz);
        p.char.root.position.set(p.x, p.y, p.z);
        p.char.root.rotation.y = p.yaw;
        p.char.setChute(p.chuteOpen, p.chuteProg);
        p.char.setPose(p.pose, t, spd, p.tiltX, p.tiltZ);

        // Dynamic wind audio
        audio.updateWind(spd, !p.onRoof && !p.landed, p.chuteOpen);

        sendLocalState(false);
      }

      // AI bots (Solo)
      for (const bot of state.bots) {
        updateBot(bot, dt);
        const bSpd = Math.hypot(bot.vx, bot.vy, bot.vz);
        bot.char.root.position.set(bot.x, bot.y, bot.z);
        bot.char.root.rotation.y = bot.yaw;
        bot.char.setChute(bot.chuteOpen, bot.chuteProg);
        bot.char.setPose(bot.pose, t, bSpd, bot.tiltX, bot.tiltZ);
      }

      // Solo round finish countdown after player lands
      if (!state.isMultiplayer && state.local?.landed) {
        if (state.bots.every((b) => b.landed) && state.soloFinishTimer > 1.5) {
          state.soloFinishTimer = 1.5;
        }
        state.soloFinishTimer -= dt;
        if (state.soloFinishTimer <= 0) {
          finalizeSoloRound();
        }
      }

      // Remote players smooth interpolation (MP)
      for (const rem of state.remotes.values()) {
        const k = clamp(dt * 14, 0, 1);
        const prevX = rem.x;
        const prevY = rem.y;
        const prevZ = rem.z;
        rem.x = lerp(rem.x, rem.tx, k);
        rem.y = lerp(rem.y, rem.ty, k);
        rem.z = lerp(rem.z, rem.tz, k);
        rem.yaw = lerpAngle(rem.yaw, rem.tyaw, k);
        rem.chuteOpen = rem.tchuteOpen;
        rem.chuteProg = lerp(rem.chuteProg, rem.tchuteProg, clamp(dt * 12, 0, 1));
        rem.tiltX = lerp(rem.tiltX, rem.ttiltX, clamp(dt * 10, 0, 1));
        rem.tiltZ = lerp(rem.tiltZ, rem.ttiltZ, clamp(dt * 10, 0, 1));

        const estSpeed = Math.hypot(rem.x - prevX, rem.y - prevY, rem.z - prevZ) / dt;
        rem.char.root.position.set(rem.x, rem.y, rem.z);
        rem.char.root.rotation.y = rem.yaw;
        rem.char.setChute(rem.chuteOpen, rem.chuteProg);
        rem.char.setPose(rem.pose, t, estSpeed, rem.tiltX, rem.tiltZ);
      }
    }

    updateHud(dt);
  } else {
    // Animate characters in background on results screen (e.g., celebratory cheer!)
    if (state.local?.char) {
      state.local.char.setPose(state.local.pose, t, 0, 0, 0);
    }
    for (const bot of state.bots) {
      bot.char.setPose(bot.pose, t, 0, 0, 0);
    }
    for (const rem of state.remotes.values()) {
      rem.char.setPose(rem.pose, t, 0, 0, 0);
    }
    audio.updateWind(0, false, false);
  }

  updateCamera(dt, t);
  renderer.render(scene, camera);
}

// ==================== BOOT ====================
wireUI();
loadWorld(202701);
showScreen('menu');
requestAnimationFrame(animate);
