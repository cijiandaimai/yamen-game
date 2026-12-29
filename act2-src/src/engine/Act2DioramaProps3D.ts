import * as THREE from 'three';
import type { DecorProp, DecorPropKind, Point2D, RenderBuildingModel, RoadPath } from '../types/act2';
import { detectAlleysAndConnectors, PROP_PICK_EXTENTS, TerrainHeightField } from './Act2DioramaData';
import type { PbrTextureLibrary } from './Act2ProceduralTextures';

/**
 * Procedural 3D manager for:
 * 1) Terrain-hugging flagstone & dirt paths + entrance stepping stones
 * 2) Automatic cozy alleyways & hanging festive lanterns between neighboring buildings
 * 3) Composite 3-10 part decorative props (fence, arch, bridge, lantern, stone lion)
 */
export class Act2DioramaProps3D {
  public readonly root = new THREE.Group();
  private readonly pathsGroup = new THREE.Group();
  private readonly alleysGroup = new THREE.Group();
  private readonly propsGroup = new THREE.Group();

  private readonly flagstoneMat: THREE.MeshStandardMaterial;
  private readonly dirtMat: THREE.MeshStandardMaterial;
  private readonly curbMat: THREE.MeshStandardMaterial;
  private readonly timberMat: THREE.MeshStandardMaterial;
  private readonly redTimberMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly darkTileMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly wireMat: THREE.MeshStandardMaterial;
  private readonly mossMat: THREE.MeshStandardMaterial;
  private readonly fadedRedMat: THREE.MeshStandardMaterial;
  private readonly fadedBlueBrickMat: THREE.MeshStandardMaterial;
  private readonly waterDarkMat: THREE.MeshStandardMaterial;
  private readonly bannerMat: THREE.MeshStandardMaterial;
  private readonly bannerFadedMat: THREE.MeshStandardMaterial;
  private readonly unlitLanternMat: THREE.MeshStandardMaterial;
  private readonly whiteMarbleMat: THREE.MeshStandardMaterial;
  private readonly marbleTrimMat: THREE.MeshStandardMaterial;
  private readonly palaceWallMat: THREE.MeshStandardMaterial;
  private readonly glazedRoofMat: THREE.MeshStandardMaterial;
  private readonly ridgeBeigeMat: THREE.MeshStandardMaterial;
  private readonly gateVoidMat: THREE.MeshStandardMaterial;
  private readonly radialAoMat: THREE.MeshBasicMaterial;
  private readonly edgeAoMat: THREE.MeshBasicMaterial;
  private readonly lanternHaloMat: THREE.SpriteMaterial;
  private readonly unitAoPlaneGeom: THREE.PlaneGeometry;
  private readonly pickProxyMat: THREE.MeshBasicMaterial;

  private isSoftwareGl: boolean;
  private pickableObjects: THREE.Object3D[] = [];
  private pickablePropGroups: THREE.Object3D[] = [];

