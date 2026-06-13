import { useRef, useEffect, useImperativeHandle, forwardRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { TEXTURE_MAP, cubiePositionInFace } from "./editor/textures";

// ─── Per-face canvas texture — 3×3 sub-cells, each independently paintable ────

const TOTAL    = 72; // canvas px (high-res for clean rounded tiles)
const CELL     = 24; // TOTAL / 3 — one sub-cell
const INSET    = 0.2;  // hairline sub-pixel gap between tiles
const RADIUS   = 4;  // corner radius for each tile

// Redraw the full face canvas from its 9-cell colour array
function redrawFace(painter: FacePainter) {
  const ctx = painter.canvas.getContext("2d")!;

  // Dark body background — visible in the gaps between tiles
  ctx.fillStyle = painter.hasTexture ? "#0d0d0d" : "#030a16";
  ctx.fillRect(0, 0, TOTAL, TOTAL);

  // Draw each cell as a rounded rectangle tile
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = col * CELL + INSET;
      const y = row * CELL + INSET;
      const w = CELL - INSET * 2;
      const h = CELL - INSET * 2;
      ctx.fillStyle = painter.cells[row * 3 + col];
      ctx.beginPath();
      (ctx as CanvasRenderingContext2D & { roundRect: (...a: unknown[]) => void })
        .roundRect(x, y, w, h, RADIUS);
      ctx.fill();
    }
  }

  painter.texture.needsUpdate = true;
}

function makeCanvasTexture(color: string): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; cells: string[] } {
  const canvas = document.createElement("canvas");
  canvas.width  = TOTAL;
  canvas.height = TOTAL;
  const cells = Array<string>(9).fill(color);
  const ctx = canvas.getContext("2d")!;
  // Dark body background
  ctx.fillStyle = "#030a16";
  ctx.fillRect(0, 0, TOTAL, TOTAL);
  // Draw rounded tile for each cell
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = color;
      ctx.beginPath();
      (ctx as CanvasRenderingContext2D & { roundRect: (...a: unknown[]) => void })
        .roundRect(col * CELL + INSET, row * CELL + INSET, CELL - INSET * 2, CELL - INSET * 2, RADIUS);
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return { canvas, texture, cells };
}

// ─── Blueprint face colors ─────────────────────────────────────────────────────
// BoxGeometry face order: +X (R), -X (L), +Y (U), -Y (D), +Z (F), -Z (B)
const COLORS = ["#0e4d7a", "#0a3a5e", "#1a6fa8", "#0c3f66", "#0d5c8a", "#082d52"];

// Local normals per material index (BoxGeometry face order)
const FACE_NORMALS_LOCAL = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

// ─── Cubie ────────────────────────────────────────────────────────────────────

interface FacePainter {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  mat: THREE.MeshPhysicalMaterial;
  cells: string[];       // 9 sub-cell colours (row-major: row*3+col)
  originalColor: string; // blueprint colour, used by eraser
  hasTexture: boolean;   // suppresses blueprint grid overlay
}

interface Cubie {
  mesh: THREE.Mesh;
  logicalPos: THREE.Vector3;
  painters: (FacePainter | null)[]; // index 0‑5; null = inner dark face
}

function buildCubie(x: number, y: number, z: number): Cubie {
  const outerFlags = [x === 1, x === -1, y === 1, y === -1, z === 1, z === -1];

  const painters: (FacePainter | null)[] = outerFlags.map((isOuter, i) => {
    if (!isOuter) return null;
    const color = COLORS[i];
    const { canvas, texture, cells } = makeCanvasTexture(color);
    const mat = new THREE.MeshPhysicalMaterial({ map: texture, roughness: 0.6, metalness: 0.1 });
    return { canvas, texture, mat, cells, originalColor: color, hasTexture: false };
  });

  const mats: THREE.MeshStandardMaterial[] = painters.map(
    (p) => p?.mat ?? new THREE.MeshStandardMaterial({ color: "#040d1a", roughness: 0.9 })
  );

  const geo = new RoundedBoxGeometry(0.98, 0.98, 0.98, 4, 0.06);
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set(x, y, z);

  return { mesh, logicalPos: new THREE.Vector3(x, y, z), painters };
}

function spawnCubies(parent: THREE.Group): Cubie[] {
  const cubies: Cubie[] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const c = buildCubie(x, y, z);
        parent.add(c.mesh);
        cubies.push(c);
      }
  return cubies;
}

// Paint a single sub-cell (0-8) and refresh the texture
function paintCell(painter: FacePainter, cellIdx: number, color: string) {
  painter.cells[cellIdx] = color;
  redrawFace(painter);
}

// Paint every sub-cell of a face (used by Fill and whole-face erase)
function fillFace(painter: FacePainter, color: string) {
  painter.cells.fill(color);
  redrawFace(painter);
}

// UV → sub-cell index (row-major).  Three.js UVs: u=left→right, v=bottom→top.
function uvToCellIdx(uv: THREE.Vector2): number {
  const col = Math.min(2, Math.floor(uv.x * 3));
  const row = Math.min(2, Math.floor((1 - uv.y) * 3));
  return row * 3 + col;
}

