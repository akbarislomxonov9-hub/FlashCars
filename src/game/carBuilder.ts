import * as THREE from 'three';
import { CARS } from '../shared/catalog';
import type { CarId, CarVisualConfig } from '../shared/types';
import {
  createCarbonFiberTextures,
  createContactShadowTexture,
  createLicensePlateTexture as createDynamicPlateTexture,
} from './textures';

export interface BuiltCar {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[]; // [FL, FR, RL, RR]
  frontSteerPivots: THREE.Group[]; // [FL, FR]
  steeringWheel: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightConeGroup: THREE.Group;
  nitroFlames: THREE.Mesh[];
  underglowMat: THREE.MeshBasicMaterial;
  underglowLight: THREE.PointLight | null;
  dispose: () => void;
}

// Custom Subsurface Scattering / Pearlescent clearcoat wrap injected on car paint
function applySubsurfacePearl(mat: THREE.MeshPhysicalMaterial, colorHex: string, sssStrength: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: new THREE.Color(colorHex).offsetHSL(0.05, 0.25, 0.18) };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.fragmentShader =
      `uniform vec3 uSssColor;\nuniform float uSssStrength;\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 sssView = normalize(vViewPosition);
      float sssFresnel = pow(1.0 - max(dot(sssView, normal), 0.0), 3.0);
      gl_FragColor.rgb += uSssColor * sssFresnel * uSssStrength;
      #include <dithering_fragment>
      `,
    );
  };
  mat.customProgramCacheKey = () => `car_sss_${sssStrength > 0.1 ? 'pearl' : 'std'}`;
}

