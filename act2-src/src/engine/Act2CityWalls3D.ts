import * as THREE from 'three';
import type {
  CityGate,
  CityTowerNode,
  CityWallMaterial,
  CityWallSegment,
} from '../types/act2';
import {
  CITY_WALL_MAT_LIST,
  CITY_WALL_SPECS,
  cityWallLength,
  computeCityWallSpanSplits,
} from './Act2CityWalls';
import type { PbrTextureLibrary } from './Act2ProceduralTextures';

interface GateAnimationEntry {
  gateId: string;
  targetOpen: boolean;
  currentAngle: number;
  leftPivot: THREE.Group;
  rightPivot: THREE.Group;
}

function createGatePlaqueTexture(name: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 112;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#251710';
  ctx.fillRect(0, 0, 320, 112);

  // Outer & inner gilded frames
  ctx.strokeStyle = '#d4a64a';
  ctx.lineWidth = 7;
  ctx.strokeRect(5, 5, 310, 102);
  ctx.lineWidth = 2;
  ctx.strokeRect(15, 15, 290, 82);

  const text = name.trim() || '县城门';
  const fontSize = text.length <= 3 ? 50 : text.length === 4 ? 42 : 34;
  ctx.fillStyle = '#f5d47b';
  ctx.font = `bold ${fontSize}px "Noto Serif SC", "Songti SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 58);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Modular 3D manager for procedural ancient Chinese City Walls, Corner Towers, Bastions,
 * and Animated City Gatehouses. Uses GPU InstancedMesh for walls, walkways, crenelations,
 * and towers so 5000m+ perimeters render smoothly in a handful of draw calls.
 */
export class Act2CityWalls3D {
  public readonly rootGroup = new THREE.Group();
  private instancedGroup = new THREE.Group();
  private gatesGroup = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private pickableGateMeshes: THREE.Object3D[] = [];
  private pickableWallMeshes: THREE.Object3D[] = [];
  private pickableTowerMeshes: THREE.Object3D[] = [];
  private gateAnims: GateAnimationEntry[] = [];
  private prevGateAngles = new Map<string, number>();

  private wallMats: Record<CityWallMaterial, THREE.MeshStandardMaterial>;
  private walkwayMats: Record<CityWallMaterial, THREE.MeshStandardMaterial>;
  private roofMats: Record<CityWallMaterial, THREE.MeshStandardMaterial>;
  private timberMat: THREE.MeshStandardMaterial;
  private gateDoorMat: THREE.MeshStandardMaterial;
  private ridgeMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private darkArchMat: THREE.MeshStandardMaterial;
  private bilateralAoMat: THREE.MeshBasicMaterial;
  private radialAoMat: THREE.MeshBasicMaterial;
  private plaqueTextures = new Map<string, THREE.CanvasTexture>();

  // Reusable unit geometries for GPU InstancedMesh
  private unitBoxGeom = new THREE.BoxGeometry(1, 1, 1);
  private unitAoPlaneGeom = new THREE.PlaneGeometry(1, 1);
  private pyramidRoofGeom = new THREE.ConeGeometry(0.76, 1, 4);
  private finialGeom = new THREE.OctahedronGeometry(0.28, 0);
  private dummy = new THREE.Object3D();

  private castShadows: boolean;

  constructor(castShadows: boolean, pbrLib: PbrTextureLibrary) {
    this.castShadows = castShadows;
    this.rootGroup.add(this.instancedGroup, this.gatesGroup, this.selectionGroup);

    // Align 4-sided pyramid cone corners with square tower axes & ground AO plane horizontally
    this.pyramidRoofGeom.rotateY(Math.PI / 4);
    this.unitAoPlaneGeom.rotateX(-Math.PI / 2);

    const earthPbr = pbrLib.getCityWallPbr('rammed_earth');
    const brickPbr = pbrLib.getCityWallPbr('brick');
    const stonePbr = pbrLib.getCityWallPbr('stone');
    const bluestonePbr = pbrLib.getBluestonePlinthPbr();
    const darkTilePbr = pbrLib.getRoofPaintPbr('dark_tile');

    this.wallMats = {
      rammed_earth: new THREE.MeshStandardMaterial({
        map: earthPbr.map,
        normalMap: earthPbr.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        bumpMap: earthPbr.bumpMap,
        bumpScale: 0.048,
        roughnessMap: earthPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.34,
      }),
      brick: new THREE.MeshStandardMaterial({
        map: brickPbr.map,
        normalMap: brickPbr.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        bumpMap: brickPbr.bumpMap,
        bumpScale: 0.044,
        roughnessMap: brickPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.36,
      }),
      stone: new THREE.MeshStandardMaterial({
        map: stonePbr.map,
        normalMap: stonePbr.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        bumpMap: stonePbr.bumpMap,
        bumpScale: 0.056,
        roughnessMap: stonePbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
        envMapIntensity: 0.4,
      }),
    };

    this.walkwayMats = {
      rammed_earth: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.rammed_earth.walkwayHex3D,
        normalMap: earthPbr.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        bumpMap: earthPbr.bumpMap,
        bumpScale: 0.026,
        roughnessMap: earthPbr.roughnessMap,
        roughness: 1.0,
        envMapIntensity: 0.32,
      }),
      brick: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.brick.walkwayHex3D,
        normalMap: bluestonePbr.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        bumpMap: bluestonePbr.bumpMap,
        bumpScale: 0.03,
        roughnessMap: bluestonePbr.roughnessMap,
        roughness: 1.0,
        envMapIntensity: 0.36,
      }),
      stone: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.stone.walkwayHex3D,
        normalMap: bluestonePbr.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        bumpMap: bluestonePbr.bumpMap,
        bumpScale: 0.034,
        roughnessMap: bluestonePbr.roughnessMap,
        roughness: 0.96,
        envMapIntensity: 0.4,
      }),
    };

    this.roofMats = {
      rammed_earth: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.rammed_earth.roofHex3D,
        normalMap: darkTilePbr.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        bumpMap: darkTilePbr.bumpMap,
        bumpScale: 0.04,
        roughnessMap: darkTilePbr.roughnessMap,
        roughness: 1.0,
        envMapIntensity: 0.52,
        side: THREE.DoubleSide,
      }),
      brick: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.brick.roofHex3D,
        normalMap: darkTilePbr.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        bumpMap: darkTilePbr.bumpMap,
        bumpScale: 0.042,
        roughnessMap: darkTilePbr.roughnessMap,
        roughness: 0.96,
        envMapIntensity: 0.56,
        side: THREE.DoubleSide,
      }),
      stone: new THREE.MeshStandardMaterial({
        color: CITY_WALL_SPECS.stone.roofHex3D,
        normalMap: darkTilePbr.normalMap,
        normalScale: new THREE.Vector2(0.82, 0.82),
        bumpMap: darkTilePbr.bumpMap,
        bumpScale: 0.042,
        roughnessMap: darkTilePbr.roughnessMap,
        roughness: 0.92,
        metalness: 0.08,
        envMapIntensity: 0.62,
        side: THREE.DoubleSide,
      }),
    };

    const lacquerPbr = pbrLib.getLacquerWoodPbr();
    this.timberMat = new THREE.MeshStandardMaterial({
      color: '#cfa69c',
      map: lacquerPbr.map,
      normalMap: lacquerPbr.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      bumpMap: lacquerPbr.bumpMap,
      bumpScale: 0.024,
      roughnessMap: lacquerPbr.roughnessMap,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.54,
    });
    this.gateDoorMat = new THREE.MeshStandardMaterial({
      color: '#cf9e98',
      map: lacquerPbr.map,
      normalMap: lacquerPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: lacquerPbr.bumpMap,
      bumpScale: 0.032,
      roughnessMap: lacquerPbr.roughnessMap,
      roughness: 0.9,
      metalness: 0.06,
      envMapIntensity: 0.58,
    });
    this.ridgeMat = new THREE.MeshStandardMaterial({
      color: '#272f38',
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.022,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 0.85,
      metalness: 0.08,
      envMapIntensity: 0.48,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: '#d4a64a',
      roughness: 0.34,
      metalness: 0.68,
      envMapIntensity: 1.35,
    });
    this.darkArchMat = new THREE.MeshStandardMaterial({ color: '#2f2d2b', roughness: 0.92, envMapIntensity: 0.25 });

    this.bilateralAoMat = new THREE.MeshBasicMaterial({
      map: pbrLib.getBilateralContactAoTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.radialAoMat = new THREE.MeshBasicMaterial({
      map: pbrLib.getRadialContactAoTexture(),
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  public setCastShadows(enabled: boolean): void {
    this.castShadows = enabled;
    this.rootGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material !== this.bilateralAoMat && m.material !== this.radialAoMat) {
        m.castShadow = enabled;
      }
    });
  }

  public refreshPbrMaps(pbrLib: PbrTextureLibrary): void {
    const earthPbr = pbrLib.getCityWallPbr('rammed_earth');
    const brickPbr = pbrLib.getCityWallPbr('brick');
    const stonePbr = pbrLib.getCityWallPbr('stone');
    const bluestonePbr = pbrLib.getBluestonePlinthPbr();
    const darkTilePbr = pbrLib.getRoofPaintPbr('dark_tile');
    const lacquerPbr = pbrLib.getLacquerWoodPbr();

    const bindFull = (mat: THREE.MeshStandardMaterial, pbr: ReturnType<PbrTextureLibrary['getCityWallPbr']>) => {
      mat.map = pbr.map;
      mat.normalMap = pbr.normalMap;
      mat.bumpMap = pbr.bumpMap;
      mat.roughnessMap = pbr.roughnessMap;
      mat.needsUpdate = true;
    };
    const bindDetail = (mat: THREE.MeshStandardMaterial, pbr: ReturnType<PbrTextureLibrary['getBluestonePlinthPbr']>) => {
      mat.normalMap = pbr.normalMap;
      mat.bumpMap = pbr.bumpMap;
      mat.roughnessMap = pbr.roughnessMap;
      mat.needsUpdate = true;
    };

    bindFull(this.wallMats.rammed_earth, earthPbr);
    bindFull(this.wallMats.brick, brickPbr);
    bindFull(this.wallMats.stone, stonePbr);
    bindDetail(this.walkwayMats.rammed_earth, earthPbr);
    bindDetail(this.walkwayMats.brick, bluestonePbr);
    bindDetail(this.walkwayMats.stone, bluestonePbr);
    bindDetail(this.roofMats.rammed_earth, darkTilePbr);
    bindDetail(this.roofMats.brick, darkTilePbr);
    bindDetail(this.roofMats.stone, darkTilePbr);
    bindDetail(this.ridgeMat, bluestonePbr);
    bindFull(this.timberMat, lacquerPbr);
    bindFull(this.gateDoorMat, lacquerPbr);
  }

  public getPickableGateMeshes(): THREE.Object3D[] {
    return this.pickableGateMeshes;
  }

  public getPickableWallMeshes(): THREE.Object3D[] {
    return this.pickableWallMeshes;
  }

  public getPickableTowerMeshes(): THREE.Object3D[] {
    return this.pickableTowerMeshes;
  }

  public sync(
    cityWalls: CityWallSegment[],
    cityTowers: CityTowerNode[],
    cityGates: CityGate[],
    selectedGateId: string | null,
    getGroundY: (x: number, z: number) => number = () => 0,
    selectedCityWallId: string | null = null,
    selectedCityTowerId: string | null = null,
  ): void {
    // Remember current animated leaf angles so toggling one gate doesn't snap others
    for (const a of this.gateAnims) {
      this.prevGateAngles.set(a.gateId, a.currentAngle);
    }

    this.clearInstancedGroup();
    this.clearGatesGroup();
    this.clearSelectionGroup();
    this.pickableGateMeshes = [];
    this.pickableWallMeshes = [];
    this.pickableTowerMeshes = [];
    this.gateAnims = [];

    if (cityWalls.length === 0 && cityTowers.length === 0 && cityGates.length === 0) return;

    // 1) Collect span & merlon transforms grouped by CityWallMaterial
    const bodyMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const bodyWallIds: Record<CityWallMaterial, string[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const walkwayMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const crenelMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const innerParapetMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const wallAoMatrices: THREE.Matrix4[] = [];
    const towerAoMatrices: THREE.Matrix4[] = [];

    // Adaptive merlon spacing so even a 20km wall stays well under 8,000 instances
    let totalLenAll = 0;
    for (const w of cityWalls) totalLenAll += cityWallLength(w);
    const merlonPitch = totalLenAll > 4500 ? Math.max(2.6, totalLenAll / 1800) : 2.2;

    for (const w of cityWalls) {
      const spec = CITY_WALL_SPECS[w.mat];
      const totalLen = cityWallLength(w);
      if (totalLen < 0.2) continue;

      const sc = Math.max(0.5, Math.min(2.0, w.scale ?? 1.0));
      const elev = w.elevation ?? 0;
      const wallH = spec.height * sc;
      const wallThick = spec.thickness * sc;
      const crenelH = spec.crenelHeight * sc;

      const angle = Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
      const rotY = -angle;
      const nx = -Math.sin(angle); // normal pointing to one side (outer crenelation face)
      const nz = Math.cos(angle);
      const spans = computeCityWallSpanSplits(w, cityGates);

      for (const sp of spans) {
        const sx1 = w.x1 + (w.x2 - w.x1) * sp.startT;
        const sz1 = w.z1 + (w.z2 - w.z1) * sp.startT;
        const sx2 = w.x1 + (w.x2 - w.x1) * sp.endT;
        const sz2 = w.z1 + (w.z2 - w.z1) * sp.endT;
        const spanLen = Math.hypot(sx2 - sx1, sz2 - sz1);
        if (spanLen < 0.25) continue;

        const mx = (sx1 + sx2) * 0.5;
        const mz = (sz1 + sz2) * 0.5;
        const gy = Math.max(-0.2, getGroundY(mx, mz));
        const baseY = gy + elev;
        const skirt = elev > 0.05 ? 0.15 : 1.6;

        // Main wall body (cross-section scaled by sc while keeping segment endpoints joined!)
        this.dummy.position.set(mx, baseY + (wallH - skirt) * 0.5, mz);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(spanLen + 0.12, wallH + skirt, wallThick);
        this.dummy.updateMatrix();
        bodyMatrices[w.mat].push(this.dummy.matrix.clone());
        bodyWallIds[w.mat].push(w.id);

        // Soft bilateral wall-base contact AO hugging terrain along both wall faces
        this.dummy.position.set(mx, gy + 0.022, mz);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(spanLen + 1.1, 1, wallThick + 2.5 * sc);
        this.dummy.updateMatrix();
        wallAoMatrices.push(this.dummy.matrix.clone());

        // Top walkway (马道)
        this.dummy.position.set(mx, baseY + wallH + 0.06 * sc, mz);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(spanLen, Math.max(0.1, 0.14 * sc), Math.max(0.6, wallThick - 0.62 * sc));
        this.dummy.updateMatrix();
        walkwayMatrices[w.mat].push(this.dummy.matrix.clone());

        // Inner low parapet wall (宇墙)
        const innerOff = -(wallThick * 0.5 - 0.22 * sc);
        this.dummy.position.set(mx + nx * innerOff, baseY + wallH + 0.34 * sc, mz + nz * innerOff);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(spanLen, 0.68 * sc, 0.36 * sc);
        this.dummy.updateMatrix();
        innerParapetMatrices[w.mat].push(this.dummy.matrix.clone());

        // Outer continuous parapet base below crenelations
        const outerOff = wallThick * 0.5 - 0.24 * sc;
        this.dummy.position.set(mx + nx * outerOff, baseY + wallH + 0.24 * sc, mz + nz * outerOff);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(spanLen, 0.48 * sc, 0.44 * sc);
        this.dummy.updateMatrix();
        innerParapetMatrices[w.mat].push(this.dummy.matrix.clone());

        // Outer Crenelations / Battlements (垛口)
        const merlonCount = Math.max(1, Math.floor(spanLen / merlonPitch));
        const step = spanLen / merlonCount;
        const merlonLen = Math.min(1.35 * sc, step * 0.58);
        for (let i = 0; i < merlonCount; i++) {
          const frac = (i + 0.5) / merlonCount;
          const px = sx1 + (sx2 - sx1) * frac + nx * outerOff;
          const pz = sz1 + (sz2 - sz1) * frac + nz * outerOff;
          this.dummy.position.set(px, baseY + wallH + 0.48 * sc + crenelH * 0.42, pz);
          this.dummy.rotation.set(0, rotY, 0);
          this.dummy.scale.set(merlonLen, crenelH * 0.85, 0.46 * sc);
          this.dummy.updateMatrix();
          crenelMatrices[w.mat].push(this.dummy.matrix.clone());
        }
      }

      if (w.id === selectedCityWallId) {
        const mx = (w.x1 + w.x2) * 0.5;
        const mz = (w.z1 + w.z2) * 0.5;
        const gy = Math.max(-0.2, getGroundY(mx, mz)) + elev;
        const frameGeom = new THREE.EdgesGeometry(
          new THREE.BoxGeometry(totalLen + 0.45, Math.max(0.25, wallH + crenelH + 0.5), wallThick + 0.65),
        );
        const frame = new THREE.LineSegments(
          frameGeom,
          new THREE.LineBasicMaterial({ color: '#f2c14e' }),
        );
        frame.position.set(mx, gy + (wallH + crenelH) * 0.5 + 0.15, mz);
        frame.rotation.y = rotY;
        frame.renderOrder = 6;
        this.selectionGroup.add(frame);
      }
    }

    // 2) Collect Corner Tower (角楼) & Bastion (敌台) transforms grouped by material
    const towerBaseMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const towerBaseIds: Record<CityWallMaterial, string[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const towerHallMatrices: THREE.Matrix4[] = [];
    const towerRoofMatrices: Record<CityWallMaterial, THREE.Matrix4[]> = {
      rammed_earth: [],
      brick: [],
      stone: [],
    };
    const towerFinialMatrices: THREE.Matrix4[] = [];

    for (const tw of cityTowers) {
      const spec = CITY_WALL_SPECS[tw.mat];
      const sc = Math.max(0.5, Math.min(2.0, tw.scale ?? 1.0));
      const elev = tw.elevation ?? 0;
      const gy = Math.max(-0.2, getGroundY(tw.x, tw.z));
      const baseY = gy + elev;
      const rotY = -(tw.angle ?? 0);
      const skirt = elev > 0.05 ? 0.15 : 1.6;

      if (tw.kind === 'corner') {
        const baseW = spec.thickness * 1.9 * sc;
        const baseH = (spec.height + 0.85) * sc;
        // Fortified masonry watchtower base
        this.dummy.position.set(tw.x, baseY + (baseH - skirt) * 0.5, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(baseW, baseH + skirt, baseW);
        this.dummy.updateMatrix();
        towerBaseMatrices[tw.mat].push(this.dummy.matrix.clone());
        towerBaseIds[tw.mat].push(tw.id);

        // Soft radial contact AO skirt around corner tower base
        this.dummy.position.set(tw.x, gy + 0.022, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(baseW + 2.6 * sc, 1, baseW + 2.6 * sc);
        this.dummy.updateMatrix();
        towerAoMatrices.push(this.dummy.matrix.clone());

        // Upper vermilion timber watchtower pavilion
        const hallW = baseW * 0.72;
        const hallH = 2.6 * sc;
        this.dummy.position.set(tw.x, baseY + baseH + hallH * 0.5, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(hallW, hallH, hallW);
        this.dummy.updateMatrix();
        towerHallMatrices.push(this.dummy.matrix.clone());

        // Pyramidal tile roof
        const roofW = baseW * 1.18;
        const roofH = 2.35 * sc;
        this.dummy.position.set(tw.x, baseY + baseH + hallH + roofH * 0.45, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(roofW, roofH, roofW);
        this.dummy.updateMatrix();
        towerRoofMatrices[tw.mat].push(this.dummy.matrix.clone());

        // Gold roof finial
        this.dummy.position.set(tw.x, baseY + baseH + hallH + roofH + 0.15 * sc, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(sc, 1.4 * sc, sc);
        this.dummy.updateMatrix();
        towerFinialMatrices.push(this.dummy.matrix.clone());

        if (tw.id === selectedCityTowerId) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(baseW * 0.72, baseW * 0.84, 24),
            this.goldMat,
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(tw.x, baseY + 0.18, tw.z);
          ring.renderOrder = 6;
          this.selectionGroup.add(ring);
        }
      } else {
        // Bastion (敌台): protruding defensive turret platform
        const bw = spec.thickness * 1.55 * sc;
        const bh = (spec.height + 0.55) * sc;
        this.dummy.position.set(tw.x, baseY + (bh - skirt) * 0.5, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(bw, bh + skirt, bw * 1.25);
        this.dummy.updateMatrix();
        towerBaseMatrices[tw.mat].push(this.dummy.matrix.clone());
        towerBaseIds[tw.mat].push(tw.id);

        // Soft radial contact AO around bastion base
        this.dummy.position.set(tw.x, gy + 0.022, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(bw + 2.3 * sc, 1, bw * 1.25 + 2.3 * sc);
        this.dummy.updateMatrix();
        towerAoMatrices.push(this.dummy.matrix.clone());

        // Small timber sentry canopy atop bastion
        this.dummy.position.set(tw.x, baseY + bh + 0.9 * sc, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(bw * 0.45, 1.8 * sc, bw * 0.45);
        this.dummy.updateMatrix();
        towerHallMatrices.push(this.dummy.matrix.clone());

        this.dummy.position.set(tw.x, baseY + bh + 2.35 * sc, tw.z);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(bw * 0.85, 1.3 * sc, bw * 0.85);
        this.dummy.updateMatrix();
        towerRoofMatrices[tw.mat].push(this.dummy.matrix.clone());

        if (tw.id === selectedCityTowerId) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(bw * 0.72, bw * 0.86, 24),
            this.goldMat,
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(tw.x, baseY + 0.18, tw.z);
          ring.renderOrder = 6;
          this.selectionGroup.add(ring);
        }
      }
    }

    // 3) Commit GPU InstancedMeshes (minimal draw calls for 5000m+ walls)
    for (const mat of CITY_WALL_MAT_LIST) {
      const bodyIm = this.addInstancedBatch(this.unitBoxGeom, this.wallMats[mat], bodyMatrices[mat], true);
      if (bodyIm) {
        bodyIm.userData.cityWallIds = bodyWallIds[mat];
        this.pickableWallMeshes.push(bodyIm);
      }
      this.addInstancedBatch(this.unitBoxGeom, this.walkwayMats[mat], walkwayMatrices[mat], false);
      this.addInstancedBatch(this.unitBoxGeom, this.wallMats[mat], innerParapetMatrices[mat], false);
      this.addInstancedBatch(this.unitBoxGeom, this.wallMats[mat], crenelMatrices[mat], false);
      const towerIm = this.addInstancedBatch(this.unitBoxGeom, this.wallMats[mat], towerBaseMatrices[mat], true);
      if (towerIm) {
        towerIm.userData.cityTowerIds = towerBaseIds[mat];
        this.pickableTowerMeshes.push(towerIm);
      }
      this.addInstancedBatch(this.pyramidRoofGeom, this.roofMats[mat], towerRoofMatrices[mat], true);
    }
    this.addInstancedBatch(this.unitBoxGeom, this.timberMat, towerHallMatrices, true);
    this.addInstancedBatch(this.finialGeom, this.goldMat, towerFinialMatrices, false);
    this.addInstancedBatch(this.unitAoPlaneGeom, this.bilateralAoMat, wallAoMatrices, false, false, 1);
    this.addInstancedBatch(this.unitAoPlaneGeom, this.radialAoMat, towerAoMatrices, false, false, 1);

    // 4) Build Hero Composite Procedural City Gatehouses (城门楼)
    for (const gate of cityGates) {
      const gy = Math.max(-0.2, getGroundY(gate.x, gate.z));
      const gateGroup = this.buildCityGatehouse(gate, gate.id === selectedGateId, gy);
      this.gatesGroup.add(gateGroup);
      this.pickableGateMeshes.push(gateGroup);
    }
  }

  private addInstancedBatch(
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[],
    castShadow: boolean,
    receiveShadow = true,
    renderOrder = 0,
  ): THREE.InstancedMesh | null {
    if (matrices.length === 0) return null;
    const im = new THREE.InstancedMesh(geom, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      im.setMatrixAt(i, matrices[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false; // world spans up to 5000m
    im.castShadow = this.castShadows && castShadow;
    im.receiveShadow = receiveShadow;
    if (renderOrder !== 0) im.renderOrder = renderOrder;
    this.instancedGroup.add(im);
    return im;
  }

  /**
   * Builds a composite multi-part ancient Chinese City Gatehouse:
   * - Flanking stone piers + passable 城门洞 archway
   * - Animated double wooden doors with brass studs (双扇朱红钉门)
   * - Upper timber gatehouse hall + 歇山顶 (Hip-and-Gable roof)
   * - Double-sided named golden plaque (匾额)
   */
  private buildCityGatehouse(gate: CityGate, isSelected: boolean, groundY = 0): THREE.Group {
    const spec = CITY_WALL_SPECS[gate.mat];
    const sc = Math.max(0.5, Math.min(2.0, gate.scale ?? 1.0));
    const elev = gate.elevation ?? 0;
    const rotOff = gate.rotOffset ?? 0;
    const g = new THREE.Group();
    g.position.set(gate.x, groundY + elev, gate.z);
    g.rotation.y = -gate.angle + rotOff;
    g.scale.setScalar(sc);
    g.userData.gateId = gate.id;

    const wallMat = this.wallMats[gate.mat];
    const roofMat = this.roofMats[gate.mat];
    const openW = Math.max(3.6, gate.width - 1.2); // clear inner archway width (~3.8m)
    const pierW = 2.0;
    const depth = spec.thickness + 2.2;
    const deckY = spec.height + 0.65;
    const archH = Math.min(deckY - 1.15, 3.85);
    const totalW = openW + pierW * 2;

    // 1) Flanking Masonry Gate Piers + Soft Contact AO Pads (grounded even if gate elevated)
    for (const side of [-1, 1]) {
      const pierX = side * (openW * 0.5 + pierW * 0.5);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, deckY, depth), wallMat);
      pier.position.set(pierX, deckY * 0.5, 0);
      pier.castShadow = this.castShadows;
      pier.receiveShadow = true;
      g.add(pier);

      const pierAo = new THREE.Mesh(this.unitAoPlaneGeom, this.radialAoMat);
      pierAo.position.set(pierX, (-elev + 0.022) / sc, 0);
      pierAo.scale.set(pierW + 1.85, 1, depth + 2.1);
      pierAo.renderOrder = 1;
      pierAo.raycast = () => {};
      g.add(pierAo);
    }

    // 2) Overhead Bridge Lintel & Archway Spandrels (城门洞)
    const lintelH = Math.max(1.1, deckY - archH);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(openW + 0.2, lintelH, depth), wallMat);
    lintel.position.set(0, archH + lintelH * 0.5, 0);
    lintel.castShadow = this.castShadows;
    lintel.receiveShadow = true;
    g.add(lintel);

    // Corbeled arch corner spandrels inside archway for unmistakable arched silhouette
    for (const side of [-1, 1]) {
      const spandrel = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.75, depth + 0.08),
        this.darkArchMat,
      );
      spandrel.position.set(side * (openW * 0.5 - 0.25), archH - 0.15, 0);
      spandrel.rotation.z = side * (Math.PI / 4);
      g.add(spandrel);
    }

    // Dark stone threshold paving through the archway
    const roadSlab = new THREE.Mesh(
      new THREE.BoxGeometry(openW, 0.12, depth + 1.4),
      this.walkwayMats[gate.mat],
    );
    roadSlab.position.set(0, 0.06, 0);
    roadSlab.receiveShadow = true;
    g.add(roadSlab);

    // 3) Animated Double Wooden Doors (双扇朱红钉门) with brass studs
    const leafW = openW * 0.49;
    const leafH = archH - 0.15;
    const leafThick = 0.22;
    const targetOpenAngle = gate.isOpen ? 1.24 : 0;
    const initialAngle = this.prevGateAngles.get(gate.id) ?? targetOpenAngle;

    const buildDoorLeaf = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (openW * 0.5 - 0.04), 0.12, 0);
      pivot.rotation.y = side === -1 ? initialAngle : -initialAngle;

      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(leafW, leafH, leafThick),
        this.gateDoorMat,
      );
      panel.position.set(-side * (leafW * 0.5), leafH * 0.5, 0);
      panel.castShadow = this.castShadows;
      pivot.add(panel);

      // Horizontal gilded brass door stud bands
      for (const hFrac of [0.28, 0.55, 0.78]) {
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(leafW * 0.86, 0.12, leafThick + 0.05),
          this.goldMat,
        );
        band.position.set(-side * (leafW * 0.5), leafH * hFrac, 0);
        pivot.add(band);
      }

      // Brass ring knocker
      const knocker = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 12), this.goldMat);
      knocker.position.set(-side * (leafW * 0.78), leafH * 0.46, leafThick * 0.6);
      pivot.add(knocker);
      const knockerBack = knocker.clone();
      knockerBack.position.z = -leafThick * 0.6;
      pivot.add(knockerBack);

      return pivot;
    };

    const leftPivot = buildDoorLeaf(-1);
    const rightPivot = buildDoorLeaf(1);
    g.add(leftPivot, rightPivot);

    this.gateAnims.push({
      gateId: gate.id,
      targetOpen: gate.isOpen,
      currentAngle: initialAngle,
      leftPivot,
      rightPivot,
    });

    // 4) Upper Gatehouse Pavilion (城楼)
    const hallW = totalW * 0.86;
    const hallD = depth * 0.72;
    const hallH = 3.1;

    // Deck parapet trim
    const deckRim = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.35, 0.28, depth + 0.35),
      this.walkwayMats[gate.mat],
    );
    deckRim.position.set(0, deckY + 0.14, 0);
    g.add(deckRim);

    // Gatehouse timber core
    const hallCore = new THREE.Mesh(
      new THREE.BoxGeometry(hallW, hallH, hallD),
      this.timberMat,
    );
    hallCore.position.set(0, deckY + 0.28 + hallH * 0.5, 0);
    hallCore.castShadow = this.castShadows;
    hallCore.receiveShadow = true;
    g.add(hallCore);

    // Vermilion corner & facade pillars around gatehouse veranda
    const colGeom = new THREE.CylinderGeometry(0.15, 0.17, hallH, 8);
    const colXs = [-hallW * 0.52, -hallW * 0.18, hallW * 0.18, hallW * 0.52];
    for (const cx of colXs) {
      for (const cz of [-hallD * 0.54, hallD * 0.54]) {
        const col = new THREE.Mesh(colGeom, this.timberMat);
        col.position.set(cx, deckY + 0.28 + hallH * 0.5, cz);
        g.add(col);
      }
    }

    // 5) Authentic Multi-part 歇山顶 (Hip-and-Gable Roof)
    const roofBaseY = deckY + 0.28 + hallH;
    const lowerEaveW = hallW + 2.3;
    const lowerEaveD = hallD + 2.1;
    const upperW = hallW * 0.68;
    const ridgeH = 2.55;

    // Lower sweeping hipped eaves skirt (4-sided frustum)
    const lowerSkirtGeom = new THREE.CylinderGeometry(0.62, 1.0, 1.0, 4);
    lowerSkirtGeom.rotateY(Math.PI / 4);
    const lowerSkirt = new THREE.Mesh(lowerSkirtGeom, roofMat);
    lowerSkirt.scale.set(lowerEaveW * 0.72, 1.25, lowerEaveD * 0.72);
    lowerSkirt.position.set(0, roofBaseY + 0.52, 0);
    lowerSkirt.castShadow = this.castShadows;
    g.add(lowerSkirt);

    // Upper gabled roof slopes (front & back slabs meeting at central ridge)
    const slopeRun = lowerEaveD * 0.36;
    const slopeRise = ridgeH - 0.85;
    const slopeLen = Math.hypot(slopeRun, slopeRise);
    const slopeAngle = Math.atan2(slopeRise, slopeRun);

    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(
        new THREE.BoxGeometry(upperW + 0.6, 0.16, slopeLen),
        roofMat,
      );
      slope.rotation.x = side * slopeAngle;
      slope.position.set(0, roofBaseY + 0.95 + slopeRise * 0.5, side * (slopeRun * 0.45));
      slope.castShadow = this.castShadows;
      g.add(slope);
    }

    // Gable end decorative boards (山花板)
    for (const side of [-1, 1]) {
      const gableEnd = new THREE.Mesh(
        new THREE.ConeGeometry(slopeRun * 0.92, slopeRise, 3),
        this.timberMat,
      );
      gableEnd.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
      gableEnd.scale.set(0.18, 1, 1);
      gableEnd.position.set(side * (upperW * 0.5), roofBaseY + 0.95 + slopeRise * 0.48, 0);
      g.add(gableEnd);
    }

    // Main horizontal ridge beam + gilded Chiwen (鸱吻) finials
    const mainRidge = new THREE.Mesh(
      new THREE.BoxGeometry(upperW + 0.95, 0.34, 0.32),
      this.ridgeMat,
    );
    mainRidge.position.set(0, roofBaseY + ridgeH + 0.14, 0);
    g.add(mainRidge);

    for (const side of [-1, 1]) {
      const chiwen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.28), this.goldMat);
      chiwen.position.set(side * (upperW * 0.5 + 0.36), roofBaseY + ridgeH + 0.38, 0);
      g.add(chiwen);
    }

    // 6) Double-Sided Named Plaque (匾额) mounted above both sides of gate arch
    const plaqueTex = this.getOrCreatePlaqueTexture(gate.name);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      roughness: 0.45,
      metalness: 0.15,
    });
    const plaqueW = Math.min(openW * 0.88, 3.2);
    const plaqueH = 1.1;
    const plaqueY = Math.min(deckY - 0.18, archH + lintelH * 0.58);

    for (const side of [-1, 1]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(plaqueW, plaqueH), plaqueMat);
      board.position.set(0, plaqueY, side * (depth * 0.5 + 0.08));
      if (side === -1) board.rotation.y = Math.PI;
      g.add(board);
    }

    // 7) Selection Highlight Frame
    if (isSelected) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(totalW * 0.55, totalW * 0.62, 24),
        this.goldMat,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.16;
      g.add(ring);
    }

    return g;
  }

  private getOrCreatePlaqueTexture(name: string): THREE.CanvasTexture {
    const key = name.trim() || '县城门';
    let tex = this.plaqueTextures.get(key);
    if (!tex) {
      tex = createGatePlaqueTexture(key);
      this.plaqueTextures.set(key, tex);
    }
    return tex;
  }

  /**
   * Smoothly animates double wooden gate leaves opening/closing each frame.
   */
  public updateAnimations(dt: number): void {
    const speed = Math.min(1, dt * 6.5);
    for (const a of this.gateAnims) {
      const target = a.targetOpen ? 1.24 : 0;
      if (Math.abs(target - a.currentAngle) < 0.002) continue;
      a.currentAngle += (target - a.currentAngle) * speed;
      a.leftPivot.rotation.y = a.currentAngle;
      a.rightPivot.rotation.y = -a.currentAngle;
    }
  }

  private clearInstancedGroup(): void {
    while (this.instancedGroup.children.length > 0) {
      const child = this.instancedGroup.children[0];
      this.instancedGroup.remove(child);
      if ((child as THREE.InstancedMesh).isInstancedMesh) {
        (child as THREE.InstancedMesh).dispose();
      }
    }
  }

  private clearGatesGroup(): void {
    while (this.gatesGroup.children.length > 0) {
      const child = this.gatesGroup.children[0];
      this.gatesGroup.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (
          mesh.geometry &&
          mesh.geometry !== this.unitBoxGeom &&
          mesh.geometry !== this.unitAoPlaneGeom &&
          mesh.geometry !== this.pyramidRoofGeom &&
          mesh.geometry !== this.finialGeom
        ) {
          mesh.geometry.dispose();
        }
        const m = mesh.material;
        if (m && !this.isSharedMaterial(m)) {
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m.dispose();
        }
      });
    }
  }

  private isSharedMaterial(mat: THREE.Material | THREE.Material[]): boolean {
    if (Array.isArray(mat)) return false;
    return (
      mat === this.wallMats.rammed_earth ||
      mat === this.wallMats.brick ||
      mat === this.wallMats.stone ||
      mat === this.walkwayMats.rammed_earth ||
      mat === this.walkwayMats.brick ||
      mat === this.walkwayMats.stone ||
      mat === this.roofMats.rammed_earth ||
      mat === this.roofMats.brick ||
      mat === this.roofMats.stone ||
      mat === this.timberMat ||
      mat === this.gateDoorMat ||
      mat === this.ridgeMat ||
      mat === this.goldMat ||
      mat === this.darkArchMat ||
      mat === this.bilateralAoMat ||
      mat === this.radialAoMat
    );
  }

  private clearSelectionGroup(): void {
    while (this.selectionGroup.children.length > 0) {
      const child = this.selectionGroup.children[0];
      this.selectionGroup.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material;
        if (m && !this.isSharedMaterial(m)) {
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m.dispose();
        }
      });
    }
  }

  public dispose(): void {
    this.clearInstancedGroup();
    this.clearGatesGroup();
    this.clearSelectionGroup();
    this.unitBoxGeom.dispose();
    this.unitAoPlaneGeom.dispose();
    this.pyramidRoofGeom.dispose();
    this.finialGeom.dispose();
    for (const mat of CITY_WALL_MAT_LIST) {
      this.wallMats[mat].dispose();
      this.walkwayMats[mat].dispose();
      this.roofMats[mat].dispose();
    }
    this.timberMat.dispose();
    this.gateDoorMat.dispose();
    this.ridgeMat.dispose();
    this.goldMat.dispose();
    this.darkArchMat.dispose();
    this.bilateralAoMat.dispose();
    this.radialAoMat.dispose();
    this.plaqueTextures.forEach((tex) => tex.dispose());
    this.plaqueTextures.clear();
  }
}
