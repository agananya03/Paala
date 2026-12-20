// three.js scene for the `/` intro. Loaded only via dynamic import() from FrostIntro,
// so `three` lands in its own chunk and never ships to /setup, /field/[id] or /replay.
// Everything is procedural: no models, no image textures.

import * as THREE from "three";
import { clamp01, smoothstep } from "../../lib/introTimeline";

export interface FrostSceneOptions {
  lite: boolean;
  /** Move the subject right by this fraction of the width on wide frames (room for text on the left). */
  subjectOffsetX?: number;
  /** Move the subject up by this fraction of the height (fields fill more of a full-page backdrop). */
  subjectOffsetY?: number;
}

export interface FrameInput {
  /** Smoothed scroll progress 0 … 1 */
  p: number;
  /** Frost amount 0 … 1 (from canopy temperature) */
  frost: number;
  /** Seconds since start */
  time: number;
  /** Pointer position −1 … 1 (desktop parallax) */
  pointerX: number;
  pointerY: number;
}

export interface FrostScene {
  resize(width: number, height: number): void;
  /** Renders one frame and returns the hero field's screen position (0 … 1) for the HUD leader line. */
  render(input: FrameInput): { x: number; y: number; onScreen: boolean };
  dispose(): void;
}

const FIELD = 8; // metres per side (scaled-down plot)
const GAP = 1.4;
const GRID = 7; // 7 × 7 fields, hero in the middle

const daylight = {
  top: new THREE.Color("#8bcbd8"), dusk: new THREE.Color("#ffe6ad"),
  night: new THREE.Color("#426589"), frost: new THREE.Color("#78abc1"),
  fog: new THREE.Color("#82ac91"), ground: new THREE.Color("#63924d"),
};
const moonlight = {
  top: new THREE.Color("#081428"), dusk: new THREE.Color("#845149"),
  night: new THREE.Color("#183750"), frost: new THREE.Color("#467694"),
  fog: new THREE.Color("#0c2330"), ground: new THREE.Color("#23443e"),
};

