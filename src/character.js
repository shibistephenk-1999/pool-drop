import * as THREE from './vendor/three.module.js';

// ============================================================================
// SKY DIVE: POOL DROP — Stylized 2027 Character & Ram-Air Parachute Module
// Local origin: y = 0 at boot soles, faces -Z at yaw = 0, ~1.82m tall
// ============================================================================

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutBack = (t, s = 1.35) => {
  const x = clamp(t, 0, 1) - 1;
  return 1 + x * x * ((s + 1) * x + s);
};

/**
 * Creates a smooth lofted organic/stylized mesh from stacked cross-sections.
 * Each section: { y, rx, rz, zOff=0, xOff=0, frontBias=1, backBias=1, sq=0 }
 * sq in [0..0.6] adds modern stylized beveling via superellipse shaping.
 */
function createLoftedGeometry(sections, radialSegs = 18, capBottom = true, capTop = true) {
  const ringCount = sections.length;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < ringCount; i++) {
    const s = sections[i];
    const rx = Math.max(0.0005, s.rx);
    const rz = Math.max(0.0005, s.rz);
    const xOff = s.xOff || 0;
    const zOff = s.zOff || 0;
    const frontBias = s.frontBias !== undefined ? s.frontBias : 1;
    const backBias = s.backBias !== undefined ? s.backBias : 1;
    const exp = 1 - (s.sq || 0) * 0.45;
    const vCoord = ringCount > 1 ? i / (ringCount - 1) : 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), exp);
      const sz = Math.sign(sa) * Math.pow(Math.abs(sa), exp);

      const zScale = sz < 0 ? frontBias : backBias;
      const px = xOff + sx * rx;
      const pz = zOff + sz * rz * zScale;

      positions.push(px, s.y, pz);
      uvs.push(u, vCoord);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      // Outward winding for theta from +X toward +Z (Wait: cos=+X, sin=+Z -> clockwise from +Y,
      // so (a, c, b) and (b, c, d) yields outward normals)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  if (capBottom && ringCount > 0) {
    const s0 = sections[0];
    const centerIdx = positions.length / 3;
    positions.push(s0.xOff || 0, s0.y, s0.zOff || 0);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(centerIdx, j, j + 1);
    }
  }

  if (capTop && ringCount > 0) {
    const sn = sections[ringCount - 1];
    const base = (ringCount - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(sn.xOff || 0, sn.y, sn.zOff || 0);
    uvs.push(0.5, 1);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(centerIdx, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an iridescent metallic cyan/gold visor reflection texture.
 */
function createVisorTexture(accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Deep iridescent gradient inspired by golden-hour sky reflections
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#07142b');
  grad.addColorStop(0.28, '#0c3b68');
  grad.addColorStop(0.52, '#1ce8ff');
  grad.addColorStop(0.68, '#ffcf5c');
  grad.addColorStop(0.84, '#d65f3e');
  grad.addColorStop(1.0, '#121828');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle horizontal holographic scan/reflection streak
  const streak = ctx.createLinearGradient(0, 32, 256, 78);
  streak.addColorStop(0.0, 'rgba(255,255,255,0)');
  streak.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  streak.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  streak.addColorStop(0.68, 'rgba(255,255,255,0.18)');
  streak.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.lineTo(256, 26);
  ctx.lineTo(256, 52);
  ctx.lineTo(0, 70);
  ctx.closePath();
  ctx.fill();

  // Subtle micro-hex HUD tint near edges
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, 248, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle ripstop-nylon fabric texture for the parachute canopy.
 */
function createRipstopTexture(baseHex, stripeHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle shading gradient from leading edge to trailing edge
  const shade = ctx.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(255,255,255,0.18)');
  shade.addColorStop(0.35, 'rgba(255,255,255,0.04)');
  shade.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle sporty leading-edge accent band
  if (stripeHex) {
    ctx.fillStyle = stripeHex;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(0, 18, 256, 16);
    ctx.globalAlpha = 1.0;
  }

  // Ripstop grid weave
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle athletic neoprene weave + panel seam texture for the jumpsuit.
 */
function createSuitTexture(baseHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal micro-tech pattern
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 2;
  for (let i = -256; i < 512; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  // Subtle dark shadow seam lines
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i + 2, 0);
    ctx.lineTo(i + 258, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Generates a crisp high-DPI floating nameplate CanvasTexture.
 */
function createNameplateTexture(name, badgeColorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const label = (name || 'SKYDIVER').toString().trim().slice(0, 18) || 'SKYDIVER';

  ctx.clearRect(0, 0, 512, 128);

  // Measure text to fit a sleek glassmorphic pill
  let fontSize = 44;
  ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
  let textW = ctx.measureText(label).width;
  while (textW > 360 && fontSize > 24) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    textW = ctx.measureText(label).width;
  }

  const pillW = Math.min(484, Math.max(180, textW + 108));
  const pillH = 74;
  const x = (512 - pillW) * 0.5;
  const y = (128 - pillH) * 0.5;
  const r = pillH * 0.5;

  // Soft outer glow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;

  // Glass pill background
  const bgGrad = ctx.createLinearGradient(x, y, x, y + pillH);
  bgGrad.addColorStop(0, 'rgba(18, 24, 42, 0.86)');
  bgGrad.addColorStop(1, 'rgba(9, 13, 24, 0.90)');
  ctx.fillStyle = bgGrad;
  drawRoundedRect(ctx, x, y, pillW, pillH, r);
  ctx.fill();
  ctx.restore();

  // Crisp glowing top highlight & player-colored rim
  ctx.strokeStyle = badgeColorHex;
  ctx.lineWidth = 3.5;
  drawRoundedRect(ctx, x + 1.5, y + 1.5, pillW - 3, pillH - 3, r - 1.5);
  ctx.stroke();

  // Subtle white inner glass gloss on top half
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  drawRoundedRect(ctx, x + 8, y + 5, pillW - 16, pillH * 0.42, r * 0.5);
  ctx.fill();

  // Player-color glowing status dot
  const dotX = x + 36;
  const dotY = y + pillH * 0.5;
  ctx.save();
  ctx.shadowColor = badgeColorHex;
  ctx.shadowBlur = 12;
  ctx.fillStyle = badgeColorHex;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(dotX - 2.5, dotY - 2.5, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp white callsign text
  ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#f8fbff';
  ctx.fillText(label, dotX + 24, dotY + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Ram-Air 7-Cell Parachute Canopy Geometry Builder
// ============================================================================
const CHUTE_CELLS = 7;
const CHUTE_SPAN = 4.75;        // Total wingspan (m)
const CHUTE_CHORD = 1.56;       // Front-to-back chord (m)
const CHUTE_ARCH_DROP = 0.58;   // Wingtip arch droop (m)
const CHUTE_HEIGHT = 3.55;      // Center apex height above chutePivot (m)

// Normalized span position t in [-1..1] -> { x, y } along the arched wing
function canopyArchPoint(t) {
  const x = t * (CHUTE_SPAN * 0.5);
  const y = -CHUTE_ARCH_DROP * t * t;
  return { x, y };
}

// Airfoil upper & lower thickness profile for u in [0..1] (0=leading edge, 1=trailing edge)
function airfoilProfile(u) {
  // Cambered ram-air profile: rounded thick nose, sleek tapered tail
  const cam = 0.055 * Math.sin(Math.PI * Math.pow(u, 0.85));
  const halfThick = 0.145 * Math.pow(Math.max(0, u), 0.42) * (1 - Math.pow(u, 1.35)) * 1.65;
  // Open front ram-air intake mouth at u = 0
  const noseOpen = u < 0.06 ? (1 - u / 0.06) * 0.065 : 0;
  const top = cam + halfThick + noseOpen;
  const bot = cam - halfThick * 0.58 - noseOpen * 0.55;
  return { top, bot };
}

/**
 * Builds one inflated ram-air cell (top skin, bottom skin, recessed intake mouth).
 */
function buildParachuteCellGeometry(cellIdx, trackGeo) {
  const t0 = -1 + (cellIdx / CHUTE_CELLS) * 2;
  const t1 = -1 + ((cellIdx + 1) / CHUTE_CELLS) * 2;
  const spanSub = 6;
  const chordSub = 10;

  // Build top and bottom skins as a single smooth cell shell
  const positions = [];
  const uvs = [];
  const indices = [];

  const addSurface = (isTop) => {
    const baseVertex = positions.length / 3;
    const cols = spanSub + 1;

    for (let ci = 0; ci <= chordSub; ci++) {
      const u = ci / chordSub; // 0 = leading edge (-Z), 1 = trailing edge (+Z)
      const prof = airfoilProfile(u);
      const zLocal = (u - 0.48) * CHUTE_CHORD;

      for (let si = 0; si <= spanSub; si++) {
        const v = si / spanSub;
        const t = lerp(t0, t1, v);
        const arch = canopyArchPoint(t);

        // Inflated cell billow (puffs outward between ribs, tapers at trailing edge)
        const puffWave = Math.sin(Math.PI * v);
        const chordPuff = Math.sin(Math.PI * clamp(u * 0.92 + 0.04, 0, 1));
        const puff = puffWave * chordPuff * (isTop ? 0.068 : -0.042);

        // Slight inward normal tilt along the arch slope
        const slope = -2 * CHUTE_ARCH_DROP * t / (CHUTE_SPAN * 0.5);
        const len = Math.hypot(1, slope);
        const nx = -slope / len;
        const ny = 1 / len;

        const yOffset = (isTop ? prof.top : prof.bot) + puff;
        const px = arch.x + nx * yOffset;
        const py = arch.y + ny * yOffset;

        positions.push(px, py, zLocal);
        uvs.push(v, u);
      }
    }

    for (let ci = 0; ci < chordSub; ci++) {
      for (let si = 0; si < spanSub; si++) {
        const a = baseVertex + ci * cols + si;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (isTop) {
          indices.push(a, c, b);
          indices.push(b, c, d);
        } else {
          indices.push(a, b, c);
          indices.push(b, d, c);
        }
      }
    }
  };

  addSurface(true);
  addSurface(false);

  const cellGeo = new THREE.BufferGeometry();
  cellGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cellGeo.setIndex(indices);
  cellGeo.computeVertexNormals();
  trackGeo(cellGeo);

  // Recessed dark leading-edge ram-air intake vent cavity
  const mouthPos = [];
  const mouthIdx = [];
  const uFront = 0.0;
  const uDeep = 0.14;
  const pF = airfoilProfile(uFront);
  const pD = airfoilProfile(uDeep);
  const zF = (uFront - 0.48) * CHUTE_CHORD + 0.015;
  const zD = (uDeep - 0.48) * CHUTE_CHORD;

  for (let si = 0; si <= spanSub; si++) {
    const v = si / spanSub;
    const t = lerp(t0, t1, v);
    const arch = canopyArchPoint(t);
    const puff = Math.sin(Math.PI * v) * 0.03;

    // Front top, front bottom, recessed center
    mouthPos.push(arch.x, arch.y + pF.top * 0.85 + puff, zF);
    mouthPos.push(arch.x, arch.y + pF.bot * 0.85 - puff * 0.5, zF);
    mouthPos.push(arch.x, arch.y + (pD.top + pD.bot) * 0.45, zD);
  }
  for (let si = 0; si < spanSub; si++) {
    const a = si * 3;
    const b = (si + 1) * 3;
    // Upper intake tunnel wall
    mouthIdx.push(a, a + 2, b);
    mouthIdx.push(b, a + 2, b + 2);
    // Lower intake tunnel wall
    mouthIdx.push(a + 1, b + 1, a + 2);
    mouthIdx.push(b + 1, b + 2, a + 2);
  }
  const mouthGeo = new THREE.BufferGeometry();
  mouthGeo.setAttribute('position', new THREE.Float32BufferAttribute(mouthPos, 3));
  mouthGeo.setIndex(mouthIdx);
  mouthGeo.computeVertexNormals();
  trackGeo(mouthGeo);

  return { cellGeo, mouthGeo };
}

/**
 * Builds the 8 structural airfoil cell ribs between the 7 cells.
 */
function buildCanopyRibGeometry(ribIdx, trackGeo) {
  const t = -1 + (ribIdx / CHUTE_CELLS) * 2;
  const arch = canopyArchPoint(t);
  const slope = -2 * CHUTE_ARCH_DROP * t / (CHUTE_SPAN * 0.5);
  const len = Math.hypot(1, slope);
  const nx = -slope / len;
  const ny = 1 / len;

  const chordSub = 10;
  const pos = [];
  const idx = [];

  for (let ci = 0; ci <= chordSub; ci++) {
    const u = ci / chordSub;
    const prof = airfoilProfile(u);
    const zLocal = (u - 0.48) * CHUTE_CHORD;

    pos.push(arch.x + nx * prof.top, arch.y + ny * prof.top, zLocal);
    pos.push(arch.x + nx * prof.bot, arch.y + ny * prof.bot, zLocal);
  }

  for (let ci = 0; ci < chordSub; ci++) {
    const a = ci * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, b, c);
    idx.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  trackGeo(geo);
  return geo;
}

/**
 * Builds sleek angled wingtip end-stabilizer fins on left (-1) and right (+1) tips.
 */
function buildStabilizerGeometry(side, trackGeo) {
  const t = side;
  const arch = canopyArchPoint(t);
  const xEdge = arch.x + side * 0.03;
  const yTop = arch.y + 0.04;
  const zLead = -0.48 * CHUTE_CHORD;
  const zTrail = 0.52 * CHUTE_CHORD;

  const pos = new Float32Array([
    xEdge, yTop, zLead + 0.06,
    xEdge, yTop - 0.05, zTrail,
    xEdge + side * 0.08, yTop - 0.44, zLead + 0.48,
    xEdge + side * 0.06, yTop - 0.36, zTrail - 0.14,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  geo.computeVertexNormals();
  trackGeo(geo);
  return geo;
}

// ============================================================================
// Main Exported Factory
// ============================================================================
export function createCharacter({ color = '#00d4ff', name = 'SKYDIVER', isLocal = false } = {}) {
  const geometries = [];
  const materials = [];
  const textures = [];

  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackMat = (m) => { materials.push(m); return m; };
  const trackTex = (t) => { textures.push(t); return t; };

  // --- Derive Cohesive 2027 Color Palette ---
  const baseColor = new THREE.Color(color || '#00d4ff');
  const hsl = { h: 0, s: 0, l: 0 };
  baseColor.getHSL(hsl);

  // If the player suit is already cyan/aqua, use hyper-gold neon accent so it pops; otherwise electric cyan
  const isCyanSuit = hsl.h > 0.44 && hsl.h < 0.59 && hsl.s > 0.35;
  const accentColor = new THREE.Color(isCyanSuit ? '#ffd23f' : '#24f0ff');
  const accentHex = `#${accentColor.getHexString()}`;
  const baseHex = `#${baseColor.getHexString()}`;

  // --- Procedural Textures ---
  const suitTex = trackTex(createSuitTexture(baseHex));
  const visorTex = trackTex(createVisorTexture(accentHex));
  const canopyMainTex = trackTex(createRipstopTexture(baseHex, '#ffffff'));
  const canopyWhiteTex = trackTex(createRipstopTexture('#f4f7fc', baseHex));
  const canopyAccentTex = trackTex(createRipstopTexture(accentHex, '#0e1422'));

  // --- PBR Materials ---
  const suitMat = trackMat(new THREE.MeshStandardMaterial({
    map: suitTex,
    roughness: 0.42,
    metalness: 0.12,
  }));

  const darkMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x171c28,
    roughness: 0.52,
    metalness: 0.24,
  }));

  const harnessMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x222836,
    roughness: 0.68,
    metalness: 0.12,
  }));

  const whiteMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xf2f5fb,
    roughness: 0.32,
    metalness: 0.1,
  }));

  const metalMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd4dde8,
    roughness: 0.22,
    metalness: 0.9,
  }));

  const glowMat = trackMat(new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.85,
    roughness: 0.2,
    metalness: 0.1,
  }));

  const rigLedMat = trackMat(new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.1,
  }));

  const toggleMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffb703,
    emissive: 0xff7b00,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.15,
  }));

  const ripcordMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xff3b4e,
    emissive: 0xff1e38,
    emissiveIntensity: 0.5,
    roughness: 0.3,
    metalness: 0.2,
  }));

  const visorMat = trackMat(new THREE.MeshPhysicalMaterial({
    map: visorTex,
    emissive: accentColor,
    emissiveIntensity: 0.18,
    roughness: 0.07,
    metalness: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  }));

  const skinMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xdca583,
    roughness: 0.55,
    metalness: 0.02,
  }));

  // Canopy nylon materials (backlit golden-hour pop)
  const canopyMainMat = trackMat(new THREE.MeshStandardMaterial({
    map: canopyMainTex,
    emissive: baseColor,
    emissiveIntensity: 0.14,
    roughness: 0.46,
    metalness: 0.04,
    side: THREE.DoubleSide,
  }));
  const canopyWhiteMat = trackMat(new THREE.MeshStandardMaterial({
    map: canopyWhiteTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.08,
    roughness: 0.44,
    metalness: 0.04,
    side: THREE.DoubleSide,
  }));
  const canopyAccentMat = trackMat(new THREE.MeshStandardMaterial({
    map: canopyAccentTex,
    emissive: accentColor,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.06,
    side: THREE.DoubleSide,
  }));
  const canopyIntakeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x0b0f18,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  }));
  const canopyRibMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x1a2130,
    roughness: 0.6,
    metalness: 0.1,
    side: THREE.DoubleSide,
  }));
  const lineMat = trackMat(new THREE.LineBasicMaterial({
    color: 0xeaf2ff,
    transparent: true,
    opacity: 0.88,
  }));

  // Helper to create shadow-casting mesh
  const makeMesh = (geo, mat, cast = true, receive = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  };

  // ==========================================================================
  // ROOT & ARTICULATED SKELETON HIERARCHY
  // ==========================================================================
  const root = new THREE.Group();
  root.name = 'SkydiverRoot';

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.90, 0); // Hip/COM height when standing
  root.add(bodyPivot);

  // --- PELVIS & UTILITY BELT ---
  const pelvisGeo = trackGeo(createLoftedGeometry([
    { y: -0.07, rx: 0.13, rz: 0.095, sq: 0.15 },
    { y: 0.0, rx: 0.165, rz: 0.115, sq: 0.2 },
    { y: 0.08, rx: 0.155, rz: 0.108, sq: 0.2 },
  ], 18));
  bodyPivot.add(makeMesh(pelvisGeo, darkMat));

  // Tactical waist belt & metallic buckle
  const beltGeo = trackGeo(createLoftedGeometry([
    { y: 0.045, rx: 0.166, rz: 0.118, sq: 0.25 },
    { y: 0.095, rx: 0.164, rz: 0.116, sq: 0.25 },
  ], 18));
  bodyPivot.add(makeMesh(beltGeo, harnessMat));

  const beltBuckleGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.052, 0.025));
  const beltBuckle = makeMesh(beltBuckleGeo, metalMat);
  beltBuckle.position.set(0, 0.07, -0.116);
  bodyPivot.add(beltBuckle);

  const beltGlowGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.014, 0.028));
  const beltGlow = makeMesh(beltGlowGeo, glowMat, false, false);
  beltGlow.position.set(0, 0.07, -0.118);
  bodyPivot.add(beltGlow);

  // Side metallic harness D-rings
  const dRingGeo = trackGeo(new THREE.TorusGeometry(0.022, 0.0055, 8, 16));
  for (const side of [-1, 1]) {
    const ring = makeMesh(dRingGeo, metalMat);
    ring.position.set(side * 0.165, 0.055, -0.01);
    ring.rotation.y = Math.PI * 0.5;
    bodyPivot.add(ring);
  }

  // --- TORSO (V-TAPER ATHLETIC CHEST + HARNESS + PIPING) ---
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.07, 0); // world y = 0.97
  bodyPivot.add(torsoPivot);

  const torsoGeo = trackGeo(createLoftedGeometry([
    { y: 0.0, rx: 0.15, rz: 0.105, sq: 0.18 },
    { y: 0.12, rx: 0.162, rz: 0.112, zOff: -0.005, sq: 0.2 },
    { y: 0.26, rx: 0.205, rz: 0.132, zOff: -0.012, frontBias: 1.12, sq: 0.24 },
    { y: 0.39, rx: 0.232, rz: 0.136, zOff: -0.008, frontBias: 1.14, sq: 0.26 },
    { y: 0.46, rx: 0.185, rz: 0.112, zOff: 0.0, sq: 0.15 },
    { y: 0.50, rx: 0.095, rz: 0.088, zOff: 0.005, sq: 0.0 },
  ], 22));
  torsoPivot.add(makeMesh(torsoGeo, suitMat));

  // Crisp white athletic V-panel overlay on upper chest
  const chestPlateGeo = trackGeo(createLoftedGeometry([
    { y: 0.23, rx: 0.11, rz: 0.04, zOff: -0.105, sq: 0.4 },
    { y: 0.34, rx: 0.18, rz: 0.045, zOff: -0.118, sq: 0.35 },
    { y: 0.43, rx: 0.19, rz: 0.036, zOff: -0.106, sq: 0.3 },
  ], 16));
  torsoPivot.add(makeMesh(chestPlateGeo, whiteMat));

  // Glowing neon chevron & side piping stripes on chest
  const pipeCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.01, 0.22, -0.145),
    new THREE.Vector3(-0.115, 0.29, -0.146),
    new THREE.Vector3(-0.195, 0.39, -0.105),
    new THREE.Vector3(-0.205, 0.43, -0.02),
  ]);
  const pipeCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.01, 0.22, -0.145),
    new THREE.Vector3(0.115, 0.29, -0.146),
    new THREE.Vector3(0.195, 0.39, -0.105),
    new THREE.Vector3(0.205, 0.43, -0.02),
  ]);
  torsoPivot.add(makeMesh(trackGeo(new THREE.TubeGeometry(pipeCurveL, 18, 0.009, 6, false)), glowMat, false, false));
  torsoPivot.add(makeMesh(trackGeo(new THREE.TubeGeometry(pipeCurveR, 18, 0.009, 6, false)), glowMat, false, false));

  // Side white athletic rib stripes
  const sideStripeGeo = trackGeo(new THREE.CapsuleGeometry(0.016, 0.24, 6, 10));
  for (const side of [-1, 1]) {
    const st = makeMesh(sideStripeGeo, whiteMat);
    st.position.set(side * 0.172, 0.20, -0.01);
    st.rotation.z = side * -0.16;
    torsoPivot.add(st);
  }

  // Sculpted Skydiving Harness Straps over shoulders & chest buckle
  for (const side of [-1, 1]) {
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.115, 0.02, -0.116),
      new THREE.Vector3(side * 0.125, 0.24, -0.152),
      new THREE.Vector3(side * 0.145, 0.445, -0.09),
      new THREE.Vector3(side * 0.145, 0.475, 0.04),
      new THREE.Vector3(side * 0.135, 0.36, 0.135),
    ]);
    const strapGeo = trackGeo(new THREE.TubeGeometry(strapCurve, 18, 0.019, 6, false));
    torsoPivot.add(makeMesh(strapGeo, harnessMat));

    // Brushed aluminum 3-ring release hardware on front shoulders
    const claspGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.056, 0.022));
    const clasp = makeMesh(claspGeo, metalMat);
    clasp.position.set(side * 0.138, 0.415, -0.116);
    clasp.rotation.x = -0.35;
    torsoPivot.add(clasp);
  }

  // Horizontal chest harness strap + central aluminum quick-release buckle
  const chestStrapGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.036, 0.022));
  const chestStrap = makeMesh(chestStrapGeo, harnessMat);
  chestStrap.position.set(0, 0.32, -0.148);
  torsoPivot.add(chestStrap);

  const chestBuckleGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.054, 0.032));
  const chestBuckle = makeMesh(chestBuckleGeo, metalMat);
  chestBuckle.position.set(0, 0.32, -0.154);
  torsoPivot.add(chestBuckle);

  const chestTelemetryGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.022, 0.036));
  const chestTelemetry = makeMesh(chestTelemetryGeo, glowMat, false, false);
  chestTelemetry.position.set(0, 0.32, -0.156);
  torsoPivot.add(chestTelemetry);

  // Collar gaiter + glowing neck ring
  const collarGeo = trackGeo(createLoftedGeometry([
    { y: 0.46, rx: 0.112, rz: 0.105 },
    { y: 0.535, rx: 0.088, rz: 0.086 },
  ], 16));
  torsoPivot.add(makeMesh(collarGeo, darkMat));

  const collarRingGeo = trackGeo(new THREE.TorusGeometry(0.102, 0.0085, 8, 22));
  const collarRing = makeMesh(collarRingGeo, glowMat, false, false);
  collarRing.position.set(0, 0.495, 0);
  collarRing.rotation.x = Math.PI * 0.5 + 0.12;
  torsoPivot.add(collarRing);

  // --- SLEEK PARACHUTE RIG BACKPACK CONTAINER (+Z) ---
  const rigGroup = new THREE.Group();
  rigGroup.position.set(0, 0.255, 0.155);
  torsoPivot.add(rigGroup);

  // Main aerodynamic contoured container shell
  const rigShellGeo = trackGeo(createLoftedGeometry([
    { y: -0.21, rx: 0.125, rz: 0.068, zOff: 0.01, sq: 0.5 },
    { y: -0.10, rx: 0.152, rz: 0.088, zOff: 0.025, sq: 0.55 },
    { y: 0.08, rx: 0.158, rz: 0.094, zOff: 0.03, sq: 0.55 },
    { y: 0.19, rx: 0.132, rz: 0.072, zOff: 0.015, sq: 0.5 },
    { y: 0.23, rx: 0.085, rz: 0.042, zOff: 0.0, sq: 0.4 },
  ], 18));
  rigGroup.add(makeMesh(rigShellGeo, darkMat));

  // Player-color sculpted center container flap
  const rigFlapGeo = trackGeo(createLoftedGeometry([
    { y: -0.16, rx: 0.095, rz: 0.026, zOff: 0.096, sq: 0.5 },
    { y: 0.02, rx: 0.112, rz: 0.032, zOff: 0.108, sq: 0.55 },
    { y: 0.16, rx: 0.092, rz: 0.024, zOff: 0.095, sq: 0.5 },
  ], 14));
  rigGroup.add(makeMesh(rigFlapGeo, suitMat));

  // Crisp white framing trim rails on the rig
  const rigRailGeo = trackGeo(new THREE.CapsuleGeometry(0.011, 0.28, 6, 8));
  for (const side of [-1, 1]) {
    const rail = makeMesh(rigRailGeo, whiteMat);
    rail.position.set(side * 0.118, 0.0, 0.088);
    rigGroup.add(rail);

    // Brushed aluminum container clasps
    const buckle = makeMesh(trackGeo(new THREE.BoxGeometry(0.036, 0.046, 0.028)), metalMat);
    buckle.position.set(side * 0.11, 0.15, 0.086);
    rigGroup.add(buckle);

    const lowBuckle = makeMesh(trackGeo(new THREE.BoxGeometry(0.034, 0.038, 0.026)), metalMat);
    lowBuckle.position.set(side * 0.105, -0.14, 0.08);
    rigGroup.add(lowBuckle);
  }

  // Glowing vertical status LED strip along center spine of rig
  const rigLedGeo = trackGeo(new THREE.CapsuleGeometry(0.011, 0.20, 6, 10));
  const rigLed = makeMesh(rigLedGeo, rigLedMat, false, false);
  rigLed.position.set(0, 0.01, 0.132);
  rigGroup.add(rigLed);

  // Bright red/orange ripcord deployment handle on lower right of rig
  const ripcordGeo = trackGeo(new THREE.TorusGeometry(0.026, 0.008, 8, 14, Math.PI * 1.2));
  const ripcord = makeMesh(ripcordGeo, ripcordMat);
  ripcord.position.set(0.148, -0.145, 0.04);
  ripcord.rotation.y = Math.PI * 0.35;
  rigGroup.add(ripcord);

  // --- SCULPTED AERODYNAMIC SKYDIVING HELMET & CURVED VISOR ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.54, -0.005); // world y = 1.51
  torsoPivot.add(headPivot);

  // Main aerodynamic helmet shell (elongated aero rear tail, sleek dome)
  const helmetGeo = trackGeo(createLoftedGeometry([
    { y: 0.02, rx: 0.102, rz: 0.116, zOff: 0.01, sq: 0.1 },
    { y: 0.09, rx: 0.134, rz: 0.155, zOff: 0.016, backBias: 1.15, sq: 0.12 },
    { y: 0.17, rx: 0.144, rz: 0.168, zOff: 0.024, backBias: 1.24, sq: 0.1 },
    { y: 0.25, rx: 0.132, rz: 0.154, zOff: 0.028, backBias: 1.22, sq: 0.08 },
    { y: 0.305, rx: 0.086, rz: 0.105, zOff: 0.018, backBias: 1.15, sq: 0.0 },
    { y: 0.33, rx: 0.02, rz: 0.025, zOff: 0.01, sq: 0.0 },
  ], 24));
  headPivot.add(makeMesh(helmetGeo, whiteMat));

  // Center aero crown fin / racing stripe in player color
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.245, -0.132),
    new THREE.Vector3(0, 0.318, -0.055),
    new THREE.Vector3(0, 0.328, 0.06),
    new THREE.Vector3(0, 0.255, 0.188),
    new THREE.Vector3(0, 0.145, 0.205),
  ]);
  const crestGeo = trackGeo(new THREE.TubeGeometry(crestCurve, 20, 0.026, 8, false));
  const crest = makeMesh(crestGeo, suitMat);
  crest.scale.set(0.85, 1.0, 1.0);
  headPivot.add(crest);

  // Subtle glowing aero fin accent strip along top ridge
  const crestGlowGeo = trackGeo(new THREE.TubeGeometry(crestCurve, 20, 0.0085, 6, false));
  const crestGlow = makeMesh(crestGlowGeo, glowMat, false, false);
  crestGlow.position.set(0, 0.02, 0.006);
  headPivot.add(crestGlow);

  // Glossy metallic curved wraparound visor (facing -Z!)
  // SphereGeometry theta/phi patch: let's build a sleek custom curved shield so it hugs the helmet face seamlessly
  const visorGeo = trackGeo(new THREE.SphereGeometry(0.145, 24, 16, -Math.PI * 0.92, Math.PI * 0.84, Math.PI * 0.26, Math.PI * 0.44));
  const visor = makeMesh(visorGeo, visorMat);
  visor.position.set(0, 0.165, -0.018);
  visor.scale.set(0.99, 0.94, 1.08);
  headPivot.add(visor);

  // Thin glowing brow trim line just above visor
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.125, 0.205, -0.045),
    new THREE.Vector3(-0.072, 0.232, -0.132),
    new THREE.Vector3(0, 0.240, -0.155),
    new THREE.Vector3(0.072, 0.232, -0.132),
    new THREE.Vector3(0.125, 0.205, -0.045),
  ]);
  headPivot.add(makeMesh(trackGeo(new THREE.TubeGeometry(browCurve, 18, 0.007, 6, false)), glowMat, false, false));

  // Sculpted dark aerodynamic chin guard & chin strap
  const chinGuardGeo = trackGeo(new THREE.TorusGeometry(0.126, 0.026, 10, 20, Math.PI * 0.86));
  const chinGuard = makeMesh(chinGuardGeo, darkMat);
  chinGuard.position.set(0, 0.088, -0.012);
  chinGuard.rotation.x = Math.PI * 0.5 + 0.18;
  chinGuard.rotation.z = Math.PI + Math.PI * 0.07; // sweeps across -Z front chin
  headPivot.add(chinGuard);

  const chinStrapGeo = trackGeo(new THREE.TorusGeometry(0.106, 0.012, 8, 16, Math.PI * 0.95));
  const chinStrap = makeMesh(chinStrapGeo, harnessMat);
  chinStrap.position.set(0, 0.048, -0.005);
  chinStrap.rotation.x = Math.PI * 0.5 + 0.35;
  chinStrap.rotation.z = Math.PI + Math.PI * 0.025;
  headPivot.add(chinStrap);

  // Side comms ear pods (metallic discs + glowing LED dot)
  const earPodGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.052, 0.028, 16));
  const earRingGeo = trackGeo(new THREE.TorusGeometry(0.032, 0.006, 6, 16));
  for (const side of [-1, 1]) {
    const pod = makeMesh(earPodGeo, darkMat);
    pod.position.set(side * 0.136, 0.145, 0.018);
    pod.rotation.z = Math.PI * 0.5;
    headPivot.add(pod);

    const podRing = makeMesh(earRingGeo, side === -1 ? glowMat : metalMat, false, false);
    podRing.position.set(side * 0.151, 0.145, 0.018);
    podRing.rotation.y = Math.PI * 0.5;
    headPivot.add(podRing);
  }

  // --- ARTICULATED ARMS (SHOULDER GUARDS, BICEPS, FOREARMS, TACTICAL GLOVES) ---
  function buildArm(side) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.245, 0.415, -0.005);
    torsoPivot.add(shoulderPivot);

    // Sculpted futuristic shoulder guard (pauldron)
    const pauldronGeo = trackGeo(createLoftedGeometry([
      { y: -0.065, rx: 0.078, rz: 0.082, sq: 0.35 },
      { y: 0.015, rx: 0.088, rz: 0.088, sq: 0.35 },
      { y: 0.068, rx: 0.062, rz: 0.065, sq: 0.25 },
    ], 16));
    const pauldron = makeMesh(pauldronGeo, whiteMat);
    pauldron.position.set(side * 0.018, 0.01, 0);
    pauldron.rotation.z = side * -0.25;
    shoulderPivot.add(pauldron);

    // Pauldron player-color & neon accent trim
    const pAccentGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.095, 0.092));
    const pAccent = makeMesh(pAccentGeo, suitMat);
    pAccent.position.set(side * 0.072, 0.01, 0);
    pAccent.rotation.z = side * -0.25;
    shoulderPivot.add(pAccent);

    const pGlowGeo = trackGeo(new THREE.BoxGeometry(0.012, 0.068, 0.018));
    const pGlow = makeMesh(pGlowGeo, glowMat, false, false);
    pGlow.position.set(side * 0.082, 0.01, -0.022);
    pGlow.rotation.z = side * -0.25;
    shoulderPivot.add(pGlow);

    // Upper arm (tapered athletic bicep)
    const upperArmGeo = trackGeo(createLoftedGeometry([
      { y: -0.275, rx: 0.048, rz: 0.048 },
      { y: -0.14, rx: 0.062, rz: 0.060 },
      { y: -0.02, rx: 0.066, rz: 0.065 },
    ], 14));
    shoulderPivot.add(makeMesh(upperArmGeo, suitMat));

    // Elbow joint & sculpted pad
    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.275, 0);
    shoulderPivot.add(elbowPivot);

    const elbowCapGeo = trackGeo(new THREE.SphereGeometry(0.049, 12, 10));
    elbowPivot.add(makeMesh(elbowCapGeo, darkMat));

    const elbowPadGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.082, 0.036));
    const elbowPad = makeMesh(elbowPadGeo, darkMat);
    elbowPad.position.set(0, -0.005, 0.038);
    elbowPivot.add(elbowPad);

    // Athletic forearm
    const forearmGeo = trackGeo(createLoftedGeometry([
      { y: -0.245, rx: 0.036, rz: 0.038 },
      { y: -0.14, rx: 0.048, rz: 0.048 },
      { y: -0.01, rx: 0.052, rz: 0.052 },
    ], 14));
    elbowPivot.add(makeMesh(forearmGeo, darkMat));

    // Sporty forearm cuff stripe
    const cuffGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.040, 0.045, 14));
    const cuff = makeMesh(cuffGeo, suitMat);
    cuff.position.set(0, -0.19, 0);
    elbowPivot.add(cuff);

    // Left wrist: glowing skydiving altimeter!
    if (side === -1) {
      const altiHousing = makeMesh(trackGeo(new THREE.CylinderGeometry(0.030, 0.032, 0.018, 14)), metalMat);
      altiHousing.position.set(0, -0.205, 0.038);
      altiHousing.rotation.x = Math.PI * 0.5;
      elbowPivot.add(altiHousing);

      const altiDial = makeMesh(trackGeo(new THREE.CircleGeometry(0.024, 14)), glowMat, false, false);
      altiDial.position.set(0, -0.205, 0.048);
      elbowPivot.add(altiDial);
    }

    // Fingerless tactical glove + sculpted hand
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.255, 0);
    elbowPivot.add(handGroup);

    const palmGeo = trackGeo(new THREE.BoxGeometry(0.058, 0.072, 0.034));
    const palm = makeMesh(palmGeo, darkMat);
    palm.position.set(0, -0.032, 0);
    handGroup.add(palm);

    // Metallic knuckle armor bar
    const knuckle = makeMesh(trackGeo(new THREE.BoxGeometry(0.062, 0.018, 0.038)), metalMat);
    knuckle.position.set(0, -0.056, 0.002);
    handGroup.add(knuckle);

    // Exposed fingerless tips (subtle warm skin tone, slightly curled)
    const fingers = makeMesh(trackGeo(new THREE.CapsuleGeometry(0.019, 0.034, 6, 8)), skinMat);
    fingers.position.set(0, -0.086, -0.008);
    fingers.rotation.x = 0.25;
    fingers.scale.set(1.35, 1.0, 0.72);
    handGroup.add(fingers);

    // Thumb
    const thumb = makeMesh(trackGeo(new THREE.CapsuleGeometry(0.012, 0.032, 6, 8)), skinMat);
    thumb.position.set(-side * 0.036, -0.044, -0.016);
    thumb.rotation.z = side * 0.45;
    thumb.rotation.x = 0.35;
    handGroup.add(thumb);

    return { shoulderPivot, elbowPivot, handGroup };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- ARTICULATED LEGS, KNEE PADS & CHUNKY HIGH-TOP SKYDIVING BOOTS ---
  function buildLeg(side) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.112, 0.0, 0); // world y = 0.90
    bodyPivot.add(hipPivot);

    // Athletic tapered thigh
    const thighGeo = trackGeo(createLoftedGeometry([
      { y: -0.41, rx: 0.064, rz: 0.068 },
      { y: -0.22, rx: 0.084, rz: 0.088, frontBias: 1.08 },
      { y: -0.02, rx: 0.092, rz: 0.096 },
    ], 16));
    hipPivot.add(makeMesh(thighGeo, suitMat));

    // Harness leg-loop strap around upper thigh
    const legStrapGeo = trackGeo(new THREE.TorusGeometry(0.089, 0.015, 8, 18));
    const legStrap = makeMesh(legStrapGeo, harnessMat);
    legStrap.position.set(0, -0.105, 0);
    legStrap.rotation.x = Math.PI * 0.5 + 0.18;
    hipPivot.add(legStrap);

    // Crisp white & neon racing stripe along outer thigh
    const thighStripe = makeMesh(trackGeo(new THREE.CapsuleGeometry(0.014, 0.26, 6, 8)), whiteMat);
    thighStripe.position.set(side * 0.078, -0.21, -0.005);
    hipPivot.add(thighStripe);

    const thighGlow = makeMesh(trackGeo(new THREE.CapsuleGeometry(0.006, 0.20, 4, 8)), glowMat, false, false);
    thighGlow.position.set(side * 0.087, -0.21, -0.016);
    hipPivot.add(thighGlow);

    // Knee joint
    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.41, 0); // world y = 0.49
    hipPivot.add(kneePivot);

    // Sculpted hard-shell futuristic knee pad
    const kneePadGeo = trackGeo(createLoftedGeometry([
      { y: -0.055, rx: 0.052, rz: 0.028, zOff: -0.056, sq: 0.45 },
      { y: 0.0, rx: 0.062, rz: 0.036, zOff: -0.064, sq: 0.45 },
      { y: 0.055, rx: 0.052, rz: 0.026, zOff: -0.056, sq: 0.45 },
    ], 14));
    kneePivot.add(makeMesh(kneePadGeo, darkMat));

    const kneeAccent = makeMesh(trackGeo(new THREE.BoxGeometry(0.058, 0.016, 0.014)), whiteMat);
    kneeAccent.position.set(0, 0.0, -0.098);
    kneePivot.add(kneeAccent);

    // Athletic calf / shin
    const shinGeo = trackGeo(createLoftedGeometry([
      { y: -0.37, rx: 0.050, rz: 0.052 },
      { y: -0.18, rx: 0.064, rz: 0.072, backBias: 1.15 },
      { y: 0.0, rx: 0.062, rz: 0.064 },
    ], 16));
    kneePivot.add(makeMesh(shinGeo, darkMat));

    // Ankle & stylish chunky high-top skydiving boot (bottom sole sits at y = -0.12 from ankle -> world y = 0.00!)
    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.37, 0); // world y = 0.12
    kneePivot.add(anklePivot);

    // High-top padded boot cuff
    const bootCuffGeo = trackGeo(createLoftedGeometry([
      { y: -0.04, rx: 0.062, rz: 0.068, sq: 0.25 },
      { y: 0.085, rx: 0.068, rz: 0.074, sq: 0.25 },
    ], 16));
    anklePivot.add(makeMesh(bootCuffGeo, suitMat));

    // Boot tongue & ankle strap
    const bootStrap = makeMesh(trackGeo(new THREE.TorusGeometry(0.066, 0.012, 6, 16)), whiteMat);
    bootStrap.position.set(0, 0.055, 0);
    bootStrap.rotation.x = Math.PI * 0.5;
    anklePivot.add(bootStrap);

    // Sculpted boot upper vamp & toe box (extends toward -Z)
    const bootUpperGeo = trackGeo(createLoftedGeometry([
      { y: -0.095, rx: 0.066, rz: 0.132, zOff: -0.048, sq: 0.4 },
      { y: -0.045, rx: 0.064, rz: 0.124, zOff: -0.044, sq: 0.35 },
      { y: -0.005, rx: 0.056, rz: 0.095, zOff: -0.025, sq: 0.25 },
    ], 18));
    anklePivot.add(makeMesh(bootUpperGeo, darkMat));

    // Chunky modern white midsole (bottom sits at y = -0.112)
    const midsoleGeo = trackGeo(createLoftedGeometry([
      { y: -0.112, rx: 0.072, rz: 0.144, zOff: -0.048, sq: 0.45 },
      { y: -0.082, rx: 0.070, rz: 0.140, zOff: -0.048, sq: 0.45 },
    ], 18));
    anklePivot.add(makeMesh(midsoleGeo, whiteMat));

    // Grippy dark rubber outsole (bottom sits cleanly at y = -0.12 -> world y = 0.00!)
    const outsoleGeo = trackGeo(createLoftedGeometry([
      { y: -0.12, rx: 0.073, rz: 0.146, zOff: -0.048, sq: 0.45 },
      { y: -0.109, rx: 0.072, rz: 0.144, zOff: -0.048, sq: 0.45 },
    ], 18));
    anklePivot.add(makeMesh(outsoleGeo, harnessMat));

    // Glowing heel stabilizer bar
    const heelGlow = makeMesh(trackGeo(new THREE.BoxGeometry(0.088, 0.018, 0.022)), glowMat, false, false);
    heelGlow.position.set(0, -0.088, 0.085);
    anklePivot.add(heelGlow);

    return { hipPivot, kneePivot, anklePivot };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ==========================================================================
  // 7-CELL RAM-AIR PARACHUTE CANOPY, RISERS, TOGGLES & DYNAMIC LINES
  // ==========================================================================
  const chutePivot = new THREE.Group();
  chutePivot.position.set(0, 1.42, 0.06); // Anchored cleanly at shoulder harness riser rings
  chutePivot.visible = false;
  root.add(chutePivot);

  // --- Left & Right Heavy-Duty Risers + Quick Links ---
  const risersGroup = new THREE.Group();
  chutePivot.add(risersGroup);

  const riserLinkL = new THREE.Vector3(-0.27, 0.56, 0.02);
  const riserLinkR = new THREE.Vector3(0.27, 0.56, 0.02);
  const riserGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.58, 8));

  for (const side of [-1, 1]) {
    const riser = makeMesh(riserGeo, harnessMat);
    riser.position.set(side * 0.215, 0.28, 0.03);
    riser.rotation.z = side * -0.18;
    risersGroup.add(riser);

    const link = makeMesh(trackGeo(new THREE.TorusGeometry(0.024, 0.007, 8, 14)), metalMat);
    link.position.set(side * 0.27, 0.56, 0.02);
    risersGroup.add(link);
  }

  // Steering toggle handles (positioned right inside the character's gloved hands in 'chute' pose!)
  const toggleGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.012, 8, 16));
  const toggleL = makeMesh(toggleGeo, toggleMat);
  toggleL.position.set(-0.33, 0.355, -0.21);
  toggleL.rotation.y = 0.35;
  risersGroup.add(toggleL);

  const toggleR = makeMesh(toggleGeo, toggleMat);
  toggleR.position.set(0.33, 0.355, -0.21);
  toggleR.rotation.y = -0.35;
  risersGroup.add(toggleR);

  // --- 7-Cell Ram-Air Canopy Assembly ---
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, CHUTE_HEIGHT, 0);
  chutePivot.add(canopyGroup);

  // Cell color pattern: [Main, White, Accent, Main, Accent, White, Main]
  const cellMaterials = [
    canopyMainMat,
    canopyWhiteMat,
    canopyAccentMat,
    canopyMainMat,
    canopyAccentMat,
    canopyWhiteMat,
    canopyMainMat,
  ];

  for (let c = 0; c < CHUTE_CELLS; c++) {
    const { cellGeo, mouthGeo } = buildParachuteCellGeometry(c, trackGeo);
    canopyGroup.add(makeMesh(cellGeo, cellMaterials[c], true, true));
    canopyGroup.add(makeMesh(mouthGeo, canopyIntakeMat, false, false));
  }

  // 8 structural airfoil cell ribs
  for (let r = 0; r <= CHUTE_CELLS; r++) {
    const ribGeo = buildCanopyRibGeometry(r, trackGeo);
    canopyGroup.add(makeMesh(ribGeo, canopyRibMat, false, false));
  }

  // Sleek angled wingtip stabilizer fins
  canopyGroup.add(makeMesh(buildStabilizerGeometry(-1, trackGeo), canopyMainMat, true, true));
  canopyGroup.add(makeMesh(buildStabilizerGeometry(1, trackGeo), canopyMainMat, true, true));

  // Subtle glowing wingtip marker strips (visible from afar & adds 2027 flair)
  const tipGlowGeo = trackGeo(new THREE.CapsuleGeometry(0.018, 0.42, 6, 8));
  for (const side of [-1, 1]) {
    const archTip = canopyArchPoint(side);
    const tipGlow = makeMesh(tipGlowGeo, glowMat, false, false);
    tipGlow.position.set(archTip.x + side * 0.05, archTip.y - 0.14, -0.05);
    tipGlow.rotation.x = Math.PI * 0.5;
    canopyGroup.add(tipGlow);
  }

  // --- Precompute Canopy Line Attachment Points (in canopyGroup local space) ---
  // 8 ribs * 3 lines (A=0.14, B=0.45, C=0.76) = 24 main lines + 6 brake steering lines = 30 lines
  const mainLineDefs = [];
  const lineChordUs = [0.14, 0.45, 0.76];
  for (let r = 0; r <= CHUTE_CELLS; r++) {
    const t = -1 + (r / CHUTE_CELLS) * 2;
    const arch = canopyArchPoint(t);
    const isLeft = r < CHUTE_CELLS / 2;
    for (const u of lineChordUs) {
      const prof = airfoilProfile(u);
      const zLocal = (u - 0.48) * CHUTE_CHORD;
      mainLineDefs.push({
        isLeft,
        local: new THREE.Vector3(arch.x, arch.y + prof.bot, zLocal),
      });
    }
  }

  const brakeLineDefs = [];
  const brakeRibs = [0, 1, 2, 5, 6, 7];
  for (const r of brakeRibs) {
    const t = -1 + (r / CHUTE_CELLS) * 2;
    const arch = canopyArchPoint(t);
    const prof = airfoilProfile(0.96);
    const zLocal = (0.96 - 0.48) * CHUTE_CHORD;
    brakeLineDefs.push({
      isLeft: r < CHUTE_CELLS / 2,
      local: new THREE.Vector3(arch.x, arch.y + prof.bot, zLocal),
    });
  }

  const totalLineSegments = mainLineDefs.length + brakeLineDefs.length;
  const linePositions = new Float32Array(totalLineSegments * 2 * 3);
  const lineGeo = trackGeo(new THREE.BufferGeometry());
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const suspensionLines = new THREE.LineSegments(lineGeo, lineMat);
  suspensionLines.frustumCulled = false;
  chutePivot.add(suspensionLines);

  // State tracking for chute animation & toggle alignment
  let chuteOpen = false;
  let chuteProgress = 0;
  let lastTiltX = 0;
  let lastTiltZ = 0;
  let lastTime = 0;

  function updateSuspensionLines() {
    const pos = lineGeo.attributes.position.array;
    const cx = canopyGroup.position.x;
    const cy = canopyGroup.position.y;
    const cz = canopyGroup.position.z;
    const sx = canopyGroup.scale.x;
    const sy = canopyGroup.scale.y;
    const sz = canopyGroup.scale.z;

    const rScaleY = risersGroup.scale.y;
    const lx = riserLinkL.x;
    const ly = riserLinkL.y * rScaleY;
    const lz = riserLinkL.z;
    const rx = riserLinkR.x;
    const ry = riserLinkR.y * rScaleY;
    const rz = riserLinkR.z;

    let idx = 0;
    for (let i = 0; i < mainLineDefs.length; i++) {
      const def = mainLineDefs[i];
      if (def.isLeft) {
        pos[idx++] = lx; pos[idx++] = ly; pos[idx++] = lz;
      } else {
        pos[idx++] = rx; pos[idx++] = ry; pos[idx++] = rz;
      }
      pos[idx++] = cx + def.local.x * sx;
      pos[idx++] = cy + def.local.y * sy;
      pos[idx++] = cz + def.local.z * sz;
    }

    const tlx = toggleL.position.x;
    const tly = toggleL.position.y * rScaleY + 0.04;
    const tlz = toggleL.position.z;
    const trx = toggleR.position.x;
    const try_ = toggleR.position.y * rScaleY + 0.04;
    const trz = toggleR.position.z;

    for (let i = 0; i < brakeLineDefs.length; i++) {
      const def = brakeLineDefs[i];
      if (def.isLeft) {
        pos[idx++] = tlx; pos[idx++] = tly; pos[idx++] = tlz;
      } else {
        pos[idx++] = trx; pos[idx++] = try_; pos[idx++] = trz;
      }
      pos[idx++] = cx + def.local.x * sx;
      pos[idx++] = cy + def.local.y * sy;
      pos[idx++] = cz + def.local.z * sz;
    }

    lineGeo.attributes.position.needsUpdate = true;
  }

  function applyChuteTransform() {
    if (!chuteOpen || chuteProgress <= 0.001) {
      chutePivot.visible = false;
      rigLedMat.color.copy(accentColor);
      rigLedMat.emissive.copy(accentColor);
      rigLedMat.emissiveIntensity = 1.9;
      return;
    }

    chutePivot.visible = true;
    const p = clamp(chuteProgress, 0, 1);

    // Stage 1: risers & folded pack shoot upward quickly from rig
    const rise = easeOutCubic(clamp(p / 0.45, 0, 1));
    // Stage 2: ram-air cells inflate outward with spring overshoot
    const inflateRaw = clamp((p - 0.16) / 0.84, 0, 1);
    const inflate = easeOutBack(inflateRaw, 1.45);

    // Gentle living canopy breath when fully open
    const breath = p > 0.9 ? Math.sin(lastTime * 3.1) * 0.022 : 0;

    risersGroup.scale.set(1, Math.max(0.05, rise), 1);

    const sx = Math.max(0.06, 0.06 + 0.94 * inflate + breath);
    const sy = Math.max(0.10, 0.12 + 0.88 * inflate - breath * 0.6);
    const sz = Math.max(0.10, 0.10 + 0.90 * inflate);
    canopyGroup.scale.set(sx, sy, sz);
    canopyGroup.position.set(0, 0.52 + (CHUTE_HEIGHT - 0.52) * rise, -0.05 * rise);

    // Responsive canopy banking & gentle pendulum sway
    const bankZ = clamp(lastTiltZ, -0.7, 0.7);
    const pitchX = clamp(lastTiltX, -0.6, 0.6);
    const sway = Math.sin(lastTime * 2.2) * 0.035 * p;
    chutePivot.rotation.set(pitchX * 0.32, 0, bankZ * 0.55 + sway);

    // Pull corresponding steering toggle down when banking!
    const pullL = clamp(bankZ * 0.16, -0.05, 0.11);
    const pullR = clamp(-bankZ * 0.16, -0.05, 0.11);
    toggleL.position.set(-0.33, 0.355 - pullL, -0.21);
    toggleR.position.set(0.33, 0.355 - pullR, -0.21);

    // Rig status LED turns crisp vibrant emerald while canopy is active
    rigLedMat.color.setHex(0x2bff88);
    rigLedMat.emissive.setHex(0x2bff88);
    rigLedMat.emissiveIntensity = 2.4 + Math.sin(lastTime * 8) * 0.5;

    updateSuspensionLines();
  }

  // ==========================================================================
  // FLOATING HIGH-DPI NAMEPLATE SPRITE
  // ==========================================================================
  let nameplateTex = trackTex(createNameplateTexture(name, baseHex));
  const nameplateMat = trackMat(new THREE.SpriteMaterial({
    map: nameplateTex,
    transparent: true,
    depthWrite: false,
  }));
  const nameplateSprite = new THREE.Sprite(nameplateMat);
  nameplateSprite.scale.set(1.48, 0.37, 1);
  nameplateSprite.position.set(0, 2.22, 0);
  nameplateSprite.visible = !isLocal; // Clean view for local player
  root.add(nameplateSprite);

  // ==========================================================================
  // PROCEDURAL POSE ENGINE
  // Rotation sign reminders (Right-handed, +Y up, -Z forward, +X right):
  //   body/torso rotX < 0 -> lean forward / belly down
  //   head rotX > 0       -> look UP
  //   hip/shoulder rotX > 0 -> swing limb FORWARD (-Z)
  //   knee rotX < 0       -> bend knee naturally BACKWARD (+Z)
  //   elbow rotX > 0      -> bend elbow naturally FORWARD (-Z)
  //   right limb rotZ > 0 -> abduct outward to +X (left limb rotZ < 0 -> -X)
  // ==========================================================================
  function resetJoints() {
    bodyPivot.position.set(0, 0.90, 0);
    bodyPivot.rotation.set(0, 0, 0);
    torsoPivot.rotation.set(0, 0, 0);
    headPivot.rotation.set(0, 0, 0);

    leftArm.shoulderPivot.rotation.set(0, 0, 0);
    leftArm.elbowPivot.rotation.set(0, 0, 0);
    rightArm.shoulderPivot.rotation.set(0, 0, 0);
    rightArm.elbowPivot.rotation.set(0, 0, 0);

    leftLeg.hipPivot.rotation.set(0, 0, 0);
    leftLeg.kneePivot.rotation.set(0, 0, 0);
    leftLeg.anklePivot.rotation.set(0, 0, 0);
    rightLeg.hipPivot.rotation.set(0, 0, 0);
    rightLeg.kneePivot.rotation.set(0, 0, 0);
    rightLeg.anklePivot.rotation.set(0, 0, 0);

    chutePivot.position.set(0, 1.42, 0.06);
    nameplateSprite.position.set(0, 2.22, 0);
  }

  function setPose(state = 'idle', t = 0, speed = 0, tiltX = 0, tiltZ = 0) {
    const time = Number.isFinite(t) ? t : 0;
    const spd = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    const tx = Number.isFinite(tiltX) ? clamp(tiltX, -1.2, 1.2) : 0;
    const tz = Number.isFinite(tiltZ) ? clamp(tiltZ, -1.2, 1.2) : 0;

    lastTime = time;
    lastTiltX = tx;
    lastTiltZ = tz;

    resetJoints();

    switch (state) {
      case 'run': {
        // Dynamic athletic sprint scaled by speed
        const runIntensity = clamp(spd / 7.5, 0.25, 1.35);
        const freq = 6.5 + runIntensity * 5.2;
        const phase = time * freq;
        const s = Math.sin(phase);
        const c = Math.cos(phase);

        // Vertical stride bounce (feet touch y=0 at strike)
        const bounce = Math.abs(s) * 0.075 * runIntensity;
        bodyPivot.position.y = 0.87 + bounce;

        // Forward athletic lean + banking into turns
        bodyPivot.rotation.x = -0.14 - 0.22 * runIntensity;
        bodyPivot.rotation.z = tz * 0.35;
        bodyPivot.rotation.y = s * 0.10 * runIntensity;

        // Counter-rotating torso twist for natural sprint biomechanics
        torsoPivot.rotation.y = -s * 0.22 * runIntensity;
        torsoPivot.rotation.x = -0.06 * runIntensity;
        headPivot.rotation.x = 0.16 * runIntensity; // keep eyes on horizon!
        headPivot.rotation.y = s * 0.10 * runIntensity;

        // Striding legs with crisp knee lift & back kick
        const legAmp = 0.88 * clamp(runIntensity, 0.3, 1.2);
        const lHip = s * legAmp;
        const rHip = -s * legAmp;
        leftLeg.hipPivot.rotation.x = lHip;
        rightLeg.hipPivot.rotation.x = rHip;

        leftLeg.kneePivot.rotation.x = -0.22 - Math.max(0, -c) * 1.15 * runIntensity - Math.max(0, lHip) * 0.35;
        rightLeg.kneePivot.rotation.x = -0.22 - Math.max(0, c) * 1.15 * runIntensity - Math.max(0, rHip) * 0.35;

        leftLeg.anklePivot.rotation.x = -s * 0.28 * runIntensity;
        rightLeg.anklePivot.rotation.x = s * 0.28 * runIntensity;

        // Pumping athletic arms (opposite to legs!)
        const armAmp = 0.95 * clamp(runIntensity, 0.3, 1.2);
        leftArm.shoulderPivot.rotation.x = -s * armAmp;
        rightArm.shoulderPivot.rotation.x = s * armAmp;
        leftArm.shoulderPivot.rotation.z = -0.14;
        rightArm.shoulderPivot.rotation.z = 0.14;

        leftArm.elbowPivot.rotation.x = 1.25 + Math.max(0, -s) * 0.45 * runIntensity;
        rightArm.elbowPivot.rotation.x = 1.25 + Math.max(0, s) * 0.45 * runIntensity;
        break;
      }

      case 'jump': {
        // Heroic tucked athletic launch pose off the skyscraper edge
        const hover = Math.sin(time * 5.0) * 0.03;
        bodyPivot.position.y = 0.94 + hover;
        bodyPivot.rotation.x = -0.22 + tx * 0.25;
        bodyPivot.rotation.z = tz * 0.35;

        torsoPivot.rotation.x = -0.12;
        headPivot.rotation.x = 0.18;

        // One knee driven high forward, trailing leg swept back
        leftLeg.hipPivot.rotation.x = 0.95;
        leftLeg.kneePivot.rotation.x = -1.32;
        leftLeg.anklePivot.rotation.x = -0.35;

        rightLeg.hipPivot.rotation.x = -0.32;
        rightLeg.kneePivot.rotation.x = -0.82;
        rightLeg.anklePivot.rotation.x = -0.45;

        // Arms thrown up & wide for balance/momentum
        leftArm.shoulderPivot.rotation.set(1.35, 0, -0.58);
        leftArm.elbowPivot.rotation.x = 0.95;
        rightArm.shoulderPivot.rotation.set(0.65, 0, 0.68);
        rightArm.elbowPivot.rotation.x = 1.15;
        break;
      }

      case 'fall': {
        // Iconic horizontal belly-to-earth X-spread skydiving arch!
        // High-frequency wind flutter harmonics
        const flutter1 = Math.sin(time * 19.0);
        const flutter2 = Math.cos(time * 24.5 + 1.1);
        const flutter3 = Math.sin(time * 15.5 + 2.3);
        const speedFactor = clamp(0.65 + spd / 45, 0.65, 1.35);

        // Dive steeper when tilting forward (tx < 0), flare slightly when pulling back
        const divePitch = clamp(tx * 0.45, -0.45, 0.35);
        const sweepBack = clamp(-tx * 0.55, 0, 0.55); // arms tuck back in a fast dive!

        bodyPivot.position.y = 0.82 + flutter3 * 0.025;
        bodyPivot.rotation.x = -1.44 + divePitch;
        bodyPivot.rotation.z = tz * 0.62;
        bodyPivot.rotation.y = -tz * 0.22;

        // Subtle arched spine (chest pushed down into the wind, head up!)
        torsoPivot.rotation.x = 0.22;
        headPivot.rotation.x = 0.85 - divePitch * 0.5;
        headPivot.rotation.y = -tz * 0.25;

        // Wide X-spread arms with wind flutter & responsive banking dip
        leftArm.shoulderPivot.rotation.set(
          0.35 - sweepBack * 1.1 + flutter1 * 0.09 * speedFactor,
          0.18,
          -1.22 + sweepBack * 0.42 + tz * 0.22 + flutter2 * 0.07 * speedFactor
        );
        leftArm.elbowPivot.rotation.x = 0.82 + flutter2 * 0.14 * speedFactor;

        rightArm.shoulderPivot.rotation.set(
          0.35 - sweepBack * 1.1 - flutter1 * 0.09 * speedFactor,
          -0.18,
          1.22 - sweepBack * 0.42 + tz * 0.22 - flutter2 * 0.07 * speedFactor
        );
        rightArm.elbowPivot.rotation.x = 0.82 - flutter2 * 0.14 * speedFactor;

        // Spread skydiving legs with knees bent back catching air + boot flutter
        leftLeg.hipPivot.rotation.set(
          -0.18 + flutter2 * 0.06 * speedFactor,
          0,
          -0.36 - sweepBack * 0.12
        );
        leftLeg.kneePivot.rotation.x = -0.68 + flutter1 * 0.11 * speedFactor;
        leftLeg.anklePivot.rotation.x = -0.45;

        rightLeg.hipPivot.rotation.set(
          -0.18 - flutter2 * 0.06 * speedFactor,
          0,
          0.36 + sweepBack * 0.12
        );
        rightLeg.kneePivot.rotation.x = -0.68 - flutter1 * 0.11 * speedFactor;
        rightLeg.anklePivot.rotation.x = -0.45;

        nameplateSprite.position.set(0, 1.55, 0);
        break;
      }

      case 'chute': {
        // Upright harness dangle under the ram-air canopy, holding steering toggles!
        const sway = Math.sin(time * 2.2) * 0.04;
        const dangle = Math.sin(time * 3.1) * 0.06;

        bodyPivot.position.y = 0.86;
        bodyPivot.rotation.x = 0.08 + tx * 0.24;
        bodyPivot.rotation.z = tz * 0.36 + sway;

        torsoPivot.rotation.x = 0.05;
        headPivot.rotation.x = -0.14; // glancing down toward the pool!
        headPivot.rotation.y = -tz * 0.25;

        // Hands raised cleanly up to grab the left & right steering toggles
        const pullL = clamp(tz * 0.34, -0.12, 0.32);
        const pullR = clamp(-tz * 0.34, -0.12, 0.32);

        leftArm.shoulderPivot.rotation.set(1.95 - pullL, 0.0, -0.22);
        leftArm.elbowPivot.rotation.x = 1.15 + pullL * 0.55;

        rightArm.shoulderPivot.rotation.set(1.95 - pullR, 0.0, 0.22);
        rightArm.elbowPivot.rotation.x = 1.15 + pullR * 0.55;

        // Relaxed hanging legs, knees slightly bent & gently swaying in the breeze
        leftLeg.hipPivot.rotation.set(0.32 + dangle, 0, -0.09);
        leftLeg.kneePivot.rotation.x = -0.52 - dangle * 0.5;
        leftLeg.anklePivot.rotation.x = -0.35;

        rightLeg.hipPivot.rotation.set(0.24 - dangle, 0, 0.09);
        rightLeg.kneePivot.rotation.x = -0.44 + dangle * 0.5;
        rightLeg.anklePivot.rotation.x = -0.35;

        // Keep chutePivot aligned with shoulder sway
        chutePivot.position.set(0, 1.40, 0.06);
        nameplateSprite.position.set(0, 2.28, 0);
        break;
      }

      case 'splash': {
        // Joyful floating/bobbing victory celebration in the pool!
        const bob = Math.sin(time * 4.8);
        const pump = Math.sin(time * 9.6);

        bodyPivot.position.y = 0.62 + bob * 0.09;
        bodyPivot.rotation.x = 0.06;
        bodyPivot.rotation.z = Math.sin(time * 2.8) * 0.08;
        torsoPivot.rotation.y = Math.sin(time * 3.4) * 0.14;
        headPivot.rotation.x = 0.18 + Math.abs(bob) * 0.12;

        // Arms thrown high in a triumphant V, pumping with joy!
        leftArm.shoulderPivot.rotation.set(0.15, 0, -2.55 - pump * 0.18);
        leftArm.elbowPivot.rotation.x = 0.35 + Math.max(0, pump) * 0.35;

        rightArm.shoulderPivot.rotation.set(0.15, 0, 2.55 + pump * 0.18);
        rightArm.elbowPivot.rotation.x = 0.35 + Math.max(0, -pump) * 0.35;

        // Happy water-treading flutter kicks
        leftLeg.hipPivot.rotation.set(0.25 + pump * 0.28, 0, -0.14);
        leftLeg.kneePivot.rotation.x = -0.55 - pump * 0.22;
        rightLeg.hipPivot.rotation.set(0.25 - pump * 0.28, 0, 0.14);
        rightLeg.kneePivot.rotation.x = -0.55 + pump * 0.22;

        nameplateSprite.position.set(0, 2.08 + bob * 0.08, 0);
        break;
      }

      case 'cheer': {
        // Exuberant standing/jumping victory fist-pump cheer!
        const hop = Math.abs(Math.sin(time * 5.8));
        const pump = Math.sin(time * 11.6);

        bodyPivot.position.y = 0.88 + hop * 0.26;
        bodyPivot.rotation.z = Math.sin(time * 2.9) * 0.07;
        torsoPivot.rotation.x = 0.08 * hop;
        torsoPivot.rotation.y = Math.sin(time * 5.8) * 0.16;
        headPivot.rotation.x = 0.15 + hop * 0.12;

        // Both arms pumping overhead in celebration
        leftArm.shoulderPivot.rotation.set(0.22, 0, -2.62 - pump * 0.22);
        leftArm.elbowPivot.rotation.x = 0.42 + (1 - hop) * 0.45;

        rightArm.shoulderPivot.rotation.set(0.22, 0, 2.62 + pump * 0.22);
        rightArm.elbowPivot.rotation.x = 0.42 + (1 - hop) * 0.45;

        // Dynamic celebratory hop knees
        const kneeBend = -0.18 - (1 - hop) * 0.48;
        leftLeg.hipPivot.rotation.set(hop * 0.28, 0, -0.12);
        leftLeg.kneePivot.rotation.x = kneeBend;
        rightLeg.hipPivot.rotation.set(hop * 0.22, 0, 0.12);
        rightLeg.kneePivot.rotation.x = kneeBend;

        nameplateSprite.position.set(0, 2.24 + hop * 0.26, 0);
        break;
      }

      case 'splat': {
        // Hilarious flat face-down cartoon starfish sprawl on the pavement!
        const twitch = Math.pow(Math.max(0, Math.sin(time * 3.4)), 8) * Math.sin(time * 28.0);

        bodyPivot.position.set(0, 0.15, 0);
        bodyPivot.rotation.set(-Math.PI * 0.5, 0.28, 0.06);

        torsoPivot.rotation.set(0.05, -0.08, 0);
        headPivot.rotation.set(0.18, 1.05, 0.22); // cheek squished sideways against the ground!

        // Comically splayed asymmetrical starfish limbs
        leftArm.shoulderPivot.rotation.set(0.18, 0.15, -2.25);
        leftArm.elbowPivot.rotation.x = 0.65 + twitch * 0.35;

        rightArm.shoulderPivot.rotation.set(-0.12, -0.15, 1.35);
        rightArm.elbowPivot.rotation.x = 0.92;

        leftLeg.hipPivot.rotation.set(0.08, 0.25, -0.58);
        leftLeg.kneePivot.rotation.x = -0.25;
        leftLeg.anklePivot.rotation.x = -0.55;

        rightLeg.hipPivot.rotation.set(-0.06, -0.32, 0.48);
        rightLeg.kneePivot.rotation.x = -0.42 - twitch * 0.4; // funny twitching boot!
        rightLeg.anklePivot.rotation.x = -0.55;

        nameplateSprite.position.set(0, 0.95, 0);
        break;
      }

      case 'idle':
      default: {
        // Relaxed athletic ready stance with breathing & subtle head glance
        const breath = Math.sin(time * 2.2);
        const glance = Math.sin(time * 0.72) * 0.24;

        bodyPivot.position.y = 0.895 + breath * 0.008;
        bodyPivot.rotation.z = Math.sin(time * 1.1) * 0.015;

        torsoPivot.rotation.x = -0.02 + breath * 0.018;
        headPivot.rotation.y = glance;
        headPivot.rotation.x = Math.sin(time * 1.1) * 0.04;

        // Confident slight wide athletic stance
        leftLeg.hipPivot.rotation.set(0.03, 0.06, -0.055);
        leftLeg.kneePivot.rotation.x = -0.08;
        leftLeg.anklePivot.rotation.x = 0.05;

        rightLeg.hipPivot.rotation.set(-0.04, -0.08, 0.055);
        rightLeg.kneePivot.rotation.x = -0.07;
        rightLeg.anklePivot.rotation.x = 0.06;

        // Relaxed arms with subtle breathing sway
        leftArm.shoulderPivot.rotation.set(0.04 + breath * 0.02, 0, -0.14 - breath * 0.02);
        leftArm.elbowPivot.rotation.x = 0.28 + breath * 0.03;

        rightArm.shoulderPivot.rotation.set(-0.03 + breath * 0.02, 0, 0.14 + breath * 0.02);
        rightArm.elbowPivot.rotation.x = 0.30 + breath * 0.03;
        break;
      }
    }

    // Keep chute lines/sway in sync if chute is deployed
    if (chuteOpen) {
      applyChuteTransform();
    }
  }

  function setChute(open, progress = 1) {
    chuteOpen = Boolean(open);
    chuteProgress = chuteOpen ? clamp(Number.isFinite(progress) ? progress : 1, 0, 1) : 0;
    applyChuteTransform();
  }

  function setName(newName) {
    const nextTex = createNameplateTexture(newName, baseHex);
    const oldTex = nameplateTex;
    nameplateTex = nextTex;
    nameplateMat.map = nextTex;
    nameplateMat.needsUpdate = true;

    const oldIdx = textures.indexOf(oldTex);
    if (oldIdx !== -1) textures.splice(oldIdx, 1);
    textures.push(nextTex);
    if (oldTex) oldTex.dispose();
  }

  function dispose() {
    if (root.parent) {
      root.parent.remove(root);
    }
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
    for (let i = 0; i < textures.length; i++) {
      textures[i].dispose();
    }
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
  }

  // Initialize default resting pose so character stands cleanly at y = 0 immediately
  setPose('idle', 0, 0, 0, 0);

  return {
    root,
    setPose,
    setChute,
    setName,
    dispose,
  };
}
