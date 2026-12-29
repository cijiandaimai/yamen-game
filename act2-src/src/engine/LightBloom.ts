import * as THREE from 'three';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Extracts pixels whose luminance exceeds uThreshold (0.88) with a soft knee
const BRIGHT_PASS_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float soft = smoothstep(uThreshold - 0.08, uThreshold + 0.14, lum);
    gl_FragColor = vec4(col * soft, 1.0);
  }
`;

// 9-tap separable Gaussian blur at half resolution
const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uDirection;
  varying vec2 vUv;
  void main() {
    vec4 sum = texture2D(tDiffuse, vUv) * 0.2270270270;
    sum += texture2D(tDiffuse, vUv + uDirection * 1.3846153846) * 0.3162162162;
    sum += texture2D(tDiffuse, vUv - uDirection * 1.3846153846) * 0.3162162162;
    sum += texture2D(tDiffuse, vUv + uDirection * 3.2307692308) * 0.0702702703;
    sum += texture2D(tDiffuse, vUv - uDirection * 3.2307692308) * 0.0702702703;
    gl_FragColor = sum;
  }
`;

// Composites linear scene + soft bloom with restrained Tiny Glade warm diorama grading, vignette & ACESFilmic tone mapping
const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec3 base = texture2D(tScene, vUv).rgb;
    vec3 glow = texture2D(tBloom, vUv).rgb;
    vec3 col = base + glow * uStrength;

    // Gentle miniature diorama edge softness (restrained ~8% corner falloff, never dark or heavy)
    vec2 centered = (vUv - 0.5) * vec2(1.08, 1.0);
    float dist = length(centered);
    float vig = 1.0 - smoothstep(0.46, 0.98, dist) * 0.082;
    col *= vig;

    // Lightweight filmic color grading: cool-ink shadow depth + warm-sunlit highlight kiss + subtle vibrance
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowMask = 1.0 - smoothstep(0.0, 0.28, lum);
    float highlightMask = smoothstep(0.42, 1.15, lum);
    col += vec3(0.006, 0.009, 0.014) * shadowMask;
    col *= mix(vec3(1.0), vec3(1.032, 1.01, 0.976), highlightMask * 0.65);

    // Subtle saturation & midtone clarity without crushing shadows or clipping skies
    float maxC = max(col.r, max(col.g, col.b));
    float minC = min(col.r, min(col.g, col.b));
    float sat = maxC - minC;
    vec3 lumaVec = vec3(lum);
    col = mix(lumaVec, col, 1.0 + (1.0 - clamp(sat * 1.4, 0.0, 1.0)) * 0.08);
    col = max(col, vec3(0.0));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Lightweight self-contained WebGL Bloom pass (~3KB, zero jsm/postprocessing bundle overhead).
 * Active exclusively on High GPU tier (threshold 0.88, strength 0.22, half-res separable blur).
 */
export class LightBloomPass {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeom = new THREE.PlaneGeometry(2, 2);
  private readonly quadMesh: THREE.Mesh;

  private readonly sceneRT: THREE.WebGLRenderTarget;
  private readonly blurRTA: THREE.WebGLRenderTarget;
  private readonly blurRTB: THREE.WebGLRenderTarget;

  private readonly brightMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private halfW = 1;
  private halfH = 1;
  private radius: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    width: number,
    height: number,
    threshold = 0.88,
    strength = 0.22,
    radius = 0.45,
  ) {
    this.renderer = renderer;
    this.radius = radius;

    const dpr = renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(width * dpr));
    const rh = Math.max(1, Math.floor(height * dpr));
    this.halfW = Math.max(1, Math.floor(rw * 0.5));
    this.halfH = Math.max(1, Math.floor(rh * 0.5));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    };
    const blurOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.sceneRT = new THREE.WebGLRenderTarget(rw, rh, rtOpts);
    this.blurRTA = new THREE.WebGLRenderTarget(this.halfW, this.halfH, blurOpts);
    this.blurRTB = new THREE.WebGLRenderTarget(this.halfW, this.halfH, blurOpts);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_PASS_FRAG,
      uniforms: {
        tDiffuse: { value: this.sceneRT.texture },
        uThreshold: { value: threshold },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1 / this.halfW, 0) },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.blurRTA.texture },
        uStrength: { value: strength },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeom, this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  public setParams(threshold: number, strength: number, radius: number): void {
    this.brightMat.uniforms.uThreshold.value = threshold;
    this.compositeMat.uniforms.uStrength.value = strength;
    this.radius = radius;
  }

  public setSize(width: number, height: number): void {
    const dpr = this.renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(width * dpr));
    const rh = Math.max(1, Math.floor(height * dpr));
    this.halfW = Math.max(1, Math.floor(rw * 0.5));
    this.halfH = Math.max(1, Math.floor(rh * 0.5));
    this.sceneRT.setSize(rw, rh);
    this.blurRTA.setSize(this.halfW, this.halfH);
    this.blurRTB.setSize(this.halfW, this.halfH);
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    const prevTarget = this.renderer.getRenderTarget();

    // 1) Render scene into linear HalfFloat RT
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.render(scene, camera);

    // 2) Extract high-luminance highlights (> threshold 0.88) into half-res RT
    this.quadMesh.material = this.brightMat;
    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this.renderer.setRenderTarget(this.blurRTA);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 3) Separable Gaussian blur (H + V, spread scaled by radius)
    const spread = 1.0 + this.radius * 1.4;
    this.quadMesh.material = this.blurMat;
    this.blurMat.uniforms.tDiffuse.value = this.blurRTA.texture;
    this.blurMat.uniforms.uDirection.value.set(spread / this.halfW, 0);
    this.renderer.setRenderTarget(this.blurRTB);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.blurMat.uniforms.tDiffuse.value = this.blurRTB.texture;
    this.blurMat.uniforms.uDirection.value.set(0, spread / this.halfH);
    this.renderer.setRenderTarget(this.blurRTA);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 4) Composite scene + soft bloom to screen with ACESFilmic tone mapping + sRGB
    this.quadMesh.material = this.compositeMat;
    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloom.value = this.blurRTA.texture;
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  public dispose(): void {
    this.quadGeom.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.sceneRT.dispose();
    this.blurRTA.dispose();
    this.blurRTB.dispose();
  }
}
