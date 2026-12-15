import * as THREE from './vendor/three.module.js';

// ============================================================================
// SKY DIVE: POOL DROP — World Builder (Visual Design Lead)
// Modern 2027 Golden-Hour Urban Skyscraper + Luxury Plaza Swimming Pool
// ============================================================================

function hashSeed(seed) {
  if (seed === undefined || seed === null) return 0x9e3779b9;
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) || 1337;
}

function createPRNG(seed) {
  let state = hashSeed(seed);
  function rand() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    rand,
    range(min, max) {
      return min + (max - min) * rand();
    },
    int(min, max) {
      return Math.floor(min + (max - min + 1) * rand());
    },
    pick(arr) {
      return arr[Math.floor(rand() * arr.length)];
    },
  };
}

// ============================================================================
// Procedural High-DPI Textures (CanvasTexture — zero external assets)
// ============================================================================

function makeEnvTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#142a5a');
  grad.addColorStop(0.28, '#366cb0');
  grad.addColorStop(0.45, '#e89660');
  grad.addColorStop(0.51, '#ffe0a8');
  grad.addColorStop(0.57, '#87605a');
  grad.addColorStop(1.0, '#232836');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Bright golden sun lobe for realistic glass specular highlights
  const sunGrad = ctx.createRadialGradient(340, 108, 2, 340, 108, 72);
  sunGrad.addColorStop(0.0, 'rgba(255,252,235,1.0)');
  sunGrad.addColorStop(0.25, 'rgba(255,220,150,0.85)');
  sunGrad.addColorStop(0.6, 'rgba(255,155,85,0.28)');
  sunGrad.addColorStop(1.0, 'rgba(255,155,85,0.0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeCurtainWallTextures(palette, prng) {
  const w = 512;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const c = colorCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const e = emCanvas.getContext('2d');

  // Base curtain wall glass tone
  c.fillStyle = palette.glassBase;
  c.fillRect(0, 0, w, h);

  e.fillStyle = '#000000';
  e.fillRect(0, 0, w, h);

  const cols = palette.cols || 8;
  const rows = palette.rows || 24;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const floorLitBias = prng.rand();
    for (let col = 0; col < cols; col++) {
      const x = col * cellW;
      const y = r * cellH;
      const padX = 3;
      const padY = 4;
      const rw = cellW - padX * 2;
      const rh = cellH - padY * 2;

      // Subtle glass tint variation per pane
      const v = prng.rand();
      const grad = c.createLinearGradient(x, y, x + rw, y + rh);
      grad.addColorStop(0, v > 0.5 ? palette.paneLight : palette.paneMid);
      grad.addColorStop(1, palette.paneDark);
      c.fillStyle = grad;
      c.fillRect(x + padX, y + padY, rw, rh);

      // Horizontal ceiling/blind depth line inside window
      c.fillStyle = 'rgba(10, 18, 30, 0.32)';
      c.fillRect(x + padX, y + padY, rw, rh * 0.28);

      // Lit office windows (warm golden / crisp cool white / subtle cyan)
      const litChance = palette.litChance * (0.45 + floorLitBias * 0.9);
      if (prng.rand() < litChance) {
        const pick = prng.rand();
        let winColor;
        let emColor;
        if (pick < 0.62) {
          winColor = '#ffd59a';
          emColor = '#ffbe73';
        } else if (pick < 0.88) {
          winColor = '#d8f1ff';
          emColor = '#9ad8ff';
        } else {
          winColor = '#84fff5';
          emColor = '#3ce8dc';
        }
        c.fillStyle = winColor;
        c.globalAlpha = 0.58 + prng.rand() * 0.32;
        c.fillRect(x + padX + 2, y + padY + rh * 0.22, rw - 4, rh * 0.72);
        c.globalAlpha = 1.0;

        e.fillStyle = emColor;
        e.globalAlpha = 0.48 + prng.rand() * 0.45;
        e.fillRect(x + padX + 2, y + padY + rh * 0.24, rw - 4, rh * 0.68);
        e.globalAlpha = 1.0;
      }

      // Specular diagonal glass sheen on select panes
      if (prng.rand() < 0.25) {
        c.fillStyle = 'rgba(255, 232, 200, 0.12)';
        c.beginPath();
        c.moveTo(x + padX, y + padY + rh * 0.6);
        c.lineTo(x + padX + rw * 0.7, y + padY);
        c.lineTo(x + padX + rw, y + padY);
        c.lineTo(x + padX + rw * 0.3, y + padY + rh);
        c.lineTo(x + padX, y + padY + rh);
        c.closePath();
        c.fill();
      }
    }

    // Floor slab spandrel band
    c.fillStyle = palette.spandrel;
    c.fillRect(0, r * cellH, w, 5);
  }

  // Crisp metallic mullions
  c.fillStyle = palette.mullion;
  for (let col = 0; col <= cols; col++) {
    c.fillRect(col * cellW - 2, 0, 4, h);
  }
  for (let r = 0; r <= rows; r++) {
    c.fillRect(0, r * cellH - 1.5, w, 3);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

function makeRoofDeckTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Modern architectural dark-slate composite roof deck
  ctx.fillStyle = '#313946';
  ctx.fillRect(0, 0, size, size);

  // Subtle tile/panel grid
  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const shade = 46 + (((x * 17 + y * 31) % 13) - 6);
      ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 18})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }

  // Crisp expansion joints
  ctx.strokeStyle = 'rgba(18, 22, 30, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Subtle safety border inset line
  ctx.strokeStyle = 'rgba(0, 232, 255, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeHelipadTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Dark slate circular landing pad base
  ctx.fillStyle = 'rgba(26, 33, 45, 0.92)';
  ctx.beginPath();
  ctx.arc(cx, cy, 240, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed cyan accent ring
  ctx.save();
  ctx.strokeStyle = '#00e8ff';
  ctx.lineWidth = 6;
  ctx.setLineDash([20, 14]);
  ctx.beginPath();
  ctx.arc(cx, cy, 226, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Bold aviation yellow-gold circle
  ctx.strokeStyle = '#ffcb47';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, 190, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp white inner ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 166, 0, Math.PI * 2);
  ctx.stroke();

  // Iconic bold 'H'
  ctx.fillStyle = '#f6f9fc';
  ctx.fillRect(cx - 86, cy - 105, 36, 210);
  ctx.fillRect(cx + 50, cy - 105, 36, 210);
  ctx.fillRect(cx - 56, cy - 18, 112, 36);

  // Subtle gold trim on crossbar
  ctx.fillStyle = '#ffcb47';
  ctx.fillRect(cx - 50, cy - 4, 100, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeLaunchRunwayTexture() {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Sleek dark carbon deck
  ctx.fillStyle = '#18202c';
  ctx.fillRect(0, 0, w, h);

  // Carbon weave diagonal micro-stripes
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 2;
  for (let i = -h; i < w + h; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h * 0.5, h);
    ctx.stroke();
  }

  // Side neon guide rails
  ctx.fillStyle = '#00f0ff';
  ctx.fillRect(10, 0, 8, h);
  ctx.fillRect(w - 18, 0, 8, h);

  // Forward launch chevrons pointing toward +V (edge of platform)
  for (let i = 0; i < 5; i++) {
    const cy = 75 + i * 92;
    const isFront = i >= 3;
    ctx.strokeStyle = isFront ? '#ffd15c' : '#00f0ff';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.22, cy - 28);
    ctx.lineTo(w * 0.5, cy + 20);
    ctx.lineTo(w * 0.78, cy - 28);
    ctx.stroke();
  }

  // Edge warning stripe at jump brink
  ctx.fillStyle = '#ffd15c';
  for (let x = 22; x < w - 22; x += 26) {
    ctx.fillRect(x, h - 18, 15, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeMosaicTileTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Grout background
  ctx.fillStyle = '#d7f7fb';
  ctx.fillRect(0, 0, size, size);

  const tiles = 24;
  const step = size / tiles;
  const palette = ['#08a4c7', '#13b9d6', '#0d8fb5', '#27cce2', '#0698bc', '#3fd9eb'];

  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const idx = (x * 7 + y * 13 + ((x * y) % 5)) % palette.length;
      ctx.fillStyle = palette[idx];
      ctx.fillRect(x * step + 1.5, y * step + 1.5, step - 3, step - 3);

      // Tiny glossy specular edge on each mosaic tile
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeGroundTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm modern city asphalt / urban block grid
  ctx.fillStyle = '#373d47';
  ctx.fillRect(0, 0, size, size);

  // Sidewalk blocks
  ctx.fillStyle = '#535b66';
  ctx.fillRect(36, 36, size - 72, size - 72);

  // Inner courtyard stone tone
  ctx.fillStyle = '#606873';
  ctx.fillRect(54, 54, size - 108, size - 108);

  // Road lane dashes around perimeter
  ctx.strokeStyle = 'rgba(255, 224, 155, 0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 18]);
  ctx.strokeRect(18, 18, size - 36, size - 36);
  ctx.setLineDash([]);

  // Fine pavement joints
  ctx.strokeStyle = 'rgba(28, 32, 38, 0.25)';
  ctx.lineWidth = 1.5;
  for (let i = 64; i < size - 64; i += 48) {
    ctx.beginPath();
    ctx.moveTo(54, i);
    ctx.lineTo(size - 54, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 54);
    ctx.lineTo(i, size - 54);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makePlazaPaverTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Warm travertine / modern architectural plaza stone
  ctx.fillStyle = '#cfc6b8';
  ctx.fillRect(0, 0, size, size);

  const cells = 8;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const tone = 198 + (((x * 11 + y * 19) % 15) - 7);
      ctx.fillStyle = `rgb(${tone + 10}, ${tone + 2}, ${tone - 10})`;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }

  ctx.strokeStyle = 'rgba(110, 102, 92, 0.38)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeHvacGrilleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#6f7c8c';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#1d242e';
  for (let y = 18; y < size - 18; y += 14) {
    ctx.fillRect(18, y, size - 36, 7);
  }
  ctx.strokeStyle = '#9aa7b6';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Custom Shaders: Golden-Hour Sky Dome, Animated Caustic Water, Target Beacon
// ============================================================================

function createSkyDome(sunDir) {
  const geo = new THREE.SphereGeometry(920, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -0.25, 1.0);

        vec3 zenith = vec3(0.08, 0.17, 0.38);
        vec3 midSky = vec3(0.22, 0.44, 0.72);
        vec3 coral  = vec3(0.95, 0.56, 0.38);
        vec3 horiz  = vec3(1.00, 0.80, 0.56);
        vec3 nadir  = vec3(0.28, 0.24, 0.30);

        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.16, h);
          float t2 = smoothstep(0.10, 0.46, h);
          float t3 = smoothstep(0.36, 0.92, h);
          col = mix(horiz, coral, t1);
          col = mix(col, midSky, t2);
          col = mix(col, zenith, t3);
        } else {
          col = mix(horiz, nadir, smoothstep(0.0, -0.22, h));
        }

        // Solar atmospheric Mie scattering + glowing golden sun disc
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.58, 0.28) * pow(sunDot, 5.0) * 0.42;
        col += vec3(1.0, 0.84, 0.58) * pow(sunDot, 28.0) * 0.65;
        float disc = smoothstep(0.9980, 0.9993, sunDot);
        col += vec3(1.0, 0.97, 0.86) * disc * 2.2;

        // Subtle high-altitude golden cirrus wisps
        if (d.y > 0.05) {
          vec2 uv = d.xz / (d.y + 0.18) * 1.4 + vec2(uTime * 0.004, -uTime * 0.002);
          float n = noise(uv * 2.2) * 0.6 + noise(uv * 5.0) * 0.4;
          float wisp = smoothstep(0.56, 0.84, n) * smoothstep(0.05, 0.22, d.y) * smoothstep(0.85, 0.25, d.y);
          vec3 wispCol = mix(vec3(1.0, 0.84, 0.70), vec3(1.0, 0.95, 0.88), pow(sunDot, 2.0));
          col = mix(col, wispCol, wisp * 0.26);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  return { mesh, geo, mat };
}

function createWaterMaterial(sunDir) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSplashFlash: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.x * 2.8 + uTime * 2.6) * cos(p.y * 2.4 - uTime * 2.1);
        float w2 = sin((p.x + p.y) * 4.5 - uTime * 3.4) * 0.45;
        float h = (w1 + w2) * 0.028;
        p.z += h;
        vWave = h;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uSplashFlash;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      float causticPattern(vec2 uv, float t) {
        vec2 p = uv * 7.5;
        float c = 0.0;
        c += sin(p.x * 1.4 + t * 1.9 + cos(p.y * 1.7 - t * 1.3));
        c += sin(p.y * 1.8 - t * 1.6 + cos(p.x * 1.5 + t * 1.4));
        c += sin((p.x - p.y) * 1.6 + t * 2.2);
        c = abs(c) / 3.0;
        return pow(1.0 - clamp(c, 0.0, 1.0), 3.2);
      }

      void main() {
        float c1 = causticPattern(vUv, uTime);
        float c2 = causticPattern(vUv * 1.35 + vec2(0.4, -0.3), -uTime * 0.85);
        float caustics = clamp((c1 + c2) * 0.72, 0.0, 1.0);

        // Turquoise gradient: glowing aqua center -> deeper teal rim
        vec2 centered = (vUv - 0.5) * 2.0;
        float edge = clamp(max(abs(centered.x), abs(centered.y)), 0.0, 1.0);

        vec3 deepTeal   = vec3(0.01, 0.52, 0.68);
        vec3 brightAqua = vec3(0.05, 0.88, 0.94);
        vec3 foamCyan   = vec3(0.75, 0.99, 1.00);

        vec3 col = mix(brightAqua, deepTeal, smoothstep(0.35, 1.0, edge));
        col += vec3(0.42, 0.96, 1.0) * caustics * 0.68;

        // Crisp water rim foam line
        float rimFoam = smoothstep(0.87, 0.99, edge);
        col = mix(col, foamCyan, rimFoam * 0.58);

        // Sparkling golden-hour sun glints across ripples
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 normal = normalize(vec3(
          sin(vUv.x * 24.0 + uTime * 3.1) * 0.14,
          1.0,
          cos(vUv.y * 22.0 - uTime * 2.7) * 0.14
        ));
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 42.0);
        col += vec3(1.0, 0.94, 0.76) * spec * 1.25;

        // Fresnel sky glow
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
        col = mix(col, vec3(0.72, 0.95, 1.0), fresnel * 0.28);

        // Splash impact flash boost
        col += vec3(0.55, 1.0, 1.0) * uSplashFlash * 0.65;

        float alpha = mix(0.76, 0.90, rimFoam + caustics * 0.25);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createBeaconMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulse;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      void main() {
        // Soft edge fade so beam reads as ethereal light shaft, never hard geometry
        float facing = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
        float edgeSoft = pow(facing, 1.55);

        // Smooth fade at bottom & top
        float bottomFade = smoothstep(0.0, 0.05, vUv.y);
        float topFade = smoothstep(1.0, 0.35, vUv.y);

        // Gentle upward drifting energy shimmer rings
        float bands = 0.68 + 0.32 * sin(vUv.y * 34.0 - uTime * 3.8);
        float stripes = 0.85 + 0.15 * sin(vUv.x * 25.1327 + uTime * 1.2);

        vec3 cyanCol = vec3(0.04, 0.94, 1.0);
        vec3 goldCol = vec3(1.0, 0.84, 0.36);
        vec3 col = mix(cyanCol, goldCol, smoothstep(0.0, 0.28, 1.0 - vUv.y) * 0.35);

        float alpha = edgeSoft * bottomFade * topFade * bands * stripes * (0.28 + 0.10 * uPulse);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// ============================================================================
// Main Export: buildWorld(scene, renderer, seed)
// ============================================================================

export function buildWorld(scene, renderer, seed = 1337) {
  const prng = createPRNG(seed);

  // Track everything for crisp, leak-free dispose()
  const disposableGeos = [];
  const disposableMats = [];
  const disposableTexs = [];
  const trackGeo = (g) => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = (t) => {
    disposableTexs.push(t);
    return t;
  };

  // --- Renderer & Atmosphere Setup ---
  let envRT = null;
  const prevFog = scene.fog;
  const prevBackground = scene.background;
  const prevEnv = scene.environment;

  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = trackTex(makeEnvTexture());
      envRT = pmrem.fromEquirectangular(envTex);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch (_) {
      // Fallback gracefully if headless / mock renderer
    }
  }

  scene.fog = new THREE.FogExp2(0xe6a77e, 0.00142);

  const group = new THREE.Group();
  group.name = 'PoolDropWorld';
  scene.add(group);

  const fxGroup = new THREE.Group();
  fxGroup.name = 'PoolDropFX';
  scene.add(fxGroup);

  // --- Deterministic Layout: Cardinal Jump Edge & Pool Placement ---
  const roofY = 120;
  const groundY = 0;

  const cardinals = [
    { x: 0, z: 1 },
    { x: 0, z: -1 },
    { x: 1, z: 0 },
    { x: -1, z: 0 },
  ];
  const edgeDir = cardinals[prng.int(0, 3)];
  const nx = edgeDir.x;
  const nz = edgeDir.z;
  // Matches roofGroup.rotation.y = Math.atan2(nx, nz):
  // local +Z -> (nx, 0, nz), local +X -> (nz, 0, -nx)
  const tx = nz;
  const tz = -nx;
  const roofRotY = Math.atan2(nx, nz);

  // Pool position: 29–46m horizontally from tower center (within 28–48m spec),
  // slightly angled left/right within ±14° so it's always directly ahead of the open jump edge
  const poolDist = prng.range(30.0, 45.5);
  const poolOffsetAngle = prng.range(-0.24, 0.24);
  const poolDirX = nx * Math.cos(poolOffsetAngle) + tx * Math.sin(poolOffsetAngle);
  const poolDirZ = nz * Math.cos(poolOffsetAngle) + tz * Math.sin(poolOffsetAngle);

  const pool = {
    x: Number((poolDirX * poolDist).toFixed(3)),
    z: Number((poolDirZ * poolDist).toFixed(3)),
    w: 6.2,
    d: 4.4,
    waterY: 0.6,
  };

  // Helper: convert local rooftop coords (lat = local X, along = local Z) to world XZ
  function roofLocalToWorld(lat, along) {
    return {
      x: along * nx + lat * tx,
      z: along * nz + lat * tz,
    };
  }

  function roofBoxToCollider(latMin, latMax, minY, maxY, alongMin, alongMax) {
    const p1 = roofLocalToWorld(latMin, alongMin);
    const p2 = roofLocalToWorld(latMax, alongMax);
    return {
      minX: Math.min(p1.x, p2.x),
      maxX: Math.max(p1.x, p2.x),
      minY,
      maxY,
      minZ: Math.min(p1.z, p2.z),
      maxZ: Math.max(p1.z, p2.z),
    };
  }

  // Walkable roof footprint:
  // Main roof is [-11, 11] across lat, [-11, 11] on back/sides, and cantilevered jump terrace extends to +12.4 along edgeDir!
  const roofBoundsBox = roofBoxToCollider(-11.0, 11.0, roofY, roofY, -11.0, 12.4);
  const roofBounds = {
    minX: roofBoundsBox.minX,
    maxX: roofBoundsBox.maxX,
    minZ: roofBoundsBox.minZ,
    maxZ: roofBoundsBox.maxZ,
  };

  // 4 spawn points standing safely well back from the open jump edge, facing the pool/jump edge
  // yaw = Math.atan2(-edgeDir.x, -edgeDir.z) so local -Z faces edgeDir!
  const spawnYaw = Math.atan2(-edgeDir.x, -edgeDir.z);
  const spawnLocalSlots = [
    { lat: -4.2, along: -4.6 },
    { lat: -1.4, along: -3.8 },
    { lat: 1.4, along: -3.8 },
    { lat: 4.2, along: -4.6 },
  ];
  const spawnPoints = spawnLocalSlots.map((slot) => {
    const wp = roofLocalToWorld(slot.lat, slot.along);
    return {
      x: Number(wp.x.toFixed(3)),
      z: Number(wp.z.toFixed(3)),
      yaw: spawnYaw,
    };
  });

  const colliders = [];

  // --- Lighting & Sky ---
  // Golden-hour sun placed at a flattering cross-angle relative to the jump corridor
  const sunAzimuth = roofRotY + 0.85;
  const sunElevation = 0.50; // ~29 degrees golden hour
  const sunDir = new THREE.Vector3(
    Math.sin(sunAzimuth) * Math.cos(sunElevation),
    Math.sin(sunElevation),
    Math.cos(sunAzimuth) * Math.cos(sunElevation)
  ).normalize();

  const sky = createSkyDome(sunDir);
  trackGeo(sky.geo);
  trackMat(sky.mat);
  group.add(sky.mesh);

  const hemiLight = new THREE.HemisphereLight(0x88b6f2, 0xd88c60, 0.95);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.55);
  sunLight.position.copy(sunDir).multiplyScalar(220);
  sunLight.target.position.set(pool.x * 0.4, 30, pool.z * 0.4);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 480;
  const shadowSpan = 105;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.04;
  group.add(sunLight);
  group.add(sunLight.target);

  const rimFillLight = new THREE.DirectionalLight(0x7fb4ff, 0.48);
  rimFillLight.position.copy(sunDir).multiplyScalar(-150).setY(85);
  group.add(rimFillLight);

  // ============================================================================
  // HERO GLASS-CURTAIN SKYSCRAPER (y = 0 .. 120)
  // ============================================================================

  const heroGroup = new THREE.Group();
  heroGroup.rotation.y = roofRotY;
  group.add(heroGroup);

  const heroWallTex = makeCurtainWallTextures(
    {
      glassBase: '#182b45',
      paneLight: '#2c517a',
      paneMid: '#203d61',
      paneDark: '#13243b',
      spandrel: '#101824',
      mullion: '#2e3c4e',
      cols: 8,
      rows: 24,
      litChance: 0.34,
    },
    prng
  );
  trackTex(heroWallTex.map);
  trackTex(heroWallTex.emissiveMap);
  heroWallTex.map.repeat.set(2, 5);
  heroWallTex.emissiveMap.repeat.set(2, 5);

  const heroGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: heroWallTex.map,
      emissiveMap: heroWallTex.emissiveMap,
      emissive: new THREE.Color(0xfff0d4),
      emissiveIntensity: 0.72,
      metalness: 0.68,
      roughness: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    })
  );

  const darkTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x222936,
      metalness: 0.82,
      roughness: 0.28,
    })
  );

  const brushedSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8997a8,
      metalness: 0.78,
      roughness: 0.26,
    })
  );

  const neonCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f2ff,
      emissive: new THREE.Color(0x00eeff),
      emissiveIntensity: 2.3,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const neonGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd25a,
      emissive: new THREE.Color(0xffbe38),
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  // Main tower shaft (21m x 21m, y = 0 .. 119.3)
  const towerShaftGeo = trackGeo(new THREE.BoxGeometry(21, 119.3, 21));
  const towerShaft = new THREE.Mesh(towerShaftGeo, heroGlassMat);
  towerShaft.position.y = 119.3 / 2;
  towerShaft.castShadow = true;
  towerShaft.receiveShadow = true;
  heroGroup.add(towerShaft);

  // Tower shaft collider (stops 1m below roofY so it never interferes with rooftop movement)
  colliders.push(roofBoxToCollider(-10.5, 10.5, 0, roofY - 1.0, -10.5, 10.5));

  // Architectural corner titanium pilasters & vertical cyan LED altitude ribs
  const pilasterGeo = trackGeo(new THREE.BoxGeometry(1.1, 119.8, 1.1));
  const ledRibGeo = trackGeo(new THREE.BoxGeometry(0.18, 118.0, 0.18));
  const cornerOffsets = [
    [-10.4, -10.4],
    [10.4, -10.4],
    [-10.4, 10.4],
    [10.4, 10.4],
  ];
  for (const [cx, cz] of cornerOffsets) {
    const pil = new THREE.Mesh(pilasterGeo, darkTitaniumMat);
    pil.position.set(cx, 59.9, cz);
    pil.castShadow = true;
    heroGroup.add(pil);

    const rib = new THREE.Mesh(ledRibGeo, neonCyanMat);
    rib.position.set(cx + Math.sign(cx) * 0.56, 60.0, cz + Math.sign(cz) * 0.56);
    heroGroup.add(rib);
  }

  // Horizontal mechanical louver bands every 30m (visual altitude reference while falling!)
  const bandGeo = trackGeo(new THREE.BoxGeometry(21.65, 2.2, 21.65));
  for (const by of [30, 60, 90]) {
    const band = new THREE.Mesh(bandGeo, darkTitaniumMat);
    band.position.y = by;
    band.castShadow = true;
    band.receiveShadow = true;
    heroGroup.add(band);
  }

  // Double-height glowing glass lobby podium at ground level
  const lobbyGeo = trackGeo(new THREE.BoxGeometry(22.6, 8.2, 22.6));
  const lobbyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffe4be,
      emissive: new THREE.Color(0xffb868),
      emissiveIntensity: 0.45,
      metalness: 0.25,
      roughness: 0.15,
      transparent: true,
      opacity: 0.88,
    })
  );
  const lobby = new THREE.Mesh(lobbyGeo, lobbyMat);
  lobby.position.y = 4.1;
  heroGroup.add(lobby);

  const canopyGeo = trackGeo(new THREE.BoxGeometry(11.0, 0.45, 4.2));
  const canopy = new THREE.Mesh(canopyGeo, darkTitaniumMat);
  canopy.position.set(0, 5.8, 12.6);
  canopy.castShadow = true;
  heroGroup.add(canopy);

  // ============================================================================
  // ROOFTOP DECK, CANTILEVERED JUMP PLATFORM, HELIPAD, PROPS (y = 120)
  // ============================================================================

  const roofDeckTex = trackTex(makeRoofDeckTexture());
  const roofDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roofDeckTex,
      roughness: 0.72,
      metalness: 0.16,
    })
  );

  // Main roof structural slab: [-11, 11] x [-11, 11], top surface at exact y = 120.0
  const roofSlabGeo = trackGeo(new THREE.BoxGeometry(22.0, 0.8, 22.0));
  const roofSlab = new THREE.Mesh(roofSlabGeo, roofDeckMat);
  roofSlab.position.set(0, roofY - 0.4, 0);
  roofSlab.receiveShadow = true;
  roofSlab.castShadow = true;
  heroGroup.add(roofSlab);

  // Cantilevered Sky-Deck Extension on the open +Z jump edge (z = 11.0 .. 12.4, top flush at y = 120.0)
  const cantSlabGeo = trackGeo(new THREE.BoxGeometry(22.0, 0.46, 1.45));
  const cantSlab = new THREE.Mesh(cantSlabGeo, darkTitaniumMat);
  cantSlab.position.set(0, roofY - 0.23, 11.7);
  cantSlab.castShadow = true;
  cantSlab.receiveShadow = true;
  heroGroup.add(cantSlab);

  // Translucent smoked sky-glass viewing panels built into the cantilevered lip
  const skyGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x62d6ff,
      metalness: 0.18,
      roughness: 0.08,
      transparent: true,
      opacity: 0.48,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  const cantGlassGeo = trackGeo(new THREE.BoxGeometry(6.8, 0.08, 1.15));
  for (const gx of [-6.8, 6.8]) {
    const gPanel = new THREE.Mesh(cantGlassGeo, skyGlassMat);
    gPanel.position.set(gx, roofY - 0.03, 11.68);
    heroGroup.add(gPanel);
  }

  // Sleek cantilevered diving launch runway leading right off the open jump brink
  const runwayTex = trackTex(makeLaunchRunwayTexture());
  const runwayMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: runwayTex,
      emissiveMap: runwayTex,
      emissive: new THREE.Color(0x99f2ff),
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.3,
    })
  );
  const runwayGeo = trackGeo(new THREE.BoxGeometry(5.2, 0.06, 7.6));
  const runway = new THREE.Mesh(runwayGeo, runwayMat);
  runway.position.set(0, roofY + 0.015, 8.6);
  runway.receiveShadow = true;
  heroGroup.add(runway);

  // 4 dramatic diagonal steel cantilever struts underneath the jump deck
  const strutGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.42, 4.9));
  for (const sx of [-8.8, -3.1, 3.1, 8.8]) {
    const strut = new THREE.Mesh(strutGeo, brushedSteelMat);
    strut.position.set(sx, roofY - 2.1, 11.15);
    strut.rotation.x = -1.14;
    strut.castShadow = true;
    heroGroup.add(strut);
  }

  // Crisp glowing neon cyan edge strip along the cantilevered jump brink
  const jumpNeonGeo = trackGeo(new THREE.BoxGeometry(22.1, 0.14, 0.14));
  const jumpNeon = new THREE.Mesh(jumpNeonGeo, neonCyanMat);
  jumpNeon.position.set(0, roofY - 0.04, 12.42);
  heroGroup.add(jumpNeon);

  // Under-lip gold accent glow bar beneath cantilever
  const underGlowGeo = trackGeo(new THREE.BoxGeometry(19.6, 0.12, 0.12));
  const underGlow = new THREE.Mesh(underGlowGeo, neonGoldMat);
  underGlow.position.set(0, roofY - 0.46, 12.25);
  heroGroup.add(underGlow);

  // --- 3 Enclosed Roof Parapet Walls (LEAVE +Z JUMP EDGE COMPLETELY OPEN!) ---
  const parapetGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x8ad8f5,
      metalness: 0.18,
      roughness: 0.1,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0,
    })
  );

  // Back parapet (-Z)
  const backBaseGeo = trackGeo(new THREE.BoxGeometry(22.0, 0.55, 0.55));
  const backBase = new THREE.Mesh(backBaseGeo, darkTitaniumMat);
  backBase.position.set(0, roofY + 0.275, -10.725);
  backBase.castShadow = true;
  backBase.receiveShadow = true;
  heroGroup.add(backBase);

  const backGlassGeo = trackGeo(new THREE.BoxGeometry(21.4, 0.68, 0.12));
  const backGlass = new THREE.Mesh(backGlassGeo, parapetGlassMat);
  backGlass.position.set(0, roofY + 0.88, -10.725);
  heroGroup.add(backGlass);

  const backNeonGeo = trackGeo(new THREE.BoxGeometry(21.9, 0.08, 0.16));
  const backNeon = new THREE.Mesh(backNeonGeo, neonCyanMat);
  backNeon.position.set(0, roofY + 1.24, -10.725);
  heroGroup.add(backNeon);

  colliders.push(roofBoxToCollider(-11.0, 11.0, roofY, roofY + 1.3, -11.0, -10.42));

  // Left (-X) & Right (+X) side parapets (stop at z = 10.2 so jump edge stays wide open)
  const sideBaseGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.55, 21.2));
  const sideGlassGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.68, 20.8));
  const sideNeonGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.08, 21.1));

  for (const sideSign of [-1, 1]) {
    const px = sideSign * 10.725;
    const sBase = new THREE.Mesh(sideBaseGeo, darkTitaniumMat);
    sBase.position.set(px, roofY + 0.275, -0.4);
    sBase.castShadow = true;
    sBase.receiveShadow = true;
    heroGroup.add(sBase);

    const sGlass = new THREE.Mesh(sideGlassGeo, parapetGlassMat);
    sGlass.position.set(px, roofY + 0.88, -0.4);
    heroGroup.add(sGlass);

    const sNeon = new THREE.Mesh(sideNeonGeo, neonCyanMat);
    sNeon.position.set(px, roofY + 1.24, -0.4);
    heroGroup.add(sNeon);

    if (sideSign < 0) {
      colliders.push(roofBoxToCollider(-11.0, -10.42, roofY, roofY + 1.3, -11.0, 10.2));
    } else {
      colliders.push(roofBoxToCollider(10.42, 11.0, roofY, roofY + 1.3, -11.0, 10.2));
    }
  }

  // --- Helipad 'H' Decal (flush on center roof, no collider obstruction) ---
  const helipadTex = trackTex(makeHelipadTexture());
  const helipadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: helipadTex,
      transparent: true,
      roughness: 0.62,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const helipadGeo = trackGeo(new THREE.PlaneGeometry(8.6, 8.6));
  const helipad = new THREE.Mesh(helipadGeo, helipadMat);
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.set(0, roofY + 0.02, -0.6);
  helipad.receiveShadow = true;
  heroGroup.add(helipad);

  // Flush helipad perimeter amber/green LED pucks
  const puckGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.07, 10));
  const puckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3cff9a,
      emissive: new THREE.Color(0x18ff80),
      emissiveIntensity: 2.2,
    })
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const puck = new THREE.Mesh(puckGeo, puckMat);
    puck.position.set(Math.cos(a) * 4.55, roofY + 0.035, -0.6 + Math.sin(a) * 4.55);
    heroGroup.add(puck);
  }

  // --- Rooftop Props (Back corners only — keeping spawn grid & runway 100% clear) ---
  const hvacGrilleTex = trackTex(makeHvacGrilleTexture());
  const hvacMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7e8c9c,
      map: hvacGrilleTex,
      roughness: 0.45,
      metalness: 0.55,
    })
  );
  const fanBlades = [];
  const fanGeo = trackGeo(new THREE.BoxGeometry(1.05, 0.05, 0.18));

  function addHvacUnit(lat, along) {
    const u = new THREE.Group();
    u.position.set(lat, roofY, along);

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.45, 2.0)), hvacMat);
    body.position.y = 0.725;
    body.castShadow = true;
    body.receiveShadow = true;
    u.add(body);

    // Dual rooftop exhaust shrouds + spinning fans
    for (const fx of [-0.62, 0.62]) {
      const shroud = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.56, 0.6, 0.28, 16)),
        darkTitaniumMat
      );
      shroud.position.set(fx, 1.56, 0);
      u.add(shroud);

      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(fx, 1.58, 0);
      const b1 = new THREE.Mesh(fanGeo, brushedSteelMat);
      const b2 = new THREE.Mesh(fanGeo, brushedSteelMat);
      b2.rotation.y = Math.PI / 2;
      bladeGroup.add(b1, b2);
      u.add(bladeGroup);
      fanBlades.push(bladeGroup);
    }

    heroGroup.add(u);
    colliders.push(
      roofBoxToCollider(lat - 1.35, lat + 1.35, roofY, roofY + 1.75, along - 1.05, along + 1.05)
    );
  }

  addHvacUnit(-7.6, -7.8);
  addHvacUnit(-4.2, -8.2);

  // Sleek Rooftop Access Bulkhead / Penthouse (back-right corner)
  const bulkhead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.8, 2.7, 3.2)),
    darkTitaniumMat
  );
  bulkhead.position.set(7.4, roofY + 1.35, -7.8);
  bulkhead.castShadow = true;
  bulkhead.receiveShadow = true;
  heroGroup.add(bulkhead);

  const bulkheadTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.0, 0.14, 3.4)),
    neonCyanMat
  );
  bulkheadTrim.position.set(7.4, roofY + 2.72, -7.8);
  heroGroup.add(bulkheadTrim);

  // Warm illuminated rooftop door frame on front of bulkhead
  const doorGlow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.15, 2.05)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe0ad,
        emissive: new THREE.Color(0xffb55a),
        emissiveIntensity: 0.9,
      })
    )
  );
  doorGlow.position.set(7.4, roofY + 1.05, -6.18);
  heroGroup.add(doorGlow);

  colliders.push(roofBoxToCollider(5.45, 9.35, roofY, roofY + 2.8, -9.45, -6.15));

  // Communication Mast + Blinking Red Aviation Beacon (back-left corner)
  const mastGroup = new THREE.Group();
  mastGroup.position.set(-8.6, roofY, -8.8);
  heroGroup.add(mastGroup);

  const mastBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.4, 0.9, 1.4)),
    darkTitaniumMat
  );
  mastBase.position.y = 0.45;
  mastBase.castShadow = true;
  mastGroup.add(mastBase);

  const mastLower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 9.5, 8)),
    brushedSteelMat
  );
  mastLower.position.y = 5.2;
  mastLower.castShadow = true;
  mastGroup.add(mastLower);

  const mastUpper = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.16, 6.2, 8)),
    brushedSteelMat
  );
  mastUpper.position.y = 12.9;
  mastGroup.add(mastUpper);

  // Crossbar antenna arms + microwave dish
  const crossArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 0.08, 0.08)),
    brushedSteelMat
  );
  crossArm.position.y = 10.6;
  mastGroup.add(crossArm);

  const dish = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.62, 0.16, 0.25, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.35, metalness: 0.2 }))
  );
  dish.rotation.x = Math.PI / 2;
  dish.position.set(0.4, 7.6, 0.35);
  mastGroup.add(dish);

  const redBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: new THREE.Color(0xff1428),
      emissiveIntensity: 3.5,
    })
  );
  const mastBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 12, 12)), redBeaconMat);
  mastBeacon.position.y = 16.15;
  mastGroup.add(mastBeacon);

  const mastHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2a3c,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const mastHalo = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.85, 12, 12)), mastHaloMat);
  mastHalo.position.y = 16.15;
  mastGroup.add(mastHalo);

  colliders.push(roofBoxToCollider(-9.35, -7.85, roofY, roofY + 16.0, -9.55, -8.05));

  // Animated Fluttering Rooftop Wind Flags (at front-left & front-right corners, outside runway)
  const flagMeshes = [];
  const flagGeo = trackGeo(new THREE.PlaneGeometry(1.65, 0.72, 10, 2));
  flagGeo.translate(0.825, 0, 0);
  const flagMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a3c,
      emissive: new THREE.Color(0xff3818),
      emissiveIntensity: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.55,
    })
  );

  for (const sideSign of [-1, 1]) {
    const pole = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 3.6, 8)),
      brushedSteelMat
    );
    pole.position.set(sideSign * 10.2, roofY + 1.8, 9.7);
    heroGroup.add(pole);

    const fGeo = flagGeo.clone();
    disposableGeos.push(fGeo);
    const flag = new THREE.Mesh(fGeo, flagMat);
    flag.position.set(sideSign * 10.2, roofY + 3.15, 9.7);
    flag.rotation.y = sideSign > 0 ? 0.35 : -0.35;
    heroGroup.add(flag);
    flagMeshes.push({ mesh: flag, basePos: fGeo.attributes.position.array.slice() });
  }

  // ============================================================================
  // GROUND PLANE & MODERN ARCHITECTURAL PLAZA
  // ============================================================================

  const groundTex = trackTex(makeGroundTexture());
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const groundMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1100, 1100)), groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = groundY;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Luxury Travertine Plaza circling the pool (radius 16.5m) + walkway back to tower
  const plazaTex = trackTex(makePlazaPaverTexture());
  const plazaMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const poolPlazaDisc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(16.2, 16.6, 0.14, 48)),
    plazaMat
  );
  poolPlazaDisc.position.set(pool.x, 0.04, pool.z);
  poolPlazaDisc.receiveShadow = true;
  group.add(poolPlazaDisc);

  // Connecting architectural promenade between hero tower and pool plaza
  const promenadeLen = poolDist;
  const promenade = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(14.0, 0.12, promenadeLen)),
    plazaMat
  );
  promenade.position.set(pool.x * 0.5, 0.03, pool.z * 0.5);
  promenade.rotation.y = Math.atan2(pool.x, pool.z);
  promenade.receiveShadow = true;
  group.add(promenade);

  // Glowing cyan promenade curb lines leading the eye from tower to pool
  const curbLineGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.08, promenadeLen - 16));
  for (const offset of [-6.8, 6.8]) {
    const curb = new THREE.Mesh(curbLineGeo, neonCyanMat);
    const angle = Math.atan2(pool.x, pool.z);
    const perpX = Math.cos(angle) * offset;
    const perpZ = -Math.sin(angle) * offset;
    curb.position.set(pool.x * 0.5 + perpX, 0.11, pool.z * 0.5 + perpZ);
    curb.rotation.y = angle;
    group.add(curb);
  }

  // ============================================================================
  // SMALL LUXURY SWIMMING POOL (Axis-aligned w=6.2, d=4.4, waterY=0.6)
  // ============================================================================

  const poolGroup = new THREE.Group();
  poolGroup.position.set(pool.x, 0, pool.z);
  group.add(poolGroup);

  const copingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xefeae1,
      roughness: 0.36,
      metalness: 0.08,
    })
  );

  const mosaicTex = trackTex(makeMosaicTileTexture());
  const mosaicMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mosaicTex,
      emissive: new THREE.Color(0x045d74),
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.1,
    })
  );

  // Stepped white marble surround platform under pool
  const poolBaseStep = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pool.w + 4.4, 0.22, pool.d + 4.4)),
    copingMat
  );
  poolBaseStep.position.y = 0.11;
  poolBaseStep.receiveShadow = true;
  poolGroup.add(poolBaseStep);

  // Raised pool coping walls framing the EXACT inner water rect (w=6.2, d=4.4)
  const rimH = 0.78;
  const rimThick = 0.95;

  // North/South walls (along X)
  const nsWallGeo = trackGeo(new THREE.BoxGeometry(pool.w + rimThick * 2, rimH, rimThick));
  for (const s of [-1, 1]) {
    const wMesh = new THREE.Mesh(nsWallGeo, copingMat);
    wMesh.position.set(0, rimH / 2, s * (pool.d / 2 + rimThick / 2));
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    poolGroup.add(wMesh);
  }

  // East/West walls (along Z)
  const ewWallGeo = trackGeo(new THREE.BoxGeometry(rimThick, rimH, pool.d));
  for (const s of [-1, 1]) {
    const wMesh = new THREE.Mesh(ewWallGeo, copingMat);
    wMesh.position.set(s * (pool.w / 2 + rimThick / 2), rimH / 2, 0);
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    poolGroup.add(wMesh);
  }

  // Mosaic-tiled inner basin floor & inner walls
  const basinFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(pool.w, pool.d)),
    mosaicMat
  );
  basinFloor.rotation.x = -Math.PI / 2;
  basinFloor.position.y = 0.14;
  basinFloor.receiveShadow = true;
  poolGroup.add(basinFloor);

  // Inner mosaic wall liners
  const innerNS = trackGeo(new THREE.PlaneGeometry(pool.w, rimH - 0.14));
  for (const s of [-1, 1]) {
    const liner = new THREE.Mesh(innerNS, mosaicMat);
    liner.position.set(0, 0.14 + (rimH - 0.14) / 2, s * (pool.d / 2 - 0.01));
    liner.rotation.y = s > 0 ? Math.PI : 0;
    poolGroup.add(liner);
  }
  const innerEW = trackGeo(new THREE.PlaneGeometry(pool.d, rimH - 0.14));
  for (const s of [-1, 1]) {
    const liner = new THREE.Mesh(innerEW, mosaicMat);
    liner.position.set(s * (pool.w / 2 - 0.01), 0.14 + (rimH - 0.14) / 2, 0);
    liner.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    poolGroup.add(liner);
  }

  // Underwater turquoise LED cove strips hugging the 4 inner pool walls
  const underwaterLedMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x26ffff,
    })
  );
  const ledNSGeo = trackGeo(new THREE.BoxGeometry(pool.w - 0.1, 0.07, 0.06));
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(ledNSGeo, underwaterLedMat);
    strip.position.set(0, 0.44, s * (pool.d / 2 - 0.04));
    poolGroup.add(strip);
  }
  const ledEWGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.07, pool.d - 0.1));
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(ledEWGeo, underwaterLedMat);
    strip.position.set(s * (pool.w / 2 - 0.04), 0.44, 0);
    poolGroup.add(strip);
  }

  // Animated shimmering turquoise water surface at exact waterY = 0.6
  const waterMat = trackMat(createWaterMaterial(sunDir));
  const waterGeo = trackGeo(new THREE.PlaneGeometry(pool.w, pool.d, 28, 20));
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = pool.waterY;
  poolGroup.add(waterMesh);

  // Stainless steel luxury pool ladder on the +X coping rim
  const railGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.95, 8));
  for (const lz of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(railGeo, brushedSteelMat);
    rail.position.set(pool.w / 2 + 0.18, 0.72, lz);
    poolGroup.add(rail);
  }
  const rungGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.04, 0.56));
  const rung = new THREE.Mesh(rungGeo, brushedSteelMat);
  rung.position.set(pool.w / 2 + 0.18, 1.15, 0);
  poolGroup.add(rung);

  // Underwater turquoise PointLight for real bounce glow on the marble deck
  const poolGlowLight = new THREE.PointLight(0x00f5e8, 14, 28, 1.5);
  poolGlowLight.position.set(0, 2.2, 0);
  poolGroup.add(poolGlowLight);

  // --- High-Altitude Target Visibility: Pulsing Neon Rings + Vertical Light Beam ---
  const outerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x00f6ff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const outerTargetRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(4.5, 5.15, 48)),
    outerRingMat
  );
  outerTargetRing.rotation.x = -Math.PI / 2;
  outerTargetRing.position.y = 0.92;
  poolGroup.add(outerTargetRing);

  const innerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd24c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const innerTargetRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.15, 1.48, 36)),
    innerRingMat
  );
  innerTargetRing.rotation.x = -Math.PI / 2;
  innerTargetRing.position.y = 0.66;
  poolGroup.add(innerTargetRing);

  // Elevated pulsing beacon halo hovering at y=6m for extra readability from 120m
  const highHaloRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(3.4, 3.85, 40)),
    outerRingMat
  );
  highHaloRing.rotation.x = -Math.PI / 2;
  highHaloRing.position.y = 3.2;
  poolGroup.add(highHaloRing);

  // Translucent vertical light beam beacon (rises above 120m roofline so pool bearing is unmistakable!)
  const beaconMat = trackMat(createBeaconMaterial());
  const beaconGeo = trackGeo(new THREE.CylinderGeometry(3.6, 2.55, 148, 32, 1, true));
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
  beaconMesh.position.y = 74.6;
  poolGroup.add(beaconMesh);

  // Tasteful minimalist resort deck chairs well outside the pool landing rect
  const loungerWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f5f3c, roughness: 0.62 })
  );
  const cushionMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.78 })
  );
  const loungerBaseGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.24, 2.05));
  const loungerBackGeo = trackGeo(new THREE.BoxGeometry(0.82, 0.14, 0.72));

  for (const lx of [-1.4, 1.4]) {
    const chair = new THREE.Group();
    chair.position.set(lx, 0.22, -(pool.d / 2 + 3.2));
    const base = new THREE.Mesh(loungerBaseGeo, loungerWoodMat);
    base.position.y = 0.16;
    base.castShadow = true;
    const cushion = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.76, 0.12, 1.92)),
      cushionMat
    );
    cushion.position.y = 0.31;
    const back = new THREE.Mesh(loungerBackGeo, cushionMat);
    back.position.set(0, 0.56, -0.78);
    back.rotation.x = 0.55;
    chair.add(base, cushion, back);
    poolGroup.add(chair);
  }

  // ============================================================================
  // PLAZA ARCHITECTURAL PLANTERS, MODERN TREES & STREET LAMPS
  // ============================================================================

  const planterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xbcb6ac, roughness: 0.65, metalness: 0.05 })
  );
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c4230, roughness: 0.88 })
  );
  const foliageMat1 = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b8c52, roughness: 0.74 })
  );
  const foliageMat2 = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4ca662, roughness: 0.72 })
  );
  const lampGlobeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5dc,
      emissive: new THREE.Color(0xffd78c),
      emissiveIntensity: 2.0,
    })
  );

  // Place 12 modern trees + 10 sleek plaza lamps ringed gracefully around the outer rim of the pool plaza
  // (radius 12.2..15.2m from pool center, keeping the entire pool & approach corridor unobstructed!)
  const treeCount = 12;
  const planterGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.0, 0.62, 12));
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.24, 2.8, 7));
  const crownGeo1 = trackGeo(new THREE.DodecahedronGeometry(1.65, 1));
  const crownGeo2 = trackGeo(new THREE.DodecahedronGeometry(1.15, 1));

  const planterInst = new THREE.InstancedMesh(planterGeo, planterMat, treeCount);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crown1Inst = new THREE.InstancedMesh(crownGeo1, foliageMat1, treeCount);
  const crown2Inst = new THREE.InstancedMesh(crownGeo2, foliageMat2, treeCount);
  planterInst.castShadow = true;
  planterInst.receiveShadow = true;
  trunkInst.castShadow = true;
  crown1Inst.castShadow = true;
  crown2Inst.castShadow = true;

  const dummy = new THREE.Object3D();
  const toTowerAngle = Math.atan2(-pool.x, -pool.z);

  for (let i = 0; i < treeCount; i++) {
    // Skip the walkway opening facing the hero tower
    const frac = (i + 0.5) / treeCount;
    const ang = toTowerAngle + 0.42 + frac * (Math.PI * 2 - 0.84);
    const rad = 12.6 + (i % 2) * 2.1;
    const px = pool.x + Math.sin(ang) * rad;
    const pz = pool.z + Math.cos(ang) * rad;
    const sc = 0.88 + prng.rand() * 0.34;

    dummy.position.set(px, 0.38, pz);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    planterInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 1.85, pz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 3.65 * sc + 0.3, pz);
    dummy.rotation.set(prng.rand(), prng.rand() * Math.PI, 0);
    dummy.scale.set(sc, sc * 0.9, sc);
    dummy.updateMatrix();
    crown1Inst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px + Math.cos(ang) * 0.65, 4.45 * sc + 0.3, pz + Math.sin(ang) * 0.65);
    dummy.scale.set(sc * 0.9, sc * 0.82, sc * 0.9);
    dummy.updateMatrix();
    crown2Inst.setMatrixAt(i, dummy.matrix);
  }
  planterInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  crown1Inst.instanceMatrix.needsUpdate = true;
  crown2Inst.instanceMatrix.needsUpdate = true;
  group.add(planterInst, trunkInst, crown1Inst, crown2Inst);

  // Architectural Plaza Lamps (instanced poles + glowing globes)
  const lampCount = 10;
  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 4.6, 8));
  const lampGlobeGeo = trackGeo(new THREE.SphereGeometry(0.28, 12, 10));
  const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, darkTitaniumMat, lampCount);
  const lampGlobeInst = new THREE.InstancedMesh(lampGlobeGeo, lampGlobeMat, lampCount);
  lampPoleInst.castShadow = true;

  for (let i = 0; i < lampCount; i++) {
    let lx;
    let lz;
    if (i < 6) {
      const ang = toTowerAngle + 0.65 + (i / 5) * (Math.PI * 2 - 1.3);
      lx = pool.x + Math.sin(ang) * 10.6;
      lz = pool.z + Math.cos(ang) * 10.6;
    } else {
      // Along the tower-to-pool promenade edges
      const side = i % 2 === 0 ? -1 : 1;
      const frac = i < 8 ? 0.36 : 0.62;
      const ang = Math.atan2(pool.x, pool.z);
      const perpX = Math.cos(ang) * side * 7.6;
      const perpZ = -Math.sin(ang) * side * 7.6;
      lx = pool.x * frac + perpX;
      lz = pool.z * frac + perpZ;
    }

    dummy.position.set(lx, 2.35, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 4.78, lz);
    dummy.updateMatrix();
    lampGlobeInst.setMatrixAt(i, dummy.matrix);
  }
  lampPoleInst.instanceMatrix.needsUpdate = true;
  lampGlobeInst.instanceMatrix.needsUpdate = true;
  group.add(lampPoleInst, lampGlobeInst);

  // ============================================================================
  // SURROUNDING MODERN 2027 CITY SKYLINE (Instanced for 60 FPS!)
  // ============================================================================

  // Helper: shortest distance from point (px, pz) to flight corridor segment A->B
  const segAx = 0;
  const segAz = 0;
  const segBx = pool.x + poolDirX * 10;
  const segBz = pool.z + poolDirZ * 10;
  const segDx = segBx - segAx;
  const segDz = segBz - segAz;
  const segLenSq = segDx * segDx + segDz * segDz || 1;

  function distToCorridor(px, pz) {
    const t = Math.max(0, Math.min(1, ((px - segAx) * segDx + (pz - segAz) * segDz) / segLenSq));
    const cx = segAx + segDx * t;
    const cz = segAz + segDz * t;
    return Math.hypot(px - cx, pz - cz);
  }

  function isClearForSkyscraper(bx, bz, halfW, halfD) {
    const footprintRad = Math.hypot(halfW, halfD);
    // Keep clear of hero skyscraper
    if (Math.hypot(bx, bz) < 18.5 + footprintRad) return false;
    // Keep generous clear plaza >= 14m (enforced 17.5m edge clearance!) around pool
    if (Math.hypot(bx - pool.x, bz - pool.z) < 17.5 + footprintRad) return false;
    // Keep wide clear flight corridor from jump edge to pool
    if (distToCorridor(bx, bz) < 14.5 + footprintRad) return false;
    return true;
  }

  // Generate 3 architectural curtain-wall styles for visual variety
  const cityStyleConfigs = [
    {
      glassBase: '#1d2d44',
      paneLight: '#335378',
      paneMid: '#243c59',
      paneDark: '#16263b',
      spandrel: '#121a24',
      mullion: '#323f50',
      cols: 6,
      rows: 20,
      litChance: 0.30,
      metalness: 0.65,
      roughness: 0.22,
      emissiveTint: 0xffe4be,
    },
    {
      glassBase: '#2a2632',
      paneLight: '#66534b',
      paneMid: '#44393b',
      paneDark: '#262129',
      spandrel: '#1b181f',
      mullion: '#473d40',
      cols: 6,
      rows: 18,
      litChance: 0.36,
      metalness: 0.72,
      roughness: 0.20,
      emissiveTint: 0xffd194,
    },
    {
      glassBase: '#334658',
      paneLight: '#6687a3',
      paneMid: '#496780',
      paneDark: '#2c4054',
      spandrel: '#202c38',
      mullion: '#53677a',
      cols: 8,
      rows: 22,
      litChance: 0.26,
      metalness: 0.55,
      roughness: 0.26,
      emissiveTint: 0xdff2ff,
    },
  ];

  const cityStyleMats = cityStyleConfigs.map((cfg) => {
    const tex = makeCurtainWallTextures(cfg, prng);
    trackTex(tex.map);
    trackTex(tex.emissiveMap);
    tex.map.repeat.set(1.5, 3.5);
    tex.emissiveMap.repeat.set(1.5, 3.5);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        emissiveMap: tex.emissiveMap,
        emissive: new THREE.Color(cfg.emissiveTint),
        emissiveIntensity: 0.58,
        metalness: cfg.metalness,
        roughness: cfg.roughness,
      })
    );
  });

  // Collect deterministic city skyscraper placements on an urban block grid
  const buildingsByStyle = [[], [], []];
  const crownRimBuildings = [];
  const cityBeaconPositions = [];

  const gridStep = 34;
  for (let gx = -9; gx <= 9; gx++) {
    for (let gz = -9; gz <= 9; gz++) {
      if (gx === 0 && gz === 0) continue;
      const distApprox = Math.hypot(gx * gridStep, gz * gridStep);
      if (distApprox > 345) continue;

      // Subtle urban density taper at outer ring
      if (distApprox > 220 && prng.rand() < 0.32) continue;

      const jitterX = prng.range(-6.5, 6.5);
      const jitterZ = prng.range(-6.5, 6.5);
      const bx = gx * gridStep + jitterX;
      const bz = gz * gridStep + jitterZ;

      const bw = prng.range(13, 24);
      const bd = prng.range(13, 24);
      if (!isClearForSkyscraper(bx, bz, bw / 2, bd / 2)) continue;

      // Height profile: dramatic skyline around mid-ring, never dwarfing hero jump visibility
      let bh;
      if (distApprox < 95) {
        bh = prng.range(36, 98);
      } else if (distApprox < 195) {
        bh = prng.range(48, 138);
      } else {
        bh = prng.range(32, 108);
      }

      const styleIdx = prng.int(0, 2);
      const bObj = { x: bx, z: bz, w: bw, d: bd, h: bh };
      buildingsByStyle[styleIdx].push(bObj);

      // Add colliders for nearby buildings (within 155m)
      if (distApprox <= 155) {
        colliders.push({
          minX: bx - bw / 2,
          maxX: bx + bw / 2,
          minY: 0,
          maxY: bh,
          minZ: bz - bd / 2,
          maxZ: bz + bd / 2,
        });
      }

      if (bh > 82 && prng.rand() < 0.55) {
        crownRimBuildings.push(bObj);
      }
      if (bh > 105 && cityBeaconPositions.length < 16) {
        cityBeaconPositions.push(new THREE.Vector3(bx, bh + 1.4, bz));
      }
    }
  }

  // Unit cube geometry shared across instanced city towers
  const unitTowerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

  for (let s = 0; s < 3; s++) {
    const list = buildingsByStyle[s];
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh(unitTowerGeo, cityStyleMats[s], list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  // Glowing modern architectural crown caps on taller skyline towers (single InstancedMesh)
  if (crownRimBuildings.length > 0) {
    const crownCapMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x35dfff,
        emissive: new THREE.Color(0x18c4ff),
        emissiveIntensity: 1.5,
        roughness: 0.25,
      })
    );
    const crownInst = new THREE.InstancedMesh(
      unitTowerGeo,
      crownCapMat,
      crownRimBuildings.length
    );
    for (let i = 0; i < crownRimBuildings.length; i++) {
      const b = crownRimBuildings[i];
      dummy.position.set(b.x, b.h + 0.35, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w * 0.96, 0.7, b.d * 0.96);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    }
    crownInst.instanceMatrix.needsUpdate = true;
    group.add(crownInst);
  }

  // Blinking red aviation beacons on tallest distant skyscrapers
  const cityBeaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2840,
    })
  );
  let cityBeaconInst = null;
  if (cityBeaconPositions.length > 0) {
    cityBeaconInst = new THREE.InstancedMesh(
      trackGeo(new THREE.SphereGeometry(0.65, 8, 8)),
      cityBeaconMat,
      cityBeaconPositions.length
    );
    for (let i = 0; i < cityBeaconPositions.length; i++) {
      const p = cityBeaconPositions[i];
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cityBeaconInst.setMatrixAt(i, dummy.matrix);
    }
    cityBeaconInst.instanceMatrix.needsUpdate = true;
    group.add(cityBeaconInst);
  }

  // ============================================================================
  // VOLUMETRIC-STYLE LAYERED DRIFTING CLOUDS
  // ============================================================================

  const cloudGroup = new THREE.Group();
  group.add(cloudGroup);

  const cloudTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0df,
      emissive: new THREE.Color(0xffb485),
      emissiveIntensity: 0.24,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
    })
  );

  const cloudLowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdca098,
      emissive: new THREE.Color(0x8a5b75),
      emissiveIntensity: 0.16,
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: 0.76,
    })
  );

  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 2));
  const clouds = [];

  for (let i = 0; i < 28; i++) {
    const cluster = new THREE.Group();
    const isHigh = i >= 18;
    const rad = isHigh ? prng.range(130, 420) : prng.range(115, 360);
    const ang = prng.range(0, Math.PI * 2);
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const cy = isHigh ? prng.range(168, 225) : prng.range(72, 114);

    cluster.position.set(cx, cy, cz);

    const puffCount = prng.int(4, 7);
    const scaleBase = isHigh ? prng.range(14, 26) : prng.range(9, 17);

    for (let p = 0; p < puffCount; p++) {
      const mat = p === 0 || p % 2 === 1 ? cloudTopMat : cloudLowMat;
      const puff = new THREE.Mesh(puffGeo, mat);
      const px = (p - (puffCount - 1) * 0.5) * scaleBase * 0.62 + prng.range(-3, 3);
      const py = (p % 2 === 0 ? -0.18 : 0.22) * scaleBase * 0.45 + prng.range(-1, 2.2);
      const pz = prng.range(-scaleBase * 0.35, scaleBase * 0.35);
      const sx = scaleBase * prng.range(0.75, 1.35);
      const sy = scaleBase * prng.range(0.36, 0.58);
      const sz = scaleBase * prng.range(0.65, 1.1);
      puff.position.set(px, py, pz);
      puff.scale.set(sx, sy, sz);
      cluster.add(puff);
    }

    cloudGroup.add(cluster);
    clouds.push({
      mesh: cluster,
      isHigh,
      orbitRadius: rad,
      orbitAngle: ang,
      orbitSpeed: prng.range(0.008, 0.022) * (i % 2 === 0 ? 1 : -1),
      speedX: prng.range(1.6, 3.6),
      speedZ: prng.range(-0.6, 0.9),
      bobPhase: prng.range(0, Math.PI * 2),
      baseY: cy,
    });
  }

  // ============================================================================
  // PARTICLE SYSTEM: splash(x, y, z) & dust(x, y, z)
  // ============================================================================

  const dropletGeo = trackGeo(new THREE.IcosahedronGeometry(0.18, 1));
  const mistGeo = trackGeo(new THREE.IcosahedronGeometry(0.45, 1));
  const ringFxGeo = trackGeo(new THREE.RingGeometry(0.45, 0.85, 32));
  const dustPuffGeo = trackGeo(new THREE.IcosahedronGeometry(0.38, 1));
  const sparkGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));

  const particles = [];
  let splashFlash = 0;

  function spawnParticle(mesh, vx, vy, vz, life, options) {
    fxGroup.add(mesh);
    particles.push({
      mesh,
      vx,
      vy,
      vz,
      age: 0,
      life,
      gravity: options.gravity ?? -18,
      drag: options.drag ?? 0.98,
      scaleStart: options.scaleStart ?? 1,
      scaleEnd: options.scaleEnd ?? 0.1,
      opacityStart: options.opacityStart ?? 0.95,
      flatExpand: options.flatExpand ?? false,
      spin: options.spin ?? 0,
    });
  }

  function splash(x, y, z) {
    splashFlash = 1.0;

    // 1. High-energy turquoise & white water droplet crown fountain
    const dropletPalette = [0x00f6ff, 0x70fbff, 0xe8ffff, 0x16d2eb];
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const isCrown = i < 36;
      const horizSpeed = isCrown ? 2.4 + Math.random() * 5.2 : 0.6 + Math.random() * 2.8;
      const upSpeed = isCrown ? 6.5 + Math.random() * 7.8 : 9.5 + Math.random() * 6.5;

      const mat = new THREE.MeshStandardMaterial({
        color: dropletPalette[i % dropletPalette.length],
        emissive: new THREE.Color(0x16d8ec),
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.96,
      });
      const mesh = new THREE.Mesh(dropletGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.6,
        y + 0.15 + Math.random() * 0.3,
        z + (Math.random() - 0.5) * 0.6
      );
      const s = 0.55 + Math.random() * 1.15;
      mesh.scale.setScalar(s);

      spawnParticle(
        mesh,
        Math.cos(ang) * horizSpeed,
        upSpeed,
        Math.sin(ang) * horizSpeed,
        0.75 + Math.random() * 0.55,
        {
          gravity: -22,
          drag: 0.985,
          scaleStart: s,
          scaleEnd: s * 0.25,
          opacityStart: 0.96,
          spin: (Math.random() - 0.5) * 8,
        }
      );
    }

    // 2. Foamy white spray mist plumes
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 3.4;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe6fdff,
        emissive: new THREE.Color(0x4aefff),
        emissiveIntensity: 0.4,
        roughness: 0.9,
        transparent: true,
        opacity: 0.72,
      });
      const mesh = new THREE.Mesh(mistGeo, mat);
      mesh.position.set(x + Math.cos(ang) * 0.4, y + 0.35, z + Math.sin(ang) * 0.4);

      spawnParticle(mesh, Math.cos(ang) * spd, 2.8 + Math.random() * 4.0, Math.sin(ang) * spd, 0.85 + Math.random() * 0.4, {
        gravity: -4.5,
        drag: 0.93,
        scaleStart: 0.7,
        scaleEnd: 2.8,
        opacityStart: 0.72,
        spin: 2.0,
      });
    }

    // 3. Expanding concentric water shock-ripple rings
    for (let r = 0; r < 2; r++) {
      const mat = new THREE.MeshBasicMaterial({
        color: r === 0 ? 0xffffff : 0x38f8ff,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringFxGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + 0.06 + r * 0.02, z);

      spawnParticle(ring, 0, 0, 0, 0.72 + r * 0.32, {
        gravity: 0,
        drag: 1,
        scaleStart: 0.6 + r * 0.3,
        scaleEnd: 6.8 + r * 2.4,
        opacityStart: 0.92,
        flatExpand: true,
      });
    }
  }

  function dust(x, y, z) {
    // 1. Cartoon splat impact dust cloud puffs
    const dustColors = [0xdfd2be, 0xcabca6, 0xeae2d4, 0xb8aa98];
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 2.8 + Math.random() * 6.2;
      const mat = new THREE.MeshStandardMaterial({
        color: dustColors[i % dustColors.length],
        roughness: 0.96,
        metalness: 0.0,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(dustPuffGeo, mat);
      mesh.position.set(
        x + Math.cos(ang) * 0.35,
        y + 0.25 + Math.random() * 0.25,
        z + Math.sin(ang) * 0.35
      );
      const s0 = 0.65 + Math.random() * 0.75;

      spawnParticle(
        mesh,
        Math.cos(ang) * spd,
        1.4 + Math.random() * 3.8,
        Math.sin(ang) * spd,
        0.75 + Math.random() * 0.55,
        {
          gravity: -2.2,
          drag: 0.91,
          scaleStart: s0,
          scaleEnd: s0 * 3.1,
          opacityStart: 0.85,
          spin: (Math.random() - 0.5) * 5,
        }
      );
    }

    // 2. Ground impact dust shockwave ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf5e8d0,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringFxGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.08, z);

    spawnParticle(ring, 0, 0, 0, 0.58, {
      gravity: 0,
      drag: 1,
      scaleStart: 0.5,
      scaleEnd: 5.8,
      opacityStart: 0.75,
      flatExpand: true,
    });

    // 3. Cartoon impact sparks / pebble chips popping up
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.0;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffd252 : 0xffffff,
        transparent: true,
        opacity: 0.95,
      });
      const spark = new THREE.Mesh(sparkGeo, mat);
      spark.position.set(x, y + 0.35, z);

      spawnParticle(
        spark,
        Math.cos(ang) * spd,
        4.5 + Math.random() * 5.5,
        Math.sin(ang) * spd,
        0.5 + Math.random() * 0.3,
        {
          gravity: -20,
          drag: 0.97,
          scaleStart: 1.0,
          scaleEnd: 0.1,
          opacityStart: 0.95,
          spin: 12,
        }
      );
    }
  }

  // ============================================================================
  // PER-FRAME ANIMATION UPDATE: update(dt, t)
  // ============================================================================

  let elapsed = 0;

  function update(dt, t) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    elapsed += safeDt;
    const time = typeof t === 'number' ? t : elapsed;

    // 1. Sky cirrus drift & shimmering water caustics
    sky.mat.uniforms.uTime.value = time;
    waterMat.uniforms.uTime.value = time;
    if (splashFlash > 0) {
      splashFlash = Math.max(0, splashFlash - safeDt * 1.9);
    }
    waterMat.uniforms.uSplashFlash.value = splashFlash;
    poolGlowLight.intensity = 13.5 + Math.sin(time * 2.8) * 2.2 + splashFlash * 18.0;

    // 2. Pulsing target rings & vertical light beam beacon
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.1);
    beaconMat.uniforms.uTime.value = time;
    beaconMat.uniforms.uPulse.value = pulse;

    const ringScale = 0.96 + pulse * 0.11;
    outerTargetRing.scale.set(ringScale, ringScale, 1);
    outerRingMat.opacity = 0.62 + pulse * 0.32;

    const innerScale = 0.92 + (1 - pulse) * 0.18;
    innerTargetRing.scale.set(innerScale, innerScale, 1);
    innerRingMat.opacity = 0.72 + (1 - pulse) * 0.25;

    highHaloRing.position.y = 2.8 + Math.sin(time * 2.2) * 0.55;
    const highScale = 0.9 + Math.sin(time * 2.2) * 0.12;
    highHaloRing.scale.set(highScale, highScale, 1);

    // 3. Blinking rooftop communication mast red beacon + distant city beacons
    const blinkWave = Math.sin(time * 4.2);
    const blinkOn = blinkWave > 0.15 ? 1.0 : 0.14;
    redBeaconMat.emissiveIntensity = 0.4 + blinkOn * 3.8;
    mastHaloMat.opacity = 0.06 + blinkOn * 0.44;
    const haloScale = 0.75 + blinkOn * 0.45;
    mastHalo.scale.setScalar(haloScale);

    if (cityBeaconInst) {
      const cityBlink = Math.sin(time * 2.8 + 1.1) > 0.0 ? 1.0 : 0.25;
      cityBeaconMat.color.setRGB(1.0 * cityBlink, 0.14 * cityBlink, 0.22 * cityBlink);
    }

    // 4. Spinning rooftop HVAC exhaust fans
    for (let i = 0; i < fanBlades.length; i++) {
      fanBlades[i].rotation.y += safeDt * (6.5 + (i % 2) * 1.4);
    }

    // 5. Fluttering rooftop wind flags
    for (let f = 0; f < flagMeshes.length; f++) {
      const entry = flagMeshes[f];
      const posAttr = entry.mesh.geometry.attributes.position;
      const base = entry.basePos;
      for (let v = 0; v < posAttr.count; v++) {
        const bx = base[v * 3];
        const by = base[v * 3 + 1];
        const wave = Math.sin(bx * 4.8 - time * 8.5 + f * 1.3) * 0.14 * (bx / 1.65);
        posAttr.setZ(v, wave);
        posAttr.setY(v, by + Math.cos(bx * 3.2 - time * 6.0) * 0.03 * (bx / 1.65));
      }
      posAttr.needsUpdate = true;
    }

    // 6. Slowly drifting golden-hour clouds (low clouds orbit perimeter, never blocking flight corridor)
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      if (cl.isHigh) {
        cl.mesh.position.x += cl.speedX * safeDt;
        cl.mesh.position.z += cl.speedZ * safeDt;
        if (cl.mesh.position.x > 460) cl.mesh.position.x = -460;
        if (cl.mesh.position.z > 460) cl.mesh.position.z = -460;
        if (cl.mesh.position.z < -460) cl.mesh.position.z = 460;
      } else {
        cl.orbitAngle += cl.orbitSpeed * safeDt;
        cl.mesh.position.x = Math.cos(cl.orbitAngle) * cl.orbitRadius;
        cl.mesh.position.z = Math.sin(cl.orbitAngle) * cl.orbitRadius;
      }
      cl.mesh.position.y = cl.baseY + Math.sin(time * 0.35 + cl.bobPhase) * 1.4;
    }

    // 7. Particle simulation (splash & dust)
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += safeDt;
      const frac = p.age / p.life;

      if (frac >= 1) {
        fxGroup.remove(p.mesh);
        if (p.mesh.material) p.mesh.material.dispose();
        particles.splice(i, 1);
        continue;
      }

      const damping = Math.pow(p.drag, safeDt * 60);
      p.vx *= damping;
      p.vz *= damping;
      p.vy += p.gravity * safeDt;

      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;

      if (!p.flatExpand && p.mesh.position.y < groundY + 0.08) {
        p.mesh.position.y = groundY + 0.08;
        p.vy = Math.abs(p.vy) * 0.22;
      }

      if (p.spin !== 0) {
        p.mesh.rotation.x += p.spin * safeDt;
        p.mesh.rotation.y += p.spin * 0.7 * safeDt;
      }

      const sc = p.scaleStart + (p.scaleEnd - p.scaleStart) * (1 - Math.pow(1 - frac, 2));
      if (p.flatExpand) {
        p.mesh.scale.set(sc, sc, 1);
      } else {
        p.mesh.scale.setScalar(Math.max(0.01, sc));
      }

      if (p.mesh.material) {
        p.mesh.material.opacity = p.opacityStart * (1 - frac * frac);
      }
    }
  }

  // ============================================================================
  // CLEAN TEARDOWN: dispose()
  // ============================================================================

  function dispose() {
    // Clean up any active particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      fxGroup.remove(p.mesh);
      if (p.mesh.material) p.mesh.material.dispose();
    }
    particles.length = 0;

    scene.remove(group);
    scene.remove(fxGroup);

    if (envRT) {
      if (scene.environment === envRT.texture) {
        scene.environment = prevEnv || null;
      }
      envRT.dispose();
      envRT = null;
    }

    if (scene.fog !== prevFog) {
      scene.fog = prevFog;
    }
    if (scene.background !== prevBackground) {
      scene.background = prevBackground;
    }

    for (const g of disposableGeos) {
      if (g && typeof g.dispose === 'function') g.dispose();
    }
    for (const m of disposableMats) {
      if (m && typeof m.dispose === 'function') m.dispose();
    }
    for (const t of disposableTexs) {
      if (t && typeof t.dispose === 'function') t.dispose();
    }
    disposableGeos.length = 0;
    disposableMats.length = 0;
    disposableTexs.length = 0;
  }

  return {
    group,
    roofY,
    roofBounds,
    spawnPoints,
    edgeDir,
    pool,
    groundY,
    colliders,
    update,
    splash,
    dust,
    dispose,
  };
}