// Find which material index of a cubie faces closest to a given world-space direction
function getFacingMaterialIndex(cubie: Cubie, worldNormal: THREE.Vector3): number {
  let best = -Infinity;
  let bestIdx = 0;
  FACE_NORMALS_LOCAL.forEach((local, i) => {
    const w = local.clone().transformDirection(cubie.mesh.matrixWorld);
    const dot = w.dot(worldNormal);
    if (dot > best) { best = dot; bestIdx = i; }
  });
  return bestIdx;
}

// ─── Internal core anatomy ────────────────────────────────────────────────────

function buildCore(): THREE.Group {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: "#2a2a3a", roughness: 0.25, metalness: 0.85 });
  const capMat   = new THREE.MeshStandardMaterial({ color: "#3a4060", roughness: 0.3,  metalness: 0.8  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: "#1a8aaa", roughness: 0.4, metalness: 0.6,
    emissive: new THREE.Color("#0a4a5a"), emissiveIntensity: 0.4,
  });

  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 20), metalMat));

  const axes: ("x" | "y" | "z")[] = ["x", "y", "z"];
  axes.forEach((axis) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.5, 12), accentMat);
    if (axis === "x") rod.rotation.z = Math.PI / 2;
    if (axis === "z") rod.rotation.x = Math.PI / 2;
    group.add(rod);
  });

  const dirs: [number, number, number][] = [
    [1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
  ];
  dirs.forEach(([dx, dy, dz]) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 10), metalMat);
    arm.position.set(dx * 0.625, dy * 0.625, dz * 0.625);
    if (dx !== 0) arm.rotation.z = Math.PI / 2;
    if (dz !== 0) arm.rotation.x = Math.PI / 2;
    group.add(arm);

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), capMat);
    knob.position.set(dx * 0.78, dy * 0.78, dz * 0.78);
    group.add(knob);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 16), metalMat);
    collar.position.set(dx * 0.69, dy * 0.69, dz * 0.69);
    if (dx !== 0) collar.rotation.y = Math.PI / 2;
    if (dz !== 0) collar.rotation.x = Math.PI / 2;
    group.add(collar);
  });

  const corners: [number, number, number][] = [
    [1,1,1],[-1,1,1],[1,-1,1],[-1,-1,1],
    [1,1,-1],[-1,1,-1],[1,-1,-1],[-1,-1,-1],
  ];
  corners.forEach(([cx, cy, cz]) => {
    const bracket = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), metalMat);
    bracket.position.set(cx * 0.35, cy * 0.35, cz * 0.35);
    group.add(bracket);

    [[cx,0,0],[0,cy,0],[0,0,cz]].forEach(([ex, ey, ez]) => {
      const from = new THREE.Vector3(cx * 0.35, cy * 0.35, cz * 0.35);
      const to   = new THREE.Vector3(ex * 0.55, ey * 0.55, ez * 0.55);
      const len  = from.distanceTo(to);
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 6), metalMat);
      twig.position.copy(from.clone().add(to).multiplyScalar(0.5));
      twig.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      group.add(twig);
    });
  });

  group.visible = false;
  return group;
}

// ─── Face selection ───────────────────────────────────────────────────────────

export type FaceName = "U" | "E" | "D" | "L" | "M" | "R" | "F" | "S" | "B";

export const FACE_INFO: Record<FaceName, { axis: "x"|"y"|"z"; layer: number; color: string; label: string; key: number }> = {
  U: { axis: "y", layer:  1, color: "#7dd4fc", label: "Up",             key: 1 },
  E: { axis: "y", layer:  0, color: "#38bdf8", label: "Middle Horiz.",  key: 2 },
  D: { axis: "y", layer: -1, color: "#0ea5e9", label: "Down",           key: 3 },
  L: { axis: "x", layer: -1, color: "#67e8f9", label: "Left",           key: 4 },
  M: { axis: "x", layer:  0, color: "#22d3ee", label: "Middle Vert.",   key: 5 },
  R: { axis: "x", layer:  1, color: "#06b6d4", label: "Right",          key: 6 },
  F: { axis: "z", layer:  1, color: "#93c5fd", label: "Front",          key: 7 },
  S: { axis: "z", layer:  0, color: "#60a5fa", label: "Middle Standing",key: 8 },
  B: { axis: "z", layer: -1, color: "#3b82f6", label: "Back",           key: 9 },
};

export const FACE_GROUPS: { title: string; faces: FaceName[] }[] = [
  { title: "Horizontal",   faces: ["U", "E", "D"] },
  { title: "Left · Right", faces: ["L", "M", "R"] },
  { title: "Front · Back", faces: ["F", "S", "B"] },
];

export const FACE_ORDER: FaceName[] = ["U", "E", "D", "L", "M", "R", "F", "S", "B"];

