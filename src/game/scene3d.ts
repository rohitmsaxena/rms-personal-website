import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BANNERS,
  BIRD_HEIGHT,
  centerAt,
  FALL_RUN,
  FLIP_TIME,
  halfWidth,
  islandAt,
  LAST_BANNER,
  level,
  Meteor,
  Obstacle,
  Run,
  RunEvent,
  speedAt,
  Thing,
  Ufo,
  ufoX,
} from "./run";

/** World units per pixel of the game's own coordinates. */
const S = 0.1;
const STEP = 16;
const ROWS = 176;
const BACK = 220;
/** The raft model, bow to stern. */
const RAFT_LENGTH = 5.73;
/** A long lens for the opening shot, so the river looks like a map. */
const TOP_FOV = 18;

/** The opening dive: `k` runs from 0 to 1. The rest is where the page drew its raft. */
export interface Intro {
  k: number;
  x: number;
  y: number;
  /** The page raft's length in pixels. */
  px: number;
}
/** How far ahead the game must lay out the river for it to be drawn. */
export const AHEAD = 2800;
const COLS = 9;
const ISLE = 5;
/** The canyon in cross-section: distance past the bank (px), height (units). */
const WALL: [number, number][] = [
  [0, -0.8],
  [14, 0.7],
  [72, 1.3],
  [118, 15],
  [280, 27],
  [800, 34],
];

type Tick = (time: number, run: Run) => void;
interface Entity {
  obj: THREE.Object3D;
  tick?: Tick;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function grid(rows: number, cols: number) {
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  return index;
}

function paint(
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const std = (color: string, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...more });
const glow = (color: string, opacity = 1) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity === 1,
  });

/** How far a meteor has fallen, from 0 to 1. */
const fallen = (m: Meteor, run: Run) =>
  clamp((run.d - (m.d - 700)) / 560, 0, 1);

