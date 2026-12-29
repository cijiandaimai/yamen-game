import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { LightBloomPass } from './LightBloom';
import type {
  BuildingMaterial,
  CityGate,
  CityTowerNode,
  CityWallMaterial,
  CityWallSegment,
  DecorProp,
  DecorPropKind,
  DrawTool,
  PathStyle,
  PlaqueType,
  Point2D,
  RenderBuildingModel,
  RoadPath,
  RoofPaintStyle,
  SeasonPreset,
  SelectedEntity,
  TerrainBrushConfig,
  TerrainStamp,
  TimeOfDayPreset,
  TreeBrushConfig,
  TreeItem,
  TreeSpecies,
  WallPaintStyle,
  WallSegment,
} from '../types/act2';
import { PLAQUE_CONFIGS } from './Act2Step1';
import {
  clampWorld,
  constrainBoxFootprint,
  findMagneticSnap,
  hitTestWall,
  pointInPolygon,
  snapCoord,
  WORLD_HALF,
  WORLD_SIZE,
} from './Act2Step2';
import { TREE_SPECIES_CONFIGS, TREE_SPECIES_LIST } from './Act2Trees';
import { computeClampedDpr } from '../utils/webglWatchdog';
import {
  CITY_WALL_SPECS,
  DEFAULT_GATE_WIDTH,
  type GateSnapCandidate,
  hitTestCityWall,
  projectGateOntoCityWalls,
} from './Act2CityWalls';
import { Act2CityWalls3D } from './Act2CityWalls3D';
import {
  computeBuildingEntrance,
  computeFacadeWindowPositions,
  getTerrainStampRadii,
  nextTerrainStampId,
  pickFallbackEntityAtGroundPt,
  PROP_PICK_EXTENTS,
  resolveRoofPaint,
  resolveWallPaint,
  ROOF_PAINT_LIST,
  simplifyPathPoints,
  TERRAIN_CORE_HALF,
  TERRAIN_GRID_RES,
  TerrainHeightField,
  WALL_PAINT_LIST,
  WATER_LEVEL_Y,
} from './Act2DioramaData';
import { Act2DioramaProps3D } from './Act2DioramaProps3D';
import { PbrTextureLibrary } from './Act2ProceduralTextures';
import {
  buildWaterDepthFlowTexture,
  createAct2WaterGeometry,
  createAct2WaterMaterial,
  syncWaterMaterialAtmosphere,
  syncWaterMaterialFog,
  syncWaterMaterialQuality,
} from './Act2WaterShader';
import {
  detectBrowserQualityTier,
  QUALITY_PRESETS,
  type QualityTier,
} from '../utils/qualityPreset';
import {
  AnchorOrbitDamper,
  type AnchoredZoomGoal,
  applySphericalOrbitStep,
  computeAnchoredZoomGoal,
  computeGroundPlanePanTarget,
  computeWheelZoomTargetRadius,
  stepAnchoredZoomLerp,
  TouchTwoFingerStateMachine,
} from './TouchOrbitGesture';

const PLINTH_H = 0.28;
const FLOOR_H = 2.15;

/**
 * Default Act 2 camera pose:
 * - Pitch angle ≈ 41.0° (squarely inside 35°–45°)
 * - Frames the starter County Yamen compound at ~43.5% width / ~57.8% height (both inside 40–60%)
 */
export const DEFAULT_CAMERA_POS = { x: 43, y: 56, z: 45.5 } as const;
export const DEFAULT_CAMERA_TARGET = { x: 0, y: 1.0, z: -1.5 } as const;
/** Long-press hold duration (ms) before lifting a building into move mode (clear circular progress sweep). */
export const LONG_PRESS_MOVE_MS = 460;

export interface Step3ToolState {
  tool: DrawTool;
  material: BuildingMaterial;
  cityWallMaterial: CityWallMaterial;
  wallPaint: WallPaintStyle;
  roofPaint: RoofPaintStyle;
  treeBrush: TreeBrushConfig;
  terrainBrush: TerrainBrushConfig;
  movingGateId: string | null;
  propPresetScale?: number;
  treePresetScale?: number;
}

export interface LongPressFeedbackState {
  x: number;
  y: number;
  progress: number;
  triggered: boolean;
  label: string;
}

export interface Step3Callbacks {
  onSelectRoom: (roomId: string | null) => void;
  onSelectGate?: (gateId: string | null) => void;
  onSelectEntity?: (entity: SelectedEntity | null) => void;
  onDragNudgeEntity?: (entity: SelectedEntity, dx: number, dz: number, phase: 'start' | 'move' | 'end') => void;
  onCommitBox?: (p1: Point2D, p2: Point2D) => void;
  onCommitPolylineSegment?: (p1: Point2D, p2: Point2D) => void;
  onMoveRoom?: (roomId: string, dx: number, dz: number) => void;
  onPaintRoom?: (roomId: string, target: 'wall' | 'roof') => void;
  onEraseRoom?: (roomId: string) => void;
  onEraseWall?: (wallId: string) => void;
  onCommitPath?: (points: Point2D[], style: PathStyle) => void;
  onPlaceProp?: (kind: DecorPropKind, pos: Point2D, rot: number) => void;
  onErasePropOrPath?: (pos: Point2D, propId?: string, pathId?: string) => void;
  onTerrainStamp?: (stamp: TerrainStamp, pushUndo: boolean) => void;
  onPlantSingleTree?: (p: Point2D) => void;
  onPlantBrushStroke?: (center: Point2D) => void;
  onPlantAvenue?: (start: Point2D, end: Point2D) => void;
  onEraseTrees?: (center: Point2D, radius: number) => void;
  onCommitCityWallPolyline?: (pts: Point2D[]) => void;
  onCommitCityWallRect?: (p1: Point2D, p2: Point2D) => void;
  onEraseCityWall?: (wallId: string) => void;
  onPlaceOrMoveGate?: (cand: GateSnapCandidate) => void;
  onDraftChange?: (info: { active: boolean; kind: 'polyline' | 'cw_polyline' | null; count: number }) => void;
  onLongPressFeedback?: (info: LongPressFeedbackState | null) => void;
  onCameraGesture?: (info: {
    zoomDelta: number;
    rotateDelta: number;
    panDelta?: number;
    source?: 'anchor_orbit' | 'two_finger_pan' | 'pinch_zoom' | 'pinch_pan' | 'orbit_controls';
  }) => void;
  onCameraViewportChange?: () => void;
  onFirstFrameRendered?: () => void;
  onWebglContextLost?: () => void;
  onWebglContextRestored?: () => void;
}

interface SpeciesInstancedGroup {
  trunk: THREE.InstancedMesh;
  canopyA: THREE.InstancedMesh;
  canopyB: THREE.InstancedMesh;
  capacity: number;
  treeIds: string[];
}

interface SmokePuff {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  phase: number;
  speed: number;
}

interface BuildingPopAnim {
  group: THREE.Group;
  scale: number;
  targetScale: number;
}

// Module-scope reusable vectors (zero GC in render loop)
const _tmpVec3 = new THREE.Vector3();
const _tmpNdc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// ---------------------------------------------------------------------------
// Gradient Sky Dome GLSL Shaders & Subtle Architectural Bevel Helpers
// ---------------------------------------------------------------------------

const SKY_DOME_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_DOME_FRAG = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundBounceColor;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;
uniform float uSunGlowStrength;
uniform float uStarStrength;

varying vec3 vWorldDir;

float starHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float h = dir.y;

  // Smooth multi-stop sky gradient coordinated with horizon fog and ground bounce
  vec3 col;
  if (h >= 0.0) {
    float midT = smoothstep(0.0, 0.28, h);
    float zenT = smoothstep(0.16, 0.88, h);
    col = mix(uHorizonColor, uMidSkyColor, midT);
    col = mix(col, uZenithColor, zenT);
  } else {
    float groundT = smoothstep(0.0, -0.32, h);
    col = mix(uHorizonColor, uGroundBounceColor, groundT);
  }

  // Soft solar / lunar atmospheric scattering halo near horizon & sun disc
  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  float horizonMask = smoothstep(-0.08, 0.04, h);
  float broadHalo = pow(sunCos, 6.0) * 0.34;
  float tightGlow = pow(sunCos, 42.0) * 0.48;
  col += uSunGlowColor * (broadHalo + tightGlow) * uSunGlowStrength * horizonMask;

  // Subtle upper-hemisphere starfield during night preset
  if (uStarStrength > 0.01 && h > 0.08) {
    vec3 cell = floor(dir * 135.0);
    float rnd = starHash(cell);
    float star = step(0.9965, rnd) * smoothstep(0.08, 0.42, h);
    col += vec3(0.88, 0.93, 1.0) * star * uStarStrength * (0.55 + 0.45 * fract(rnd * 91.7));
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

/** Lightweight 1-segment chamfered box centered at origin for architectural stone steps */
function createBeveledBoxGeometry(w: number, h: number, d: number, bevel = 0.022): THREE.BufferGeometry {
  const b = Math.min(bevel, w * 0.2, h * 0.32, d * 0.22);
  const innerW = Math.max(0.02, w - b * 2);
  const innerH = Math.max(0.01, h - b * 2);
  const innerD = Math.max(0.02, d - b * 2);
  const hw = innerW * 0.5;
  const hd = innerD * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd);
  shape.lineTo(-hw, hd);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
  });
  geom.rotateX(-Math.PI / 2);
  geom.center();
  return geom;
}

/** Shared low-poly chamfered ancient stone drum base (柱础) reused across all core buildings */
function createBeveledDrumGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.195, 0.0),
    new THREE.Vector2(0.195, 0.045),
    new THREE.Vector2(0.175, 0.075),
    new THREE.Vector2(0.17, 0.135),
    new THREE.Vector2(0.142, 0.165),
    new THREE.Vector2(0.0, 0.165),
  ];
  return new THREE.LatheGeometry(profile, 10);
}

function hashStringSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function createPlaqueTexture(plaque: PlaqueType, customText?: string, faded = false): THREE.CanvasTexture {
  const cfg = PLAQUE_CONFIGS[plaque];
  const label = (customText && customText.trim()) || plaque;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = faded ? '#3d362f' : cfg.plaqueBg;
  ctx.fillRect(0, 0, 256, 96);

  if (faded) {
    // Weathered dust patches & peeling lacquer on faded yamen plaques
    ctx.fillStyle = 'rgba(130, 118, 98, 0.28)';
    ctx.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(84, 74, 60, 0.35)' : 'rgba(154, 142, 120, 0.22)';
      ctx.fillRect((i * 37) % 240, (i * 23) % 82, 18 + (i % 14), 8 + (i % 10));
    }
  }

  ctx.strokeStyle = faded ? '#8f7b55' : '#d4a64a';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.lineWidth = 2;
  ctx.strokeRect(13, 13, 230, 70);

  const fontSize = label.length >= 4 ? 36 : label.length === 3 ? 40 : 44;
  ctx.fillStyle = faded ? '#b39f79' : cfg.plaqueText;
  ctx.font = `bold ${fontSize}px "Noto Serif SC", "Songti SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 50);

  if (faded) {
    // Hairline age cracks across the wooden plaque board
    ctx.strokeStyle = 'rgba(32, 26, 20, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(46, 8);
    ctx.lineTo(58, 44);
    ctx.lineTo(49, 88);
    ctx.moveTo(192, 10);
    ctx.lineTo(184, 52);
    ctx.lineTo(196, 86);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLatticeWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  // Warm oiled paper pane
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 72);
  g.addColorStop(0, '#fff4cf');
  g.addColorStop(1, '#e8be74');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // Ancient Chinese wooden lattice mullions (窗棂)
  ctx.fillStyle = '#4f2f19';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillRect(0, 116, 128, 12);
  ctx.fillRect(0, 0, 12, 128);
  ctx.fillRect(116, 0, 12, 128);
  ctx.fillRect(60, 0, 8, 128);
  ctx.fillRect(0, 42, 128, 6);
  ctx.fillRect(0, 80, 128, 6);
  ctx.fillRect(34, 12, 5, 104);
  ctx.fillRect(89, 12, 5, 104);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Torn & weathered oiled window paper with jagged dark holes and snapped lattice bar (破损窗纸) */
function createTornWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Aged yellowed damp paper background
  ctx.fillStyle = '#b9a67d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(92, 78, 54, 0.35)';
  ctx.fillRect(10, 72, 108, 48);

  // Jagged torn dark holes exposing unlit interior
  ctx.fillStyle = '#221c16';
  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(54, 18);
  ctx.lineTo(48, 48);
  ctx.lineTo(36, 62);
  ctx.lineTo(18, 46);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(74, 52);
  ctx.lineTo(106, 46);
  ctx.lineTo(112, 92);
  ctx.lineTo(88, 104);
  ctx.lineTo(68, 80);
  ctx.closePath();
  ctx.fill();

  // Flapping curled paper edges around tears
  ctx.strokeStyle = '#dfd0ab';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(54, 18);
  ctx.lineTo(48, 48);
  ctx.lineTo(36, 62);
  ctx.moveTo(74, 52);
  ctx.lineTo(68, 80);
  ctx.lineTo(88, 104);
  ctx.stroke();

  // Weathered dark wooden lattice mullions (one snapped at angle)
  ctx.fillStyle = '#3b281a';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillRect(0, 116, 128, 12);
  ctx.fillRect(0, 0, 12, 128);
  ctx.fillRect(116, 0, 12, 128);
  ctx.fillRect(60, 0, 8, 128);
  ctx.fillRect(0, 42, 62, 6);
  ctx.fillRect(0, 80, 128, 6);
  ctx.fillRect(34, 12, 5, 58);

  // Crooked broken crossbar on upper-right pane
  ctx.save();
  ctx.translate(92, 46);
  ctx.rotate(0.28);
  ctx.fillRect(-26, -3, 52, 6);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crossed low-poly wild weed clump geometry for GPU InstancedMesh (杂草丛生) */
function createWeedClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  const addBlade = (angleY: number, lean: number, h: number, w: number, ox: number, oz: number) => {
    const c = Math.cos(angleY);
    const s = Math.sin(angleY);
    const hw = w * 0.5;
    const lx = ox + Math.sin(angleY + 0.5) * lean;
    const lz = oz + Math.cos(angleY + 0.5) * lean;

    const p0 = new THREE.Vector3(ox - c * hw, 0, oz - s * hw);
    const p1 = new THREE.Vector3(ox + c * hw, 0, oz + s * hw);
    const p2 = new THREE.Vector3(lx, h, lz);

    const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
  };

  addBlade(0.0, 0.14, 0.56, 0.24, 0, 0);
  addBlade(1.05, 0.16, 0.48, 0.22, 0.06, -0.04);
  addBlade(2.15, 0.12, 0.62, 0.22, -0.05, 0.05);
  addBlade(3.2, 0.18, 0.44, 0.2, 0.04, 0.07);
  addBlade(4.4, 0.15, 0.52, 0.21, -0.07, -0.05);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

function makeShapeFromPolygon(poly: Point2D[], outset = 0): THREE.Shape {
  let pts = poly;
  if (outset !== 0) {
    const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
    const cz = poly.reduce((s, p) => s + p.z, 0) / poly.length;
    pts = poly.map((p) => {
      const dx = p.x - cx;
      const dz = p.z - cz;
      const len = Math.hypot(dx, dz) || 1;
      return { x: p.x + (dx / len) * outset, z: p.z + (dz / len) * outset };
    });
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, -pts[0].z);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, -pts[i].z);
  }
  shape.closePath();
  return shape;
}

function createTriangleGeometry(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
  const uvs = new Float32Array([0, 0, 1, 0, 0.5, 1]);
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

function buildGableWing(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  baseY: number,
  ridgeAxis: 'x' | 'z',
  ridgeH: number,
  eave: number,
  roofMat: THREE.Material,
  ridgeMat: THREE.Material,
  gableWallMat: THREE.Material,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const w = maxX - minX;
  const d = maxZ - minZ;

  const span = ridgeAxis === 'x' ? d : w;
  const length = (ridgeAxis === 'x' ? w : d) + eave * 1.5;
  const halfSpan = span / 2 + eave;
  const slopeLen = Math.hypot(halfSpan, ridgeH);
  const angle = Math.atan2(ridgeH, halfSpan);
  const thick = 0.14;

  for (const side of [-1, 1]) {
    const geom =
      ridgeAxis === 'x'
        ? new THREE.BoxGeometry(length, thick, slopeLen)
        : new THREE.BoxGeometry(slopeLen, thick, length);
    const mesh = new THREE.Mesh(geom, roofMat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;

    if (ridgeAxis === 'x') {
      mesh.rotation.x = side * angle;
      mesh.position.set(cx, baseY + ridgeH / 2 - 0.04, cz + side * (halfSpan / 2));
    } else {
      mesh.rotation.z = -side * angle;
      mesh.position.set(cx + side * (halfSpan / 2), baseY + ridgeH / 2 - 0.04, cz);
    }
    g.add(mesh);
  }

  // Main Ridge Beam (正脊) + Upturned End Chiwen Ornaments (吻兽)
  const ridgeGeom =
    ridgeAxis === 'x'
      ? new THREE.BoxGeometry(length + 0.12, 0.24, 0.24)
      : new THREE.BoxGeometry(0.24, 0.24, length + 0.12);
  const ridge = new THREE.Mesh(ridgeGeom, ridgeMat);
  ridge.position.set(cx, baseY + ridgeH + 0.06, cz);
  g.add(ridge);

  for (const endSign of [-1, 1]) {
    const chiwen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.24), ridgeMat);
    if (ridgeAxis === 'x') {
      chiwen.position.set(cx + endSign * (length * 0.5 + 0.02), baseY + ridgeH + 0.24, cz);
    } else {
      chiwen.position.set(cx, baseY + ridgeH + 0.24, cz + endSign * (length * 0.5 + 0.02));
    }
    g.add(chiwen);
  }

  // Gable Triangles
  if (ridgeAxis === 'x') {
    for (const endX of [minX, maxX]) {
      const a = new THREE.Vector3(endX, baseY, minZ);
      const b = new THREE.Vector3(endX, baseY, maxZ);
      const c = new THREE.Vector3(endX, baseY + ridgeH, cz);
      const tri = new THREE.Mesh(createTriangleGeometry(a, b, c), gableWallMat);
      g.add(tri);
    }
  } else {
    for (const endZ of [minZ, maxZ]) {
      const a = new THREE.Vector3(minX, baseY, endZ);
      const b = new THREE.Vector3(maxX, baseY, endZ);
      const c = new THREE.Vector3(cx, baseY + ridgeH, endZ);
      const tri = new THREE.Mesh(createTriangleGeometry(a, b, c), gableWallMat);
      g.add(tri);
    }
  }

  return g;
}

function decomposeLPolygon(
  poly: Point2D[],
): [
  { minX: number; maxX: number; minZ: number; maxZ: number },
  { minX: number; maxX: number; minZ: number; maxZ: number },
] | null {
  if (poly.length !== 6) return null;
  const xs = Array.from(new Set(poly.map((p) => Math.round(p.x * 100) / 100))).sort((a, b) => a - b);
  const zs = Array.from(new Set(poly.map((p) => Math.round(p.z * 100) / 100))).sort((a, b) => a - b);
  if (xs.length !== 3 || zs.length !== 3) return null;

  const cells: Array<{ ix: number; iz: number; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  for (let ix = 0; ix < 2; ix++) {
    for (let iz = 0; iz < 2; iz++) {
      const cx = (xs[ix] + xs[ix + 1]) / 2;
      const cz = (zs[iz] + zs[iz + 1]) / 2;
      if (pointInPolygon({ x: cx, z: cz }, poly)) {
        cells.push({ ix, iz, minX: xs[ix], maxX: xs[ix + 1], minZ: zs[iz], maxZ: zs[iz + 1] });
      }
    }
  }
  if (cells.length !== 3) return null;

  const has = (ix: number, iz: number) => cells.some((c) => c.ix === ix && c.iz === iz);
  let cornerIx = 0;
  let cornerIz = 0;
  for (const c of cells) {
    if (has(1 - c.ix, c.iz) && has(c.ix, 1 - c.iz)) {
      cornerIx = c.ix;
      cornerIz = c.iz;
      break;
    }
  }

  const wingH = { minX: xs[0], maxX: xs[2], minZ: zs[cornerIz], maxZ: zs[cornerIz + 1] };
  const wingV = { minX: xs[cornerIx], maxX: xs[cornerIx + 1], minZ: zs[0], maxZ: zs[2] };
  return [wingH, wingV];
}

// ---------------------------------------------------------------------------
// Tree InstancedMesh Geometry & Seasonal Tinting
// ---------------------------------------------------------------------------

function applyVerticalVertexGradient(
  geom: THREE.BufferGeometry,
  bottomMul: number,
  topMul: number,
): void {
  geom.computeBoundingBox();
  geom.computeVertexNormals();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const bb = geom.boundingBox;
  const minY = bb ? bb.min.y : 0;
  const maxY = bb ? bb.max.y : 1;
  const span = Math.max(0.01, maxY - minY);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const raw = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    const t = raw * raw * (3 - 2 * raw);
    const m = bottomMul + (topMul - bottomMul) * t;
    colors[i * 3] = m;
    colors[i * 3 + 1] = m;
    colors[i * 3 + 2] = m;
  }
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

/**
 * 3-stop painterly vertical vertex-color gradient for mountain silhouettes (远山渐变):
 * misty valley base -> rich ink-wash mid-slope -> luminous sunlit ridge peak.
 */
function applyMountainVertexGradient(
  geom: THREE.BufferGeometry,
  baseHex: string,
  midHex: string,
  peakHex: string,
): void {
  geom.computeBoundingBox();
  geom.computeVertexNormals();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const bb = geom.boundingBox;
  const minY = bb ? bb.min.y : 0;
  const maxY = bb ? bb.max.y : 1;
  const span = Math.max(0.01, maxY - minY);
  const cBase = new THREE.Color(baseHex);
  const cMid = new THREE.Color(midHex);
  const cPeak = new THREE.Color(peakHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const raw = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    const t = raw * raw * (3 - 2 * raw);
    if (t < 0.52) {
      tmp.copy(cBase).lerp(cMid, t / 0.52);
    } else {
      tmp.copy(cMid).lerp(cPeak, (t - 0.52) / 0.48);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

/**
 * Merges multiple BufferGeometries (all carrying position, normal & vertex color) into a single
 * non-indexed BufferGeometry so lush multi-puff Tiny Glade canopies render in 1 InstancedMesh draw call.
 */
function mergeColoredGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute | undefined;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      const dst = (offset + i) * 3;
      positions[dst] = pos.getX(i);
      positions[dst + 1] = pos.getY(i);
      positions[dst + 2] = pos.getZ(i);
      if (norm) {
        normals[dst] = norm.getX(i);
        normals[dst + 1] = norm.getY(i);
        normals[dst + 2] = norm.getZ(i);
      } else {
        normals[dst] = 0;
        normals[dst + 1] = 1;
        normals[dst + 2] = 0;
      }
      if (col) {
        colors[dst] = col.getX(i);
        colors[dst + 1] = col.getY(i);
        colors[dst + 2] = col.getZ(i);
      } else {
        colors[dst] = 1;
        colors[dst + 1] = 1;
        colors[dst + 2] = 1;
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** Builds a soft spherical foliage puff with baked radial + vertical AO vertex colors. */
function makeFoliagePuff(
  radius: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  bottomMul = 0.68,
  topMul = 1.15,
  detail = 1,
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  applyVerticalVertexGradient(g, bottomMul, topMul);
  return g;
}

/** Builds slender curving shoreline reed cluster geometry (1 draw call for all riverbank reeds). */
function createShoreReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalks: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 1.05, 0.14, 0.0],
    [0.14, 0.08, 0.92, 0.22, 1.2],
    [-0.12, 0.10, 0.86, 0.19, 2.5],
    [0.06, -0.13, 0.96, 0.20, 3.8],
    [-0.14, -0.08, 0.78, 0.24, 5.1],
  ];
  for (const [ox, oz, h, lean, rotY] of stalks) {
    const blade = new THREE.ConeGeometry(0.045, h, 4);
    blade.translate(0, h * 0.5, 0);
    blade.rotateZ(lean);
    blade.rotateY(rotY);
    blade.translate(ox, 0, oz);
    applyVerticalVertexGradient(blade, 0.58, 1.16);
    parts.push(blade);
  }
  return mergeColoredGeometries(parts);
}

/** Builds a delicate 3-blossom wildflower tuft geometry (zero alpha cutout overdraw). */
function createWildflowerClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blooms: Array<[number, number, number, number]> = [
    [0.0, 0.20, 0.0, 0.095],
    [0.14, 0.17, 0.09, 0.078],
    [-0.12, 0.18, 0.08, 0.082],
    [0.05, 0.15, -0.13, 0.072],
  ];
  for (const [bx, by, bz, r] of blooms) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1.15, 0.65, 1.15);
    g.translate(bx, by, bz);
    applyVerticalVertexGradient(g, 0.85, 1.12);
    parts.push(g);
  }
  return mergeColoredGeometries(parts);
}

/**
 * Attaches gentle, glare-free GPU vertex wind sway onto foliage/reed materials.
 * Pinned strictly to 0 near local base (`yPin`) with low amplitude & slow organic phase
 * derived from instance/world XZ position so foliage breathes softly without jitter.
 */
function attachGentleWindSway(
  mat: THREE.MeshStandardMaterial,
  windTimeUniform: { value: number },
  yPin: number,
  yRange: number,
  amplitude: number,
  speed: number,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTimeUniform;
    shader.vertexShader =
      `uniform float uWindTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec2 windPos = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          #else
            vec2 windPos = vec2(modelMatrix[3].x, modelMatrix[3].z);
          #endif
          float windH = clamp((position.y - ${yPin.toFixed(2)}) / ${Math.max(0.1, yRange).toFixed(2)}, 0.0, 1.0);
          float windPhase = uWindTime * ${speed.toFixed(2)} + windPos.x * 0.23 + windPos.y * 0.19;
          float swayX = sin(windPhase) * ${amplitude.toFixed(4)} + sin(windPhase * 1.7 + position.y * 0.8) * ${(amplitude * 0.32).toFixed(4)};
          float swayZ = cos(windPhase * 0.86 + 1.1) * ${(amplitude * 0.78).toFixed(4)};
          transformed.x += swayX * windH * windH;
          transformed.z += swayZ * windH * windH;
        }`,
      );
  };
  mat.customProgramCacheKey = () =>
    `act2_wind_${yPin.toFixed(2)}_${yRange.toFixed(2)}_${amplitude.toFixed(4)}_${speed.toFixed(2)}`;
}

function createTreeSpeciesGeometries(species: TreeSpecies): {
  trunk: THREE.BufferGeometry;
  canopyA: THREE.BufferGeometry;
  canopyB: THREE.BufferGeometry;
} {
  if (species === 'pine') {
    const trunk = new THREE.CylinderGeometry(0.14, 0.24, 1.95, 7);
    trunk.translate(0, 0.975, 0);
    // Multi-layered clustered pine boughs (Tiny Glade sculptural softness)
    const canopyA = mergeColoredGeometries([
      makeFoliagePuff(1.05, 0.0, 2.25, 0.0, 1.24, 0.68, 1.24, 0.62, 1.06),
      makeFoliagePuff(0.76, 0.72, 2.15, 0.25, 1.15, 0.62, 1.08, 0.60, 1.04),
      makeFoliagePuff(0.74, -0.68, 2.18, 0.36, 1.12, 0.62, 1.12, 0.60, 1.05),
      makeFoliagePuff(0.72, -0.18, 2.16, -0.72, 1.15, 0.64, 1.08, 0.60, 1.04),
      makeFoliagePuff(0.68, 0.44, 2.22, -0.58, 1.08, 0.64, 1.08, 0.62, 1.06),
    ]);
    const canopyB = mergeColoredGeometries([
      makeFoliagePuff(0.86, 0.0, 3.25, 0.0, 1.12, 0.76, 1.12, 0.70, 1.14),
      makeFoliagePuff(0.58, 0.44, 3.10, 0.26, 1.06, 0.68, 1.06, 0.68, 1.12),
      makeFoliagePuff(0.56, -0.44, 3.12, -0.22, 1.06, 0.68, 1.06, 0.68, 1.12),
      makeFoliagePuff(0.52, 0.0, 4.02, 0.0, 0.92, 1.08, 0.92, 0.78, 1.20),
    ]);
    return { trunk, canopyA, canopyB };
  }
  if (species === 'willow') {
    const trunk = new THREE.CylinderGeometry(0.16, 0.26, 2.1, 7);
    trunk.translate(0, 1.05, 0);
    // Lush multi-sphere drooping willow dome + cascading soft frond puffs
    const canopyA = mergeColoredGeometries([
      makeFoliagePuff(1.12, 0.0, 2.95, 0.0, 1.18, 0.86, 1.18, 0.68, 1.14),
      makeFoliagePuff(0.82, 0.78, 2.68, 0.28, 1.02, 0.94, 1.02, 0.66, 1.12),
      makeFoliagePuff(0.80, -0.74, 2.70, 0.34, 1.02, 0.94, 1.02, 0.66, 1.12),
      makeFoliagePuff(0.78, 0.18, 2.65, -0.82, 1.04, 0.92, 1.04, 0.66, 1.10),
      makeFoliagePuff(0.76, -0.58, 2.62, -0.58, 1.02, 0.94, 1.02, 0.66, 1.10),
    ]);
    const canopyB = mergeColoredGeometries([
      makeFoliagePuff(0.62, 0.92, 2.02, 0.42, 0.78, 1.28, 0.78, 0.64, 1.12),
      makeFoliagePuff(0.62, -0.90, 2.04, 0.44, 0.78, 1.28, 0.78, 0.64, 1.12),
      makeFoliagePuff(0.60, 0.22, 1.98, -0.96, 0.78, 1.25, 0.78, 0.64, 1.10),
      makeFoliagePuff(0.58, -0.70, 2.02, -0.68, 0.76, 1.22, 0.76, 0.64, 1.10),
      makeFoliagePuff(0.56, 0.74, 2.05, -0.54, 0.76, 1.22, 0.76, 0.64, 1.12),
      makeFoliagePuff(0.66, 0.0, 3.56, 0.0, 1.12, 0.78, 1.12, 0.78, 1.18),
    ]);
    return { trunk, canopyA, canopyB };
  }
  if (species === 'peach') {
    const trunk = new THREE.CylinderGeometry(0.13, 0.21, 1.62, 7);
    trunk.translate(0, 0.81, 0);
    // Airy blossom puff clouds with sunlit crown accents
    const canopyA = mergeColoredGeometries([
      makeFoliagePuff(0.92, 0.0, 2.28, 0.0, 1.16, 0.84, 1.16, 0.70, 1.14),
      makeFoliagePuff(0.68, 0.68, 2.18, 0.24, 1.08, 0.84, 1.08, 0.68, 1.12),
      makeFoliagePuff(0.66, -0.64, 2.24, 0.30, 1.06, 0.86, 1.06, 0.68, 1.12),
      makeFoliagePuff(0.64, -0.14, 2.16, -0.66, 1.08, 0.84, 1.08, 0.68, 1.10),
    ]);
    const canopyB = mergeColoredGeometries([
      makeFoliagePuff(0.66, 0.38, 2.78, 0.22, 1.08, 0.82, 1.08, 0.76, 1.18),
      makeFoliagePuff(0.58, -0.42, 2.74, -0.18, 1.04, 0.84, 1.04, 0.76, 1.18),
      makeFoliagePuff(0.52, 0.08, 3.12, -0.10, 1.05, 0.78, 1.05, 0.80, 1.20),
    ]);
    return { trunk, canopyA, canopyB };
  }
  // Ginkgo: tall sculptural tiered multi-lobe crown
  const trunk = new THREE.CylinderGeometry(0.16, 0.25, 2.18, 7);
  trunk.translate(0, 1.09, 0);
  const canopyA = mergeColoredGeometries([
    makeFoliagePuff(1.02, 0.0, 2.95, 0.0, 1.14, 0.94, 1.14, 0.66, 1.12),
    makeFoliagePuff(0.76, 0.68, 2.78, 0.32, 1.06, 0.86, 1.06, 0.64, 1.10),
    makeFoliagePuff(0.74, -0.68, 2.82, 0.24, 1.06, 0.86, 1.06, 0.64, 1.10),
    makeFoliagePuff(0.72, -0.12, 2.76, -0.72, 1.08, 0.84, 1.08, 0.64, 1.10),
    makeFoliagePuff(0.68, 0.54, 2.82, -0.52, 1.04, 0.86, 1.04, 0.64, 1.10),
  ]);
  const canopyB = mergeColoredGeometries([
    makeFoliagePuff(0.80, 0.0, 3.88, 0.0, 1.08, 0.92, 1.08, 0.74, 1.16),
    makeFoliagePuff(0.58, 0.42, 3.68, 0.22, 1.02, 0.84, 1.02, 0.74, 1.16),
    makeFoliagePuff(0.56, -0.40, 3.72, -0.24, 1.02, 0.84, 1.02, 0.74, 1.16),
    makeFoliagePuff(0.50, 0.0, 4.48, 0.0, 0.96, 0.88, 0.96, 0.80, 1.20),
  ]);
  return { trunk, canopyA, canopyB };
}

// Low-saturation warm pastoral Tiny Glade seasonal tree palette
const SEASON_TREE_COLORS: Record<
  SeasonPreset,
  Record<TreeSpecies, [string, string]>
> = {
  spring: {
    pine: ['#376246', '#4a7a58'],
    willow: ['#7cb164', '#9bc97b'],
    peach: ['#eaa8ba', '#f9d2dd'],
    ginkgo: ['#7ca956', '#a0c76b'],
  },
  summer: {
    pine: ['#2e563c', '#3e6e4d'],
    willow: ['#558f4f', '#72ab64'],
    peach: ['#64975d', '#7eb272'],
    ginkgo: ['#568b4b', '#73a65d'],
  },
  autumn: {
    pine: ['#345940', '#466f50'],
    willow: ['#c49b4a', '#dcb968'],
    peach: ['#cb684d', '#e18965'],
    ginkgo: ['#dda942', '#efc96b'],
  },
  winter: {
    pine: ['#45665a', '#dbe6ec'],
    willow: ['#8e9ba0', '#dce6ed'],
    peach: ['#9e8f92', '#e4edf3'],
    ginkgo: ['#998d7a', '#e0e9f0'],
  },
};

// ---------------------------------------------------------------------------
// Main Tiny Glade–Style 3D Diorama & Touch-First Interaction Engine
// ---------------------------------------------------------------------------

export class Act2Step3Engine {
  private container: HTMLElement;
  private callbacks: Step3Callbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private isSoftwareWebGL: boolean;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.Fog;

  // Groups
  private buildingsGroup = new THREE.Group();
  private wallsGroup = new THREE.Group();
  private treesRootGroup = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private smokeGroup = new THREE.Group();
  private mountainsGroup = new THREE.Group();
  private pbrLib: PbrTextureLibrary;
  private cityWalls3D: Act2CityWalls3D;
  private props3D: Act2DioramaProps3D;

  // Gradient Sky Dome
  private skyDomeMesh!: THREE.Mesh;
  private skyDomeMat!: THREE.ShaderMaterial;

  // Terrain & Water
  public readonly terrain = new TerrainHeightField();
  private coreTerrainMesh!: THREE.Mesh;
  private outerGroundMesh!: THREE.Mesh;
  private waterMesh!: THREE.Mesh;
  private waterMat!: THREE.ShaderMaterial;
  private waterNormalMap: THREE.CanvasTexture | null = null;
  private waterDepthFlowTex: THREE.DataTexture | null = null;
  private farFarmlandMat!: THREE.MeshStandardMaterial;
  private coreTerrainMat!: THREE.MeshStandardMaterial;
  private mountainMatNear!: THREE.MeshStandardMaterial;
  private mountainMatFar!: THREE.MeshStandardMaterial;

  // Quality Preset & Optional Light Bloom Post-Processing (GPU High Tier Only)
  private qualityTier: QualityTier = 'high';
  private shadowsEnabled = true;
  private bloomPass: LightBloomPass | null = null;
  private useBloom = false;

  // Seasonal Atmosphere Particles (petals / fireflies / leaves / snow)
  private particlePoints: THREE.Points | null = null;
  private particlePositions: Float32Array | null = null;
  private particleMat: THREE.PointsMaterial | null = null;
  private activeParticleCount = 80;

  // Materials & Shared Architectural Geometry
  private wallPaintMaterials: Record<WallPaintStyle, THREE.MeshStandardMaterial>;
  private wallPaintTintPools: Record<WallPaintStyle, THREE.MeshStandardMaterial[]>;
  private roofPaintMaterials: Record<RoofPaintStyle, THREE.MeshStandardMaterial>;
  private roofPaintTintPools: Record<RoofPaintStyle, THREE.MeshStandardMaterial[]>;
  private ruinedWallPaintMaterials: Record<WallPaintStyle, THREE.MeshStandardMaterial>;
  private ruinedRoofPaintMaterials: Record<RoofPaintStyle, THREE.MeshStandardMaterial>;
  private ridgeMaterial: THREE.MeshStandardMaterial;
  private timberMaterial: THREE.MeshStandardMaterial;
  private plinthMaterial: THREE.MeshStandardMaterial;
  private doorMaterial: THREE.MeshStandardMaterial;
  private fadedDoorMaterial: THREE.MeshStandardMaterial;
  private windowMaterial: THREE.MeshStandardMaterial;
  private tornWindowMaterial: THREE.MeshStandardMaterial;
  private lanternMaterial: THREE.MeshStandardMaterial;
  private lanternHaloMaterial: THREE.SpriteMaterial;
  private unlitLanternMaterial: THREE.MeshStandardMaterial;
  private goldMaterial: THREE.MeshStandardMaterial;
  private smokeMaterial: THREE.MeshStandardMaterial;
  private chimneyMaterial: THREE.MeshStandardMaterial;
  private mossMaterial: THREE.MeshStandardMaterial;
  private peelMaterial: THREE.MeshStandardMaterial;
  private rainLeakMaterial: THREE.MeshStandardMaterial;
  private roofGapMaterial: THREE.MeshStandardMaterial;
  private rubbleMaterial: THREE.MeshStandardMaterial;
  private scaffoldMaterial: THREE.MeshStandardMaterial;
  private edgeAoMaterial: THREE.MeshBasicMaterial;
  private bilateralAoMaterial: THREE.MeshBasicMaterial;
  private radialAoMaterial: THREE.MeshBasicMaterial;
  private eaveSoffitMaterial: THREE.MeshStandardMaterial;
  private courtyardVatMaterial: THREE.MeshStandardMaterial;
  private courtyardWaterMaterial: THREE.MeshStandardMaterial;
  private courtyardFirewoodMaterial: THREE.MeshStandardMaterial;
  private shopPennantMaterial: THREE.MeshStandardMaterial;
  private beveledDrumGeom: THREE.LatheGeometry;
  private treeShadowPlaneGeom: THREE.PlaneGeometry;
  private treeShadowMesh: THREE.InstancedMesh | null = null;
  private plaqueTextures = new Map<string, THREE.CanvasTexture>();
  private readonly windTimeUniform = { value: 0 };

  // GPU-instanced overgrown weeds around ruined buildings/walls/props
  private weedGeom: THREE.BufferGeometry;
  private weedMat: THREE.MeshStandardMaterial;
  private weedsMesh: THREE.InstancedMesh;

  // Low-cost GPU-instanced ambient ground & river scatter (grass tufts, wildflowers, shoreline reeds, shrubs, field & submerged stones — zero raycast cost)
  private ambientGrassMesh: THREE.InstancedMesh | null = null;
  private ambientGrassMat: THREE.MeshStandardMaterial | null = null;
  private ambientFlowerGeom: THREE.BufferGeometry | null = null;
  private ambientFlowerMat: THREE.MeshStandardMaterial | null = null;
  private ambientFlowerMesh: THREE.InstancedMesh | null = null;
  private ambientReedGeom: THREE.BufferGeometry | null = null;
  private ambientReedMat: THREE.MeshStandardMaterial | null = null;
  private ambientReedMesh: THREE.InstancedMesh | null = null;
  private ambientShrubGeom: THREE.BufferGeometry | null = null;
  private ambientShrubMat: THREE.MeshStandardMaterial | null = null;
  private ambientShrubMesh: THREE.InstancedMesh | null = null;
  private ambientStoneGeom: THREE.BufferGeometry | null = null;
  private ambientStoneMat: THREE.MeshStandardMaterial | null = null;
  private ambientStoneMesh: THREE.InstancedMesh | null = null;
  private submergedPebbleMesh: THREE.InstancedMesh | null = null;
  private submergedWeedMat: THREE.MeshStandardMaterial | null = null;
  private submergedWeedMesh: THREE.InstancedMesh | null = null;
  private longPressFeedbackGroup = new THREE.Group();

  // Instanced Tree Resources
  private treeGeoms: Record<
    TreeSpecies,
    { trunk: THREE.BufferGeometry; canopyA: THREE.BufferGeometry; canopyB: THREE.BufferGeometry }
  >;
  private treeMats: Record<
    TreeSpecies,
    { trunk: THREE.MeshStandardMaterial; canopyA: THREE.MeshStandardMaterial; canopyB: THREE.MeshStandardMaterial }
  >;
  private treeInstances = new Map<TreeSpecies, SpeciesInstancedGroup>();
  private dummyObj = new THREE.Object3D();

  // Animations
  private smokePuffs: SmokePuff[] = [];
  private buildingPops: BuildingPopAnim[] = [];
  private knownRoomIds = new Set<string>();

  // State mirrors
  private pickableMeshes: THREE.Object3D[] = [];
  private latestModels: RenderBuildingModel[] = [];
  private latestWalls: WallSegment[] = [];
  private latestTrees: TreeItem[] = [];
  private latestCityWalls: CityWallSegment[] = [];
  private latestCityTowers: CityTowerNode[] = [];
  private latestCityGates: CityGate[] = [];
  private latestPaths: RoadPath[] = [];
  private latestProps: DecorProp[] = [];
  private latestTerrainStamps: TerrainStamp[] = [];
  private selectedRoomId: string | null = null;
  private selectedGateId: string | null = null;
  private selectedCityWallId: string | null = null;
  private selectedCityTowerId: string | null = null;
  private selectedEntity: SelectedEntity | null = null;
  private timePreset: TimeOfDayPreset = 'day';
  private seasonPreset: SeasonPreset = 'spring';

  // Touch-First Direct 3D Interaction State
  private toolState: Step3ToolState = {
    tool: 'box',
    material: 'brick',
    cityWallMaterial: 'brick',
    wallPaint: 'blue_brick',
    roofPaint: 'dark_tile',
    treeBrush: { species: 'pine', radius: 10, density: 3, avenueSpacing: 6 },
    terrainBrush: { radius: 8, strength: 0.45 },
    movingGateId: null,
    propPresetScale: 1.0,
    treePresetScale: 1.0,
  };
  private raycaster = new THREE.Raycaster();
  private activePointers = new Map<number, { x: number; y: number }>();
  private primaryPointerId: number | null = null;
  private pointerDownScreen: { x: number; y: number } | null = null;
  private dragStartWorld: Point2D | null = null;
  private lastDragWorld: Point2D | null = null;
  private pathDraftPoints: Point2D[] = [];
  private polylineDraftPoints: Point2D[] = [];
  private isActivelyDrawing = false;
  private didBrushFirstStamp = false;
  private lastStampTime = 0;

  // Long-press building relocation + live visual feedback (lift, outline, drop shadow, progress ring)
  private longPressTimer: number | null = null;
  private longPressHideRingTimer: number | null = null;
  private longPressHold: {
    roomId: string;
    model: RenderBuildingModel;
    groundPt: Point2D;
    localX: number;
    localY: number;
    startMs: number;
    durationMs: number;
    group: THREE.Group | null;
    baseY: number;
    shadowMesh: THREE.Mesh | null;
    outlineLine: THREE.LineLoop | null;
    triggered: boolean;
  } | null = null;
  private draggingRoomModel: RenderBuildingModel | null = null;
  private draggingRoomOrigin: Point2D | null = null;
  private draggingRoomOffset: Point2D = { x: 0, z: 0 };

  // Direct drag micro-move on an already-selected entity
  private pendingDirectDrag: {
    entity: SelectedEntity;
    lastWorld: Point2D;
    active: boolean;
  } | null = null;

  // Two-finger Anchor+Slide Orbit & Pinch/Pan Pointer Events controller
  private touchTwoFinger = new TouchTwoFingerStateMachine({
    rotateSpeed: 1.0,
    zoomSpeed: 1.0,
    panSpeed: 1.0,
    anchorPriorHoldMs: 90,
    outOfBoundsMarginPx: 2,
  });
  private anchorOrbitDamper = new AnchorOrbitDamper();
  private zoomGoal:
    | (AnchoredZoomGoal & {
        lambda: number;
        source: 'orbit_controls' | 'pinch_zoom' | 'two_finger_pan';
      })
    | null = null;
  private firstTouchPointerPassedToOrbit: number | null = null;
  private suppressPointerUpIds = new Set<number>();
  private isSynthesizingOrbitCancel = false;
  private isFlushingOrbitMomentum = false;
  private emitCameraViewportChangeFn: ((immediate: boolean) => void) | null = null;
  private pendingTouchBrush: {
    pointerId: number;
    clientX: number;
    clientY: number;
    worldPt: Point2D;
    timerId: number;
  } | null = null;
  // Pre-allocated math helpers for zero-GC two-finger & anchored smooth zoom updates
  private readonly _twoFingerOffset = new THREE.Vector3();
  private readonly _twoFingerSpherical = new THREE.Spherical();
  private readonly _twoFingerCamRight = new THREE.Vector3();
  private readonly _zoomRaycaster = new THREE.Raycaster();
  private readonly _zoomNdc = new THREE.Vector2();
  private readonly _zoomRayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _zoomAnchorVec = new THREE.Vector3();

  // Smooth camera transition target
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  private resizeObserver: ResizeObserver;
  private resizeRafId = 0;
  private hasNotifiedFirstFrame = false;
  private rafId = 0;
  private lastFrameTime = performance.now();
  private elapsedTime = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: Step3Callbacks, initialQuality?: QualityTier) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareWebGL = this.detectSoftwareWebGL();
    this.qualityTier = initialQuality ?? detectBrowserQualityTier(this.isSoftwareWebGL);
    const preset = QUALITY_PRESETS[this.qualityTier];
    this.shadowsEnabled = !this.isSoftwareWebGL && preset.shadows;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareWebGL,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      computeClampedDpr(window.devicePixelRatio, this.isSoftwareWebGL, preset.dprCap),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = this.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#d8eaf2');
    this.fog = new THREE.Fog('#e2ebe0', 110, 680);
    this.scene.fog = this.fog;

    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.35, 9500);
    this.camera.position.set(DEFAULT_CAMERA_POS.x, DEFAULT_CAMERA_POS.y, DEFAULT_CAMERA_POS.z);
    this.renderer.setSize(w, h);

    // Studio IBL reflections via RoomEnvironment
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    // 3-Point Warm/Cool Tiny Glade Architectural Diorama Lighting Rig (luminous soft shadows, warm sun key)
    this.hemiLight = new THREE.HemisphereLight('#f6f0e4', '#587448', 0.66);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffefd0', 2.15);
    this.sunLight.position.set(34, 34, 24);
    this.sunLight.castShadow = this.shadowsEnabled;
    const initShadowSize = Math.max(1024, preset.shadowMapSize || 1024);
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 160;
    const d = preset.shadowFrustum;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = Math.max(2.6, preset.shadowRadius || 2.8);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#b2d2ea', 0.30);
    this.rimLight.position.set(-34, 24, -28);
    this.scene.add(this.rimLight);

    // Touch-Friendly OrbitControls (Two-finger zoom/pan/orbit always smooth!)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareWebGL;
    this.controls.dampingFactor = 0.085;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 2600;
    this.controls.screenSpacePanning = false;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.target.set(
      DEFAULT_CAMERA_TARGET.x,
      DEFAULT_CAMERA_TARGET.y,
      DEFAULT_CAMERA_TARGET.z,
    );
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
      this.zoomGoal = null;
    });

    // Throttled camera viewport observer (120ms) + immediate end event for inspector auto-avoidance
    let lastCamNotifyMs = 0;
    let camNotifyTimer: number | null = null;
    const emitCameraViewportChange = (immediate: boolean) => {
      if (!this.callbacks.onCameraViewportChange) return;
      const now = performance.now();
      if (immediate || now - lastCamNotifyMs >= 120) {
        if (camNotifyTimer !== null) {
          window.clearTimeout(camNotifyTimer);
          camNotifyTimer = null;
        }
        lastCamNotifyMs = now;
        this.callbacks.onCameraViewportChange();
      } else if (camNotifyTimer === null) {
        camNotifyTimer = window.setTimeout(() => {
          camNotifyTimer = null;
          lastCamNotifyMs = performance.now();
          this.callbacks.onCameraViewportChange?.();
        }, 120 - (now - lastCamNotifyMs));
      }
    };
    this.emitCameraViewportChangeFn = emitCameraViewportChange;

    // Read-only camera zoom/orbit observer for gesture tutorial detection
    const prevSph = new THREE.Spherical();
    const currSph = new THREE.Spherical();
    const camOffset = new THREE.Vector3();
    camOffset.copy(this.camera.position).sub(this.controls.target);
    prevSph.setFromVector3(camOffset);
    this.controls.addEventListener('change', () => {
      camOffset.copy(this.camera.position).sub(this.controls.target);
      currSph.setFromVector3(camOffset);
      if (!this.isFlushingOrbitMomentum && this.camGoalPos === null && this.callbacks.onCameraGesture) {
        const zoomDelta = Math.abs(currSph.radius - prevSph.radius);
        let dTheta = Math.abs(currSph.theta - prevSph.theta);
        if (dTheta > Math.PI) dTheta = Math.abs(Math.PI * 2 - dTheta);
        const dPhi = Math.abs(currSph.phi - prevSph.phi);
        const rotateDelta = Math.hypot(dTheta, dPhi);
        if (zoomDelta > 0.015 || rotateDelta > 0.004) {
          this.callbacks.onCameraGesture({ zoomDelta, rotateDelta, source: 'orbit_controls' });
        }
      }
      prevSph.copy(currSph);
      if (!this.isFlushingOrbitMomentum) {
        emitCameraViewportChange(false);
      }
    });
    this.controls.addEventListener('end', () => {
      emitCameraViewportChange(true);
    });

    // Cached Procedural PBR Texture Library (synchronized color + Sobel normal + bump + roughness + contact AO)
    this.pbrLib = new PbrTextureLibrary(maxAniso, preset.textureSize);
    const bluestonePbr = this.pbrLib.getBluestonePlinthPbr();
    const blueBrickPbr = this.pbrLib.getWallPaintPbr('blue_brick');

    const wallBumpScales: Record<WallPaintStyle, number> = {
      blue_brick: 0.058,
      rammed_earth: 0.052,
      white_plaster: 0.032,
      vermilion: 0.034,
      timber: 0.044,
    };
    const wallNormalScales: Record<WallPaintStyle, number> = {
      blue_brick: 1.14,
      rammed_earth: 0.9,
      white_plaster: 0.62,
      vermilion: 0.72,
      timber: 0.92,
    };
    const wallEnvIntensity: Record<WallPaintStyle, number> = {
      blue_brick: 0.35,
      rammed_earth: 0.32,
      white_plaster: 0.32,
      vermilion: 0.55,
      timber: 0.42,
    };
    const wallMetalness: Record<WallPaintStyle, number> = {
      blue_brick: 0.0,
      rammed_earth: 0.0,
      white_plaster: 0.0,
      vermilion: 0.02,
      timber: 0.01,
    };
    const roofBumpScales: Record<RoofPaintStyle, number> = {
      dark_tile: 0.064,
      moss_tile: 0.068,
      glazed_ochre: 0.054,
      thatch: 0.058,
      modern_slate: 0.042,
    };
    const roofNormalScales: Record<RoofPaintStyle, number> = {
      dark_tile: 1.18,
      moss_tile: 1.22,
      glazed_ochre: 1.08,
      thatch: 1.05,
      modern_slate: 0.82,
    };
    const roofEnvIntensity: Record<RoofPaintStyle, number> = {
      dark_tile: 0.56,
      moss_tile: 0.42,
      glazed_ochre: 1.15,
      thatch: 0.32,
      modern_slate: 0.64,
    };

    // Build Wall & Roof Ancient Palette PBR Materials (+ 7 subtle per-building hue/lightness micro-tints)
    // Uses genuine off-white HSL tinting (l < 1 with low chroma) so every building gets tasteful hue micro-variation!
    this.wallPaintMaterials = {} as Record<WallPaintStyle, THREE.MeshStandardMaterial>;
    this.wallPaintTintPools = {} as Record<WallPaintStyle, THREE.MeshStandardMaterial[]>;
    this.ruinedWallPaintMaterials = {} as Record<WallPaintStyle, THREE.MeshStandardMaterial>;
    const wallHueTintSpecs: Array<[number, number, number]> = [
      [0.0, 0.0, 1.0], // neutral baseline
      [0.08, 0.055, 0.97], // warm sunlit ochre hint
      [0.58, 0.05, 0.94], // cool blue-ash stone hint
      [0.03, 0.045, 0.955], // subtle terracotta rose hint
      [0.38, 0.042, 0.96], // faint celadon/moss patina hint
      [0.12, 0.058, 0.945], // antique parchment gold hint
      [0.64, 0.04, 0.975], // crisp misty slate hint
    ];
    for (const style of WALL_PAINT_LIST) {
      const pbr = this.pbrLib.getWallPaintPbr(style);
      const bumpScale = wallBumpScales[style];
      const nScale = wallNormalScales[style];
      const baseMat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(nScale, nScale),
        bumpMap: pbr.bumpMap,
        bumpScale,
        roughnessMap: pbr.roughnessMap,
        roughness: 1.0,
        metalness: wallMetalness[style],
        envMapIntensity: wallEnvIntensity[style],
      });
      this.wallPaintMaterials[style] = baseMat;
      this.wallPaintTintPools[style] = wallHueTintSpecs.map(([h, s, l], idx) => {
        if (idx === 0) return baseMat;
        const variant = baseMat.clone();
        const tint = new THREE.Color().setHSL(h, s, l);
        variant.color.copy(tint);
        return variant;
      });
      this.ruinedWallPaintMaterials[style] = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(nScale * 1.12, nScale * 1.12),
        bumpMap: pbr.bumpMap,
        bumpScale: bumpScale * 1.15,
        roughnessMap: style === 'vermilion' ? bluestonePbr.roughnessMap : pbr.roughnessMap,
        color: '#9b9485',
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.28,
      });
    }

    this.roofPaintMaterials = {} as Record<RoofPaintStyle, THREE.MeshStandardMaterial>;
    this.roofPaintTintPools = {} as Record<RoofPaintStyle, THREE.MeshStandardMaterial[]>;
    this.ruinedRoofPaintMaterials = {} as Record<RoofPaintStyle, THREE.MeshStandardMaterial>;
    const roofHueTintSpecs: Array<[number, number, number]> = [
      [0.0, 0.0, 1.0],
      [0.57, 0.06, 0.94], // slightly cooler indigo-slate roof
      [0.1, 0.055, 0.96], // warm weathered sun-baked tile
      [0.42, 0.052, 0.95], // subtle rain-moss tint
      [0.04, 0.045, 0.935], // deep kiln-fired clay hint
      [0.62, 0.048, 0.97], // bright mist-washed tile
      [0.14, 0.05, 0.95], // soft golden dust patina
    ];
    for (const style of ROOF_PAINT_LIST) {
      const pbr = this.pbrLib.getRoofPaintPbr(style);
      const bumpScale = roofBumpScales[style];
      const nScale = roofNormalScales[style];
      const baseRoofMat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(nScale, nScale),
        bumpMap: pbr.bumpMap,
        bumpScale,
        roughnessMap: pbr.roughnessMap,
        roughness: style === 'glazed_ochre' ? 0.96 : 1.0,
        metalness: style === 'glazed_ochre' ? 0.12 : 0.04,
        envMapIntensity: roofEnvIntensity[style],
        side: THREE.DoubleSide,
      });
      this.roofPaintMaterials[style] = baseRoofMat;
      this.roofPaintTintPools[style] = roofHueTintSpecs.map(([h, s, l], idx) => {
        if (idx === 0) return baseRoofMat;
        const variant = baseRoofMat.clone();
        const tint = new THREE.Color().setHSL(h, s, l);
        variant.color.copy(tint);
        return variant;
      });
      this.ruinedRoofPaintMaterials[style] = new THREE.MeshStandardMaterial({
        map: pbr.map,
        normalMap: pbr.normalMap,
        normalScale: new THREE.Vector2(nScale * 1.1, nScale * 1.1),
        bumpMap: pbr.bumpMap,
        bumpScale: bumpScale * 1.12,
        roughnessMap: style === 'glazed_ochre' ? bluestonePbr.roughnessMap : pbr.roughnessMap,
        color: '#8f897e',
        roughness: 1.0,
        metalness: 0.02,
        envMapIntensity: 0.34,
        side: THREE.DoubleSide,
      });
    }

    this.ridgeMaterial = new THREE.MeshStandardMaterial({
      color: '#d7cdb8',
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.024,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 0.92,
      envMapIntensity: 0.42,
    });
    const woodTimberPbr = this.pbrLib.getWoodTimberPbr();
    const lacquerWoodPbr = this.pbrLib.getLacquerWoodPbr();
    this.timberMaterial = new THREE.MeshStandardMaterial({
      color: '#decbb8',
      map: woodTimberPbr.map,
      normalMap: woodTimberPbr.normalMap,
      normalScale: new THREE.Vector2(0.76, 0.76),
      bumpMap: woodTimberPbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.42,
    });
    this.plinthMaterial = new THREE.MeshStandardMaterial({
      map: bluestonePbr.map,
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.04,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.36,
    });
    this.doorMaterial = new THREE.MeshStandardMaterial({
      color: '#ebd5cf',
      map: lacquerWoodPbr.map,
      normalMap: lacquerWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      bumpMap: lacquerWoodPbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: lacquerWoodPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.58,
    });
    this.fadedDoorMaterial = new THREE.MeshStandardMaterial({
      color: '#5c362e',
      normalMap: lacquerWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      bumpMap: lacquerWoodPbr.bumpMap,
      bumpScale: 0.026,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.28,
    });
    const winTex = createLatticeWindowTexture();
    winTex.anisotropy = maxAniso;
    this.windowMaterial = new THREE.MeshStandardMaterial({
      map: winTex,
      color: '#ffefc7',
      emissive: '#ffaa44',
      emissiveIntensity: 0.22,
      roughness: 0.36,
    });
    const tornWinTex = createTornWindowTexture();
    tornWinTex.anisotropy = maxAniso;
    this.tornWindowMaterial = new THREE.MeshStandardMaterial({
      map: tornWinTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.lanternMaterial = new THREE.MeshStandardMaterial({
      color: '#ff9242',
      emissive: '#ff5d22',
      emissiveIntensity: 0.65,
      roughness: 0.38,
    });
    this.lanternHaloMaterial = new THREE.SpriteMaterial({
      map: this.pbrLib.getWarmGlowSpriteTexture(),
      color: '#ffab55',
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      visible: false,
    });
    this.unlitLanternMaterial = new THREE.MeshStandardMaterial({
      color: '#8c7b6a',
      roughness: 0.92,
    });
    this.goldMaterial = new THREE.MeshStandardMaterial({
      color: '#d4a64a',
      roughness: 0.34,
      metalness: 0.68,
      envMapIntensity: 1.35,
    });
    this.chimneyMaterial = new THREE.MeshStandardMaterial({
      color: '#78685c',
      normalMap: blueBrickPbr.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      bumpMap: blueBrickPbr.bumpMap,
      bumpScale: 0.036,
      roughnessMap: blueBrickPbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.34,
    });
    this.smokeMaterial = new THREE.MeshStandardMaterial({
      color: '#f5f1e8',
      roughness: 1,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.mossMaterial = new THREE.MeshStandardMaterial({
      color: '#52673a',
      roughness: 0.96,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.peelMaterial = new THREE.MeshStandardMaterial({
      color: '#8f795e',
      roughness: 0.96,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.rainLeakMaterial = new THREE.MeshStandardMaterial({
      color: '#39362f',
      roughness: 0.95,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.roofGapMaterial = new THREE.MeshStandardMaterial({
      color: '#221c16',
      roughness: 0.98,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    });
    this.rubbleMaterial = new THREE.MeshStandardMaterial({
      color: '#787368',
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.035,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.34,
    });
    this.scaffoldMaterial = new THREE.MeshStandardMaterial({
      color: '#d8ba82',
      normalMap: woodTimberPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      bumpMap: woodTimberPbr.bumpMap,
      bumpScale: 0.022,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 0.96,
      envMapIntensity: 0.36,
    });

    // Shared Soft Wall-Base & Tree Contact AO Materials (warm-umber crevice contact, zero harsh plates)
    this.edgeAoMaterial = new THREE.MeshBasicMaterial({
      map: this.pbrLib.getEdgeContactAoTexture(),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bilateralAoMaterial = new THREE.MeshBasicMaterial({
      map: this.pbrLib.getBilateralContactAoTexture(),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.radialAoMaterial = new THREE.MeshBasicMaterial({
      map: this.pbrLib.getRadialContactAoTexture(),
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // Shared Architectural Under-Eave Shadow Fascia & Lived-In Courtyard Micro-Prop Materials
    this.eaveSoffitMaterial = new THREE.MeshStandardMaterial({
      color: '#523c2b',
      normalMap: woodTimberPbr.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      bumpMap: woodTimberPbr.bumpMap,
      bumpScale: 0.022,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 0.96,
      envMapIntensity: 0.26,
    });
    this.courtyardVatMaterial = new THREE.MeshStandardMaterial({
      color: '#6b5342',
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });
    this.courtyardWaterMaterial = new THREE.MeshStandardMaterial({
      color: '#2d5c62',
      roughness: 0.16,
      metalness: 0.18,
      envMapIntensity: 1.1,
    });
    this.courtyardFirewoodMaterial = new THREE.MeshStandardMaterial({
      color: '#a88159',
      map: woodTimberPbr.map,
      normalMap: woodTimberPbr.normalMap,
      normalScale: new THREE.Vector2(0.66, 0.66),
      bumpMap: woodTimberPbr.bumpMap,
      bumpScale: 0.026,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 0.98,
      envMapIntensity: 0.3,
    });
    this.shopPennantMaterial = new THREE.MeshStandardMaterial({
      color: '#b44838',
      roughness: 0.84,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    });
    this.beveledDrumGeom = createBeveledDrumGeometry();
    this.treeShadowPlaneGeom = new THREE.PlaneGeometry(1, 1);
    this.treeShadowPlaneGeom.rotateX(-Math.PI / 2);

    // GPU-instanced Overgrown Weeds (杂草丛生)
    this.weedGeom = createWeedClumpGeometry();
    this.weedMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    this.weedsMesh = new THREE.InstancedMesh(this.weedGeom, this.weedMat, 1024);
    this.weedsMesh.count = 0;
    this.weedsMesh.frustumCulled = false;
    this.weedsMesh.receiveShadow = true;

    // Instanced Trees (smooth normals + vertical vertex-color gradient, zero flatShading)
    this.treeGeoms = {
      pine: createTreeSpeciesGeometries('pine'),
      willow: createTreeSpeciesGeometries('willow'),
      peach: createTreeSpeciesGeometries('peach'),
      ginkgo: createTreeSpeciesGeometries('ginkgo'),
    };
    this.treeMats = {
      pine: this.makeTreeMaterials('pine'),
      willow: this.makeTreeMaterials('willow'),
      peach: this.makeTreeMaterials('peach'),
      ginkgo: this.makeTreeMaterials('ginkgo'),
    };

    // Sub-Engines
    this.cityWalls3D = new Act2CityWalls3D(this.shadowsEnabled, this.pbrLib);
    this.props3D = new Act2DioramaProps3D(!this.shadowsEnabled, this.pbrLib);

    // Build Gradient Sky Dome + Sculptable Diorama Terrain + 5000m Farmland + Layered Mountains + Ambient Ground Foliage
    this.buildSkyDome();
    this.buildDioramaLandscape();
    this.buildAmbientGroundFoliage();
    this.buildSeasonalParticles();

    this.scene.add(
      this.buildingsGroup,
      this.wallsGroup,
      this.weedsMesh,
      this.treesRootGroup,
      this.cityWalls3D.rootGroup,
      this.props3D.root,
      this.selectionGroup,
      this.longPressFeedbackGroup,
      this.previewGroup,
      this.smokeGroup,
    );

    this.configureBloomForQuality(preset.bloom);
    this.applyAtmosphere(this.timePreset, this.seasonPreset);

    // Pointer, Wheel & Touch Events (capture-phase smooth wheel + two-finger controller + bubble-phase tools)
    const dom = this.renderer.domElement;
    dom.addEventListener('wheel', this.handleSmoothWheelZoom, { capture: true, passive: false });
    dom.addEventListener('pointerdown', this.handleTouchCaptureDown, { capture: true });
    window.addEventListener('pointermove', this.handleTouchCaptureMove, { capture: true });
    window.addEventListener('pointerup', this.handleTouchCaptureUp, { capture: true });
    window.addEventListener('pointercancel', this.handleTouchCaptureCancel, { capture: true });
    dom.addEventListener('lostpointercapture', this.handleLostPointerCapture);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('blur', this.handleWindowBlur);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerCancel);
    dom.addEventListener('dblclick', this.handleDoubleClick);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.scheduleResizeSync());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.boundViewportResize);
    window.addEventListener('orientationchange', this.boundViewportResize);
    window.visualViewport?.addEventListener('resize', this.boundViewportResize);

    this.animate();
  }

  private makeTreeMaterials(species: TreeSpecies) {
    const cfg = TREE_SPECIES_CONFIGS[species];
    const canopyA = new THREE.MeshStandardMaterial({
      color: cfg.canopyHex3D,
      roughness: 0.88,
      vertexColors: true,
      envMapIntensity: 0.44,
    });
    const canopyB = new THREE.MeshStandardMaterial({
      color: cfg.canopyAccentHex3D,
      roughness: 0.85,
      vertexColors: true,
      envMapIntensity: 0.48,
    });
    // Gentle, glare-free breeze sway (willow slightly softer & looser, pine firmer)
    const swayAmp = species === 'willow' ? 0.048 : species === 'pine' ? 0.026 : 0.036;
    const swaySpeed = species === 'willow' ? 1.05 : 0.85;
    attachGentleWindSway(canopyA, this.windTimeUniform, 1.4, 2.8, swayAmp, swaySpeed);
    attachGentleWindSway(canopyB, this.windTimeUniform, 1.4, 3.0, swayAmp * 1.15, swaySpeed * 1.06);
    return {
      trunk: new THREE.MeshStandardMaterial({ color: cfg.trunkHex3D, roughness: 0.92, envMapIntensity: 0.34 }),
      canopyA,
      canopyB,
    };
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    } catch {
      return true;
    }
  }

  // -------------------------------------------------------------------------
  // Diorama Terrain + 5000m Painterly Farmland + Ink-Wash Mountain Horizon
  // -------------------------------------------------------------------------

  private buildSkyDome(): void {
    const skyGeom = new THREE.SphereGeometry(4800, 32, 20);
    this.skyDomeMat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      uniforms: {
        uZenithColor: { value: new THREE.Color('#7aaed1') },
        uMidSkyColor: { value: new THREE.Color('#c2dfee') },
        uHorizonColor: { value: new THREE.Color('#e2ecd9') },
        uGroundBounceColor: { value: new THREE.Color('#9fb38d') },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
        uSunGlowColor: { value: new THREE.Color('#fff2d2') },
        uSunGlowStrength: { value: 0.42 },
        uStarStrength: { value: 0.0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDomeMesh = new THREE.Mesh(skyGeom, this.skyDomeMat);
    this.skyDomeMesh.frustumCulled = false;
    this.skyDomeMesh.renderOrder = -10;
    this.skyDomeMesh.raycast = () => {};
    this.scene.add(this.skyDomeMesh);
  }

  private buildDioramaLandscape(): void {
    // 1) Outer 5000x5000m painterly ancient farmland plain with synchronized FBM normal + bump + roughness
    const farmlandPbr = this.pbrLib.getOuterFarmlandPbr();
    this.farFarmlandMat = new THREE.MeshStandardMaterial({
      map: farmlandPbr.map,
      normalMap: farmlandPbr.normalMap,
      normalScale: new THREE.Vector2(0.86, 0.86),
      bumpMap: farmlandPbr.bumpMap,
      bumpScale: 0.16,
      roughnessMap: farmlandPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });
    const outerGeom = new THREE.PlaneGeometry(WORLD_SIZE + 1600, WORLD_SIZE + 1600);
    outerGeom.rotateX(-Math.PI / 2);
    this.outerGroundMesh = new THREE.Mesh(outerGeom, this.farFarmlandMat);
    this.outerGroundMesh.position.y = -0.06;
    this.outerGroundMesh.receiveShadow = true;
    this.scene.add(this.outerGroundMesh);

    // 2) Core Sculptable Diorama Terrain (±160m, 128x128 vertex-colored meadow + crisp FBM soil/grass relief)
    const coreGeom = new THREE.PlaneGeometry(
      TERRAIN_CORE_HALF * 2,
      TERRAIN_CORE_HALF * 2,
      TERRAIN_GRID_RES,
      TERRAIN_GRID_RES,
    );
    coreGeom.rotateX(-Math.PI / 2);
    const vertCount = coreGeom.attributes.position.count;
    coreGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));

    const meadowDetail = this.pbrLib.getCoreMeadowDetailMaps();
    this.coreTerrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: meadowDetail.map,
      normalMap: meadowDetail.normalMap,
      normalScale: new THREE.Vector2(1.06, 1.06),
      bumpMap: meadowDetail.bumpMap,
      bumpScale: 0.095,
      roughnessMap: meadowDetail.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });
    this.coreTerrainMesh = new THREE.Mesh(coreGeom, this.coreTerrainMat);
    this.coreTerrainMesh.receiveShadow = true;
    this.scene.add(this.coreTerrainMesh);

    // 3) Animated flowing river/lake shader water (dual-layer ripple normals, specular glints,
    //    depth-map shore shallow transition + lapping foam, Fresnel sky/bank reflection, 3 quality tiers)
    const waterGeom = createAct2WaterGeometry();
    this.waterNormalMap = this.pbrLib.getWaterWaveNormalMap();
    this.waterDepthFlowTex = buildWaterDepthFlowTexture(this.terrain);
    this.waterMat = createAct2WaterMaterial(
      this.waterNormalMap,
      this.waterDepthFlowTex,
      this.isSoftwareWebGL ? 'low' : this.qualityTier,
    );
    this.waterMesh = new THREE.Mesh(waterGeom, this.waterMat);
    // Static small lift (+0.012m) paired with polygonOffset prevents terrain-water coplanar z-fighting
    this.waterMesh.position.y = WATER_LEVEL_Y + 0.012;
    this.waterMesh.visible = false;
    this.waterMesh.renderOrder = 2;
    this.waterMesh.raycast = () => {};
    this.scene.add(this.waterMesh);

    // 4) Soft multi-ring ink-wash mountain silhouettes (青绿山水, smooth normals + atmospheric horizon fogging)
    this.mountainMatNear = new THREE.MeshStandardMaterial({
      color: '#789878',
      roughness: 0.97,
      vertexColors: true,
      envMapIntensity: 0.24,
      fog: true,
    });
    this.mountainMatFar = new THREE.MeshStandardMaterial({
      color: '#9bb4aa',
      roughness: 0.99,
      vertexColors: true,
      envMapIntensity: 0.2,
      fog: true,
    });

    // Inner atmospheric foothills ring (320..490m — 3-stop misty valley -> celadon slope -> luminous ridge)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.08;
      const dist = 335 + (i % 3) * 58;
      const r = 74 + (i % 4) * 26;
      const h = 24 + (i % 5) * 11;
      const ridgeGeom = new THREE.ConeGeometry(r, h, 14);
      applyMountainVertexGradient(ridgeGeom, '#b5c7ba', '#89a38c', '#dce7dc');
      const ridge = new THREE.Mesh(ridgeGeom, this.mountainMatNear);
      ridge.position.set(Math.cos(a) * dist, h * 0.36 - 4, Math.sin(a) * dist);
      ridge.scale.set(1.55, 1, 0.88);
      ridge.rotation.y = a + 0.3;
      ridge.raycast = () => {};
      this.mountainsGroup.add(ridge);
    }
    // Mid-distance soft rolling hills around the county basin (680..1120m)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + 0.14;
      const dist = 690 + (i % 4) * 125;
      const r = 175 + (i % 4) * 58;
      const h = 58 + (i % 5) * 24;
      const hillGeom = new THREE.ConeGeometry(r, h, 14);
      applyMountainVertexGradient(hillGeom, '#c3d3cd', '#829c98', '#e2edea');
      const hill = new THREE.Mesh(hillGeom, this.mountainMatNear);
      hill.position.set(Math.cos(a) * dist, h * 0.4 - 10, Math.sin(a) * dist);
      hill.scale.set(1.38, 1, 0.88);
      hill.rotation.y = a;
      hill.raycast = () => {};
      this.mountainsGroup.add(hill);
    }
    // Far misty ink-wash mountain silhouettes (1450..2350m, 3-stop ink-wash indigo-mist gradient)
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const dist = 1480 + (i % 4) * 260;
      const r = 340 + (i % 5) * 95;
      const h = 155 + (i % 6) * 55;
      const peakGeom = new THREE.ConeGeometry(r, h, 14);
      applyMountainVertexGradient(peakGeom, '#d4e1e2', '#90a9b4', '#eef5f6');
      const peak = new THREE.Mesh(peakGeom, this.mountainMatFar);
      peak.position.set(Math.cos(a) * dist, h * 0.44 - 22, Math.sin(a) * dist);
      peak.raycast = () => {};
      this.mountainsGroup.add(peak);
    }
    this.scene.add(this.mountainsGroup);

    // Subtle wooden boundary corner cairns at ±2500m (natural outdoor markers, not harsh red wall)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(8, 12, 22, 6), this.plinthMaterial);
        beacon.position.set(sx * WORLD_HALF, 11, sz * WORLD_HALF);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(14, 11, 6), this.roofPaintMaterials.dark_tile);
        cap.position.set(sx * WORLD_HALF, 26, sz * WORLD_HALF);
        this.scene.add(beacon, cap);
      }
    }

    this.refreshTerrainMeshGeometry();
  }

  private buildSeasonalParticles(): void {
    const poolCount = 80; // Tiered cap: low=0, mid=40, high=80
    const pos = new Float32Array(poolCount * 3);
    for (let i = 0; i < poolCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = 1.5 + Math.random() * 20;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const initialCap = this.isSoftwareWebGL ? 0 : QUALITY_PRESETS[this.qualityTier].maxParticles;
    this.activeParticleCount = Math.min(poolCount, initialCap);
    geom.setDrawRange(0, this.activeParticleCount);
    const mat = new THREE.PointsMaterial({
      color: '#ffd4df',
      size: 0.34,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.particlePositions = pos;
    this.particleMat = mat;
    this.particlePoints = new THREE.Points(geom, mat);
    this.particlePoints.frustumCulled = false;
    this.particlePoints.raycast = () => {};
    this.particlePoints.visible = this.activeParticleCount > 0;
    this.scene.add(this.particlePoints);
  }

  public syncTerrain(stamps: TerrainStamp[]): void {
    this.latestTerrainStamps = stamps;
    this.terrain.rebuildFromStamps(stamps);
    this.refreshTerrainMeshGeometry();
    this.waterDepthFlowTex = buildWaterDepthFlowTexture(this.terrain, this.waterDepthFlowTex);
    if (this.waterMat) {
      this.waterMat.uniforms.uDepthMap.value = this.waterDepthFlowTex;
    }
    this.waterMesh.visible = this.terrain.hasWater;
    // Re-seat dependent objects on the newly sculpted hills/rivers
    this.syncScene(this.latestModels, this.latestWalls, this.selectedRoomId);
    this.syncTrees(this.latestTrees);
    this.syncCityWalls(
      this.latestCityWalls,
      this.latestCityTowers,
      this.latestCityGates,
      this.selectedGateId,
      this.selectedCityWallId,
      this.selectedCityTowerId,
    );
    this.syncPathsAndProps(this.latestPaths, this.latestProps);
    this.refreshSelectionHighlight();
  }

  private refreshTerrainMeshGeometry(): void {
    const geom = this.coreTerrainMesh.geometry as THREE.PlaneGeometry;
    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    const colAttr = geom.attributes.color as THREE.BufferAttribute;
    const stride = TERRAIN_GRID_RES + 1;

    // Deepened seasonal ground palette (rich pastoral greens & warm earth, zero pale washed-out glare)
    const grassHex =
      this.seasonPreset === 'winter'
        ? '#b8c8d2'
        : this.seasonPreset === 'autumn'
          ? '#8c8646'
          : this.seasonPreset === 'summer'
            ? '#4f7a3e'
            : '#5f8446';
    const warmMeadowHex =
      this.seasonPreset === 'winter'
        ? '#cddae3'
        : this.seasonPreset === 'autumn'
          ? '#a89454'
          : '#7b9854';
    const hillRockHex = this.seasonPreset === 'winter' ? '#95a5b0' : '#6d6d58';
    const riverBankHex =
      this.seasonPreset === 'winter'
        ? '#96a8b5'
        : this.seasonPreset === 'autumn'
          ? '#9e8658'
          : '#98845c';
    const riverBedHex =
      this.seasonPreset === 'winter'
        ? '#2a4454'
        : this.seasonPreset === 'autumn'
          ? '#334845'
          : '#2b4945';

    const cGrass = new THREE.Color(grassHex);
    const cMeadow = new THREE.Color(warmMeadowHex);
    const cRock = new THREE.Color(hillRockHex);
    const cBank = new THREE.Color(riverBankHex);
    const cBed = new THREE.Color(riverBedHex);
    const cBankMoss = new THREE.Color(
      this.seasonPreset === 'winter'
        ? '#9db2bc'
        : this.seasonPreset === 'autumn'
          ? '#7f7f44'
          : this.seasonPreset === 'summer'
            ? '#3e6d36'
            : '#507b42',
    );
    const cRockLight = new THREE.Color(
      this.seasonPreset === 'winter' ? '#b4c2cb' : '#8d8774',
    );
    const cBedPebble = new THREE.Color(
      this.seasonPreset === 'winter' ? '#3d5868' : '#4a6258',
    );
    const cOuter = new THREE.Color(
      this.seasonPreset === 'winter'
        ? '#b0c0ca'
        : this.seasonPreset === 'autumn'
          ? '#9a8c56'
          : this.seasonPreset === 'summer'
            ? '#587c43'
            : '#6b8c4e',
    );
    const cWarmEarth = new THREE.Color(
      this.seasonPreset === 'winter'
        ? '#a7b6c2'
        : this.seasonPreset === 'autumn'
          ? '#927b4f'
          : '#857752',
    );
    const cLushGrass = new THREE.Color(
      this.seasonPreset === 'winter'
        ? '#a3b8c2'
        : this.seasonPreset === 'autumn'
          ? '#6f7039'
          : this.seasonPreset === 'summer'
            ? '#3c662e'
            : '#476d35',
    );
    const outCol = new THREE.Color();

    for (let iz = 0; iz <= TERRAIN_GRID_RES; iz++) {
      for (let ix = 0; ix <= TERRAIN_GRID_RES; ix++) {
        const idx = iz * stride + ix;
        const h = this.terrain.heights[idx];
        const x = posAttr.getX(idx);
        const z = posAttr.getZ(idx);

        // Organic edge factor so ±160m core meadow dissolves smoothly into outer plain (zero square edge seam)
        const distFromCore = Math.hypot(x, z);
        const edgeAxis = Math.max(Math.abs(x), Math.abs(z)) / TERRAIN_CORE_HALF;
        const edgeJitter = Math.sin(x * 0.032 + z * 0.021) * 0.045 + Math.cos(z * 0.028 - x * 0.019) * 0.035;
        const edgeBlendT = Math.max(0, Math.min(1, (edgeAxis + edgeJitter - 0.68) / 0.32));
        const edgeSmooth = edgeBlendT * edgeBlendT * (3 - 2 * edgeBlendT);
        const skirtDropT = Math.max(0, Math.min(1, (edgeAxis - 0.91) / 0.09));
        const skirtDrop = skirtDropT * skirtDropT * -0.072;

        // Gentle organic micro-undulation outside flat town center so meadow feels handcrafted
        const micro =
          distFromCore > 48
            ? Math.sin(x * 0.045) *
              Math.cos(z * 0.045) *
              0.24 *
              Math.min(1, (distFromCore - 48) / 40) *
              (1 - skirtDropT)
            : 0;
        posAttr.setY(idx, h * (1 - skirtDropT * 0.85) + micro + skirtDrop);

        // Multi-scale painterly grass/clover/soil noise scatter (rich contrast from 40° view & close-up)
        const nBroad = 0.5 + 0.5 * Math.sin(x * 0.042 + z * 0.036) * Math.cos(z * 0.039 - x * 0.028);
        const nMid = 0.5 + 0.5 * Math.sin(x * 0.115 - z * 0.088 + 1.3) * Math.cos(z * 0.105 + x * 0.072);
        const nFine = 0.5 + 0.5 * Math.sin(x * 0.24 + z * 0.21) * Math.sin(z * 0.27 - x * 0.19);
        const nSpeck = 0.5 + 0.5 * Math.sin(x * 0.43 - z * 0.37 + 0.7) * Math.cos(z * 0.41 + x * 0.31);

        // Soft elevation-driven meadow gradation (cooler lush valleys -> sunlit warm rises)
        const elevWarmT = Math.max(0, Math.min(1, (h + 0.1) / 1.4));
        outCol.copy(cGrass).lerp(cMeadow, Math.min(0.85, nBroad * 0.38 + nMid * 0.22 + elevWarmT * 0.26));

        // Natural lush grass-tone noise pockets scattered across open ground
        const lushMix = Math.max(0, (nMid * 0.55 + nSpeck * 0.45) - 0.38) * 0.66;
        if (lushMix > 0) {
          outCol.lerp(cLushGrass, Math.min(0.72, lushMix));
        }

        // Warm earthen loam patches across open meadow & subtle compacted-earth hint in town center
        if (this.seasonPreset !== 'winter') {
          const soilPatch = Math.max(0, nMid * 0.55 + nFine * 0.45 - 0.54) * 0.50;
          if (soilPatch > 0) {
            outCol.lerp(cWarmEarth, soilPatch);
          }
          if (distFromCore < 32 && h > -0.15 && h < 0.35) {
            const coreBlend = (1 - distFromCore / 32) * (0.11 + nFine * 0.09);
            outCol.lerp(cWarmEarth, coreBlend);
          }
        }

        // Bank-slope mossy vegetation transition -> sandy wet shoreline -> dappled underwater pebble bed
        if (h < WATER_LEVEL_Y + 0.55 && h >= WATER_LEVEL_Y + 0.12) {
          const mossT = 1 - Math.abs((h - (WATER_LEVEL_Y + 0.32)) / 0.23);
          const mossSmooth = Math.max(0, mossT) * (0.42 + nMid * 0.36);
          outCol.lerp(cBankMoss, Math.min(0.65, mossSmooth));
        }
        if (h < WATER_LEVEL_Y + 0.22) {
          const bankT = Math.min(1, Math.max(0, (WATER_LEVEL_Y + 0.22 - h) / 0.72));
          const bankSmooth = bankT * bankT * (3 - 2 * bankT);
          outCol.lerp(cBank, Math.min(0.92, bankSmooth * 1.05));
          if (h < WATER_LEVEL_Y - 0.12) {
            const bedT = Math.min(1, Math.max(0, (WATER_LEVEL_Y - 0.12 - h) / 1.05));
            const bedSmooth = bedT * bedT * (3 - 2 * bedT);
            outCol.lerp(cBed, bedSmooth);
            // Subtle dappled riverbed gravel/stone tone peeking through translucent shallow water
            if (nSpeck > 0.46) {
              outCol.lerp(cBedPebble, (nSpeck - 0.46) * 0.65 * (1 - bedSmooth * 0.55));
            }
          }
        } else if (h > 0.65) {
          // Stratified hillside rock-soil transition: mossy soil -> banded limestone/slate -> sunlit ridge cap
          const soilSlopeT = Math.min(0.55, Math.max(0, (h - 0.65) / 1.1) * 0.48);
          outCol.lerp(cWarmEarth, soilSlopeT * (0.55 + nBroad * 0.45));
          if (h > 1.05) {
            const strata = 0.5 + 0.5 * Math.sin(h * 4.4 + nMid * 1.8);
            const rockT = Math.min(0.82, ((h - 1.05) / 3.8) * (0.82 + strata * 0.28));
            outCol.lerp(strata > 0.58 ? cRockLight : cRock, rockT);
          }
        }

        // Smooth perimeter crossfade into outer farmland palette
        if (edgeSmooth > 0.001) {
          outCol.lerp(cOuter, edgeSmooth);
        }

        colAttr.setXYZ(idx, outCol.r, outCol.g, outCol.b);
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geom.computeVertexNormals();
  }

  /**
   * Builds low-cost GPU-instanced ambient natural ground scatter (grass tufts, small shrubs, mossy stones)
   * with raycast disabled so it adds organic visual depth without ever blocking building or picking.
   */
  private buildAmbientGroundFoliage(): void {
    // 1) Meadow grass tufts reusing weedGeom with gentle breeze sway
    this.ambientGrassMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      envMapIntensity: 0.34,
      side: THREE.DoubleSide,
    });
    attachGentleWindSway(this.ambientGrassMat, this.windTimeUniform, 0.04, 0.45, 0.026, 1.15);
    this.ambientGrassMesh = new THREE.InstancedMesh(this.weedGeom, this.ambientGrassMat, 720);
    this.ambientGrassMesh.count = 0;
    this.ambientGrassMesh.frustumCulled = false;
    this.ambientGrassMesh.receiveShadow = true;
    this.ambientGrassMesh.raycast = () => {};

    // 2) Pastel meadow wildflower clusters (tiny cream, buttercup, blush-pink specks)
    this.ambientFlowerGeom = createWildflowerClusterGeometry();
    this.ambientFlowerMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      vertexColors: true,
      envMapIntensity: 0.36,
    });
    attachGentleWindSway(this.ambientFlowerMat, this.windTimeUniform, 0.02, 0.25, 0.018, 1.2);
    this.ambientFlowerMesh = new THREE.InstancedMesh(this.ambientFlowerGeom, this.ambientFlowerMat, 260);
    this.ambientFlowerMesh.count = 0;
    this.ambientFlowerMesh.frustumCulled = false;
    this.ambientFlowerMesh.receiveShadow = true;
    this.ambientFlowerMesh.raycast = () => {};

    // 3) Slender shoreline reeds & cattails hugging natural & user-dug riverbanks
    this.ambientReedGeom = createShoreReedGeometry();
    this.ambientReedMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      vertexColors: true,
      envMapIntensity: 0.36,
    });
    attachGentleWindSway(this.ambientReedMat, this.windTimeUniform, 0.08, 1.0, 0.042, 0.95);
    this.ambientReedMesh = new THREE.InstancedMesh(this.ambientReedGeom, this.ambientReedMat, 280);
    this.ambientReedMesh.count = 0;
    this.ambientReedMesh.frustumCulled = false;
    this.ambientReedMesh.receiveShadow = true;
    this.ambientReedMesh.raycast = () => {};

    // 4) Small organic multi-puff low shrubs (smooth normals + vertical vertex gradient)
    this.ambientShrubGeom = mergeColoredGeometries([
      makeFoliagePuff(0.42, 0.0, 0.22, 0.0, 1.18, 0.78, 1.12, 0.68, 1.14),
      makeFoliagePuff(0.30, 0.28, 0.16, 0.12, 1.06, 0.76, 1.06, 0.66, 1.12),
      makeFoliagePuff(0.28, -0.24, 0.18, -0.14, 1.04, 0.78, 1.04, 0.66, 1.12),
    ]);
    this.ambientShrubMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      vertexColors: true,
      envMapIntensity: 0.4,
    });
    this.ambientShrubMesh = new THREE.InstancedMesh(this.ambientShrubGeom, this.ambientShrubMat, 110);
    this.ambientShrubMesh.count = 0;
    this.ambientShrubMesh.frustumCulled = false;
    this.ambientShrubMesh.receiveShadow = true;
    this.ambientShrubMesh.raycast = () => {};

    // 5) Mossy field pebbles & accent rocks + submerged riverbed stones (reuses ambientStoneGeom)
    this.ambientStoneGeom = new THREE.DodecahedronGeometry(0.28, 0);
    this.ambientStoneGeom.scale(1.25, 0.56, 1.05);
    this.ambientStoneMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      envMapIntensity: 0.32,
    });
    this.ambientStoneMesh = new THREE.InstancedMesh(this.ambientStoneGeom, this.ambientStoneMat, 110);
    this.ambientStoneMesh.count = 0;
    this.ambientStoneMesh.frustumCulled = false;
    this.ambientStoneMesh.receiveShadow = true;
    this.ambientStoneMesh.raycast = () => {};

    this.submergedPebbleMesh = new THREE.InstancedMesh(this.ambientStoneGeom, this.ambientStoneMat, 160);
    this.submergedPebbleMesh.count = 0;
    this.submergedPebbleMesh.frustumCulled = false;
    this.submergedPebbleMesh.receiveShadow = false;
    this.submergedPebbleMesh.raycast = () => {};

    // 6) Submerged soft olive-jade waterweed tufts gleaming beneath clear shallow water
    this.submergedWeedMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.94,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    });
    attachGentleWindSway(this.submergedWeedMat, this.windTimeUniform, 0.03, 0.42, 0.032, 0.72);
    this.submergedWeedMesh = new THREE.InstancedMesh(this.weedGeom, this.submergedWeedMat, 140);
    this.submergedWeedMesh.count = 0;
    this.submergedWeedMesh.frustumCulled = false;
    this.submergedWeedMesh.receiveShadow = false;
    this.submergedWeedMesh.raycast = () => {};

    this.scene.add(
      this.ambientGrassMesh,
      this.ambientFlowerMesh,
      this.ambientReedMesh,
      this.ambientShrubMesh,
      this.ambientStoneMesh,
      this.submergedPebbleMesh,
      this.submergedWeedMesh,
    );
    this.syncAmbientGroundFoliage();
  }

  private isGroundScatterBlocked(x: number, z: number, pad: number): boolean {
    for (let i = 0; i < this.latestModels.length; i++) {
      const b = this.latestModels[i].topology.bbox;
      if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
        return true;
      }
    }
    for (let i = 0; i < this.latestProps.length; i++) {
      const p = this.latestProps[i];
      if (Math.hypot(x - p.x, z - p.z) < pad + 1.1) return true;
    }
    for (let i = 0; i < this.latestPaths.length; i++) {
      const pts = this.latestPaths[i].points;
      for (let k = 0; k < pts.length - 1; k++) {
        const ax = pts[k].x;
        const az = pts[k].z;
        const bx = pts[k + 1].x;
        const bz = pts[k + 1].z;
        const dx = bx - ax;
        const dz = bz - az;
        const lenSq = dx * dx + dz * dz;
        const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < pad + 1.15) {
          return true;
        }
      }
    }
    for (let i = 0; i < this.latestCityWalls.length; i++) {
      const w = this.latestCityWalls[i];
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / lenSq)) : 0;
      if (Math.hypot(x - (w.x1 + dx * t), z - (w.z1 + dz * t)) < pad + 1.8) {
        return true;
      }
    }
    return false;
  }

  private syncAmbientGroundFoliage(): void {
    if (!this.ambientGrassMesh || !this.ambientShrubMesh || !this.ambientStoneMesh) return;

    const tier = this.isSoftwareWebGL ? 'low' : this.qualityTier;
    const grassTarget = tier === 'high' ? 660 : tier === 'mid' ? 400 : 180;
    const shrubTarget = tier === 'high' ? 84 : tier === 'mid' ? 52 : 24;
    const stoneTarget = tier === 'high' ? 92 : tier === 'mid' ? 56 : 28;

    const grassPalette =
      this.seasonPreset === 'winter'
        ? ['#a9b8b2', '#94a6a0', '#b7c3bd']
        : this.seasonPreset === 'autumn'
          ? ['#9c9452', '#b49e56', '#7e8648']
          : this.seasonPreset === 'summer'
            ? ['#557f43', '#66924d', '#49733a']
            : ['#6e9654', '#81a662', '#60894a'];
    const shrubPalette =
      this.seasonPreset === 'winter'
        ? ['#9aaeb0', '#b2c2c6', '#83979a']
        : this.seasonPreset === 'autumn'
          ? ['#a68846', '#ba954c', '#7f7842']
          : this.seasonPreset === 'summer'
            ? ['#437039', '#528244', '#3b6434']
            : ['#588747', '#6c9a55', '#7ea864'];
    const stonePalette =
      this.seasonPreset === 'winter'
        ? ['#b8c2c8', '#9eaab2', '#cbd3d8']
        : ['#8d8a7e', '#7e7d74', '#9c9686'];

    const dummy = this.dummyObj;
    const col = new THREE.Color();

    // 1) Organic clustered grass tufts scattered across ±146m (clumped naturally, leaving paths/plazas clean)
    let gCount = 0;
    for (let i = 0; i < grassTarget * 2 && gCount < grassTarget; i++) {
      const ang = seededUnit(i * 19 + 7, 1) * Math.PI * 2;
      const rNorm = Math.pow(seededUnit(i * 19 + 7, 2), 0.78);
      const radius = 14 + rNorm * 130;
      const cx = Math.cos(ang) * radius + (seededUnit(i, 3) - 0.5) * 6;
      const cz = Math.sin(ang) * radius + (seededUnit(i, 4) - 0.5) * 6;
      const clusterCount = seededUnit(i, 10) > 0.45 ? 2 : 1;
      for (let c = 0; c < clusterCount && gCount < grassTarget; c++) {
        const x = cx + (c === 0 ? 0 : (seededUnit(i + c * 31, 11) - 0.5) * 1.9);
        const z = cz + (c === 0 ? 0 : (seededUnit(i + c * 31, 12) - 0.5) * 1.9);
        if (Math.abs(x) > TERRAIN_CORE_HALF - 8 || Math.abs(z) > TERRAIN_CORE_HALF - 8) continue;
        const gy = this.terrain.getHeight(x, z);
        if (gy < WATER_LEVEL_Y + 0.08) continue;
        if (this.isGroundScatterBlocked(x, z, 0.95)) continue;

        const s = 0.65 + seededUnit(i + c * 17, 5) * 0.85;
        dummy.position.set(x, gy - 0.015, z);
        dummy.rotation.set(0, seededUnit(i + c * 17, 6) * Math.PI * 2, 0);
        dummy.scale.set(s, s * (0.72 + seededUnit(i + c * 17, 7) * 0.55), s);
        dummy.updateMatrix();
        this.ambientGrassMesh.setMatrixAt(gCount, dummy.matrix);
        col.set(grassPalette[(i + c) % grassPalette.length]);
        col.offsetHSL(0, (seededUnit(i + c, 8) - 0.5) * 0.06, (seededUnit(i + c, 9) - 0.5) * 0.08);
        this.ambientGrassMesh.setColorAt(gCount, col);
        gCount++;
      }
    }
    this.ambientGrassMesh.count = gCount;
    this.ambientGrassMesh.instanceMatrix.needsUpdate = true;
    if (this.ambientGrassMesh.instanceColor) this.ambientGrassMesh.instanceColor.needsUpdate = true;

    // 2) Small low shrubs along meadow outskirts & natural pockets (radius 24m..142m)
    let sCount = 0;
    for (let i = 0; i < shrubTarget * 3 && sCount < shrubTarget; i++) {
      const ang = seededUnit(i * 31 + 11, 1) * Math.PI * 2;
      const radius = 24 + Math.pow(seededUnit(i * 31 + 11, 2), 0.78) * 118;
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      if (Math.abs(x) > TERRAIN_CORE_HALF - 10 || Math.abs(z) > TERRAIN_CORE_HALF - 10) continue;
      const gy = this.terrain.getHeight(x, z);
      if (gy < WATER_LEVEL_Y + 0.14) continue;
      if (this.isGroundScatterBlocked(x, z, 1.8)) continue;

      const sc = 0.75 + seededUnit(i, 3) * 1.15;
      dummy.position.set(x, gy + 0.18 * sc, z);
      dummy.rotation.set(0, seededUnit(i, 4) * Math.PI * 2, 0);
      dummy.scale.set(sc * (0.9 + seededUnit(i, 5) * 0.35), sc * (0.75 + seededUnit(i, 6) * 0.3), sc);
      dummy.updateMatrix();
      this.ambientShrubMesh.setMatrixAt(sCount, dummy.matrix);
      col.set(shrubPalette[i % shrubPalette.length]);
      col.offsetHSL(0, 0, (seededUnit(i, 7) - 0.5) * 0.07);
      this.ambientShrubMesh.setColorAt(sCount, col);
      sCount++;
    }
    this.ambientShrubMesh.count = sCount;
    this.ambientShrubMesh.instanceMatrix.needsUpdate = true;
    if (this.ambientShrubMesh.instanceColor) this.ambientShrubMesh.instanceColor.needsUpdate = true;

    // 3) Mossy accent stones & pebbles scattered organically
    let rCount = 0;
    for (let i = 0; i < stoneTarget * 3 && rCount < stoneTarget; i++) {
      const ang = seededUnit(i * 43 + 17, 1) * Math.PI * 2;
      const radius = 18 + Math.pow(seededUnit(i * 43 + 17, 2), 0.8) * 124;
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      if (Math.abs(x) > TERRAIN_CORE_HALF - 10 || Math.abs(z) > TERRAIN_CORE_HALF - 10) continue;
      const gy = this.terrain.getHeight(x, z);
      if (gy < WATER_LEVEL_Y + 0.05) continue;
      if (this.isGroundScatterBlocked(x, z, 1.4)) continue;

      const sc = 0.65 + seededUnit(i, 3) * 1.35;
      dummy.position.set(x, gy + 0.06 * sc, z);
      dummy.rotation.set(seededUnit(i, 4) * 0.25, seededUnit(i, 5) * Math.PI * 2, seededUnit(i, 6) * 0.25);
      dummy.scale.set(sc, sc * (0.7 + seededUnit(i, 7) * 0.45), sc * (0.85 + seededUnit(i, 8) * 0.35));
      dummy.updateMatrix();
      this.ambientStoneMesh.setMatrixAt(rCount, dummy.matrix);
      col.set(stonePalette[i % stonePalette.length]);
      col.offsetHSL(0, 0, (seededUnit(i, 9) - 0.5) * 0.08);
      this.ambientStoneMesh.setColorAt(rCount, col);
      rCount++;
    }
    this.ambientStoneMesh.count = rCount;
    this.ambientStoneMesh.instanceMatrix.needsUpdate = true;
    if (this.ambientStoneMesh.instanceColor) this.ambientStoneMesh.instanceColor.needsUpdate = true;

    // 4) Pastel wildflower clusters tucked naturally across open meadow (dormant in winter)
    if (this.ambientFlowerMesh) {
      const flowerTarget =
        this.seasonPreset === 'winter'
          ? 0
          : tier === 'high'
            ? 240
            : tier === 'mid'
              ? 145
              : 60;
      const flowerPalette =
        this.seasonPreset === 'autumn'
          ? ['#e5c574', '#d8a65a', '#eadcc0', '#d5936a']
          : this.seasonPreset === 'summer'
            ? ['#f4ecc8', '#f2d57c', '#e6c2d2', '#d7d5eb']
            : ['#f7e8d4', '#f4c8d4', '#f2dd8a', '#e2d7f0'];
      let fCount = 0;
      for (let i = 0; i < flowerTarget * 3 && fCount < flowerTarget; i++) {
        const ang = seededUnit(i * 29 + 13, 1) * Math.PI * 2;
        const radius = 12 + Math.pow(seededUnit(i * 29 + 13, 2), 0.74) * 116;
        const x = Math.cos(ang) * radius + (seededUnit(i, 3) - 0.5) * 4.5;
        const z = Math.sin(ang) * radius + (seededUnit(i, 4) - 0.5) * 4.5;
        if (Math.abs(x) > TERRAIN_CORE_HALF - 10 || Math.abs(z) > TERRAIN_CORE_HALF - 10) continue;
        const gy = this.terrain.getHeight(x, z);
        if (gy < WATER_LEVEL_Y + 0.14 || gy > 1.2) continue;
        if (this.isGroundScatterBlocked(x, z, 1.05)) continue;

        const sc = 0.72 + seededUnit(i, 5) * 0.78;
        dummy.position.set(x, gy - 0.01, z);
        dummy.rotation.set(0, seededUnit(i, 6) * Math.PI * 2, 0);
        dummy.scale.set(sc, sc * (0.82 + seededUnit(i, 7) * 0.36), sc);
        dummy.updateMatrix();
        this.ambientFlowerMesh.setMatrixAt(fCount, dummy.matrix);
        col.set(flowerPalette[i % flowerPalette.length]);
        col.offsetHSL((seededUnit(i, 8) - 0.5) * 0.03, 0, (seededUnit(i, 9) - 0.5) * 0.06);
        this.ambientFlowerMesh.setColorAt(fCount, col);
        fCount++;
      }
      this.ambientFlowerMesh.count = fCount;
      this.ambientFlowerMesh.instanceMatrix.needsUpdate = true;
      if (this.ambientFlowerMesh.instanceColor) this.ambientFlowerMesh.instanceColor.needsUpdate = true;
    }

    // 5) Automatic riverbank reeds + submerged riverbed pebbles & waterweeds (reacts live to dug rivers!)
    const stride = TERRAIN_GRID_RES + 1;
    const cellSpan = (TERRAIN_CORE_HALF * 2) / TERRAIN_GRID_RES;
    const reedTarget = tier === 'high' ? 260 : tier === 'mid' ? 165 : 64;
    const pebbleTarget = tier === 'high' ? 150 : tier === 'mid' ? 96 : 42;
    const subWeedTarget = tier === 'high' ? 128 : tier === 'mid' ? 80 : 32;

    const reedPalette =
      this.seasonPreset === 'winter'
        ? ['#a8a18e', '#9a9888', '#b8b29f']
        : this.seasonPreset === 'autumn'
          ? ['#a49752', '#8b8347', '#baa55d']
          : ['#567d47', '#678d52', '#496e3f'];
    const subPebblePalette = ['#68726a', '#7c7b6e', '#586862', '#8a8272'];
    const subWeedPalette = ['#325947', '#3f6950', '#2b4d42'];

    let reedCount = 0;
    let pebbleCount = 0;
    let subWeedCount = 0;

    // Scan terrain heightfield cells deterministically (step 2 keeps sync < 0.4ms on mobile!)
    for (let iz = 2; iz < TERRAIN_GRID_RES - 1; iz += 2) {
      for (let ix = 2; ix < TERRAIN_GRID_RES - 1; ix += 2) {
        const idx = iz * stride + ix;
        const h = this.terrain.heights[idx];
        const cellSeed = iz * 389 + ix * 173 + 19;
        const wx = -TERRAIN_CORE_HALF + ix * cellSpan + (seededUnit(cellSeed, 1) - 0.5) * cellSpan * 0.85;
        const wz = -TERRAIN_CORE_HALF + iz * cellSpan + (seededUnit(cellSeed, 2) - 0.5) * cellSpan * 0.85;

        // Shoreline reeds right along shallow bank edge (never blocking bridges or roads)
        if (
          this.ambientReedMesh &&
          reedCount < reedTarget &&
          h >= WATER_LEVEL_Y - 0.05 &&
          h <= WATER_LEVEL_Y + 0.34 &&
          seededUnit(cellSeed, 3) < 0.46
        ) {
          // Verify nearby cell is actually wet water so reeds only grow by real rivers/ponds
          const nearWet =
            this.terrain.heights[idx - 1] < WATER_LEVEL_Y - 0.05 ||
            this.terrain.heights[idx + 1] < WATER_LEVEL_Y - 0.05 ||
            this.terrain.heights[idx - stride] < WATER_LEVEL_Y - 0.05 ||
            this.terrain.heights[idx + stride] < WATER_LEVEL_Y - 0.05;
          if (nearWet && !this.isGroundScatterBlocked(wx, wz, 0.75)) {
            const gy = this.terrain.getHeight(wx, wz);
            if (gy >= WATER_LEVEL_Y - 0.08 && gy <= WATER_LEVEL_Y + 0.36) {
              const sc = 0.75 + seededUnit(cellSeed, 4) * 0.75;
              dummy.position.set(wx, gy - 0.03, wz);
              dummy.rotation.set(0, seededUnit(cellSeed, 5) * Math.PI * 2, 0);
              dummy.scale.set(sc, sc * (0.8 + seededUnit(cellSeed, 6) * 0.55), sc);
              dummy.updateMatrix();
              this.ambientReedMesh.setMatrixAt(reedCount, dummy.matrix);
              col.set(reedPalette[reedCount % reedPalette.length]);
              col.offsetHSL(0, 0, (seededUnit(cellSeed, 7) - 0.5) * 0.08);
              this.ambientReedMesh.setColorAt(reedCount, col);
              reedCount++;
            }
          }
        }

        // Submerged rounded river pebbles & soft waterweeds peeking through clear shallow water
        if (h < WATER_LEVEL_Y - 0.12 && h > WATER_LEVEL_Y - 1.15) {
          const gy = this.terrain.getHeight(wx, wz);
          if (
            this.submergedPebbleMesh &&
            pebbleCount < pebbleTarget &&
            seededUnit(cellSeed, 8) < 0.32
          ) {
            const sc = 0.7 + seededUnit(cellSeed, 9) * 1.35;
            dummy.position.set(wx, gy + 0.04 * sc, wz);
            dummy.rotation.set(
              seededUnit(cellSeed, 10) * 0.25,
              seededUnit(cellSeed, 11) * Math.PI * 2,
              seededUnit(cellSeed, 12) * 0.25,
            );
            dummy.scale.set(sc * 1.15, sc * 0.62, sc * 0.95);
            dummy.updateMatrix();
            this.submergedPebbleMesh.setMatrixAt(pebbleCount, dummy.matrix);
            col.set(subPebblePalette[pebbleCount % subPebblePalette.length]);
            col.offsetHSL(0, 0, (seededUnit(cellSeed, 13) - 0.5) * 0.08);
            this.submergedPebbleMesh.setColorAt(pebbleCount, col);
            pebbleCount++;
          } else if (
            this.submergedWeedMesh &&
            subWeedCount < subWeedTarget &&
            seededUnit(cellSeed, 14) < 0.24
          ) {
            const maxWeedH = Math.max(0.22, Math.min(0.65, WATER_LEVEL_Y - gy - 0.08));
            const sc = 0.72 + seededUnit(cellSeed, 15) * 0.65;
            dummy.position.set(wx, gy - 0.02, wz);
            dummy.rotation.set(0, seededUnit(cellSeed, 16) * Math.PI * 2, 0);
            dummy.scale.set(sc, maxWeedH * 1.3, sc);
            dummy.updateMatrix();
            this.submergedWeedMesh.setMatrixAt(subWeedCount, dummy.matrix);
            col.set(subWeedPalette[subWeedCount % subWeedPalette.length]);
            this.submergedWeedMesh.setColorAt(subWeedCount, col);
            subWeedCount++;
          }
        }
      }
    }

    if (this.ambientReedMesh) {
      this.ambientReedMesh.count = reedCount;
      this.ambientReedMesh.instanceMatrix.needsUpdate = true;
      if (this.ambientReedMesh.instanceColor) this.ambientReedMesh.instanceColor.needsUpdate = true;
    }
    if (this.submergedPebbleMesh) {
      this.submergedPebbleMesh.count = pebbleCount;
      this.submergedPebbleMesh.instanceMatrix.needsUpdate = true;
      if (this.submergedPebbleMesh.instanceColor) this.submergedPebbleMesh.instanceColor.needsUpdate = true;
    }
    if (this.submergedWeedMesh) {
      this.submergedWeedMesh.count = subWeedCount;
      this.submergedWeedMesh.instanceMatrix.needsUpdate = true;
      if (this.submergedWeedMesh.instanceColor) this.submergedWeedMesh.instanceColor.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------------------
  // Lighting, Time of Day (4) & Seasons (4)
  // -------------------------------------------------------------------------

  public getQualityTier(): QualityTier {
    return this.qualityTier;
  }

  private configureBloomForQuality(enableBloom: boolean): void {
    const shouldUse = enableBloom && !this.isSoftwareWebGL;
    this.useBloom = shouldUse;
    if (!shouldUse) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const preset = QUALITY_PRESETS.high;
    if (!this.bloomPass) {
      this.bloomPass = new LightBloomPass(
        this.renderer,
        w,
        h,
        preset.bloomThreshold, // 0.88
        preset.bloomStrength, // 0.22
        preset.bloomRadius, // 0.45
      );
    } else {
      this.bloomPass.setParams(preset.bloomThreshold, preset.bloomStrength, preset.bloomRadius);
      this.bloomPass.setSize(w, h);
    }
  }

  private refreshAllPbrMaterials(): void {
    const bluestonePbr = this.pbrLib.getBluestonePlinthPbr();
    const blueBrickPbr = this.pbrLib.getWallPaintPbr('blue_brick');
    const farmlandPbr = this.pbrLib.getOuterFarmlandPbr();
    const meadowDetail = this.pbrLib.getCoreMeadowDetailMaps();
    const woodTimberPbr = this.pbrLib.getWoodTimberPbr();
    const lacquerWoodPbr = this.pbrLib.getLacquerWoodPbr();

    for (const style of WALL_PAINT_LIST) {
      const pbr = this.pbrLib.getWallPaintPbr(style);
      for (const m of this.wallPaintTintPools[style]) {
        m.map = pbr.map;
        m.normalMap = pbr.normalMap;
        m.bumpMap = pbr.bumpMap;
        m.roughnessMap = pbr.roughnessMap;
        m.needsUpdate = true;
      }
      const rMat = this.ruinedWallPaintMaterials[style];
      rMat.map = pbr.map;
      rMat.normalMap = pbr.normalMap;
      rMat.bumpMap = pbr.bumpMap;
      rMat.roughnessMap = style === 'vermilion' ? bluestonePbr.roughnessMap : pbr.roughnessMap;
      rMat.needsUpdate = true;
    }

    for (const style of ROOF_PAINT_LIST) {
      const pbr = this.pbrLib.getRoofPaintPbr(style);
      for (const mat of this.roofPaintTintPools[style]) {
        mat.map = pbr.map;
        mat.normalMap = pbr.normalMap;
        mat.bumpMap = pbr.bumpMap;
        mat.roughnessMap = pbr.roughnessMap;
        mat.needsUpdate = true;
      }

      const rMat = this.ruinedRoofPaintMaterials[style];
      rMat.map = pbr.map;
      rMat.normalMap = pbr.normalMap;
      rMat.bumpMap = pbr.bumpMap;
      rMat.roughnessMap = style === 'glazed_ochre' ? bluestonePbr.roughnessMap : pbr.roughnessMap;
      rMat.needsUpdate = true;
    }

    const bindDetail = (mat: THREE.MeshStandardMaterial, pbr: { normalMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }) => {
      mat.normalMap = pbr.normalMap;
      mat.bumpMap = pbr.bumpMap;
      mat.roughnessMap = pbr.roughnessMap;
      mat.needsUpdate = true;
    };

    bindDetail(this.ridgeMaterial, bluestonePbr);
    this.timberMaterial.map = woodTimberPbr.map;
    bindDetail(this.timberMaterial, woodTimberPbr);
    this.plinthMaterial.map = bluestonePbr.map;
    bindDetail(this.plinthMaterial, bluestonePbr);
    this.doorMaterial.map = lacquerWoodPbr.map;
    bindDetail(this.doorMaterial, lacquerWoodPbr);
    this.fadedDoorMaterial.normalMap = lacquerWoodPbr.normalMap;
    this.fadedDoorMaterial.bumpMap = lacquerWoodPbr.bumpMap;
    this.fadedDoorMaterial.roughnessMap = woodTimberPbr.roughnessMap;
    this.fadedDoorMaterial.needsUpdate = true;
    bindDetail(this.scaffoldMaterial, woodTimberPbr);
    bindDetail(this.eaveSoffitMaterial, woodTimberPbr);
    this.courtyardFirewoodMaterial.map = woodTimberPbr.map;
    bindDetail(this.courtyardFirewoodMaterial, woodTimberPbr);
    bindDetail(this.chimneyMaterial, blueBrickPbr);
    bindDetail(this.rubbleMaterial, bluestonePbr);
    this.farFarmlandMat.map = farmlandPbr.map;
    bindDetail(this.farFarmlandMat, farmlandPbr);
    this.coreTerrainMat.map = meadowDetail.map;
    bindDetail(this.coreTerrainMat, meadowDetail);

    this.waterNormalMap = this.pbrLib.getWaterWaveNormalMap();
    if (this.waterMat) {
      this.waterMat.uniforms.uNormalMap.value = this.waterNormalMap;
    }

    this.cityWalls3D.refreshPbrMaps(this.pbrLib);
    this.props3D.refreshPbrMaps(this.pbrLib);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    const preset = QUALITY_PRESETS[tier];
    const allowShadows = !this.isSoftwareWebGL && preset.shadows;
    this.shadowsEnabled = allowShadows;

    // 1) Pixel Ratio
    const nextDpr = this.isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio || 1, preset.dprCap);
    this.renderer.setPixelRatio(nextDpr);

    // 2) Shadow Map & Frustum
    this.renderer.shadowMap.enabled = allowShadows;
    this.sunLight.castShadow = allowShadows;
    if (allowShadows && preset.shadowMapSize > 0) {
      const sz = preset.shadowMapSize;
      if (this.sunLight.shadow.mapSize.x !== sz || this.sunLight.shadow.mapSize.y !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      const d = preset.shadowFrustum;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.sunLight.shadow.radius = preset.shadowRadius;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.cityWalls3D.setCastShadows(allowShadows);
    this.props3D.setCastShadows(allowShadows);
    this.treeInstances.forEach((inst) => {
      inst.trunk.castShadow = allowShadows;
      inst.canopyA.castShadow = allowShadows;
      inst.canopyB.castShadow = allowShadows;
    });

    // 3) Procedural PBR Texture Resolution (128 / 256 / 512)
    if (this.pbrLib.setTextureSize(preset.textureSize)) {
      this.refreshAllPbrMaterials();
    }

    // 4) Optional Light Bloom (GPU High Tier Only)
    this.configureBloomForQuality(preset.bloom);

    // 5) Ambient Particles Cap (0 / 40 / 80)
    const nextParticles = this.isSoftwareWebGL ? 0 : preset.maxParticles;
    this.activeParticleCount = nextParticles;
    if (this.particlePoints) {
      this.particlePoints.geometry.setDrawRange(0, nextParticles);
      this.particlePoints.visible = nextParticles > 0;
    }

    // 5b) Water Shader Quality Tier (low / mid / high)
    if (this.waterMat) {
      syncWaterMaterialQuality(this.waterMat, tier, this.isSoftwareWebGL);
    }

    // 6) Re-sync warm-glow sprites & lighting mood
    this.applyAtmosphere(this.timePreset, this.seasonPreset);
  }

  public applyAtmosphere(time: TimeOfDayPreset, season: SeasonPreset): void {
    this.timePreset = time;
    this.seasonPreset = season;
    const preset = QUALITY_PRESETS[this.qualityTier];

    // 1) Time-of-day sky dome gradient, horizon fog, filmic sun/rim lighting & warm lantern glow
    let skyHex = '#d8eaf2';
    let fogHex = '#e2ebe0';
    let zenithHex = '#72a8cf';
    let midSkyHex = '#bedced';
    let groundBounceHex = '#98b087';
    let sunGlowHex = '#fff1cf';
    let sunGlowStrength = 0.42;
    let starStrength = 0.0;
    let warmHaloOpacity = 0;
    let fogNear = 110;
    let fogFar = 680;
    let sunPos: [number, number, number] = [34, 34, 24];

    if (time === 'dawn') {
      skyHex = '#e7edf0';
      fogHex = season === 'winter' ? '#e5eaef' : '#e0e8e1';
      zenithHex = season === 'winter' ? '#6f8dac' : '#7b96be';
      midSkyHex = season === 'winter' ? '#ccd8e3' : '#dcd8d8';
      groundBounceHex = season === 'winter' ? '#b5bec7' : '#a0aa92';
      sunGlowHex = '#ffe0ba';
      sunGlowStrength = 0.64;
      fogNear = 96;
      fogFar = 580;
      this.hemiLight.color.set('#e4ecf2');
      this.hemiLight.groundColor.set('#5c7052');
      this.hemiLight.intensity = 0.66;
      this.sunLight.color.set('#ffddb0');
      this.sunLight.intensity = 2.12;
      this.rimLight.color.set('#9ec2e8');
      this.rimLight.intensity = 0.34;
      this.windowMaterial.emissiveIntensity = 0.44;
      this.lanternMaterial.emissiveIntensity = 0.85;
      this.renderer.toneMappingExposure = 0.99;
      sunPos = [42, 22, -16];
    } else if (time === 'day') {
      skyHex = season === 'winter' ? '#dce7f0' : season === 'autumn' ? '#e9e9dc' : '#d8ebf3';
      fogHex = season === 'winter' ? '#e4ecf1' : season === 'autumn' ? '#ece5d1' : '#e4ede2';
      zenithHex =
        season === 'winter'
          ? '#829fb8'
          : season === 'autumn'
            ? '#79a5c6'
            : season === 'summer'
              ? '#629ec9'
              : '#74abd0';
      midSkyHex =
        season === 'winter'
          ? '#c9dae6'
          : season === 'autumn'
            ? '#d1e2ea'
            : season === 'summer'
              ? '#b9ddf0'
              : '#c4e1ef';
      groundBounceHex =
        season === 'winter' ? '#c4ced6' : season === 'autumn' ? '#c8be99' : '#9ab489';
      sunGlowHex = '#fff4da';
      sunGlowStrength = 0.36;
      fogNear = 115;
      fogFar = 700;
      this.hemiLight.color.set('#f6f0e4');
      this.hemiLight.groundColor.set(season === 'winter' ? '#92a2ad' : '#557046');
      this.hemiLight.intensity = 0.64;
      this.sunLight.color.set('#ffeecb');
      this.sunLight.intensity = 2.22;
      this.rimLight.color.set('#a8cde8');
      this.rimLight.intensity = 0.34;
      this.windowMaterial.emissiveIntensity = 0.18;
      this.lanternMaterial.emissiveIntensity = 0.42;
      this.renderer.toneMappingExposure = 0.98;
      sunPos = [34, 34, 24];
    } else if (time === 'sunset') {
      skyHex = '#efc59f';
      fogHex = season === 'winter' ? '#dec0b2' : '#e9bf9e';
      zenithHex = '#4e608e';
      midSkyHex = '#cc8983';
      groundBounceHex = '#92735b';
      sunGlowHex = '#ff9c5a';
      sunGlowStrength = 0.84;
      fogNear = 92;
      fogFar = 560;
      warmHaloOpacity = preset.glowSprites && !this.isSoftwareWebGL ? 0.46 : 0;
      this.hemiLight.color.set('#f4c79f');
      this.hemiLight.groundColor.set('#56473b');
      this.hemiLight.intensity = 0.58;
      this.sunLight.color.set('#ff9c54');
      this.sunLight.intensity = 2.34;
      this.rimLight.color.set('#8494d0');
      this.rimLight.intensity = 0.38;
      this.windowMaterial.emissiveIntensity = 0.98;
      this.lanternMaterial.emissiveIntensity = 1.5;
      this.renderer.toneMappingExposure = 0.98;
      sunPos = [-40, 18, 24];
    } else {
      skyHex = '#1b263e';
      fogHex = '#1f2b44';
      zenithHex = '#0a1224';
      midSkyHex = '#17233c';
      groundBounceHex = '#192232';
      sunGlowHex = '#acc8f4';
      sunGlowStrength = 0.3;
      starStrength = 0.92;
      fogNear = 84;
      fogFar = 520;
      warmHaloOpacity = preset.glowSprites && !this.isSoftwareWebGL ? 0.78 : 0;
      this.hemiLight.color.set('#6482be');
      this.hemiLight.groundColor.set('#202e28');
      this.hemiLight.intensity = 0.45;
      this.sunLight.color.set('#a8c4f5');
      this.sunLight.intensity = 1.12;
      this.rimLight.color.set('#506fa6');
      this.rimLight.intensity = 0.3;
      this.windowMaterial.emissiveIntensity = 1.65;
      this.lanternMaterial.emissiveIntensity = 2.22;
      this.renderer.toneMappingExposure = 1.04;
      sunPos = [-22, 34, -22];
    }

    this.lanternHaloMaterial.opacity = warmHaloOpacity;
    this.lanternHaloMaterial.visible = warmHaloOpacity > 0.01;

    this.scene.background = new THREE.Color(skyHex);
    this.fog.color.set(fogHex);
    this.fog.near = fogNear;
    this.fog.far = fogFar;
    this.sunLight.position.set(
      this.controls.target.x + sunPos[0],
      sunPos[1],
      this.controls.target.z + sunPos[2],
    );

    if (this.skyDomeMat) {
      this.skyDomeMat.uniforms.uZenithColor.value.set(zenithHex);
      this.skyDomeMat.uniforms.uMidSkyColor.value.set(midSkyHex);
      this.skyDomeMat.uniforms.uHorizonColor.value.set(fogHex);
      this.skyDomeMat.uniforms.uGroundBounceColor.value.set(groundBounceHex);
      this.skyDomeMat.uniforms.uSunDir.value.set(sunPos[0], sunPos[1], sunPos[2]).normalize();
      this.skyDomeMat.uniforms.uSunGlowColor.value.set(sunGlowHex);
      this.skyDomeMat.uniforms.uSunGlowStrength.value = sunGlowStrength;
      this.skyDomeMat.uniforms.uStarStrength.value = starStrength;
    }

    if (this.waterMat) {
      syncWaterMaterialAtmosphere(this.waterMat, {
        time,
        season,
        sunPos,
        zenithHex,
        midSkyHex,
        horizonHex: fogHex,
        sunGlowHex,
      });
      syncWaterMaterialFog(this.waterMat, this.fog);
    }

    // 2) Seasonal foliage, landscape & mountain tinting
    const treePalette = SEASON_TREE_COLORS[season];
    for (const sp of TREE_SPECIES_LIST) {
      this.treeMats[sp].canopyA.color.set(treePalette[sp][0]);
      this.treeMats[sp].canopyB.color.set(treePalette[sp][1]);
    }

    if (season === 'winter') {
      this.farFarmlandMat.color.set('#bccbd4');
      this.mountainMatNear.color.set('#90a4b0');
      this.mountainMatFar.color.set('#b7c8d2');
    } else if (season === 'autumn') {
      this.farFarmlandMat.color.set('#b29b62');
      this.mountainMatNear.color.set('#7f754a');
      this.mountainMatFar.color.set('#9c9079');
    } else if (season === 'summer') {
      this.farFarmlandMat.color.set('#77965c');
      this.mountainMatNear.color.set('#4c704a');
      this.mountainMatFar.color.set('#729487');
    } else {
      this.farFarmlandMat.color.set('#8fa874');
      this.mountainMatNear.color.set('#64865e');
      this.mountainMatFar.color.set('#849e90');
    }

    // 3) Seasonal & night ambient particles mood (capped by active quality tier: 0 / 40 / 80)
    if (this.particleMat && this.particlePoints) {
      if (time === 'night' && season !== 'winter') {
        this.particleMat.color.set('#ffe484'); // restrained warm golden fireflies
        this.particleMat.size = 0.26;
        this.particleMat.opacity = 0.76;
      } else if (season === 'spring') {
        this.particleMat.color.set('#ffd4e2'); // gentle spring blossom petals
        this.particleMat.size = 0.26;
        this.particleMat.opacity = 0.56;
      } else if (season === 'autumn') {
        this.particleMat.color.set('#e2ad4c'); // gentle autumn ginkgo leaves
        this.particleMat.size = 0.30;
        this.particleMat.opacity = 0.62;
      } else if (season === 'winter') {
        this.particleMat.color.set('#f6fafd'); // delicate winter snow
        this.particleMat.size = 0.28;
        this.particleMat.opacity = 0.72;
      } else {
        this.particleMat.color.set('#eef7c8'); // restrained summer pollen motes
        this.particleMat.size = 0.20;
        this.particleMat.opacity = 0.36;
      }
      this.particlePoints.geometry.setDrawRange(0, this.activeParticleCount);
      this.particlePoints.visible = this.activeParticleCount > 0;
    }

    this.props3D.setLightingMood(
      this.lanternMaterial.emissiveIntensity,
      season === 'winter' ? 1 : 0,
      warmHaloOpacity,
    );
    this.refreshTerrainMeshGeometry();
    this.syncAmbientGroundFoliage();
  }

  public applyTimeOfDay(preset: TimeOfDayPreset): void {
    this.applyAtmosphere(preset, this.seasonPreset);
  }

  public applySeason(preset: SeasonPreset): void {
    this.applyAtmosphere(this.timePreset, preset);
  }

  public setToolState(next: Step3ToolState): void {
    const toolChanged = this.toolState.tool !== next.tool;
    this.toolState = next;
    if (toolChanged) {
      this.cancelActiveDraft();
    }
    this.updateOrbitControlPermissions();
  }

  private updateOrbitControlPermissions(): void {
    // When in 'select' or 'pan' mode, single-finger drag rotates camera (long-press moves a house!).
    // In active draw/sculpt/paint/plant tools, single-finger draws directly on 3D terrain while two fingers ALWAYS zoom/pan/orbit!
    const singleFingerCamera = this.toolState.tool === 'select' || this.toolState.tool === 'pan';
    this.controls.enableRotate = singleFingerCamera;
    this.controls.touches = {
      ONE: singleFingerCamera ? THREE.TOUCH.ROTATE : (null as unknown as THREE.TOUCH),
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
  }

  public resetCamera(): void {
    this.zoomGoal = null;
    this.camGoalPos = new THREE.Vector3(
      DEFAULT_CAMERA_POS.x,
      DEFAULT_CAMERA_POS.y,
      DEFAULT_CAMERA_POS.z,
    );
    this.camGoalTarget = new THREE.Vector3(
      DEFAULT_CAMERA_TARGET.x,
      DEFAULT_CAMERA_TARGET.y,
      DEFAULT_CAMERA_TARGET.z,
    );
  }

  public setOverviewCamera(): void {
    this.zoomGoal = null;
    this.camGoalPos = new THREE.Vector3(0, 1280, 1520);
    this.camGoalTarget = new THREE.Vector3(0, 0, 0);
  }

  public focusPoint(x: number, z: number): void {
    this.zoomGoal = null;
    const gy = this.terrain.getHeight(x, z);
    this.camGoalTarget = new THREE.Vector3(x, gy + 0.8, z);
    this.camGoalPos = new THREE.Vector3(x + 18, gy + 26, z + 24);
  }

  public focusCameraPose(
    pos: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
  ): void {
    this.zoomGoal = null;
    this.camGoalPos = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.camGoalTarget = new THREE.Vector3(target.x, target.y, target.z);
  }

  /**
   * Smoothly pans the 3D camera + OrbitControls target along the camera's ground-plane
   * right & forward axes (used by Arrow keys / WASD panning).
   * Scales speed proportionally to current orbit distance and clamps target to [-WORLD_HALF, WORLD_HALF].
   */
  public panCameraByLocalAxes(right: number, forward: number, dtSec: number): void {
    if ((right === 0 && forward === 0) || dtSec <= 0) return;
    // Cancel any active camera lerp goals so user keyboard pan is immediate
    this.camGoalPos = null;
    this.camGoalTarget = null;
    this.zoomGoal = null;

    const camForward = new THREE.Vector3();
    this.camera.getWorldDirection(camForward);
    camForward.y = 0;
    if (camForward.lengthSq() < 1e-6) {
      camForward.set(0, 0, -1);
    } else {
      camForward.normalize();
    }
    const camRight = new THREE.Vector3(-camForward.z, 0, camForward.x);

    const orbitDist = Math.max(12, this.camera.position.distanceTo(this.controls.target));
    const speed = Math.max(18, Math.min(480, orbitDist * 0.95));
    const step = speed * dtSec;

    const dx = (camRight.x * right + camForward.x * forward) * step;
    const dz = (camRight.z * right + camForward.z * forward) * step;

    const prevTargetX = this.controls.target.x;
    const prevTargetZ = this.controls.target.z;
    const nextTargetX = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, prevTargetX + dx));
    const nextTargetZ = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, prevTargetZ + dz));
    const appliedDx = nextTargetX - prevTargetX;
    const appliedDz = nextTargetZ - prevTargetZ;

    if (Math.abs(appliedDx) < 1e-6 && Math.abs(appliedDz) < 1e-6) return;

    this.controls.target.x = nextTargetX;
    this.controls.target.z = nextTargetZ;
    this.camera.position.x += appliedDx;
    this.camera.position.z += appliedDz;
    this.controls.update();
  }

  // -------------------------------------------------------------------------
  // Scene Synchronization (Buildings, Walls, Trees, City Walls, Paths & Props)
  // -------------------------------------------------------------------------

  public syncScene(
    models: RenderBuildingModel[],
    walls: WallSegment[],
    selectedRoomId: string | null,
  ): void {
    this.latestModels = models;
    this.latestWalls = walls;
    this.selectedRoomId = selectedRoomId;

    const prevKnownCount = this.knownRoomIds.size;
    const isLikelyMoveOrEdit = prevKnownCount > 0 && models.length <= prevKnownCount;

    this.clearGroup(this.buildingsGroup);
    this.clearGroup(this.wallsGroup);
    this.clearGroup(this.selectionGroup);
    this.clearGroup(this.smokeGroup);
    if (!this.isActivelyDrawing && !this.draggingRoomModel && this.polylineDraftPoints.length === 0) {
      this.clearGroup(this.previewGroup);
    }
    this.smokePuffs = [];
    this.buildingPops = [];
    this.pickableMeshes = [];

    const usedWallIds = new Set<string>();
    const nextKnown = new Set<string>();

    for (const model of models) {
      nextKnown.add(model.topology.roomId);
      for (const wid of model.topology.wallIds) usedWallIds.add(wid);
      const bGroup = this.createBuildingGroup(model, walls);
      this.buildingsGroup.add(bGroup);

      // Cozy spring pop-in animation only for newly constructed buildings (not moved/edited ones)
      const targetScale = Math.max(0.5, Math.min(2.0, model.meta.scale ?? 1.0));
      if (!isLikelyMoveOrEdit && !this.knownRoomIds.has(model.topology.roomId) && prevKnownCount > 0) {
        bGroup.scale.set(targetScale, 0.08 * targetScale, targetScale);
        this.buildingPops.push({ group: bGroup, scale: 0.08, targetScale });
      }
    }
    this.knownRoomIds = nextKnown;

    for (const w of walls) {
      if (usedWallIds.has(w.id)) continue;
      this.wallsGroup.add(this.createStandaloneWall(w));
    }

    // Refresh alleys, entrance stepping stones, overgrown weeds, ambient scatter & selection outline
    this.cancelLongPress();
    this.props3D.sync(this.latestPaths, this.latestProps, this.latestModels, this.terrain);
    this.syncOvergrownWeeds();
    this.syncAmbientGroundFoliage();
    this.refreshSelectionHighlight();
  }

  public syncPathsAndProps(paths: RoadPath[], props: DecorProp[]): void {
    this.latestPaths = paths;
    this.latestProps = props;
    this.props3D.sync(paths, props, this.latestModels, this.terrain);
    this.syncOvergrownWeeds();
    this.syncAmbientGroundFoliage();
    this.refreshSelectionHighlight();
  }

  public syncTrees(trees: TreeItem[]): void {
    this.latestTrees = trees;
    const grouped: Record<TreeSpecies, TreeItem[]> = {
      pine: [],
      willow: [],
      peach: [],
      ginkgo: [],
    };
    for (let i = 0; i < trees.length; i++) {
      grouped[trees[i].species].push(trees[i]);
    }

    for (const species of TREE_SPECIES_LIST) {
      const list = grouped[species];
      let inst = this.treeInstances.get(species);

      if (list.length === 0) {
        if (inst) {
          inst.trunk.count = 0;
          inst.canopyA.count = 0;
          inst.canopyB.count = 0;
          inst.treeIds = [];
        }
        continue;
      }

      if (!inst || list.length > inst.capacity) {
        if (inst) {
          this.treesRootGroup.remove(inst.trunk, inst.canopyA, inst.canopyB);
          inst.trunk.dispose();
          inst.canopyA.dispose();
          inst.canopyB.dispose();
        }
        let nextCap = 256;
        while (nextCap < list.length) nextCap *= 2;

        const g = this.treeGeoms[species];
        const m = this.treeMats[species];
        const castShadow = this.shadowsEnabled && list.length <= 2500;

        const trunk = new THREE.InstancedMesh(g.trunk, m.trunk, nextCap);
        const canopyA = new THREE.InstancedMesh(g.canopyA, m.canopyA, nextCap);
        const canopyB = new THREE.InstancedMesh(g.canopyB, m.canopyB, nextCap);

        trunk.frustumCulled = false;
        canopyA.frustumCulled = false;
        canopyB.frustumCulled = false;
        trunk.castShadow = castShadow;
        canopyA.castShadow = castShadow;
        canopyB.castShadow = castShadow;
        canopyA.receiveShadow = true;
        trunk.userData.treeSpecies = species;
        canopyA.userData.treeSpecies = species;
        canopyB.userData.treeSpecies = species;

        this.treesRootGroup.add(trunk, canopyA, canopyB);
        inst = { trunk, canopyA, canopyB, capacity: nextCap, treeIds: [] };
        this.treeInstances.set(species, inst);
      }

      const dummy = this.dummyObj;
      const tint = new THREE.Color();
      const ids: string[] = new Array(list.length);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        ids[i] = t.id;
        const gy = this.terrain.getHeight(t.x, t.z);
        const elev = t.elevation ?? 0;
        const sc = Math.max(0.5, Math.min(2.0, t.scale || 1));
        dummy.position.set(t.x, gy + elev - 0.04, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.trunk.setMatrixAt(i, dummy.matrix);
        inst.canopyA.setMatrixAt(i, dummy.matrix);
        inst.canopyB.setMatrixAt(i, dummy.matrix);

        // Subtle deterministic painterly micro-variation per tree so groves never look cloned
        const seed = hashStringSeed(t.id);
        const hShift = (seededUnit(seed, 3) - 0.5) * 0.04;
        const lShift = (seededUnit(seed, 7) - 0.5) * 0.12;
        tint.setRGB(1, 1, 1).offsetHSL(hShift, 0, lShift);
        inst.canopyA.setColorAt(i, tint);
        tint.setRGB(1, 1, 1).offsetHSL(hShift * 0.8, 0, lShift * 0.85 + 0.02);
        inst.canopyB.setColorAt(i, tint);
      }

      inst.treeIds = ids;
      inst.trunk.count = list.length;
      inst.canopyA.count = list.length;
      inst.canopyB.count = list.length;
      inst.trunk.instanceMatrix.needsUpdate = true;
      inst.canopyA.instanceMatrix.needsUpdate = true;
      inst.canopyB.instanceMatrix.needsUpdate = true;
      if (inst.canopyA.instanceColor) inst.canopyA.instanceColor.needsUpdate = true;
      if (inst.canopyB.instanceColor) inst.canopyB.instanceColor.needsUpdate = true;
    }

    // Single-draw-call GPU-instanced soft ground contact shadows under every tree (grounds trees on all tiers)
    const totalTrees = trees.length;
    if (totalTrees === 0) {
      if (this.treeShadowMesh) this.treeShadowMesh.count = 0;
    } else {
      if (!this.treeShadowMesh || totalTrees > this.treeShadowMesh.instanceMatrix.count) {
        if (this.treeShadowMesh) {
          this.treesRootGroup.remove(this.treeShadowMesh);
          this.treeShadowMesh.dispose();
        }
        let nextCap = 256;
        while (nextCap < totalTrees) nextCap *= 2;
        this.treeShadowMesh = new THREE.InstancedMesh(
          this.treeShadowPlaneGeom,
          this.radialAoMaterial,
          nextCap,
        );
        this.treeShadowMesh.frustumCulled = false;
        this.treeShadowMesh.renderOrder = 1;
        this.treeShadowMesh.raycast = () => {};
        this.treesRootGroup.add(this.treeShadowMesh);
      }
      const dummy = this.dummyObj;
      for (let i = 0; i < totalTrees; i++) {
        const t = trees[i];
        const gy = this.terrain.getHeight(t.x, t.z);
        const sc = Math.max(0.5, Math.min(2.0, t.scale || 1));
        const shadowDiam = (t.species === 'willow' ? 3.55 : t.species === 'peach' ? 2.85 : 3.2) * sc;
        dummy.position.set(t.x, gy + 0.025, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(shadowDiam, 1, shadowDiam);
        dummy.updateMatrix();
        this.treeShadowMesh.setMatrixAt(i, dummy.matrix);
      }
      this.treeShadowMesh.count = totalTrees;
      this.treeShadowMesh.instanceMatrix.needsUpdate = true;
    }

    this.refreshSelectionHighlight();
  }

  public syncCityWalls(
    cityWalls: CityWallSegment[],
    cityTowers: CityTowerNode[],
    cityGates: CityGate[],
    selectedGateId: string | null,
    selectedCityWallId: string | null = null,
    selectedCityTowerId: string | null = null,
  ): void {
    this.latestCityWalls = cityWalls;
    this.latestCityTowers = cityTowers;
    this.latestCityGates = cityGates;
    this.selectedGateId = selectedGateId;
    this.selectedCityWallId = selectedCityWallId;
    this.selectedCityTowerId = selectedCityTowerId;
    this.cityWalls3D.sync(
      cityWalls,
      cityTowers,
      cityGates,
      selectedGateId,
      (x, z) => this.terrain.getHeight(x, z),
      selectedCityWallId,
      selectedCityTowerId,
    );
    this.syncAmbientGroundFoliage();
  }

  public isSoftwareWebGLMode(): boolean {
    return this.isSoftwareWebGL;
  }

  /**
   * Project the currently selected 3D entity's world bounding box (8 corners)
   * onto viewport pixel coordinates for inspector auto-avoidance.
   */
  public getSelectedScreenRect(): { left: number; top: number; right: number; bottom: number } | null {
    const entity = this.selectedEntity;
    if (!entity) return null;

    const box = new THREE.Box3();
    let hasBox = false;

    if (entity.kind === 'building') {
      const m = this.latestModels.find((item) => item.topology.roomId === entity.id);
      if (m) {
        const sc = Math.max(0.5, Math.min(2.0, m.meta.scale ?? 1));
        const elev = m.meta.elevation ?? 0;
        const { minX, maxX, minZ, maxZ } = m.topology.bbox;
        const cx = (minX + maxX) / 2;
        const cz = (minZ + maxZ) / 2;
        const halfW = ((maxX - minX) / 2) * sc + 0.5;
        const halfD = ((maxZ - minZ) / 2) * sc + 0.5;
        const rot = m.meta.rot ?? 0;
        const cos = Math.abs(Math.cos(rot));
        const sin = Math.abs(Math.sin(rot));
        const extX = halfW * cos + halfD * sin;
        const extZ = halfW * sin + halfD * cos;
        const gy = this.terrain.getHeight(cx, cz) + elev;
        const h = (PLINTH_H + m.meta.floors * FLOOR_H + 2.2) * sc;
        box.set(
          new THREE.Vector3(cx - extX, gy, cz - extZ),
          new THREE.Vector3(cx + extX, gy + h, cz + extZ),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'prop') {
      const p = this.latestProps.find((item) => item.id === entity.id);
      if (p) {
        const sc = Math.max(0.5, Math.min(2.0, p.scale || 1));
        const gy =
          (p.kind === 'bridge'
            ? Math.max(-0.28, this.terrain.getHeight(p.x, p.z))
            : this.terrain.getHeight(p.x, p.z)) + (p.elevation ?? 0);
        const ext = PROP_PICK_EXTENTS[p.kind];
        const rot = p.rot || 0;
        const absCos = Math.abs(Math.cos(rot));
        const absSin = Math.abs(Math.sin(rot));
        const halfX = ext.halfX * sc;
        const halfZ = ext.halfZ * sc;
        const extX = halfX * absCos + halfZ * absSin;
        const extZ = halfX * absSin + halfZ * absCos;
        box.set(
          new THREE.Vector3(p.x - extX, gy + ext.minY * sc, p.z - extZ),
          new THREE.Vector3(p.x + extX, gy + ext.maxY * sc, p.z + extZ),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'tree') {
      const t = this.latestTrees.find((item) => item.id === entity.id);
      if (t) {
        const sc = Math.max(0.5, Math.min(2.0, t.scale || 1));
        const gy = this.terrain.getHeight(t.x, t.z) + (t.elevation ?? 0);
        const rad = 2.1 * sc;
        const h = 5.4 * sc;
        box.set(
          new THREE.Vector3(t.x - rad, gy, t.z - rad),
          new THREE.Vector3(t.x + rad, gy + h, t.z + rad),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'city_gate') {
      const g = this.latestCityGates.find((item) => item.id === entity.id);
      if (g) {
        const sc = Math.max(0.5, Math.min(2.0, g.scale ?? 1));
        const gy = this.terrain.getHeight(g.x, g.z) + (g.elevation ?? 0);
        const rad = Math.max(3.6, g.width * 0.65) * sc;
        const h = 8.4 * sc;
        box.set(
          new THREE.Vector3(g.x - rad, gy, g.z - rad),
          new THREE.Vector3(g.x + rad, gy + h, g.z + rad),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'city_wall') {
      const w = this.latestCityWalls.find((item) => item.id === entity.id);
      if (w) {
        const spec = CITY_WALL_SPECS[w.mat];
        const sc = Math.max(0.5, Math.min(2.0, w.scale ?? 1));
        const pad = Math.max(1.2, (spec.thickness * 0.55) * sc);
        const gy =
          Math.min(
            this.terrain.getHeight(w.x1, w.z1),
            this.terrain.getHeight(w.x2, w.z2),
          ) + (w.elevation ?? 0);
        box.set(
          new THREE.Vector3(Math.min(w.x1, w.x2) - pad, gy, Math.min(w.z1, w.z2) - pad),
          new THREE.Vector3(
            Math.max(w.x1, w.x2) + pad,
            gy + (spec.height + spec.crenelHeight) * sc + 0.5,
            Math.max(w.z1, w.z2) + pad,
          ),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'city_tower') {
      const tw = this.latestCityTowers.find((item) => item.id === entity.id);
      if (tw) {
        const spec = CITY_WALL_SPECS[tw.mat];
        const sc = Math.max(0.5, Math.min(2.0, tw.scale ?? 1));
        const gy = this.terrain.getHeight(tw.x, tw.z) + (tw.elevation ?? 0);
        const baseSize = tw.kind === 'corner' ? spec.thickness * 1.9 : spec.thickness * 1.5;
        const rad = baseSize * 0.65 * sc;
        const h = (spec.height + spec.crenelHeight + 3.2) * sc;
        box.set(
          new THREE.Vector3(tw.x - rad, gy, tw.z - rad),
          new THREE.Vector3(tw.x + rad, gy + h, tw.z + rad),
        );
        hasBox = true;
      }
    } else if (entity.kind === 'road_path') {
      const rp = this.latestPaths.find((item) => item.id === entity.id);
      if (rp && rp.points.length >= 2) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        const pad = Math.max(1.0, rp.width * 0.6);
        const elev = rp.elevation ?? 0;
        for (const pt of rp.points) {
          minX = Math.min(minX, pt.x - pad);
          maxX = Math.max(maxX, pt.x + pad);
          minZ = Math.min(minZ, pt.z - pad);
          maxZ = Math.max(maxZ, pt.z + pad);
          const gy = Math.max(-0.18, this.terrain.getHeight(pt.x, pt.z)) + elev;
          minY = Math.min(minY, gy);
          maxY = Math.max(maxY, gy + 0.6);
        }
        box.set(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
        hasBox = true;
      }
    } else if (entity.kind === 'terrain_stamp') {
      const st = this.latestTerrainStamps.find((item) => item.id === entity.id);
      if (st) {
        const { rx, rz } = getTerrainStampRadii(st);
        const rMax = Math.max(rx, rz);
        const cy = this.terrain.getHeight(st.x, st.z);
        const minY = Math.min(cy, WATER_LEVEL_Y);
        const maxY = Math.max(cy + 1.2, st.kind === 'raise' ? st.strength + 0.5 : WATER_LEVEL_Y + 0.6);
        box.set(
          new THREE.Vector3(st.x - rMax, minY, st.z - rMax),
          new THREE.Vector3(st.x + rMax, maxY, st.z + rMax),
        );
        hasBox = true;
      }
    }

    if (!hasBox || box.isEmpty()) return null;

    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;

    this.camera.updateMatrixWorld();
    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
    ];

    let minSx = Infinity;
    let maxSx = -Infinity;
    let minSy = Infinity;
    let maxSy = -Infinity;
    let inFrontCount = 0;

    for (const c of corners) {
      c.project(this.camera);
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) continue;
      if (c.z <= 1.0 && c.z >= -1.0) inFrontCount += 1;
      const sx = canvasRect.left + ((c.x + 1) * 0.5) * canvasRect.width;
      const sy = canvasRect.top + ((1 - c.y) * 0.5) * canvasRect.height;
      if (sx < minSx) minSx = sx;
      if (sx > maxSx) maxSx = sx;
      if (sy < minSy) minSy = sy;
      if (sy > maxSy) maxSy = sy;
    }

    if (inFrontCount === 0 || !Number.isFinite(minSx)) return null;

    const left = Math.max(canvasRect.left, Math.min(canvasRect.right, minSx));
    const right = Math.max(canvasRect.left, Math.min(canvasRect.right, maxSx));
    const top = Math.max(canvasRect.top, Math.min(canvasRect.bottom, minSy));
    const bottom = Math.max(canvasRect.top, Math.min(canvasRect.bottom, maxSy));

    if (right - left < 2 || bottom - top < 2) return null;
    return { left, top, right, bottom };
  }

  public setSelectedEntity(entity: SelectedEntity | null): void {
    this.selectedEntity = entity;
    if (entity?.kind === 'building') {
      this.selectedRoomId = entity.id;
    } else if (!entity) {
      this.selectedRoomId = null;
    }
    this.refreshSelectionHighlight();
  }

  public setSelectedRoom(roomId: string | null): void {
    if (this.selectedRoomId === roomId) return;
    this.selectedRoomId = roomId;
    this.refreshSelectionHighlight();
  }

  private refreshSelectionHighlight(): void {
    this.clearGroup(this.selectionGroup);

    // 1) Building highlight (follows building rotation, scale & elevation!)
    const activeRoomId =
      this.selectedEntity?.kind === 'building' ? this.selectedEntity.id : this.selectedRoomId;
    if (activeRoomId) {
      const found = this.latestModels.find((m) => m.topology.roomId === activeRoomId);
      if (found) {
        this.addSelectionOutline(found);
        return;
      }
    }

    // 2) Prop highlight (oriented 3D golden bounding frame for bridges & wide props; elevated ring for compact props)
    if (this.selectedEntity?.kind === 'prop') {
      const p = this.latestProps.find((item) => item.id === this.selectedEntity!.id);
      if (p) {
        const gy =
          p.kind === 'bridge'
            ? Math.max(-0.28, this.terrain.getHeight(p.x, p.z))
            : this.terrain.getHeight(p.x, p.z);
        const sc = Math.max(0.5, Math.min(2.0, p.scale || 1));
        const elev = p.elevation ?? 0;
        const ext = PROP_PICK_EXTENTS[p.kind];
        const isOrientedBoxProp =
          p.kind === 'bridge' ||
          p.kind === 'screen_wall' ||
          p.kind === 'arch' ||
          p.kind === 'festoon_gate' ||
          p.kind === 'palace_terrace_3tier' ||
          p.kind === 'palace_meridian_gate';

        if (isOrientedBoxProp) {
          const highlightGroup = new THREE.Group();
          highlightGroup.position.set(p.x, gy + elev, p.z);
          highlightGroup.rotation.y = p.rot || 0;

          const pad = p.kind === 'bridge' ? 0.22 : 0.25;
          const w = ext.halfX * 2 * sc + pad * 2;
          const d = ext.halfZ * 2 * sc + pad * 2;
          const yBottom = p.kind === 'bridge' ? Math.max(0.06, WATER_LEVEL_Y - gy + 0.08) : 0.08;
          const yTop = Math.max(yBottom + 0.8, ext.maxY * sc + 0.14);
          const boxH = yTop - yBottom;

          const boxGeom = new THREE.BoxGeometry(w, boxH, d);
          const edges = new THREE.EdgesGeometry(boxGeom);
          boxGeom.dispose();
          const frame = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({ color: '#ffd966', transparent: true, opacity: 0.96 }),
          );
          frame.position.y = yBottom + boxH * 0.5;
          frame.renderOrder = 8;
          frame.raycast = () => {};
          highlightGroup.add(frame);

          // Crisp golden ground/waterline footprint band so selection reads immediately from overview zoom
          const hw = w * 0.5;
          const hd = d * 0.5;
          const basePts = [
            new THREE.Vector3(-hw, yBottom, -hd),
            new THREE.Vector3(hw, yBottom, -hd),
            new THREE.Vector3(hw, yBottom, hd),
            new THREE.Vector3(-hw, yBottom, hd),
          ];
          const baseLoop = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(basePts),
            new THREE.LineBasicMaterial({ color: '#ffdf78', transparent: true, opacity: 0.98 }),
          );
          baseLoop.renderOrder = 8;
          baseLoop.raycast = () => {};
          highlightGroup.add(baseLoop);

          this.selectionGroup.add(highlightGroup);
          return;
        }

        const baseRad = Math.max(ext.halfX, ext.halfZ) * sc + 0.22;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(baseRad * 0.86, baseRad, 28),
          this.goldMaterial,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(p.x, gy + elev + 0.14, p.z);
        ring.renderOrder = 6;
        ring.raycast = () => {};
        this.selectionGroup.add(ring);
        return;
      }
    }

    // 3) Tree highlight ring
    if (this.selectedEntity?.kind === 'tree') {
      const t = this.latestTrees.find((item) => item.id === this.selectedEntity!.id);
      if (t) {
        const gy = this.terrain.getHeight(t.x, t.z);
        const sc = Math.max(0.5, Math.min(2.0, t.scale || 1));
        const rad = 1.65 * sc;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(rad * 0.86, rad, 24),
          this.goldMaterial,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(t.x, gy + (t.elevation ?? 0) + 0.12, t.z);
        ring.renderOrder = 6;
        this.selectionGroup.add(ring);
        return;
      }
    }

    // 4) City wall highlight footprint
    if (this.selectedEntity?.kind === 'city_wall') {
      const w = this.latestCityWalls.find((item) => item.id === this.selectedEntity!.id);
      if (w) {
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const halfT = (CITY_WALL_SPECS[w.mat].thickness * 0.55 + 0.45) * Math.max(0.5, Math.min(2.0, w.scale ?? 1));
        const elev = w.elevation ?? 0;
        const corners: Point2D[] = [
          { x: w.x1 + nx * halfT, z: w.z1 + nz * halfT },
          { x: w.x2 + nx * halfT, z: w.z2 + nz * halfT },
          { x: w.x2 - nx * halfT, z: w.z2 - nz * halfT },
          { x: w.x1 - nx * halfT, z: w.z1 - nz * halfT },
        ];
        const pts = corners.map(
          (c) => new THREE.Vector3(c.x, Math.max(-0.15, this.terrain.getHeight(c.x, c.z)) + elev + 0.16, c.z),
        );
        const loop = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: '#ffd45c', transparent: true, opacity: 0.96 }),
        );
        loop.renderOrder = 7;
        loop.raycast = () => {};
        this.selectionGroup.add(loop);
        return;
      }
    }

    // 5) City gate & tower ground highlight ring
    if (this.selectedEntity?.kind === 'city_gate') {
      const g = this.latestCityGates.find((item) => item.id === this.selectedEntity!.id);
      if (g) {
        const gy = this.terrain.getHeight(g.x, g.z) + (g.elevation ?? 0);
        const rad = Math.max(3.0, g.width * 0.62) * Math.max(0.5, Math.min(2.0, g.scale ?? 1));
        const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 0.88, rad, 28), this.goldMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(g.x, gy + 0.14, g.z);
        ring.renderOrder = 7;
        this.selectionGroup.add(ring);
        return;
      }
    }

    if (this.selectedEntity?.kind === 'city_tower') {
      const tw = this.latestCityTowers.find((item) => item.id === this.selectedEntity!.id);
      if (tw) {
        const gy = this.terrain.getHeight(tw.x, tw.z) + (tw.elevation ?? 0);
        const rad = 2.6 * Math.max(0.5, Math.min(2.0, tw.scale ?? 1));
        const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 0.86, rad, 24), this.goldMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(tw.x, gy + 0.14, tw.z);
        ring.renderOrder = 7;
        this.selectionGroup.add(ring);
        return;
      }
    }

    // 6) Road path glowing golden ribbon outline + vertex markers
    if (this.selectedEntity?.kind === 'road_path') {
      const rp = this.latestPaths.find((item) => item.id === this.selectedEntity!.id);
      if (rp && rp.points.length >= 2) {
        const halfW = rp.width * 0.5 + 0.22;
        const elev = rp.elevation ?? 0;
        const leftPts: THREE.Vector3[] = [];
        const rightPts: THREE.Vector3[] = [];
        const centerPts: THREE.Vector3[] = [];
        for (let i = 0; i < rp.points.length; i++) {
          const p = rp.points[i];
          const prev = rp.points[Math.max(0, i - 1)];
          const next = rp.points[Math.min(rp.points.length - 1, i + 1)];
          let tx = next.x - prev.x;
          let tz = next.z - prev.z;
          const tLen = Math.hypot(tx, tz) || 1;
          tx /= tLen;
          tz /= tLen;
          const nx = -tz;
          const nz = tx;
          const lx = p.x + nx * halfW;
          const lz = p.z + nz * halfW;
          const rx = p.x - nx * halfW;
          const rz = p.z - nz * halfW;
          leftPts.push(new THREE.Vector3(lx, Math.max(-0.18, this.terrain.getHeight(lx, lz)) + elev + 0.16, lz));
          rightPts.push(new THREE.Vector3(rx, Math.max(-0.18, this.terrain.getHeight(rx, rz)) + elev + 0.16, rz));
          centerPts.push(new THREE.Vector3(p.x, Math.max(-0.18, this.terrain.getHeight(p.x, p.z)) + elev + 0.19, p.z));
        }
        const loopPts = [...leftPts, ...rightPts.reverse()];
        const outline = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(loopPts),
          new THREE.LineBasicMaterial({ color: '#ffd45c', transparent: true, opacity: 0.96 }),
        );
        outline.renderOrder = 7;
        outline.raycast = () => {};
        const centerLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(centerPts),
          new THREE.LineBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.9 }),
        );
        centerLine.renderOrder = 7;
        centerLine.raycast = () => {};
        this.selectionGroup.add(outline, centerLine);
        return;
      }
    }

    // 7) Terrain / Mountain / Water-Lake stamp elliptical contour highlight
    if (this.selectedEntity?.kind === 'terrain_stamp') {
      const st = this.latestTerrainStamps.find((item) => item.id === this.selectedEntity!.id);
      if (st) {
        const { rx, rz, rot } = getTerrainStampRadii(st);
        const segs = 48;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const outerPts: THREE.Vector3[] = [];
        const innerPts: THREE.Vector3[] = [];
        const isWater = st.kind === 'river';
        const lineHex = isWater ? '#6ef3ff' : st.kind === 'raise' ? '#ffd45c' : '#d6f5a3';
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const ox = Math.cos(a) * rx;
          const oz = Math.sin(a) * rz;
          const wx = st.x + ox * cosR - oz * sinR;
          const wz = st.z + ox * sinR + oz * cosR;
          const yOut = Math.max(WATER_LEVEL_Y + 0.08, this.terrain.getHeight(wx, wz) + 0.18);
          outerPts.push(new THREE.Vector3(wx, yOut, wz));

          const ix = ox * 0.55;
          const iz = oz * 0.55;
          const wxi = st.x + ix * cosR - iz * sinR;
          const wzi = st.z + ix * sinR + iz * cosR;
          const yIn = Math.max(WATER_LEVEL_Y + 0.1, this.terrain.getHeight(wxi, wzi) + 0.22);
          innerPts.push(new THREE.Vector3(wxi, yIn, wzi));
        }
        const outerLoop = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(outerPts),
          new THREE.LineBasicMaterial({ color: lineHex, transparent: true, opacity: 0.96 }),
        );
        outerLoop.renderOrder = 7;
        outerLoop.raycast = () => {};

        const innerLoop = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(innerPts),
          new THREE.LineBasicMaterial({ color: '#fff8dc', transparent: true, opacity: 0.65 }),
        );
        innerLoop.renderOrder = 7;
        innerLoop.raycast = () => {};

        // Center beacon ring
        const cy = Math.max(WATER_LEVEL_Y + 0.12, this.terrain.getHeight(st.x, st.z) + 0.24);
        const centerBeacon = new THREE.Mesh(
          new THREE.RingGeometry(0.45, 0.78, 20),
          new THREE.MeshBasicMaterial({
            color: lineHex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
          }),
        );
        centerBeacon.rotation.x = -Math.PI / 2;
        centerBeacon.position.set(st.x, cy, st.z);
        centerBeacon.renderOrder = 8;
        centerBeacon.raycast = () => {};

        this.selectionGroup.add(outerLoop, innerLoop, centerBeacon);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Tiny Glade–Style Procedural Ancient Chinese Building Generator
  // -------------------------------------------------------------------------

  private getBuildingGroundY(model: RenderBuildingModel): number {
    const { centerX, centerZ } = model.topology.bbox;
    return Math.max(-0.2, this.terrain.getHeight(centerX, centerZ));
  }

  private getPlaqueTexture(plaque: PlaqueType, customText?: string, faded = false): THREE.CanvasTexture {
    const label = (customText && customText.trim()) || plaque;
    const key = `${plaque}|${label}|${faded ? 'r' : 'i'}`;
    let tex = this.plaqueTextures.get(key);
    if (!tex) {
      tex = createPlaqueTexture(plaque, label, faded);
      this.plaqueTextures.set(key, tex);
    }
    return tex;
  }

  /** Populates GPU-instanced overgrown wild weeds around ruined buildings, walls, and props */
  private syncOvergrownWeeds(): void {
    const maxCount = this.weedsMesh.instanceMatrix.count;
    let count = 0;
    const dummy = this.dummyObj;
    const color = new THREE.Color();
    const palette = ['#4d6b34', '#63783b', '#7b8545', '#3e572b', '#706e41'];

    const placeWeed = (x: number, z: number, scale: number, seed: number, salt: number) => {
      if (count >= maxCount) return;
      const gy = this.terrain.getHeight(x, z);
      dummy.position.set(x, gy - 0.03, z);
      dummy.rotation.set(0, seededUnit(seed, salt) * Math.PI * 2, 0);
      const s = scale * (0.72 + seededUnit(seed, salt + 17) * 0.65);
      dummy.scale.set(s, s * (0.8 + seededUnit(seed, salt + 31) * 0.5), s);
      dummy.updateMatrix();
      this.weedsMesh.setMatrixAt(count, dummy.matrix);
      color.set(palette[Math.floor(seededUnit(seed, salt + 53) * palette.length)]);
      this.weedsMesh.setColorAt(count, color);
      count++;
    };

    for (const model of this.latestModels) {
      const repairState = model.meta.repairState ?? 'intact';
      if (repairState === 'intact') continue;
      const seed = hashStringSeed(model.topology.roomId);
      const poly = model.topology.polygon;
      const dense = repairState === 'ruined';
      const stepMeters = dense ? 1.25 : 3.4;

      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (edgeLen < 0.8) continue;
        const dx = (b.x - a.x) / edgeLen;
        const dz = (b.z - a.z) / edgeLen;
        let nx = dz;
        let nz = -dx;
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if ((model.topology.bbox.centerX - midX) * nx + (model.topology.bbox.centerZ - midZ) * nz > 0) {
          nx = -nx;
          nz = -nz;
        }
        const tufts = Math.max(1, Math.floor(edgeLen / stepMeters));
        for (let k = 0; k < tufts; k++) {
          const t = (k + 0.3 + seededUnit(seed, i * 41 + k * 7) * 0.4) / tufts;
          const out = 0.28 + seededUnit(seed, i * 53 + k * 11) * (dense ? 0.65 : 0.35);
          const wx = a.x + (b.x - a.x) * t + nx * out;
          const wz = a.z + (b.z - a.z) * t + nz * out;
          placeWeed(wx, wz, dense ? 1.15 : 0.72, seed, i * 97 + k * 13);
        }
      }
    }

    const usedWallIds = new Set<string>();
    for (const m of this.latestModels) {
      for (const wid of m.topology.wallIds) usedWallIds.add(wid);
    }
    for (const w of this.latestWalls) {
      if (usedWallIds.has(w.id) || !w.ruined) continue;
      const seed = hashStringSeed(w.id);
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      if (len < 0.5) continue;
      const nx = (w.z2 - w.z1) / len;
      const nz = -(w.x2 - w.x1) / len;
      const tufts = Math.max(3, Math.min(12, Math.floor(len / 1.3)));
      for (let k = 0; k < tufts; k++) {
        const t = (k + 0.5) / tufts;
        const side = k % 2 === 0 ? 1 : -1;
        const out = side * (0.28 + seededUnit(seed, k * 19) * 0.55);
        placeWeed(
          w.x1 + (w.x2 - w.x1) * t + nx * out,
          w.z1 + (w.z2 - w.z1) * t + nz * out,
          1.1,
          seed,
          k * 29,
        );
      }
    }

    for (const p of this.latestProps) {
      if (!p.ruined) continue;
      const seed = hashStringSeed(p.id);
      const clumps = p.kind === 'screen_wall' || p.kind === 'festoon_gate' ? 6 : 3;
      for (let k = 0; k < clumps; k++) {
        const ang = (k / clumps) * Math.PI * 2 + seededUnit(seed, k * 11) * 0.7;
        const rad = 0.65 + seededUnit(seed, k * 23) * 0.95;
        placeWeed(p.x + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, 0.95, seed, k * 37);
      }
    }

    this.weedsMesh.count = count;
    this.weedsMesh.instanceMatrix.needsUpdate = true;
    if (this.weedsMesh.instanceColor) {
      this.weedsMesh.instanceColor.needsUpdate = true;
    }
  }

  private createStandaloneWall(w: WallSegment): THREE.Group {
    const g = new THREE.Group();
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    const angle = Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
    const cx = (w.x1 + w.x2) / 2;
    const cz = (w.z1 + w.z2) / 2;
    const gy = this.terrain.getHeight(cx, cz);

    const wallStyle = resolveWallPaint(w.mat);
    const roofStyle = resolveRoofPaint(w.mat);
    const wallMat = w.ruined ? this.ruinedWallPaintMaterials[wallStyle] : this.wallPaintMaterials[wallStyle];
    const capMat = w.ruined ? this.ruinedRoofPaintMaterials[roofStyle] : this.roofPaintMaterials[roofStyle];
    const wallH = 1.65;

    if (w.ruined && len >= 2.2) {
      // Collapsed corner courtyard wall (倒塌一角的院墙): intact 62% segment + stepped crumbled breach + rubble bricks
      const seed = hashStringSeed(w.id);
      const dx = (w.x2 - w.x1) / len;
      const dz = (w.z2 - w.z1) / len;
      const nx = dz;
      const nz = -dx;
      const intactLen = len * 0.62;
      const breachLen = len - intactLen;

      const intactCx = w.x1 + dx * (intactLen * 0.5);
      const intactCz = w.z1 + dz * (intactLen * 0.5);
      const body = new THREE.Mesh(new THREE.BoxGeometry(intactLen + 0.08, wallH + 0.6, 0.28), wallMat);
      body.position.set(intactCx, gy + wallH / 2 - 0.3, intactCz);
      body.rotation.y = -angle;
      body.castShadow = this.shadowsEnabled;
      body.receiveShadow = true;
      body.userData.wallId = w.id;
      g.add(body);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(intactLen + 0.14, 0.18, 0.48), capMat);
      cap.position.set(intactCx, gy + wallH + 0.08, intactCz);
      cap.rotation.y = -angle;
      cap.userData.wallId = w.id;
      g.add(cap);

      // Stepped-down jagged crumbled section where corner collapsed
      const step1Len = breachLen * 0.45;
      const step1H = wallH * 0.62;
      const step1Cx = w.x1 + dx * (intactLen + step1Len * 0.5);
      const step1Cz = w.z1 + dz * (intactLen + step1Len * 0.5);
      const step1 = new THREE.Mesh(new THREE.BoxGeometry(step1Len + 0.04, step1H + 0.4, 0.28), wallMat);
      step1.position.set(step1Cx, gy + step1H / 2 - 0.2, step1Cz);
      step1.rotation.y = -angle;
      step1.userData.wallId = w.id;
      g.add(step1);

      const step2Len = breachLen * 0.55;
      const step2H = wallH * 0.28;
      const step2Cx = w.x1 + dx * (intactLen + step1Len + step2Len * 0.5);
      const step2Cz = w.z1 + dz * (intactLen + step1Len + step2Len * 0.5);
      const step2 = new THREE.Mesh(new THREE.BoxGeometry(step2Len, step2H + 0.3, 0.28), this.rubbleMaterial);
      step2.position.set(step2Cx, gy + step2H / 2 - 0.15, step2Cz);
      step2.rotation.y = -angle;
      step2.userData.wallId = w.id;
      g.add(step2);

      // Moss patch along wall base
      const moss = new THREE.Mesh(new THREE.BoxGeometry(intactLen * 0.72, 0.42, 0.31), this.mossMaterial);
      moss.position.set(intactCx, gy + 0.22, intactCz);
      moss.rotation.y = -angle;
      g.add(moss);

      // Fallen grey brick & tile rubble beside the collapsed breach
      for (let r = 0; r < 6; r++) {
        const along = intactLen + seededUnit(seed, r * 11) * breachLen;
        const side = (r % 2 === 0 ? 1 : -1) * (0.25 + seededUnit(seed, r * 17) * 0.65);
        const rx = w.x1 + dx * along + nx * side;
        const rz = w.z1 + dz * along + nz * side;
        const ry = this.terrain.getHeight(rx, rz);
        const brick = new THREE.Mesh(
          new THREE.BoxGeometry(
            0.22 + seededUnit(seed, r * 23) * 0.26,
            0.14 + seededUnit(seed, r * 29) * 0.14,
            0.18 + seededUnit(seed, r * 31) * 0.2,
          ),
          r % 3 === 0 ? capMat : this.rubbleMaterial,
        );
        brick.position.set(rx, ry + 0.08, rz);
        brick.rotation.set(
          seededUnit(seed, r * 37) * 0.4,
          seededUnit(seed, r * 41) * Math.PI,
          seededUnit(seed, r * 43) * 0.4,
        );
        g.add(brick);
      }

      // Standing start pillar + broken leaning end stump
      const py1 = this.terrain.getHeight(w.x1, w.z1);
      const pillar1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, wallH + 0.25, 0.38), this.plinthMaterial);
      pillar1.position.set(w.x1, py1 + wallH / 2 + 0.08, w.z1);
      g.add(pillar1);

      const py2 = this.terrain.getHeight(w.x2, w.z2);
      const stump = new THREE.Mesh(new THREE.BoxGeometry(0.36, wallH * 0.45, 0.36), this.rubbleMaterial);
      stump.position.set(w.x2, py2 + wallH * 0.22, w.z2);
      stump.rotation.z = 0.14;
      g.add(stump);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(len + 0.14, wallH + 0.6, 0.28), wallMat);
      body.position.set(cx, gy + wallH / 2 - 0.3, cz);
      body.rotation.y = -angle;
      body.castShadow = this.shadowsEnabled;
      body.receiveShadow = true;
      body.userData.wallId = w.id;
      g.add(body);

      // Tile coping cap + end pillars
      const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.32, 0.18, 0.48), capMat);
      cap.position.set(cx, gy + wallH + 0.08, cz);
      cap.rotation.y = -angle;
      cap.userData.wallId = w.id;
      g.add(cap);

      for (const pt of [
        { x: w.x1, z: w.z1 },
        { x: w.x2, z: w.z2 },
      ]) {
        const py = this.terrain.getHeight(pt.x, pt.z);
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, wallH + 0.25, 0.38), this.plinthMaterial);
        pillar.position.set(pt.x, py + wallH / 2 + 0.08, pt.z);
        g.add(pillar);
      }
    }

    // Soft terrain-hugging wall-base contact AO strip along both sides of courtyard wall
    if (len >= 0.4) {
      const segs = Math.max(2, Math.min(24, Math.ceil(len / 1.8)));
      const aoGeom = new THREE.PlaneGeometry(len + 0.72, 1.48, segs, 1);
      aoGeom.rotateX(-Math.PI / 2);
      const posAttr = aoGeom.attributes.position as THREE.BufferAttribute;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      for (let i = 0; i < posAttr.count; i++) {
        const lx = posAttr.getX(i);
        const lz = posAttr.getZ(i);
        const wx = cx + lx * cosA - lz * sinA;
        const wz = cz + lx * sinA + lz * cosA;
        posAttr.setXYZ(i, wx, Math.max(-0.2, this.terrain.getHeight(wx, wz)) + 0.018, wz);
      }
      posAttr.needsUpdate = true;
      const aoMesh = new THREE.Mesh(aoGeom, this.bilateralAoMaterial);
      aoMesh.renderOrder = 1;
      aoMesh.raycast = () => {};
      g.add(aoMesh);
    }

    this.pickableMeshes.push(g);
    return g;
  }

  /** Adds moss, plaster peeling, rain-leak streaks, and roof-tile gaps + exposed rafters on ruined buildings */
  private addBuildingRuinDetails(
    g: THREE.Group,
    model: RenderBuildingModel,
    baseGroundY: number,
    totalWallH: number,
    roofBaseY: number,
    roofMat: THREE.Material,
  ): void {
    const { polygon, bbox, roomId } = model.topology;
    const seed = hashStringSeed(roomId);

    // 1) Lower-wall moss (墙面苔藓), mid-wall peeling plaster (墙面剥落) & eave rain-leak streaks (漏雨痕)
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1.2) continue;

      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      let nx = dz;
      let nz = -dx;
      if ((bbox.centerX - midX) * nx + (bbox.centerZ - midZ) * nz > 0) {
        nx = -nx;
        nz = -nz;
      }
      const yaw = Math.atan2(nx, nz);

      // Moss band near base of wall
      const mossW = Math.min(len * 0.62, 1.4 + seededUnit(seed, i * 13) * 1.4);
      const mossH = 0.42 + seededUnit(seed, i * 17) * 0.38;
      const mossOffset = (seededUnit(seed, i * 19) - 0.5) * Math.max(0.2, len - mossW - 0.4);
      const moss = new THREE.Mesh(new THREE.PlaneGeometry(mossW, mossH), this.mossMaterial);
      moss.position.set(
        midX + dx * mossOffset + nx * 0.035,
        baseGroundY + PLINTH_H + mossH * 0.5,
        midZ + dz * mossOffset + nz * 0.035,
      );
      moss.rotation.y = yaw;
      g.add(moss);

      // Exposed peeling plaster patch
      if (seededUnit(seed, i * 29) > 0.25) {
        const peelW = Math.min(len * 0.35, 0.75 + seededUnit(seed, i * 31) * 0.7);
        const peelH = 0.55 + seededUnit(seed, i * 37) * 0.45;
        const peelOff = (seededUnit(seed, i * 41) - 0.5) * Math.max(0.2, len - peelW - 0.8);
        const peel = new THREE.Mesh(new THREE.PlaneGeometry(peelW, peelH), this.peelMaterial);
        peel.position.set(
          midX + dx * peelOff + nx * 0.038,
          baseGroundY + PLINTH_H + Math.min(totalWallH - 0.55, 0.95 + seededUnit(seed, i * 43) * 0.8),
          midZ + dz * peelOff + nz * 0.038,
        );
        peel.rotation.y = yaw;
        g.add(peel);
      }

      // Vertical rain-leak dark streaks descending from eaves (漏雨痕)
      const streakCount = len >= 5 ? 2 : 1;
      for (let s = 0; s < streakCount; s++) {
        const stOff = (seededUnit(seed, i * 53 + s * 11) - 0.5) * Math.max(0.4, len - 1.2);
        const stH = Math.min(totalWallH * 0.72, 1.15 + seededUnit(seed, i * 59 + s * 13) * 0.85);
        const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.26 + (s % 2) * 0.14, stH), this.rainLeakMaterial);
        streak.position.set(
          midX + dx * stOff + nx * 0.04,
          baseGroundY + PLINTH_H + totalWallH - stH * 0.5 - 0.04,
          midZ + dz * stOff + nz * 0.04,
        );
        streak.rotation.y = yaw;
        g.add(streak);
      }
    }

    // 2) Roof tile gaps (破瓦缺口) + exposed wooden rafters (椽子) + slipped tiles on roof slopes
    const spanX = bbox.width;
    const spanZ = bbox.depth;
    const ridgeAlongX = spanX >= spanZ;
    const halfShort = Math.min(spanX, spanZ) * 0.5;
    const ridgeH = Math.min(2.15, Math.max(1.15, halfShort * 0.62));
    const slopeAng = Math.atan2(ridgeH, halfShort + 0.38);

    const gapCount = spanX * spanZ >= 32 ? 2 : 1;
    for (let k = 0; k < gapCount; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const alongFrac = (seededUnit(seed, 200 + k * 23) - 0.5) * 0.52;
      const gapW = Math.min(1.65, Math.max(0.85, Math.max(spanX, spanZ) * 0.22));
      const gapD = Math.min(1.15, Math.max(0.62, halfShort * 0.42));

      const holeGroup = new THREE.Group();
      if (ridgeAlongX) {
        const gx = bbox.centerX + alongFrac * spanX;
        const gz = bbox.centerZ + side * halfShort * 0.48;
        const gy = roofBaseY + ridgeH * 0.56;
        holeGroup.position.set(gx, gy, gz);
        holeGroup.rotation.x = side * slopeAng;
      } else {
        const gx = bbox.centerX + side * halfShort * 0.48;
        const gz = bbox.centerZ + alongFrac * spanZ;
        const gy = roofBaseY + ridgeH * 0.56;
        holeGroup.position.set(gx, gy, gz);
        holeGroup.rotation.z = -side * slopeAng;
        holeGroup.rotation.y = Math.PI / 2;
      }

      const voidPatch = new THREE.Mesh(new THREE.BoxGeometry(gapW, 0.08, gapD), this.roofGapMaterial);
      holeGroup.add(voidPatch);

      // Exposed dark wooden roof rafters spanning across the broken tile hole
      for (let r = -1; r <= 1; r++) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, gapD * 1.04), this.timberMaterial);
        rafter.position.set(r * (gapW * 0.28), 0.03, 0);
        holeGroup.add(rafter);
      }
      // Dislodged tile slid down next to hole
      const slipped = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.34), roofMat);
      slipped.position.set(gapW * 0.38, 0.08, gapD * 0.32);
      slipped.rotation.y = 0.35;
      holeGroup.add(slipped);

      g.add(holeGroup);
    }
  }

  /** Adds bamboo/timber repair scaffolding (修缮脚手架) along building facade when repairState === 'repairing' */
  private addRepairScaffolding(
    g: THREE.Group,
    model: RenderBuildingModel,
    baseGroundY: number,
    totalWallH: number,
  ): void {
    const entrance = computeBuildingEntrance(model);
    if (!entrance) return;
    const span = Math.min(entrance.edgeLen * 0.86, 5.2);
    const scaf = new THREE.Group();
    scaf.position.set(
      entrance.doorX + entrance.nx * 0.62,
      baseGroundY + PLINTH_H,
      entrance.doorZ + entrance.nz * 0.62,
    );
    scaf.rotation.y = entrance.yaw;

    const scafH = totalWallH + 0.55;
    const postXs = [-span * 0.48, 0, span * 0.48];
    for (const px of postXs) {
      for (const pz of [-0.22, 0.28]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, scafH, 6), this.scaffoldMaterial);
        pole.position.set(px, scafH * 0.5 - 0.15, pz);
        scaf.add(pole);
      }
    }

    const deckLevels = totalWallH > 3.5 ? [1.75, 3.6] : [1.65];
    for (const dy of deckLevels) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.56), this.scaffoldMaterial);
      plank.position.set(0, dy, 0.03);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 0.2, 0.06, 0.06), this.timberMaterial);
      rail.position.set(0, dy + 0.72, 0.28);
      scaf.add(plank, rail);
    }

    // Diagonal bamboo bracing
    const braceLen = Math.hypot(span * 0.48, scafH * 0.7);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.05, braceLen, 0.05), this.scaffoldMaterial);
    brace.position.set(-span * 0.24, scafH * 0.45, 0.28);
    brace.rotation.z = -0.45;
    scaf.add(brace);

    g.add(scaf);
  }

  /**
   * Builds a single seamless mitered-corner wall-base contact AO skirt around exterior building walls.
   * Eliminates overlapping rectangular corner tabs and abrupt flat cutoffs so buildings rest naturally
   * on real soft directional shadows + feathered wall-foot ambient occlusion.
   */
  private createBuildingContactAo(model: RenderBuildingModel, allWalls: WallSegment[]): THREE.Mesh | null {
    const { polygon, sharedWallIds, bbox } = model.topology;
    const n = polygon.length;
    if (n < 3) return null;

    const sharedMids: Point2D[] = [];
    if (sharedWallIds.length > 0) {
      const sharedSet = new Set(sharedWallIds);
      for (const w of allWalls) {
        if (sharedSet.has(w.id)) {
          sharedMids.push({ x: (w.x1 + w.x2) * 0.5, z: (w.z1 + w.z2) * 0.5 });
        }
      }
    }

    // Compute outward unit normals and exterior mask per edge
    const edgeNormals: Array<{ nx: number; nz: number; active: boolean; len: number }> = [];
    for (let i = 0; i < n; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.35) {
        edgeNormals.push({ nx: 0, nz: 0, active: false, len: 0 });
        continue;
      }
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const isShared = sharedMids.some((sm) => Math.hypot(sm.x - midX, sm.z - midZ) < 0.45);
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      let nx = dz;
      let nz = -dx;
      if (pointInPolygon({ x: midX + nx * 0.14, z: midZ + nz * 0.14 }, polygon)) {
        nx = -nx;
        nz = -nz;
      }
      edgeNormals.push({ nx, nz, active: !isShared, len });
    }

    // Compute tight wall-foot contact crease offsets (no wide flat base-plate collar; real directional shadow carries mass)
    const spanScale = Math.min(1.12, Math.max(0.82, Math.sqrt(bbox.width * bbox.depth) / 8.5));
    const innerOff = 0.08; // Tucked directly beneath 0.14m stone foundation
    const outerOff = innerOff + 0.34 * spanScale;

    const vertMiter: Array<{ mx: number; mz: number }> = [];
    for (let i = 0; i < n; i++) {
      const prev = edgeNormals[(i - 1 + n) % n];
      const curr = edgeNormals[i];
      if (prev.active && curr.active) {
        let bx = prev.nx + curr.nx;
        let bz = prev.nz + curr.nz;
        const bLen = Math.hypot(bx, bz);
        if (bLen > 1e-4) {
          bx /= bLen;
          bz /= bLen;
          const cosHalf = Math.max(0.68, bx * curr.nx + bz * curr.nz);
          const scale = Math.min(1.42, 1 / cosHalf);
          vertMiter.push({ mx: bx * scale, mz: bz * scale });
        } else {
          vertMiter.push({ mx: curr.nx, mz: curr.nz });
        }
      } else if (curr.active) {
        vertMiter.push({ mx: curr.nx, mz: curr.nz });
      } else if (prev.active) {
        vertMiter.push({ mx: prev.nx, mz: prev.nz });
      } else {
        vertMiter.push({ mx: 0, mz: 0 });
      }
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vCursor = 0;

    for (let i = 0; i < n; i++) {
      const edge = edgeNormals[i];
      if (!edge.active) continue;
      const a = polygon[i];
      const b = polygon[(i + 1) % n];
      const mA = vertMiter[i];
      const mB = vertMiter[(i + 1) % n];

      const iaX = a.x + mA.mx * innerOff;
      const iaZ = a.z + mA.mz * innerOff;
      const oaX = a.x + mA.mx * outerOff;
      const oaZ = a.z + mA.mz * outerOff;

      const ibX = b.x + mB.mx * innerOff;
      const ibZ = b.z + mB.mz * innerOff;
      const obX = b.x + mB.mx * outerOff;
      const obZ = b.z + mB.mz * outerOff;

      const steps = Math.max(2, Math.min(14, Math.ceil(edge.len / 1.6)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const ix = iaX + (ibX - iaX) * t;
        const iz = iaZ + (ibZ - iaZ) * t;
        const ox = oaX + (obX - oaX) * t;
        const oz = oaZ + (obZ - oaZ) * t;

        const iy = Math.max(-0.2, this.terrain.getHeight(ix, iz)) + 0.016;
        const oy = Math.max(-0.2, this.terrain.getHeight(ox, oz)) + 0.016;

        positions.push(ix, iy, iz, ox, oy, oz);
        uvs.push(t, 0, t, 1);

        if (s < steps) {
          const base = vCursor + s * 2;
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }
      vCursor += (steps + 1) * 2;
    }

    if (indices.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const mesh = new THREE.Mesh(geom, this.edgeAoMaterial);
    mesh.renderOrder = 1;
    mesh.raycast = () => {};
    return mesh;
  }

  private createBuildingGroup(model: RenderBuildingModel, allWalls: WallSegment[]): THREE.Group {
    const { topology, meta, roofType } = model;
    const { polygon, bbox } = topology;
    const castShadow = this.shadowsEnabled;
    const repairState = meta.repairState ?? 'intact';
    const isRuined = repairState === 'ruined';
    const isRepairing = repairState === 'repairing';
    const seed = hashStringSeed(topology.roomId);

    const outerPivot = new THREE.Group();
    outerPivot.userData.roomId = topology.roomId;

    const g = new THREE.Group();
    g.userData.roomId = topology.roomId;

    const baseGroundY = this.getBuildingGroundY(model);
    const bScale = Math.max(0.5, Math.min(2.0, meta.scale ?? 1.0));
    const bRot = meta.rot ?? 0;
    const bElev = meta.elevation ?? 0;
    const heightScale = Math.max(0.75, Math.min(1.45, meta.wallHeightScale ?? 1.0));
    const floorH = FLOOR_H * heightScale;
    const totalWallH = meta.floors * floorH;
    const roofBaseY = baseGroundY + PLINTH_H + totalWallH;

    const wallPaint = resolveWallPaint(meta.mat, meta.wallPaint);
    const roofPaint = resolveRoofPaint(meta.mat, meta.roofPaint);
    const tintPool = this.wallPaintTintPools[wallPaint];
    const wallMat = isRuined
      ? this.ruinedWallPaintMaterials[wallPaint]
      : tintPool[Math.abs(seed) % tintPool.length];
    const roofTintPool = this.roofPaintTintPools[roofPaint];
    const roofMat = isRuined
      ? this.ruinedRoofPaintMaterials[roofPaint]
      : roofTintPool[Math.abs(seed * 7 + 3) % roofTintPool.length];

    // 0) Terrain-hugging Wall-Base Contact AO Skirt (stays grounded even when elevated)
    const contactAo = this.createBuildingContactAo(model, allWalls);
    if (contactAo) {
      if (Math.abs(bElev) > 0.001) {
        contactAo.position.y = -bElev / bScale;
      }
      g.add(contactAo);
    }

    // 1) Compact Architectural Stone Foundation + Buried Skirt (0.14m outset avoids flat base-plate slab look)
    const skirtDepth = 1.25;
    const plinthBevelY = 0.028;
    const plinthBevelXZ = 0.024;
    const plinthShape = makeShapeFromPolygon(polygon, 0.14 - plinthBevelXZ);
    const plinthGeom = new THREE.ExtrudeGeometry(plinthShape, {
      depth: PLINTH_H + skirtDepth - plinthBevelY * 2,
      bevelEnabled: true,
      bevelThickness: plinthBevelY,
      bevelSize: plinthBevelXZ,
      bevelSegments: 1,
    });
    plinthGeom.rotateX(-Math.PI / 2);
    const plinth = new THREE.Mesh(plinthGeom, this.plinthMaterial);
    plinth.position.y = baseGroundY - skirtDepth + plinthBevelY;
    plinth.castShadow = castShadow;
    plinth.receiveShadow = true;
    plinth.userData.roomId = topology.roomId;
    g.add(plinth);
    this.pickableMeshes.push(plinth);

    // Subtle stone molding on foundation lip
    const trimBevel = 0.016;
    const trimShape = makeShapeFromPolygon(polygon, 0.075 - trimBevel);
    const trimGeom = new THREE.ExtrudeGeometry(trimShape, {
      depth: 0.09 - trimBevel * 2,
      bevelEnabled: true,
      bevelThickness: trimBevel,
      bevelSize: trimBevel,
      bevelSegments: 1,
    });
    trimGeom.rotateX(-Math.PI / 2);
    const trim = new THREE.Mesh(trimGeom, this.ridgeMaterial);
    trim.position.y = baseGroundY + PLINTH_H - 0.04 + trimBevel;
    trim.castShadow = castShadow;
    trim.receiveShadow = true;
    trim.userData.roomId = topology.roomId;
    g.add(trim);

    // 2) Extruded Building Body (subtle 1-segment chamfer bevel, exact original footprint & height)
    const bodyBevelY = 0.028;
    const bodyBevelXZ = 0.024;
    const bodyShape = makeShapeFromPolygon(polygon, -bodyBevelXZ);
    const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
      depth: Math.max(0.2, totalWallH - bodyBevelY * 2),
      bevelEnabled: true,
      bevelThickness: bodyBevelY,
      bevelSize: bodyBevelXZ,
      bevelSegments: 1,
    });
    bodyGeom.rotateX(-Math.PI / 2);
    const body = new THREE.Mesh(bodyGeom, wallMat);
    body.position.y = baseGroundY + PLINTH_H + bodyBevelY;
    body.castShadow = castShadow;
    body.receiveShadow = true;
    body.userData.roomId = topology.roomId;
    g.add(body);
    this.pickableMeshes.push(body);

    // 3) Corner Wooden Pillars (转角柱) + Shared Chamfered Stone Drum Bases (柱础) + Beveled Eave Belts
    if (meta.mat !== 'modern' || meta.wallPaint !== undefined) {
      const colMat =
        wallPaint === 'vermilion'
          ? isRuined
            ? this.fadedDoorMaterial
            : this.doorMaterial
          : this.timberMaterial;
      polygon.forEach((v, idx) => {
        const drum = new THREE.Mesh(this.beveledDrumGeom, this.plinthMaterial);
        drum.position.set(v.x, baseGroundY + PLINTH_H, v.z);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, totalWallH, 8), colMat);
        col.position.set(v.x, baseGroundY + PLINTH_H + totalWallH / 2, v.z);
        if (isRuined && idx % 2 === 0) {
          const tiltSign = seededUnit(seed, idx * 17) > 0.5 ? 1 : -1;
          col.rotation.z = tiltSign * (0.085 + seededUnit(seed, idx * 23) * 0.055);
          col.rotation.x = -tiltSign * 0.04;
        }
        g.add(drum, col);
      });
      for (let f = 1; f < meta.floors; f++) {
        const beltBevel = 0.02;
        const beltShape = makeShapeFromPolygon(polygon, 0.34 - beltBevel);
        const beltGeom = new THREE.ExtrudeGeometry(beltShape, {
          depth: 0.16 - beltBevel * 2,
          bevelEnabled: true,
          bevelThickness: beltBevel,
          bevelSize: beltBevel,
          bevelSegments: 1,
        });
        beltGeom.rotateX(-Math.PI / 2);
        const belt = new THREE.Mesh(beltGeom, roofMat);
        belt.position.y = baseGroundY + PLINTH_H + f * floorH - 0.08 + beltBevel;
        belt.castShadow = castShadow;
        g.add(belt);
      }

      // Subtle dark-timber under-eave shadow fascia / soffit band (檐下阴影枋)
      // Grounds the roof overhang visually against sunlit walls even on Low quality tier.
      const soffitShape = makeShapeFromPolygon(polygon, 0.08);
      const soffitGeom = new THREE.ExtrudeGeometry(soffitShape, {
        depth: 0.16,
        bevelEnabled: false,
      });
      soffitGeom.rotateX(-Math.PI / 2);
      const soffitBand = new THREE.Mesh(soffitGeom, this.eaveSoffitMaterial);
      soffitBand.position.y = roofBaseY - 0.16;
      soffitBand.receiveShadow = true;
      soffitBand.raycast = () => {};
      g.add(soffitBand);
    } else {
      for (let f = 1; f < meta.floors; f++) {
        const slabBevel = 0.018;
        const slabShape = makeShapeFromPolygon(polygon, 0.12 - slabBevel);
        const slabGeom = new THREE.ExtrudeGeometry(slabShape, {
          depth: 0.14 - slabBevel * 2,
          bevelEnabled: true,
          bevelThickness: slabBevel,
          bevelSize: slabBevel,
          bevelSegments: 1,
        });
        slabGeom.rotateX(-Math.PI / 2);
        const slab = new THREE.Mesh(slabGeom, this.plinthMaterial);
        slab.position.y = baseGroundY + PLINTH_H + f * floorH - 0.07 + slabBevel;
        g.add(slab);
      }
    }

    // 4) Procedural Facade Detailing (Door + Stone Steps + Plaque + All-Facade Lattice Windows + Lanterns)
    this.addFacadeDetails(g, model, baseGroundY, floorH, allWalls);

    // 5) Procedural 5-Type Roof
    const roofGroup = this.buildRoofForModel(model, roofBaseY, allWalls, castShadow, roofMat, wallMat);
    roofGroup.traverse((obj) => {
      obj.userData.roomId = topology.roomId;
    });
    g.add(roofGroup);
    this.pickableMeshes.push(roofGroup);

    // 5b) Ruin weathering (moss, peeling walls, rain streaks, broken roof tile gaps) OR Repair scaffolding
    if (isRuined) {
      this.addBuildingRuinDetails(g, model, baseGroundY, totalWallH, roofBaseY, roofMat);
    } else if (isRepairing) {
      this.addRepairScaffolding(g, model, baseGroundY, totalWallH);
    }

    // 6) Procedural Brick Chimney (烟囱) + Rising Gentle Smoke Puffs (suppressed while ruined)
    const plaqueLabel = meta.plaqueText || meta.plaque || '';
    const showChimney =
      meta.hasChimney !== undefined
        ? meta.hasChimney
        : roofType !== 'modern_flat' &&
          (meta.plaque === '民房' ||
            meta.plaque === '茶馆' ||
            plaqueLabel.includes('客栈') ||
            plaqueLabel.includes('酒楼'));
    if (showChimney) {
      const chX = bbox.centerX + Math.min(1.1, bbox.width * 0.22);
      const chZ = bbox.centerZ - Math.min(0.9, bbox.depth * 0.2);
      const chH = 1.65;
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.42, chH, 0.42), this.chimneyMaterial);
      chim.position.set(chX, roofBaseY + chH * 0.6, chZ);
      chim.castShadow = castShadow;
      const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.56), this.ridgeMaterial);
      chimCap.position.set(chX, roofBaseY + chH * 1.12, chZ);
      g.add(chim, chimCap);

      // Add 3 lightweight rising smoke puffs per intact chimney (transformed by pivot rot/scale/elevation)
      if (!isRuined && this.smokePuffs.length < 36) {
        const localX = (chX - bbox.centerX) * bScale;
        const localY = (roofBaseY + chH * 1.24 - baseGroundY) * bScale;
        const localZ = (chZ - bbox.centerZ) * bScale;
        const cosR = Math.cos(bRot);
        const sinR = Math.sin(bRot);
        const origin = new THREE.Vector3(
          bbox.centerX + localX * cosR + localZ * sinR,
          baseGroundY + bElev + localY,
          bbox.centerZ - localX * sinR + localZ * cosR,
        );
        for (let k = 0; k < 3; k++) {
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 1), this.smokeMaterial);
          puff.position.copy(origin);
          puff.raycast = () => {};
          this.smokeGroup.add(puff);
          this.smokePuffs.push({
            mesh: puff,
            origin,
            phase: k / 3 + Math.random() * 0.2,
            speed: 0.20 + Math.random() * 0.07,
          });
        }
      }
    }

    // Bottom-center pivot transform: rotates, scales, and elevates building + AO + raycast meshes in lockstep
    g.position.set(-bbox.centerX, -baseGroundY, -bbox.centerZ);
    outerPivot.position.set(bbox.centerX, baseGroundY + bElev, bbox.centerZ);
    outerPivot.rotation.y = bRot;
    outerPivot.scale.setScalar(bScale);
    outerPivot.add(g);
    outerPivot.userData.roofType = roofType;
    return outerPivot;
  }

  private addFacadeDetails(
    g: THREE.Group,
    model: RenderBuildingModel,
    baseGroundY: number,
    floorH: number,
    allWalls: WallSegment[],
  ): void {
    const { polygon, roomId, sharedWallIds } = model.topology;
    const { floors, mat, plaque, plaqueText } = model.meta;
    const repairState = model.meta.repairState ?? 'intact';
    const isRuined = repairState === 'ruined';
    const isRepairing = repairState === 'repairing';
    const seed = hashStringSeed(roomId);
    const tiltDir = seededUnit(seed, 7) > 0.5 ? 1 : -1;

    const winDensity = Math.max(0, Math.min(3, model.meta.windowDensity ?? 2));
    const entrance = computeBuildingEntrance(model);
    if (!entrance) return;

    // Build shared-wall midpoint set so we never place windows inside a shared party wall
    const sharedMids: Point2D[] = [];
    if (sharedWallIds.length > 0) {
      const sharedSet = new Set(sharedWallIds);
      for (const w of allWalls) {
        if (sharedSet.has(w.id)) {
          sharedMids.push({ x: (w.x1 + w.x2) * 0.5, z: (w.z1 + w.z2) * 0.5 });
        }
      }
    }

    // Primary Entrance Facade (Door + Threshold + Stone Steps + Plaque + Twin Lanterns)
    const facade = new THREE.Group();
    facade.position.set(
      entrance.doorX + entrance.nx * 0.04,
      baseGroundY + PLINTH_H,
      entrance.doorZ + entrance.nz * 0.04,
    );
    facade.rotation.y = entrance.yaw;

    const edgeLen = entrance.edgeLen;
    // Safe corner margins so front/side doors, steps, plaque & lanterns NEVER clip past wall corners
    const safeSpan = Math.max(0.72, edgeLen - 0.42);
    const doorW = Math.min(1.12, edgeLen * 0.34, safeSpan * 0.72);
    const doorH = Math.min(floorH * 0.72, 1.56);

    // Timber Door Frame + Overhanging Lintel (门楣) + Threshold (门槛) + Double Door Leaf
    const doorGroup = new THREE.Group();
    const frameW = Math.min(safeSpan, doorW + 0.16);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(frameW, doorH + 0.12, 0.1), this.timberMaterial);
    frame.position.set(0, doorH / 2, 0.01);
    const lintelW = Math.min(safeSpan, frameW + 0.18);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(lintelW, 0.085, 0.18), this.timberMaterial);
    lintel.position.set(0, doorH + 0.085, 0.045);
    lintel.raycast = () => {};
    const threshold = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.08, 0.08, 0.13), this.timberMaterial);
    threshold.position.set(0, 0.04, 0.035);
    threshold.raycast = () => {};
    const doorMat =
      mat === 'modern' && !model.meta.wallPaint
        ? this.roofPaintMaterials.modern_slate
        : isRuined
          ? this.fadedDoorMaterial
          : this.doorMaterial;
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.09), doorMat);
    door.position.set(0, doorH / 2, 0.03);
    // Brass door knockers
    const knockerOff = Math.min(0.14, doorW * 0.18);
    for (const sx of [-knockerOff, knockerOff]) {
      const knocker = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), this.goldMaterial);
      knocker.position.set(sx, doorH * 0.48, 0.09);
      knocker.raycast = () => {};
      doorGroup.add(knocker);
    }
    doorGroup.add(frame, lintel, threshold, door);
    if (isRuined) {
      doorGroup.rotation.z = tiltDir * 0.055;
    }
    facade.add(doorGroup);

    // Auto-generated Front Entrance Stone Steps (门前三级轻倒角青石台阶 — clamped within facade span)
    const maxStepSpan = Math.max(doorW + 0.18, edgeLen - 0.18);
    for (let s = 0; s < 3; s++) {
      const stepW = Math.min(maxStepSpan, doorW + 0.45 + s * 0.18);
      const stepH = (PLINTH_H / 3) * (3 - s);
      const stepD = 0.34;
      const stepMesh = new THREE.Mesh(createBeveledBoxGeometry(stepW, stepH, stepD, 0.02), this.plinthMaterial);
      stepMesh.position.set(0, -PLINTH_H + stepH / 2, 0.24 + s * 0.28);
      stepMesh.receiveShadow = true;
      facade.add(stepMesh);
    }

    // Hanging Golden Plaque (悬匾 — clamped inside edgeLen so it never clips wall corners)
    const plaqueW = Math.min(1.65, safeSpan * 0.88, Math.max(0.75, edgeLen * 0.44));
    const plaqueH = plaqueW * 0.38;
    const plaqueMesh = new THREE.Mesh(
      new THREE.BoxGeometry(plaqueW, plaqueH, 0.09),
      new THREE.MeshStandardMaterial({
        map: this.getPlaqueTexture(plaque, plaqueText, isRuined),
        roughness: isRuined ? 0.88 : 0.45,
        metalness: isRuined ? 0.04 : 0.16,
      }),
    );
    plaqueMesh.position.set(0, Math.max(doorH + 0.26, floorH - 0.32), 0.08);
    if (isRuined) {
      plaqueMesh.rotation.z = tiltDir * 0.135;
    }
    plaqueMesh.userData.roomId = roomId;
    facade.add(plaqueMesh);

    // Twin Entrance Lanterns (unlit & tilted when ruined, safely inset inside facade edge)
    if ((mat !== 'modern' || model.meta.wallPaint) && edgeLen >= 1.7) {
      const lanternOffset = Math.min(edgeLen * 0.36, doorW / 2 + 0.32, safeSpan * 0.46);
      const activeLanternMat = isRuined ? this.unlitLanternMaterial : this.lanternMaterial;
      for (const side of [-1, 1]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), this.timberMaterial);
        bracket.position.set(side * lanternOffset, floorH - 0.26, 0.14);
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), activeLanternMat);
        lantern.scale.set(0.95, 1.2, 0.95);
        lantern.position.set(side * lanternOffset, floorH - 0.42, 0.24);
        if (isRuined) {
          lantern.rotation.z = side * 0.18;
        } else {
          const halo = new THREE.Sprite(this.lanternHaloMaterial);
          halo.position.set(side * lanternOffset, floorH - 0.42, 0.28);
          halo.scale.set(1.25, 1.25, 1);
          halo.raycast = () => {};
          facade.add(halo);
        }
        facade.add(bracket, lantern);
      }
    }

    // Helper: pick torn window paper on ruined buildings, mixed on repairing, warm glowing on intact
    const pickWinMat = (idx: number) => {
      if (isRuined) return this.tornWindowMaterial;
      if (isRepairing && idx % 2 === 1) return this.tornWindowMaterial;
      return this.windowMaterial;
    };

    // Helper: tactile 3D recessed window with wooden surround frame + projecting windowsill (窗框 + 窗台板)
    const addFramedWindow = (
      parent: THREE.Group,
      wx: number,
      wy: number,
      w: number,
      h: number,
      depth: number,
      wMat: THREE.Material,
    ) => {
      const surround = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, h + 0.08, depth * 0.72),
        this.timberMaterial,
      );
      surround.position.set(wx, wy, 0.012);
      surround.raycast = () => {};

      const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), wMat);
      pane.position.set(wx, wy, 0.028);

      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.14, 0.048, 0.13),
        this.timberMaterial,
      );
      sill.position.set(wx, wy - h * 0.5 - 0.026, 0.042);
      sill.raycast = () => {};

      parent.add(surround, pane, sill);
    };

    // Front Facade Windows controlled by live windowDensity (0..3) — segmented bays, zero corner/door clipping
    const winW = 0.56;
    const winH = 0.64;
    let winIdx = 0;
    if (winDensity > 0) {
      for (let f = 0; f < floors; f++) {
        const y = f * floorH + floorH * 0.54;
        if (f === 0) {
          const desiredTotal = winDensity >= 3 ? 6 : winDensity === 2 ? 4 : 2;
          const positions = computeFacadeWindowPositions({
            edgeLen,
            winW,
            desiredCount: desiredTotal,
            cornerMargin: 0.28,
            minGap: 0.24,
            centerExclusionHalf: frameW / 2 + 0.08,
          });
          for (const wx of positions) {
            addFramedWindow(facade, wx, y, winW, winH, 0.075, pickWinMat(winIdx++));
          }
        } else {
          const desired = winDensity === 1 ? 1 : winDensity === 2 ? 3 : 6;
          const positions = computeFacadeWindowPositions({
            edgeLen,
            winW,
            desiredCount: desired,
            cornerMargin: 0.3,
            minGap: 0.28,
          });
          for (const wx of positions) {
            addFramedWindow(facade, wx, y, winW, winH, 0.075, pickWinMat(winIdx++));
          }
        }
      }
    }

    // Lived-in Entrance Courtyard Micro-Props (水缸 / 柴堆 / 招幌 / 抱鼓石) — intact traditional buildings only,
    // strictly clamped within facade safeSpan, raycast disabled so picking stays crisp.
    if (!isRuined && !isRepairing && (mat !== 'modern' || model.meta.wallPaint)) {
      const widestStepHalf = Math.min(maxStepSpan, doorW + 0.45 + 2 * 0.18) * 0.5;
      const sideSpace = safeSpan * 0.5 - widestStepHalf;
      const vatSide = seededUnit(seed, 31) > 0.5 ? 1 : -1;
      const label = plaqueText || plaque || '';

      // 1) Carved Stone Gate Drums (抱鼓石) flanking official Yamen steps
      if (plaque === '衙门' && edgeLen >= 3.2 && sideSpace >= 0.30) {
        const drumX = widestStepHalf + Math.min(0.24, sideSpace * 0.48);
        for (const s of [-1, 1]) {
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.34), this.plinthMaterial);
          base.position.set(s * drumX, -PLINTH_H + 0.08, 0.36);
          base.receiveShadow = true;
          base.raycast = () => {};
          const drum = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.14, 10),
            this.plinthMaterial,
          );
          drum.rotation.z = Math.PI / 2;
          drum.position.set(s * drumX, -PLINTH_H + 0.26, 0.36);
          drum.receiveShadow = true;
          drum.raycast = () => {};
          facade.add(base, drum);
        }
      } else {
        // 2) Rustic Glazed Rainwater Vat (陶水缸) tucked beside steps
        if (edgeLen >= 3.0 && sideSpace >= 0.34) {
          const vatX = vatSide * (widestStepHalf + Math.min(0.32, sideSpace * 0.52));
          const vatBody = new THREE.Mesh(
            new THREE.CylinderGeometry(0.195, 0.145, 0.36, 10),
            this.courtyardVatMaterial,
          );
          vatBody.position.set(vatX, -PLINTH_H + 0.18, 0.34);
          vatBody.receiveShadow = true;
          vatBody.raycast = () => {};

          const vatRim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.215, 0.20, 0.05, 10),
            this.courtyardVatMaterial,
          );
          vatRim.position.set(vatX, -PLINTH_H + 0.365, 0.34);
          vatRim.raycast = () => {};

          const vatWater = new THREE.Mesh(
            new THREE.CylinderGeometry(0.168, 0.168, 0.02, 10),
            this.courtyardWaterMaterial,
          );
          vatWater.position.set(vatX, -PLINTH_H + 0.34, 0.34);
          vatWater.raycast = () => {};

          facade.add(vatBody, vatRim, vatWater);
        }

        // 3) Neat Stacked Firewood Bundle (门边柴堆) on domestic / cozy buildings
        const isDomestic =
          plaque === '民房' ||
          plaque === '茶馆' ||
          plaque === '医馆' ||
          label.includes('农田') ||
          label.includes('客栈') ||
          label.includes('民') ||
          seededUnit(seed, 47) > 0.55;
        if (isDomestic && edgeLen >= 3.4 && sideSpace >= 0.38) {
          const woodX = -vatSide * (widestStepHalf + Math.min(0.34, sideSpace * 0.55));
          const logGeom = new THREE.CylinderGeometry(0.048, 0.052, 0.38, 6);
          const logOffsets: Array<[number, number, number]> = [
            [-0.08, 0.048, 0.30],
            [0.0, 0.048, 0.31],
            [0.08, 0.048, 0.29],
            [-0.04, 0.125, 0.30],
            [0.04, 0.125, 0.305],
          ];
          for (const [ox, oy, oz] of logOffsets) {
            const log = new THREE.Mesh(logGeom, this.courtyardFirewoodMaterial);
            log.rotation.x = Math.PI / 2;
            log.position.set(woodX + ox, -PLINTH_H + oy, oz);
            log.receiveShadow = true;
            log.raycast = () => {};
            facade.add(log);
          }
        }
      }

      // 4) Hanging Shop Pennant / Wine Flag (酒幌/商铺招幌) on commercial storefronts
      const isCommercial =
        plaque === '茶馆' ||
        label.includes('集市') ||
        label.includes('客栈') ||
        label.includes('酒') ||
        label.includes('铺') ||
        label.includes('商') ||
        label.includes('坊');
      if (isCommercial && edgeLen >= 2.4) {
        const penSide = seededUnit(seed, 61) > 0.5 ? 1 : -1;
        const penX = penSide * Math.min(safeSpan * 0.44, frameW * 0.5 + 0.44);
        const penY = floorH - 0.18;
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.024, 0.68, 6),
          this.timberMaterial,
        );
        pole.rotation.x = 0.96;
        pole.position.set(penX, penY + 0.10, 0.28);
        pole.raycast = () => {};

        const cloth = new THREE.Mesh(
          new THREE.BoxGeometry(0.024, 0.50, 0.22),
          this.shopPennantMaterial,
        );
        cloth.position.set(penX, penY - 0.08, 0.48);
        cloth.raycast = () => {};

        const hemTop = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.036, 0.24),
          this.goldMaterial,
        );
        hemTop.position.set(penX, penY + 0.16, 0.48);
        hemTop.raycast = () => {};

        const hemBot = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.036, 0.24),
          this.goldMaterial,
        );
        hemBot.position.set(penX, penY - 0.32, 0.48);
        hemBot.raycast = () => {};

        facade.add(pole, cloth, hemTop, hemBot);
      }
    }
    g.add(facade);

    // Side & Back Facade Lattice Windows (segmented bays, auto-skips shared party walls & never clips corners!)
    if (winDensity > 0) {
      const sideWinW = winW * 0.92;
      const sideWinH = winH * 0.92;
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 1.8) continue;
        const midX = (a.x + b.x) / 2;
        const midZ = (a.z + b.z) / 2;
        // Skip primary entrance edge
        if (Math.hypot(midX - entrance.doorX, midZ - entrance.doorZ) < 0.25) continue;
        // Skip shared wall between attached buildings
        const isShared = sharedMids.some((sm) => Math.hypot(sm.x - midX, sm.z - midZ) < 0.45);
        if (isShared) continue;

        const dx = (b.x - a.x) / len;
        const dz = (b.z - a.z) / len;
        let nx = dz;
        let nz = -dx;
        if ((model.topology.bbox.centerX - midX) * nx + (model.topology.bbox.centerZ - midZ) * nz > 0) {
          nx = -nx;
          nz = -nz;
        }
        const sideFacade = new THREE.Group();
        sideFacade.position.set(midX + nx * 0.04, baseGroundY + PLINTH_H, midZ + nz * 0.04);
        sideFacade.rotation.y = Math.atan2(nx, nz);

        const desired = winDensity === 1 ? 1 : winDensity === 2 ? 3 : 6;
        const positions = computeFacadeWindowPositions({
          edgeLen: len,
          winW: sideWinW,
          desiredCount: desired,
          cornerMargin: 0.32,
          minGap: 0.34,
        });
        if (positions.length === 0) continue;

        for (let f = 0; f < floors; f++) {
          const y = f * floorH + floorH * 0.56;
          for (const wx of positions) {
            addFramedWindow(sideFacade, wx, y, sideWinW, sideWinH, 0.068, pickWinMat(winIdx++));
          }
        }
        g.add(sideFacade);
      }
    }
  }

  private buildRoofForModel(
    model: RenderBuildingModel,
    roofBaseY: number,
    allWalls: WallSegment[],
    castShadow: boolean,
    roofMat: THREE.Material,
    gableWallMat: THREE.Material,
  ): THREE.Group {
    const { topology, roofType } = model;
    const { polygon, bbox } = topology;

    if (roofType === 'hip_double') {
      // Taihe Hall Imperial Double-Eave Hipped Roof (重檐庑殿顶)
      const g = new THREE.Group();
      const cx = bbox.centerX;
      const cz = bbox.centerZ;
      const w = Math.max(3.2, bbox.width);
      const d = Math.max(3.2, bbox.depth);
      const alongX = w >= d;

      const addQuadSlope = (
        a: THREE.Vector3,
        b: THREE.Vector3,
        c: THREE.Vector3,
        e: THREE.Vector3,
        cast: boolean,
      ) => {
        const m1 = new THREE.Mesh(createTriangleGeometry(a, b, c), roofMat);
        m1.castShadow = cast;
        m1.receiveShadow = true;
        const m2 = new THREE.Mesh(createTriangleGeometry(a, c, e), roofMat);
        m2.castShadow = cast;
        m2.receiveShadow = true;
        g.add(m1, m2);
      };

      const addHipBeam = (p1: THREE.Vector3, p2: THREE.Vector3, thickness = 0.16) => {
        const len = p1.distanceTo(p2);
        if (len < 0.05) return;
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(thickness, thickness, len),
          this.ridgeMaterial,
        );
        beam.position.copy(p1).add(p2).multiplyScalar(0.5);
        beam.lookAt(p2);
        g.add(beam);
      };

      // 1) Lower four-slope overhanging eaves skirt (outset 1.3m)
      const eaveOut = 1.3;
      const skirtH = 0.72;
      const lw = w / 2 + eaveOut;
      const ld = d / 2 + eaveOut;
      const uw = Math.max(1.2, (w - 1.4) / 2);
      const ud = Math.max(1.2, (d - 1.2) / 2);

      const lbNW = new THREE.Vector3(cx - lw, roofBaseY - 0.12, cz - ld);
      const lbNE = new THREE.Vector3(cx + lw, roofBaseY - 0.12, cz - ld);
      const lbSE = new THREE.Vector3(cx + lw, roofBaseY - 0.12, cz + ld);
      const lbSW = new THREE.Vector3(cx - lw, roofBaseY - 0.12, cz + ld);

      const ltNW = new THREE.Vector3(cx - uw, roofBaseY + skirtH, cz - ud);
      const ltNE = new THREE.Vector3(cx + uw, roofBaseY + skirtH, cz - ud);
      const ltSE = new THREE.Vector3(cx + uw, roofBaseY + skirtH, cz + ud);
      const ltSW = new THREE.Vector3(cx - uw, roofBaseY + skirtH, cz + ud);

      addQuadSlope(lbNW, lbNE, ltNE, ltNW, castShadow);
      addQuadSlope(lbNE, lbSE, ltSE, ltNE, castShadow);
      addQuadSlope(lbSE, lbSW, ltSW, ltSE, castShadow);
      addQuadSlope(lbSW, lbNW, ltNW, ltSW, castShadow);

      // Lower soffit eaves trim & corner hip ridges
      const lowerSoffit = new THREE.Mesh(
        new THREE.BoxGeometry(lw * 1.96, 0.12, ld * 1.96),
        this.timberMaterial,
      );
      lowerSoffit.position.set(cx, roofBaseY - 0.08, cz);
      g.add(lowerSoffit);
      addHipBeam(lbNW, ltNW, 0.14);
      addHipBeam(lbNE, ltNE, 0.14);
      addHipBeam(lbSE, ltSE, 0.14);
      addHipBeam(lbSW, ltSW, 0.14);

      // 2) Upper recessed clerestory waist wall (朱红退台腰墙)
      const waistH = 0.85;
      const waist = new THREE.Mesh(
        new THREE.BoxGeometry(uw * 2, waistH, ud * 2),
        gableWallMat,
      );
      waist.position.set(cx, roofBaseY + skirtH + waistH * 0.5 - 0.08, cz);
      waist.receiveShadow = true;
      g.add(waist);

      // Timber bracket cornice belt (斗拱线脚)
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(uw * 2 + 0.34, 0.16, ud * 2 + 0.34),
        this.timberMaterial,
      );
      cornice.position.set(cx, roofBaseY + skirtH + waistH - 0.06, cz);
      g.add(cornice);

      // 3) Upper main hip roof (上檐主庑殿四坡)
      const upperBaseY = roofBaseY + skirtH + waistH - 0.04;
      const upperOut = 0.86;
      const uew = uw + upperOut;
      const ued = ud + upperOut;
      const longDim = Math.max(w, d);
      const shortDim = Math.min(w, d);
      const upperRoofH = Math.min(2.7, Math.max(1.65, shortDim * 0.34));
      const ridgeLen = Math.max(1.2, longDim - 4.2);

      const ubNW = new THREE.Vector3(cx - uew, upperBaseY - 0.08, cz - ued);
      const ubNE = new THREE.Vector3(cx + uew, upperBaseY - 0.08, cz - ued);
      const ubSE = new THREE.Vector3(cx + uew, upperBaseY - 0.08, cz + ued);
      const ubSW = new THREE.Vector3(cx - uew, upperBaseY - 0.08, cz + ued);

      const ridgeY = upperBaseY + upperRoofH;
      const rA = alongX
        ? new THREE.Vector3(cx - ridgeLen / 2, ridgeY, cz)
        : new THREE.Vector3(cx, ridgeY, cz - ridgeLen / 2);
      const rB = alongX
        ? new THREE.Vector3(cx + ridgeLen / 2, ridgeY, cz)
        : new THREE.Vector3(cx, ridgeY, cz + ridgeLen / 2);

      if (alongX) {
        addQuadSlope(ubNW, ubNE, rB, rA, castShadow);
        addQuadSlope(ubSE, ubSW, rA, rB, castShadow);
        const triE = new THREE.Mesh(createTriangleGeometry(ubNE, ubSE, rB), roofMat);
        triE.castShadow = castShadow;
        triE.receiveShadow = true;
        const triW = new THREE.Mesh(createTriangleGeometry(ubSW, ubNW, rA), roofMat);
        triW.castShadow = castShadow;
        triW.receiveShadow = true;
        g.add(triE, triW);

        addHipBeam(ubNW, rA, 0.18);
        addHipBeam(ubSW, rA, 0.18);
        addHipBeam(ubNE, rB, 0.18);
        addHipBeam(ubSE, rB, 0.18);
      } else {
        addQuadSlope(ubNE, ubSE, rB, rA, castShadow);
        addQuadSlope(ubSW, ubNW, rA, rB, castShadow);
        const triN = new THREE.Mesh(createTriangleGeometry(ubNW, ubNE, rA), roofMat);
        triN.castShadow = castShadow;
        triN.receiveShadow = true;
        const triS = new THREE.Mesh(createTriangleGeometry(ubSE, ubSW, rB), roofMat);
        triS.castShadow = castShadow;
        triS.receiveShadow = true;
        g.add(triN, triS);

        addHipBeam(ubNW, rA, 0.18);
        addHipBeam(ubNE, rA, 0.18);
        addHipBeam(ubSW, rB, 0.18);
        addHipBeam(ubSE, rB, 0.18);
      }

      // Main ridge + twin golden Chiwen finials (正脊 + 鸱吻)
      const ridgeGeom = alongX
        ? new THREE.BoxGeometry(ridgeLen + 0.3, 0.24, 0.26)
        : new THREE.BoxGeometry(0.26, 0.24, ridgeLen + 0.3);
      const ridgeBeam = new THREE.Mesh(ridgeGeom, this.ridgeMaterial);
      ridgeBeam.position.set(cx, ridgeY + 0.08, cz);
      g.add(ridgeBeam);

      for (const endPt of [rA, rB]) {
        const chiwen = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.18, 0.48, 6),
          this.goldMaterial,
        );
        chiwen.position.set(endPt.x, ridgeY + 0.34, endPt.z);
        g.add(chiwen);
      }
      return g;
    }

    if (roofType === 'modern_flat') {
      const g = new THREE.Group();
      const slabShape = makeShapeFromPolygon(polygon, 0.17);
      const slabGeom = new THREE.ExtrudeGeometry(slabShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 1,
      });
      slabGeom.rotateX(-Math.PI / 2);
      const slab = new THREE.Mesh(slabGeom, this.plinthMaterial);
      slab.position.y = roofBaseY + 0.03;
      slab.castShadow = castShadow;
      g.add(slab);

      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(len + 0.22, 0.42, 0.18), this.plinthMaterial);
        parapet.position.set((a.x + b.x) / 2, roofBaseY + 0.36, (a.z + b.z) / 2);
        parapet.rotation.y = -angle;
        g.add(parapet);
      }

      const skyW = Math.max(0.8, Math.min(2.2, bbox.width * 0.38));
      const skyD = Math.max(0.8, Math.min(1.8, bbox.depth * 0.34));
      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(skyW, 0.65, skyD), roofMat);
      penthouse.position.set(bbox.centerX, roofBaseY + 0.5, bbox.centerZ);
      g.add(penthouse);
      return g;
    }

    if (roofType === 'l_intersect') {
      const decomposed = decomposeLPolygon(polygon);
      if (decomposed) {
        const [wingH, wingV] = decomposed;
        const g = new THREE.Group();
        const spanH = wingH.maxZ - wingH.minZ;
        const spanV = wingV.maxX - wingV.minX;
        const sharedRidgeH = Math.min(2.05, Math.max(1.15, Math.min(spanH, spanV) * 0.42));
        const eave = 0.38;

        g.add(
          buildGableWing(
            wingH.minX,
            wingH.maxX,
            wingH.minZ,
            wingH.maxZ,
            roofBaseY,
            'x',
            sharedRidgeH,
            eave,
            roofMat,
            this.ridgeMaterial,
            gableWallMat,
            castShadow,
          ),
        );
        g.add(
          buildGableWing(
            wingV.minX,
            wingV.maxX,
            wingV.minZ,
            wingV.maxZ,
            roofBaseY,
            'z',
            sharedRidgeH,
            eave,
            roofMat,
            this.ridgeMaterial,
            gableWallMat,
            castShadow,
          ),
        );

        const hubX = (wingV.minX + wingV.maxX) / 2;
        const hubZ = (wingH.minZ + wingH.maxZ) / 2;
        const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), this.goldMaterial);
        finial.position.set(hubX, roofBaseY + sharedRidgeH + 0.25, hubZ);
        g.add(finial);
        return g;
      }
    }

    if (roofType === 'shed_lean_to') {
      const g = new THREE.Group();
      const wallById = new Map(allWalls.map((w) => [w.id, w]));
      type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ';
      let highSide: Side = 'minZ';
      let bestHits = -1;

      const scoreSide = (side: Side): number => {
        let count = 0;
        for (const wid of topology.sharedWallIds) {
          const w = wallById.get(wid);
          if (!w) continue;
          const mx = (w.x1 + w.x2) / 2;
          const mz = (w.z1 + w.z2) / 2;
          if (side === 'minX' && Math.abs(mx - bbox.minX) < 0.25) count++;
          if (side === 'maxX' && Math.abs(mx - bbox.maxX) < 0.25) count++;
          if (side === 'minZ' && Math.abs(mz - bbox.minZ) < 0.25) count++;
          if (side === 'maxZ' && Math.abs(mz - bbox.maxZ) < 0.25) count++;
        }
        return count;
      };

      for (const s of ['minX', 'maxX', 'minZ', 'maxZ'] as Side[]) {
        const sc = scoreSide(s);
        if (sc > bestHits) {
          bestHits = sc;
          highSide = s;
        }
      }

      const slopeH = Math.min(1.35, Math.max(0.75, Math.min(bbox.width, bbox.depth) * 0.36));
      const eave = 0.38;
      const isXSlope = highSide === 'minX' || highSide === 'maxX';
      const run = (isXSlope ? bbox.width : bbox.depth) + eave;
      const length = (isXSlope ? bbox.depth : bbox.width) + eave * 1.4;
      const slopeLen = Math.hypot(run, slopeH);
      const angle = Math.atan2(slopeH, run);

      const slabGeom = isXSlope
        ? new THREE.BoxGeometry(slopeLen, 0.13, length)
        : new THREE.BoxGeometry(length, 0.13, slopeLen);
      const slab = new THREE.Mesh(slabGeom, roofMat);

      const dirSign = highSide === 'minX' || highSide === 'minZ' ? 1 : -1;
      if (isXSlope) {
        slab.rotation.z = -dirSign * angle;
        slab.position.set(bbox.centerX + dirSign * (eave / 2), roofBaseY + slopeH / 2, bbox.centerZ);
      } else {
        slab.rotation.x = dirSign * angle;
        slab.position.set(bbox.centerX, roofBaseY + slopeH / 2, bbox.centerZ + dirSign * (eave / 2));
      }
      slab.castShadow = castShadow;
      slab.receiveShadow = true;
      g.add(slab);

      const flashGeom = isXSlope
        ? new THREE.BoxGeometry(0.22, 0.22, length)
        : new THREE.BoxGeometry(length, 0.22, 0.22);
      const flash = new THREE.Mesh(flashGeom, this.ridgeMaterial);
      if (highSide === 'minX') flash.position.set(bbox.minX + 0.06, roofBaseY + slopeH + 0.04, bbox.centerZ);
      if (highSide === 'maxX') flash.position.set(bbox.maxX - 0.06, roofBaseY + slopeH + 0.04, bbox.centerZ);
      if (highSide === 'minZ') flash.position.set(bbox.centerX, roofBaseY + slopeH + 0.04, bbox.minZ + 0.06);
      if (highSide === 'maxZ') flash.position.set(bbox.centerX, roofBaseY + slopeH + 0.04, bbox.maxZ - 0.06);
      g.add(flash);

      if (isXSlope) {
        const xHigh = highSide === 'minX' ? bbox.minX : bbox.maxX;
        const xLow = highSide === 'minX' ? bbox.maxX : bbox.minX;
        for (const endZ of [bbox.minZ, bbox.maxZ]) {
          g.add(
            new THREE.Mesh(
              createTriangleGeometry(
                new THREE.Vector3(xHigh, roofBaseY, endZ),
                new THREE.Vector3(xLow, roofBaseY, endZ),
                new THREE.Vector3(xHigh, roofBaseY + slopeH, endZ),
              ),
              gableWallMat,
            ),
          );
        }
      } else {
        const zHigh = highSide === 'minZ' ? bbox.minZ : bbox.maxZ;
        const zLow = highSide === 'minZ' ? bbox.maxZ : bbox.minZ;
        for (const endX of [bbox.minX, bbox.maxX]) {
          g.add(
            new THREE.Mesh(
              createTriangleGeometry(
                new THREE.Vector3(endX, roofBaseY, zHigh),
                new THREE.Vector3(endX, roofBaseY, zLow),
                new THREE.Vector3(endX, roofBaseY + slopeH, zHigh),
              ),
              gableWallMat,
            ),
          );
        }
      }
      return g;
    }

    if (roofType === 'pyramidal') {
      const g = new THREE.Group();
      const cx = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
      const cz = polygon.reduce((s, p) => s + p.z, 0) / polygon.length;
      const avgRadius =
        polygon.reduce((s, p) => s + Math.hypot(p.x - cx, p.z - cz), 0) / polygon.length;
      const apexH = Math.min(2.6, Math.max(1.45, avgRadius * 0.82));
      const eaveOutset = 0.5;

      const outerPts = polygon.map((p) => {
        const dx = p.x - cx;
        const dz = p.z - cz;
        const l = Math.hypot(dx, dz) || 1;
        return new THREE.Vector3(p.x + (dx / l) * eaveOutset, roofBaseY - 0.06, p.z + (dz / l) * eaveOutset);
      });
      const apex = new THREE.Vector3(cx, roofBaseY + apexH, cz);

      for (let i = 0; i < outerPts.length; i++) {
        const p1 = outerPts[i];
        const p2 = outerPts[(i + 1) % outerPts.length];
        const tri = new THREE.Mesh(createTriangleGeometry(p1, p2, apex), roofMat);
        tri.castShadow = castShadow;
        tri.receiveShadow = true;
        g.add(tri);

        const hipLen = p1.distanceTo(apex);
        const hip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, hipLen), this.ridgeMaterial);
        hip.position.copy(p1).add(apex).multiplyScalar(0.5);
        hip.lookAt(apex);
        g.add(hip);
      }

      const soffitShape = makeShapeFromPolygon(polygon, Math.max(0.08, eaveOutset * 0.85 - 0.03));
      const soffitGeom = new THREE.ExtrudeGeometry(soffitShape, {
        depth: 0.06,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 1,
      });
      soffitGeom.rotateX(-Math.PI / 2);
      const soffit = new THREE.Mesh(soffitGeom, this.timberMaterial);
      soffit.position.y = roofBaseY - 0.09;
      g.add(soffit);

      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.16, 8), this.goldMaterial);
      baseRing.position.set(cx, roofBaseY + apexH + 0.06, cz);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), this.goldMaterial);
      orb.position.set(cx, roofBaseY + apexH + 0.24, cz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 8), this.goldMaterial);
      spire.position.set(cx, roofBaseY + apexH + 0.46, cz);
      g.add(baseRing, orb, spire);
      return g;
    }

    const ridgeAxis: 'x' | 'z' = bbox.width >= bbox.depth ? 'x' : 'z';
    const span = ridgeAxis === 'x' ? bbox.depth : bbox.width;
    const ridgeH = Math.min(2.15, Math.max(1.15, span * 0.39));
    return buildGableWing(
      bbox.minX,
      bbox.maxX,
      bbox.minZ,
      bbox.maxZ,
      roofBaseY,
      ridgeAxis,
      ridgeH,
      0.44,
      roofMat,
      this.ridgeMaterial,
      gableWallMat,
      castShadow,
    );
  }

  private addSelectionOutline(model: RenderBuildingModel): void {
    const { polygon, bbox } = model.topology;
    const groundY = this.getBuildingGroundY(model);
    const bScale = Math.max(0.5, Math.min(2.0, model.meta.scale ?? 1.0));
    const bRot = model.meta.rot ?? 0;
    const bElev = model.meta.elevation ?? 0;

    const pivot = new THREE.Group();
    pivot.position.set(bbox.centerX, groundY + bElev, bbox.centerZ);
    pivot.rotation.y = bRot;
    pivot.scale.setScalar(bScale);

    const pts = polygon.map((p) => new THREE.Vector3(p.x - bbox.centerX, 0.14, p.z - bbox.centerZ));
    if (pts.length > 0) pts.push(pts[0].clone());
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geom, new THREE.LineBasicMaterial({ color: '#f2c14e', linewidth: 2 }));
    line.renderOrder = 5;
    pivot.add(line);

    for (const p of polygon) {
      const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 12), this.goldMaterial);
      marker.position.set(p.x - bbox.centerX, 0.14, p.z - bbox.centerZ);
      marker.renderOrder = 5;
      pivot.add(marker);
    }

    this.selectionGroup.add(pivot);
  }

  // -------------------------------------------------------------------------
  // Touch-First Direct 3D Ground Raycasting & Live 3D Previews (Tiny Glade)
  // -------------------------------------------------------------------------

  private clientToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _tmpNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    return _tmpNdc;
  }

  private raycastGround(clientX: number, clientY: number): Point2D | null {
    const ndc = this.clientToNdc(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);

    // First try sculpted core terrain mesh for accurate hill picking
    const coreHits = this.raycaster.intersectObject(this.coreTerrainMesh, false);
    if (coreHits.length > 0) {
      return {
        x: clampWorld(coreHits[0].point.x),
        z: clampWorld(coreHits[0].point.z),
      };
    }

    // Fallback to infinite Y=0 ground plane for outer 5000m plain
    if (this.raycaster.ray.intersectPlane(_groundPlane, _tmpVec3)) {
      return {
        x: clampWorld(_tmpVec3.x),
        z: clampWorld(_tmpVec3.z),
      };
    }
    return null;
  }

  private raycastRoomOrGate(
    clientX: number,
    clientY: number,
    isTouch = false,
  ): {
    entity: SelectedEntity | null;
    roomId: string | null;
    wallId: string | null;
    gateId: string | null;
    propId: string | null;
    pathId: string | null;
    treeId: string | null;
    cityWallId: string | null;
    cityTowerId: string | null;
  } {
    const ndc = this.clientToNdc(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);

    let bestDist = Infinity;
    let bestEntity: SelectedEntity | null = null;
    let roomId: string | null = null;
    let wallId: string | null = null;
    let gateId: string | null = null;
    let propId: string | null = null;
    let pathId: string | null = null;
    let treeId: string | null = null;
    let cityWallId: string | null = null;
    let cityTowerId: string | null = null;

    const consider = (dist: number, entity: SelectedEntity) => {
      if (dist < bestDist) {
        bestDist = dist;
        bestEntity = entity;
      }
    };

    // 1) City gates
    const gateHits = this.raycaster.intersectObjects(this.cityWalls3D.getPickableGateMeshes(), true);
    if (gateHits.length > 0) {
      let obj: THREE.Object3D | null = gateHits[0].object;
      while (obj) {
        if (typeof obj.userData?.gateId === 'string') {
          gateId = obj.userData.gateId;
          consider(gateHits[0].distance - 0.22, { kind: 'city_gate', id: gateId });
          break;
        }
        obj = obj.parent;
      }
    }

    // 2) City corner towers & bastions (InstancedMesh)
    const towerHits = this.raycaster.intersectObjects(this.cityWalls3D.getPickableTowerMeshes(), false);
    if (towerHits.length > 0) {
      const h = towerHits[0];
      const ids = h.object.userData?.cityTowerIds as string[] | undefined;
      if (ids && h.instanceId !== undefined && ids[h.instanceId]) {
        cityTowerId = ids[h.instanceId];
        consider(h.distance - 0.12, { kind: 'city_tower', id: cityTowerId });
      }
    }

    // 3) City wall segments (InstancedMesh)
    const cwHits = this.raycaster.intersectObjects(this.cityWalls3D.getPickableWallMeshes(), false);
    if (cwHits.length > 0) {
      const h = cwHits[0];
      const ids = h.object.userData?.cityWallIds as string[] | undefined;
      if (ids && h.instanceId !== undefined && ids[h.instanceId]) {
        cityWallId = ids[h.instanceId];
        consider(h.distance, { kind: 'city_wall', id: cityWallId });
      }
    }

    // 4) Buildings & standalone walls
    const hits = this.raycaster.intersectObjects(this.pickableMeshes, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj) {
        if (typeof obj.userData?.roomId === 'string') {
          roomId = obj.userData.roomId;
          consider(hits[0].distance, { kind: 'building', id: roomId });
          break;
        }
        if (typeof obj.userData?.wallId === 'string') {
          wallId = obj.userData.wallId;
          break;
        }
        obj = obj.parent;
      }
    }

    // 5) Decorative props (bridges, arches, lanterns, palace structures, etc.) & Roads
    // Distinguish real visible prop geometry hits vs expanded invisible pick-proxy box hits:
    // - Real prop mesh wins against roads/water and arbitrates fairly by distance vs buildings.
    // - Proxy box wins cleanly against roads (+0.65) and water/terrain fallback, while yielding
    //   to any foreground building/gate/tree directly under the tap.
    const propHits = this.raycaster.intersectObjects(this.props3D.getPickableObjects(), true);
    let realPropHit: { id: string; dist: number } | null = null;
    let proxyPropHit: { id: string; dist: number } | null = null;
    let firstPathHit: { id: string; dist: number } | null = null;

    for (let i = 0; i < propHits.length; i++) {
      const h = propHits[i];
      const isProxy = Boolean(h.object.userData?.isPickProxy);
      let obj: THREE.Object3D | null = h.object;
      let hitProp: string | null = null;
      let hitPath: string | null = null;
      while (obj) {
        if (typeof obj.userData?.propId === 'string') {
          hitProp = obj.userData.propId;
          break;
        }
        if (typeof obj.userData?.pathId === 'string') {
          hitPath = obj.userData.pathId;
          break;
        }
        obj = obj.parent;
      }
      if (hitProp) {
        if (!isProxy && !realPropHit) {
          realPropHit = { id: hitProp, dist: h.distance };
        } else if (isProxy && !proxyPropHit) {
          proxyPropHit = { id: hitProp, dist: h.distance };
        }
      } else if (hitPath && !firstPathHit) {
        firstPathHit = { id: hitPath, dist: h.distance };
      }
      if (realPropHit && firstPathHit) break;
    }

    if (realPropHit) {
      propId = realPropHit.id;
      consider(realPropHit.dist - 0.35, { kind: 'prop', id: propId });
    } else if (proxyPropHit) {
      propId = proxyPropHit.id;
      consider(proxyPropHit.dist + 0.25, { kind: 'prop', id: propId });
    }
    if (firstPathHit) {
      pathId = firstPathHit.id;
      consider(firstPathHit.dist + 0.65, { kind: 'road_path', id: pathId });
    }

    // 6) Instanced trees (exact O(1) instanceId lookup reflecting live scale & elevation)
    const treeMeshes: THREE.InstancedMesh[] = [];
    for (const species of TREE_SPECIES_LIST) {
      const inst = this.treeInstances.get(species);
      if (inst && inst.trunk.count > 0) {
        treeMeshes.push(inst.trunk, inst.canopyA, inst.canopyB);
      }
    }
    if (treeMeshes.length > 0) {
      const treeHits = this.raycaster.intersectObjects(treeMeshes, false);
      if (treeHits.length > 0) {
        const h = treeHits[0];
        const sp = h.object.userData?.treeSpecies as TreeSpecies | undefined;
        const inst = sp ? this.treeInstances.get(sp) : undefined;
        if (inst && h.instanceId !== undefined && inst.treeIds[h.instanceId]) {
          treeId = inst.treeIds[h.instanceId];
          consider(h.distance - 0.08, { kind: 'tree', id: treeId });
        }
      }
    }

    // 6.5) Mobile touch finger-radius forgiveness for bridges & slender props:
    // If a touch tap landed on empty space or only clipped an underlying road (not a foreground building/gate/wall/tree),
    // sample a compact 13px hexagonal ring against prop/bridge meshes + proxies so fingers reliably catch stone bridges.
    const currentKind = (bestEntity as SelectedEntity | null)?.kind;
    if (isTouch && (!currentKind || currentKind === 'road_path')) {
      const propGroups = this.props3D.getPickablePropGroups();
      if (propGroups.length > 0) {
        const touchRingPx = 13;
        let ringReal: { id: string; dist: number } | null = null;
        let ringProxy: { id: string; dist: number } | null = null;

        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          const rNdc = this.clientToNdc(
            clientX + Math.cos(ang) * touchRingPx,
            clientY + Math.sin(ang) * touchRingPx,
          );
          this.raycaster.setFromCamera(rNdc, this.camera);
          const ringHits = this.raycaster.intersectObjects(propGroups, true);
          for (let i = 0; i < ringHits.length; i++) {
            const rh = ringHits[i];
            const isProxy = Boolean(rh.object.userData?.isPickProxy);
            let obj: THREE.Object3D | null = rh.object;
            let foundId: string | null = null;
            while (obj) {
              if (typeof obj.userData?.propId === 'string') {
                foundId = obj.userData.propId;
                break;
              }
              obj = obj.parent;
            }
            if (!foundId) continue;
            if (!isProxy) {
              if (!ringReal || rh.distance < ringReal.dist) {
                ringReal = { id: foundId, dist: rh.distance };
              }
              break;
            } else if (!ringProxy || rh.distance < ringProxy.dist) {
              ringProxy = { id: foundId, dist: rh.distance };
            }
          }
        }

        const chosen = ringReal ?? ringProxy;
        if (chosen) {
          propId = chosen.id;
          bestEntity = { kind: 'prop', id: chosen.id };
          bestDist = chosen.dist;
        }
      }
    }

    // 7) Tolerant small-target & Mountain/Water-Lake TerrainStamp fallback when exact 3D mesh raycast misses
    if (!bestEntity) {
      const groundPt = this.raycastGround(clientX, clientY);
      if (groundPt) {
        const fallback = pickFallbackEntityAtGroundPt(
          groundPt,
          {
            models: this.latestModels,
            props: this.latestProps,
            trees: this.latestTrees,
            cityWalls: this.latestCityWalls,
            cityGates: this.latestCityGates,
            cityTowers: this.latestCityTowers,
            paths: this.latestPaths,
            terrainStamps: this.latestTerrainStamps,
          },
          { isTouch },
        );
        if (fallback) {
          bestEntity = fallback;
          if (fallback.kind === 'building') roomId = fallback.id;
          else if (fallback.kind === 'city_gate') gateId = fallback.id;
          else if (fallback.kind === 'prop') propId = fallback.id;
          else if (fallback.kind === 'road_path') pathId = fallback.id;
          else if (fallback.kind === 'tree') treeId = fallback.id;
          else if (fallback.kind === 'city_wall') cityWallId = fallback.id;
          else if (fallback.kind === 'city_tower') cityTowerId = fallback.id;
        }
      }
    }

    return {
      entity: bestEntity,
      roomId,
      wallId,
      gateId,
      propId,
      pathId,
      treeId,
      cityWallId,
      cityTowerId,
    };
  }

  public commitActivePolyline(): void {
    const t = this.toolState.tool;
    if (t === 'cw_polyline' && this.polylineDraftPoints.length >= 2) {
      this.callbacks.onCommitCityWallPolyline?.([...this.polylineDraftPoints]);
    }
    this.polylineDraftPoints = [];
    this.clearGroup(this.previewGroup);
    this.callbacks.onDraftChange?.({ active: false, kind: null, count: 0 });
  }

  public cancelActiveDraft(): void {
    this.polylineDraftPoints = [];
    this.pathDraftPoints = [];
    this.dragStartWorld = null;
    this.lastDragWorld = null;
    this.isActivelyDrawing = false;
    this.cancelLongPress();
    this.draggingRoomModel = null;
    this.clearGroup(this.previewGroup);
    this.callbacks.onDraftChange?.({ active: false, kind: null, count: 0 });
  }

  private findBuildingGroupByRoomId(roomId: string): THREE.Group | null {
    for (let i = 0; i < this.buildingsGroup.children.length; i++) {
      const child = this.buildingsGroup.children[i];
      if (child instanceof THREE.Group && child.userData?.roomId === roomId) {
        return child;
      }
    }
    return null;
  }

  private startLongPressHold(model: RenderBuildingModel, groundPt: Point2D, clientX: number, clientY: number): void {
    this.cancelLongPress();
    const group = this.findBuildingGroupByRoomId(model.topology.roomId);
    const baseY = group ? group.position.y : 0;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    // 1) Crisp golden perimeter outline (lifted with building) + subtle ground footprint ring
    const { polygon, bbox } = model.topology;
    const gy = this.getBuildingGroundY(model);
    const pts = polygon.map((p) => new THREE.Vector3(p.x, gy + 0.14, p.z));
    const outlineGeom = new THREE.BufferGeometry().setFromPoints(pts);
    const outlineMat = new THREE.LineBasicMaterial({
      color: '#ffd25a',
      transparent: true,
      opacity: 0.96,
    });
    const outlineLine = new THREE.LineLoop(outlineGeom, outlineMat);
    outlineLine.raycast = () => {};

    const groundPts = polygon.map((p) => new THREE.Vector3(p.x, gy + 0.05, p.z));
    const groundOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(groundPts),
      new THREE.LineBasicMaterial({
        color: '#f2c14e',
        transparent: true,
        opacity: 0.55,
      }),
    );
    groundOutline.raycast = () => {};

    // 2) Soft ground drop shadow under the lifting building
    const shadowW = Math.max(2.2, bbox.width + 1.15);
    const shadowD = Math.max(2.2, bbox.depth + 1.15);
    const shadowGeom = new THREE.PlaneGeometry(shadowW, shadowD);
    shadowGeom.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.pbrLib.getRadialContactAoTexture(),
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    shadowMesh.position.set(bbox.centerX, gy + 0.035, bbox.centerZ);
    shadowMesh.renderOrder = 2;
    shadowMesh.raycast = () => {};

    this.longPressFeedbackGroup.add(shadowMesh, groundOutline, outlineLine);

    const durationMs = LONG_PRESS_MOVE_MS;
    const label = model.meta.customName || model.meta.plaque;
    this.longPressHold = {
      roomId: model.topology.roomId,
      model,
      groundPt,
      localX,
      localY,
      startMs: performance.now(),
      durationMs,
      group,
      baseY,
      shadowMesh,
      outlineLine,
      triggered: false,
    };

    this.callbacks.onLongPressFeedback?.({
      x: localX,
      y: localY,
      progress: 0.04,
      triggered: false,
      label,
    });

    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = null;
      const hold = this.longPressHold;
      if (!hold || hold.roomId !== model.topology.roomId) return;
      hold.triggered = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore unsupported haptic environments
        }
      }
      if (hold.group) {
        hold.group.position.y = hold.baseY + 0.46;
      }
      if (hold.shadowMesh) {
        hold.shadowMesh.scale.set(1.14, 1, 1.14);
        (hold.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.5;
      }
      if (hold.outlineLine) {
        hold.outlineLine.position.y = 0.46;
        (hold.outlineLine.material as THREE.LineBasicMaterial).color.set('#36b37e');
      }
      this.pendingDirectDrag = null;
      this.draggingRoomModel = model;
      this.draggingRoomOrigin = groundPt;
      this.draggingRoomOffset = { x: 0, z: 0 };
      this.controls.enableRotate = false;
      this.renderGhostPreview(groundPt);
      this.callbacks.onLongPressFeedback?.({
        x: hold.localX,
        y: hold.localY,
        progress: 1,
        triggered: true,
        label,
      });
      if (this.longPressHideRingTimer !== null) {
        window.clearTimeout(this.longPressHideRingTimer);
      }
      this.longPressHideRingTimer = window.setTimeout(() => {
        this.longPressHideRingTimer = null;
        this.callbacks.onLongPressFeedback?.(null);
      }, 650);
    }, durationMs);
  }

  private updateLongPressFeedback(): void {
    const hold = this.longPressHold;
    if (!hold || hold.triggered) return;
    const elapsed = performance.now() - hold.startMs;
    const progress = Math.max(0.02, Math.min(0.99, elapsed / hold.durationMs));
    const eased = 1 - Math.pow(1 - progress, 2);

    if (hold.group) {
      hold.group.position.y = hold.baseY + eased * 0.42;
    }
    if (hold.shadowMesh) {
      const s = 1 + eased * 0.12;
      hold.shadowMesh.scale.set(s, 1, s);
      (hold.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.16 + eased * 0.3;
    }
    if (hold.outlineLine) {
      hold.outlineLine.position.y = eased * 0.42;
    }
    this.callbacks.onLongPressFeedback?.({
      x: hold.localX,
      y: hold.localY,
      progress,
      triggered: false,
      label: hold.model.meta.customName || hold.model.meta.plaque,
    });
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
    if (this.longPressHideRingTimer !== null) {
      window.clearTimeout(this.longPressHideRingTimer);
      this.longPressHideRingTimer = null;
    }
    if (this.longPressHold) {
      if (this.longPressHold.group) {
        this.longPressHold.group.position.y = this.longPressHold.baseY;
      }
      this.longPressHold = null;
    }
    this.clearGroup(this.longPressFeedbackGroup);
    this.callbacks.onLongPressFeedback?.(null);
  }

  private renderGhostPreview(cursorWorld: Point2D | null): void {
    this.clearGroup(this.previewGroup);
    if (!cursorWorld) return;
    const t = this.toolState.tool;

    // 1) Long-press room relocation ghost (jade-emerald placement silhouette once full ring triggers)
    if (this.draggingRoomModel) {
      const dx = this.draggingRoomOffset.x;
      const dz = this.draggingRoomOffset.z;
      const poly = this.draggingRoomModel.topology.polygon.map((p) => ({ x: p.x + dx, z: p.z + dz }));
      const gy = this.terrain.getHeight(
        this.draggingRoomModel.topology.bbox.centerX + dx,
        this.draggingRoomModel.topology.bbox.centerZ + dz,
      );
      const shape = makeShapeFromPolygon(poly, 0.15);
      const geom = new THREE.ExtrudeGeometry(shape, {
        depth: this.draggingRoomModel.meta.floors * FLOOR_H + 0.5,
        bevelEnabled: false,
      });
      geom.rotateX(-Math.PI / 2);
      const ghost = new THREE.Mesh(
        geom,
        new THREE.MeshBasicMaterial({ color: '#36b37e', transparent: true, opacity: 0.34 }),
      );
      ghost.position.y = gy + 0.35;
      this.previewGroup.add(ghost);
      return;
    }

    // 2) Box house drag preview (uses shared constrainBoxFootprint so preview === committed geometry 100%)
    if (t === 'box' && this.dragStartWorld && this.isActivelyDrawing) {
      const boxConstraint = constrainBoxFootprint(this.dragStartWorld, cursorWorld);
      if (boxConstraint.valid) {
        const w = boxConstraint.width;
        const d = boxConstraint.depth;
        const cx = (boxConstraint.minX + boxConstraint.maxX) / 2;
        const cz = (boxConstraint.minZ + boxConstraint.maxZ) / 2;
        const gy = this.terrain.getHeight(cx, cz);
        const isClamped = boxConstraint.clampedMin || boxConstraint.clampedAspect;
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(w, FLOOR_H + 0.3, d),
          new THREE.MeshBasicMaterial({
            color: isClamped ? '#efb94c' : '#f5d07a',
            transparent: true,
            opacity: 0.4,
          }),
        );
        box.position.set(cx, gy + (FLOOR_H + 0.3) / 2, cz);
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(w, FLOOR_H + 0.3, d)),
          new THREE.LineBasicMaterial({ color: isClamped ? '#b96a1c' : '#8a1f2d' }),
        );
        edges.position.copy(box.position);
        this.previewGroup.add(box, edges);
      }
      return;
    }

    // 3) Rect city wall preview
    if (t === 'cw_rect' && this.dragStartWorld && this.isActivelyDrawing) {
      const minX = snapCoord(Math.min(this.dragStartWorld.x, cursorWorld.x));
      const maxX = snapCoord(Math.max(this.dragStartWorld.x, cursorWorld.x));
      const minZ = snapCoord(Math.min(this.dragStartWorld.z, cursorWorld.z));
      const maxZ = snapCoord(Math.max(this.dragStartWorld.z, cursorWorld.z));
      const spec = CITY_WALL_SPECS[this.toolState.cityWallMaterial];
      const edges: Array<[number, number, number, number]> = [
        [minX, minZ, maxX, minZ],
        [maxX, minZ, maxX, maxZ],
        [maxX, maxZ, minX, maxZ],
        [minX, maxZ, minX, minZ],
      ];
      const mat = new THREE.MeshBasicMaterial({ color: '#d4a64a', transparent: true, opacity: 0.45 });
      for (const [ax, az, bx, bz] of edges) {
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1) continue;
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        const gy = this.terrain.getHeight(mx, mz);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len, spec.height, spec.thickness), mat);
        seg.position.set(mx, gy + spec.height / 2, mz);
        seg.rotation.y = -Math.atan2(bz - az, bx - ax);
        this.previewGroup.add(seg);
      }
      return;
    }

    // 4) Polyline house wall or city wall preview
    if ((t === 'polyline' || t === 'cw_polyline') && this.polylineDraftPoints.length > 0) {
      const pts = [...this.polylineDraftPoints, { x: snapCoord(cursorWorld.x), z: snapCoord(cursorWorld.z) }];
      const h = t === 'cw_polyline' ? CITY_WALL_SPECS[this.toolState.cityWallMaterial].height : 2.0;
      const thick = t === 'cw_polyline' ? CITY_WALL_SPECS[this.toolState.cityWallMaterial].thickness : 0.32;
      const mat = new THREE.MeshBasicMaterial({ color: '#e8b954', transparent: true, opacity: 0.48 });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.2) continue;
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        const gy = this.terrain.getHeight(mx, mz);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(len, h, thick), mat);
        wall.position.set(mx, gy + h / 2, mz);
        wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        this.previewGroup.add(wall);
      }
      return;
    }

    // 5) Freehand Path preview
    if ((t === 'path_flagstone' || t === 'path_dirt') && this.pathDraftPoints.length >= 2) {
      const pts3 = this.pathDraftPoints.map(
        (p) => new THREE.Vector3(p.x, this.terrain.getHeight(p.x, p.z) + 0.16, p.z),
      );
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts3),
        new THREE.LineBasicMaterial({ color: t === 'path_flagstone' ? '#fff4d2' : '#d6a460' }),
      );
      this.previewGroup.add(line);
      return;
    }

    // 6) Avenue trees preview
    if (t === 'tree_avenue' && this.dragStartWorld && this.isActivelyDrawing) {
      const a = this.dragStartWorld;
      const b = cursorWorld;
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(a.x, this.terrain.getHeight(a.x, a.z) + 0.25, a.z),
          new THREE.Vector3(b.x, this.terrain.getHeight(b.x, b.z) + 0.25, b.z),
        ]),
        new THREE.LineBasicMaterial({ color: '#45a866' }),
      );
      this.previewGroup.add(line);
      return;
    }

    // 7) Prop placement ghost preview (scaled by propPresetScale)
    if (t.startsWith('prop_') && t !== 'prop_erase') {
      const kind = t.replace('prop_', '') as DecorPropKind;
      const origin = this.isActivelyDrawing && this.dragStartWorld ? this.dragStartWorld : cursorWorld;
      const rot =
        this.isActivelyDrawing && this.dragStartWorld
          ? -Math.atan2(cursorWorld.z - this.dragStartWorld.z, cursorWorld.x - this.dragStartWorld.x)
          : 0;
      const presetScale = Math.max(0.5, Math.min(2.0, this.toolState.propPresetScale ?? 1.0));
      const ghostProp = this.props3D.createCompositeProp(kind);
      const gy =
        kind === 'bridge'
          ? Math.max(-0.28, this.terrain.getHeight(origin.x, origin.z))
          : this.terrain.getHeight(origin.x, origin.z);
      ghostProp.position.set(origin.x, gy, origin.z);
      ghostProp.rotation.y = rot;
      ghostProp.scale.setScalar(presetScale);
      this.previewGroup.add(ghostProp);
      return;
    }

    // 7b) Single tree placement ghost preview (scaled by treePresetScale)
    if (t === 'tree_single') {
      const sp = this.toolState.treeBrush.species;
      const presetScale = Math.max(0.5, Math.min(2.0, this.toolState.treePresetScale ?? 1.0));
      const gy = this.terrain.getHeight(cursorWorld.x, cursorWorld.z);
      const geoms = this.treeGeoms[sp];
      const ghostMat = new THREE.MeshBasicMaterial({
        color: '#5ec97e',
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      });
      const trunkMat = new THREE.MeshBasicMaterial({
        color: '#8c6239',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      });
      const treeGhost = new THREE.Group();
      treeGhost.add(
        new THREE.Mesh(geoms.trunk, trunkMat),
        new THREE.Mesh(geoms.canopyA, ghostMat),
        new THREE.Mesh(geoms.canopyB, ghostMat),
      );
      treeGhost.position.set(cursorWorld.x, gy - 0.04, cursorWorld.z);
      treeGhost.scale.setScalar(presetScale);
      this.previewGroup.add(treeGhost);
      return;
    }

    // 8) Brush ring preview (terrain sculpt, tree brush/erase, city gate snap)
    if (
      t === 'terrain_raise' ||
      t === 'terrain_flatten' ||
      t === 'terrain_river' ||
      t === 'tree_brush' ||
      t === 'tree_erase'
    ) {
      const radius =
        t.startsWith('terrain_') ? this.toolState.terrainBrush.radius : this.toolState.treeBrush.radius;
      const color =
        t === 'terrain_river'
          ? '#3aa0c8'
          : t === 'terrain_raise'
            ? '#e2a84b'
            : t === 'terrain_flatten'
              ? '#c9be9a'
              : t === 'tree_erase'
                ? '#c94338'
                : '#45a866';
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.2, radius - 0.35), radius, 36),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cursorWorld.x, this.terrain.getHeight(cursorWorld.x, cursorWorld.z) + 0.14, cursorWorld.z);
      this.previewGroup.add(ring);
      return;
    }

    if (t === 'cw_gate') {
      const cand = projectGateOntoCityWalls(
        cursorWorld,
        this.latestCityWalls,
        this.latestCityGates,
        5.5,
        DEFAULT_GATE_WIDTH,
        this.toolState.movingGateId ?? undefined,
      );
      if (cand) {
        const gy = this.terrain.getHeight(cand.x, cand.z);
        const marker = new THREE.Mesh(
          new THREE.BoxGeometry(DEFAULT_GATE_WIDTH, 5.2, 4.2),
          new THREE.MeshBasicMaterial({
            color: cand.valid ? '#45b870' : '#d64545',
            transparent: true,
            opacity: 0.45,
          }),
        );
        marker.position.set(cand.x, gy + 2.6, cand.z);
        marker.rotation.y = -cand.angle;
        this.previewGroup.add(marker);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Pointer / Touch Event Handlers (Tiny Glade Tactile Feel)
  // -------------------------------------------------------------------------

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebglContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.handleResize();
    this.callbacks.onWebglContextRestored?.();
  };

  private boundViewportResize = (): void => {
    this.scheduleResizeSync();
  };

  private scheduleResizeSync(): void {
    if (this.disposed) return;
    if (this.resizeRafId) {
      cancelAnimationFrame(this.resizeRafId);
    }
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      this.handleResize();
    });
  }

  private flushOrbitControlsMomentum(): void {
    const savedPosX = this.camera.position.x;
    const savedPosY = this.camera.position.y;
    const savedPosZ = this.camera.position.z;
    const savedTarX = this.controls.target.x;
    const savedTarY = this.controls.target.y;
    const savedTarZ = this.controls.target.z;
    const prevDamp = this.controls.enableDamping;
    this.isFlushingOrbitMomentum = true;
    try {
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = prevDamp;
      this.camera.position.set(savedPosX, savedPosY, savedPosZ);
      this.controls.target.set(savedTarX, savedTarY, savedTarZ);
      this.camera.lookAt(this.controls.target);
    } finally {
      this.isFlushingOrbitMomentum = false;
    }
  }

  private cancelPendingTouchBrush(): void {
    if (this.pendingTouchBrush !== null) {
      window.clearTimeout(this.pendingTouchBrush.timerId);
      this.pendingTouchBrush = null;
    }
  }

  private commitPendingTouchBrush(): void {
    const pending = this.pendingTouchBrush;
    if (!pending) return;
    window.clearTimeout(pending.timerId);
    this.pendingTouchBrush = null;
    if (this.touchTwoFinger.isMultiTouchBlockingSingleFinger() || this.activePointers.size >= 2) {
      return;
    }
    this.startInstantBrushAt(pending.clientX, pending.clientY, pending.worldPt);
  }

  private startInstantBrushAt(clientX: number, clientY: number, worldPt: Point2D): void {
    const tool = this.toolState.tool;
    if (tool === 'paint_wall' || tool === 'paint_roof') {
      this.isActivelyDrawing = true;
      const hit = this.raycastRoomOrGate(clientX, clientY);
      if (hit.roomId) {
        this.callbacks.onPaintRoom?.(hit.roomId, tool === 'paint_wall' ? 'wall' : 'roof');
      }
      return;
    }
    if (tool === 'terrain_raise' || tool === 'terrain_flatten' || tool === 'terrain_river') {
      this.isActivelyDrawing = true;
      this.didBrushFirstStamp = true;
      this.lastStampTime = performance.now();
      this.emitTerrainStamp(worldPt, true);
      this.renderGhostPreview(worldPt);
      return;
    }
    if (tool === 'tree_brush') {
      this.isActivelyDrawing = true;
      this.lastStampTime = performance.now();
      this.callbacks.onPlantBrushStroke?.(worldPt);
      this.renderGhostPreview(worldPt);
      return;
    }
    if (tool === 'tree_erase') {
      this.isActivelyDrawing = true;
      this.lastStampTime = performance.now();
      this.callbacks.onEraseTrees?.(worldPt, this.toolState.treeBrush.radius);
      this.renderGhostPreview(worldPt);
    }
  }

  private cancelSingleFingerForMultiTouch(): void {
    this.cancelPendingTouchBrush();
    this.cancelLongPress();
    if (this.pendingDirectDrag?.active) {
      this.callbacks.onDragNudgeEntity?.(this.pendingDirectDrag.entity, 0, 0, 'end');
    }
    this.pendingDirectDrag = null;
    this.isActivelyDrawing = false;
    this.didBrushFirstStamp = false;
    this.dragStartWorld = null;
    this.lastDragWorld = null;
    this.draggingRoomModel = null;
    this.draggingRoomOrigin = null;
    this.draggingRoomOffset = { x: 0, z: 0 };
    this.pathDraftPoints = [];
    this.primaryPointerId = null;
    this.pointerDownScreen = null;
    this.clearGroup(this.previewGroup);
  }

  private applyTwoFingerOrbitDelta(dTheta: number, dPhi: number): void {
    this._twoFingerOffset.copy(this.camera.position).sub(this.controls.target);
    this._twoFingerSpherical.setFromVector3(this._twoFingerOffset);
    const next = applySphericalOrbitStep(this._twoFingerSpherical, dTheta, dPhi, {
      minPolarAngle: this.controls.minPolarAngle,
      maxPolarAngle: this.controls.maxPolarAngle,
      minDistance: this.controls.minDistance,
      maxDistance: this.controls.maxDistance,
    });
    this._twoFingerSpherical.set(next.radius, next.phi, next.theta);
    this._twoFingerSpherical.makeSafe();
    this._twoFingerOffset.setFromSpherical(this._twoFingerSpherical);
    this.camera.position.copy(this.controls.target).add(this._twoFingerOffset);
    this.camera.lookAt(this.controls.target);
    if (next.appliedRotate > 0.0005) {
      this.callbacks.onCameraGesture?.({
        zoomDelta: 0,
        rotateDelta: next.appliedRotate,
        source: 'anchor_orbit',
      });
    }
    this.emitCameraViewportChangeFn?.(false);
  }

  private raycastZoomAnchor(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this._zoomNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._zoomRaycaster.setFromCamera(this._zoomNdc, this.camera);
    // Intersect horizontal plane at current orbit target height (zero vertical bobbing during zoom)
    this._zoomRayPlane.constant = -this.controls.target.y;
    const hit = this._zoomRaycaster.ray.intersectPlane(this._zoomRayPlane, this._zoomAnchorVec);
    if (!hit) return null;
    // Reject rays pointing away/behind camera
    if (this._zoomRaycaster.ray.direction.y > -0.025) return null;
    return { x: hit.x, z: hit.z };
  }

  private applyTwoFingerPan(panDx: number, panDy: number): void {
    this._twoFingerOffset.copy(this.camera.position).sub(this.controls.target);
    const currentRadius = this._twoFingerOffset.length();
    if (currentRadius < 1e-4) return;

    const baseRadius = this.zoomGoal?.radius ?? currentRadius;
    const baseTx = this.zoomGoal?.targetX ?? this.controls.target.x;
    const baseTz = this.zoomGoal?.targetZ ?? this.controls.target.z;

    this.camera.updateMatrix();
    this._twoFingerCamRight.setFromMatrixColumn(this.camera.matrix, 0);
    const cosPolarAngle = this._twoFingerOffset.y / currentRadius;
    const nextTarget = computeGroundPlanePanTarget({
      baseTargetX: baseTx,
      baseTargetZ: baseTz,
      panDx,
      panDy,
      radius: baseRadius,
      fovDeg: this.camera.fov,
      clientHeight: Math.max(this.renderer.domElement.clientHeight, 1),
      camRightX: this._twoFingerCamRight.x,
      camRightZ: this._twoFingerCamRight.z,
      cosPolarAngle,
      worldHalf: WORLD_HALF,
    });

    this.zoomGoal = {
      radius: baseRadius,
      targetX: nextTarget.targetX,
      targetZ: nextTarget.targetZ,
      lambda: 26,
      source: 'two_finger_pan',
    };
  }

  private applyTwoFingerPinchZoom(
    dollyScale: number,
    midpointX: number | null,
    midpointY: number | null,
  ): void {
    this._twoFingerOffset.copy(this.camera.position).sub(this.controls.target);
    const currentRadius = this._twoFingerOffset.length();
    if (currentRadius < 1e-4) return;

    const baseRadius = this.zoomGoal?.radius ?? currentRadius;
    const baseTx = this.zoomGoal?.targetX ?? this.controls.target.x;
    const baseTz = this.zoomGoal?.targetZ ?? this.controls.target.z;

    const nextRadius = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, baseRadius / dollyScale),
    );

    const anchor =
      midpointX !== null && midpointY !== null
        ? this.raycastZoomAnchor(midpointX, midpointY)
        : null;

    const anchored = computeAnchoredZoomGoal({
      baseRadius,
      nextRadius,
      targetX: baseTx,
      targetZ: baseTz,
      anchorX: anchor ? anchor.x : null,
      anchorZ: anchor ? anchor.z : null,
      minDistance: this.controls.minDistance,
      maxDistance: this.controls.maxDistance,
      worldHalf: WORLD_HALF,
    });

    this.zoomGoal = {
      radius: anchored.radius,
      targetX: anchored.targetX,
      targetZ: anchored.targetZ,
      lambda: 24,
      source: 'pinch_zoom',
    };
  }

  private releaseTouchCaptures(pointerIds: number[]): void {
    const dom = this.renderer.domElement;
    for (const id of pointerIds) {
      try {
        if (dom.hasPointerCapture(id)) {
          dom.releasePointerCapture(id);
        }
      } catch {
        // Ignore synthetic/detached pointer capture release errors
      }
    }
  }

  private resetTwoFingerTouchState(): void {
    const trackedIds = this.touchTwoFinger.getTrackedPointerIds();
    this.anchorOrbitDamper.clear();
    this.zoomGoal = null;
    this.cancelSingleFingerForMultiTouch();
    this.releaseTouchCaptures(trackedIds);
    this.touchTwoFinger.resetAll();
    this.activePointers.clear();
    this.suppressPointerUpIds.clear();

    // If OrbitControls was still tracking finger 1 before background/blur, cleanly cancel it
    const orbitPtrId = this.firstTouchPointerPassedToOrbit;
    this.firstTouchPointerPassedToOrbit = null;
    if (orbitPtrId !== null) {
      try {
        this.isSynthesizingOrbitCancel = true;
        this.renderer.domElement.dispatchEvent(
          new PointerEvent('pointercancel', {
            pointerId: orbitPtrId,
            pointerType: 'touch',
            bubbles: false,
          }),
        );
      } catch {
        // Fallback if synthetic PointerEvent is unavailable
      } finally {
        this.isSynthesizingOrbitCancel = false;
      }
    }

    this.flushOrbitControlsMomentum();
    this.controls.enabled = true;
    this.updateOrbitControlPermissions();
    this.emitCameraViewportChangeFn?.(true);
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.resetTwoFingerTouchState();
    }
  };

  private handleWindowBlur = (): void => {
    this.resetTwoFingerTouchState();
  };

  private handleLostPointerCapture = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    if (this.touchTwoFinger.hasPointer(e.pointerId) && this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      this.handleTouchCaptureCancel(e);
    }
  };

  private handleTouchCaptureDown = (e: PointerEvent): void => {
    if (this.isSynthesizingOrbitCancel) return;
    if (e.pointerType !== 'touch') return;
    // Only fingers landing directly on the 3D canvas participate (UI overlays never trigger this)
    if (e.target !== this.renderer.domElement) return;

    const res = this.touchTwoFinger.onPointerDown(e.pointerId, e.clientX, e.clientY, performance.now());

    if (res.enteredTwoFinger) {
      // Mark all currently tracked touch pointers so their eventual pointerup never triggers tap/build
      for (const id of this.touchTwoFinger.getTrackedPointerIds()) {
        this.suppressPointerUpIds.add(id);
      }
      // Prevent OrbitControls & bubble handlers from seeing the 2nd pointer
      e.stopImmediatePropagation();
      e.preventDefault();

      this.camGoalPos = null;
      this.camGoalTarget = null;
      this.cancelSingleFingerForMultiTouch();
      this.anchorOrbitDamper.clear();
      this.flushOrbitControlsMomentum();
      this.controls.enabled = false;

      // Capture both fingers on the 3D canvas for stable tracking
      const dom = this.renderer.domElement;
      for (const id of this.touchTwoFinger.getTrackedPointerIds()) {
        try {
          dom.setPointerCapture(id);
        } catch {
          // Ignore environments without pointer capture
        }
      }
      return;
    }

    if (this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      // 3rd+ finger or finger added while waiting for previous multi-touch to clear
      this.suppressPointerUpIds.add(e.pointerId);
      this.anchorOrbitDamper.clear();
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }

    // 1st touch finger on 3D canvas: track for OrbitControls cleanup if a 2nd finger later joins
    this.firstTouchPointerPassedToOrbit = e.pointerId;
  };

  private handleTouchCaptureMove = (e: PointerEvent): void => {
    if (this.isSynthesizingOrbitCancel) return;
    if (e.pointerType !== 'touch') return;
    if (!this.touchTwoFinger.hasPointer(e.pointerId)) return;

    const bounds = this.renderer.domElement.getBoundingClientRect();
    const nowMs = performance.now();

    // Still in normal single-finger mode: just keep pointer coordinates synced in case finger 2 joins
    if (!this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      this.touchTwoFinger.onPointerMove(e.pointerId, e.clientX, e.clientY, bounds, nowMs);
      return;
    }

    // Active 2-finger mode (or exited_wait_clear): block OrbitControls & single-finger tools
    e.stopImmediatePropagation();
    const delta = this.touchTwoFinger.onPointerMove(e.pointerId, e.clientX, e.clientY, bounds, nowMs);

    if (delta.exited) {
      // Pointer slid out of 3D canvas bounds -> zero inertia and exit cleanly
      this.anchorOrbitDamper.clear();
      this.zoomGoal = null;
      this.emitCameraViewportChangeFn?.(true);
      return;
    }

    if (delta.mode === 'anchor_orbit') {
      this.zoomGoal = null;
      if (delta.dTheta !== 0 || delta.dPhi !== 0) {
        this.anchorOrbitDamper.addDelta(delta.dTheta, delta.dPhi);
      }
    } else if (delta.mode === 'two_finger_pan') {
      this.anchorOrbitDamper.clear();
      if (delta.panDx !== 0 || delta.panDy !== 0) {
        this.applyTwoFingerPan(delta.panDx, delta.panDy);
      }
    } else if (delta.mode === 'pinch_zoom') {
      this.anchorOrbitDamper.clear();
      if (delta.dollyScale !== 1) {
        this.applyTwoFingerPinchZoom(delta.dollyScale, delta.midpointX, delta.midpointY);
      }
    }
  };

  private handleTouchEndCommon(e: PointerEvent, isCancel: boolean): void {
    if (this.isSynthesizingOrbitCancel) return;
    if (e.pointerType !== 'touch') return;
    if (!this.touchTwoFinger.hasPointer(e.pointerId)) return;

    const wasBlocking = this.touchTwoFinger.isMultiTouchBlockingSingleFinger();
    const res = this.touchTwoFinger.onPointerUpOrCancel(e.pointerId);
    this.activePointers.delete(e.pointerId);

    this.releaseTouchCaptures([e.pointerId]);

    if (isCancel) {
      this.anchorOrbitDamper.clear();
      this.zoomGoal = null;
    } else if (res.exitedTwoFinger) {
      this.anchorOrbitDamper.clampReleaseTail();
      this.emitCameraViewportChangeFn?.(true);
    }

    if (wasBlocking) {
      const wasFirstOrbitPointer = e.pointerId === this.firstTouchPointerPassedToOrbit;
      if (wasFirstOrbitPointer) {
        // Let OrbitControls' own document pointerup/pointercancel remove this pointer cleanly
        this.firstTouchPointerPassedToOrbit = null;
      } else {
        // OrbitControls never saw finger 2+, so block propagation cleanly
        e.stopImmediatePropagation();
        this.suppressPointerUpIds.delete(e.pointerId);
      }

      if (res.allCleared) {
        queueMicrotask(() => {
          if (this.disposed) return;
          if (!this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
            this.flushOrbitControlsMomentum();
            this.controls.enabled = true;
            this.updateOrbitControlPermissions();
            this.suppressPointerUpIds.clear();
          }
        });
      }
      return;
    }

    // Normal single-finger end
    if (e.pointerId === this.firstTouchPointerPassedToOrbit) {
      this.firstTouchPointerPassedToOrbit = null;
    }
  }

  private handleTouchCaptureUp = (e: PointerEvent): void => {
    this.handleTouchEndCommon(e, false);
  };

  private handleTouchCaptureCancel = (e: PointerEvent): void => {
    this.handleTouchEndCommon(e, true);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.isSynthesizingOrbitCancel) return;
    if (e.pointerType === 'touch' && this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      return;
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch safety fallback (non-touch or unexpected multi-pointer)
    if (this.activePointers.size >= 2) {
      this.cancelSingleFingerForMultiTouch();
      this.controls.enableRotate = true;
      return;
    }

    // Right/middle mouse button -> always camera orbit/pan
    if (e.pointerType === 'mouse' && e.button !== 0) {
      this.controls.enableRotate = true;
      return;
    }

    this.primaryPointerId = e.pointerId;
    this.pointerDownScreen = { x: e.clientX, y: e.clientY };
    const tool = this.toolState.tool;

    // Select mode:
    // - Dragging directly on an ALREADY-SELECTED entity -> live direct drag micro-move (zero conflict!)
    // - Holding >= 360ms on any building -> existing long-press building relocation (Step 3 tutorial)
    if (tool === 'select') {
      const hit = this.raycastRoomOrGate(e.clientX, e.clientY, e.pointerType === 'touch');
      const groundPt = this.raycastGround(e.clientX, e.clientY);

      if (
        groundPt &&
        hit.entity &&
        this.selectedEntity &&
        hit.entity.kind === this.selectedEntity.kind &&
        hit.entity.id === this.selectedEntity.id
      ) {
        this.pendingDirectDrag = {
          entity: this.selectedEntity,
          lastWorld: groundPt,
          active: false,
        };
      } else {
        this.pendingDirectDrag = null;
      }

      if (hit.roomId && groundPt) {
        const model = this.latestModels.find((m) => m.topology.roomId === hit.roomId) ?? null;
        if (model) {
          this.startLongPressHold(model, groundPt, e.clientX, e.clientY);
        }
      }
      return;
    }

    if (tool === 'pan') return;

    const worldPt = this.raycastGround(e.clientX, e.clientY);
    if (!worldPt) return;

    // Instant tap/brush tools: for touch input, defer first mutation by 85ms (or >6px move)
    // so landing finger 1 as an anchor for two-finger rotation never accidentally paints/stamps!
    if (
      tool === 'paint_wall' ||
      tool === 'paint_roof' ||
      tool === 'terrain_raise' ||
      tool === 'terrain_flatten' ||
      tool === 'terrain_river' ||
      tool === 'tree_brush' ||
      tool === 'tree_erase'
    ) {
      if (e.pointerType === 'touch') {
        this.cancelPendingTouchBrush();
        const timerId = window.setTimeout(() => {
          this.commitPendingTouchBrush();
        }, 85);
        this.pendingTouchBrush = {
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
          worldPt,
          timerId,
        };
      } else {
        this.startInstantBrushAt(e.clientX, e.clientY, worldPt);
      }
      return;
    }

    if (tool === 'box' || tool === 'cw_rect' || tool === 'tree_avenue' || (tool.startsWith('prop_') && tool !== 'prop_erase')) {
      this.isActivelyDrawing = true;
      this.dragStartWorld = worldPt;
      this.lastDragWorld = worldPt;
      this.renderGhostPreview(worldPt);
      return;
    }

    if (tool === 'path_flagstone' || tool === 'path_dirt') {
      this.isActivelyDrawing = true;
      this.pathDraftPoints = [worldPt];
      this.renderGhostPreview(worldPt);
      return;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      return;
    }
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.activePointers.size >= 2) return;

    // If a deferred touch brush started moving meaningfully as a single finger, commit immediately
    if (this.pendingTouchBrush && e.pointerId === this.pendingTouchBrush.pointerId) {
      const moved = Math.hypot(
        e.clientX - this.pendingTouchBrush.clientX,
        e.clientY - this.pendingTouchBrush.clientY,
      );
      if (moved > 6) {
        this.commitPendingTouchBrush();
      }
    }

    // Cancel long-press if user moved finger before 360ms (they intended to rotate camera)
    if (this.longPressTimer !== null && this.pointerDownScreen) {
      const moved = Math.hypot(e.clientX - this.pointerDownScreen.x, e.clientY - this.pointerDownScreen.y);
      if (moved > 8) {
        this.cancelLongPress();
      }
    }

    const worldPt = this.raycastGround(e.clientX, e.clientY);

    // Direct drag micro-move on an already-selected entity
    if (
      this.pendingDirectDrag &&
      e.pointerId === this.primaryPointerId &&
      worldPt &&
      !this.draggingRoomModel
    ) {
      const moved = this.pointerDownScreen
        ? Math.hypot(e.clientX - this.pointerDownScreen.x, e.clientY - this.pointerDownScreen.y)
        : 0;
      if (!this.pendingDirectDrag.active && moved > 6) {
        this.cancelLongPress();
        this.pendingDirectDrag.active = true;
        this.controls.enableRotate = false;
        this.callbacks.onDragNudgeEntity?.(this.pendingDirectDrag.entity, 0, 0, 'start');
      }
      if (this.pendingDirectDrag.active) {
        const dx = worldPt.x - this.pendingDirectDrag.lastWorld.x;
        const dz = worldPt.z - this.pendingDirectDrag.lastWorld.z;
        const step =
          this.pendingDirectDrag.entity.kind === 'building' ||
          this.pendingDirectDrag.entity.kind === 'terrain_stamp'
            ? 0.25
            : 0.1;
        const qx = Math.trunc(dx / step) * step;
        const qz = Math.trunc(dz / step) * step;
        if (Math.abs(qx) >= step * 0.5 || Math.abs(qz) >= step * 0.5) {
          this.pendingDirectDrag.lastWorld = {
            x: this.pendingDirectDrag.lastWorld.x + qx,
            z: this.pendingDirectDrag.lastWorld.z + qz,
          };
          this.callbacks.onDragNudgeEntity?.(this.pendingDirectDrag.entity, qx, qz, 'move');
        }
        return;
      }
    }

    // Active long-press building move
    if (this.draggingRoomModel && this.draggingRoomOrigin && worldPt) {
      this.draggingRoomOffset = {
        x: snapCoord(worldPt.x - this.draggingRoomOrigin.x),
        z: snapCoord(worldPt.z - this.draggingRoomOrigin.z),
      };
      this.renderGhostPreview(worldPt);
      return;
    }

    const tool = this.toolState.tool;
    if (this.isActivelyDrawing && e.pointerId === this.primaryPointerId) {
      if (tool === 'paint_wall' || tool === 'paint_roof') {
        const hit = this.raycastRoomOrGate(e.clientX, e.clientY);
        if (hit.roomId) {
          this.callbacks.onPaintRoom?.(hit.roomId, tool === 'paint_wall' ? 'wall' : 'roof');
        }
        return;
      }

      if (!worldPt) return;

      if (tool === 'path_flagstone' || tool === 'path_dirt') {
        const last = this.pathDraftPoints[this.pathDraftPoints.length - 1];
        if (!last || Math.hypot(worldPt.x - last.x, worldPt.z - last.z) >= 0.75) {
          this.pathDraftPoints.push(worldPt);
        }
        this.renderGhostPreview(worldPt);
        return;
      }

      const now = performance.now();
      if (tool === 'terrain_raise' || tool === 'terrain_flatten' || tool === 'terrain_river') {
        if (now - this.lastStampTime >= 70) {
          this.lastStampTime = now;
          this.emitTerrainStamp(worldPt, !this.didBrushFirstStamp);
          this.didBrushFirstStamp = true;
        }
        this.renderGhostPreview(worldPt);
        return;
      }

      if (tool === 'tree_brush') {
        if (now - this.lastStampTime >= 110) {
          this.lastStampTime = now;
          this.callbacks.onPlantBrushStroke?.(worldPt);
        }
        this.renderGhostPreview(worldPt);
        return;
      }

      if (tool === 'tree_erase') {
        if (now - this.lastStampTime >= 90) {
          this.lastStampTime = now;
          this.callbacks.onEraseTrees?.(worldPt, this.toolState.treeBrush.radius);
        }
        this.renderGhostPreview(worldPt);
        return;
      }

      this.lastDragWorld = worldPt;
      this.renderGhostPreview(worldPt);
      return;
    }

    // Hover preview for desktop mouse
    if (e.pointerType === 'mouse' && worldPt && tool !== 'select' && tool !== 'pan') {
      this.renderGhostPreview(worldPt);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isSynthesizingOrbitCancel) return;
    this.activePointers.delete(e.pointerId);
    this.cancelLongPress();

    // Never fire click/select/build for a pointer that participated in a 2-finger gesture
    if (this.suppressPointerUpIds.delete(e.pointerId)) {
      this.cancelPendingTouchBrush();
      return;
    }
    if (e.pointerType === 'touch' && this.touchTwoFinger.isMultiTouchBlockingSingleFinger()) {
      this.cancelPendingTouchBrush();
      return;
    }

    // If a clean single-finger quick tap lifted before the 85ms brush grace timer elapsed, commit now
    if (this.pendingTouchBrush && e.pointerId === this.pendingTouchBrush.pointerId) {
      this.commitPendingTouchBrush();
    }

    if (this.primaryPointerId !== null && e.pointerId !== this.primaryPointerId) return;
    const downScreen = this.pointerDownScreen;
    this.primaryPointerId = null;
    this.pointerDownScreen = null;

    // Finish direct drag micro-move on selected entity
    if (this.pendingDirectDrag) {
      const drag = this.pendingDirectDrag;
      this.pendingDirectDrag = null;
      if (drag.active) {
        this.updateOrbitControlPermissions();
        this.callbacks.onDragNudgeEntity?.(drag.entity, 0, 0, 'end');
        return;
      }
    }

    // Finish long-press building move
    if (this.draggingRoomModel) {
      const movedRoom = this.draggingRoomModel;
      const off = this.draggingRoomOffset;
      this.draggingRoomModel = null;
      this.draggingRoomOrigin = null;
      this.draggingRoomOffset = { x: 0, z: 0 };
      this.updateOrbitControlPermissions();
      this.clearGroup(this.previewGroup);
      if (Math.abs(off.x) >= 0.5 || Math.abs(off.z) >= 0.5) {
        this.callbacks.onMoveRoom?.(movedRoom.topology.roomId, off.x, off.z);
      }
      return;
    }

    const tool = this.toolState.tool;
    const movedPx = downScreen ? Math.hypot(e.clientX - downScreen.x, e.clientY - downScreen.y) : 999;
    const worldPt = this.raycastGround(e.clientX, e.clientY);

    if (this.isActivelyDrawing) {
      this.isActivelyDrawing = false;
      this.didBrushFirstStamp = false;

      if (tool === 'box' && this.dragStartWorld && worldPt) {
        const constrained = constrainBoxFootprint(this.dragStartWorld, worldPt);
        if (constrained.valid) {
          this.callbacks.onCommitBox?.(constrained.p1, constrained.p2);
        } else if (movedPx < 10) {
          // Tap to drop a cozy default 4x3.5m cottage right where you tapped!
          this.callbacks.onCommitBox?.(
            { x: worldPt.x - 2, z: worldPt.z - 1.75 },
            { x: worldPt.x + 2, z: worldPt.z + 1.75 },
          );
        }
      } else if (tool === 'cw_rect' && this.dragStartWorld && worldPt) {
        this.callbacks.onCommitCityWallRect?.(this.dragStartWorld, worldPt);
      } else if (tool === 'tree_avenue' && this.dragStartWorld && worldPt) {
        if (Math.hypot(worldPt.x - this.dragStartWorld.x, worldPt.z - this.dragStartWorld.z) >= 2) {
          this.callbacks.onPlantAvenue?.(this.dragStartWorld, worldPt);
        }
      } else if ((tool === 'path_flagstone' || tool === 'path_dirt') && this.pathDraftPoints.length >= 2) {
        const simplified = simplifyPathPoints(this.pathDraftPoints);
        if (simplified.length >= 2) {
          this.callbacks.onCommitPath?.(simplified, tool === 'path_flagstone' ? 'flagstone' : 'dirt');
        }
        this.pathDraftPoints = [];
      } else if (tool.startsWith('prop_') && tool !== 'prop_erase' && this.dragStartWorld && worldPt) {
        const kind = tool.replace('prop_', '') as DecorPropKind;
        const dragDist = Math.hypot(worldPt.x - this.dragStartWorld.x, worldPt.z - this.dragStartWorld.z);
        const rot =
          dragDist >= 0.8
            ? -Math.atan2(worldPt.z - this.dragStartWorld.z, worldPt.x - this.dragStartWorld.x)
            : 0;
        this.callbacks.onPlaceProp?.(kind, this.dragStartWorld, rot);
      }

      this.dragStartWorld = null;
      this.lastDragWorld = null;
      this.clearGroup(this.previewGroup);
      return;
    }

    // Tap-only tools (slightly more movement forgiveness on touch screens)
    const tapMoveMax = e.pointerType === 'touch' ? 15 : 10;
    if (movedPx > tapMoveMax) return;

    if (tool === 'select') {
      const hit = this.raycastRoomOrGate(e.clientX, e.clientY, e.pointerType === 'touch');
      if (hit.entity) {
        this.callbacks.onSelectEntity?.(hit.entity);
        if (hit.entity.kind === 'city_gate') {
          this.callbacks.onSelectRoom(null);
          this.callbacks.onSelectGate?.(hit.entity.id);
        } else if (hit.entity.kind === 'building') {
          this.callbacks.onSelectGate?.(null);
          this.callbacks.onSelectRoom(hit.entity.id);
        } else {
          this.callbacks.onSelectRoom(null);
          this.callbacks.onSelectGate?.(null);
        }
        return;
      }
      this.callbacks.onSelectEntity?.(null);
      this.callbacks.onSelectRoom(null);
      this.callbacks.onSelectGate?.(null);
      return;
    }

    if (!worldPt) return;

    if (tool === 'tree_single') {
      this.callbacks.onPlantSingleTree?.(worldPt);
      return;
    }

    if (tool === 'polyline') {
      const snap = findMagneticSnap(worldPt, this.latestWalls, this.polylineDraftPoints);
      const pt = snap.point;
      if (this.polylineDraftPoints.length > 0) {
        const prev = this.polylineDraftPoints[this.polylineDraftPoints.length - 1];
        if (Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 0.45) {
          this.callbacks.onCommitPolylineSegment?.(prev, pt);
          const first = this.polylineDraftPoints[0];
          if (this.polylineDraftPoints.length >= 2 && Math.hypot(pt.x - first.x, pt.z - first.z) < 0.6) {
            this.polylineDraftPoints = [];
            this.clearGroup(this.previewGroup);
            this.callbacks.onDraftChange?.({ active: false, kind: null, count: 0 });
            return;
          }
          this.polylineDraftPoints.push(pt);
        }
      } else {
        this.polylineDraftPoints = [pt];
      }
      this.callbacks.onDraftChange?.({ active: true, kind: 'polyline', count: this.polylineDraftPoints.length });
      this.renderGhostPreview(pt);
      return;
    }

    if (tool === 'cw_polyline') {
      const pt = { x: snapCoord(worldPt.x), z: snapCoord(worldPt.z) };
      if (this.polylineDraftPoints.length >= 3) {
        const first = this.polylineDraftPoints[0];
        if (Math.hypot(pt.x - first.x, pt.z - first.z) < 1.8) {
          this.polylineDraftPoints.push(first);
          this.commitActivePolyline();
          return;
        }
      }
      const last = this.polylineDraftPoints[this.polylineDraftPoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.z - last.z) >= 2.0) {
        this.polylineDraftPoints.push(pt);
        this.callbacks.onDraftChange?.({
          active: true,
          kind: 'cw_polyline',
          count: this.polylineDraftPoints.length,
        });
        this.renderGhostPreview(pt);
      }
      return;
    }

    if (tool === 'cw_gate') {
      const cand = projectGateOntoCityWalls(
        worldPt,
        this.latestCityWalls,
        this.latestCityGates,
        5.5,
        DEFAULT_GATE_WIDTH,
        this.toolState.movingGateId ?? undefined,
      );
      if (cand) {
        this.callbacks.onPlaceOrMoveGate?.(cand);
      }
      return;
    }

    if (tool === 'cw_erase') {
      const hitCw = hitTestCityWall(worldPt, this.latestCityWalls, 3.2);
      if (hitCw) {
        this.callbacks.onEraseCityWall?.(hitCw.id);
      }
      return;
    }

    if (tool === 'erase') {
      const hit = this.raycastRoomOrGate(e.clientX, e.clientY, e.pointerType === 'touch');
      if (hit.roomId) {
        this.callbacks.onEraseRoom?.(hit.roomId);
        return;
      }
      if (hit.wallId) {
        this.callbacks.onEraseWall?.(hit.wallId);
        return;
      }
      const nearWall = hitTestWall(worldPt, this.latestWalls, 1.4);
      if (nearWall) {
        this.callbacks.onEraseWall?.(nearWall.id);
      }
      return;
    }

    if (tool === 'prop_erase') {
      const hit = this.raycastRoomOrGate(e.clientX, e.clientY, e.pointerType === 'touch');
      this.callbacks.onErasePropOrPath?.(worldPt, hit.propId ?? undefined, hit.pathId ?? undefined);
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (this.isSynthesizingOrbitCancel) return;
    this.activePointers.delete(e.pointerId);
    this.suppressPointerUpIds.delete(e.pointerId);
    if (this.pendingTouchBrush && e.pointerId === this.pendingTouchBrush.pointerId) {
      this.cancelPendingTouchBrush();
    }
    if (e.pointerId === this.primaryPointerId) {
      this.primaryPointerId = null;
      this.isActivelyDrawing = false;
      this.cancelLongPress();
      this.draggingRoomModel = null;
      if (this.pendingDirectDrag?.active) {
        this.callbacks.onDragNudgeEntity?.(this.pendingDirectDrag.entity, 0, 0, 'end');
      }
      this.pendingDirectDrag = null;
      this.updateOrbitControlPermissions();
      this.clearGroup(this.previewGroup);
    }
  };

  private handleDoubleClick = (): void => {
    if (this.toolState.tool === 'cw_polyline' && this.polylineDraftPoints.length >= 2) {
      this.commitActivePolyline();
    } else if (this.toolState.tool === 'polyline' && this.polylineDraftPoints.length > 0) {
      this.cancelActiveDraft();
    }
  };

  private emitTerrainStamp(p: Point2D, pushUndo: boolean): void {
    const kind =
      this.toolState.tool === 'terrain_raise'
        ? 'raise'
        : this.toolState.tool === 'terrain_river'
          ? 'river'
          : 'flatten';
    // River digging carves a genuine water-bearing channel below WATER_LEVEL_Y even on legacy saves without starter creek
    const effectiveStrength =
      kind === 'river'
        ? Math.max(1.25, Math.round(this.toolState.terrainBrush.strength * 2.8 * 100) / 100)
        : this.toolState.terrainBrush.strength;
    const stamp: TerrainStamp = {
      id: nextTerrainStampId(),
      x: Math.round(p.x * 10) / 10,
      z: Math.round(p.z * 10) / 10,
      radius: this.toolState.terrainBrush.radius,
      strength: effectiveStrength,
      kind,
      targetY: kind === 'flatten' ? this.terrain.getHeight(p.x, p.z) : undefined,
    };
    this.callbacks.onTerrainStamp?.(stamp, pushUndo);
  }

  // -------------------------------------------------------------------------
  // Render Loop, Dynamic LOD, Smoke & Seasonal Particles
  // -------------------------------------------------------------------------

  private isSharedGeometry(geom: THREE.BufferGeometry): boolean {
    if (geom === this.beveledDrumGeom) return true;
    for (const sp of TREE_SPECIES_LIST) {
      const g = this.treeGeoms[sp];
      if (geom === g.trunk || geom === g.canopyA || geom === g.canopyB) return true;
    }
    return false;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !this.isSharedGeometry(mesh.geometry)) {
          mesh.geometry.dispose();
        }
        const mat = mesh.material;
        if (mat && !this.isSharedMaterial(mat)) {
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });
    }
  }

  private isSharedMaterial(mat: THREE.Material | THREE.Material[]): boolean {
    if (Array.isArray(mat)) return false;
    for (const s of WALL_PAINT_LIST) {
      if (mat === this.wallPaintMaterials[s] || mat === this.ruinedWallPaintMaterials[s]) return true;
      if (this.wallPaintTintPools[s]?.includes(mat as THREE.MeshStandardMaterial)) return true;
    }
    for (const s of ROOF_PAINT_LIST) {
      if (mat === this.roofPaintMaterials[s] || mat === this.ruinedRoofPaintMaterials[s]) return true;
      if (this.roofPaintTintPools[s]?.includes(mat as THREE.MeshStandardMaterial)) return true;
    }
    return (
      mat === this.ridgeMaterial ||
      mat === this.timberMaterial ||
      mat === this.plinthMaterial ||
      mat === this.doorMaterial ||
      mat === this.fadedDoorMaterial ||
      mat === this.windowMaterial ||
      mat === this.tornWindowMaterial ||
      mat === this.lanternMaterial ||
      mat === this.lanternHaloMaterial ||
      mat === this.unlitLanternMaterial ||
      mat === this.goldMaterial ||
      mat === this.chimneyMaterial ||
      mat === this.smokeMaterial ||
      mat === this.mossMaterial ||
      mat === this.peelMaterial ||
      mat === this.rainLeakMaterial ||
      mat === this.roofGapMaterial ||
      mat === this.rubbleMaterial ||
      mat === this.scaffoldMaterial ||
      mat === this.edgeAoMaterial ||
      mat === this.bilateralAoMaterial ||
      mat === this.radialAoMaterial ||
      mat === this.eaveSoffitMaterial ||
      mat === this.courtyardVatMaterial ||
      mat === this.courtyardWaterMaterial ||
      mat === this.courtyardFirewoodMaterial ||
      mat === this.shopPennantMaterial
    );
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(Math.round(rect.width || this.container.clientWidth), 1);
    const h = Math.max(Math.round(rect.height || this.container.clientHeight), 1);
    const preset = QUALITY_PRESETS[this.qualityTier];
    const nextDpr = computeClampedDpr(window.devicePixelRatio, this.isSoftwareWebGL, preset.dprCap);
    this.renderer.setPixelRatio(nextDpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
    this.callbacks.onCameraViewportChange?.();
  }

  private updateDynamicLODAndAnimations(dt: number): void {
    this.elapsedTime += dt;

    // Smooth camera preset glide
    if (this.camGoalPos && this.camGoalTarget) {
      const factor = 1 - Math.exp(-6.5 * dt);
      this.camera.position.lerp(this.camGoalPos, factor);
      this.controls.target.lerp(this.camGoalTarget, factor);
      if (
        this.camera.position.distanceTo(this.camGoalPos) < 0.15 &&
        this.controls.target.distanceTo(this.camGoalTarget) < 0.15
      ) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    // Keep camera target inside 5000m x 5000m foundation
    const tx = clampWorld(this.controls.target.x);
    const tz = clampWorld(this.controls.target.z);
    if (tx !== this.controls.target.x || tz !== this.controls.target.z) {
      this.controls.target.x = tx;
      this.controls.target.z = tz;
    }

    // Lock sky dome to camera position so horizon stays seamless at all 5000m zoom distances
    if (this.skyDomeMesh) {
      this.skyDomeMesh.position.copy(this.camera.position);
    }

    const camDist = this.camera.position.distanceTo(this.controls.target);

    // Gentle wind time uniform for foliage/reeds/waterweeds (zero allocations)
    this.windTimeUniform.value = this.elapsedTime;

    // Painterly atmospheric horizon fog smoothly adapts to zoom distance so distant mountains mist gracefully
    this.fog.near = Math.max(82, camDist * 1.30);
    this.fog.far = Math.max(580, camDist * 6.4);
    if (this.waterMat && this.waterMesh.visible) {
      syncWaterMaterialFog(this.waterMat, this.fog);
    }

    // Track crisp shadow frustum near focal county area aligned with active time-of-day sun angle
    if (this.shadowsEnabled) {
      const sx =
        this.timePreset === 'sunset'
          ? -40
          : this.timePreset === 'dawn'
            ? 42
            : this.timePreset === 'night'
              ? -22
              : 34;
      const sy =
        this.timePreset === 'sunset'
          ? 18
          : this.timePreset === 'dawn'
            ? 22
            : 34;
      const sz =
        this.timePreset === 'sunset'
          ? 24
          : this.timePreset === 'dawn'
            ? -16
            : this.timePreset === 'night'
              ? -22
              : 24;
      this.sunLight.position.set(tx + sx, sy, tz + sz);
      this.sunLight.target.position.set(tx, 0, tz);
      this.sunLight.target.updateMatrixWorld();
    }

    // Distance LOD: hide micro smoke puffs & seasonal motes when zoomed out to 5km overview
    const nearLOD = camDist < 120;
    this.smokeGroup.visible = nearLOD;
    if (this.particlePoints) {
      this.particlePoints.visible = this.activeParticleCount > 0 && camDist < 140;
    }

    // Gentle chimney smoke drift
    if (nearLOD && this.smokePuffs.length > 0) {
      for (let i = 0; i < this.smokePuffs.length; i++) {
        const sp = this.smokePuffs[i];
        sp.phase = (sp.phase + dt * sp.speed) % 1;
        const p = sp.phase;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(this.elapsedTime * 1.1 + i) * 0.22 * p + p * 0.45,
          sp.origin.y + p * 2.1,
          sp.origin.z + Math.cos(this.elapsedTime * 0.9 + i) * 0.16 * p,
        );
        const s = 0.65 + p * 1.45;
        sp.mesh.scale.setScalar(s * (1 - p * 0.55));
      }
    }

    // Cozy spring pop-in animation on newly placed buildings (preserves custom targetScale)
    if (this.buildingPops.length > 0) {
      for (let i = this.buildingPops.length - 1; i >= 0; i--) {
        const anim = this.buildingPops[i];
        anim.scale = THREE.MathUtils.damp(anim.scale, 1, 12, dt);
        const ts = anim.targetScale;
        anim.group.scale.set(ts, anim.scale * ts, ts);
        if (Math.abs(1 - anim.scale) < 0.006) {
          anim.group.scale.set(ts, ts, ts);
          this.buildingPops.splice(i, 1);
        }
      }
    }

    // Flowing river water shader time (keep water plane height static to avoid shoreline z-fighting)
    if (this.waterMesh.visible && this.waterMat) {
      this.waterMat.uniforms.uTime.value = this.elapsedTime;
    }

    // Lightweight seasonal & night firefly ambient particles centered around camera target
    if (
      this.particlePoints &&
      this.particlePoints.visible &&
      this.particlePositions &&
      this.activeParticleCount > 0
    ) {
      const arr = this.particlePositions;
      const count = Math.min(this.activeParticleCount, arr.length / 3);
      const isFirefly = this.timePreset === 'night' && this.seasonPreset !== 'winter';
      const fallSpeed = isFirefly ? 0.22 : this.seasonPreset === 'winter' ? -1.5 : -0.88;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        arr[i3] += Math.sin(this.elapsedTime * (isFirefly ? 1.15 : 0.8) + i) * dt * (isFirefly ? 0.48 : 0.65);
        arr[i3 + 1] += isFirefly
          ? Math.sin(this.elapsedTime * 1.6 + i * 1.3) * dt * 0.42
          : fallSpeed * dt;
        arr[i3 + 2] += Math.cos(this.elapsedTime * (isFirefly ? 1.05 : 0.7) + i) * dt * 0.5;
        if (arr[i3 + 1] < 0.6) {
          arr[i3] = tx + (Math.random() - 0.5) * 80;
          arr[i3 + 1] = isFirefly ? 1.4 + Math.random() * 6 : 18 + Math.random() * 6;
          arr[i3 + 2] = tz + (Math.random() - 0.5) * 80;
        } else if (arr[i3 + 1] > 22) {
          arr[i3 + 1] = 1.2 + Math.random() * 4;
        }
      }
      (this.particlePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private handleSmoothWheelZoom = (e: WheelEvent): void => {
    if (this.disposed) return;
    if (!this.controls.enabled || !this.controls.enableZoom) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    this.camGoalPos = null;
    this.camGoalTarget = null;
    this._twoFingerOffset.copy(this.camera.position).sub(this.controls.target);
    const currentRadius = this._twoFingerOffset.length();
    if (currentRadius < 1e-4) return;

    const baseRadius = this.zoomGoal?.radius ?? currentRadius;
    const baseTx = this.zoomGoal?.targetX ?? this.controls.target.x;
    const baseTz = this.zoomGoal?.targetZ ?? this.controls.target.z;

    const nextRadius = computeWheelZoomTargetRadius(
      baseRadius,
      e.deltaY,
      e.deltaMode,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    const anchor = this.raycastZoomAnchor(e.clientX, e.clientY);
    const anchored = computeAnchoredZoomGoal({
      baseRadius,
      nextRadius,
      targetX: baseTx,
      targetZ: baseTz,
      anchorX: anchor ? anchor.x : null,
      anchorZ: anchor ? anchor.z : null,
      minDistance: this.controls.minDistance,
      maxDistance: this.controls.maxDistance,
      worldHalf: WORLD_HALF,
    });
    this.zoomGoal = {
      ...anchored,
      lambda: 14,
      source: 'orbit_controls',
    };
  };

  private stepAnchoredZoomDamping(dt: number): void {
    if (!this.zoomGoal) return;
    this._twoFingerOffset.copy(this.camera.position).sub(this.controls.target);
    const currentRadius = this._twoFingerOffset.length();
    if (currentRadius < 1e-4) {
      this.zoomGoal = null;
      return;
    }

    const goal = this.zoomGoal;
    const { next, done, radiusDelta } = stepAnchoredZoomLerp(
      {
        radius: currentRadius,
        targetX: this.controls.target.x,
        targetZ: this.controls.target.z,
      },
      goal,
      dt,
      {
        minDistance: this.controls.minDistance,
        maxDistance: this.controls.maxDistance,
        worldHalf: WORLD_HALF,
      },
      goal.lambda,
      this.isSoftwareWebGL,
    );

    const targetMoved = Math.hypot(
      next.targetX - this.controls.target.x,
      next.targetZ - this.controls.target.z,
    );
    if (radiusDelta > 1e-5 || targetMoved > 1e-5) {
      this._twoFingerOffset.multiplyScalar(next.radius / currentRadius);
      this.controls.target.x = next.targetX;
      this.controls.target.z = next.targetZ;
      this.camera.position.copy(this.controls.target).add(this._twoFingerOffset);
      this.camera.lookAt(this.controls.target);
      if (radiusDelta > 0.008 || (goal.source === 'two_finger_pan' && targetMoved > 0.01)) {
        this.callbacks.onCameraGesture?.({
          zoomDelta: radiusDelta,
          rotateDelta: 0,
          panDelta: targetMoved,
          source: goal.source,
        });
      }
      this.emitCameraViewportChangeFn?.(done);
    }
    if (done) {
      this.zoomGoal = null;
    }
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.08, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Live 3D lift + shadow + progress ring update while holding a building for long-press move
    if (this.longPressHold && !this.longPressHold.triggered) {
      this.updateLongPressFeedback();
    }

    // Drive smooth bounded damping for two-finger anchor+slide orbit & anchored lerp zoom without OrbitControls fight
    const isTwoFingerBlocked = this.touchTwoFinger.isMultiTouchBlockingSingleFinger();
    const isActivelyAnchorSliding = this.touchTwoFinger.getMode() === 'anchor_orbit';
    if (this.anchorOrbitDamper.hasPending()) {
      this.zoomGoal = null;
      const { stepTheta, stepPhi } = this.anchorOrbitDamper.step(
        dt,
        isActivelyAnchorSliding,
        this.isSoftwareWebGL,
      );
      if (stepTheta !== 0 || stepPhi !== 0) {
        this.applyTwoFingerOrbitDelta(stepTheta, stepPhi);
      }
    } else if (isTwoFingerBlocked) {
      // Smoothly lerp midpoint-anchored two-finger pinch zoom & pan while two fingers are active
      this.stepAnchoredZoomDamping(dt);
    } else {
      this.stepAnchoredZoomDamping(dt);
      this.controls.update();
    }

    this.cityWalls3D.updateAnimations(dt);
    this.updateDynamicLODAndAnimations(dt);
    if (this.useBloom && this.bloomPass && !this.isSoftwareWebGL) {
      this.bloomPass.render(this.scene, this.camera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (!this.hasNotifiedFirstFrame) {
      const gl = this.renderer.getContext();
      if (!gl || !gl.isContextLost()) {
        this.hasNotifiedFirstFrame = true;
        this.callbacks.onFirstFrameRendered?.();
      }
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    if (this.resizeRafId) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = 0;
    }
    this.cancelLongPress();
    this.cancelPendingTouchBrush();
    this.anchorOrbitDamper.clear();
    this.touchTwoFinger.resetAll();
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.boundViewportResize);
    window.removeEventListener('orientationchange', this.boundViewportResize);
    window.visualViewport?.removeEventListener('resize', this.boundViewportResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('wheel', this.handleSmoothWheelZoom, { capture: true });
    dom.removeEventListener('pointerdown', this.handleTouchCaptureDown, { capture: true });
    window.removeEventListener('pointermove', this.handleTouchCaptureMove, { capture: true });
    window.removeEventListener('pointerup', this.handleTouchCaptureUp, { capture: true });
    window.removeEventListener('pointercancel', this.handleTouchCaptureCancel, { capture: true });
    dom.removeEventListener('lostpointercapture', this.handleLostPointerCapture);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('blur', this.handleWindowBlur);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerCancel);
    dom.removeEventListener('dblclick', this.handleDoubleClick);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.clearGroup(this.buildingsGroup);
    this.clearGroup(this.wallsGroup);
    this.clearGroup(this.selectionGroup);
    this.clearGroup(this.longPressFeedbackGroup);
    this.clearGroup(this.previewGroup);
    this.clearGroup(this.smokeGroup);
    this.cityWalls3D.dispose();
    this.props3D.dispose();

    this.treeInstances.forEach((inst) => {
      inst.trunk.dispose();
      inst.canopyA.dispose();
      inst.canopyB.dispose();
    });
    this.treeInstances.clear();
    for (const sp of TREE_SPECIES_LIST) {
      this.treeGeoms[sp].trunk.dispose();
      this.treeGeoms[sp].canopyA.dispose();
      this.treeGeoms[sp].canopyB.dispose();
      this.treeMats[sp].trunk.dispose();
      this.treeMats[sp].canopyA.dispose();
      this.treeMats[sp].canopyB.dispose();
    }

    for (const s of WALL_PAINT_LIST) {
      for (const m of this.wallPaintTintPools[s]) {
        m.dispose();
      }
      this.ruinedWallPaintMaterials[s].dispose();
    }
    for (const s of ROOF_PAINT_LIST) {
      for (const m of this.roofPaintTintPools[s]) {
        m.dispose();
      }
      this.ruinedRoofPaintMaterials[s].dispose();
    }
    this.ridgeMaterial.dispose();
    this.timberMaterial.dispose();
    this.plinthMaterial.dispose();
    this.doorMaterial.dispose();
    this.windowMaterial.map?.dispose();
    this.windowMaterial.dispose();
    this.tornWindowMaterial.map?.dispose();
    this.tornWindowMaterial.dispose();
    this.fadedDoorMaterial.dispose();
    this.lanternMaterial.dispose();
    this.lanternHaloMaterial.dispose();
    this.unlitLanternMaterial.dispose();
    this.goldMaterial.dispose();
    this.chimneyMaterial.dispose();
    this.smokeMaterial.dispose();
    this.mossMaterial.dispose();
    this.peelMaterial.dispose();
    this.rainLeakMaterial.dispose();
    this.roofGapMaterial.dispose();
    this.rubbleMaterial.dispose();
    this.scaffoldMaterial.dispose();
    this.edgeAoMaterial.dispose();
    this.bilateralAoMaterial.dispose();
    this.radialAoMaterial.dispose();
    this.eaveSoffitMaterial.dispose();
    this.courtyardVatMaterial.dispose();
    this.courtyardWaterMaterial.dispose();
    this.courtyardFirewoodMaterial.dispose();
    this.shopPennantMaterial.dispose();
    this.beveledDrumGeom.dispose();
    this.treeShadowPlaneGeom.dispose();
    this.treeShadowMesh?.dispose();
    this.skyDomeMesh?.geometry.dispose();
    this.skyDomeMat?.dispose();
    this.coreTerrainMesh?.geometry.dispose();
    this.coreTerrainMat?.dispose();
    this.outerGroundMesh?.geometry.dispose();
    this.farFarmlandMat?.dispose();
    this.waterMesh?.geometry.dispose();
    this.waterMat?.dispose();
    this.waterDepthFlowTex?.dispose();
    this.waterDepthFlowTex = null;
    this.mountainMatNear?.dispose();
    this.mountainMatFar?.dispose();
    this.pbrLib.dispose();
    this.weedsMesh.dispose();
    this.weedGeom.dispose();
    this.weedMat.dispose();
    this.ambientGrassMesh?.dispose();
    this.ambientGrassMat?.dispose();
    this.ambientFlowerMesh?.dispose();
    this.ambientFlowerGeom?.dispose();
    this.ambientFlowerMat?.dispose();
    this.ambientReedMesh?.dispose();
    this.ambientReedGeom?.dispose();
    this.ambientReedMat?.dispose();
    this.ambientShrubMesh?.dispose();
    this.ambientShrubGeom?.dispose();
    this.ambientShrubMat?.dispose();
    this.ambientStoneMesh?.dispose();
    this.ambientStoneGeom?.dispose();
    this.ambientStoneMat?.dispose();
    this.submergedPebbleMesh?.dispose();
    this.submergedWeedMesh?.dispose();
    this.submergedWeedMat?.dispose();
    this.plaqueTextures.forEach((tex) => tex.dispose());
    this.plaqueTextures.clear();
    this.particlePoints?.geometry.dispose();
    this.particleMat?.dispose();
    this.bloomPass?.dispose();
    this.bloomPass = null;
    this.envRT?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