function hitToFace(n: THREE.Vector3, logicalPos: THREE.Vector3): FaceName {
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  if (ay >= ax && ay >= az) {
    const l = Math.round(logicalPos.y);
    return l === 1 ? "U" : l === -1 ? "D" : "E";
  }
  if (az >= ax && az >= ay) {
    const l = Math.round(logicalPos.z);
    return l === 1 ? "F" : l === -1 ? "B" : "S";
  }
  const l = Math.round(logicalPos.x);
  return l === 1 ? "R" : l === -1 ? "L" : "M";
}

function setLayerEmissive(cubies: Cubie[], axis: "x"|"y"|"z", layer: number, emissive: THREE.Color | null) {
  cubies.forEach((c) => {
    if (Math.abs(c.logicalPos[axis] - layer) > 0.4) return;
    (c.mesh.material as THREE.MeshStandardMaterial[]).forEach((m) => {
      m.emissive = emissive ?? new THREE.Color(0x000000);
      m.emissiveIntensity = emissive ? 0.25 : 0;
    });
  });
}

// ─── Move system ──────────────────────────────────────────────────────────────

type Axis = "x" | "y" | "z";
interface Move { axis: Axis; layer: number; dir: 1 | -1 }

const MOVES: Record<string, Move> = {
  "U":  { axis: "y", layer:  1, dir:  1 }, "U'": { axis: "y", layer:  1, dir: -1 },
  "E":  { axis: "y", layer:  0, dir: -1 }, "E'": { axis: "y", layer:  0, dir:  1 },
  "D":  { axis: "y", layer: -1, dir: -1 }, "D'": { axis: "y", layer: -1, dir:  1 },
  "L":  { axis: "x", layer: -1, dir: -1 }, "L'": { axis: "x", layer: -1, dir:  1 },
  "M":  { axis: "x", layer:  0, dir: -1 }, "M'": { axis: "x", layer:  0, dir:  1 },
  "R":  { axis: "x", layer:  1, dir:  1 }, "R'": { axis: "x", layer:  1, dir: -1 },
  "F":  { axis: "z", layer:  1, dir:  1 }, "F'": { axis: "z", layer:  1, dir: -1 },
  "S":  { axis: "z", layer:  0, dir:  1 }, "S'": { axis: "z", layer:  0, dir: -1 },
  "B":  { axis: "z", layer: -1, dir: -1 }, "B'": { axis: "z", layer: -1, dir:  1 },
};
const ALL_MOVE_KEYS = Object.keys(MOVES);
const DURATION = 280;

function ease(t: number) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }
function easeInOut(t: number) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

// ─── Engine ───────────────────────────────────────────────────────────────────

class RubiksEngine {
  cubies: Cubie[];
  private root: THREE.Group;
  private queue: Move[] = [];
  private pivot: THREE.Group | null = null;
  private active: Cubie[] = [];
  private currentMove: Move | null = null;
  private startTime = 0;
  isAnimating = false;

  constructor(root: THREE.Group) {
    this.root = root;
    this.cubies = spawnCubies(root);
  }

  reset() {
    this.cubies.forEach((c) => this.root.remove(c.mesh));
    if (this.pivot) { this.root.remove(this.pivot); this.pivot = null; }
    this.queue = [];
    this.currentMove = null;
    this.active = [];
    this.isAnimating = false;
    this.cubies = spawnCubies(this.root);
  }

  push(name: string) { const m = MOVES[name]; if (m) this.queue.push(m); }

  scramble() {
    for (let i = 0; i < 20; i++)
      this.queue.push(MOVES[ALL_MOVE_KEYS[Math.floor(Math.random() * ALL_MOVE_KEYS.length)]]);
  }

  tick() {
    if (!this.currentMove) {
      if (this.queue.length === 0) { this.isAnimating = false; return; }
      this.isAnimating = true;
      this.currentMove = this.queue.shift()!;
      this.startTime = performance.now();
      const { axis, layer } = this.currentMove;
      this.active = this.cubies.filter((c) => Math.abs(c.logicalPos[axis] - layer) < 0.4);
      this.pivot = new THREE.Group();
      this.root.add(this.pivot);
      this.active.forEach((c) => { this.root.remove(c.mesh); this.pivot!.add(c.mesh); });
      return;
    }
    const t = Math.min((performance.now() - this.startTime) / DURATION, 1);
    const angle = (Math.PI / 2) * this.currentMove.dir * ease(t);
    if (this.pivot) {
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.rotation[this.currentMove.axis] = angle;
    }
    if (t >= 1) this.finish();
  }