export function createScene(canvas: HTMLCanvasElement, calm: boolean) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  // Film-like contrast: brights roll off softly and shade has depth.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const DAY = new THREE.Color("#bfe6ee");
  const scene = new THREE.Scene();
  const sky = DAY.clone();
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 90, 300);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 2200);
  const hemi = new THREE.HemisphereLight("#dcefff", "#6b5a48", 1.15);
  const sun = new THREE.DirectionalLight("#fff1d0", 3.4);
  sun.position.set(-50, 80, 40);
  scene.add(hemi, sun);

  // ---- River, canyon and islands: strips rebuilt as the raft moves ----

  const waterGeo = new THREE.BufferGeometry();
  const wPos = new Float32Array(ROWS * COLS * 3);
  const wInfo = new Float32Array(ROWS * COLS * 3);
  waterGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3));
  waterGeo.setAttribute("aInfo", new THREE.BufferAttribute(wInfo, 3));
  waterGeo.setIndex(grid(ROWS, COLS));
  const waterMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uMode: { value: new THREE.Vector4(0, 0, 0, 0) },
      uEye: { value: 10 },
      uFog: { value: sky },
      uNear: { value: 70 },
      uFar: { value: 245 },
    },
    vertexShader: `
      attribute vec3 aInfo;
      uniform float uTime;
      varying vec3 vInfo;
      varying float vDepth;
      void main() {
        vInfo = aInfo;
        vec3 p = position;
        p.y += sin(aInfo.y * 0.9 - uTime * 4.0 + aInfo.x * 5.0) * 0.08 * (1.0 - aInfo.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime, uNear, uFar, uEye;
      uniform vec4 uMode;
      uniform vec3 uFog;
      varying vec3 vInfo;
      varying float vDepth;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float flow = vInfo.y - uTime * 7.0;
        float big = n(vec2(vInfo.x * 3.0, flow * 0.06));
        float streak = smoothstep(0.55, 0.95, n(vec2(vInfo.x * 16.0, flow * 0.09)));
        float edge = smoothstep(0.8, 1.0, abs(vInfo.x)) * (0.55 + 0.45 * n(vec2(vInfo.x * 40.0, flow * 0.5)));
        float chop = smoothstep(0.3, 0.9, n(vec2(vInfo.x * 22.0, flow * 0.7)));
        float foam = clamp(vInfo.z * (0.45 + 0.55 * chop) * 1.4 + edge + streak * 0.16, 0.0, 1.0);
        // Water tilts with its ripples. The flatter the view, the more sky it shows.
        float w0 = n(vec2(vInfo.x * 8.0, flow * 0.3));
        vec2 tilt = vec2(w0 - n(vec2(vInfo.x * 8.0 + 0.35, flow * 0.3)), w0 - n(vec2(vInfo.x * 8.0, flow * 0.3 + 0.35)));
        // uEye is how high the camera is, so looking straight down shows no sky.
        float mirror = clamp(pow(1.0 - min(1.0, uEye / vDepth), 2.0) + tilt.x * 0.9, 0.0, 1.0);
        vec3 col = mix(vec3(0.0, 0.09, 0.12), vec3(0.02, 0.3, 0.33), big);
        vec3 above = mix(uFog, vec3(0.2, 0.42, 0.72), 0.65);
        col = mix(col, above + vec3(0.2, 0.25, 0.3) * tilt.y * 2.0, mirror * 0.38);
        col += vec3(1.0, 0.96, 0.88) * pow(n(vec2(vInfo.x * 30.0, flow * 0.9)), 9.0) * 1.1;
        col = mix(col, vec3(0.94, 1.0, 1.0), foam);
        // Beyond the jobs: stormy and glossy, then lava, a neon void, a rainbow.
        vec3 real = mix(vec3(0.005, 0.035, 0.06), uFog * 1.3 + vec3(0.25, 0.3, 0.4) * tilt.y * 2.0, mirror * 0.9);
        real += vec3(0.75, 0.85, 1.0) * pow(n(vec2(vInfo.x * 30.0, flow * 0.9)), 9.0) * 1.6;
        real += vec3(0.9, 0.95, 1.0) * pow(max(0.0, 1.0 - abs(vInfo.x + tilt.x * 2.0) * 2.2), 3.0) * pow(n(vec2(vInfo.x * 55.0, flow * 1.7)), 5.0) * 1.2;
        real = mix(real, vec3(0.72, 0.8, 0.84), foam * 0.75);
        col = mix(col, real, uMode.x);
        float heat = pow(n(vec2(vInfo.x * 5.0, flow * 0.1)) * n(vec2(vInfo.x * 11.0 + 3.0, flow * 0.23)) * 2.4, 2.0);
        vec3 lava = mix(vec3(0.07, 0.01, 0.0), vec3(1.0, 0.33, 0.02), clamp(heat, 0.0, 1.0))
          + vec3(1.0, 0.9, 0.3) * smoothstep(0.9, 1.5, heat) + foam * vec3(1.0, 0.55, 0.1);
        col = mix(col, lava, uMode.y);
        float lines = max(step(0.93, fract(vInfo.x * 4.0 + 0.5)), step(0.9, fract(flow * 0.07)));
        vec3 grid = vec3(0.01, 0.0, 0.05) + lines * vec3(0.1, 1.0, 0.9) + foam * vec3(0.6, 0.2, 1.0);
        col = mix(col, grid, uMode.z);
        vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (vInfo.y * 0.02 + uTime * 0.25 + vInfo.x * 0.15 + vec3(0.0, 0.33, 0.67)));
        col = mix(col, rainbow * (0.55 + 0.45 * big) + foam * 0.4, uMode.w * 0.85);
        col = mix(col, uFog, smoothstep(uNear, uFar, vDepth));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.frustumCulled = false;
  scene.add(water);

  const land = std("#ffffff", { vertexColors: true, flatShading: true });
  land.side = THREE.DoubleSide;
  // The same land, smoothly shaded, for the less cartoonish universes.
  const value = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const corner = (a: number, b: number) => hash(a * 157.31 + b * 311.7);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = corner(xi, yi) + (corner(xi + 1, yi) - corner(xi, yi)) * sx;
    const low =
      corner(xi, yi + 1) + (corner(xi + 1, yi + 1) - corner(xi, yi + 1)) * sx;
    return top + (low - top) * sy;
  };
  const cloudy = (x: number, y: number) => {
    let sum = 0;
    let size = 0.5;
    for (let octave = 0; octave < 5; octave++) {
      sum += value(x, y) * size;
      x *= 2.03;
      y *= 2.03;
      size /= 2;
    }
    return sum;
  };
  // Textures worked out in the background, a few thousand pixels a frame, so
  // the game doesn't have to wait for them before it starts.
  interface Slow {
    c: CanvasRenderingContext2D;
    image: ImageData;
    shade: (x: number, y: number) => number;
    next: number;
    texture: THREE.CanvasTexture;
  }
  const developing: Slow[] = [];
  const grey = (
    width: number,
    height: number,
    shade: (x: number, y: number) => number,
    start = "#808080",
  ) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext("2d")!;
    c.fillStyle = start;
    c.fillRect(0, 0, width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    developing.push({
      c,
      image: c.getImageData(0, 0, width, height),
      shade,
      next: 0,
      texture,
    });
    return texture;
  };
  function develop(pixels: number) {
    const job = developing[0];
    if (!job) return;
    const { width, height, data } = job.image;
    const end = Math.min(width * height, job.next + pixels);
    for (let i = job.next; i < end; i++) {
      const v = Math.max(
        0,
        Math.min(255, job.shade(i % width, (i / width) | 0)),
      );
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    }
    job.next = end;
    if (end < width * height) return;
    job.c.putImageData(job.image, 0, 0);
    job.texture.needsUpdate = true;
    developing.shift();
  }
  // Layered, pitted rock. Mirrored so it tiles.
  const rockTex = grey(256, 256, (x, y) => {
    const u = Math.abs(x - 128) / 16;
    const v = Math.abs(y - 128) / 16;
    const strata = Math.sin(v * 5 + cloudy(u * 0.6, v * 0.6) * 6) * 0.5 + 0.5;
    return 120 + cloudy(u, v) * 130 + strata * 45 - 60;
  });
  rockTex.wrapS = rockTex.wrapT = THREE.RepeatWrapping;
  const landSmooth = std("#ffffff", {
    vertexColors: true,
    roughness: 0.95,
    map: rockTex,
    bumpMap: rockTex,
    bumpScale: 2.5,
  });
  landSmooth.side = THREE.DoubleSide;
  const smooth = true;
  const strip = (cols: number) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(ROWS * cols * 3);
    const col = new Float32Array(ROWS * cols * 3);
    const uv = new Float32Array(ROWS * cols * 2);
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(grid(ROWS, cols));
    const mesh = new THREE.Mesh(geo, land);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { geo, pos, col, uv, mesh };
  };
  const walls = [strip(WALL.length), strip(WALL.length)];
  const isle = strip(ISLE);

  const SAND = new THREE.Color("#dcc79a");
  const ROCKS = ["#b9683c", "#cf8a57", "#96512f", "#c27548"].map(
    (c) => new THREE.Color(c),
  );
  const RIM = new THREE.Color("#7f9160");
  const GREEN = new THREE.Color("#5e8a55");
  const tint = new THREE.Color();

  // A pine: three tiers.
  const treeGeo = mergeGeometries(
    [
      [1.15, 1.9, 0.95],
      [0.9, 1.7, 2.0],
      [0.6, 1.5, 3.0],
    ].map(([radius, tall, y]) =>
      new THREE.ConeGeometry(radius, tall, 7).translate(0, y, 0),
    ),
  );
  const trees = new THREE.InstancedMesh(
    treeGeo,
    std("#2f6b4f", { flatShading: true }),
    ROWS * 2,
  );
  trees.frustumCulled = false;
  scene.add(trees);
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const vec = new THREE.Vector3();
  const size = new THREE.Vector3();

  let builtAt = NaN;
  let builtWith = -1;

  function rebuild(run: Run, k0: number) {
    let planted = 0;
    const plant = (x: number, y: number, z: number, s: number) => {
      matrix.compose(vec.set(x, y, z), quat, size.set(s, s, s));
      trees.setMatrixAt(planted++, matrix);
    };
    for (let r = 0; r < ROWS; r++) {
      const k = k0 + r;
      const d = k * STEP;
      const center = centerAt(run, d);
      const half = halfWidth(run, d);
      const island = islandAt(run, d);
      const y = level(run, d) * S;
      const z = -d * S;
      let foam = 0;
      for (const fall of run.falls) {
        const past = d - fall.d;
        if (past > -STEP && past < FALL_RUN + 220)
          foam = Math.max(
            foam,
            past < FALL_RUN + STEP ? 1 : 1 - (past - FALL_RUN) / 220,
          );
      }
      for (let c = 0; c < COLS; c++) {
        const share = -1 + (2 * c) / (COLS - 1);
        const i = (r * COLS + c) * 3;
        wPos[i] = (center + share * (half + 10)) * S;
        wPos[i + 1] = y;
        wPos[i + 2] = z;
        wInfo[i] = share;
        wInfo[i + 1] = d * S;
        wInfo[i + 2] = foam;
      }
      walls.forEach((wall, w) => {
        const side = w ? 1 : -1;
        WALL.forEach(([off, h], j) => {
          const rough =
            j >= 3 ? hash(k * 7.31 + j * 13.7 + side * 3.3) - 0.5 : 0;
          const i = (r * WALL.length + j) * 3;
          wall.pos[i] = (center + side * (half + off + rough * 50)) * S;
          wall.pos[i + 1] = y + h + rough * (j === 5 ? 5 : 9);
          wall.pos[i + 2] = z + rough * 1.5;
          const shade = 0.82 + 0.3 * hash(k * 3.7 + j * 5.1 + side);
          if (j < 3) tint.copy(SAND);
          else if (j === 5) tint.copy(RIM);
          else tint.copy(ROCKS[Math.floor(hash(k * 1.3 + j * 9.9 + side) * 4)]);
          tint.multiplyScalar(shade).toArray(wall.col, i);
          wall.uv[(i / 3) * 2] = j * 0.8;
          wall.uv[(i / 3) * 2 + 1] = k * 0.11;
        });
        if (k % 2 === 0 && hash(k * 5.17 + side) > 0.45)
          plant(
            (center + side * (half + 28 + hash(k * 2.9 + side) * 34)) * S,
            y + 0.9,
            z,
            0.8 + hash(k * 8.3 + side) * 1.1,
          );
      });
      for (let c = 0; c < ISLE; c++) {
        const share = -1 + (2 * c) / (ISLE - 1);
        const i = (r * ISLE + c) * 3;
        const dome = (1 - share * share) * (1.4 + island * S * 0.35);
        isle.pos[i] = (center + share * island) * S;
        isle.pos[i + 1] =
          island > 3 ? y - 0.5 + dome + hash(k * 4.1 + c) * 0.7 : y - 2;
        isle.pos[i + 2] = z;
        tint
          .copy(c === 0 || c === ISLE - 1 ? SAND : c === 2 ? GREEN : ROCKS[1])
          .multiplyScalar(0.85 + 0.25 * hash(k * 6.3 + c))
          .toArray(isle.col, i);
        isle.uv[(i / 3) * 2] = c * 0.5;
        isle.uv[(i / 3) * 2 + 1] = k * 0.11;
      }
      if (island > 45 && k % 2 === 0)
        plant(
          (center + (hash(k * 1.9) - 0.5) * island) * S,
          y + 1.4 + island * S * 0.2,
          z,
          1 + hash(k * 7.7) * 1.3,
        );
    }
    trees.count = planted;
    trees.instanceMatrix.needsUpdate = true;
    waterGeo.attributes.position.needsUpdate = true;
    waterGeo.attributes.aInfo.needsUpdate = true;
    for (const part of [...walls, isle]) {
      part.geo.attributes.position.needsUpdate = true;
      part.geo.attributes.color.needsUpdate = true;
      part.geo.attributes.uv.needsUpdate = true;
      part.mesh.material = smooth ? landSmooth : land;
      if (smooth) part.geo.computeVertexNormals();
    }
  }

  // ---- Sky ----

  const heavens = new THREE.Group();
  scene.add(heavens);
  const starPos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const a = hash(i) * Math.PI * 2;
    const up = 0.08 + hash(i + 0.5) * 0.9;
    const flat = Math.sqrt(1 - up * up);
    starPos.set(
      [Math.cos(a) * flat * 600, up * 600, Math.sin(a) * flat * 600],
      i * 3,
    );
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: "#ffffff",
    size: 2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    fog: false,
  });
  const orb = new THREE.SphereGeometry(1, 24, 16);
  const sunMat = new THREE.MeshBasicMaterial({
    color: "#fff7d1",
    fog: false,
    transparent: true,
  });
  const moonMat = new THREE.MeshBasicMaterial({
    color: "#f4f1de",
    fog: false,
    transparent: true,
    opacity: 0,
  });
  const sunBall = new THREE.Mesh(orb, sunMat);
  sunBall.position.set(-230, 300, -620);
  sunBall.scale.setScalar(34);
  const moon = new THREE.Mesh(orb, moonMat);
  moon.position.set(190, 260, -640);
  moon.scale.setScalar(26);
  heavens.add(new THREE.Points(starGeo, starMat), sunBall, moon);

  const clouds = new THREE.MeshBasicMaterial({
    alphaMap: grey(
      512,
      256,
      (x, y) => {
        const u = Math.abs(x - 256) / 35;
        const v = y / 35;
        const billow = cloudy(u + cloudy(u * 0.5, v * 0.5) * 2.5, v);
        return Math.max(0, billow - 0.46) * 700 * (0.5 + y / 400);
      },
      "#000000",
    ),
    side: THREE.BackSide,
    fog: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const gradient = paint(4, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#2f6fc4");
    g.addColorStop(0.36, "#7fb4e6");
    g.addColorStop(0.5, "#e3f1f9");
    g.addColorStop(1, "#ffffff");
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 256);
  });
  const vault = new THREE.MeshBasicMaterial({
    map: gradient,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 16), vault);
  skyDome.renderOrder = -2;
  heavens.add(skyDome);
  const cloudTint = new THREE.Color("#ffffff");
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), clouds);
  dome.renderOrder = -1;
  heavens.add(dome);
  const RAIN = new THREE.Color("#a9c4dc");

  // ---- Particles ----

  const P = 700;
  const pPos = new Float32Array(P * 3).fill(-9999);
  const pCol = new Float32Array(P * 3);
  const pVel = new Float32Array(P * 3);
  const pLife = new Float32Array(P);
  const pGrav = new Float32Array(P);
  let pNext = 0;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  const dot = paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.8)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const points = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({
      size: 1.3,
      map: dot,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  points.frustumCulled = false;
  scene.add(points);
  const WHITE = new THREE.Color("#ffffff");
  const FIRE = new THREE.Color("#ff7a2e");
  const SMOKE = new THREE.Color("#6d6460");
  const PARTY = ["#ffc21a", "#ff6b4a", "#9be564", "#7fd4ff", "#ffffff"].map(
    (c) => new THREE.Color(c),
  );

  function spark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    color: THREE.Color,
    gravity = 1,
  ) {
    const i = pNext * 3;
    pPos[i] = x;
    pPos[i + 1] = y;
    pPos[i + 2] = z;
    pVel[i] = vx;
    pVel[i + 1] = vy;
    pVel[i + 2] = vz;
    color.toArray(pCol, i);
    pLife[pNext] = life;
    pGrav[pNext] = gravity;
    pNext = (pNext + 1) % P;
  }
  function splash(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    color = WHITE,
  ) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      spark(
        x,
        y + 0.3,
        z,
        Math.cos(a) * v,
        speed * (0.5 + Math.random()),
        Math.sin(a) * v,
        0.5 + Math.random() * 0.6,
        color,
      );
    }
  }
  function firework(x: number, y: number, z: number) {
    const color = PARTY[Math.floor(Math.random() * PARTY.length)];
    for (let i = 0; i < 60; i++) {
      vec.randomDirection().multiplyScalar(10 + Math.random() * 8);
      spark(x, y, z, vec.x, vec.y, vec.z, 1 + Math.random() * 0.6, color, 0.25);
    }
  }
  let pending: { at: number; run: () => void }[] = [];

  // ---- Things on the river ----

  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const p = rockGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // Same push for vertices that share a corner, so the rock stays closed.
      const key = p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7;
      const push = 0.8 + hash(key) * 0.4;
      p.setXYZ(i, p.getX(i) * push, p.getY(i) * push, p.getZ(i) * push);
    }
  }
  const rockMat = std("#8d9a9c", { flatShading: true });
  const hotMat = std("#3a2c28", {
    flatShading: true,
    emissive: "#ff4a12",
    emissiveIntensity: 0.9,
  });
  const foamMat = glow("#ffffff", 0.7);
  // The rule of the river: a red ring means dodge it, a green glow means grab it.
  const dangerMat = glow("#ff2d2d", 0.8);
  const goodMat = glow("#39ff88", 0.95);
  dangerMat.toneMapped = goodMat.toneMapped = false;
  const beamGeo = new THREE.CylinderGeometry(1.5, 1.5, 11, 16, 1, true);
  const goodBeam = new THREE.MeshBasicMaterial({
    color: "#39ff88",
    transparent: true,
    opacity: 0.2,
    toneMapped: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const ringGeo = new THREE.RingGeometry(1.05, 1.45, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ball = new THREE.SphereGeometry(1, 20, 14);
  const woodMat = std("#8a6240");
  const barkMat = std("#6f4d31");
  const yellow = std("#ffc21a", { roughness: 0.45 });
  const white = std("#ffffff", { roughness: 0.5 });
  const red = std("#ff5a3c", { roughness: 0.5 });
  const purple = std("#6d2c91", {
    roughness: 0.4,
    emissive: "#2a0845",
    emissiveIntensity: 0.6,
  });
  const stripes = paint(128, 8, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? "#ffffff" : "#ff5a3c";
      c.fillRect(i * 16, 0, 16, 8);
    }
  });
  const spiral = paint(256, 256, (c) => {
    c.fillStyle = "rgba(4,30,38,0.75)";
    c.beginPath();
    c.arc(128, 128, 126, 0, 7);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineCap = "round";
    for (let arm = 0; arm < 3; arm++) {
      c.beginPath();
      for (let t = 0; t < 1; t += 0.02) {
        const a = arm * 2.1 + t * 7;
        const r = 14 + t * 108;
        c.lineWidth = 2 + t * 5;
        c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      }
      c.stroke();
    }
    c.fillStyle = "#01141a";
    c.beginPath();
    c.arc(128, 128, 16, 0, 7);
    c.fill();
  });

  const at = (obj: THREE.Object3D, run: Run, x: number, d: number, up = 0) =>
    obj.position.set(x * S, level(run, d) * S + up, -d * S);
  const part = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    parent.add(mesh);
    return mesh;
  };

  // Each job's stretch of river has its own junk in the water.
  const labels = new Map<string, THREE.MeshStandardMaterial>();
  function sign(text: string, bg: string, fg: string, wide: boolean) {
    const key = text + bg + wide;
    if (!labels.has(key)) {
      const lines = wide ? [text] : text.split(" ");
      const map = paint(wide ? 512 : 256, wide ? 128 : 256, (c) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, 512, 256);
        c.fillStyle = fg;
        const px = wide ? 70 : lines.length > 1 ? 62 : 120;
        c.font = `800 ${px}px "Overpass Variable", sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        lines.forEach((line, n) =>
          c.fillText(
            line,
            wide ? 256 : 128,
            (wide ? 68 : 134) + (n - (lines.length - 1) / 2) * px * 1.05,
            wide ? 480 : 230,
          ),
        );
      });
      labels.set(key, std("#ffffff", { map }));
    }
    return labels.get(key)!;
  }
  const halves = paint(8, 8, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 8, 8);
    c.fillStyle = "#e0382b";
    c.fillRect(0, 0, 8, 4);
  });
  halves.magFilter = THREE.NearestFilter;
  const pillMat = std("#ffffff", { map: halves, roughness: 0.35 });
  const gold = std("#e8b923", { metalness: 0.6, roughness: 0.35 });
  const panel = std("#1d4ed8", { metalness: 0.4, roughness: 0.3 });
  const cloudMat = std("#3f4654", { flatShading: true });

  const tones = new Map<string, THREE.MeshStandardMaterial>();
  const tone = (
    color: string,
    more: THREE.MeshStandardMaterialParameters = {},
  ) => {
    const key = color + JSON.stringify(more);
    if (!tones.has(key)) tones.set(key, std(color, more));
    return tones.get(key)!;
  };
  const lit = (color: string) =>
    tone("#111111", { emissive: color, emissiveIntensity: 1.6 });
  const box = (w: number, h: number, d: number) =>
    new THREE.BoxGeometry(w, h, d);
  const cyl = (top: number, bottom: number, h: number, sides = 14) =>
    new THREE.CylinderGeometry(top, bottom, h, sides);
  const put = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const mesh = part(geo, mat, parent);
    mesh.position.set(x, y, z);
    return mesh;
  };

  interface Model {
    obj: THREE.Group;
    tick?: (time: number) => void;
  }

  /**
   * Something from one of the jobs, about two units across, sitting on the
   * water. Each job has two. Returns nothing for a plain stretch of river.
   */
  function relic(zone: number, variant: number): Model | undefined {
    const g = new THREE.Group();
    const alt = variant === 1;
    if (variant === 2) {
      const odd = oddity(zone, g);
      if (odd) return { obj: g, tick: odd === true ? undefined : odd };
    }
    if (zone === 0 && !alt) {
      // eMetric, test scores: an apple for the teacher.
      put(ball, tone("#d62828", { roughness: 0.35 }), g, 0, 0.8).scale.set(
        1,
        0.9,
        1,
      );
      put(cyl(0.06, 0.06, 0.5, 6), barkMat, g, 0, 1.8);
      put(ball, tone("#3f9b4b"), g, 0.28, 1.9).scale.set(0.34, 0.08, 0.2);
    } else if (zone === 0) {
      // A stack of textbooks.
      ["#2563eb", "#16a34a", "#d62828"].forEach((color, i) => {
        put(
          box(1.8, 0.42, 1.3),
          tone(color),
          g,
          0,
          0.25 + i * 0.46,
        ).rotation.y = i * 0.35;
        put(box(1.7, 0.3, 1.2), white, g, 0.06, 0.25 + i * 0.46).rotation.y =
          i * 0.35;
      });
    } else if (zone === 1 && !alt) {
      // HEB pharmacy: a pill.
      const pill = put(
        new THREE.CapsuleGeometry(0.6, 1.2, 6, 14),
        pillMat,
        g,
        0,
        0.35,
      );
      pill.rotation.z = Math.PI / 2 + 0.2;
    } else if (zone === 1) {
      // A shopping cart that got away.
      const cart = new THREE.Group();
      g.add(cart);
      put(
        box(1.7, 0.9, 1.1),
        tone("#cbd5e1", {
          metalness: 0.7,
          roughness: 0.3,
          transparent: true,
          opacity: 0.6,
        }),
        cart,
        0,
        1,
      );
      put(
        box(1.7, 0.08, 1.1),
        tone("#64748b", { metalness: 0.7 }),
        cart,
        0,
        0.55,
      );
      put(cyl(0.07, 0.07, 1.2, 8), red, cart, -1, 1.55).rotation.x =
        Math.PI / 2;
      for (const x of [-0.65, 0.65])
        for (const z of [-0.45, 0.45])
          put(ball, tone("#1f2937"), cart, x, 0.25, z).scale.setScalar(0.2);
      cart.rotation.z = 0.3;
    } else if (zone === 2 && !alt) {
      // iHeartMedia, radio: a boombox.
      put(box(2, 1.05, 0.65), tone("#1f2937"), g, 0, 0.75);
      for (const x of [-0.58, 0.58]) {
        put(
          cyl(0.38, 0.38, 0.1, 20),
          tone("#9ca3af", { metalness: 0.6 }),
          g,
          x,
          0.75,
          0.33,
        ).rotation.x = Math.PI / 2;
        put(
          cyl(0.16, 0.16, 0.12, 14),
          tone("#111827"),
          g,
          x,
          0.75,
          0.34,
        ).rotation.x = Math.PI / 2;
      }
      put(box(0.5, 0.2, 0.05), lit("#ffc21a"), g, 0, 1.05, 0.34);
      put(cyl(0.03, 0.03, 1.3, 6), white, g, 0.8, 1.8).rotation.z = -0.4;
      put(
        new THREE.TorusGeometry(0.55, 0.06, 6, 16, Math.PI),
        tone("#9ca3af"),
        g,
        0,
        1.25,
      );
    } else if (zone === 2) {
      // An ON AIR light.
      put(box(2.1, 0.95, 0.35), tone("#7f1d1d"), g, 0, 0.9);
      put(
        box(1.9, 0.75, 0.05),
        sign("ON AIR", "#ff3b30", "#ffffff", true),
        g,
        0,
        0.9,
        0.2,
      );
      put(cyl(0.08, 0.08, 0.6, 6), tone("#374151"), g, 0, 0.2);
      g.rotation.z = 0.12;
    } else if (zone === 3 && !alt) {
      // Target, IoT onboarding: a smart speaker that won't pair.
      put(
        cyl(0.72, 0.8, 1.5, 20),
        tone("#111827", { roughness: 0.5 }),
        g,
        0,
        0.75,
      );
      const ring = put(
        new THREE.TorusGeometry(0.66, 0.08, 8, 24),
        glow("#ff3b30"),
        g,
        0,
        1.5,
      );
      ring.rotation.x = Math.PI / 2;
      return { obj: g, tick: (time) => (ring.visible = time % 0.8 < 0.5) };
    } else if (zone === 3) {
      // A router, blinking.
      put(box(1.9, 0.42, 1.1), white, g, 0, 0.5);
      for (const x of [-0.75, 0, 0.75])
        put(
          cyl(0.05, 0.05, 1.3, 6),
          tone("#111827"),
          g,
          x,
          1.3,
          -0.35,
        ).rotation.x = -0.2;
      const lamps = [-0.6, -0.3, 0, 0.3].map((x) => {
        const lamp = put(ball, glow("#39ff14"), g, x, 0.5, 0.56);
        lamp.scale.setScalar(0.07);
        return lamp;
      });
      return {
        obj: g,
        tick: (time) =>
          lamps.forEach(
            (lamp, i) => (lamp.visible = Math.sin(time * 9 + i * 2) > -0.2),
          ),
      };
    } else if (zone === 4 && !alt) {
      // Revacomm, Air Force mission planning: a jet, nose down in the river.
      const jet = new THREE.Group();
      g.add(jet);
      const grey = tone("#94a3b8", { metalness: 0.5, roughness: 0.4 });
      put(cyl(0.34, 0.34, 2, 12), grey, jet, 0, 0.6);
      put(new THREE.ConeGeometry(0.34, 0.9, 12), grey, jet, 0, 2.05);
      put(
        ball,
        tone("#0f172a", { roughness: 0.1 }),
        jet,
        0,
        1.3,
        0.25,
      ).scale.set(0.24, 0.5, 0.24);
      put(box(2.7, 0.9, 0.08), grey, jet, 0, 0.3);
      put(box(1.2, 0.5, 0.08), grey, jet, 0, -0.45);
      put(box(0.08, 0.6, 0.7), grey, jet, 0, -0.35, -0.4);
      put(cyl(0.2, 0.26, 0.2, 10), lit("#ff7a2e"), jet, 0, -0.45);
      jet.rotation.set(0.3, 0, Math.PI - 0.35);
      jet.position.y = 1.5;
    } else if (zone === 4) {
      // The pilots' tablet, dropped.
      const slab = put(box(1.55, 2.1, 0.12), tone("#111827"), g, 0, 1);
      put(box(1.38, 1.9, 0.02), lit("#3b82f6"), slab, 0, 0, 0.07);
      put(box(0.9, 0.12, 0.02), white, slab, -0.15, 0.6, 0.085);
      put(box(1.1, 0.12, 0.02), white, slab, -0.05, 0.3, 0.085);
      put(box(0.7, 0.12, 0.02), white, slab, -0.25, 0, 0.085);
      slab.rotation.set(-0.3, 0.2, 0.15);
    } else if (zone === 5 && !alt) {
      // XeroShoes: one enormous sandal.
      const sandal = new THREE.Group();
      g.add(sandal);
      put(ball, tone("#c8a27a"), sandal, 0, 0.3).scale.set(0.8, 0.16, 1.55);
      put(ball, tone("#3f3f46"), sandal, 0, 0.2).scale.set(0.82, 0.1, 1.58);
      for (const z of [-0.6, 0.3])
        put(
          new THREE.TorusGeometry(0.66, 0.08, 6, 16, Math.PI),
          tone("#111827"),
          sandal,
          0,
          0.32,
          z,
        );
      put(
        cyl(0.05, 0.05, 0.9, 6),
        tone("#111827"),
        sandal,
        0,
        0.55,
        -0.95,
      ).rotation.x = -0.9;
      sandal.rotation.set(0.1, 0.5, 0.15);
    } else if (zone === 5) {
      // Bare metal: a server rack, going under.
      const rack = put(
        box(1.15, 2.5, 1.15),
        tone("#374151", { metalness: 0.5 }),
        g,
        0,
        1,
      );
      for (let i = 0; i < 6; i++)
        put(
          box(0.85, 0.07, 0.02),
          glow(i % 3 ? "#39ff14" : "#ffc21a"),
          rack,
          0,
          0.9 - i * 0.33,
          0.585,
        );
      rack.rotation.set(0.1, 0.3, 0.3);
    } else if (zone === 6 && !alt) {
      // OneMain, loans: a pile of coins.
      const coin = tone("#e8b923", { metalness: 0.75, roughness: 0.3 });
      for (let i = 0; i < 5; i++)
        put(
          cyl(0.85, 0.85, 0.2, 20),
          coin,
          g,
          hash(i) * 0.3 - 0.15,
          0.15 + i * 0.21,
          hash(i + 9) * 0.3 - 0.15,
        );
      put(cyl(0.85, 0.85, 0.2, 20), coin, g, 0.2, 1.75).rotation.set(
        1.2,
        0.4,
        0,
      );
    } else if (zone === 6) {
      // The terminal the loan system used to run on.
      put(box(1.6, 1.35, 1.4), tone("#d6cfb8"), g, 0, 0.9);
      put(
        box(1.25, 0.9, 0.05),
        sign("COBOL", "#04140a", "#39ff14", true),
        g,
        0,
        1,
        0.72,
      );
      put(box(1.7, 0.2, 0.7), tone("#bdb59c"), g, 0, 0.25, 0.9);
      g.rotation.z = 0.12;
    } else if (zone === 8 && !alt) {
      // Slingshot: a satellite that has lost its way.
      const sat = new THREE.Group();
      g.add(sat);
      put(box(0.9, 0.9, 1.2), gold, sat);
      for (const side of [-1, 1])
        put(box(1.4, 0.08, 0.85), panel, sat, side * 1.2);
      put(new THREE.ConeGeometry(0.45, 0.45, 12, 1, true), white, sat, 0, 0.7);
      sat.position.y = 0.9;
      return { obj: g, tick: (time) => sat.rotation.set(0.3, time * 0.9, 0.2) };
    } else if (zone === 8) {
      // An AI agent, slightly outside its approved parameters.
      const bot = new THREE.Group();
      g.add(bot);
      put(box(1, 1, 0.8), tone("#e5e7eb", { metalness: 0.3 }), bot, 0, 0.6);
      put(box(0.8, 0.6, 0.7), tone("#e5e7eb", { metalness: 0.3 }), bot, 0, 1.5);
      for (const x of [-0.2, 0.2])
        put(ball, glow("#22d3ee"), bot, x, 1.55, 0.36).scale.setScalar(0.1);
      put(cyl(0.03, 0.03, 0.4, 6), tone("#374151"), bot, 0, 2);
      put(ball, glow("#ff3b30"), bot, 0, 2.25).scale.setScalar(0.09);
      const arms = [-1, 1].map((side) => {
        const arm = put(
          cyl(0.09, 0.09, 0.8, 8),
          tone("#9ca3af"),
          bot,
          side * 0.65,
          0.8,
        );
        arm.geometry.translate(0, -0.3, 0);
        return arm;
      });
      return {
        obj: g,
        tick: (time) => {
          bot.position.y = 0.3 + Math.sin(time * 3) * 0.15;
          bot.rotation.y = Math.sin(time * 1.3) * 0.6;
          arms.forEach(
            (arm, i) =>
              (arm.rotation.z =
                (i ? 1 : -1) * (1.9 + Math.sin(time * 9) * 0.5)),
          );
        },
      };
    } else return undefined;
    return { obj: g };
  }

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.45 : 1;
    if (i) starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const goldStar = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.3,
    bevelEnabled: false,
  });

  /**
   * The good thing each job left behind, worth picking up. Returns false on
   * a plain stretch of river, which gets a rubber duck instead.
   */
  function win(zone: number, g: THREE.Group) {
    const green = tone("#16a34a");
    const dark = tone("#10282d");
    if (zone === 0) {
      // eMetric: a trophy for top marks.
      put(cyl(0.75, 0.4, 1, 20), gold, g, 0, 2.2);
      put(cyl(0.12, 0.12, 0.6, 10), gold, g, 0, 1.45);
      put(cyl(0.55, 0.65, 0.3, 20), dark, g, 0, 1.05);
      for (const side of [-1, 1])
        put(
          new THREE.TorusGeometry(0.32, 0.07, 8, 16),
          gold,
          g,
          side * 0.8,
          2.25,
        );
    } else if (zone === 1) {
      // HEB pharmacy: a prescription, filled.
      put(
        cyl(0.6, 0.6, 1.2, 20),
        tone("#f59e0b", { transparent: true, opacity: 0.85, roughness: 0.2 }),
        g,
        0,
        1.6,
      );
      put(cyl(0.66, 0.66, 0.4, 20), white, g, 0, 2.4);
      put(cyl(0.61, 0.61, 0.55, 20), white, g, 0, 1.6);
    } else if (zone === 2) {
      // iHeartMedia: a golden note.
      for (const x of [-0.55, 0.55]) {
        put(ball, gold, g, x, 1.25).scale.set(0.42, 0.32, 0.42);
        put(cyl(0.08, 0.08, 1.5, 8), gold, g, x + 0.36, 1.95);
      }
      put(box(1.25, 0.28, 0.2), gold, g, 0.36, 2.65);
    } else if (zone === 3) {
      // Target: a device that onboarded itself, first time.
      put(cyl(0.7, 0.75, 1.1, 24), white, g, 0, 1.6);
      const ring = put(
        new THREE.TorusGeometry(0.64, 0.09, 8, 24),
        glow("#39ff88"),
        g,
        0,
        2.16,
      );
      ring.rotation.x = Math.PI / 2;
      put(cyl(0.3, 0.3, 0.05, 16), lit("#39ff88"), g, 0, 2.17);
    } else if (zone === 4) {
      // Revacomm: a flight helmet.
      put(ball, white, g, 0, 1.8).scale.setScalar(0.85);
      const visor = put(
        ball,
        tone("#0f172a", { roughness: 0.05, metalness: 0.6 }),
        g,
        0,
        1.75,
        -0.28,
      );
      visor.scale.set(0.74, 0.42, 0.66);
      put(box(0.2, 0.5, 1.5), red, g, 0, 2.4);
    } else if (zone === 5) {
      // XeroShoes: a piece of the cloud.
      put(ball, white, g, -0.6, 1.7).scale.setScalar(0.7);
      put(ball, white, g, 0.1, 1.9).scale.setScalar(0.9);
      put(ball, white, g, 0.8, 1.65).scale.setScalar(0.6);
      put(ball, white, g, 0.1, 1.55, 0.4).scale.setScalar(0.6);
    } else if (zone === 6) {
      // OneMain: money saved, by the bundle.
      [0, 1, 2].forEach((i) => {
        const y = 1.3 + i * 0.5;
        const turn = (i - 1) * 0.25;
        put(box(1.6, 0.46, 0.9), green, g, 0, y).rotation.y = turn;
        put(box(0.4, 0.48, 0.92), tone("#bbf7d0"), g, 0, y).rotation.y = turn;
      });
    } else if (zone === 8) {
      // Slingshot: tokens saved.
      put(new THREE.OctahedronGeometry(0.85), lit("#22d3ee"), g, 0, 1.8);
      put(
        new THREE.TorusGeometry(1.15, 0.06, 6, 28),
        glow("#22d3ee"),
        g,
        0,
        1.8,
      ).rotation.x = 1.2;
    } else return false;
    return true;
  }

  /** A third thing to dodge for each job, so a stretch isn't all the same. */
  function oddity(zone: number, g: THREE.Group): Model["tick"] | boolean {
    const orange = tone("#f97316");
    if (zone === 0) {
      // A failing grade, in block capitals.
      const letter = new THREE.Group();
      g.add(letter);
      put(box(0.6, 2.6, 0.7), red, letter, -0.5, 1.3);
      put(box(1.5, 0.6, 0.7), red, letter, 0.25, 2.3);
      put(box(1.1, 0.55, 0.7), red, letter, 0.05, 1.35);
      letter.rotation.set(0, 0.3, 0.12);
    } else if (zone === 1) {
      // A wet floor sign.
      for (const side of [-1, 1])
        put(box(1.3, 2, 0.22), yellow, g, 0, 1, side * 0.4).rotation.x =
          side * -0.32;
    } else if (zone === 2) {
      // A radio mast.
      put(new THREE.ConeGeometry(0.55, 3.8, 4), red, g, 0, 1.9);
      for (const y of [1, 2.2]) put(cyl(0.3, 0.42, 0.4, 4), white, g, 0, y);
      const lamp = put(ball, glow("#ff2d2d"), g, 0, 3.9);
      lamp.scale.setScalar(0.16);
      return (time) => (lamp.visible = time % 1 < 0.5);
    } else if (zone === 3) {
      // A smart fridge with opinions.
      put(box(1.3, 2.6, 1.2), white, g, 0, 1.3);
      put(box(0.6, 0.8, 0.02), lit("#3b82f6"), g, 0.2, 1.95, 0.61);
      put(cyl(0.05, 0.05, 1.4, 6), tone("#64748b"), g, -0.45, 1.4, 0.64);
      g.rotation.z = 0.15;
    } else if (zone === 4) {
      // A runway cone.
      put(box(1.9, 0.12, 1.9), orange, g, 0, 0.3);
      put(new THREE.ConeGeometry(0.8, 2, 16), orange, g, 0, 1.3);
      put(cyl(0.44, 0.58, 0.35, 16), white, g, 0, 1.2);
    } else if (zone === 5) {
      // A box from the big move.
      put(box(1.7, 1.4, 1.4), tone("#b98a5e"), g, 0, 0.7).rotation.z = 0.12;
      put(box(0.3, 1.43, 1.43), tone("#e6c9a0"), g, 0, 0.7).rotation.z = 0.12;
    } else if (zone === 6) {
      // A piggy bank.
      const pink = tone("#f9a8d4", { roughness: 0.4 });
      put(ball, pink, g, 0, 1).scale.set(1, 0.9, 1.25);
      put(cyl(0.32, 0.32, 0.3, 14), tone("#f472b6"), g, 0, 1, 1.25).rotation.x =
        Math.PI / 2;
      for (const x of [-0.45, 0.45]) {
        put(new THREE.ConeGeometry(0.2, 0.4, 4), pink, g, x, 1.9, 0.6);
        for (const z of [-0.6, 0.6])
          put(cyl(0.16, 0.16, 0.5, 8), pink, g, x, 0.2, z);
      }
      put(box(0.5, 0.05, 0.12), tone("#10282d"), g, 0, 1.92);
    } else if (zone === 8) {
      // A spent booster.
      put(cyl(0.55, 0.55, 2.8, 16), white, g, 0, 0.6).rotation.z = Math.PI / 2;
      for (const x of [-0.7, 0.5])
        put(cyl(0.57, 0.57, 0.25, 16), tone("#10282d"), g, x, 0.6).rotation.z =
          Math.PI / 2;
      put(
        new THREE.ConeGeometry(0.5, 0.7, 14, 1, true),
        tone("#475569"),
        g,
        -1.7,
        0.6,
      ).rotation.z = -Math.PI / 2;
    } else return false;
    return true;
  }

  /** The long things: built along x, `len` units end to end. */
  function longRelic(
    zone: number,
    len: number,
    g: THREE.Group,
  ): Tick | boolean {
    if (zone === 3) {
      // A workflow, stuck halfway.
      put(cyl(0.1, 0.1, len, 6), tone("#475569"), g, 0, 0.6).rotation.z =
        Math.PI / 2;
      [-0.38, 0.38].forEach((x) =>
        put(box(1.5, 1, 1), tone("#bfdbfe"), g, x * len, 0.6),
      );
      put(box(1, 1, 1), yellow, g, 0, 0.6).rotation.z = Math.PI / 4;
      return true;
    }
    if (zone === 4) {
      // A paper plane made from a mission plan.
      const plane = put(new THREE.ConeGeometry(1.5, len, 3), white, g, 0, 0.45);
      plane.rotation.z = Math.PI / 2;
      plane.scale.z = 0.22;
      put(box(len * 0.9, 0.5, 0.06), tone("#e2e8f0"), g, 0, 0.3);
      return true;
    }
    if (zone === 5) {
      put(box(len, 1, 1.3), tone("#374151", { metalness: 0.5 }), g, 0, 0.45);
      for (let x = -len / 2 + 0.5; x < len / 2; x += 0.9)
        put(
          box(0.5, 0.06, 0.06),
          glow(x % 2 > 1 ? "#ffc21a" : "#39ff14"),
          g,
          x,
          0.97,
          0.4,
        );
      return true;
    }
    if (zone === 6) {
      // Red tape, still on the roll.
      const tape = tone("#d62828", { roughness: 0.4 });
      put(box(len, 0.1, 0.9), tape, g, -0.4, 0.3);
      put(cyl(0.75, 0.75, 0.9, 20), tape, g, len / 2 - 0.5, 0.75).rotation.x =
        Math.PI / 2;
      put(cyl(0.3, 0.3, 0.92, 14), white, g, len / 2 - 0.5, 0.75).rotation.x =
        Math.PI / 2;
      return true;
    }
    if (zone === 8) {
      // A token limit: a fence of spinning tokens.
      put(cyl(0.12, 0.12, len, 6), glow("#b388ff"), g, 0, 0.9).rotation.z =
        Math.PI / 2;
      const tokens: THREE.Mesh[] = [];
      for (let x = -len / 2 + 0.6; x <= len / 2 - 0.5; x += 1.7)
        tokens.push(
          put(new THREE.OctahedronGeometry(0.65), lit("#8b5cf6"), g, x, 0.9),
        );
      return (time) =>
        tokens.forEach((token, i) => (token.rotation.y = time * 3 + i));
    }
    return false;
  }

  /** Which job's stretch a point is in. Past the last gate, anything goes. */
  function zoneOf(d: number) {
    let zone = -1;
    for (const banner of BANNERS) if (banner.d <= d) zone += 1;
    return zone >= BANNERS.length - 1 ? Math.floor(hash(d) * 9) : zone;
  }

  function makeObstacle(o: Obstacle, run: Run): Entity {
    const g = new THREE.Group();
    at(g, run, o.x, o.d);
    const zone = zoneOf(o.d);
    const foam = (r: number) => {
      const ring = part(ringGeo, dangerMat, g);
      ring.scale.setScalar(r);
      ring.position.y = 0.12;
    };

    if (o.kind === "cloud") {
      const r = o.r * S;
      g.position.y += BIRD_HEIGHT * S;
      for (let i = 0; i < 6; i++) {
        const puff = part(rockGeo, cloudMat, g);
        puff.scale.setScalar(r * (0.5 + hash(o.d + i) * 0.4));
        puff.position.set(
          (hash(o.d + i * 3.1) - 0.5) * r * 1.5,
          (hash(o.d + i * 5.3) - 0.5) * r * 0.6,
          (hash(o.d + i * 7.7) - 0.5) * r,
        );
      }
      const bolt = new THREE.Group();
      g.add(bolt);
      [0.5, -0.5, 0.5].forEach((lean, i) => {
        const piece = part(
          new THREE.BoxGeometry(0.35, 2.2, 0.35),
          glow("#ffe14a"),
          bolt,
        );
        piece.rotation.z = lean;
        piece.position.set(lean * 0.9, -r * 0.7 - i * 1.8, 0);
      });
      return {
        obj: g,
        tick: (time) =>
          (bolt.visible = calm || hash(Math.floor(time * 9) + o.d) > 0.45),
      };
    }

    if (o.kind === "rock") {
      const r = o.r * S * 1.12;
      foam(r);
      const model = o.hot ? undefined : relic(zone, Math.floor(o.seed) % 3);
      if (model) {
        model.obj.scale.setScalar(r * 0.95);
        model.obj.rotation.y = (hash(o.seed) - 0.5) * 0.9;
        g.add(model.obj);
        return { obj: g, tick: model.tick };
      }
      const rock = part(rockGeo, o.hot ? hotMat : rockMat, g);
      rock.scale.set(r, r * 0.95, r);
      rock.rotation.set(o.seed, o.seed * 2, o.seed * 3);
      rock.position.y = r * 0.2;
      if (!o.hot) return { obj: g };
      return {
        obj: g,
        tick: () => {
          if (Math.random() < 0.35)
            spark(
              g.position.x + (Math.random() - 0.5) * r,
              g.position.y + r,
              g.position.z,
              0,
              4 + Math.random() * 3,
              0,
              1.1,
              SMOKE,
              -0.05,
            );
        },
      };
    }

    if (o.kind === "log") {
      const len = o.half * 2 * S;
      g.rotation.y = o.tilt;
      const warn = part(new THREE.PlaneGeometry(len + 1.8, 3.6), dangerMat, g);
      warn.rotation.x = -Math.PI / 2;
      warn.position.y = 0.1;
      const lying = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0) => {
        geo.rotateZ(Math.PI / 2);
        const mesh = part(geo, mat, g);
        mesh.position.set(x, 0.35, 0);
        return mesh;
      };
      const special = longRelic(zone, len, g);
      if (special) {
        return { obj: g, tick: special === true ? undefined : special };
      } else if (zone === 0) {
        // A pencil, sharpened.
        lying(new THREE.CylinderGeometry(0.8, 0.8, len * 0.8, 6), yellow);
        lying(
          new THREE.CylinderGeometry(0.8, 0.8, len * 0.1, 6),
          std("#ff8fab"),
          -len * 0.45,
        );
        lying(
          new THREE.ConeGeometry(0.8, len * 0.12, 6),
          std("#e6c9a0"),
          len * 0.46,
        ).rotation.z = Math.PI;
      } else if (zone === 1) {
        lying(new THREE.CapsuleGeometry(0.9, len - 1.8, 4, 10), std("#d9a55b"));
      } else if (zone === 2) {
        // A microphone, dropped.
        lying(
          new THREE.CylinderGeometry(0.5, 0.65, len * 0.8, 10),
          std("#1f2937"),
        );
        part(
          ball,
          std("#9ca3af", { metalness: 0.6, roughness: 0.4 }),
          g,
        ).position.set(len * 0.45, 0.45, 0);
        g.children[g.children.length - 1].scale.setScalar(1.25);
      } else {
        lying(new THREE.CylinderGeometry(0.95, 0.95, len, 10), woodMat);
        const stub = part(
          new THREE.CylinderGeometry(0.3, 0.4, 1.8, 6),
          barkMat,
          g,
        );
        stub.position.set(len * 0.15, 1, 0);
        stub.rotation.z = -0.5;
      }
      return { obj: g };
    }

    // A tentacle: a stack of blobs that sways.
    const r = o.r * S;
    const blobs = Array.from({ length: 9 }, (_, i) => {
      const blob = part(ball, purple, g);
      blob.scale.setScalar(r * (1 - 0.085 * i));
      return blob;
    });
    foam(r);
    return {
      obj: g,
      tick: (time) =>
        blobs.forEach((blob, i) => {
          const t = i / 8;
          blob.position.set(
            Math.sin(time * 2.2 + o.seed + t * 2) * t * t * 4.5,
            t * 12.5 - 0.5,
            Math.cos(time * 1.7 + o.seed + t * 3) * t * t * 3.5,
          );
        }),
    };
  }

  function makeThing(t: Thing, run: Run): Entity {
    const g = new THREE.Group();
    at(g, run, t.x, t.d);
    if (t.kind === "whirl") {
      const disc = part(
        new THREE.CircleGeometry(t.r * S, 40),
        new THREE.MeshBasicMaterial({
          map: spiral,
          transparent: true,
          depthWrite: false,
        }),
        g,
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.14;
      const rim = part(ringGeo, dangerMat, g);
      rim.scale.setScalar((t.r * S) / 1.25);
      rim.position.y = 0.16;
      return { obj: g, tick: (time) => (disc.rotation.z = time * 2.6) };
    }
    if (t.kind === "surge") {
      const geo = new THREE.CylinderGeometry(
        1.5,
        1.5,
        halfWidth(run, t.d) * 2 * S,
        12,
      );
      geo.rotateZ(Math.PI / 2);
      part(geo, std("#dff7fb", { roughness: 0.3 }), g).position.y = 0.4;
      return { obj: g };
    }
    // Everything from here on is worth having.
    const halo = part(ringGeo, goodMat, g);
    halo.scale.setScalar(t.kind === "duck" ? 1.5 : 2.1);
    halo.position.y = 0.14;
    if (t.kind !== "duck") part(beamGeo, goodBeam, g).position.y = 5.6;
    const bob: Tick = (time) => {
      g.position.y =
        level(run, t.d) * S + 0.25 + Math.sin(time * 3 + t.d) * 0.2;
      g.rotation.y = time * 1.8 + t.d;
    };
    // In a job's stretch the thing to collect is something good from that job.
    if (t.kind === "duck" && win(zoneOf(t.d), g)) return { obj: g, tick: bob };
    if (t.kind === "duck") {
      const body = part(ball, yellow, g);
      body.scale.set(1, 0.85, 1.25);
      body.position.y = 0.6;
      const head = part(ball, yellow, g);
      head.scale.setScalar(0.62);
      head.position.set(0, 1.55, -0.65);
      const beak = part(new THREE.ConeGeometry(0.26, 0.6, 8), red, g);
      beak.rotation.x = -Math.PI / 2;
      beak.position.set(0, 1.5, -1.35);
      for (const side of [-1, 1]) {
        const eye = part(ball, std("#10282d"), g);
        eye.scale.setScalar(0.1);
        eye.position.set(side * 0.3, 1.75, -1.1);
      }
      g.scale.setScalar(1.15);
      return {
        obj: g,
        tick: (time) => {
          g.position.y = level(run, t.d) * S + Math.sin(time * 3 + t.d) * 0.15;
          g.rotation.y = Math.sin(time * 1.5 + t.d) * 0.5;
        },
      };
    }
    if (t.kind === "magnet") {
      const bend = part(
        new THREE.TorusGeometry(0.8, 0.28, 8, 20, Math.PI),
        red,
        g,
      );
      bend.rotation.z = Math.PI;
      bend.position.y = 1.7;
      for (const side of [-1, 1])
        part(cyl(0.28, 0.28, 0.6, 10), white, g).position.set(side * 0.8, 2, 0);
    } else if (t.kind === "clock") {
      // An hourglass.
      const glass = std("#e8fbff", {
        transparent: true,
        opacity: 0.55,
        roughness: 0.1,
      });
      const top = part(new THREE.ConeGeometry(0.7, 1, 16), glass, g);
      top.rotation.x = Math.PI;
      top.position.y = 2.4;
      part(new THREE.ConeGeometry(0.7, 1, 16), glass, g).position.y = 1.4;
      part(new THREE.ConeGeometry(0.45, 0.5, 16), yellow, g).position.y = 1.15;
      for (const y of [0.85, 2.95])
        part(cyl(0.85, 0.85, 0.16, 16), barkMat, g).position.y = y;
      for (const x of [-0.7, 0.7])
        part(cyl(0.06, 0.06, 2.1, 6), barkMat, g).position.set(x, 1.9, 0);
    } else if (t.kind === "paint") {
      const lid = glow("#ff5a3c");
      part(
        new THREE.CylinderGeometry(0.9, 0.75, 1.3, 14),
        std("#cbd5e1", { metalness: 0.5 }),
        g,
      ).position.y = 1.5;
      const top = part(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 14), lid, g);
      top.position.y = 2.2;
      return {
        obj: g,
        tick: (time, now) => {
          bob(time, now);
          lid.color.setHSL((time * 0.6 + t.d) % 1, 0.9, 0.55);
        },
      };
    } else if (t.kind === "feather") {
      for (const side of [-1, 1]) {
        const wing = part(new THREE.ConeGeometry(0.7, 2.6, 3), white, g);
        wing.scale.z = 0.15;
        wing.rotation.z = side * -1.1;
        wing.position.set(side * 1.1, 1.9, 0);
      }
      part(ball, gold, g).position.y = 1.7;
      g.children[g.children.length - 1].scale.setScalar(0.5);
    } else if (t.kind === "life") {
      const ring = part(
        new THREE.TorusGeometry(1.1, 0.42, 10, 32),
        std("#ffffff", { map: stripes, roughness: 0.5 }),
        g,
      );
      ring.position.y = 1.5;
    } else if (t.kind === "bubble") {
      const bubble = part(
        ball,
        std("#e8fbff", { transparent: true, opacity: 0.45, roughness: 0.1 }),
        g,
      );
      bubble.scale.setScalar(1.4);
      bubble.position.y = 1.7;
    } else if (t.kind === "rocket") {
      part(new THREE.CylinderGeometry(0.5, 0.5, 1.8, 12), white, g).position.y =
        1.9;
      part(new THREE.ConeGeometry(0.5, 0.9, 12), red, g).position.y = 3.25;
      for (let i = 0; i < 3; i++) {
        const fin = part(new THREE.BoxGeometry(0.1, 0.8, 0.7), red, g);
        fin.position.set(
          Math.cos((i * Math.PI * 2) / 3) * 0.6,
          1.2,
          Math.sin((i * Math.PI * 2) / 3) * 0.6,
        );
        fin.rotation.y = -(i * Math.PI * 2) / 3;
      }
      part(new THREE.ConeGeometry(0.4, 1, 10), glow("#ffb02e"), g).position.y =
        0.5;
      g.children[g.children.length - 1].rotation.x = Math.PI;
    } else {
      // A ramp: a tilted deck, with the high end downstream.
      const deck = part(new THREE.BoxGeometry(5, 0.4, 5.6), woodMat, g);
      deck.rotation.x = 0.42;
      deck.position.y = 1.1;
      const arrow = part(new THREE.ConeGeometry(1.3, 2.4, 3), yellow, deck);
      arrow.rotation.x = -Math.PI / 2;
      arrow.scale.z = 0.12;
      arrow.position.y = 0.26;
      return { obj: g };
    }
    return { obj: g, tick: bob };
  }

  function makeMeteor(m: Meteor, run: Run): Entity {
    const g = new THREE.Group();
    at(g, run, m.x, m.d);
    const r = (m.r + 6) * S;
    const target = part(
      new THREE.RingGeometry(0.86, 1, 40),
      glow("#ff5a3c"),
      g,
    );
    target.rotation.x = -Math.PI / 2;
    target.position.y = 0.16;
    const shade = part(
      new THREE.CircleGeometry(1, 30),
      glow("#ff5a3c", 0.25),
      g,
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.15;
    shade.scale.setScalar(r);
    const fire = new THREE.Group();
    g.add(fire);
    part(ball, hotMat, fire).scale.setScalar(m.r * S);
    part(ball, glow("#ff7a2e", 0.35), fire).scale.setScalar(m.r * S * 1.7);
    return {
      obj: g,
      tick: (_time, now) => {
        const p = fallen(m, now);
        target.scale.setScalar(r * (1 + (1 - p) * 1.6));
        fire.visible = p > 0;
        fire.position.set((1 - p) * 26, (1 - p) * 70, (1 - p) * -12);
        if (p > 0)
          for (let i = 0; i < 2; i++)
            spark(
              g.position.x + fire.position.x + (Math.random() - 0.5) * 2,
              g.position.y + fire.position.y,
              g.position.z + fire.position.z,
              3,
              6,
              0,
              0.5,
              Math.random() < 0.6 ? FIRE : SMOKE,
              0,
            );
      },
    };
  }

  const beamMat = new THREE.MeshBasicMaterial({
    color: "#ff2d6b",
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  function makeUfo(u: Ufo): Entity {
    const g = new THREE.Group();
    const HOVER = 11;
    const hull = part(
      ball,
      std("#c9d4d6", { metalness: 0.7, roughness: 0.25 }),
      g,
    );
    hull.scale.set(4.8, 1.1, 4.8);
    const dome = part(
      ball,
      std("#9be564", {
        emissive: "#4fae2a",
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.85,
      }),
      g,
    );
    dome.scale.set(2.1, 1.7, 2.1);
    dome.position.y = 0.7;
    const lamps = new THREE.Group();
    g.add(lamps);
    for (let i = 0; i < 8; i++) {
      const lamp = part(ball, glow("#ffc21a"), lamps);
      lamp.scale.setScalar(0.32);
      lamp.position.set(
        Math.cos((i * Math.PI) / 4) * 4,
        -0.35,
        Math.sin((i * Math.PI) / 4) * 4,
      );
    }
    const beam = part(
      new THREE.CylinderGeometry(1.4, 4.3, HOVER, 24, 1, true),
      beamMat,
      g,
    );
    beam.position.y = -HOVER / 2;
    const spot = part(
      new THREE.CircleGeometry(4.3, 30),
      glow("#ff2d2d", 0.5),
      g,
    );
    spot.rotation.x = -Math.PI / 2;
    spot.position.y = -HOVER + 0.18;
    return {
      obj: g,
      tick: (time, now) => {
        const gone = Math.max(0, now.d - u.d - 60) * S;
        g.position.set(
          ufoX(u, now) * S + gone * 2.2,
          level(now, u.d) * S + HOVER + gone * 3 + Math.sin(time * 5) * 0.4,
          -u.d * S,
        );
        lamps.rotation.y = time * 3;
        g.rotation.z = Math.sin(time * 2.3 + u.phase) * 0.06;
        beam.visible = spot.visible = gone === 0;
      },
    };
  }

  // Gates: one per job, hung across the canyon.
  const postGeo = new THREE.CylinderGeometry(0.5, 0.7, 17, 8);
  const gates = BANNERS.map((banner, i) => {
    const g = new THREE.Group();
    const last = i === BANNERS.length - 1;
    const posts = [-1, 1].map((side) => {
      const post = part(postGeo, barkMat, g);
      post.position.y = 8;
      post.userData.side = side;
      return post;
    });
    const beam = part(new THREE.BoxGeometry(1, 0.6, 0.6), barkMat, g);
    beam.position.y = 16;
    const flag = part(
      new THREE.PlaneGeometry(21, 4),
      new THREE.MeshBasicMaterial({
        map: paint(1024, 192, (c) => {
          c.fillStyle = last ? "#ffc21a" : "#ffffff";
          c.fillRect(0, 0, 1024, 192);
          c.fillStyle = "#10282d";
          c.font = '800 88px "Overpass Variable", sans-serif';
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.fillText(banner.label, 512, 104, 950);
        }),
        side: THREE.DoubleSide,
      }),
      g,
    );
    flag.position.y = 13.6;
    scene.add(g);
    return { g, posts, beam, d: banner.d };
  });

  // ---- The raft ----

  const raftMat = std("#ffc21a", { roughness: 0.45 });
  const RAFT_COLORS = ["#ffc21a", "#ff5a3c", "#9be564", "#7fd4ff", "#ff7ad9"];
  const raft = new THREE.Group();
  const hull = new THREE.Group();
  raft.add(hull);
  scene.add(raft);
  {
    const outline = Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * Math.PI * 2;
      return new THREE.Vector3(
        Math.cos(a) * 1.25,
        0,
        Math.sin(a) * 1.25 + Math.sign(Math.sin(a)) * 1.5,
      );
    });
    part(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(outline, true),
        60,
        0.62,
        10,
        true,
      ),
      yellow,
      hull,
    );
    part(new THREE.BoxGeometry(2.4, 0.2, 5), std("#0a323b"), hull).position.y =
      -0.3;
    for (const z of [-1.1, 1.3]) {
      const thwart = part(
        new THREE.CylinderGeometry(0.3, 0.3, 2.6, 8),
        yellow,
        hull,
      );
      thwart.rotation.z = Math.PI / 2;
      thwart.position.set(0, 0.05, z);
    }
    const vest = part(new THREE.CapsuleGeometry(0.42, 0.6, 4, 10), red, hull);
    vest.position.set(0, 0.85, 0.35);
    const head = part(ball, std("#e6b58c"), hull);
    head.scale.setScalar(0.33);
    head.position.set(0, 1.72, 0.35);
    const helmet = part(
      new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      std("#0f4652", { roughness: 0.3 }),
      hull,
    );
    helmet.position.set(0, 1.76, 0.35);
    hull.scale.setScalar(0.85);
    hull.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material === yellow)
        child.material = raftMat;
    });
  }
  // The bird the raft turns into.
  const bird = new THREE.Group();
  raft.add(bird);
  const wings = [-1, 1].map((side) => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.8, 0.4, 0);
    part(new THREE.BoxGeometry(3.8, 0.16, 2), raftMat, wing).position.x =
      side * 1.9;
    bird.add(wing);
    return wing;
  });
  {
    part(ball, raftMat, bird).scale.set(1.1, 1, 2.3);
    const head = part(ball, raftMat, bird);
    head.scale.setScalar(0.8);
    head.position.set(0, 0.7, -2.2);
    const beak = part(new THREE.ConeGeometry(0.3, 0.9, 8), red, bird);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 0.6, -3.2);
    const tail = part(new THREE.ConeGeometry(0.9, 1.8, 4), raftMat, bird);
    tail.rotation.x = Math.PI / 2;
    tail.scale.z = 0.25;
    tail.position.set(0, 0.2, 2.8);
    for (const side of [-1, 1]) {
      const eye = part(ball, std("#10282d"), bird);
      eye.scale.setScalar(0.13);
      eye.position.set(side * 0.45, 0.95, -2.75);
    }
  }

  // After the last gate: neon rings to fly through and junk adrift in the sky.
  const ringMats = [0, 1, 2].map(() => glow("#ffffff"));
  const rings = Array.from({ length: 7 }, (_, i) => {
    const ring = part(
      new THREE.TorusGeometry(27, 0.9, 8, 48),
      ringMats[i % 3],
      scene,
    );
    ring.visible = false;
    return ring;
  });
  const junk = Array.from({ length: 26 }, (_, i) => {
    const model = relic(i % 9, i % 3) ?? { obj: new THREE.Group() };
    if (!model.obj.children.length) part(ball, yellow, model.obj);
    model.obj.visible = false;
    scene.add(model.obj);
    return model;
  });

  // Rings that line the long fall through a portal.
  const portalRings = Array.from({ length: 7 }, (_, i) => {
    const ring = part(
      new THREE.TorusGeometry(15, 0.7, 8, 40),
      ringMats[i % 3],
      scene,
    );
    ring.visible = false;
    return ring;
  });

  // The thing behind the sky.
  const far = (color: string) =>
    new THREE.MeshBasicMaterial({ color, fog: false });
  const god = new THREE.Group();
  god.position.set(0, 100, -560);
  god.visible = false;
  heavens.add(god);
  const rift = part(new THREE.CircleGeometry(1, 48), far("#000000"), god);
  const edgeGeo = new THREE.RingGeometry(0.97, 1.08, 60, 1);
  for (let i = 61; i < 122; i++) {
    const out = 1 + hash((i - 61) % 60) * 0.22;
    edgeGeo.attributes.position.setXYZ(
      i,
      edgeGeo.attributes.position.getX(i) * out,
      edgeGeo.attributes.position.getY(i) * out,
      0,
    );
  }
  const edgeMat = far("#ff4fd8");
  const edge = part(edgeGeo, edgeMat, god);
  edge.position.z = 0.5;
  const cracks = new THREE.Group();
  god.add(cracks);
  for (let k = 0; k < 14; k++) {
    let a = (k / 14) * Math.PI * 2 + hash(k) * 0.3;
    let x = Math.cos(a) * 128;
    let y = Math.sin(a) * 68;
    for (let i = 0; i < 4; i++) {
      const len = 26 + hash(k * 4 + i) * 22;
      const turn = a + (hash(k * 9 + i) - 0.5) * 1.3;
      const piece = part(
        new THREE.BoxGeometry(len, 3 - i * 0.6, 0.4),
        edgeMat,
        cracks,
      );
      piece.position.set(
        x + (Math.cos(turn) * len) / 2,
        y + (Math.sin(turn) * len) / 2,
        0.3,
      );
      piece.rotation.z = turn;
      x += Math.cos(turn) * len;
      y += Math.sin(turn) * len;
      a = turn;
    }
  }
  const eyeball = new THREE.Group();
  eyeball.position.z = 4;
  god.add(eyeball);
  {
    const iris = paint(1024, 512, (c) => {
      c.fillStyle = "#e6dcc6";
      c.fillRect(0, 0, 1024, 512);
      c.strokeStyle = "rgba(170,20,20,0.55)";
      for (let v = 0; v < 70; v++) {
        let x = 512 + Math.cos(v * 2.4) * 420 * (0.6 + hash(v) * 0.4);
        let y = 256 + Math.sin(v * 2.4) * 240 * (0.6 + hash(v + 1) * 0.4);
        c.lineWidth = 1 + hash(v + 2) * 3;
        c.beginPath();
        c.moveTo(x, y);
        for (let i = 0; i < 6; i++) {
          x += (512 - x) * 0.14 + (hash(v * 7 + i) - 0.5) * 34;
          y += (256 - y) * 0.14 + (hash(v * 5 + i) - 0.5) * 34;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      const g = c.createRadialGradient(512, 256, 20, 512, 256, 150);
      g.addColorStop(0, "#fff06a");
      g.addColorStop(0.35, "#ff8a1a");
      g.addColorStop(0.8, "#8a1010");
      g.addColorStop(1, "#1a0303");
      c.fillStyle = g;
      c.beginPath();
      c.arc(512, 256, 150, 0, 7);
      c.fill();
      c.strokeStyle = "rgba(40,0,0,0.5)";
      c.lineWidth = 2;
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        c.beginPath();
        c.moveTo(512 + Math.cos(a) * 36, 256 + Math.sin(a) * 36);
        c.lineTo(512 + Math.cos(a) * 146, 256 + Math.sin(a) * 146);
        c.stroke();
      }
      c.fillStyle = "#000000";
      c.beginPath();
      c.ellipse(512, 256, 26, 122, 0, 0, 7);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.85)";
      c.beginPath();
      c.arc(470, 205, 15, 0, 7);
      c.fill();
    });
    const globe = part(
      new THREE.SphereGeometry(58, 48, 32),
      new THREE.MeshBasicMaterial({ map: iris, fog: false }),
      eyeball,
    );
    // The texture's middle faces +x. Turn it to face where the eye looks.
    globe.rotation.y = -Math.PI / 2;
  }
  const feelerMat = std("#3b1560", {
    emissive: "#6d2c91",
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });
  feelerMat.fog = false;
  const feelers = Array.from({ length: 7 }, (_, k) =>
    Array.from({ length: 12 }, (_, i) => {
      const blob = part(ball, feelerMat, god);
      blob.scale.setScalar(11 - i * 0.8);
      blob.userData.k = k;
      return blob;
    }),
  );

  const paddle = new THREE.Group();
  paddle.position.set(0, 1.15, -0.25);
  hull.add(paddle);
  {
    const shaft = part(
      new THREE.CylinderGeometry(0.06, 0.06, 4.6, 6),
      white,
      paddle,
    );
    shaft.rotation.z = Math.PI / 2;
    for (const side of [-1, 1])
      part(new THREE.BoxGeometry(0.75, 0.5, 0.07), white, paddle).position.x =
        side * 2.5;
  }
  const flame = part(
    new THREE.ConeGeometry(0.9, 4.5, 10),
    glow("#ff7a2e"),
    hull,
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.set(0, 0.1, 5.4);
  const shield = part(
    ball,
    std("#e8fbff", { transparent: true, opacity: 0.3, roughness: 0.1 }),
    raft,
  );
  shield.scale.setScalar(4.3);
  shield.position.y = 0.6;
  const shadow = part(
    new THREE.CircleGeometry(2.2, 24),
    glow("#03181d", 0.4),
    scene,
  );
  shadow.rotation.x = -Math.PI / 2;
  const wave = part(
    new THREE.CylinderGeometry(1.1, 1.1, 1, 12),
    std("#dff7fb", { roughness: 0.3 }),
    scene,
  );
  wave.rotation.z = Math.PI / 2;

  // ---- Frame by frame ----

  const live = new Map<object, Entity>();
  const shared = new Set<THREE.BufferGeometry>([
    goldStar,
    rockGeo,
    ringGeo,
    ball,
    beamGeo,
  ]);
  const retire = (entity: Entity) => {
    scene.remove(entity.obj);
    entity.obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !shared.has(child.geometry))
        child.geometry.dispose();
    });
  };
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  let first = true;
  let shake = 0;
  let flash = 0;
  let overFor = 0;
  let roll = 0;
  const aim = new THREE.Vector3();
  const topEye = new THREE.Vector3();
  const wantSky = new THREE.Color();
  const wantLand = new THREE.Color();
  const nowSky = DAY.clone();
  let kick = 0;
  let width = 1;
  let height = 1;
  let baseFov = 60;

  function resize(w: number, h: number) {
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole river in view on a tall, narrow screen.
    const across =
      (2 * Math.atan(Math.tan(0.56) / camera.aspect) * 180) / Math.PI;
    baseFov = clamp(across, 58, 96);
    camera.updateProjectionMatrix();
  }

  function burst(event: RunEvent, run: Run) {
    const x = event.x * S;
    const y = level(run, event.d) * S;
    const z = -event.d * S;
    if (event.type === "hit") splash(x, y, z, 40, 9);
    if (event.type === "pop") splash(x, y + 1, z, 30, 7);
    if (event.type === "smash") splash(x, y, z, 30, 10, SMOKE);
    if (event.type === "splashdown") splash(x, y, z, 55, 11);
    if (event.type === "landed") {
      splash(x, y, z, 50, 13);
      splash(x, y, z, 25, 9, FIRE);
    }
    if (["hit", "landed", "splashdown"].includes(event.type) && !calm)
      shake = event.type === "landed" ? 0.5 : 0.35;
    if (event.type === "today" && !calm) {
      shake = 0.7;
      flash = 0.4;
    }
    if (event.what?.startsWith("universe") || event.what === "god") {
      flash = 0.5;
      if (!calm) shake = 0.6;
    }
    if (event.type === "today")
      for (let i = 0; i < 9; i++)
        pending.push({
          at: run.t + i * 0.3,
          run: () =>
            firework(
              raft.position.x + (Math.random() - 0.5) * 60,
              raft.position.y + 18 + Math.random() * 16,
              raft.position.z - 30 - Math.random() * 50,
            ),
        });
  }

  function render(run: Run, steer: number, dt: number, intro?: Intro) {
    const k = intro ? intro.k : 1;
    // From straight above, more of the river behind the raft is in view.
    const back0 = k < 1 ? 900 : BACK;
    develop(5000);
    const time = run.t;
    const k0 = Math.floor((run.d - back0) / STEP);
    const made = run.falls.length + run.islands.length;
    if (k0 !== builtAt || made !== builtWith) {
      rebuild(run, k0);
      builtAt = k0;
      builtWith = made;
    }

    const now = new Set<object>([
      ...run.obstacles,
      ...run.things,
      ...run.meteors,
      ...run.ufos,
    ]);
    for (const [key, entity] of live)
      if (!now.has(key)) {
        retire(entity);
        live.delete(key);
      }
    const add = <T extends object>(list: T[], make: (item: T) => Entity) => {
      for (const item of list)
        if (!live.has(item)) {
          const entity = make(item);
          live.set(item, entity);
          scene.add(entity.obj);
        }
    };
    add(run.obstacles, (o) => makeObstacle(o, run));
    add(run.things, (t) => makeThing(t, run));
    add(run.meteors, (m) => makeMeteor(m, run));
    add(run.ufos, makeUfo);
    for (const entity of live.values()) entity.tick?.(time, run);

    for (const gate of gates) {
      const half = (halfWidth(run, gate.d) + 40) * S;
      at(gate.g, run, centerAt(run, gate.d), gate.d);
      for (const post of gate.posts)
        post.position.x = post.userData.side * half;
      gate.beam.scale.x = half * 2;
    }

    // The raft.
    const ground = level(run, run.d) * S;
    const slope = (centerAt(run, run.d + 60) - centerAt(run, run.d - 60)) / 120;
    overFor = run.over ? overFor + dt : 0;
    raft.position.set(
      run.x * S,
      run.alt * S + 0.35 + (run.airborne ? 0 : Math.sin(time * 4) * 0.08),
      -run.d * S,
    );
    raft.rotation.y = -Math.atan(slope) * 0.8 - run.vx / 900;
    if (!calm && run.sinceHit < 0.7 && !run.over)
      raft.rotation.y +=
        Math.PI * 2 * (1 - Math.pow(1 - run.sinceHit / 0.7, 3));
    hull.rotation.x = clamp(run.vy / 1400, -0.7, 0.5);
    if (run.flip > 0)
      hull.rotation.x += Math.PI * 2 * (1 - run.flip / FLIP_TIME);
    hull.rotation.z = -run.vx / 800;
    if (run.over && run.cause === "ufo") {
      raft.position.y += overFor * 7;
      raft.rotation.y += overFor * 5;
    } else if (run.over) {
      hull.rotation.z = Math.min(Math.PI, overFor * 7);
      raft.position.y -= Math.min(0.5, overFor);
    }
    const flying = run.bird > 0;
    hull.visible = !flying;
    bird.visible = flying;
    wings.forEach((wing, i) => {
      wing.rotation.z = (i ? 1 : -1) * Math.sin(time * 14) * 0.7;
    });
    if (flying) hull.rotation.x = 0;
    bird.rotation.z = -run.vx / 500;
    raft.visible =
      run.over || calm || run.safe === 0 || Math.sin(run.safe * 22) > 0;
    paddle.visible = !run.over;
    paddle.rotation.z = Math.sin(time * 8) * 0.5;
    paddle.rotation.y = Math.cos(time * 8) * 0.35 + steer * 0.4;
    shield.visible = run.shield;
    flame.visible = run.turbo > 0;
    flame.scale.y = 1 + Math.sin(time * 40) * 0.25;
    shadow.position.set(raft.position.x, ground + 0.13, raft.position.z);
    shadow.scale.setScalar(clamp(1 - (run.alt * S - ground) / 30, 0.3, 1));
    shadow.visible = !run.over;
    wave.visible = run.surge > 0;
    wave.position.set(
      centerAt(run, run.d - 75) * S,
      ground + 0.3,
      raft.position.z + 7.5,
    );
    wave.scale.y = halfWidth(run, run.d - 75) * 2 * S;
    if (run.turbo > 0)
      for (let i = 0; i < 3; i++)
        spark(
          raft.position.x + (Math.random() - 0.5),
          raft.position.y + 0.3,
          raft.position.z + 5,
          0,
          2,
          14,
          0.35,
          FIRE,
          0,
        );
    // Mist where a waterfall lands.
    for (const fall of run.falls)
      if (fall.d > run.d - 300 && fall.d < run.d + 1700)
        for (let i = 0; i < 2; i++) {
          const d = fall.d + FALL_RUN + 20;
          const half = halfWidth(run, d);
          spark(
            (centerAt(run, d) + (Math.random() * 2 - 1) * half) * S,
            level(run, d) * S,
            -d * S,
            0,
            5 + Math.random() * 5,
            -3,
            1.2,
            WHITE,
            0.15,
          );
        }

    // Camera: behind and above, swinging with the bends.
    const portrait = camera.aspect < 1;
    const back = (portrait ? 17 : 15) + kick * 0.25;
    const up = portrait ? 11.5 : 8.5;
    // Keep up when the raft drops away through a portal.
    const lag = eye.y - up - raft.position.y;
    const follow = lag > 12 ? 9 : 3.5;
    const wantX = raft.position.x - slope * back * 0.55;
    if (first) eye.set(wantX, raft.position.y + up, raft.position.z + back);
    eye.x += (wantX - eye.x) * (1 - Math.exp(-dt * 6));
    eye.y += (raft.position.y + up - eye.y) * (1 - Math.exp(-dt * follow));
    eye.z = raft.position.z + back;
    first = false;
    look.set(
      raft.position.x * 0.5 + centerAt(run, run.d + 260) * S * 0.5,
      eye.y - up + 1.5,
      raft.position.z - 26,
    );
    shake = Math.max(0, shake - dt);
    camera.position.copy(eye);
    if (shake > 0)
      camera.position.add(vec.randomDirection().multiplyScalar(shake * 1.6));
    camera.lookAt(look);

    // Opening shot: straight down on the raft, exactly where and how big the
    // page drew it. Then the camera dives into its place behind the raft.
    const dive = k * k * (3 - 2 * k);
    let fov = baseFov;
    if (intro && k < 1) {
      const perPx = RAFT_LENGTH / intro.px;
      const high = (height * perPx) / 2 / Math.tan((TOP_FOV * Math.PI) / 360);
      topEye.set(
        raft.position.x - (intro.x - width / 2) * perPx,
        raft.position.y + high,
        raft.position.z - (intro.y - height / 2) * perPx,
      );
      // Most of the height is empty air, so drop quickly at first.
      const drop = 1 - Math.pow(1 - dive, 2);
      camera.position.lerpVectors(topEye, eye, drop);
      // Look straight down, then at the raft, then on down the river.
      aim.copy(raft.position).lerp(look, dive * dive * dive);
      aim.lerpVectors(
        vec.set(topEye.x, raft.position.y, topEye.z),
        aim,
        Math.min(1, drop * 1.6),
      );
      camera.up.set(0, dive, dive - 1).normalize();
      camera.lookAt(aim);
      camera.up.set(0, 1, 0);
      fov = TOP_FOV + (baseFov - TOP_FOV) * dive;
    }
    const haze = scene.fog as THREE.Fog;
    haze.near = 90 + (1 - dive) * 2500;
    haze.far = 300 + (1 - dive) * 3000;
    waterMat.uniforms.uEye.value = Math.max(1, camera.position.y - ground);
    waterMat.uniforms.uNear.value = haze.near;
    waterMat.uniforms.uFar.value = haze.far;
    const fast = run.turbo > 0 || run.surge > 0 ? 16 : 0;
    kick += (fast - kick) * (1 - Math.exp(-dt * 4));
    camera.fov = fov + (calm ? 0 : kick);
    camera.updateProjectionMatrix();

    // Past the last gate the river leaves this universe. The look turns
    // smoother and moodier, and every portal lands somewhere new.
    const wild = run.d - LAST_BANNER;
    const crazy = clamp(wild / 700, 0, 1);
    const world = crazy > 0 ? run.universe % 4 : -1;
    const hue = (time * 0.12) % 1;
    const ease = 1 - Math.exp(-dt * 2.5);
    flash = Math.max(0, flash - dt);
    if (crazy > 0.6 && !calm && flash === 0 && Math.random() < dt * 0.3)
      flash = 0.18;
    const bolt = flash > 0 ? Math.min(1, flash / 0.18) : 0;
    const melting = run.d > run.upside.from && run.d < run.upside.to;
    const LOOKS: [string, string, number, number, number][] = [
      ["#243446", "#9aa6b2", 0.95, 1.5, 0.35],
      ["#2e0a05", "#7a4a3c", 0.85, 1.0, 0.2],
      ["#03030c", "#4f43a0", 0.6, 0.8, 1],
      ["#000000", "#ffffff", 1.4, 2.0, 1],
    ];
    const style = LOOKS[Math.max(0, world)];
    wantSky.set(style[0]);
    wantLand.set(style[1]);
    if (world === 3 || melting) {
      wantSky.setHSL(hue, 0.8, 0.3);
      wantLand.setHSL((hue + 0.4) % 1, 0.9, 0.55);
    }
    if (world < 0) {
      wantSky.copy(DAY);
      wantLand.set("#ffffff");
    }
    nowSky.lerp(wantSky, ease);
    land.color.lerp(wantLand, ease);
    landSmooth.color.copy(land.color);
    sky.copy(nowSky).lerp(WHITE, bolt * 0.5);
    hemi.intensity += ((world < 0 ? 1.15 : style[2]) - hemi.intensity) * ease;
    hemi.groundColor.set(world === 1 ? "#ff5a1f" : "#6b5a48");
    sun.intensity += ((world < 0 ? 3.4 : style[3]) - sun.intensity) * ease;
    hemi.intensity += bolt * 3;
    starMat.opacity += ((world < 0 ? 0 : style[4]) - starMat.opacity) * ease;
    moonMat.opacity = starMat.opacity;
    sunMat.opacity = 1 - crazy;
    sun.color.set(
      ["#fff1d0", "#b8c8ff", "#ff9a5a", "#9a8cff", "#ffffff"][world + 1],
    );
    const mode = waterMat.uniforms.uMode.value as THREE.Vector4;
    mode.x += (Number(world === 0) - mode.x) * ease;
    mode.y += (Number(world === 1) - mode.y) * ease;
    mode.z += (Number(world === 2) - mode.z) * ease;
    // Past the jobs there is always some rainbow in the water. A lot, at times.
    mode.w +=
      (Math.max(Number(world === 3), Number(melting), crazy * 0.3) - mode.w) *
      ease;
    waterMat.uniforms.uTime.value = time;
    dangerMat.opacity = 0.6 + 0.3 * Math.sin(time * 7);
    // Storm clouds overhead, lit red over the lava, and rain in the storm.
    clouds.opacity = 0.9;
    clouds.color.lerp(
      cloudTint.set(
        ["#ffffff", "#56687c", "#ff7a45", "#7a6cff", "#ffffff"][world + 1],
      ),
      ease,
    );
    vault.color.copy(nowSky).multiplyScalar(1.3);
    dome.rotation.y = time * 0.012;
    if (mode.x > 0.5 && !calm)
      for (let i = 0; i < 6; i++)
        spark(
          camera.position.x + (Math.random() - 0.5) * 70,
          camera.position.y + 14 + Math.random() * 12,
          camera.position.z - 14 - Math.random() * 70,
          3,
          -60,
          -8,
          0.55,
          RAIN,
          0,
        );
    if (run.paint >= 4 || crazy > 0)
      raftMat.color.setHSL((time * 0.5) % 1, 0.9, 0.55);
    else raftMat.color.set(RAFT_COLORS[run.paint % RAFT_COLORS.length]);

    // Stretches where reality melts: the colors run and the view sways and
    // breathes. Nothing turns over.
    roll += (Number(melting) - roll) * (1 - Math.exp(-dt * 2));
    const trip = Math.max(roll, mode.w);
    if (!calm) {
      camera.rotation.z += Math.sin(time * 0.9) * 0.17 * trip;
      camera.fov +=
        Math.sin(time * 2.3) * 9 * trip + Math.sin(time * 1.1) * 3 * crazy;
      camera.updateProjectionMatrix();
    }

    rings.forEach((ring, i) => {
      const d = (Math.floor(run.d / 600) + i) * 600 + 300;
      ring.visible = d > LAST_BANNER + 250 && world >= 2;
      at(ring, run, centerAt(run, d), d, 7);
      ring.rotation.z = time * (i % 2 ? 1 : -1);
      ringMats[i % 3].color.setHSL((hue * 4 + i / 3) % 1, 1, 0.6);
    });
    const portal = run.falls.find(
      (fall) => fall.portal && fall.d > run.d - 1900 && fall.d < run.d + AHEAD,
    );
    portalRings.forEach((ring, i) => {
      ring.visible = !!portal;
      if (!portal) return;
      // Along the arc the raft will fall.
      const t = 0.25 + i * 0.26;
      const v = speedAt(portal.d);
      const d = portal.d + FALL_RUN + v * t;
      ring.position.set(
        centerAt(run, d) * S,
        (level(run, portal.d - 1) - 750 * t * t) * S + 1,
        -d * S,
      );
      ring.rotation.set(-Math.atan2(1500 * t, v), 0, time * (i % 2 ? 2 : -2));
    });
    junk.forEach(({ obj, tick }, i) => {
      obj.visible = crazy > 0;
      if (!obj.visible) return;
      tick?.(time);
      const drift = 260 - ((time * (14 + (i % 5) * 4) + i * 37) % 300);
      obj.position.set(
        raft.position.x + Math.sin(i * 12.9) * (30 + (i % 4) * 22),
        raft.position.y + 16 + hash(i) * 38 + Math.sin(time + i) * 3,
        raft.position.z - drift,
      );
      obj.rotation.set(
        time * (0.4 + hash(i + 1)),
        time * (0.3 + hash(i + 2)),
        i,
      );
      obj.scale.setScalar(crazy * (1.5 + hash(i + 3) * 3));
    });

    // The sky cracks, then opens, and something looks back.
    const crack = clamp((wild - 1200) / 800, 0, 1);
    const open = clamp((wild - 2000) / 600, 0, 1);
    god.visible = crack > 0;
    if (god.visible) {
      const blink = time % 7 < 0.2 ? 0.06 : 1;
      heavens.position.copy(camera.position);
      heavens.updateMatrixWorld();
      god.lookAt(camera.position);
      cracks.scale.setScalar(0.25 + crack * 0.75);
      rift.scale.set(130 * open + 0.01, 70 * open * blink + 0.01, 1);
      edge.scale.copy(rift.scale);
      edgeMat.color.setHSL(0.88, 1, 0.6 + 0.3 * Math.sin(time * 6));
      eyeball.visible = open > 0.25;
      eyeball.scale.set(open, open * blink, open);
      // It follows the raft, more than it should be able to.
      eyeball.lookAt(
        vec.set(
          raft.position.x + (raft.position.x - camera.position.x) * 9,
          raft.position.y,
          raft.position.z,
        ),
      );
      feelers.forEach((chain, k) =>
        chain.forEach((blob, i) => {
          const t = i / 11;
          const side = k - 3;
          blob.visible = open > 0.8;
          blob.position.set(
            side * 36 +
              Math.sin(time * 1.3 + k * 2 + t * 3) * t * 26 +
              side * t * 14,
            -40 - Math.abs(side) * -6 - t * (70 + (k % 3) * 22),
            6 + Math.cos(time * 1.1 + k + t * 2) * t * 14,
          );
        }),
      );
    }
    heavens.position.copy(camera.position);
    waterMat.uniforms.uTime.value = time;

    pending = pending.filter((job) => {
      if (job.at > time) return true;
      job.run();
      return false;
    });
    for (let i = 0; i < P; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      const j = i * 3;
      pVel[j + 1] -= 30 * pGrav[i] * dt;
      pPos[j] += pVel[j] * dt;
      pPos[j + 1] += pVel[j + 1] * dt;
      pPos[j + 2] += pVel[j + 2] * dt;
      if (pLife[i] <= 0) pPos[j + 1] = -9999;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;

    renderer.render(scene, camera);
  }

  return {
    resize,
    render,
    burst,
    /** Where the raft is on screen, in CSS pixels from the left. */
    raftScreenX() {
      vec.copy(raft.position).project(camera);
      return ((vec.x + 1) / 2) * width;
    },
    reset() {
      for (const entity of live.values()) retire(entity);
      live.clear();
      pLife.fill(0);
      pPos.fill(-9999);
      pending = [];
      builtAt = NaN;
      first = true;
      shake = flash = kick = roll = 0;
      nowSky.copy(DAY);
      land.color.set("#ffffff");
      (waterMat.uniforms.uMode.value as THREE.Vector4).set(0, 0, 0, 0);
    },
    dispose() {
      renderer.dispose();
    },
    height: () => height,
  };
}