  constructor(isSoftwareGl: boolean, pbrLib: PbrTextureLibrary) {
    this.isSoftwareGl = isSoftwareGl;
    const flagstonePbr = pbrLib.getFlagstonePbr();
    const dirtPbr = pbrLib.getDirtRoadPbr();
    const bluestonePbr = pbrLib.getBluestonePlinthPbr();
    const darkTilePbr = pbrLib.getRoofPaintPbr('dark_tile');
    const vermilionPbr = pbrLib.getWallPaintPbr('vermilion');
    const glazedOchrePbr = pbrLib.getRoofPaintPbr('glazed_ochre');
    const woodTimberPbr = pbrLib.getWoodTimberPbr();
    const lacquerWoodPbr = pbrLib.getLacquerWoodPbr();
    const whiteMarblePbr = pbrLib.getWhiteMarblePbr();

    this.flagstoneMat = new THREE.MeshStandardMaterial({
      map: flagstonePbr.map,
      normalMap: flagstonePbr.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      bumpMap: flagstonePbr.bumpMap,
      bumpScale: 0.044,
      roughnessMap: flagstonePbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.dirtMat = new THREE.MeshStandardMaterial({
      map: dirtPbr.map,
      alphaMap: pbrLib.getDirtRoadAlphaTexture(),
      normalMap: dirtPbr.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      bumpMap: dirtPbr.bumpMap,
      bumpScale: 0.034,
      roughnessMap: dirtPbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.3,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.curbMat = new THREE.MeshStandardMaterial({
      color: '#9c9382',
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.36,
    });
    this.timberMat = new THREE.MeshStandardMaterial({
      color: '#e5d4c2',
      map: woodTimberPbr.map,
      normalMap: woodTimberPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      bumpMap: woodTimberPbr.bumpMap,
      bumpScale: 0.026,
      roughnessMap: woodTimberPbr.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 0.42,
    });
    this.redTimberMat = new THREE.MeshStandardMaterial({
      color: '#efdad4',
      map: lacquerWoodPbr.map,
      normalMap: lacquerWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      bumpMap: lacquerWoodPbr.bumpMap,
      bumpScale: 0.024,
      roughnessMap: lacquerWoodPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.58,
    });
    this.stoneMat = new THREE.MeshStandardMaterial({
      color: '#b7b0a1',
      normalMap: bluestonePbr.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      bumpMap: bluestonePbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: bluestonePbr.roughnessMap,
      roughness: 0.94,
      envMapIntensity: 0.4,
    });
    this.darkTileMat = new THREE.MeshStandardMaterial({
      color: '#394351',
      normalMap: darkTilePbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      bumpMap: darkTilePbr.bumpMap,
      bumpScale: 0.036,
      roughnessMap: darkTilePbr.roughnessMap,
      roughness: 0.94,
      envMapIntensity: 0.55,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: '#d4a64a',
      roughness: 0.34,
      metalness: 0.68,
      envMapIntensity: 1.35,
    });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#ff9c4a',
      emissive: '#ff6622',
      emissiveIntensity: 0.75,
      roughness: 0.38,
    });
    this.wireMat = new THREE.MeshStandardMaterial({ color: '#3a2b20', roughness: 0.9 });
    this.mossMat = new THREE.MeshStandardMaterial({
      color: '#536b43',
      roughness: 0.96,
      envMapIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.fadedRedMat = new THREE.MeshStandardMaterial({ color: '#75443e', roughness: 0.92, envMapIntensity: 0.32 });
    this.fadedBlueBrickMat = new THREE.MeshStandardMaterial({ color: '#777b7b', roughness: 0.94, envMapIntensity: 0.3 });
    this.waterDarkMat = new THREE.MeshStandardMaterial({
      color: '#254a52',
      roughness: 0.16,
      metalness: 0.22,
      envMapIntensity: 1.15,
    });
    this.bannerMat = new THREE.MeshStandardMaterial({
      color: '#9c242b',
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    this.bannerFadedMat = new THREE.MeshStandardMaterial({
      color: '#88655c',
      roughness: 0.94,
      side: THREE.DoubleSide,
    });
    this.unlitLanternMat = new THREE.MeshStandardMaterial({ color: '#8c7e6d', roughness: 0.9 });
    // Calibrated Hanbaiyu white marble (汉白玉须弥座) with procedural veined marble PBR maps
    this.whiteMarbleMat = new THREE.MeshStandardMaterial({
      color: '#fbf8f0',
      map: whiteMarblePbr.map,
      normalMap: whiteMarblePbr.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      bumpMap: whiteMarblePbr.bumpMap,
      bumpScale: 0.018,
      roughnessMap: whiteMarblePbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.56,
    });
    this.marbleTrimMat = new THREE.MeshStandardMaterial({
      color: '#e5dfd2',
      map: whiteMarblePbr.map,
      normalMap: whiteMarblePbr.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      bumpMap: whiteMarblePbr.bumpMap,
      bumpScale: 0.022,
      roughnessMap: whiteMarblePbr.roughnessMap,
      roughness: 0.96,
      metalness: 0.02,
      envMapIntensity: 0.5,
    });
    this.palaceWallMat = new THREE.MeshStandardMaterial({
      map: vermilionPbr.map,
      normalMap: vermilionPbr.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      bumpMap: vermilionPbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: vermilionPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });
    this.glazedRoofMat = new THREE.MeshStandardMaterial({
      map: glazedOchrePbr.map,
      normalMap: glazedOchrePbr.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      bumpMap: glazedOchrePbr.bumpMap,
      bumpScale: 0.036,
      roughnessMap: glazedOchrePbr.roughnessMap,
      roughness: 0.84,
      metalness: 0.12,
      envMapIntensity: 1.15,
    });
    this.ridgeBeigeMat = new THREE.MeshStandardMaterial({ color: '#d7cdb8', roughness: 0.78, envMapIntensity: 0.42 });
    this.gateVoidMat = new THREE.MeshStandardMaterial({ color: '#2c1d11', roughness: 0.95, envMapIntensity: 0.18 });
    this.radialAoMat = new THREE.MeshBasicMaterial({
      map: pbrLib.getRadialContactAoTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.edgeAoMat = new THREE.MeshBasicMaterial({
      map: pbrLib.getEdgeContactAoTexture(),
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.lanternHaloMat = new THREE.SpriteMaterial({
      map: pbrLib.getWarmGlowSpriteTexture(),
      color: '#ffab55',
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      visible: false,
    });
    this.unitAoPlaneGeom = new THREE.PlaneGeometry(1, 1);
    this.unitAoPlaneGeom.rotateX(-Math.PI / 2);
    // Invisible raycast-only proxy material: skips WebGL draw & lighting while responding to Three.js Raycaster
    this.pickProxyMat = new THREE.MeshBasicMaterial({
      visible: false,
      depthWrite: false,
      colorWrite: false,
      side: THREE.DoubleSide,
    });

    this.root.add(this.pathsGroup, this.alleysGroup, this.propsGroup);
  }

  public setLightingMood(nightGlowIntensity: number, snowFactor: number, warmHaloOpacity = 0): void {
    this.lanternGlowMat.emissiveIntensity = nightGlowIntensity;
    this.lanternHaloMat.opacity = warmHaloOpacity;
    this.lanternHaloMat.visible = warmHaloOpacity > 0.01;
    if (snowFactor > 0.5) {
      this.darkTileMat.color.set('#b8c4d1');
    } else {
      this.darkTileMat.color.set('#394351');
    }
  }

  public setCastShadows(enabled: boolean): void {
    this.isSoftwareGl = !enabled;
    this.propsGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.castShadow && !enabled) {
        m.castShadow = false;
      }
    });
  }

  public refreshPbrMaps(pbrLib: PbrTextureLibrary): void {
    const flagstonePbr = pbrLib.getFlagstonePbr();
    const dirtPbr = pbrLib.getDirtRoadPbr();
    const bluestonePbr = pbrLib.getBluestonePlinthPbr();
    const darkTilePbr = pbrLib.getRoofPaintPbr('dark_tile');
    const vermilionPbr = pbrLib.getWallPaintPbr('vermilion');
    const glazedOchrePbr = pbrLib.getRoofPaintPbr('glazed_ochre');
    const woodTimberPbr = pbrLib.getWoodTimberPbr();
    const lacquerWoodPbr = pbrLib.getLacquerWoodPbr();
    const whiteMarblePbr = pbrLib.getWhiteMarblePbr();

    const bindFull = (mat: THREE.MeshStandardMaterial, pbr: ReturnType<PbrTextureLibrary['getFlagstonePbr']>) => {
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

    bindFull(this.flagstoneMat, flagstonePbr);
    bindFull(this.dirtMat, dirtPbr);
    this.dirtMat.alphaMap = pbrLib.getDirtRoadAlphaTexture();
    this.dirtMat.needsUpdate = true;
    bindDetail(this.curbMat, bluestonePbr);
    bindFull(this.timberMat, woodTimberPbr);
    bindFull(this.redTimberMat, lacquerWoodPbr);
    bindDetail(this.stoneMat, bluestonePbr);
    bindDetail(this.darkTileMat, darkTilePbr);
    bindFull(this.palaceWallMat, vermilionPbr);
    bindFull(this.glazedRoofMat, glazedOchrePbr);
    bindFull(this.whiteMarbleMat, whiteMarblePbr);
    bindFull(this.marbleTrimMat, whiteMarblePbr);
  }

  public getPickableObjects(): THREE.Object3D[] {
    return this.pickableObjects;
  }

  public getPickablePropGroups(): THREE.Object3D[] {
    return this.pickablePropGroups;
  }

  public sync(
    paths: RoadPath[],
    props: DecorProp[],
    models: RenderBuildingModel[],
    terrain: TerrainHeightField,
  ): void {
    this.clearGroup(this.pathsGroup);
    this.clearGroup(this.alleysGroup);
    this.clearGroup(this.propsGroup);
    this.pickableObjects = [];
    this.pickablePropGroups = [];

    // 1) Render user-drawn paths hugging terrain
    for (const path of paths) {
      const mesh = this.buildTerrainRibbon(path, terrain);
      if (mesh) {
        this.pathsGroup.add(mesh);
        this.pickableObjects.push(mesh);
      }
    }

    // 2) Auto-detected cozy alleys + door-to-road stepping-stone connectors
    const { alleys, connectors } = detectAlleysAndConnectors(models, paths);
    for (const alley of alleys) {
      this.alleysGroup.add(this.buildAlleyDetail(alley, terrain));
    }
    for (const conn of connectors) {
      this.alleysGroup.add(this.buildSteppingConnector(conn.from, conn.to, terrain));
    }

    // 3) Render composite decorative props sitting flush on terrain + grounded contact AO
    for (const prop of props) {
      const group = this.buildDecorPropMesh(prop, terrain);
      this.propsGroup.add(group);
      group.updateMatrixWorld(true);
      this.pickableObjects.push(group);
      this.pickablePropGroups.push(group);

      const aoPad = this.buildPropContactAo(prop, terrain);
      if (aoPad) {
        this.propsGroup.add(aoPad);
      }
    }
  }

  private buildTerrainRibbon(path: RoadPath, terrain: TerrainHeightField): THREE.Group | null {
    const pts = path.points;
    if (pts.length < 2) return null;

    // Resample every ~1.1m so ribbon follows sculpted terrain hills smoothly
    const sampled: Point2D[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(d / 1.15));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        sampled.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    }
    if (sampled.length < 2) return null;

    // Widen dirt ribbon softly so feathered alpha borders blend naturally without narrowing the track
    const halfW = path.style === 'dirt' ? path.width * 0.62 : path.width * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accumLen = 0;

    for (let i = 0; i < sampled.length; i++) {
      const p = sampled[i];
      const prev = sampled[Math.max(0, i - 1)];
      const next = sampled[Math.min(sampled.length - 1, i + 1)];
      if (i > 0) {
        accumLen += Math.hypot(p.x - prev.x, p.z - prev.z);
      }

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

      const elev = path.elevation ?? 0;
      const ly = Math.max(-0.18, terrain.getHeight(lx, lz)) + 0.045 + elev;
      const ry = Math.max(-0.18, terrain.getHeight(rx, rz)) + 0.045 + elev;

      positions.push(lx, ly, lz, rx, ry, rz);
      uvs.push(0, accumLen * 0.35, 1, accumLen * 0.35);

      if (i < sampled.length - 1) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const g = new THREE.Group();
    g.userData.pathId = path.id;
    const ribbon = new THREE.Mesh(
      geom,
      path.style === 'flagstone' ? this.flagstoneMat : this.dirtMat,
    );
    ribbon.receiveShadow = true;
    ribbon.renderOrder = 2;
    ribbon.userData.pathId = path.id;
    g.add(ribbon);

    // For flagstone paths, add delicate stone edge curbs at intervals
    if (path.style === 'flagstone') {
      const stoneCount = Math.min(48, Math.floor(sampled.length / 2));
      const elev = path.elevation ?? 0;
      for (let i = 0; i < sampled.length; i += Math.max(2, Math.floor(sampled.length / Math.max(1, stoneCount)))) {
        const p = sampled[i];
        const next = sampled[Math.min(sampled.length - 1, i + 1)];
        const ang = Math.atan2(next.z - p.z, next.x - p.x);
        const y = Math.max(-0.18, terrain.getHeight(p.x, p.z)) + 0.05 + elev;
        const nx = -Math.sin(ang);
        const nz = Math.cos(ang);
        for (const side of [-1, 1]) {
          const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.16), this.curbMat);
          curb.position.set(p.x + nx * (halfW + 0.04) * side, y, p.z + nz * (halfW + 0.04) * side);
          curb.rotation.y = -ang;
          curb.userData.pathId = path.id;
          g.add(curb);
        }
      }
    }

    return g;
  }

  private buildAlleyDetail(
    alley: {
      x: number;
      z: number;
      width: number;
      depth: number;
      wireStart: Point2D;
      wireEnd: Point2D;
      wireY: number;
    },
    terrain: TerrainHeightField,
  ): THREE.Group {
    const g = new THREE.Group();
    const gy = terrain.getHeight(alley.x, alley.z);

    // Warm stone alley courtyard paving
    const pave = new THREE.Mesh(
      new THREE.BoxGeometry(alley.width, 0.07, alley.depth),
      this.flagstoneMat,
    );
    pave.position.set(alley.x, gy + 0.035, alley.z);
    pave.receiveShadow = true;
    pave.renderOrder = 2;
    g.add(pave);

    // Overhead festive lantern wire spanning between neighboring eaves
    const dx = alley.wireEnd.x - alley.wireStart.x;
    const dz = alley.wireEnd.z - alley.wireStart.z;
    const span = Math.hypot(dx, dz);
    if (span >= 0.8 && span <= 5.2) {
      const midX = (alley.wireStart.x + alley.wireEnd.x) * 0.5;
      const midZ = (alley.wireStart.z + alley.wireEnd.z) * 0.5;
      const y = gy + Math.max(2.3, alley.wireY);
      const wire = new THREE.Mesh(new THREE.BoxGeometry(span, 0.03, 0.03), this.wireMat);
      wire.position.set(midX, y, midZ);
      wire.rotation.y = -Math.atan2(dz, dx);
      g.add(wire);

      const lanternCount = span >= 2.8 ? 2 : 1;
      for (let i = 0; i < lanternCount; i++) {
        const t = (i + 1) / (lanternCount + 1);
        const lx = alley.wireStart.x + dx * t;
        const lz = alley.wireStart.z + dz * t;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), this.lanternGlowMat);
        orb.scale.set(0.92, 1.18, 0.92);
        orb.position.set(lx, y - 0.24, lz);
        g.add(orb);
      }
    }

    return g;
  }

  private buildSteppingConnector(from: Point2D, to: Point2D, terrain: TerrainHeightField): THREE.Group {
    const g = new THREE.Group();
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(2, Math.min(8, Math.round(dist / 0.72)));
    const ang = Math.atan2(dz, dx);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = from.x + dx * t;
      const z = from.z + dz * t;
      const y = Math.max(-0.18, terrain.getHeight(x, z)) + 0.04;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.84), this.curbMat);
      slab.position.set(x, y, z);
      slab.rotation.y = -ang;
      slab.receiveShadow = true;
      g.add(slab);
    }
    return g;
  }

  private getPropAoFootprint(kind: DecorPropKind): [number, number] {
    switch (kind) {
      case 'fence':
        return [3.6, 1.35];
      case 'arch':
        return [4.8, 2.2];
      case 'bridge':
        return [6.8, 3.6];
      case 'lantern':
        return [1.65, 1.65];
      case 'screen_wall':
        return [6.8, 2.5];
      case 'flagpole':
        return [1.9, 1.9];
      case 'festoon_gate':
        return [4.6, 2.5];
      case 'well':
        return [3.1, 3.1];
      case 'palace_meridian_gate':
        return [17.8, 11.2];
      case 'palace_terrace_3tier':
        return [27.6, 35.6];
      case 'palace_huabiao':
        return [1.85, 1.85];
      case 'palace_corner_tower':
        return [6.6, 6.6];
      case 'lion':
      default:
        return [1.85, 2.15];
    }
  }

  private buildPropContactAo(prop: DecorProp, terrain: TerrainHeightField): THREE.Mesh | null {
    const elev = prop.elevation ?? 0;
    if (elev < -0.35 || elev > 5.2) return null;
    const sc = Math.max(0.5, Math.min(2.0, prop.scale || 1));
    const gy =
      prop.kind === 'bridge'
        ? Math.max(-0.28, terrain.getHeight(prop.x, prop.z))
        : terrain.getHeight(prop.x, prop.z);
    const [fw, fd] = this.getPropAoFootprint(prop.kind);
    const spread = 1 + Math.max(0, elev) * 0.14;
    const ao = new THREE.Mesh(this.unitAoPlaneGeom, this.radialAoMat);
    ao.position.set(prop.x, gy + 0.022, prop.z);
    ao.rotation.y = prop.rot;
    ao.scale.set(fw * sc * spread, 1, fd * sc * spread);
    ao.renderOrder = 1;
    ao.raycast = () => {};
    return ao;
  }

  public buildDecorPropMesh(prop: DecorProp, terrain: TerrainHeightField): THREE.Group {
    const g = this.createCompositeProp(prop.kind, Boolean(prop.ruined));
    const gy =
      prop.kind === 'bridge'
        ? Math.max(-0.28, terrain.getHeight(prop.x, prop.z))
        : terrain.getHeight(prop.x, prop.z);
    const elev = prop.elevation ?? 0;
    const sc = Math.max(0.5, Math.min(2.0, prop.scale || 1));
    const rot = typeof prop.rot === 'number' && Number.isFinite(prop.rot) ? prop.rot : 0;
    g.position.set(prop.x, gy + elev, prop.z);
    g.rotation.y = rot;
    g.scale.setScalar(sc);

    // Add an invisible expanded raycast proxy bounding box covering full prop/bridge length, width & height.
    // Planar margin is converted into local units (`padPlanar / sc`) so world padding stays consistent across scales.
    const ext = PROP_PICK_EXTENTS[prop.kind];
    if (ext) {
      const localW = (ext.halfX + ext.padPlanar / sc) * 2;
      const localD = (ext.halfZ + ext.padPlanar / sc) * 2;
      const localH = Math.max(0.8, ext.maxY - ext.minY);
      const proxyMesh = new THREE.Mesh(
        new THREE.BoxGeometry(localW, localH, localD),
        this.pickProxyMat,
      );
      proxyMesh.position.set(0, (ext.minY + ext.maxY) * 0.5, 0);
      proxyMesh.castShadow = false;
      proxyMesh.receiveShadow = false;
      proxyMesh.userData.isPickProxy = true;
      g.add(proxyMesh);
    }

    g.traverse((obj) => {
      obj.userData.propId = prop.id;
      obj.userData.propKind = prop.kind;
    });
    g.updateMatrixWorld(true);
    return g;
  }

  /** Composite 4–10 part procedural ancient Chinese props */
  public createCompositeProp(kind: DecorPropKind, ruined = false): THREE.Group {
    const g = new THREE.Group();
    const cast = !this.isSoftwareGl;
    const redMat = ruined ? this.fadedRedMat : this.redTimberMat;
    const glowMat = ruined ? this.unlitLanternMat : this.lanternGlowMat;

    if (kind === 'fence') {
      // 3 timber posts + stone footings + 2 horizontal mortise rails
      for (const px of [-1.2, 0, 1.2]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), this.stoneMat);
        foot.position.set(px, 0.07, 0);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), this.timberMat);
        post.position.set(px, 0.58, 0);
        post.castShadow = cast;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 4), this.timberMat);
        cap.position.set(px, 1.16, 0);
        cap.rotation.y = Math.PI / 4;
        g.add(foot, post, cap);
      }
      for (const ry of [0.38, 0.82]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.09, 0.07), this.timberMat);
        rail.position.set(0, ry, 0);
        rail.castShadow = cast;
        g.add(rail);
      }
      return g;
    }

    if (kind === 'arch') {
      // Ancient Chinese Wooden/Stone Archway (牌坊)
      for (const sx of [-1.55, 1.55]) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.45, 0.56), this.stoneMat);
        base.position.set(sx, 0.225, 0);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 10), this.redTimberMat);
        pillar.position.set(sx, 2.05, 0);
        pillar.castShadow = cast;
        const sideEave = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.72), this.darkTileMat);
        sideEave.position.set(sx * 1.15, 3.45, 0);
        g.add(base, pillar, sideEave);

        // Twin hanging palace lanterns
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.lanternGlowMat);
        lantern.scale.set(0.9, 1.2, 0.9);
        lantern.position.set(sx * 0.72, 2.72, 0.28);
        g.add(lantern);
      }
      const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 0.28), this.redTimberMat);
      lowerBeam.position.set(0, 3.15, 0);
      const plaqueBoard = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.56, 0.18), this.goldMat);
      plaqueBoard.position.set(0, 3.65, 0);
      const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.26, 0.34), this.timberMat);
      upperBeam.position.set(0, 3.98, 0);
      // Crown gable roof
      const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.16, 0.9), this.darkTileMat);
      roofL.position.set(0, 4.35, 0.36);
      roofL.rotation.x = 0.42;
      roofL.castShadow = cast;
      const roofR = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.16, 0.9), this.darkTileMat);
      roofR.position.set(0, 4.35, -0.36);
      roofR.rotation.x = -0.42;
      roofR.castShadow = cast;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 0.2), this.goldMat);
      ridge.position.set(0, 4.62, 0);
      g.add(lowerBeam, plaqueBoard, upperBeam, roofL, roofR, ridge);
      return g;
    }

    if (kind === 'bridge') {
      // Curved Stone Arch Footbridge (石拱桥) spanning 5.8m along X with carved voussoir ribs & stepped aprons
      const segs = 9;
      const span = 5.8;
      const archRise = 1.05;
      for (let i = 0; i < segs; i++) {
        const t = (i + 0.5) / segs;
        const x = (t - 0.5) * span;
        const y = Math.sin(t * Math.PI) * archRise;
        const slope = Math.cos(t * Math.PI) * (Math.PI * archRise / span);
        const rotZ = Math.atan(slope);

        const deck = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.14, 0.24, 2.3), this.stoneMat);
        deck.position.set(x, y + 0.12, 0);
        deck.rotation.z = rotZ;
        deck.castShadow = cast;
        deck.receiveShadow = true;
        g.add(deck);

        // Recessed darker underside stone arch soffit rib (gives rich shadow depth under the bridge arch)
        const soffit = new THREE.Mesh(
          new THREE.BoxGeometry(span / segs + 0.1, 0.14, 2.08),
          this.curbMat,
        );
        soffit.position.set(x, y - 0.04, 0);
        soffit.rotation.z = rotZ;
        soffit.receiveShadow = true;
        g.add(soffit);

        // Carved stone balustrades + top coping rail + lotus-bud posts
        for (const sz of [-1.06, 1.06]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.1, 0.48, 0.13), this.curbMat);
          rail.position.set(x, y + 0.46, sz);
          rail.rotation.z = rotZ;
          rail.castShadow = cast;
          g.add(rail);

          const coping = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.12, 0.08, 0.19), this.stoneMat);
          coping.position.set(x, y + 0.72, sz);
          coping.rotation.z = rotZ;
          g.add(coping);

          if (i % 2 === 0 || i === segs - 1) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.18), this.stoneMat);
            post.position.set(x, y + 0.56, sz);
            post.castShadow = cast;
            const collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.22), this.curbMat);
            collar.position.set(x, y + 0.94, sz);
            const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), this.stoneMat);
            finial.scale.set(0.95, 1.15, 0.95);
            finial.position.set(x, y + 1.04, sz);
            g.add(post, collar, finial);
          }
        }
      }
      // Stone abutments plunging below water + stepped entrance stone aprons & mossy water-line blocks
      for (const side of [-1, 1]) {
        const sx = side * span * 0.48;
        const abut = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.65, 2.52), this.curbMat);
        abut.position.set(sx, -0.66, 0);
        abut.receiveShadow = true;
        g.add(abut);

        const apron = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 2.34), this.stoneMat);
        apron.position.set(side * (span * 0.5 + 0.22), 0.06, 0);
        apron.receiveShadow = true;
        g.add(apron);

        const mossTrim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 2.56), this.mossMat);
        mossTrim.position.set(sx, -0.22, 0);
        g.add(mossTrim);
      }
      return g;
    }

    if (kind === 'lantern') {
      // Tall Stone-Base Ancient Street Lantern (宫灯柱 — small prop, castShadow OFF)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.34, 6), this.stoneMat);
      base.position.set(0, 0.17, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.25, 8), redMat);
      pole.position.set(0, 1.45, 0);
      if (ruined) pole.rotation.z = 0.08;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), this.timberMat);
      arm.position.set(0.26, 2.48, 0);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.42, 6), glowMat);
      glow.position.set(0.54, 2.18, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 6), this.darkTileMat);
      cap.position.set(0.54, 2.48, 0);
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 0.26, 6), this.goldMat);
      tassel.position.set(0.54, 1.84, 0);
      g.add(base, pole, arm, glow, cap, tassel);
      if (!ruined) {
        const halo = new THREE.Sprite(this.lanternHaloMat);
        halo.position.set(0.54, 2.18, 0);
        halo.scale.set(1.45, 1.45, 1);
        halo.raycast = () => {};
        g.add(halo);
      }
      return g;
    }

    if (kind === 'screen_wall') {
      // Yamen Spirit Screen Wall (照壁 / 影壁)
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.42, 1.05), this.stoneMat);
      plinth.position.set(0, 0.21, 0);
      plinth.receiveShadow = true;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(5.1, 2.35, 0.56),
        ruined ? this.fadedBlueBrickMat : this.curbMat,
      );
      body.position.set(0, 1.56, 0);
      body.castShadow = cast;
      body.receiveShadow = true;
      // Central relief medallion frame (影壁心)
      const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.48, 0.64), this.stoneMat);
      frameOuter.position.set(0, 1.56, 0);
      const reliefCenter = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.12, 0.68),
        ruined ? this.fadedRedMat : this.redTimberMat,
      );
      reliefCenter.position.set(0, 1.56, 0);
      const reliefEmblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), this.goldMat);
      reliefEmblem.scale.set(1.25, 0.9, 0.22);
      reliefEmblem.position.set(0, 1.56, 0.34);
      // Double-slope coping tile roof
      const roofF = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.16, 0.72), this.darkTileMat);
      roofF.position.set(0, 2.86, 0.26);
      roofF.rotation.x = 0.38;
      roofF.castShadow = cast;
      const roofB = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.16, 0.72), this.darkTileMat);
      roofB.position.set(0, 2.86, -0.26);
      roofB.rotation.x = -0.38;
      roofB.castShadow = cast;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(5.72, 0.16, 0.18), this.stoneMat);
      ridge.position.set(0, 3.04, 0);
      g.add(plinth, body, frameOuter, reliefCenter, reliefEmblem, roofF, roofB, ridge);

      if (ruined) {
        // Moss streaks, cracked tile cap & fallen brick rubble
        const moss1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.6), this.mossMat);
        moss1.position.set(-1.55, 0.72, 0.02);
        const moss2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.6), this.mossMat);
        moss2.position.set(1.65, 0.66, 0.02);
        const rubble = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.38), this.fadedBlueBrickMat);
        rubble.position.set(2.3, 0.11, 0.65);
        rubble.rotation.y = 0.4;
        g.add(moss1, moss2, rubble);
      }
      return g;
    }

    if (kind === 'flagpole') {
      // Yamen Flagpole (衙前旗杆 — slender small prop, castShadow OFF)
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.92), this.curbMat);
      plinth.position.set(0, 0.14, 0);
      for (const sx of [-0.22, 0.22]) {
        const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.46), this.stoneMat);
        clamp.position.set(sx, 0.85, 0);
        g.add(clamp);
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 6.2, 8), redMat);
      mast.position.set(0, 3.25, 0);
      if (ruined) {
        mast.rotation.z = 0.07;
        mast.rotation.x = 0.04;
      }
      const dou = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.46), this.timberMat);
      dou.position.set(ruined ? -0.18 : 0, 5.25, 0);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.goldMat);
      finial.position.set(ruined ? -0.22 : 0, 6.4, 0);
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 1.65),
        ruined ? this.bannerFadedMat : this.bannerMat,
      );
      banner.position.set(ruined ? 0.34 : 0.54, 4.95, 0);
      if (ruined) banner.rotation.z = -0.18;
      g.add(plinth, mast, dou, finial, banner);
      return g;
    }

    if (kind === 'festoon_gate') {
      // Festooned Gate (垂花门) separating outer/inner yamen courts
      for (const sx of [-1.45, 1.45]) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.3, 8), this.stoneMat);
        drum.position.set(sx, 0.15, 0);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.9, 10), redMat);
        pillar.position.set(sx, 1.65, 0);
        pillar.castShadow = cast;
        // Iconic hanging lotus-bud pendant posts (垂莲柱)
        const pendant = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.72, 8), redMat);
        pendant.position.set(sx * 0.85, 2.38, 0.62);
        const lotusBud = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 8), this.goldMat);
        lotusBud.rotation.x = Math.PI;
        lotusBud.position.set(sx * 0.85, 1.94, 0.62);
        g.add(drum, pillar, pendant, lotusBud);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 0.28), redMat);
      beam.position.set(0, 2.86, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 0.16), this.goldMat);
      lintel.position.set(0, 2.65, 0.62);
      if (ruined) lintel.rotation.z = 0.08;
      const roofF = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.16, 1.25), this.darkTileMat);
      roofF.position.set(0, 3.36, 0.48);
      roofF.rotation.x = 0.42;
      roofF.castShadow = cast;
      const roofB = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.16, 1.25), this.darkTileMat);
      roofB.position.set(0, 3.36, -0.48);
      roofB.rotation.x = -0.42;
      roofB.castShadow = cast;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.18, 0.22), this.stoneMat);
      ridge.position.set(0, 3.74, 0);
      g.add(beam, lintel, roofF, roofB, ridge);
      if (ruined) {
        const moss = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.55), this.mossMat);
        moss.position.set(-0.9, 3.45, 0.45);
        moss.rotation.x = 0.42;
        g.add(moss);
      }
      return g;
    }

    if (kind === 'well') {
      // Ancient Octagonal Stone Courtyard Well (庭院古水井)
      const apron = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.22, 0.14, 8), this.curbMat);
      apron.position.set(0, 0.07, 0);
      apron.receiveShadow = true;
      const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.72, 8), this.stoneMat);
      curb.position.set(0, 0.46, 0);
      curb.castShadow = cast;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 8), this.waterDarkMat);
      water.position.set(0, 0.79, 0);
      // Twin windlass posts + crossbar + wooden bucket
      for (const sx of [-0.66, 0.66]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.62, 0.11), this.timberMat);
        post.position.set(sx, 1.12, 0);
        if (ruined && sx < 0) post.rotation.z = 0.1;
        post.castShadow = cast;
        g.add(post);
      }
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.42, 8), this.timberMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, 1.42, 0);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.24, 8), this.timberMat);
      bucket.position.set(0.12, 1.04, 0);
      // Tiny pitched roof hood over well
      const hoodL = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.62), this.darkTileMat);
      hoodL.position.set(0, 1.98, 0.22);
      hoodL.rotation.x = 0.42;
      const hoodR = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.62), this.darkTileMat);
      hoodR.position.set(0, 1.98, -0.22);
      hoodR.rotation.x = -0.42;
      g.add(apron, curb, water, roller, bucket, hoodL, hoodR);
      if (ruined) {
        const moss = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.28, 0.22), this.mossMat);
        moss.position.set(0.32, 0.34, 0.66);
        g.add(moss);
      }
      return g;
    }

    if (kind === 'palace_terrace_3tier') {
      // Grounded 4-side wall-root contact AO skirt around bottom 26m x 34m Hanbaiyu marble terrace
      const aoFeather = 1.25;
      const aoEdges: Array<{ w: number; d: number; x: number; z: number; ry: number }> = [
        { w: 26 + aoFeather * 1.4, d: aoFeather, x: 0, z: 17 + aoFeather * 0.5, ry: 0 },
        { w: 26 + aoFeather * 1.4, d: aoFeather, x: 0, z: -(17 + aoFeather * 0.5), ry: Math.PI },
        { w: 34 + aoFeather * 1.4, d: aoFeather, x: 13 + aoFeather * 0.5, z: 0, ry: Math.PI / 2 },
        { w: 34 + aoFeather * 1.4, d: aoFeather, x: -(13 + aoFeather * 0.5), z: 0, ry: -Math.PI / 2 },
      ];
      for (const e of aoEdges) {
        const strip = new THREE.Mesh(this.unitAoPlaneGeom, this.edgeAoMat);
        strip.position.set(e.x, 0.025, e.z);
        strip.rotation.y = e.ry;
        strip.scale.set(e.w, 1, e.d);
        strip.renderOrder = 1;
        strip.raycast = () => {};
        g.add(strip);
      }

      // Three-Tier White Marble Sumi Terrace + Imperial Danbi Ramp (receiveShadow only, castShadow OFF)
      const tiers: Array<{ w: number; d: number; y: number; topY: number }> = [
        { w: 26, d: 34, y: 0.425, topY: 0.85 },
        { w: 22, d: 30, y: 1.275, topY: 1.7 },
        { w: 18, d: 26, y: 2.125, topY: 2.55 },
      ];
      for (const tier of tiers) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(tier.w, 0.85, tier.d), this.whiteMarbleMat);
        body.position.set(0, tier.y, 0);
        body.receiveShadow = true;
        g.add(body);

        // Recessed marble molding band for crisp tier silhouette
        const waist = new THREE.Mesh(
          new THREE.BoxGeometry(tier.w + 0.18, 0.14, tier.d + 0.18),
          this.marbleTrimMat,
        );
        waist.position.set(0, tier.topY - 0.07, 0);
        waist.receiveShadow = true;
        g.add(waist);

        // Perimeter low-poly marble balustrade rails + corner/edge posts (6 per side)
        const railY = tier.topY + 0.24;
        const hw = tier.w * 0.5 - 0.16;
        const hd = tier.d * 0.5 - 0.16;
        const railE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, tier.d - 0.4), this.whiteMarbleMat);
        railE.position.set(hw, railY, 0);
        const railW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, tier.d - 0.4), this.whiteMarbleMat);
        railW.position.set(-hw, railY, 0);
        const railN = new THREE.Mesh(new THREE.BoxGeometry(tier.w - 0.4, 0.32, 0.14), this.whiteMarbleMat);
        railN.position.set(0, railY, -hd);
        // Split south rail around central Imperial Danbi ramp
        const sideSpan = Math.max(1.0, (tier.w - 6.8) * 0.5);
        const railSL = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, 0.32, 0.14), this.whiteMarbleMat);
        railSL.position.set(-hw + sideSpan * 0.5, railY, hd);
        const railSR = new THREE.Mesh(new THREE.BoxGeometry(sideSpan, 0.32, 0.14), this.whiteMarbleMat);
        railSR.position.set(hw - sideSpan * 0.5, railY, hd);
        g.add(railE, railW, railN, railSL, railSR);

        // Low-poly wangzhu posts (6 evenly spaced along long edges + corners)
        for (let i = 0; i < 6; i++) {
          const t = i / 5;
          const pz = -hd + t * (hd * 2);
          for (const sx of [-hw, hw]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.22), this.whiteMarbleMat);
            post.position.set(sx, tier.topY + 0.275, pz);
            g.add(post);
          }
        }
      }

      // South Central Imperial Danbi Ramp (丹陛御路斜坡 + 两侧阶梯栏板)
      const danbi = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 5.4), this.marbleTrimMat);
      danbi.position.set(0, 1.32, 15.1);
      danbi.rotation.x = 0.46;
      danbi.receiveShadow = true;
      g.add(danbi);

      // Carved central dragon-cloud gold-tinted relief strip on Danbi
      const danbiRelief = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 4.9), this.whiteMarbleMat);
      danbiRelief.position.set(0, 1.44, 15.12);
      danbiRelief.rotation.x = 0.46;
      danbiRelief.receiveShadow = true;
      g.add(danbiRelief);

      for (const sx of [-2.4, 2.4]) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 5.4), this.whiteMarbleMat);
        stair.position.set(sx, 1.3, 15.1);
        stair.rotation.x = 0.46;
        stair.receiveShadow = true;
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 5.4), this.whiteMarbleMat);
        cheek.position.set(sx + (sx > 0 ? 0.78 : -0.78), 1.56, 15.1);
        cheek.rotation.x = 0.46;
        g.add(stair, cheek);
      }

      // North, East & West access stair ramps
      const northRamp = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 5.2), this.whiteMarbleMat);
      northRamp.position.set(0, 1.3, -15.0);
      northRamp.rotation.x = -0.46;
      northRamp.receiveShadow = true;
      const eastRamp = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.24, 3.0), this.whiteMarbleMat);
      eastRamp.position.set(11.1, 1.3, 0);
      eastRamp.rotation.z = -0.46;
      eastRamp.receiveShadow = true;
      const westRamp = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.24, 3.0), this.whiteMarbleMat);
      westRamp.position.set(-11.1, 1.3, 0);
      westRamp.rotation.z = 0.46;
      westRamp.receiveShadow = true;
      g.add(northRamp, eastRamp, westRamp);
      return g;
    }

    if (kind === 'palace_meridian_gate') {
      // Meridian Gate / Five-Phoenix Towers (午门 U 形五凤楼)
      // Central bastion platform + twin forward-projecting U-wings (castShadow ON for main structure)
      const centerBase = new THREE.Mesh(new THREE.BoxGeometry(16, 4.4, 5.2), this.palaceWallMat);
      centerBase.position.set(0, 2.2, 0);
      centerBase.castShadow = cast;
      centerBase.receiveShadow = true;
      const centerCornice = new THREE.Mesh(new THREE.BoxGeometry(16.3, 0.28, 5.5), this.whiteMarbleMat);
      centerCornice.position.set(0, 4.42, 0);
      centerCornice.receiveShadow = true;
      g.add(centerBase, centerCornice);

      for (const sx of [-6.2, 6.2]) {
        const wingBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.2, 6.2), this.palaceWallMat);
        wingBase.position.set(sx, 2.1, 3.2);
        wingBase.castShadow = cast;
        wingBase.receiveShadow = true;
        const wingCornice = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.24, 6.44), this.whiteMarbleMat);
        wingCornice.position.set(sx, 4.22, 3.2);
        g.add(wingBase, wingCornice);
      }

      // 3 dark central portal arches (三门洞)
      for (const px of [-3.5, 0, 3.5]) {
        const archW = px === 0 ? 2.1 : 1.7;
        const archH = px === 0 ? 2.8 : 2.5;
        const voidMesh = new THREE.Mesh(new THREE.BoxGeometry(archW, archH, 5.34), this.gateVoidMat);
        voidMesh.position.set(px, archH * 0.5, 0);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(archW + 0.34, 0.22, 5.44), this.whiteMarbleMat);
        lintel.position.set(px, archH + 0.1, 0);
        g.add(voidMesh, lintel);
      }

      // Central main hall atop bastion (主楼 + 重檐琉璃顶)
      const mainHall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.6, 3.4), this.palaceWallMat);
      mainHall.position.set(0, 5.75, 0);
      mainHall.castShadow = cast;
      mainHall.receiveShadow = true;
      g.add(mainHall);

      // Lower & upper glazed double-eave pitched roof over central hall
      for (const [ry, rW, rD, slopeZ] of [
        [6.65, 12.2, 2.5, 1.05],
        [7.68, 11.4, 2.6, 1.0],
      ] as Array<[number, number, number, number]>) {
        const rF = new THREE.Mesh(new THREE.BoxGeometry(rW, 0.16, rD), this.glazedRoofMat);
        rF.position.set(0, ry, slopeZ);
        rF.rotation.x = 0.42;
        rF.castShadow = cast;
        const rB = new THREE.Mesh(new THREE.BoxGeometry(rW, 0.16, rD), this.glazedRoofMat);
        rB.position.set(0, ry, -slopeZ);
        rB.rotation.x = -0.42;
        rB.castShadow = cast;
        g.add(rF, rB);
      }
      const mainRidge = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 0.26), this.ridgeBeigeMat);
      mainRidge.position.set(0, 8.22, 0);
      g.add(mainRidge);
      for (const rx of [-5.5, 5.5]) {
        const chiwen = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.44, 6), this.goldMat);
        chiwen.position.set(rx, 8.46, 0);
        g.add(chiwen);
      }

      // 4 wing pyramidal square pavilions (两翼四座重檐方亭)
      for (const sx of [-6.2, 6.2]) {
        for (const sz of [0.7, 5.3]) {
          const pavWall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), this.palaceWallMat);
          pavWall.position.set(sx, 5.25, sz);
          const pavRoofLow = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.95, 4), this.glazedRoofMat);
          pavRoofLow.rotation.y = Math.PI / 4;
          pavRoofLow.position.set(sx, 6.18, sz);
          const pavRoofTop = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.35, 4), this.glazedRoofMat);
          pavRoofTop.rotation.y = Math.PI / 4;
          pavRoofTop.position.set(sx, 7.02, sz);
          const pavFinial = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 6), this.goldMat);
          pavFinial.position.set(sx, 7.74, sz);
          g.add(pavWall, pavRoofLow, pavRoofTop, pavFinial);
        }
      }
      return g;
    }

    if (kind === 'palace_huabiao') {
      // White Marble Huabiao Column (汉白玉华表 — small ornament, castShadow OFF)
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 1.1), this.whiteMarbleMat);
      base.position.set(0, 0.275, 0);
      base.receiveShadow = true;
      const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.16, 0.86), this.marbleTrimMat);
      baseTrim.position.set(0, 0.62, 0);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 4.4, 8),
        this.whiteMarbleMat,
      );
      shaft.position.set(0, 2.86, 0);
      const cloudWing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.14), this.whiteMarbleMat);
      cloudWing.position.set(0, 4.42, 0);
      const basin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.3, 0.18, 8),
        this.whiteMarbleMat,
      );
      basin.position.set(0, 5.12, 0);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), this.whiteMarbleMat);
      finial.position.set(0, 5.36, 0);
      g.add(base, baseTrim, shaft, cloudWing, basin, finial);
      return g;
    }

    if (kind === 'palace_corner_tower') {
      // Forbidden City Cross-Roof Corner Tower (故宫十字重檐角楼)
      const bastion = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.6, 5.2), this.palaceWallMat);
      bastion.position.set(0, 2.8, 0);
      bastion.castShadow = cast;
      bastion.receiveShadow = true;
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(5.46, 0.32, 5.46), this.whiteMarbleMat);
      parapet.position.set(0, 5.64, 0);
      parapet.receiveShadow = true;
      g.add(bastion, parapet);

      // Cross-shaped double-tier vermilion halls
      const bodyX = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.4, 2.2), this.palaceWallMat);
      bodyX.position.set(0, 6.88, 0);
      const bodyZ = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 3.6), this.palaceWallMat);
      bodyZ.position.set(0, 6.88, 0);
      g.add(bodyX, bodyZ);

      // Lower & upper cross-hip glazed roofs (上下双层十字歇山简模)
      for (const [ry, spanLong, spanShort, slopeOff, castLayer] of [
        [7.25, 4.5, 1.55, 0.92, false],
        [8.42, 4.1, 1.5, 0.82, cast],
      ] as Array<[number, number, number, number, boolean]>) {
        // X-axis gable pair
        const xF = new THREE.Mesh(new THREE.BoxGeometry(spanLong, 0.14, spanShort), this.glazedRoofMat);
        xF.position.set(0, ry, slopeOff);
        xF.rotation.x = 0.48;
        xF.castShadow = castLayer;
        const xB = new THREE.Mesh(new THREE.BoxGeometry(spanLong, 0.14, spanShort), this.glazedRoofMat);
        xB.position.set(0, ry, -slopeOff);
        xB.rotation.x = -0.48;
        xB.castShadow = castLayer;
        // Z-axis gable pair
        const zR = new THREE.Mesh(new THREE.BoxGeometry(spanShort, 0.14, spanLong), this.glazedRoofMat);
        zR.position.set(slopeOff, ry, 0);
        zR.rotation.z = -0.48;
        zR.castShadow = castLayer;
        const zL = new THREE.Mesh(new THREE.BoxGeometry(spanShort, 0.14, spanLong), this.glazedRoofMat);
        zL.position.set(-slopeOff, ry, 0);
        zL.rotation.z = 0.48;
        zL.castShadow = castLayer;
        g.add(xF, xB, zR, zL);
      }

      // Crossed ridges + golden finial (金色宝顶)
      const ridgeX = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 0.22), this.ridgeBeigeMat);
      ridgeX.position.set(0, 8.95, 0);
      const ridgeZ = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 4.2), this.ridgeBeigeMat);
      ridgeZ.position.set(0, 8.95, 0);
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 6), this.goldMat);
      finial.position.set(0, 9.42, 0);
      g.add(ridgeX, ridgeZ, finial);
      return g;
    }

    // kind === 'lion': Sculpted Guardian Stone Lion (镇宅石狮 — small ornament, castShadow OFF)
    const plinthLow = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.26, 1.24), this.curbMat);
    plinthLow.position.set(0, 0.13, 0);
    const plinthTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.42, 1.02), this.stoneMat);
    plinthTop.position.set(0, 0.47, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.72), this.stoneMat);
    torso.position.set(0, 0.94, -0.05);
    torso.rotation.x = -0.22;
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), this.stoneMat);
    chest.position.set(0, 1.15, 0.18);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), this.stoneMat);
    head.position.set(0, 1.38, 0.24);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), this.goldMat);
    orb.position.set(0.16, 0.8, 0.34);
    g.add(plinthLow, plinthTop, torso, chest, head, orb);
    if (ruined) {
      const moss = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.25), this.mossMat);
      moss.position.set(-0.22, 0.32, 0.48);
      g.add(moss);
    }
    return g;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        const geom = (obj as THREE.Mesh).geometry;
        if (geom && geom !== this.unitAoPlaneGeom) {
          geom.dispose();
        }
      });
    }
  }

  public dispose(): void {
    this.clearGroup(this.pathsGroup);
    this.clearGroup(this.alleysGroup);
    this.clearGroup(this.propsGroup);
    this.unitAoPlaneGeom.dispose();
    this.pickProxyMat.dispose();
    this.radialAoMat.dispose();
    this.edgeAoMat.dispose();
    this.lanternHaloMat.dispose();
    this.flagstoneMat.dispose();
    this.dirtMat.dispose();
    this.curbMat.dispose();
    this.timberMat.dispose();
    this.redTimberMat.dispose();
    this.stoneMat.dispose();
    this.darkTileMat.dispose();
    this.goldMat.dispose();
    this.lanternGlowMat.dispose();
    this.wireMat.dispose();
    this.mossMat.dispose();
    this.fadedRedMat.dispose();
    this.fadedBlueBrickMat.dispose();
    this.waterDarkMat.dispose();
    this.bannerMat.dispose();
    this.bannerFadedMat.dispose();
    this.unlitLanternMat.dispose();
    this.whiteMarbleMat.dispose();
    this.marbleTrimMat.dispose();
    this.palaceWallMat.dispose();
    this.glazedRoofMat.dispose();
    this.ridgeBeigeMat.dispose();
    this.gateVoidMat.dispose();
  }
}