  private finish() {
    if (!this.pivot || !this.currentMove) return;
    const angle = (Math.PI / 2) * this.currentMove.dir;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.rotation[this.currentMove.axis] = angle;
    this.pivot.updateMatrixWorld(true);

    this.active.forEach((c) => {
      c.mesh.applyMatrix4(this.pivot!.matrixWorld);
      this.pivot!.remove(c.mesh);
      this.root.add(c.mesh);
      const p = c.mesh.position;
      p.set(Math.round(p.x), Math.round(p.y), Math.round(p.z));
      c.logicalPos.copy(p);
      const snap = Math.PI / 2;
      const e = new THREE.Euler().setFromQuaternion(c.mesh.quaternion, "XYZ");
      e.x = Math.round(e.x / snap) * snap;
      e.y = Math.round(e.y / snap) * snap;
      e.z = Math.round(e.z / snap) * snap;
      c.mesh.quaternion.setFromEuler(e);
    });

    this.root.remove(this.pivot);
    this.pivot = null;
    this.currentMove = null;
    this.active = [];
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PaintMode {
  tool: "brush" | "eraser" | "fill" | "mirror";
  color: string;
}

const TOOL_CURSORS: Record<string, string> = {
  brush:  "crosshair",
  eraser: "cell",
  fill:   "copy",
  mirror: "crosshair",
};

export interface PixelCubeHandle {
  pushMove(name: string): void;
  scramble(): void;
  reset(): void;
  highlightFace(face: FaceName | null): void;
  showAnatomy(show: boolean): void;
  setPaintMode(mode: PaintMode | null): void;
  setOnColorPick(cb: ((color: string) => void) | null): void;
  setProximityRotation(vel: { x: number; y: number } | null): void;
  undo(): void;
  redo(): void;
  clear(): void;
  applyTexture(textureId: string | null): void;
  exportPaintState(): string;
  importPaintState(data: string): void;
  getFaceColors(): string[]; // [top, front, right, left, back, bottom]
  getFaceGridData(): string[][][]; // [matIdx 0-5][row 0-8][col 0-8]
}

interface Props {
  autoSpin: boolean;
  spinSpeed: number;
  resetCamera: number;
  onFaceSelect: (face: FaceName | null) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export const PixelCubeViewer = forwardRef<PixelCubeHandle, Props>(
  function PixelCubeViewer({ autoSpin, spinSpeed, resetCamera, onFaceSelect }, ref) {
    const mountRef      = useRef<HTMLDivElement>(null);
    const autoSpinRef   = useRef(autoSpin);
    const spinSpeedRef  = useRef(spinSpeed);
    const controlsRef   = useRef<OrbitControls | null>(null);
    const engineRef     = useRef<RubiksEngine | null>(null);
    const cubeGroupRef  = useRef<THREE.Group | null>(null);
    const selectedFaceRef = useRef<FaceName | null>(null);
    const onFaceSelectRef = useRef(onFaceSelect);
    const applyHighlightRef = useRef<((face: FaceName | null) => void) | null>(null);

    // Paint mode
    const paintModeRef    = useRef<PaintMode | null>(null);
    const onColorPickRef  = useRef<((color: string) => void) | null>(null);

    // Proximity rotation velocity (set externally by CubeEditor)
    const proximityRotRef = useRef<{ x: number; y: number } | null>(null);

    // Undo / redo history — each entry is a full snapshot of every painter's state
    type MatSnap = {
      roughness: number; metalness: number;
      colorHex: string;
      emissiveHex: string; emissiveIntensity: number;
      transmission: number; thickness: number;
      clearcoat: number; clearcoatRoughness: number;
      iridescence: number; iridescenceIOR: number; ior: number;
    };
    type Snapshot = { uuid: string; matIdx: number; cells: string[]; hasTexture: boolean; mat: MatSnap }[];
    const undoStackRef = useRef<Snapshot[]>([]);
    const redoStackRef = useRef<Snapshot[]>([]);

    const captureMat = (p: FacePainter): MatSnap => ({
      roughness: p.mat.roughness,
      metalness: p.mat.metalness,
      colorHex: `#${p.mat.color?.getHexString() ?? "ffffff"}`,
      emissiveHex: `#${p.mat.emissive?.getHexString() ?? "000000"}`,
      emissiveIntensity: p.mat.emissiveIntensity,
      transmission: p.mat.transmission,
      thickness: p.mat.thickness,
      clearcoat: p.mat.clearcoat,
      clearcoatRoughness: p.mat.clearcoatRoughness,
      iridescence: p.mat.iridescence,
      iridescenceIOR: p.mat.iridescenceIOR,
      ior: p.mat.ior,
    });

    const restoreMat = (p: FacePainter, m: MatSnap) => {
      p.mat.color?.set(m.colorHex);
      p.mat.roughness = m.roughness;
      p.mat.metalness = m.metalness;
      p.mat.emissive?.set(m.emissiveHex);
      p.mat.emissiveIntensity = m.emissiveIntensity;
      p.mat.transmission = m.transmission;
      p.mat.thickness = m.thickness;
      p.mat.clearcoat = m.clearcoat;
      p.mat.clearcoatRoughness = m.clearcoatRoughness;
      p.mat.iridescence = m.iridescence;
      p.mat.iridescenceIOR = m.iridescenceIOR;
      p.mat.ior = m.ior;
      p.mat.transparent = m.transmission > 0;
      p.mat.needsUpdate = true;
    };

    // Capture a snapshot of all painters on all cubies
    const snapshotRef = useRef<((cubies: Cubie[]) => Snapshot) | null>(null);
    snapshotRef.current = (cubies: Cubie[]) =>
      cubies.flatMap((c) =>
        c.painters.flatMap((p, matIdx) =>
          p ? [{ uuid: c.mesh.uuid, matIdx, cells: [...p.cells], hasTexture: p.hasTexture, mat: captureMat(p) }] : []
        )
      );

    // Apply a snapshot back to cubies
    const applySnapshotRef = useRef<((snap: Snapshot, cubies: Cubie[]) => void) | null>(null);
    applySnapshotRef.current = (snap: Snapshot, cubies: Cubie[]) => {
      for (const entry of snap) {
        const cubie = cubies.find((c) => c.mesh.uuid === entry.uuid);
        if (!cubie) continue;
        const painter = cubie.painters[entry.matIdx];
        if (!painter) continue;
        painter.cells = [...entry.cells];
        painter.hasTexture = entry.hasTexture;
        restoreMat(painter, entry.mat);
        redrawFace(painter);
      }
    };

    // Anatomy
    const anatomyProgressRef = useRef(0);
    const anatomyTargetRef   = useRef(0);
    const anatomyActiveRef   = useRef(false);
    const coreGroupRef       = useRef<THREE.Group | null>(null);

    useEffect(() => { autoSpinRef.current = autoSpin; }, [autoSpin]);
    useEffect(() => { spinSpeedRef.current = spinSpeed; }, [spinSpeed]);
    useEffect(() => { onFaceSelectRef.current = onFaceSelect; }, [onFaceSelect]);
    useEffect(() => { controlsRef.current?.reset(); }, [resetCamera]);

    const applyHighlight = (face: FaceName | null) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (selectedFaceRef.current) {
        const prev = FACE_INFO[selectedFaceRef.current];
        setLayerEmissive(engine.cubies, prev.axis, prev.layer, null);
      }
      selectedFaceRef.current = face;
      if (face) {
        const info = FACE_INFO[face];
        setLayerEmissive(engine.cubies, info.axis, info.layer, new THREE.Color(info.color));
      }
    };
    applyHighlightRef.current = applyHighlight;

    useImperativeHandle(ref, () => ({
      pushMove: (name) => { if (!anatomyActiveRef.current) engineRef.current?.push(name); },
      scramble: () => { if (!anatomyActiveRef.current) engineRef.current?.scramble(); },
      highlightFace: applyHighlight,
      reset: () => {
        applyHighlight(null);
        onFaceSelectRef.current(null);
        engineRef.current?.reset();
      },
      showAnatomy: (show) => {
        anatomyActiveRef.current = show;
        anatomyTargetRef.current = show ? 1 : 0;
        if (show) {
          applyHighlightRef.current?.(null);
          onFaceSelectRef.current(null);
          engineRef.current?.reset();
        }
      },
      setPaintMode: (mode) => {
        paintModeRef.current = mode;
        const mount = mountRef.current;
        if (mount) {
          mount.style.cursor = mode ? (TOOL_CURSORS[mode.tool] ?? "crosshair") : "grab";
        }
      },
      setOnColorPick: (cb) => { onColorPickRef.current = cb; },
      setProximityRotation: (vel) => { proximityRotRef.current = vel; },
      undo: () => {
        const engine = engineRef.current;
        if (!engine || undoStackRef.current.length === 0) return;
        const snap = snapshotRef.current!(engine.cubies);
        redoStackRef.current.push(snap);
        const prev = undoStackRef.current.pop()!;
        applySnapshotRef.current!(prev, engine.cubies);
      },
      redo: () => {
        const engine = engineRef.current;
        if (!engine || redoStackRef.current.length === 0) return;
        const snap = snapshotRef.current!(engine.cubies);
        undoStackRef.current.push(snap);
        const next = redoStackRef.current.pop()!;
        applySnapshotRef.current!(next, engine.cubies);
      },
      clear: () => {
        const engine = engineRef.current;
        if (!engine) return;
        const snap = snapshotRef.current!(engine.cubies);
        undoStackRef.current.push(snap);
        redoStackRef.current = [];
        engine.cubies.forEach((c) => {
          c.painters.forEach((p) => {
            if (!p) return;
            p.cells.fill(p.originalColor);
            p.hasTexture = false;
            p.mat.color?.set("#ffffff");
            p.mat.roughness = 0.6; p.mat.metalness = 0.1;
            p.mat.emissive?.set("#000000"); p.mat.emissiveIntensity = 0;
            p.mat.transmission = 0; p.mat.thickness = 0;
            p.mat.clearcoat = 0; p.mat.clearcoatRoughness = 0;
            p.mat.iridescence = 0; p.mat.iridescenceIOR = 1.3; p.mat.ior = 1.5;
            p.mat.transparent = false; p.mat.needsUpdate = true;
            redrawFace(p);
          });
        });
      },
      applyTexture: (textureId) => {
        const engine = engineRef.current;
        if (!engine) return;
        const snap = snapshotRef.current!(engine.cubies);
        undoStackRef.current.push(snap);
        redoStackRef.current = [];
        const texDef = textureId ? TEXTURE_MAP[textureId] : null;
        engine.cubies.forEach((c) => {
          c.painters.forEach((p, matIdx) => {
            if (!p) return;
            if (!texDef) {
              p.cells.fill(p.originalColor);
              p.hasTexture = false;
              p.mat.color?.set("#ffffff");
              p.mat.roughness = 0.6; p.mat.metalness = 0.1;
              p.mat.emissive?.set("#000000"); p.mat.emissiveIntensity = 0;
              p.mat.transmission = 0; p.mat.thickness = 0;
              p.mat.clearcoat = 0; p.mat.clearcoatRoughness = 0;
              p.mat.iridescence = 0; p.mat.iridescenceIOR = 1.3; p.mat.ior = 1.5;
              p.mat.transparent = false;
            } else {
              const [fr, fc] = cubiePositionInFace(c.logicalPos, matIdx);
              p.cells = texDef.fn(fr, fc);
              p.hasTexture = true;
              const m = texDef.material;
              p.mat.color?.set(m.colorHex ?? "#ffffff");
              p.mat.roughness = m.roughness; p.mat.metalness = m.metalness;
              p.mat.emissive?.set(m.emissiveHex ?? "#000000");
              p.mat.emissiveIntensity = m.emissiveIntensity ?? 0;
              p.mat.transmission = m.transmission ?? 0;
              p.mat.thickness = m.thickness ?? 0;
              p.mat.clearcoat = m.clearcoat ?? 0;
              p.mat.clearcoatRoughness = m.clearcoatRoughness ?? 0;
              p.mat.iridescence = m.iridescence ?? 0;
              p.mat.iridescenceIOR = m.iridescenceIOR ?? 1.3;
              p.mat.ior = m.ior ?? 1.5;
              p.mat.transparent = (m.transmission ?? 0) > 0;
            }
            p.mat.needsUpdate = true;
            redrawFace(p);
          });
        });
      },
      exportPaintState: () => {
        const engine = engineRef.current;
        if (!engine) return "[]";
        const data = engine.cubies.flatMap((c) =>
          c.painters.flatMap((p, matIdx) =>
            p ? [{ uuid: c.mesh.uuid, matIdx, cells: [...p.cells] }] : []
          )
        );
        return JSON.stringify(data);
      },
      importPaintState: (json) => {
        const engine = engineRef.current;
        if (!engine) return;
        try {
          const data: { uuid: string; matIdx: number; cells: string[] }[] = JSON.parse(json);
          const byUuid = new Map(engine.cubies.map((c) => [c.mesh.uuid, c]));
          data.forEach(({ uuid, matIdx, cells }) => {
            const cubie = byUuid.get(uuid);
            if (!cubie) return;
            const p = cubie.painters[matIdx];
            if (!p) return;
            p.cells = [...cells];
            redrawFace(p);
          });
        } catch {
          // ignore malformed data
        }
      },
      getFaceColors: () => {
        const engine = engineRef.current;
        if (!engine) return ["#ffffff","#ffffff","#ffffff","#ffffff","#ffffff","#ffffff"];
        // Find center cubie for each face and return its center cell color
        // Painter indices: 0=+X(right), 1=-X(left), 2=+Y(top), 3=-Y(bottom), 4=+Z(front), 5=-Z(back)
        const find = (x: number, y: number, z: number, pIdx: number) => {
          const c = engine.cubies.find(
            (c) => Math.abs(c.logicalPos.x - x) < 0.4 &&
                   Math.abs(c.logicalPos.y - y) < 0.4 &&
                   Math.abs(c.logicalPos.z - z) < 0.4
          );
          const painter = c?.painters[pIdx];
          if (!painter) return "#ffffff";
          // return most common color among the 9 cells (handles partial painting)
          const freq = new Map<string, number>();
          painter.cells.forEach((col) => freq.set(col, (freq.get(col) ?? 0) + 1));
          return [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
        };
        return [
          find(0,  1, 0, 2), // top    (+Y face)
          find(0,  0, 1, 4), // front  (+Z face)
          find(1,  0, 0, 0), // right  (+X face)
          find(-1, 0, 0, 1), // left   (-X face)
          find(0,  0,-1, 5), // back   (-Z face)
          find(0, -1, 0, 3), // bottom (-Y face)
        ];
      },
      getFaceGridData: () => {
        const engine = engineRef.current;
        // 6 faces, each a 9×9 grid (3 cubies × 3 sub-cells per axis)
        const grids: string[][][] = Array.from({ length: 6 }, () =>
          Array.from({ length: 9 }, () => Array<string>(9).fill("#808080"))
        );
        if (!engine) return grids;
        engine.cubies.forEach((cubie) => {
          cubie.painters.forEach((painter, matIdx) => {
            if (!painter) return;
            const [fr, fc] = cubiePositionInFace(cubie.logicalPos, matIdx);
            for (let sr = 0; sr < 3; sr++) {
              for (let sc = 0; sc < 3; sc++) {
                grids[matIdx][fr * 3 + sr][fc * 3 + sc] = painter.cells[sr * 3 + sc];
              }
            }
          });
        });
        return grids;
      },
    }));

    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.setClearColor(0x060e1a, 1);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x060e1a);

      const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 100);
      camera.position.set(5, 4, 5);
      camera.lookAt(0, 0, 0);

      scene.add(new THREE.AmbientLight(0x8ec8f0, 0.7));
      const dir = new THREE.DirectionalLight(0xd0eeff, 1.4);
      dir.position.set(5, 8, 5);
      scene.add(dir);
      const rim = new THREE.PointLight(0x4aa8e0, 0.6); rim.position.set(-4, 2, -4); scene.add(rim);
      const fill = new THREE.PointLight(0xaaddff, 0.3); fill.position.set(4, -4, 4); scene.add(fill);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 4;
      controls.maxDistance = 16;
      controls.saveState();
      controlsRef.current = controls;

      const cubeGroup = new THREE.Group();
      scene.add(cubeGroup);
      cubeGroupRef.current = cubeGroup;

      const engine = new RubiksEngine(cubeGroup);
      engineRef.current = engine;

      const core = buildCore();
      cubeGroup.add(core);
      coreGroupRef.current = core;

      // ── Raycasting helpers ─────────────────────────────────────────────────
      const raycaster    = new THREE.Raycaster();
      const pointer      = new THREE.Vector2();
      const pointerDownPos = new THREE.Vector2();
      let isPainting  = false;
      let lastPaintKey = ""; // dedupe: skip re-painting the same sub-cell within one stroke

      const getHit = (e: PointerEvent) => {
        const rect = mount.getBoundingClientRect();
        pointer.set(
          ((e.clientX - rect.left) / rect.width)  * 2 - 1,
          -((e.clientY - rect.top)  / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(engine.cubies.map((c) => c.mesh), false);
        return hits[0] ?? null;
      };

      const paintAtEvent = (e: PointerEvent) => {
        const mode = paintModeRef.current;
        if (!mode) return;
        const hit = getHit(e);
        if (!hit || !hit.face || !hit.uv) return;

        const matIdx   = hit.face.materialIndex;
        const hitCubie = engine.cubies.find((c) => c.mesh === hit.object);
        if (!hitCubie) return;
        const painter  = hitCubie.painters[matIdx];
        if (!painter) return; // inner dark face

        const cellIdx = uvToCellIdx(hit.uv);

        if (mode.tool === "brush") {
          const key = `${hit.object.uuid}_${matIdx}_${cellIdx}`;
          if (key === lastPaintKey) return;
          lastPaintKey = key;
          paintCell(painter, cellIdx, mode.color);

        } else if (mode.tool === "mirror") {
          const key = `${hit.object.uuid}_${matIdx}_${cellIdx}`;
          if (key === lastPaintKey) return;
          lastPaintKey = key;
          // Paint the clicked cell
          paintCell(painter, cellIdx, mode.color);
          // Also mirror horizontally across the whole Rubik's face:
          // find the cubie on the opposite side of the face (same axis layer, mirrored position)
          const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          const lp = hitCubie.logicalPos;
          const ax = Math.abs(worldNormal.x), ay = Math.abs(worldNormal.y), az = Math.abs(worldNormal.z);
          let faceAxis: "x" | "y" | "z";
          if (ax >= ay && ax >= az)      faceAxis = "x";
          else if (ay >= ax && ay >= az) faceAxis = "y";
          else                           faceAxis = "z";
          // The two tangent axes define the face grid; mirror along the first tangent axis
          const tangents = (["x", "y", "z"] as const).filter((a) => a !== faceAxis);
          const [ta] = tangents; // first tangent = mirror axis
          const mirrorPos = lp.clone();
          mirrorPos[ta] = -lp[ta];
          const mirrorCubie = engine.cubies.find(
            (c) => Math.abs(c.logicalPos.x - mirrorPos.x) < 0.4 &&
                   Math.abs(c.logicalPos.y - mirrorPos.y) < 0.4 &&
                   Math.abs(c.logicalPos.z - mirrorPos.z) < 0.4
          );
          if (mirrorCubie) {
            const mfi = getFacingMaterialIndex(mirrorCubie, worldNormal);
            const mp = mirrorCubie.painters[mfi];
            if (mp) {
              // Mirror the sub-cell index: flip column (c → 2-c)
              const row = Math.floor(cellIdx / 3);
              const col = cellIdx % 3;
              const mirrorCellIdx = row * 3 + (2 - col);
              paintCell(mp, mirrorCellIdx, mode.color);
            }
          }

        } else if (mode.tool === "eraser") {
          const key = `${hit.object.uuid}_${matIdx}_${cellIdx}`;
          if (key === lastPaintKey) return;
          lastPaintKey = key;
          paintCell(painter, cellIdx, painter.originalColor);

        } else if (mode.tool === "fill") {
          // Fill only the single cubie face (the 3×3 mini grid that was clicked)
          fillFace(painter, mode.color);

        }
      };

      // Capture phase — fires before OrbitControls' listener on the canvas
      const onPointerDown = (e: PointerEvent) => {
        pointerDownPos.set(e.clientX, e.clientY);
        if (paintModeRef.current && e.button === 0) {
          // Only intercept if the pointer actually hits a cubie; otherwise let
          // OrbitControls handle the event so the user can still drag to rotate.
          const hit = getHit(e);
          if (hit) {
            e.stopPropagation();
            // Snapshot before stroke so this stroke is undoable
            undoStackRef.current.push(snapshotRef.current!(engine.cubies));
            redoStackRef.current = [];
            isPainting = true;
            lastPaintKey = "";
            mount.setPointerCapture(e.pointerId);
            paintAtEvent(e);
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!isPainting) return;
        paintAtEvent(e);
      };

      const onPointerUp = (e: PointerEvent) => {
        if (isPainting) {
          isPainting = false;
          lastPaintKey = "";
          return;
        }

        // ── Normal click: face selection (non-paint mode) ───────────────────
        if (anatomyActiveRef.current || paintModeRef.current) return;

        const dx = e.clientX - pointerDownPos.x;
        const dy = e.clientY - pointerDownPos.y;
        if (Math.sqrt(dx * dx + dy * dy) > 5) return;

        const hit = getHit(e);
        if (!hit || !hit.face) {
          applyHighlightRef.current?.(null);
          onFaceSelectRef.current(null);
          return;
        }
        const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        const groupInv    = new THREE.Matrix4().copy(cubeGroup.matrixWorld).invert();
        const localNormal = worldNormal.transformDirection(groupInv);
        const hitCubie    = engine.cubies.find((c) => c.mesh === hit.object);
        if (!hitCubie) return;
        const faceName = hitToFace(localNormal, hitCubie.logicalPos);
        const next     = selectedFaceRef.current === faceName ? null : faceName;
        applyHighlightRef.current?.(next);
        onFaceSelectRef.current(next);
      };

      // Use capture:true so we intercept before OrbitControls
      mount.addEventListener("pointerdown", onPointerDown, { capture: true });
      mount.addEventListener("pointermove", onPointerMove);
      mount.addEventListener("pointerup",   onPointerUp);

      // ── Animation loop ─────────────────────────────────────────────────────
      let animId: number;
      const timer = new THREE.Timer();
      const EXPLODE_DIST = 1.6;
      const ANIM_SPEED   = 0.04;

      const animate = () => {
        animId = requestAnimationFrame(animate);
        timer.update();
        const delta = timer.getDelta();

        if (!anatomyActiveRef.current) engine.tick();

        if (autoSpinRef.current && !engine.isAnimating) {
          cubeGroup.rotation.y += delta * spinSpeedRef.current;
        }

        // Proximity rotation driven by CubeEditor mouse proximity
        if (proximityRotRef.current && !engine.isAnimating) {
          cubeGroup.rotation.y += proximityRotRef.current.x * delta;
          cubeGroup.rotation.x += proximityRotRef.current.y * delta;
          cubeGroup.rotation.x = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, cubeGroup.rotation.x));
        }

        // Anatomy progress
        const target = anatomyTargetRef.current;
        const prev   = anatomyProgressRef.current;
        let progress = prev;
        if (Math.abs(target - prev) > 0.0005) {
          progress = prev + (target - prev) * ANIM_SPEED;
          anatomyProgressRef.current = progress;
        } else {
          progress = target;
          anatomyProgressRef.current = target;
        }
        const ep = easeInOut(Math.max(0, Math.min(1, progress)));

        engine.cubies.forEach((c) => {
          const lp  = c.logicalPos;
          const len = lp.length();
          if (len < 0.1) { c.mesh.position.copy(lp); return; }
          const offset = lp.clone().normalize().multiplyScalar(ep * EXPLODE_DIST);
          c.mesh.position.copy(lp).add(offset);
          c.mesh.scale.setScalar(1 - ep * 0.08);
        });

        if (coreGroupRef.current) {
          const vis = ep > 0.05;
          coreGroupRef.current.visible = vis;
          if (vis) {
            coreGroupRef.current.scale.setScalar(Math.min(1, ep * 1.5));
            const pulse = 0.3 + Math.sin(performance.now() * 0.002) * 0.15;
            coreGroupRef.current.children.forEach((child) => {
              const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
              if (m?.emissive?.r > 0) m.emissiveIntensity = pulse * ep;
            });
          }
        }

        controls.update();
        renderer.render(scene, camera);
      };
      animate();

      const ro = new ResizeObserver(() => {
        const w = mount.clientWidth, h = mount.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      ro.observe(mount);

      return () => {
        cancelAnimationFrame(animId);
        ro.disconnect();
        mount.removeEventListener("pointerdown", onPointerDown, { capture: true });
        mount.removeEventListener("pointermove", onPointerMove);
        mount.removeEventListener("pointerup",   onPointerUp);
        controls.dispose();
        renderer.dispose();
        mount.removeChild(renderer.domElement);
      };
    }, []);

    return <div ref={mountRef} className="size-full" style={{ cursor: "grab" }} />;
  }
);
