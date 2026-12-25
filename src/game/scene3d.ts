import * as THREE from "three";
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
  Thing,
  Ufo,
  ufoX,
} from "./run";

/** World units per pixel of the game's own coordinates. */
const S = 0.1;
const STEP = 16;
const ROWS = 176;
const BACK = 220;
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

  const DAY = new THREE.Color("#bfe6ee");
  const scene = new THREE.Scene();
  const sky = DAY.clone();
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 70, 245);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 1200);
  const hemi = new THREE.HemisphereLight("#ffffff", "#6b5a48", 1.6);
  const sun = new THREE.DirectionalLight("#fff1d0", 2.4);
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
      uCrazy: { value: 0 },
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
      uniform float uTime, uCrazy, uNear, uFar;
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
        float foam = clamp(vInfo.z * (0.45 + 0.55 * chop) * 1.4 + edge + streak * 0.3, 0.0, 1.0);
        vec3 col = mix(vec3(0.02, 0.17, 0.22), vec3(0.07, 0.42, 0.47), big);
        col += vec3(0.3, 0.4, 0.4) * pow(n(vec2(vInfo.x * 9.0 + uTime * 0.3, flow * 0.25)), 6.0);
        col = mix(col, vec3(0.94, 1.0, 1.0), foam);
        vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (vInfo.y * 0.02 + uTime * 0.25 + vInfo.x * 0.15 + vec3(0.0, 0.33, 0.67)));
        col = mix(col, rainbow * (0.55 + 0.45 * big) + foam * 0.4, uCrazy * 0.85);
        col = mix(col, uFog, smoothstep(uNear, uFar, vDepth));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.frustumCulled = false;
  scene.add(water);

  const land = std("#ffffff", { vertexColors: true, flatShading: true });
  land.side = THREE.DoubleSide;
  const strip = (cols: number) => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(ROWS * cols * 3);
    const col = new Float32Array(ROWS * cols * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(grid(ROWS, cols));
    const mesh = new THREE.Mesh(geo, land);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { geo, pos, col };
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

  const treeGeo = new THREE.ConeGeometry(1, 3.4, 6);
  treeGeo.translate(0, 1.7, 0);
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
  const CRATES: Record<number, [string, string, string]> = {
    0: ["F-", "#ffffff", "#e0382b"],
    2: ["AD BREAK", "#111827", "#ffc21a"],
    3: ["DEVICE OFFLINE", "#d1d5db", "#b91c1c"],
    4: ["TOP SECRET", "#4b5a3a", "#ffffff"],
    5: ["PLUGIN UPDATE", "#21759b", "#ffffff"],
    6: ["COBOL", "#141c22", "#39ff14"],
  };
  const BARS: Record<number, [string, string, string]> = {
    3: ["WORKFLOW STUCK", "#b91c1c", "#ffffff"],
    4: ["REDACTED", "#0b0b0b", "#0b0b0b"],
    5: ["BARE METAL", "#8b949e", "#10282d"],
    6: ["RED TAPE", "#d62828", "#ffffff"],
    8: ["TOKEN LIMIT", "#6d2c91", "#ffffff"],
  };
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
      const ring = part(ringGeo, foamMat, g);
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
      const crate = o.hot ? undefined : CRATES[zone];
      if (crate) {
        const tall = zone === 6;
        const box = part(
          new THREE.BoxGeometry(
            r * 1.5,
            r * (tall ? 3 : 1.5),
            r * (tall ? 0.9 : 1.5),
          ),
          sign(crate[0], crate[1], crate[2], false),
          g,
        );
        box.position.y = r * (tall ? 1.1 : 0.45);
        box.rotation.set(tall ? 0 : 0.15, o.seed, tall ? 0.08 : 0.1);
        return { obj: g };
      }
      if (zone === 1 && !o.hot) {
        // A pharmacy's worth of pills.
        const pill = part(
          new THREE.CapsuleGeometry(r * 0.6, r * 1.2, 6, 14),
          pillMat,
          g,
        );
        pill.rotation.set(0, o.seed, Math.PI / 2 + 0.2);
        pill.position.y = r * 0.35;
        return { obj: g };
      }
      if (zone === 8 && !o.hot) {
        // A satellite that has lost its way.
        const sat = new THREE.Group();
        g.add(sat);
        part(new THREE.BoxGeometry(r, r, r * 1.3), gold, sat);
        for (const side of [-1, 1])
          part(
            new THREE.BoxGeometry(r * 1.5, 0.12, r * 0.9),
            panel,
            sat,
          ).position.x = side * r * 1.3;
        const dish = part(
          new THREE.ConeGeometry(r * 0.5, r * 0.5, 12, 1, true),
          white,
          sat,
        );
        dish.position.y = r * 0.8;
        sat.position.y = r * 0.6;
        return {
          obj: g,
          tick: (time) => sat.rotation.set(0.3, time * 0.9 + o.seed, 0.2),
        };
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
      const lying = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0) => {
        geo.rotateZ(Math.PI / 2);
        const mesh = part(geo, mat, g);
        mesh.position.set(x, 0.35, 0);
        return mesh;
      };
      const bar = BARS[zone];
      if (bar) {
        const flat = zone === 6;
        const box = part(
          new THREE.BoxGeometry(len, flat ? 0.5 : 1.7, 1.7),
          sign(bar[0], bar[1], bar[2], true),
          g,
        );
        box.position.y = flat ? 0.35 : 0.5;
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
    const bob: Tick = (time) => {
      g.position.y =
        level(run, t.d) * S + 0.25 + Math.sin(time * 3 + t.d) * 0.2;
      g.rotation.y = time * 1.8 + t.d;
    };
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
    if (t.kind === "paint") {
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
    color: "#9be564",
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
      glow("#9be564", 0.5),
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
    const kinds = Object.values(CRATES);
    const [text, bg, fg] = kinds[i % kinds.length];
    const mesh =
      i % 3 === 0
        ? part(ball, yellow, scene)
        : i % 3 === 1
          ? part(
              new THREE.BoxGeometry(1, 1, 1),
              sign(text, bg, fg, false),
              scene,
            )
          : part(new THREE.CapsuleGeometry(0.4, 0.9, 4, 10), pillMat, scene);
    mesh.visible = false;
    return mesh;
  });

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
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  let first = true;
  let shake = 0;
  let flash = 0;
  let overFor = 0;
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

  function render(run: Run, steer: number, dt: number) {
    const time = run.t;
    const k0 = Math.floor((run.d - BACK) / STEP);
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
        scene.remove(entity.obj);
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
    const wantX = raft.position.x - slope * back * 0.55;
    if (first) eye.set(wantX, raft.position.y + up, raft.position.z + back);
    eye.x += (wantX - eye.x) * (1 - Math.exp(-dt * 6));
    eye.y += (raft.position.y + up - eye.y) * (1 - Math.exp(-dt * 3.5));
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
    const fast = run.turbo > 0 || run.surge > 0 ? 16 : 0;
    kick += (fast - kick) * (1 - Math.exp(-dt * 4));
    camera.fov = baseFov + (calm ? 0 : kick);
    camera.updateProjectionMatrix();

    // Past the last gate the river leaves this universe.
    const crazy = clamp((run.d - LAST_BANNER) / 700, 0, 1);
    const hue = (time * 0.12) % 1;
    flash = Math.max(0, flash - dt);
    if (crazy > 0.6 && !calm && flash === 0 && Math.random() < dt * 0.3)
      flash = 0.18;
    const bolt = flash > 0 ? Math.min(1, flash / 0.18) : 0;
    sky.copy(DAY);
    if (crazy > 0) sky.lerp(tint.setHSL(hue, 0.8, 0.3), crazy);
    sky.lerp(WHITE, bolt * 0.5);
    land.color.setHSL((hue + 0.4) % 1, crazy * 0.9, 1 - 0.45 * crazy);
    hemi.intensity = 1.6 + bolt * 3;
    starMat.opacity = crazy;
    moonMat.opacity = crazy;
    waterMat.uniforms.uTime.value = time;
    waterMat.uniforms.uCrazy.value = crazy;
    if (run.paint >= 4 || crazy > 0)
      raftMat.color.setHSL((time * 0.5) % 1, 0.9, 0.55);
    else raftMat.color.set(RAFT_COLORS[run.paint % RAFT_COLORS.length]);
    if (!calm) {
      camera.rotation.z += Math.sin(time * 0.7) * 0.28 * crazy;
      camera.fov += Math.sin(time * 2) * 6 * crazy;
      camera.updateProjectionMatrix();
    }
    rings.forEach((ring, i) => {
      const d = (Math.floor(run.d / 600) + i) * 600 + 300;
      ring.visible = d > LAST_BANNER + 250;
      at(ring, run, centerAt(run, d), d, 7);
      ring.rotation.z = time * (i % 2 ? 1 : -1);
      ringMats[i % 3].color.setHSL((hue * 4 + i / 3) % 1, 1, 0.6);
    });
    junk.forEach((mesh, i) => {
      mesh.visible = crazy > 0;
      const drift = 260 - ((time * (14 + (i % 5) * 4) + i * 37) % 300);
      mesh.position.set(
        raft.position.x + Math.sin(i * 12.9) * (30 + (i % 4) * 22),
        raft.position.y + 16 + hash(i) * 38 + Math.sin(time + i) * 3,
        raft.position.z - drift,
      );
      mesh.rotation.set(
        time * (0.4 + hash(i + 1)),
        time * (0.3 + hash(i + 2)),
        i,
      );
      mesh.scale.setScalar(crazy * (2 + hash(i + 3) * 5));
    });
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
      for (const entity of live.values()) scene.remove(entity.obj);
      live.clear();
      pLife.fill(0);
      pPos.fill(-9999);
      pending = [];
      builtAt = NaN;
      first = true;
      shake = flash = kick = 0;
    },
    dispose() {
      renderer.dispose();
    },
    height: () => height,
  };
}