function createVolumetricConeMaterial(color: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fade = smoothstep(0.0, 0.85, vUv.y);
        float edge = pow(abs(dot(vNormal, vViewDir)), 1.6);
        gl_FragColor = vec4(uColor, fade * edge * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createLicensePlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(54, 4, 2, 56);
  ctx.font = 'bold 28px monospace';
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('01', 28, 34);
  ctx.font = 'bold 30px monospace';
  ctx.fillText('A 777 UZ', 142, 34);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(228, 4, 24, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('UZ', 240, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrakeDiscTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, 256, 256);

  for (let r = 24; r < 126; r += 3) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    for (const rad of [66, 84, 102]) {
      ctx.beginPath();
      ctx.arc(128 + Math.cos(ang + rad * 0.008) * rad, 128 + Math.sin(ang + rad * 0.008) * rad, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(ang) * 58, 128 + Math.sin(ang) * 58);
    ctx.lineTo(128 + Math.cos(ang + 0.2) * 112, 128 + Math.sin(ang + 0.2) * 112);
    ctx.strokeStyle = 'rgba(15,23,42,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHoneycombTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#263042';
  ctx.lineWidth = 1.6;
  const r = 6;
  const h = r * Math.sqrt(3);
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 16; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const brandBadgeCache = new Map<string, THREE.CanvasTexture>();

function getBrandBadgeTexture(brand: string): THREE.CanvasTexture {
  const existing = brandBadgeCache.get(brand);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (brand === 'BMW') {
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();
    // Classic blue/white quadrants
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 42, Math.PI, Math.PI * 1.5);
    ctx.fillStyle = '#0284c7';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 42, 0, Math.PI * 0.5);
    ctx.fillStyle = '#0284c7';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 42, Math.PI * 1.5, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 42, Math.PI * 0.5, Math.PI);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
  } else if (brand === 'Mercedes') {
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();
    ctx.fillStyle = 'rgba(15,23,42,0.75)';
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
      ctx.stroke();
    }
  } else if (brand === 'Tesla') {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(22, 34);
    ctx.quadraticCurveTo(64, 22, 106, 34);
    ctx.lineTo(100, 44);
    ctx.quadraticCurveTo(64, 34, 28, 44);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(48, 46);
    ctx.lineTo(80, 46);
    ctx.lineTo(64, 108);
    ctx.closePath();
    ctx.fill();
  } else if (brand === 'Audi') {
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 8;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(26 + i * 25, 64, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (brand === 'Ferrari') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(24, 16);
    ctx.lineTo(104, 16);
    ctx.lineTo(104, 72);
    ctx.quadraticCurveTo(64, 118, 64, 118);
    ctx.quadraticCurveTo(24, 72, 24, 72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 46px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SF', 64, 62);
  } else if (brand === 'Lamborghini') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(26, 18);
    ctx.lineTo(102, 18);
    ctx.lineTo(108, 72);
    ctx.lineTo(64, 114);
    ctx.lineTo(20, 72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d4af37';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('L', 64, 60);
  } else if (brand === 'Bugatti') {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(64, 64, 52, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EB', 64, 65);
  } else if (brand === 'Porsche') {
    ctx.fillStyle = '#d4af37';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(28, 16);
    ctx.lineTo(100, 16);
    ctx.lineTo(100, 70);
    ctx.lineTo(64, 114);
    ctx.lineTo(28, 70);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(36, 26, 26, 24);
    ctx.fillRect(66, 54, 26, 24);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(66, 26, 26, 24);
    ctx.fillRect(36, 54, 26, 24);
  } else if (brand === 'Rolls-Royce') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.fillRect(34, 18, 60, 92);
    ctx.strokeRect(34, 18, 60, 92);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 42px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RR', 64, 64);
  } else {
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = brand === 'Ford' ? '#1d4ed8' : brand === 'Dodge' ? '#dc2626' : '#1e293b';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      brand === 'Nissan' ? 'GT-R' : brand === 'Toyota' ? 'T' : brand === 'Ford' ? 'F' : brand === 'Dodge' ? 'SRT' : brand.slice(0, 2).toUpperCase();
    ctx.fillText(label, 64, 66);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  brandBadgeCache.set(brand, tex);
  return tex;
}

let sharedCarbon: ReturnType<typeof createCarbonFiberTextures> | null = null;
let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedPlateTex: THREE.CanvasTexture | null = null;
let sharedDiscTex: THREE.CanvasTexture | null = null;
let sharedMeshTex: THREE.CanvasTexture | null = null;

interface SpeedCarAtlas {
  colorBase: THREE.Texture;
  normalBase: THREE.Texture;
  aoBase: THREE.Texture;
}
let sharedSpeedCarAtlas: SpeedCarAtlas | null = null;

function ensureSpeedCarAtlas(maxAniso: number): SpeedCarAtlas {
  if (sharedSpeedCarAtlas) return sharedSpeedCarAtlas;
  const loader = new THREE.TextureLoader();
  const colorBase = loader.load('/assets/aistudio/Speed_Car_c_2_3fcd352d.jpg');
  colorBase.colorSpace = THREE.SRGBColorSpace;
  colorBase.anisotropy = Math.min(8, maxAniso);
  colorBase.wrapS = THREE.ClampToEdgeWrapping;
  colorBase.wrapT = THREE.ClampToEdgeWrapping;

  const normalBase = loader.load('/assets/aistudio/Speed_Car_N_Kopie_f54e0dce.jpeg');
  normalBase.anisotropy = Math.min(8, maxAniso);
  normalBase.wrapS = THREE.ClampToEdgeWrapping;
  normalBase.wrapT = THREE.ClampToEdgeWrapping;

  const aoBase = loader.load('/assets/aistudio/ao_27075e35.jpeg');
  aoBase.colorSpace = THREE.SRGBColorSpace;
  aoBase.anisotropy = Math.min(4, maxAniso);
  // Crop out black corner triangles outside the AO footprint box
  aoBase.offset.set(0.12, 0.16);
  aoBase.repeat.set(0.76, 0.68);
  aoBase.wrapS = THREE.ClampToEdgeWrapping;
  aoBase.wrapT = THREE.ClampToEdgeWrapping;

  sharedSpeedCarAtlas = { colorBase, normalBase, aoBase };
  return sharedSpeedCarAtlas;
}

function sliceAtlas(base: THREE.Texture, ox: number, oyTop: number, rw: number, rh: number): THREE.Texture {
  const t = base.clone();
  t.needsUpdate = true;
  t.offset.set(ox, 1 - oyTop - rh);
  t.repeat.set(rw, rh);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function buildSteeringWheelRig(
  disposables: Array<{ dispose: () => void }>,
  accentMat: THREE.Material,
  rimMat: THREE.Material,
  spokeMat: THREE.Material,
  hubMat: THREE.Material,
): THREE.Group {
  const wheel = new THREE.Group();
  const rimGeo = new THREE.TorusGeometry(0.185, 0.026, 12, 28);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  // Vivid motorsport 12-o'clock centering stripe (high contrast so rotation is obvious!)
  const topMarkerGeo = new THREE.BoxGeometry(0.044, 0.064, 0.056);
  const topMarker = new THREE.Mesh(topMarkerGeo, accentMat);
  topMarker.position.set(0, 0.185, 0.008);
  // Bottom flat motorsport grip mark
  const botMarkerGeo = new THREE.BoxGeometry(0.11, 0.026, 0.048);
  const botMarker = new THREE.Mesh(botMarkerGeo, spokeMat);
  botMarker.position.set(0, -0.172, 0.006);
  const hubGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.05, 16);
  hubGeo.rotateX(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  const badgeGeo = new THREE.CircleGeometry(0.026, 14);
  const badge = new THREE.Mesh(badgeGeo, accentMat);
  badge.position.set(0, 0, 0.027);
  const spokeHGeo = new THREE.BoxGeometry(0.33, 0.032, 0.024);
  const spokeH = new THREE.Mesh(spokeHGeo, spokeMat);
  spokeH.position.set(0, -0.01, 0);
  const spokeVGeo = new THREE.BoxGeometry(0.038, 0.15, 0.024);
  const spokeV = new THREE.Mesh(spokeVGeo, spokeMat);
  spokeV.position.set(0, -0.1, 0);
  const paddleGeo = new THREE.BoxGeometry(0.036, 0.115, 0.01);
  const paddleL = new THREE.Mesh(paddleGeo, accentMat);
  paddleL.position.set(-0.125, 0.025, -0.032);
  const paddleR = new THREE.Mesh(paddleGeo, accentMat);
  paddleR.position.set(0.125, 0.025, -0.032);
  disposables.push(rimGeo, topMarkerGeo, botMarkerGeo, hubGeo, badgeGeo, spokeHGeo, spokeVGeo, paddleGeo);
  wheel.add(rim, topMarker, botMarker, hub, badge, spokeH, spokeV, paddleL, paddleR);
  return wheel;
}

function mountLicensePlates(
  bodyGroup: THREE.Group,
  plateText: string,
  maxAniso: number,
  disposables: Array<{ dispose: () => void }>,
  frontPos: [number, number, number],
  rearPos: [number, number, number],
  frameMat: THREE.Material,
  plateScale = 1,
) {
  const plateTex = createDynamicPlateTexture(plateText, maxAniso);
  const pw = 0.56 * plateScale;
  const ph = 0.14 * plateScale;
  const plateGeo = new THREE.PlaneGeometry(pw, ph);
  const frameGeo = new THREE.BoxGeometry(pw + 0.03, ph + 0.026, 0.022);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    emissive: 0xffffff,
    emissiveMap: plateTex,
    emissiveIntensity: 0.24,
    roughness: 0.32,
    metalness: 0.15,
  });
  disposables.push(plateTex, plateGeo, frameGeo, plateMat);

  // Front plate (faces -Z so viewer in front reads left-to-right)
  const fFrame = new THREE.Mesh(frameGeo, frameMat);
  fFrame.position.set(frontPos[0], frontPos[1], frontPos[2]);
  const fPlate = new THREE.Mesh(plateGeo, plateMat);
  fPlate.position.set(frontPos[0], frontPos[1], frontPos[2] - 0.013);
  fPlate.rotation.y = Math.PI;
  bodyGroup.add(fFrame, fPlate);

  // Rear plate (faces +Z so chase camera reads left-to-right!)
  const rFrame = new THREE.Mesh(frameGeo, frameMat);
  rFrame.position.set(rearPos[0], rearPos[1], rearPos[2]);
  const rPlate = new THREE.Mesh(plateGeo, plateMat);
  rPlate.position.set(rearPos[0], rearPos[1], rearPos[2] + 0.013);
  bodyGroup.add(rFrame, rPlate);
}

function buildSpeedCarModel(
  spec: (typeof CARS)[number],
  config: CarVisualConfig,
  maxAniso: number,
  isSoftwareGl: boolean,
  showVolumetrics: boolean,
): BuiltCar {
  const atlas = ensureSpeedCarAtlas(maxAniso);
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const disposables: Array<{ dispose: () => void }> = [];

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;
  const wheelR = spec.wheelRadius;
  const wheelW = spec.wheelWidth;
  const frontAxleZ = -halfL * 0.62;
  const rearAxleZ = halfL * 0.58;

  // Slice authentic UV regions directly from the uploaded Speed_Car color + normal atlases
  const armorMap = sliceAtlas(atlas.colorBase, 0.25, 0.05, 0.34, 0.19);
  const armorNrm = sliceAtlas(atlas.normalBase, 0.25, 0.05, 0.34, 0.19);
  const diamondMap = sliceAtlas(atlas.colorBase, 0.34, 0.23, 0.22, 0.11);
  const diamondNrm = sliceAtlas(atlas.normalBase, 0.34, 0.23, 0.22, 0.11);
  const skirtMap = sliceAtlas(atlas.colorBase, 0.04, 0.30, 0.44, 0.14);
  const skirtNrm = sliceAtlas(atlas.normalBase, 0.04, 0.30, 0.44, 0.14);
  const hoodMap = sliceAtlas(atlas.colorBase, 0.58, 0.33, 0.22, 0.11);
  const hoodNrm = sliceAtlas(atlas.normalBase, 0.58, 0.33, 0.22, 0.11);
  const finMap = sliceAtlas(atlas.colorBase, 0.14, 0.80, 0.44, 0.12);
  const finNrm = sliceAtlas(atlas.normalBase, 0.14, 0.80, 0.44, 0.12);
  const turbineMap = sliceAtlas(atlas.colorBase, 0.43, 0.42, 0.22, 0.20);
  const turbineNrm = sliceAtlas(atlas.normalBase, 0.43, 0.42, 0.22, 0.20);
  const hubMap = sliceAtlas(atlas.colorBase, 0.38, 0.62, 0.20, 0.19);
  const hubNrm = sliceAtlas(atlas.normalBase, 0.38, 0.62, 0.20, 0.19);
  const treadMap = sliceAtlas(atlas.colorBase, 0.0, 0.92, 0.48, 0.075);
  const treadNrm = sliceAtlas(atlas.normalBase, 0.0, 0.92, 0.48, 0.075);
  disposables.push(
    armorMap, armorNrm, diamondMap, diamondNrm, skirtMap, skirtNrm,
    hoodMap, hoodNrm, finMap, finNrm, turbineMap, turbineNrm,
    hubMap, hubNrm, treadMap, treadNrm,
  );

  // Subtle paint tint (default #e8edf2 keeps the attached white/titanium texture true!)
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: config.paintColor || '#e8edf2',
    map: armorMap,
    normalMap: armorNrm,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: config.finish === 'matte' ? 0.55 : 0.26,
    metalness: 0.48,
    clearcoat: config.finish === 'matte' ? 0.2 : 0.92,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.4,
  });
  const hoodMat = new THREE.MeshPhysicalMaterial({
    color: config.paintColor || '#e8edf2',
    map: hoodMap,
    normalMap: hoodNrm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.28,
    metalness: 0.52,
    clearcoat: 0.88,
  });
  const diamondMat = new THREE.MeshStandardMaterial({
    map: diamondMap,
    normalMap: diamondNrm,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.52,
    metalness: 0.72,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    map: skirtMap,
    normalMap: skirtNrm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.44,
    metalness: 0.55,
  });
  const finMat = new THREE.MeshPhysicalMaterial({
    color: config.paintColor || '#e8edf2',
    map: finMap,
    normalMap: finNrm,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.28,
    metalness: 0.46,
    clearcoat: 0.85,
  });
  const turbineMat = new THREE.MeshStandardMaterial({
    map: turbineMap,
    normalMap: turbineNrm,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.34,
    metalness: 0.65,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.58, metalness: 0.45 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.96 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: config.caliperColor || '#f97316',
    emissive: config.caliperColor || '#f97316',
    emissiveIntensity: 0.4,
    roughness: 0.32,
  });
  const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1a2e,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.28, // Crystal clear so the turning 3D steering wheel is plainly visible!
    depthWrite: false,
  });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const clusterScreenMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.65,
    roughness: 0.2,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xef4444,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef3c7,
    emissiveIntensity: 3.6,
  });
  disposables.push(
    armorMat, hoodMat, diamondMat, skirtMat, finMat, turbineMat,
    frameMat, chromeMat, accentMat, cockpitGlassMat, interiorMat,
    clusterScreenMat, brakeLightMat, headlightMat,
  );

  // 1. Armored Low-Slung Main Body Tub (extruded futuristic Speed Car profile)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-halfL + 0.05, 0.32);
  bodyShape.lineTo(frontAxleZ - 0.52, 0.24);
  bodyShape.lineTo(frontAxleZ - 0.34, 0.84);
  bodyShape.lineTo(frontAxleZ + 0.38, 0.84);
  bodyShape.lineTo(frontAxleZ + 0.54, 0.24);
  bodyShape.lineTo(rearAxleZ - 0.54, 0.24);
  bodyShape.lineTo(rearAxleZ - 0.36, 0.9);
  bodyShape.lineTo(rearAxleZ + 0.4, 0.9);
  bodyShape.lineTo(rearAxleZ + 0.56, 0.3);
  bodyShape.lineTo(halfL - 0.04, 0.36);
  bodyShape.lineTo(halfL - 0.08, 1.02);
  bodyShape.lineTo(rearAxleZ - 0.3, 1.04);
  bodyShape.lineTo(0.1, 0.86);
  bodyShape.lineTo(-halfL + 0.42, 0.78);
  bodyShape.lineTo(-halfL + 0.06, 0.56);
  bodyShape.closePath();

  const tubW = spec.width - 0.26;
  const tubGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: tubW,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  tubGeo.translate(0, 0, -tubW * 0.5);
  tubGeo.rotateY(-Math.PI / 2);
  tubGeo.computeVertexNormals();
  // Normalize UVs smoothly onto 0..1 for our sliced Speed Car armor atlas
  const uv = tubGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) + halfL) / spec.length, (uv.getY(i) - 0.15) / 1.1);
  }
  const mainTub = new THREE.Mesh(tubGeo, armorMat);
  mainTub.castShadow = !isSoftwareGl;
  mainTub.receiveShadow = true;
  bodyGroup.add(mainTub);
  disposables.push(tubGeo);

  // 2. Angular Front Armored Hood Panel (mapped with Speed_Car hood UV!)
  const hoodGeo = new THREE.BoxGeometry(spec.width * 0.74, 0.14, 1.48);
  const hood = new THREE.Mesh(hoodGeo, hoodMat);
  hood.position.set(0, 0.76, -halfL + 0.86);
  hood.rotation.x = 0.12;
  hood.castShadow = !isSoftwareGl;
  bodyGroup.add(hood);
  disposables.push(hoodGeo);

  // 3. Heavy Diamond-Plate Rear Engine Deck (mapped with real Speed_Car diamond-plate UV!)
  const deckGeo = new THREE.BoxGeometry(spec.width * 0.72, 0.14, 1.55);
  const deck = new THREE.Mesh(deckGeo, diamondMat);
  deck.position.set(0, 0.99, halfL - 0.95);
  bodyGroup.add(deck);
  disposables.push(deckGeo);

  // 4. Side Armored Intake Skirts (mapped with Speed_Car intake mesh UV!)
  const skirtGeo = new THREE.BoxGeometry(0.16, 0.34, 1.92);
  disposables.push(skirtGeo);
  for (const side of [-1, 1]) {
    const sk = new THREE.Mesh(skirtGeo, skirtMat);
    sk.position.set(side * (halfW - 0.08), 0.44, -0.05);
    sk.castShadow = !isSoftwareGl;
    bodyGroup.add(sk);
  }

  // 5. Sleek Sculpted Side Thruster Fins / Rear Haunches (mapped with Speed_Car fin UV!)
  const finGeo = new THREE.BoxGeometry(0.18, 0.44, 1.95);
  disposables.push(finGeo);
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(side * (halfW - 0.06), 0.82, halfL - 1.15);
    fin.rotation.x = -0.08;
    fin.castShadow = !isSoftwareGl;
    bodyGroup.add(fin);
  }

  // 6. Front Armored Splitter & Wheel-Arch Overfenders
  const splitterGeo = new THREE.BoxGeometry(spec.width + 0.08, 0.08, 0.56);
  const splitter = new THREE.Mesh(splitterGeo, frameMat);
  splitter.position.set(0, 0.27, -halfL + 0.22);
  bodyGroup.add(splitter);
  disposables.push(splitterGeo);

  // 7. Massive Rear Circular Turbine Thruster Exhaust (real Speed_Car turbine hub UV!)
  const turbineShellGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.38, 24);
  turbineShellGeo.rotateX(Math.PI / 2);
  const turbineShell = new THREE.Mesh(turbineShellGeo, frameMat);
  turbineShell.position.set(0, 0.72, halfL + 0.04);
  const turbineFaceGeo = new THREE.CircleGeometry(0.34, 24);
  const turbineFace = new THREE.Mesh(turbineFaceGeo, turbineMat);
  turbineFace.position.set(0, 0.72, halfL + 0.235);
  const coreGlowGeo = new THREE.CircleGeometry(0.16, 18);
  const coreGlowMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const coreGlow = new THREE.Mesh(coreGlowGeo, coreGlowMat);
  coreGlow.position.set(0, 0.72, halfL + 0.24);
  bodyGroup.add(turbineShell, turbineFace, coreGlow);
  disposables.push(turbineShellGeo, turbineFaceGeo, coreGlowGeo, coreGlowMat);

  // 8. Rear Twin Brake Lights & Futuristic Aero Wing
  const tlGeo = new THREE.BoxGeometry(0.48, 0.12, 0.08);
  disposables.push(tlGeo);
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(tlGeo, brakeLightMat);
    tl.position.set(side * 0.68, 0.86, halfL + 0.03);
    bodyGroup.add(tl);
  }

  if (config.spoiler !== 'none') {
    const wingW = spec.width + 0.22;
    const pilGeo = new THREE.BoxGeometry(0.08, 0.34, 0.32);
    const wingGeo = new THREE.BoxGeometry(wingW, 0.06, 0.44);
    const epGeo = new THREE.BoxGeometry(0.05, 0.26, 0.5);
    disposables.push(pilGeo, wingGeo, epGeo);
    for (const side of [-1, 1]) {
      const pil = new THREE.Mesh(pilGeo, frameMat);
      pil.position.set(side * 0.64, 1.16, halfL - 0.34);
      const ep = new THREE.Mesh(epGeo, finMat);
      ep.position.set(side * (wingW * 0.5), 1.34, halfL - 0.38);
      bodyGroup.add(pil, ep);
    }
    const wing = new THREE.Mesh(wingGeo, finMat);
    wing.position.set(0, 1.34, halfL - 0.38);
    wing.rotation.x = 0.12;
    wing.castShadow = !isSoftwareGl;
    bodyGroup.add(wing);
  }

  // 9. Armored Open-View Canopy + Visible Driver Cockpit + Oversized Turning 3D Steering Wheel
  const canopyFrameGeo = new THREE.BoxGeometry(spec.width * 0.72, 0.08, 1.32);
  const canopyRoof = new THREE.Mesh(canopyFrameGeo, armorMat);
  canopyRoof.position.set(0, spec.height, -0.02);
  bodyGroup.add(canopyRoof);
  const pillarGeo = new THREE.BoxGeometry(0.06, 0.58, 0.07);
  disposables.push(canopyFrameGeo, pillarGeo);
  for (const side of [-1, 1]) {
    const aP = new THREE.Mesh(pillarGeo, frameMat);
    aP.position.set(side * 0.7, 1.07, -0.62);
    aP.rotation.x = 0.58;
    const cP = new THREE.Mesh(pillarGeo, frameMat);
    cP.position.set(side * 0.72, 1.09, 0.62);
    cP.rotation.x = -0.35;
    bodyGroup.add(aP, cP);
  }

  // Ultra-clear panoramic windshield & rear window so turning steering wheel shows cleanly!
  const wsGeo = new THREE.PlaneGeometry(spec.width * 0.68, 0.64);
  const ws = new THREE.Mesh(wsGeo, cockpitGlassMat);
  ws.position.set(0, 1.09, -0.68);
  ws.rotation.x = -0.92;
  ws.renderOrder = 2;
  const rw = new THREE.Mesh(wsGeo, cockpitGlassMat);
  rw.position.set(0, 1.12, 0.68);
  rw.rotation.x = 0.85;
  rw.rotation.y = Math.PI;
  rw.renderOrder = 2;
  bodyGroup.add(ws, rw);
  disposables.push(wsGeo);

  // Dashboard, glowing digital gauge cluster, steering shaft & seat
  const dashGeo = new THREE.BoxGeometry(spec.width * 0.68, 0.2, 0.36);
  const dash = new THREE.Mesh(dashGeo, interiorMat);
  dash.position.set(0, 0.79, -0.58);
  const clusterGeo = new THREE.PlaneGeometry(0.42, 0.12);
  const cluster = new THREE.Mesh(clusterGeo, clusterScreenMat);
  cluster.position.set(-0.34, 0.94, -0.45);
  const shaftGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.26, 8);
  const shaft = new THREE.Mesh(shaftGeo, frameMat);
  shaft.position.set(-0.34, 0.92, -0.4);
  shaft.rotation.x = Math.PI * 0.5 - 0.32;
  const seatGeo = new THREE.BoxGeometry(0.44, 0.58, 0.14);
  const seatL = new THREE.Mesh(seatGeo, interiorMat);
  seatL.position.set(-0.34, 0.82, 0.22);
  seatL.rotation.x = -0.18;
  const seatR = new THREE.Mesh(seatGeo, interiorMat);
  seatR.position.set(0.34, 0.82, 0.22);
  seatR.rotation.x = -0.18;
  disposables.push(dashGeo, clusterGeo, shaftGeo, seatGeo);
  bodyGroup.add(dash, cluster, shaft, seatL, seatR);

  // Subtle orange-amber interior rim light in cockpit when GPU allows so steering wheel pops visually!
  if (!isSoftwareGl) {
    const dashGlow = new THREE.PointLight(0x38bdf8, 1.3, 2.2);
    dashGlow.position.set(-0.34, 1.05, -0.2);
    bodyGroup.add(dashGlow);
  }

  const steeringWheel = buildSteeringWheelRig(disposables, accentMat, interiorMat, chromeMat, frameMat);
  steeringWheel.position.set(-0.34, 0.94, -0.27);
  steeringWheel.rotation.x = -0.32;
  bodyGroup.add(steeringWheel);

  // 10. Dual Round Quad LED Headlights + Volumetric Cones
  const hlGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.12, 16);
  hlGeo.rotateX(Math.PI / 2);
  disposables.push(hlGeo);
  for (const side of [-1, 1]) {
    for (const off of [-0.14, 0.12]) {
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(side * (halfW - 0.38) + off * side, 0.56, -halfL + 0.04);
      bodyGroup.add(hl);
    }
  }
  const headlightConeGroup = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(1.9, 11.2, 16, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, -5.6);
  const coneMat = createVolumetricConeMaterial(0xfff1d6, 0.16);
  disposables.push(coneGeo, coneMat);
  for (const side of [-1, 1]) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(side * (halfW - 0.38), 0.56, -halfL);
    headlightConeGroup.add(cone);
  }
  headlightConeGroup.visible = showVolumetrics;
  bodyGroup.add(headlightConeGroup);

  // 11. Huge Afterburner Nitro Flames exiting rear turbine + side vents
  const nitroFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.18, 1.55, 12);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const centerFlame = new THREE.Mesh(flameGeo, flameMat);
  centerFlame.position.set(0, 0.72, halfL + 1.02);
  centerFlame.visible = false;
  bodyGroup.add(centerFlame);
  nitroFlames.push(centerFlame);
  disposables.push(flameGeo, flameMat);

  // 12. Dynamic Front & Rear Uzbekistan License Plates
  mountLicensePlates(
    bodyGroup,
    config.plateNumber || '01 S 777 XX',
    maxAniso,
    disposables,
    [0, 0.38, -halfL + 0.01],
    [0, 0.44, halfL + 0.03],
    frameMat,
    1.05,
  );

  // 13. Underglow Neon + Authentic Uploaded Ground AO Footprint Shadow!
  const underglowActive = config.underglow && config.underglow !== 'none';
  const underglowMat = new THREE.MeshBasicMaterial({
    color: underglowActive ? config.underglow : '#000000',
    map: sharedShadowTex,
    transparent: true,
    opacity: underglowActive ? 0.55 : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ugMesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width * 1.45, spec.length * 1.25), underglowMat);
  ugMesh.geometry.rotateX(-Math.PI / 2);
  ugMesh.position.y = 0.04;
  root.add(ugMesh);
  disposables.push(ugMesh.geometry, underglowMat);

  let underglowLight: THREE.PointLight | null = null;
  if (underglowActive && !isSoftwareGl) {
    underglowLight = new THREE.PointLight(config.underglow, 2.5, 6);
    underglowLight.position.set(0, 0.35, 0);
    root.add(underglowLight);
  }

  const csGeo = new THREE.PlaneGeometry(spec.width * 1.65, spec.length * 1.55);
  csGeo.rotateX(-Math.PI / 2);
  const csMat = new THREE.MeshBasicMaterial({
    map: atlas.aoBase,
    transparent: true,
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const csMesh = new THREE.Mesh(csGeo, csMat);
  csMesh.position.y = 0.025;
  root.add(csMesh);
  disposables.push(csGeo, csMat);

  // 14. Chunky Textured Multi-Bolt Wheels (using REAL Speed_Car chevron tread & bolt hub!)
  const tireSideMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    map: treadMap,
    normalMap: treadNrm,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.86,
    metalness: 0.06,
  });
  const wheelFaceMat = new THREE.MeshStandardMaterial({
    map: hubMap,
    normalMap: hubNrm,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.36,
    metalness: 0.72,
  });
  const tireCylGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24, 1, true);
  tireCylGeo.rotateZ(Math.PI / 2);
  const faceGeo = new THREE.CircleGeometry(wheelR * 0.99, 24);
  const caliperGeo = new THREE.BoxGeometry(0.11, 0.22, 0.14);
  disposables.push(tireSideMat, wheelFaceMat, tireCylGeo, faceGeo, caliperGeo);

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-halfW + 0.04, wheelR, frontAxleZ, true],
    [halfW - 0.04, wheelR, frontAxleZ, true],
    [-halfW + 0.04, wheelR, rearAxleZ, false],
    [halfW - 0.04, wheelR, rearAxleZ, false],
  ];
  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    root.add(steerPivot);
    if (isFront) frontSteerPivots.push(steerPivot);
    const outSign = wx < 0 ? -1 : 1;

    const caliper = new THREE.Mesh(caliperGeo, accentMat);
    caliper.position.set(outSign * -0.04, 0.12, 0.15);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);
    const treadMesh = new THREE.Mesh(tireCylGeo, tireSideMat);
    treadMesh.castShadow = !isSoftwareGl;
    spinGroup.add(treadMesh);

    const outerFace = new THREE.Mesh(faceGeo, wheelFaceMat);
    outerFace.position.x = outSign * (wheelW * 0.5 + 0.002);
    outerFace.rotation.y = outSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    spinGroup.add(outerFace);

    const innerFace = new THREE.Mesh(faceGeo, frameMat);
    innerFace.position.x = -outSign * (wheelW * 0.5 + 0.002);
    innerFace.rotation.y = outSign > 0 ? -Math.PI / 2 : Math.PI / 2;
    spinGroup.add(innerFace);

    wheels.push(spinGroup);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontSteerPivots,
    steeringWheel,
    brakeLightMat,
    headlightConeGroup,
    nitroFlames,
    underglowMat,
    underglowLight,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function ensureSharedTextures(maxAniso: number) {
  if (!sharedCarbon) sharedCarbon = createCarbonFiberTextures(maxAniso);
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  if (!sharedPlateTex) sharedPlateTex = createLicensePlateTexture();
  if (!sharedDiscTex) sharedDiscTex = createBrakeDiscTexture();
  if (!sharedMeshTex) sharedMeshTex = createHoneycombTexture();
}

function createRealisticTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.66;
  const pts = [
    new THREE.Vector2(innerR, -hw + 0.015),
    new THREE.Vector2(innerR + 0.04, -hw),
    new THREE.Vector2(radius - 0.045, -hw - 0.008),
    new THREE.Vector2(radius - 0.012, -hw + 0.018),
    new THREE.Vector2(radius, -hw + 0.042),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw - 0.042),
    new THREE.Vector2(radius - 0.012, hw - 0.018),
    new THREE.Vector2(radius - 0.045, hw + 0.008),
    new THREE.Vector2(innerR + 0.04, hw),
    new THREE.Vector2(innerR, hw - 0.015),
  ];
  const geo = new THREE.LatheGeometry(pts, 26);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildCarModel(
  carId: CarId,
  config: CarVisualConfig,
  maxAniso: number,
  isSoftwareGl: boolean,
  showVolumetrics = true,
): BuiltCar {
  ensureSharedTextures(maxAniso);
  const spec = CARS.find((c) => c.id === carId) ?? CARS[0];
  if (spec.bodyStyle === 'speed_car') {
    return buildSpeedCarModel(spec, config, maxAniso, isSoftwareGl, showVolumetrics);
  }
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;
  const bodyH = spec.height;
  const wheelR = spec.wheelRadius;
  const wheelW = spec.wheelWidth;
  const clearance = spec.groundClearance;
  const style = spec.bodyStyle;
  const isSUV = style === 'suv_box' || style === 'suv_coupe';
  const isCyber = style === 'cybertruck';
  const isWagon = style === 'wagon';
  const isEV = Boolean(spec.isEV);
  const frontAxleZ = -halfL * (style === 'supercar' || style === 'hypercar' ? 0.6 : 0.63);
  const rearAxleZ = halfL * (style === 'suv_box' ? 0.64 : 0.61);

  // Material calibration per finish preset
  let roughness = 0.18;
  let metalness = 0.72;
  let clearcoat = 1.0;
  let clearcoatRoughness = 0.05;
  let sssStrength = 0.08;

  if (config.finish === 'matte') {
    roughness = 0.62;
    metalness = 0.24;
    clearcoat = 0.14;
    clearcoatRoughness = 0.48;
    sssStrength = 0.04;
  } else if (config.finish === 'gloss') {
    roughness = 0.12;
    metalness = 0.28;
    clearcoat = 1.0;
    clearcoatRoughness = 0.035;
    sssStrength = 0.1;
  } else if (config.finish === 'pearl') {
    roughness = 0.16;
    metalness = 0.58;
    clearcoat = 1.0;
    clearcoatRoughness = 0.03;
    sssStrength = 0.34;
  } else {
    roughness = 0.16;
    metalness = 0.88;
    clearcoat = 1.0;
    clearcoatRoughness = 0.04;
    sssStrength = 0.14;
  }

  // Cybertruck gets brushed stainless steel exoskeleton feel
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: config.paintColor,
    roughness: isCyber ? 0.26 : roughness,
    metalness: isCyber ? 0.94 : metalness,
    clearcoat: isCyber ? 0.35 : clearcoat,
    clearcoatRoughness: isCyber ? 0.25 : clearcoatRoughness,
    reflectivity: 1.0,
    iridescence: config.finish === 'pearl' ? 0.6 : 0.12,
    iridescenceIOR: 1.38,
    envMapIntensity: isCyber ? 1.65 : 1.35,
  });
  if (!isCyber) applySubsurfacePearl(paintMat, config.paintColor, sssStrength);
  disposables.push(paintMat);

  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: carId === 'rolls_royce_cullinan' ? '#cbd5e1' : '#11151d',
    roughness: carId === 'rolls_royce_cullinan' ? 0.22 : 0.42,
    metalness: carId === 'rolls_royce_cullinan' ? 0.92 : 0.45,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
  });
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: sharedCarbon!.map,
    normalMap: sharedCarbon!.normalMap,
    roughnessMap: sharedCarbon!.roughnessMap,
    aoMap: sharedCarbon!.aoMap,
    roughness: 0.36,
    metalness: 0.35,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x09121f,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: Math.max(0.28, Math.min(0.62, config.windowTint * 0.72)),
    envMapIntensity: 1.55,
    depthWrite: false,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.68, metalness: 0.35 });
  const wellMat = new THREE.MeshStandardMaterial({ color: 0x07090e, roughness: 0.96, metalness: 0.02 });
  const meshGrilleMat = new THREE.MeshStandardMaterial({ map: sharedMeshTex, roughness: 0.72, metalness: 0.45 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x141821, roughness: 0.88, metalness: 0.05 });
  const accentLeatherMat = new THREE.MeshStandardMaterial({
    color: config.caliperColor || '#ef4444',
    roughness: 0.65,
    metalness: 0.08,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.98, roughness: 0.1 });
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.94, roughness: 0.22 });
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.96, roughness: 0.18 });
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: carId === 'dodge_challenger' ? '#0f172a' : '#f8fafc',
    roughness: 0.22,
    metalness: 0.2,
    clearcoat: 0.8,
  });
  disposables.push(
    secondaryMat,
    carbonMat,
    glassMat,
    darkMetalMat,
    wellMat,
    meshGrilleMat,
    interiorMat,
    accentLeatherMat,
    chromeMat,
    goldTrimMat,
    exhaustMat,
    stripeMat,
  );

  const steeringWheel = new THREE.Group();
  const clusterScreenMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });
  disposables.push(clusterScreenMat);

  // Height metrics tuned per body silhouette
  const archR = wheelR + (isSUV || isCyber ? 0.07 : 0.052);
  const sideSillY = clearance + 0.03;
  const beltFrontY =
    isCyber ? 1.02 :
    style === 'suv_box' ? 1.06 :
    style === 'suv_coupe' ? 0.94 :
    style === 'muscle' ? 0.78 :
    style === 'sedan' || isWagon ? 0.74 :
    style === 'porsche911' ? 0.65 :
    style === 'supercar' || style === 'hypercar' ? 0.56 : 0.68;
  const beltMidY =
    isCyber ? 1.1 :
    style === 'suv_box' ? 1.12 :
    style === 'suv_coupe' ? 1.0 :
    style === 'muscle' ? 0.84 :
    style === 'sedan' || isWagon ? 0.82 :
    style === 'porsche911' ? 0.74 :
    style === 'supercar' || style === 'hypercar' ? 0.66 : 0.77;
  const beltRearY =
    isCyber ? 1.24 :
    style === 'suv_box' ? 1.15 :
    style === 'suv_coupe' ? 1.08 :
    style === 'wagon' ? 0.9 :
    style === 'muscle' ? 0.88 :
    style === 'sedan' ? 0.88 :
    style === 'porsche911' ? 0.82 :
    style === 'supercar' || style === 'hypercar' ? 0.76 : 0.84;

  // ==========================================================
  // 1. DISTINCT SCULPTED BODY SILHOUETTE PER CLASS
  // ==========================================================
  const lowerShape = new THREE.Shape();
  if (isCyber) {
    // True crisp angular Tesla Cybertruck origami wedge profile!
    lowerShape.moveTo(-halfL + 0.05, sideSillY + 0.08);
    lowerShape.lineTo(frontAxleZ - archR * 0.95, sideSillY);
    // Trapezoidal off-road wheel arch cutout
    lowerShape.lineTo(frontAxleZ - archR * 0.6, wheelR + archR);
    lowerShape.lineTo(frontAxleZ + archR * 0.6, wheelR + archR);
    lowerShape.lineTo(frontAxleZ + archR * 0.95, sideSillY);
    lowerShape.lineTo(rearAxleZ - archR * 0.95, sideSillY);
    lowerShape.lineTo(rearAxleZ - archR * 0.6, wheelR + archR);
    lowerShape.lineTo(rearAxleZ + archR * 0.6, wheelR + archR);
    lowerShape.lineTo(rearAxleZ + archR * 0.95, sideSillY);
    lowerShape.lineTo(halfL - 0.05, sideSillY + 0.14);
    lowerShape.lineTo(halfL - 0.02, beltRearY + 0.06);
    lowerShape.lineTo(-0.32, bodyH + 0.02); // razor triangular roof apex!
    lowerShape.lineTo(-halfL + 0.06, beltFrontY);
    lowerShape.closePath();
  } else {
    // Smooth sculpted automotive lower monocoque with circular wheel-arch cutouts
    lowerShape.moveTo(-halfL + 0.08, sideSillY + 0.02);
    lowerShape.lineTo(frontAxleZ - archR, sideSillY);
    lowerShape.absarc(frontAxleZ, wheelR, archR, Math.PI, 0, true);
    lowerShape.lineTo(rearAxleZ - archR, sideSillY);
    lowerShape.absarc(rearAxleZ, wheelR, archR, Math.PI, 0, true);
    lowerShape.lineTo(halfL - 0.07, sideSillY + 0.08);

    if (style === 'suv_box') {
      lowerShape.lineTo(halfL - 0.04, beltRearY);
      lowerShape.lineTo(-halfL + 0.25, beltFrontY);
      lowerShape.lineTo(-halfL + 0.06, beltFrontY - 0.14);
    } else if (style === 'muscle') {
      lowerShape.lineTo(halfL - 0.06, beltRearY);
      lowerShape.lineTo(rearAxleZ - 0.7, beltMidY + 0.04);
      lowerShape.lineTo(frontAxleZ + 0.6, beltMidY);
      lowerShape.lineTo(-halfL + 0.12, beltFrontY);
    } else {
      lowerShape.quadraticCurveTo(halfL + 0.03, (sideSillY + beltRearY) * 0.55, halfL - 0.08, beltRearY);
      lowerShape.quadraticCurveTo(rearAxleZ + 0.22, beltRearY + 0.1, rearAxleZ - 0.78, beltMidY + 0.07);
      lowerShape.quadraticCurveTo(0.0, beltMidY + 0.03, frontAxleZ + 0.62, beltMidY - 0.02);
      lowerShape.quadraticCurveTo(frontAxleZ - 0.08, beltFrontY + 0.12, -halfL + 0.45, beltFrontY * 0.92);
      lowerShape.quadraticCurveTo(-halfL + 0.06, sideSillY + 0.22, -halfL + 0.08, sideSillY + 0.02);
    }
    lowerShape.closePath();
  }

  const lowerDepth = spec.width - (isCyber ? 0.08 : 0.18);
  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: lowerDepth,
    bevelEnabled: !isCyber,
    bevelThickness: isCyber ? 0 : 0.085,
    bevelSize: isCyber ? 0 : 0.042,
    bevelSegments: isCyber ? 1 : 4,
    curveSegments: isCyber ? 4 : 18,
  });
  lowerGeo.translate(0, 0, -lowerDepth * 0.5);
  lowerGeo.rotateY(-Math.PI / 2);
  lowerGeo.computeVertexNormals();
  lowerGeo.setAttribute('uv2', lowerGeo.attributes.uv);
  disposables.push(lowerGeo);

  const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
  lowerMesh.castShadow = !isSoftwareGl;
  lowerMesh.receiveShadow = true;
  bodyGroup.add(lowerMesh);

  // Dark inner wheel well liners
  const linerGeo = new THREE.CylinderGeometry(archR - 0.015, archR - 0.015, wheelW + 0.16, 18, 1, false, 0, Math.PI);
  linerGeo.rotateZ(Math.PI / 2);
  disposables.push(linerGeo);
  for (const [lx, lz] of [
    [-halfW + 0.22, frontAxleZ],
    [halfW - 0.22, frontAxleZ],
    [-halfW + 0.22, rearAxleZ],
    [halfW - 0.22, rearAxleZ],
  ]) {
    const liner = new THREE.Mesh(linerGeo, wellMat);
    liner.position.set(lx, wheelR, lz);
    bodyGroup.add(liner);
  }

  // Underbody floor pan
  const floorPan = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.88, 0.1, spec.length * 0.86),
    wellMat,
  );
  floorPan.position.set(0, sideSillY - 0.01, 0.02);
  disposables.push(floorPan.geometry);
  bodyGroup.add(floorPan);

  // Wheel arch flare lips (matte black armored flares for SUVs & Cybertruck!)
  const flareMat = isCyber || carId === 'merc_g63_amg' || carId === 'toyota_lc300' || carId === 'lamborghini_urus'
    ? darkMetalMat
    : paintMat;
  if (!isCyber) {
    const flareGeo = new THREE.TorusGeometry(archR + 0.01, isSUV ? 0.056 : 0.04, 7, 20, Math.PI);
    flareGeo.rotateY(Math.PI / 2);
    disposables.push(flareGeo);
    for (const side of [-1, 1]) {
      for (const az of [frontAxleZ, rearAxleZ]) {
        const flare = new THREE.Mesh(flareGeo, flareMat);
        flare.position.set(side * (halfW - 0.04), wheelR, az);
        bodyGroup.add(flare);
      }
    }
  } else {
    // Cybertruck matte-black angular trapezoidal fenders & bed liner
    const fBarGeo = new THREE.BoxGeometry(0.12, 0.08, archR * 1.45);
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.86, 0.08, 1.55), wellMat);
    bedLiner.position.set(0, beltRearY + 0.02, halfL - 0.9);
    disposables.push(fBarGeo, bedLiner.geometry);
    bodyGroup.add(bedLiner);
    for (const side of [-1, 1]) {
      for (const az of [frontAxleZ, rearAxleZ]) {
        const fb = new THREE.Mesh(fBarGeo, wellMat);
        fb.position.set(side * (halfW - 0.02), wheelR + archR + 0.01, az);
        bodyGroup.add(fb);
      }
    }
  }

  // ==========================================================
  // 2. DISTINCT CABIN GREENHOUSE + INTERIOR + BRAND ROOF LINES
  // ==========================================================
  if (isCyber) {
    // Cybertruck triangular dark side glass & steeply angled windshield
    const cgShape = new THREE.Shape();
    cgShape.moveTo(frontAxleZ + 0.35, beltFrontY + 0.04);
    cgShape.lineTo(-0.32, bodyH - 0.03);
    cgShape.lineTo(1.22, beltRearY + 0.14);
    cgShape.lineTo(frontAxleZ + 0.35, beltFrontY + 0.04);
    const cgW = spec.width - 0.04;
    const cgGeo = new THREE.ExtrudeGeometry(cgShape, { depth: cgW, bevelEnabled: false });
    cgGeo.translate(0, 0, -cgW * 0.5);
    cgGeo.rotateY(-Math.PI / 2);
    disposables.push(cgGeo);
    const cgMesh = new THREE.Mesh(cgGeo, glassMat);
    cgMesh.position.y = 0.02;
    bodyGroup.add(cgMesh);

    const wsMesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width * 0.9, 1.38), glassMat);
    wsMesh.position.set(0, (beltFrontY + bodyH) * 0.5 + 0.02, -0.95);
    wsMesh.rotation.x = -1.1;
    wsMesh.rotation.y = Math.PI;
    disposables.push(wsMesh.geometry);
    bodyGroup.add(wsMesh);
  } else {
    const cabinShape = new THREE.Shape();
    const cowlX =
      style === 'suv_box' ? frontAxleZ + 0.85 :
      style === 'supercar' || style === 'hypercar' ? frontAxleZ + 0.35 :
      style === 'muscle' ? frontAxleZ + 0.9 :
      frontAxleZ + 0.62;
    const roofPeakX =
      style === 'suv_box' ? cowlX + 0.45 :
      style === 'wagon' ? -0.35 :
      style === 'sedan' ? -0.3 :
      style === 'porsche911' ? -0.15 :
      -0.2;
    const roofEndX =
      style === 'suv_box' ? halfL - 0.25 :
      style === 'wagon' ? halfL - 0.58 :
      style === 'suv_coupe' ? halfL - 0.95 :
      style === 'sedan' ? 0.92 :
      style === 'muscle' ? 0.72 :
      0.58;
    const rearEndX =
      style === 'suv_box' ? halfL - 0.09 :
      style === 'wagon' ? halfL - 0.14 :
      style === 'porsche911' ? halfL - 0.16 :
      halfL - 0.28;

    cabinShape.moveTo(cowlX, beltMidY - 0.03);
    if (style === 'suv_box') {
      // Boxy flat windshield & tall upright rear tailgate (G63 / Cullinan / LC300!)
      cabinShape.lineTo(cowlX + 0.32, bodyH);
      cabinShape.lineTo(roofEndX, bodyH);
      cabinShape.lineTo(rearEndX, beltRearY - 0.02);
    } else if (style === 'wagon') {
      // Long muscular estate roof (Audi RS6 Avant!)
      cabinShape.quadraticCurveTo(cowlX + 0.35, bodyH * 0.95, roofPeakX, bodyH);
      cabinShape.lineTo(roofEndX, bodyH - 0.03);
      cabinShape.lineTo(rearEndX, beltRearY);
    } else if (style === 'porsche911') {
      // Iconic continuous sloping 911 teardrop silhouette
      cabinShape.quadraticCurveTo(cowlX + 0.42, bodyH * 0.97, roofPeakX, bodyH + 0.02);
      cabinShape.quadraticCurveTo(0.85, bodyH * 0.96, rearEndX, beltRearY);
    } else {
      cabinShape.quadraticCurveTo(cowlX + 0.42, bodyH * 0.94, roofPeakX, bodyH + 0.02);
      cabinShape.lineTo(roofEndX, bodyH - 0.02);
      cabinShape.quadraticCurveTo(roofEndX + 0.55, beltRearY + 0.2, rearEndX, beltRearY - 0.02);
    }
    cabinShape.closePath();

    const cabinW = spec.width * (style === 'suv_box' ? 0.84 : style === 'wagon' || style === 'sedan' ? 0.74 : 0.67);
    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
      depth: cabinW,
      bevelEnabled: true,
      bevelThickness: style === 'suv_box' ? 0.04 : 0.095,
      bevelSize: 0.03,
      bevelSegments: 3,
      curveSegments: 16,
    });
    cabinGeo.translate(0, 0, -cabinW * 0.5);
    cabinGeo.rotateY(-Math.PI / 2);
    cabinGeo.computeVertexNormals();
    disposables.push(cabinGeo);

    const cabinGlass = new THREE.Mesh(cabinGeo, glassMat);
    cabinGlass.renderOrder = 2;
    bodyGroup.add(cabinGlass);

    // Roof shell (carbon on M4/M5 CS/Supercars, panoramic glass on Teslas!)
    const useCarbonRoof =
      carId === 'bmw_m4_g82' ||
      carId === 'bmw_m5_f90' ||
      carId === 'merc_amg_gt' ||
      carId === 'lamborghini_aventador' ||
      carId === 'ferrari_sf90' ||
      carId === 'porsche_911_gt3rs';
    const roofLen = Math.max(0.85, roofEndX - roofPeakX + 0.15);
    const roofGeo = new THREE.BoxGeometry(cabinW * 0.92, 0.055, roofLen);
    disposables.push(roofGeo);
    const roofMat =
      carId === 'tesla_model_3' || carId === 'tesla_model_s' ? glassMat : useCarbonRoof ? carbonMat : paintMat;
    const roofPanel = new THREE.Mesh(roofGeo, roofMat);
    roofPanel.position.set(0, bodyH + 0.02, (roofPeakX + roofEndX) * 0.5);
    roofPanel.castShadow = !isSoftwareGl;
    bodyGroup.add(roofPanel);

    // Roof rails for SUV & Wagon (RS6 Avant, LC300, G63)
    if (isWagon || carId === 'toyota_lc300') {
      const railGeo = new THREE.BoxGeometry(0.045, 0.045, roofLen * 0.92);
      disposables.push(railGeo);
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(railGeo, darkMetalMat);
        rail.position.set(side * (cabinW * 0.42), bodyH + 0.06, (roofPeakX + roofEndX) * 0.5);
        bodyGroup.add(rail);
      }
    }

    // Double-bubble roof ribs for Toyota GR Supra MK5
    if (carId === 'toyota_supra_mk5') {
      const bubbleGeo = new THREE.SphereGeometry(0.24, 12, 8);
      bubbleGeo.scale(1, 0.22, 1.9);
      disposables.push(bubbleGeo);
      for (const sx of [-0.26, 0.26]) {
        const b = new THREE.Mesh(bubbleGeo, paintMat);
        b.position.set(sx, bodyH + 0.04, 0.12);
        bodyGroup.add(b);
      }
    }

    // Interior cockpit (sculpted dashboard, digital cluster, rotating sport steering wheel, seats)
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.24, 0.44), interiorMat);
    dash.position.set(0, beltMidY - 0.08, -0.45);
    const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.22), interiorMat);
    binnacle.position.set(-0.34, beltMidY + 0.05, -0.48);
    const clusterScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.095), clusterScreenMat);
    clusterScreen.position.set(-0.34, beltMidY + 0.05, -0.365);
    const steerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.26, 8), darkMetalMat);
    steerShaft.position.set(-0.34, beltMidY + 0.01, -0.36);
    steerShaft.rotation.x = Math.PI * 0.5 - 0.32;
    disposables.push(dash.geometry, binnacle.geometry, clusterScreen.geometry, steerShaft.geometry);
    bodyGroup.add(dash, binnacle, clusterScreen, steerShaft);

    // Realistic flat-bottom sport steering wheel group (pivot directly on hub so rotation.z spins cleanly!)
    const builtWheel = buildSteeringWheelRig(disposables, accentLeatherMat, interiorMat, chromeMat, darkMetalMat);
    steeringWheel.position.set(-0.34, beltMidY + 0.03, -0.24);
    steeringWheel.rotation.x = -0.32;
    steeringWheel.add(builtWheel);
    bodyGroup.add(steeringWheel);

    const seatBaseGeo = new THREE.BoxGeometry(0.42, 0.12, 0.46);
    const seatBackGeo = new THREE.BoxGeometry(0.38, isSUV ? 0.62 : 0.52, 0.1);
    const headrestGeo = new THREE.BoxGeometry(0.22, 0.15, 0.1);
    disposables.push(seatBaseGeo, seatBackGeo, headrestGeo);
    for (const sx of [-0.34, 0.34]) {
      const sb = new THREE.Mesh(seatBaseGeo, interiorMat);
      sb.position.set(sx, beltMidY - 0.3, 0.12);
      const sback = new THREE.Mesh(seatBackGeo, interiorMat);
      sback.position.set(sx, beltMidY - 0.05, 0.34);
      sback.rotation.x = -0.2;
      const hr = new THREE.Mesh(headrestGeo, accentLeatherMat);
      hr.position.set(sx, beltMidY + 0.22, 0.41);
      bodyGroup.add(sb, sback, hr);
    }

    // B-Pillars & frame
    const bGeo = new THREE.BoxGeometry(0.05, Math.max(0.28, bodyH - beltMidY), 0.08);
    disposables.push(bGeo);
    for (const side of [-1, 1]) {
      const bP = new THREE.Mesh(bGeo, darkMetalMat);
      bP.position.set(side * (cabinW * 0.5 + 0.02), (bodyH + beltMidY) * 0.5, 0.22);
      bodyGroup.add(bP);
    }
  }

  // ==========================================================
  // 3. UNIQUE MODEL-SPECIFIC SIGNATURE STRUCTURAL FEATURES
  // ==========================================================

  // Twin racing stripes for Mustang GT500 & Dodge Challenger Hellcat
  if (carId === 'ford_mustang_gt' || carId === 'dodge_challenger') {
    const sGeo = new THREE.BoxGeometry(0.22, 0.015, spec.length * 0.72);
    disposables.push(sGeo);
    for (const sx of [-0.19, 0.19]) {
      const st = new THREE.Mesh(sGeo, stripeMat);
      st.position.set(sx, beltFrontY + 0.045, -0.32);
      bodyGroup.add(st);
    }
  }

  // Dodge Challenger raised shaker hood scoop
  if (carId === 'dodge_challenger') {
    const shaker = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.72), darkMetalMat);
    shaker.position.set(0, beltFrontY + 0.09, -halfL * 0.44);
    disposables.push(shaker.geometry);
    bodyGroup.add(shaker);
  }

  // BMW M3 E46 power bulge hood dome
  if (carId === 'bmw_m3_e46') {
    const bulge = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.95), paintMat);
    bulge.position.set(0, beltFrontY + 0.03, -halfL * 0.45);
    disposables.push(bulge.geometry);
    bodyGroup.add(bulge);
  }

  // Audi R8 V10 iconic vertical carbon sideblades behind doors
  if (carId === 'audi_r8_v10') {
    const bladeGeo = new THREE.BoxGeometry(0.08, 0.56, 0.62);
    disposables.push(bladeGeo);
    for (const side of [-1, 1]) {
      const sb = new THREE.Mesh(bladeGeo, carbonMat);
      sb.position.set(side * (halfW - 0.04), 0.72, 0.72);
      bodyGroup.add(sb);
    }
  }

  // Bugatti Chiron iconic polished silver C-line side sweep & dark rear flank!
  if (carId === 'bugatti_chiron') {
    const cLineGeo = new THREE.TorusGeometry(0.56, 0.042, 8, 22, Math.PI * 1.25);
    cLineGeo.rotateY(Math.PI / 2);
    const flankGeo = new THREE.BoxGeometry(spec.width - 0.12, 0.52, spec.length * 0.44);
    disposables.push(cLineGeo, flankGeo);
    const flank = new THREE.Mesh(flankGeo, secondaryMat);
    flank.position.set(0, 0.58, halfL * 0.48);
    bodyGroup.add(flank);
    for (const side of [-1, 1]) {
      const cl = new THREE.Mesh(cLineGeo, chromeMat);
      cl.position.set(side * (halfW - 0.04), 0.72, 0.18);
      cl.rotation.x = Math.PI * 0.36;
      bodyGroup.add(cl);
    }
  }

  // Rolls-Royce Cullinan contrasting brushed silver satin hood & Spirit of Ecstasy ornament!
  if (carId === 'rolls_royce_cullinan') {
    const hoodCap = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.76, 0.045, 1.48), secondaryMat);
    hoodCap.position.set(0, beltFrontY + 0.025, -halfL + 0.92);
    const spirit = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.15, 8), chromeMat);
    spirit.position.set(0, beltFrontY + 0.12, -halfL + 0.12);
    disposables.push(hoodCap.geometry, spirit.geometry);
    bodyGroup.add(hoodCap, spirit);
  }

  // Mercedes-AMG G63 iconic hood-top amber turn signals, side running boards & rear spare wheel carrier!
  if (carId === 'merc_g63_amg') {
    const indMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    const indGeo = new THREE.BoxGeometry(0.11, 0.075, 0.16);
    const stepGeo = new THREE.BoxGeometry(0.24, 0.07, rearAxleZ - frontAxleZ - archR * 1.85);
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.26, 22), darkMetalMat);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 1.05, halfL + 0.14);
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.028, 8, 22), chromeMat);
    spareRing.position.set(0, 1.05, halfL + 0.26);
    disposables.push(indMat, indGeo, stepGeo, spareTire.geometry, spareRing.geometry);
    bodyGroup.add(spareTire, spareRing);

    for (const side of [-1, 1]) {
      const ind = new THREE.Mesh(indGeo, indMat);
      ind.position.set(side * (halfW - 0.18), beltFrontY + 0.04, -halfL + 0.34);
      const step = new THREE.Mesh(stepGeo, chromeMat);
      step.position.set(side * (halfW + 0.02), clearance + 0.02, 0.0);
      bodyGroup.add(ind, step);
    }
  }

  // Side mirrors (robust square mirrors on SUVs, sleek twin-stalk aero on sports cars)
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.036, 0.06), darkMetalMat);
    stalk.position.set(side * (halfW - 0.04), beltMidY + 0.14, isSUV ? -0.82 : -0.58);
    const cap = isSUV
      ? new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.12), paintMat)
      : new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), paintMat);
    if (!isSUV) cap.scale.set(1.25, 0.65, 0.9);
    cap.position.set(side * (halfW + 0.08), beltMidY + 0.18, isSUV ? -0.82 : -0.56);
    disposables.push(stalk.geometry, cap.geometry);
    bodyGroup.add(stalk, cap);
  }

  // ==========================================================
  // 4. BRAND-AUTHENTIC FRONT GRILLE, BADGE & HEADLIGHT SIGNATURES
  // ==========================================================
  const grilleY = isSUV ? sideSillY + 0.42 : sideSillY + 0.16;

  // Front splitter on performance cars (skip on boxy SUVs & Cybertruck)
  if (!isSUV && !isCyber) {
    const splitterMat = carId === 'nissan_gtr_r35' ? accentLeatherMat : carbonMat;
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width + 0.06, 0.045, 0.42), splitterMat);
    splitter.position.set(0, sideSillY - 0.01, -halfL + 0.14);
    disposables.push(splitter.geometry);
    bodyGroup.add(splitter);
  }

  if (spec.brand === 'BMW') {
    const isTall = carId === 'bmw_m4_g82';
    const isGold = carId === 'bmw_m5_f90';
    const surroundMat = isGold ? goldTrimMat : chromeMat;
    const kw = isTall ? 0.28 : 0.34;
    const kh = isTall ? 0.42 : 0.22;
    const ky = isTall ? sideSillY + 0.29 : grilleY + 0.09;
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.04, kh + 0.04, 0.07), surroundMat);
      frame.position.set(side * (kw * 0.55 + 0.03), ky, -halfL + 0.04);
      const fill = new THREE.Mesh(new THREE.BoxGeometry(kw, kh, 0.085), darkMetalMat);
      fill.position.set(side * (kw * 0.55 + 0.03), ky, -halfL + 0.035);
      disposables.push(frame.geometry, fill.geometry);
      bodyGroup.add(frame, fill);
      // Iconic vertical BMW kidney slats
      for (let s = -2; s <= 2; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.018, kh - 0.04, 0.095), darkMetalMat);
        slat.position.set(side * (kw * 0.55 + 0.03) + s * 0.052, ky, -halfL + 0.025);
        disposables.push(slat.geometry);
        bodyGroup.add(slat);
      }
    }
  } else if (spec.brand === 'Mercedes') {
    // Iconic Panamericana vertical-slat chrome grille
    const gw = carId === 'merc_g63_amg' ? 1.05 : 1.0;
    const gh = carId === 'merc_g63_amg' ? 0.36 : 0.22;
    const gy = carId === 'merc_g63_amg' ? beltFrontY - 0.22 : grilleY + 0.1;
    const bg = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 0.08), darkMetalMat);
    bg.position.set(0, gy, -halfL + 0.045);
    disposables.push(bg.geometry);
    bodyGroup.add(bg);
    const barCount = 9;
    for (let i = 0; i < barCount; i++) {
      const bx = -gw * 0.44 + (i / (barCount - 1)) * gw * 0.88;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, gh - 0.02, 0.095), chromeMat);
      bar.position.set(bx, gy, -halfL + 0.035);
      disposables.push(bar.geometry);
      bodyGroup.add(bar);
    }
  } else if (spec.brand === 'Audi') {
    // Massive hexagonal Singleframe honeycomb grille
    const ag = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.32, 0.08), meshGrilleMat);
    ag.position.set(0, grilleY + 0.1, -halfL + 0.04);
    const af = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 0.065), carId === 'audi_rs6' ? darkMetalMat : chromeMat);
    af.position.set(0, grilleY + 0.1, -halfL + 0.045);
    disposables.push(ag.geometry, af.geometry);
    bodyGroup.add(af, ag);
  } else if (carId === 'rolls_royce_cullinan') {
    // Majestic tall vertical chrome Pantheon temple grille
    const pw = 0.86;
    const ph = 0.56;
    const py = beltFrontY - 0.26;
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.08), darkMetalMat);
    pBack.position.set(0, py, -halfL + 0.04);
    const pTop = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.08, 0.06, 0.1), chromeMat);
    pTop.position.set(0, py + ph * 0.5, -halfL + 0.035);
    disposables.push(pBack.geometry, pTop.geometry);
    bodyGroup.add(pBack, pTop);
    for (let i = 0; i < 11; i++) {
      const bx = -pw * 0.45 + (i / 10) * pw * 0.9;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.024, ph, 0.1), chromeMat);
      bar.position.set(bx, py, -halfL + 0.032);
      disposables.push(bar.geometry);
      bodyGroup.add(bar);
    }
  } else if (carId === 'bugatti_chiron') {
    // Iconic curved horseshoe Bugatti front grille
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 18), chromeMat);
    ring.position.set(0, grilleY + 0.1, -halfL + 0.03);
    ring.scale.set(0.9, 1.15, 1);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(0.23, 18), meshGrilleMat);
    fill.position.set(0, grilleY + 0.1, -halfL + 0.02);
    fill.rotation.y = Math.PI;
    fill.scale.set(0.9, 1.15, 1);
    disposables.push(ring.geometry, fill.geometry);
    bodyGroup.add(ring, fill);
  } else if (carId === 'toyota_lc300') {
    // Bold stacked horizontal chrome SUV grille bars
    const bg = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.38, 0.08), darkMetalMat);
    bg.position.set(0, beltFrontY - 0.24, -halfL + 0.04);
    disposables.push(bg.geometry);
    bodyGroup.add(bg);
    for (let i = 0; i < 4; i++) {
      const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.042, 0.1), chromeMat);
      hBar.position.set(0, beltFrontY - 0.12 - i * 0.09, -halfL + 0.03);
      disposables.push(hBar.geometry);
      bodyGroup.add(hBar);
    }
  } else if (isEV && !isCyber) {
    // Clean sleek grille-less Tesla / Taycan nose with thin lower cooling slit
    const slit = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.56, 0.11, 0.07), darkMetalMat);
    slit.position.set(0, sideSillY + 0.11, -halfL + 0.045);
    disposables.push(slit.geometry);
    bodyGroup.add(slit);
  } else if (!isCyber) {
    // Aggressive honeycomb center intake (Lamborghini, Ferrari, Mustang, Challenger, Supra, GT-R, Porsche)
    const mg = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.52, 0.22, 0.08), meshGrilleMat);
    mg.position.set(0, grilleY + 0.04, -halfL + 0.045);
    disposables.push(mg.geometry);
    bodyGroup.add(mg);
  }

  // Brand emblem crest on hood / nose
  if (!isCyber) {
    const badgeTex = getBrandBadgeTexture(spec.brand);
    const badgeMat = new THREE.MeshStandardMaterial({
      map: badgeTex,
      transparent: true,
      roughness: 0.25,
      metalness: 0.6,
    });
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), badgeMat);
    badge.position.set(0, isSUV ? beltFrontY - 0.08 : beltFrontY - 0.05, -halfL + 0.012);
    badge.rotation.y = Math.PI;
    disposables.push(badgeMat, badge.geometry);
    bodyGroup.add(badge);
  }

  // Dynamic Customizable Uzbek License Plate (Front & Rear)
  mountLicensePlates(
    bodyGroup,
    config.plateNumber || '01 A 777 AA',
    maxAniso,
    disposables,
    [0, sideSillY + (isSUV || isCyber ? 0.2 : 0.15), -halfL - 0.01],
    [0, sideSillY + (isSUV || isCyber ? 0.36 : 0.3), halfL + 0.015],
    darkMetalMat,
    1.0,
  );

  // Headlights with Brand-Distinct DRL Signatures
  const headLedColor = carId === 'bmw_m5_f90' ? 0xfacc15 : 0xeaf4ff;
  const headLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: headLedColor,
    emissiveIntensity: 3.8,
    roughness: 0.08,
  });
  const headHousingMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.3, metalness: 0.6 });
  disposables.push(headLedMat, headHousingMat);

  if (isCyber) {
    // Full-width iconic Cybertruck glowing white front laser blade
    const bar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.96, 0.055, 0.08), headLedMat);
    bar.position.set(0, beltFrontY - 0.02, -halfL + 0.05);
    disposables.push(bar.geometry);
    bodyGroup.add(bar);
  } else {
    const hlY = isSUV ? beltFrontY - 0.2 : beltFrontY - 0.08;
    for (const side of [-1, 1]) {
      const hg = new THREE.Group();
      hg.position.set(side * (halfW - 0.34), hlY, -halfL + 0.16);
      hg.rotation.y = side * -0.22;

      if (carId === 'merc_g63_amg') {
        // Classic round G-Wagon halo headlights
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 20), headLedMat);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), headLedMat);
        lens.rotation.y = Math.PI;
        disposables.push(ring.geometry, lens.geometry);
        hg.add(ring, lens);
      } else if (carId === 'dodge_challenger') {
        // Quad round muscle headlights!
        for (const ox of [-0.11, 0.11]) {
          const r = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 16), headLedMat);
          r.position.x = ox;
          disposables.push(r.geometry);
          hg.add(r);
        }
      } else if (carId === 'bmw_m3_e46') {
        // Classic BMW Angel-Eye twin halo rings
        for (const ox of [-0.1, 0.1]) {
          const r = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.016, 8, 16), headLedMat);
          r.position.x = ox;
          disposables.push(r.geometry);
          hg.add(r);
        }
      } else if (carId === 'porsche_911_gt3rs') {
        // Iconic tilted oval Porsche frog-eye headlights
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), headLedMat);
        dome.scale.set(0.85, 0.72, 1.25);
        hg.rotation.x = 0.45;
        disposables.push(dome.geometry);
        hg.add(dome);
      } else if (carId === 'ford_mustang_gt') {
        // Iconic Mustang tri-bar vertical LED gills
        for (const ox of [-0.12, 0, 0.12]) {
          const tri = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.05), headLedMat);
          tri.position.x = ox;
          tri.rotation.z = side * 0.25;
          disposables.push(tri.geometry);
          hg.add(tri);
        }
      } else if (carId === 'lamborghini_aventador' || carId === 'lamborghini_urus') {
        // Iconic glowing Lamborghini Y-shaped DRL blades
        const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.06), headLedMat);
        const yTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.06), headLedMat);
        yTop.position.set(side * -0.1, 0.045, 0);
        yTop.rotation.z = side * 0.52;
        const yBot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.06), headLedMat);
        yBot.position.set(side * -0.1, -0.045, 0);
        yBot.rotation.z = side * -0.52;
        disposables.push(yStem.geometry, yTop.geometry, yBot.geometry);
        hg.add(yStem, yTop, yBot);
      } else {
        // Sharp modern multi-projector LED + L/horizontal DRL
        const hBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, isSUV ? 0.14 : 0.1, 0.16), headHousingMat);
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.028, 0.04), headLedMat);
        drl.position.set(0, -0.03, -0.07);
        const proj = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), headLedMat);
        proj.position.set(0, 0.01, -0.07);
        disposables.push(hBox.geometry, drl.geometry, proj.geometry);
        hg.add(hBox, drl, proj);
      }
      bodyGroup.add(hg);
    }
  }

  // ==========================================================
  // 5. REAR TAILLIGHTS, DIFFUSER, EXHAUSTS (OR CLEAN EV REAR!) & SPOILER
  // ==========================================================
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1e1e,
    emissiveIntensity: 1.9,
    roughness: 0.15,
  });
  disposables.push(brakeLightMat);

  const tlY = isCyber ? beltRearY - 0.02 : isSUV ? beltRearY - 0.2 : beltRearY - 0.1;
  if (isCyber || carId === 'bugatti_chiron' || carId === 'porsche_taycan' || carId === 'porsche_911_gt3rs' || carId === 'audi_rs6') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.9, isCyber ? 0.055 : 0.048, 0.08), brakeLightMat);
    bar.position.set(0, tlY, halfL - 0.01);
    disposables.push(bar.geometry);
    bodyGroup.add(bar);
  } else if (carId === 'nissan_gtr_r35') {
    // Iconic GT-R quad round red rings
    for (const tx of [-0.62, -0.4, 0.4, 0.62]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 8, 18), brakeLightMat);
      ring.position.set(tx, tlY, halfL - 0.01);
      disposables.push(ring.geometry);
      bodyGroup.add(ring);
    }
  } else if (carId === 'ferrari_sf90') {
    // Iconic Ferrari quad squircle rear lamps
    for (const tx of [-0.66, -0.42, 0.42, 0.66]) {
      const sq = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.07), brakeLightMat);
      sq.position.set(tx, tlY, halfL - 0.01);
      disposables.push(sq.geometry);
      bodyGroup.add(sq);
    }
  } else if (carId === 'ford_mustang_gt') {
    // Iconic Mustang tri-bar vertical red taillights
    for (const side of [-1, 1]) {
      for (const ox of [-0.14, 0, 0.14]) {
        const tri = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.22, 0.07), brakeLightMat);
        tri.position.set(side * (halfW - 0.34) + ox, tlY, halfL - 0.01);
        disposables.push(tri.geometry);
        bodyGroup.add(tri);
      }
    }
  } else if (carId === 'dodge_challenger') {
    // Classic full-width blacked-out red rectangle halo
    const backing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.2, 0.06), wellMat);
    backing.position.set(0, tlY, halfL - 0.015);
    const topL = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.84, 0.032, 0.07), brakeLightMat);
    topL.position.set(0, tlY + 0.075, halfL - 0.005);
    const botL = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.84, 0.032, 0.07), brakeLightMat);
    botL.position.set(0, tlY - 0.075, halfL - 0.005);
    disposables.push(backing.geometry, topL.geometry, botL.geometry);
    bodyGroup.add(backing, topL, botL);
  } else {
    // Sleek split L-blade / wrap-around rear lamps
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, isSUV ? 0.14 : 0.095, 0.08), brakeLightMat);
      lamp.position.set(side * (halfW - 0.32), tlY, halfL - 0.01);
      disposables.push(lamp.geometry);
      bodyGroup.add(lamp);
    }
  }

  // Rear diffuser
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.86, isSUV ? 0.16 : 0.19, 0.28),
    carbonMat,
  );
  diffuser.position.set(0, sideSillY + 0.06, halfL - 0.08);
  disposables.push(diffuser.geometry);
  bodyGroup.add(diffuser);

  // Exhaust Pipes & Nitro Flames (EVs get NO exhaust pipes, G63 gets SIDE-EXIT chrome exhausts!)
  const nitroFlames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.085, 1.0, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: isEV ? 0x22d3ee : 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(flameGeo, flameMat);

  if (isEV) {
    // Subtle clean EV electric glow strips instead of exhaust pipes
    for (const sx of [-0.46, 0.46]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(sx, sideSillY + 0.08, halfL + 0.56);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }
  } else if (carId === 'merc_g63_amg') {
    // Authentic G63 twin side-exit chrome exhaust pipes under doors!
    const sidePipeGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.28, 12);
    sidePipeGeo.rotateZ(Math.PI / 2);
    disposables.push(sidePipeGeo);
    for (const side of [-1, 1]) {
      for (const zOff of [0.35, 0.52]) {
        const sp = new THREE.Mesh(sidePipeGeo, chromeMat);
        sp.position.set(side * (halfW + 0.02), clearance + 0.05, zOff);
        bodyGroup.add(sp);
      }
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(side * (halfW + 0.05), clearance + 0.05, 1.25);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }
  } else {
    const isOvalRS = carId === 'audi_rs6' || carId === 'audi_r8_v10';
    const isCenterTwin = carId === 'porsche_911_gt3rs' || carId === 'lamborghini_aventador' || carId === 'ferrari_sf90';
    const xOffsets = isOvalRS ? [-0.52, 0.52] : isCenterTwin ? [-0.16, 0.16] : [-0.54, -0.37, 0.37, 0.54];
    const exGeo = new THREE.CylinderGeometry(isOvalRS ? 0.095 : 0.064, isOvalRS ? 0.095 : 0.068, 0.24, 14, 1, true);
    exGeo.rotateX(Math.PI / 2);
    const exInGeo = new THREE.CylinderGeometry(isOvalRS ? 0.08 : 0.052, isOvalRS ? 0.08 : 0.052, 0.22, 12);
    exInGeo.rotateX(Math.PI / 2);
    disposables.push(exGeo, exInGeo);

    const exY = isCenterTwin && (carId === 'lamborghini_aventador' || carId === 'ferrari_sf90') ? 0.52 : sideSillY + 0.11;
    for (const xOff of xOffsets) {
      const tip = new THREE.Mesh(exGeo, exhaustMat);
      tip.position.set(xOff, exY, halfL + 0.035);
      if (isOvalRS) tip.scale.set(1.4, 0.78, 1);
      const inner = new THREE.Mesh(exInGeo, wellMat);
      inner.position.set(xOff, exY, halfL + 0.025);
      if (isOvalRS) inner.scale.set(1.4, 0.78, 1);
      bodyGroup.add(tip, inner);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(xOff, exY, halfL + 0.6);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }
  }

  // Customizable Rear Spoiler
  if (config.spoiler !== 'none' && !isCyber && style !== 'suv_box') {
    const spoilerMat = config.spoiler === 'carbon' ? carbonMat : paintMat;
    if (config.spoiler === 'lip') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.84, 0.055, 0.2), spoilerMat);
      lip.position.set(0, beltRearY + 0.06, halfL - 0.12);
      lip.rotation.x = 0.26;
      disposables.push(lip.geometry);
      bodyGroup.add(lip);
    } else {
      const isPro = config.spoiler === 'carbon';
      const bladeW = isPro ? spec.width + 0.18 : spec.width * 0.96;
      const bladeH = isPro ? 0.34 : 0.23;
      const pillarGeo = new THREE.BoxGeometry(0.055, bladeH, 0.24);
      const wingGeo = new THREE.BoxGeometry(bladeW, 0.048, isPro ? 0.38 : 0.3);
      const endplateGeo = new THREE.BoxGeometry(0.038, 0.22, 0.42);
      disposables.push(pillarGeo, wingGeo, endplateGeo);

      for (const side of [-1, 1]) {
        const pil = new THREE.Mesh(pillarGeo, carbonMat);
        pil.position.set(side * 0.5, beltRearY + bladeH * 0.5, halfL - 0.26);
        bodyGroup.add(pil);
        const ep = new THREE.Mesh(endplateGeo, spoilerMat);
        ep.position.set(side * (bladeW * 0.5), beltRearY + bladeH + 0.03, halfL - 0.3);
        bodyGroup.add(ep);
      }
      const blade = new THREE.Mesh(wingGeo, spoilerMat);
      blade.position.set(0, beltRearY + bladeH + 0.03, halfL - 0.3);
      blade.rotation.x = 0.12;
      blade.castShadow = !isSoftwareGl;
      bodyGroup.add(blade);
    }
  }

  // Volumetric headlight cones
  const headlightConeGroup = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(1.85, 10.5, 16, 1, true);
  coneGeo.rotateX(Math.PI / 2);
  coneGeo.translate(0, 0, -5.25);
  const coneMat = createVolumetricConeMaterial(0xdbeafe, 0.15);
  disposables.push(coneGeo, coneMat);
  for (const side of [-1, 1]) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(side * (halfW - 0.34), isSUV ? 0.85 : 0.52, -halfL);
    headlightConeGroup.add(cone);
  }
  headlightConeGroup.visible = showVolumetrics;
  bodyGroup.add(headlightConeGroup);

  // Underglow neon plane + optional point light
  const underglowActive = config.underglow && config.underglow !== 'none';
  const underglowMat = new THREE.MeshBasicMaterial({
    color: underglowActive ? config.underglow : '#000000',
    map: sharedShadowTex,
    transparent: true,
    opacity: underglowActive ? 0.55 : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ugMesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width * 1.45, spec.length * 1.25), underglowMat);
  ugMesh.geometry.rotateX(-Math.PI / 2);
  ugMesh.position.y = 0.04;
  root.add(ugMesh);
  disposables.push(ugMesh.geometry, underglowMat);

  let underglowLight: THREE.PointLight | null = null;
  if (underglowActive && !isSoftwareGl) {
    underglowLight = new THREE.PointLight(config.underglow, 2.5, 6);
    underglowLight.position.set(0, 0.35, 0);
    root.add(underglowLight);
  }

  // Soft radial contact shadow plane
  const csMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.55, spec.length * 1.42),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  csMesh.geometry.rotateX(-Math.PI / 2);
  csMesh.position.y = 0.02;
  root.add(csMesh);
  disposables.push(csMesh.geometry, csMesh.material as THREE.Material);

  // ==========================================================
  // 6. HYPER-REALISTIC MULTI-PART WHEELS (LATHE TIRE + RIM + ROTOR + CALIPER)
  // ==========================================================
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d1015, roughness: 0.88, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: config.rimStyle === 'gold' ? '#d4af37' : config.rimColor,
    metalness: 0.94,
    roughness: 0.16,
  });
  const discMat = new THREE.MeshStandardMaterial({ map: sharedDiscTex, metalness: 0.88, roughness: 0.3 });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: config.caliperColor || '#ef4444',
    metalness: 0.4,
    roughness: 0.28,
    clearcoat: 0.9,
  });
  const nutMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.92, roughness: 0.22 });

  const tireGeo = createRealisticTireGeometry(wheelR, wheelW);
  const rimBarrelGeo = new THREE.CylinderGeometry(wheelR * 0.67, wheelR * 0.67, wheelW - 0.02, 22, 1, true);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimLipGeo = new THREE.TorusGeometry(wheelR * 0.665, 0.022, 8, 24);
  rimLipGeo.rotateY(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, 0.042, 20);
  discGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.11, 0.2, 0.13);
  const hubGeo = new THREE.CylinderGeometry(0.068, 0.075, 0.06, isCyber ? 7 : 12);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeCount = isCyber ? 7 : config.rimStyle === 'mesh' ? 10 : 5;
  const spokeGeo = new THREE.BoxGeometry(0.036, wheelR * 0.64, isCyber ? 0.16 : config.rimStyle === 'aero' ? 0.12 : 0.044);
  disposables.push(tireMat, rimMat, discMat, caliperMat, nutMat, tireGeo, rimBarrelGeo, rimLipGeo, discGeo, caliperGeo, hubGeo, spokeGeo);

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPositions: Array<[number, number, number, boolean]> = [
    [-halfW + 0.05, wheelR, frontAxleZ, true],
    [halfW - 0.05, wheelR, frontAxleZ, true],
    [-halfW + 0.05, wheelR, rearAxleZ, false],
    [halfW - 0.05, wheelR, rearAxleZ, false],
  ];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    root.add(steerPivot);
    if (isFront) frontSteerPivots.push(steerPivot);
    const outSign = wx < 0 ? -1 : 1;

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(outSign * -0.02, 0.09, 0.12);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    spinGroup.add(tire);
    spinGroup.add(new THREE.Mesh(rimBarrelGeo, rimMat));

    const outerLip = new THREE.Mesh(rimLipGeo, rimMat);
    outerLip.position.x = outSign * (wheelW * 0.44);
    spinGroup.add(outerLip);

    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.x = outSign * -0.03;
    spinGroup.add(disc);

    const hub = new THREE.Mesh(hubGeo, nutMat);
    hub.position.x = outSign * (wheelW * 0.34);
    spinGroup.add(hub);

    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      const radMid = wheelR * 0.35;
      spoke.position.set(outSign * (wheelW * 0.34), Math.cos(ang) * radMid, Math.sin(ang) * radMid);
      spoke.rotation.x = -ang;
      spoke.rotation.z = outSign * -0.14;
      spinGroup.add(spoke);
    }

    wheels.push(spinGroup);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontSteerPivots,
    steeringWheel,
    brakeLightMat,
    headlightConeGroup,
    nitroFlames,
    underglowMat,
    underglowLight,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