/** Gentle dunes outside the flat field block (Shekhawati sand). */
function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const dune = Math.sin(x * 0.07) * Math.cos(z * 0.055) * 5 + Math.sin(x * 0.19 + z * 0.11) * 1.6;
  return smoothstep(34, 80, r) * (dune + 3);
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POINT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aHero;
  attribute float aSeed;
  uniform float uTime;
  uniform float uFrost;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uFogDensity;
  varying vec3 vColor;
  varying float vFog;
  void main() {
    vec3 p = position;
    float calm = 1.0 - uFrost * 0.85;
    float sway = sin(uTime * 1.2 + aSeed * 6.2831 + p.x * 0.35) * 0.035 * calm * (p.y - 0.05);
    p.x += sway;
    p.z += sway * 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float frost = uFrost * mix(0.35, 0.7, aHero);
    vec3 ice = vec3(0.78, 0.9, 1.0);
    float twinkle = 0.7 + 0.3 * sin(uTime * 2.6 + aSeed * 50.0);
    vColor = mix(aColor, ice * (0.8 + 0.6 * twinkle), frost);
    float depth = -mv.z;
    vFog = exp(-uFogDensity * uFogDensity * depth * depth);
    gl_PointSize = clamp(uSize * uPixelRatio * (1.0 + aHero * 0.2) / depth, 1.6 * uPixelRatio, 42.0);
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vFog;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = 1.0 - smoothstep(0.05, 0.5, d);
    gl_FragColor = vec4(vColor, a * vFog);
    #include <colorspace_fragment>
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  varying vec3 vDir;
  void main() {
    float h = clamp(vDir.y, -0.1, 1.0);
    float t = pow(smoothstep(-0.05, 0.55, h), 0.7);
    gl_FragColor = vec4(mix(uHorizon, uTop, t), 1.0);
    #include <colorspace_fragment>
  }
`;

function glowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.12, "rgba(235,242,255,0.95)");
  g.addColorStop(0.2, "rgba(190,210,255,0.35)");
  g.addColorStop(1, "rgba(150,180,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFrostScene(canvas: HTMLCanvasElement, { lite, subjectOffsetX = 0, subjectOffsetY = 0 }: FrostSceneOptions): FrostScene {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lite && pixelRatio < 2,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2(daylight.night.clone(), 0.006);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 900);
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x);
    return x;
  };
  const rand = mulberry32(2026_01_24);

  // ── Sky dome ───────────────────────────────────────────────────────────────
  const skyUniforms = { uTop: { value: daylight.top.clone() }, uHorizon: { value: daylight.dusk.clone() } };
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(500, 32, 16)),
    track(
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    ),
  );
  scene.add(sky);

  // ── Stars ──────────────────────────────────────────────────────────────────
  {
    const count = lite ? 700 : 1500;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2;
      const y = 0.08 + rand() * 0.92;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(theta) * r * 420, y * 420, Math.sin(theta) * r * 420], i * 3);
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = track(
      new THREE.PointsMaterial({ color: "#cfdcff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }),
    );
    scene.add(new THREE.Points(geo, mat));
  }

  // ── Moon ───────────────────────────────────────────────────────────────────
  const moonTex = track(glowTexture());
  const moon = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false })));
  moon.position.set(-150, 120, -330);
  moon.scale.setScalar(110);
  scene.add(moon);

  // ── Lights ─────────────────────────────────────────────────────────────────
  const hemi = new THREE.HemisphereLight("#fffadc", "#bfce8b", 0.9);
  scene.add(hemi);
  const moonLight = new THREE.DirectionalLight("#fff4cf", 1.1);
  moonLight.position.set(-150, 120, -330);
  scene.add(moonLight);

  // ── Ground ─────────────────────────────────────────────────────────────────
  const groundMat = track(new THREE.MeshLambertMaterial({ color: "#63924d" }));
  const groundFrost = new THREE.Color("#93bbca");
  {
    const segments = lite ? 80 : 140;
    const geo = track(new THREE.PlaneGeometry(420, 420, segments, segments));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, groundMat));
  }

  // ── Fields as glowing points (mustard gold, some wheat green) ──────────────
  const pointUniforms = {
    uTime: { value: 0 },
    uFrost: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uSize: { value: lite ? 22 : 18 },
    uFogDensity: { value: fog.density },
  };
  const heroPlants: THREE.Vector3[] = [];
  const bundLines: number[] = [];
  {
    const perField = lite ? 320 : 850;
    const heroCount = lite ? 3800 : 9000;
    const total = (GRID * GRID - 1) * perField + heroCount;
    const pos = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const hero = new Float32Array(total);
    const seed = new Float32Array(total);
    const mustard = [new THREE.Color("#f2c230"), new THREE.Color("#e8a91c"), new THREE.Color("#f7da55")];
    const leaf = new THREE.Color("#3f6b2a");
    const wheat = new THREE.Color("#6f9a3c");
    let k = 0;
    const span = FIELD + GAP;
    const half = (GRID - 1) / 2;
    for (let gx = 0; gx < GRID; gx++) {
      for (let gz = 0; gz < GRID; gz++) {
        const cx = (gx - half) * span;
        const cz = (gz - half) * span;
        const isHero = gx === half && gz === half;
        const isWheat = !isHero && rand() < 0.28;
        const n = isHero ? heroCount : perField;
        const dim = isHero ? 1 : 0.55 + rand() * 0.25;
        for (let i = 0; i < n; i++) {
          const x = cx + (rand() - 0.5) * FIELD;
          const z = cz + (rand() - 0.5) * FIELD;
          const isLeaf = rand() < 0.22;
          const y = groundHeight(x, z) + (isLeaf ? 0.15 + rand() * 0.3 : 0.45 + rand() * 0.45);
          pos.set([x, y, z], k * 3);
          const c = isWheat ? wheat : isLeaf ? leaf : mustard[Math.floor(rand() * 3)];
          col.set([c.r * dim, c.g * dim, c.b * dim], k * 3);
          hero[k] = isHero ? 1 : 0;
          seed[k] = rand();
          if (isHero && !isLeaf && heroPlants.length < 2400) heroPlants.push(new THREE.Vector3(x, y, z));
          k++;
        }
        if (!isHero) {
          const h = FIELD / 2 + GAP * 0.35;
          const y = 0.03;
          const c = [
            [cx - h, cz - h],
            [cx + h, cz - h],
            [cx + h, cz + h],
            [cx - h, cz + h],
          ];
          for (let e = 0; e < 4; e++) {
            const [ax, az] = c[e];
            const [bx, bz] = c[(e + 1) % 4];
            bundLines.push(ax, y, az, bx, y, bz);
          }
        }
      }
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aHero", new THREE.BufferAttribute(hero, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = track(
      new THREE.ShaderMaterial({
        uniforms: pointUniforms,
        vertexShader: POINT_VERT,
        fragmentShader: POINT_FRAG,
        blending: THREE.NormalBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    scene.add(new THREE.Points(geo, mat));
  }

  // Field bunds (mud ridges between plots)
  {
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.Float32BufferAttribute(bundLines, 3));
    const mat = track(new THREE.LineBasicMaterial({ color: "#8a744c", transparent: true, opacity: 0.35 }));
    scene.add(new THREE.LineSegments(geo, mat));
  }

  // ── Hero field: outline, pin beam, pulse ring ──────────────────────────────
  const frostCyan = new THREE.Color("#057c94");
  const heroOutlineMat = track(new THREE.LineBasicMaterial({ color: frostCyan, transparent: true, opacity: 0 }));
  {
    const h = FIELD / 2 + 0.2;
    const geo = track(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-h, 0.05, -h),
        new THREE.Vector3(h, 0.05, -h),
        new THREE.Vector3(h, 0.05, h),
        new THREE.Vector3(-h, 0.05, h),
      ]),
    );
    scene.add(new THREE.LineLoop(geo, heroOutlineMat));
  }
  const beamMat = track(
    new THREE.MeshBasicMaterial({ color: frostCyan, transparent: true, opacity: 0, blending: THREE.NormalBlending, depthWrite: false }),
  );
  const beam = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.06, 16, 12, 1, true)), beamMat);
  beam.position.set(0, 8, 0);
  scene.add(beam);
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: frostCyan,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      depthWrite: false,
    }),
  );
  const ring = new THREE.Mesh(track(new THREE.RingGeometry(0.94, 1, 64)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  scene.add(ring);

  // ── Frost crystals on the hero field ───────────────────────────────────────
  const crystalCount = Math.min(lite ? 450 : 1100, heroPlants.length);
  const crystalMat = track(
    new THREE.MeshBasicMaterial({ color: "#dff3ff", transparent: true, opacity: 0.9, blending: THREE.NormalBlending, depthWrite: false }),
  );
  const crystals = new THREE.InstancedMesh(track(new THREE.OctahedronGeometry(1, 0)), crystalMat, crystalCount);
  crystals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const crystalData: Array<{ pos: THREE.Vector3; rot: THREE.Euler; size: number; delay: number }> = [];
  {
    // Bias crystals toward the camera's final spot (front-centre of the field).
    const sorted = heroPlants
      .map((v) => ({ v, d: Math.hypot(v.x - 0.3, v.z - 1.2) + rand() * 3 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, crystalCount);
    for (const { v } of sorted) {
      crystalData.push({
        pos: v.clone().add(new THREE.Vector3((rand() - 0.5) * 0.08, 0.03 + rand() * 0.05, (rand() - 0.5) * 0.08)),
        rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
        size: 0.004 + rand() * 0.009,
        delay: rand() * 0.6,
      });
    }
  }
  const tmpMatrix = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  let lastCrystalFrost = -1;
  function updateCrystals(frost: number) {
    if (Math.abs(frost - lastCrystalFrost) < 0.002) return;
    lastCrystalFrost = frost;
    for (let i = 0; i < crystalData.length; i++) {
      const c = crystalData[i];
      const grow = smoothstep(c.delay, c.delay + 0.4, frost);
      tmpQuat.setFromEuler(c.rot);
      tmpScale.set(c.size * grow, c.size * grow * 1.8, c.size * grow);
      tmpMatrix.compose(c.pos, tmpQuat, tmpScale);
      crystals.setMatrixAt(i, tmpMatrix);
    }
    crystals.instanceMatrix.needsUpdate = true;
  }
  updateCrystals(0);
  scene.add(crystals);

  // ── Camera rail ────────────────────────────────────────────────────────────
  const rail = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 26, 78),
      new THREE.Vector3(10, 24, 44),
      new THREE.Vector3(6, 13, 21),
      new THREE.Vector3(2.6, 5.2, 9.5),
      new THREE.Vector3(0.9, 1.9, 3.8),
      new THREE.Vector3(0.35, 1.25, 2.4),
    ],
    false,
    "centripetal",
  );
  const lookKeys = [
    { p: 0, v: new THREE.Vector3(0, 6, -70) },
    { p: 0.12, v: new THREE.Vector3(0, 2, -30) },
    { p: 0.3, v: new THREE.Vector3(0, 0, 0) },
    { p: 0.66, v: new THREE.Vector3(0, 0.6, 0) },
    { p: 1, v: new THREE.Vector3(0, 0.55, -1.8) },
  ];
  const look = new THREE.Vector3();
  function lookAtFor(p: number) {
    for (let i = 1; i < lookKeys.length; i++) {
      if (p <= lookKeys[i].p) {
        const a = lookKeys[i - 1];
        const b = lookKeys[i];
        return look.lerpVectors(a.v, b.v, smoothstep(a.p, b.p, p));
      }
    }
    return look.copy(lookKeys[lookKeys.length - 1].v);
  }

  const heroAnchor = new THREE.Vector3(0, 0.9, 0);
  const projected = new THREE.Vector3();
  const horizon = new THREE.Color();
  let aspect = 1;

  return {
    resize(width, height) {
      aspect = width / Math.max(height, 1);
      camera.aspect = aspect;
      camera.fov = aspect < 0.8 ? 62 : 45;
      const shift = aspect > 1.4 ? subjectOffsetX : 0;
      if (shift || subjectOffsetY)
        camera.setViewOffset(width, height, -shift * width, subjectOffsetY * height, width, height);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    },

    render({ p, frost, time, pointerX, pointerY }) {
      // Camera
      const railT = smoothstep(0, 1, clamp01(p * 1.02));
      camera.position.copy(rail.getPoint(railT));
      camera.position.x += pointerX * 0.6 * (1 - p * 0.7);
      camera.position.y += pointerY * 0.3 * (1 - p * 0.7);
      camera.lookAt(lookAtFor(p));

      // Sky: dusk → deep night → frosty blue haze
      const night = smoothstep(0.02, 0.4, p);
      const dark = document.documentElement.dataset.theme === "dark";
      const palette = dark ? moonlight : daylight;
      // The story follows sunset regardless of the UI theme.
      const duskToNight = dark ? 1 : night;
      skyUniforms.uTop.value.copy(palette.top).lerp(moonlight.top, duskToNight);
      horizon.copy(palette.dusk).lerp(palette.night, night).lerp(palette.frost, frost * 0.7);
      skyUniforms.uHorizon.value.copy(horizon);
      // Land fades into a darker tint of the sky, so the horizon glows above it.
      fog.color.copy(horizon).lerp(palette.fog, 0.45 - frost * 0.25).lerp(moonlight.fog, night * 0.4);
      fog.density = 0.006 + night * 0.004 + frost * 0.018 + smoothstep(0.88, 1, p) * 0.05;
      pointUniforms.uFogDensity.value = fog.density;
      moonLight.intensity = 1.1 - 0.65 * duskToNight;
      hemi.intensity = (2.35 - 1.52 * duskToNight) - night * 0.35 + frost * 0.3;

      // Fields
      pointUniforms.uTime.value = time;
      pointUniforms.uFrost.value = frost;
      groundMat.color.copy(palette.ground).lerp(moonlight.ground, night).lerp(groundFrost, frost * (dark ? 0.25 : 0.36));

      // Pin, outline and pulse appear when Paala "picks" one field
      const pin = smoothstep(0.2, 0.3, p) * (1 - smoothstep(0.42, 0.54, p));
      beamMat.opacity = pin * 0.45;
      heroOutlineMat.opacity = smoothstep(0.22, 0.32, p) * (1 - smoothstep(0.8, 0.9, p)) * 0.9;
      const pulse = (time * 0.45) % 1;
      ring.scale.setScalar(1 + pulse * 3.5);
      ringMat.opacity = pin * (1 - pulse) * 0.45;

      updateCrystals(frost);
      renderer.render(scene, camera);

      projected.copy(heroAnchor).project(camera);
      return {
        x: (projected.x + 1) / 2,
        y: (1 - projected.y) / 2,
        onScreen: projected.z < 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95,
      };
    },

    dispose() {
      for (const d of disposables) d.dispose();
      crystals.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
