import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { TrackSpec, WeatherSpec } from '../shared/catalog';
import {
  createAsphaltTextureSet,
  createBuildingWindowTexture,
  createCurbTexture,
  createGarageFloorTextureSet,
  createTerrainTextureSet,
} from './textures';

export interface BuiltTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: Array<{ pos: THREE.Vector3; tangent: THREE.Vector3; normal: THREE.Vector3; binormal: THREE.Vector3 }>;
  totalLength: number;
  width: number;
  minimapPoints: Array<{ x: number; y: number }>;
  getNearestInfo: (x: number, z: number) => {
    index: number;
    t: number;
    point: THREE.Vector3;
    tangent: THREE.Vector3;
    distance: number;
    signedOffset: number;
  };
  startLights: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function buildTrackScene(
  track: TrackSpec,
  weather: WeatherSpec,
  maxAniso: number,
  isSoftwareGl: boolean,
  enablePlanarReflections: boolean,
  enableVolumetrics: boolean,
): BuiltTrack {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const pts = track.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const totalLength = curve.getLength();
  const segments = 320;
  const halfW = track.width * 0.5;

  const samples: BuiltTrack['samples'] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();
    samples.push({ pos, tangent, normal, binormal });
  }

  // Minimap projection points
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 1);
  const minimapPoints: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < samples.length; i += 4) {
    const s = samples[i];
    minimapPoints.push({
      x: ((s.pos.x - minX) / span) * 80 + 10 + (1 - (maxX - minX) / span) * 40,
      y: ((s.pos.z - minZ) / span) * 80 + 10 + (1 - (maxZ - minZ) / span) * 40,
    });
  }

  // 1. Extruded Ribbon Road Mesh with AO + Normal + Roughness + Wetness
  const roadTex = createAsphaltTextureSet(maxAniso, weather.roadWetness);
  roadTex.map.repeat.set(1, Math.round(totalLength / 18));
  roadTex.normalMap.repeat.set(1, Math.round(totalLength / 18));
  roadTex.roughnessMap.repeat.set(1, Math.round(totalLength / 18));
  roadTex.aoMap.repeat.set(1, Math.round(totalLength / 18));
  disposables.push(roadTex.map, roadTex.normalMap, roadTex.roughnessMap, roadTex.aoMap);

  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbVertsL: number[] = [];
  const curbVertsR: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];

  const railVertsL: number[] = [];
  const railVertsR: number[] = [];
  const railIndices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const s = samples[i];
    const v = i / segments;

    // Road left & right
    const rL = s.pos.clone().addScaledVector(s.binormal, -halfW);
    const rR = s.pos.clone().addScaledVector(s.binormal, halfW);
    roadVerts.push(rL.x, rL.y + 0.03, rL.z, rR.x, rR.y + 0.03, rR.z);
    roadUvs.push(0, v, 1, v);

    // Curbs (1.15m wide apex strips)
    const cLO = s.pos.clone().addScaledVector(s.binormal, -(halfW + 1.15));
    const cRO = s.pos.clone().addScaledVector(s.binormal, halfW + 1.15);
    curbVertsL.push(cLO.x, cLO.y + 0.09, cLO.z, rL.x, rL.y + 0.09, rL.z);
    curbVertsR.push(rR.x, rR.y + 0.09, rR.z, cRO.x, cRO.y + 0.09, cRO.z);
    curbUvs.push(0, v * 58, 1, v * 58);

    // Concrete barrier walls
    const wL = s.pos.clone().addScaledVector(s.binormal, -(halfW + 1.35));
    const wR = s.pos.clone().addScaledVector(s.binormal, halfW + 1.35);
    railVertsL.push(wL.x, wL.y, wL.z, wL.x, wL.y + 1.05, wL.z);
    railVertsR.push(wR.x, wR.y, wR.z, wR.x, wR.y + 1.05, wR.z);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIndices.push(a, c, b, b, c, d);
      curbIndices.push(a, c, b, b, c, d);
      railIndices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setAttribute('uv2', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshPhysicalMaterial({
    map: roadTex.map,
    normalMap: roadTex.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: roadTex.roughnessMap,
    aoMap: roadTex.aoMap,
    aoMapIntensity: 0.75,
    roughness: weather.roadWetness > 0.5 ? 0.42 : 0.82,
    metalness: weather.roadWetness > 0.5 ? 0.25 : 0.04,
    clearcoat: weather.roadWetness * 0.9,
    clearcoatRoughness: 0.14,
  });
  // Slight wet asphalt sheen tint
  if (weather.id === 'rain') {
    roadMat.transparent = true;
    roadMat.opacity = 0.88;
  }
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // Real-time Planar Reflection underneath wet asphalt in Rain or for Orol coastal water
  const trackCenter = new THREE.Vector3((minX + maxX) * 0.5, -0.02, (minZ + maxZ) * 0.5);
  if (!isSoftwareGl && enablePlanarReflections && (weather.id === 'rain' || track.theme === 'coast')) {
    const reflGeo = new THREE.PlaneGeometry(760, 760);
    const reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: track.theme === 'coast' ? 0x3b6e78 : 0x5c6878,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(trackCenter.x, weather.id === 'rain' ? 0.005 : -0.35, trackCenter.z);
    group.add(reflector);
    disposables.push(reflGeo);
  }

  // Curbs
  const curbTex = createCurbTexture(maxAniso);
  disposables.push(curbTex);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.65,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  disposables.push(curbMat);
  for (const verts of [curbVertsL, curbVertsR]) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    cg.setIndex(curbIndices);
    cg.computeVertexNormals();
    const cm = new THREE.Mesh(cg, curbMat);
    cm.receiveShadow = true;
    group.add(cm);
    disposables.push(cg);
  }

  // Concrete barriers
  const railMat = new THREE.MeshStandardMaterial({
    color: track.theme === 'desert' ? 0xc2a88d : 0x64748b,
    roughness: 0.85,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  disposables.push(railMat);
  for (const verts of [railVertsL, railVertsR]) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    rg.setIndex(railIndices);
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, railMat);
    rm.castShadow = !isSoftwareGl;
    rm.receiveShadow = true;
    group.add(rm);
    disposables.push(rg);
  }

  // 2. Vast Surrounding Terrain (no void edges) with Procedural Normal + Roughness + AO
  const terrTex = createTerrainTextureSet(track.theme, maxAniso);
  disposables.push(terrTex.map, terrTex.normalMap, terrTex.roughnessMap, terrTex.aoMap);
  const groundGeo = new THREE.PlaneGeometry(1800, 1800, 64, 64);
  groundGeo.rotateX(-Math.PI / 2);
  // Subtle height mounds outside road corridor
  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gPos.count; i++) {
    const gx = gPos.getX(i) + trackCenter.x;
    const gz = gPos.getZ(i) + trackCenter.z;
    gPos.setX(i, gx);
    gPos.setZ(i, gz);
    // Keep terrain cleanly below road center so zero Z-fighting
    let minD = Infinity;
    for (let j = 0; j < samples.length; j += 8) {
      const dx = gx - samples[j].pos.x;
      const dz = gz - samples[j].pos.z;
      const d = dx * dx + dz * dz;
      if (d < minD) minD = d;
    }
    const dist = Math.sqrt(minD);
    if (dist > halfW + 14) {
      const hill =
        track.theme === 'mountain'
          ? Math.min(85, (dist - halfW - 14) * 0.34) * (0.65 + 0.35 * Math.sin(gx * 0.025) * Math.cos(gz * 0.025))
          : track.theme === 'desert'
            ? Math.min(28, (dist - halfW - 14) * 0.14) * (0.6 + 0.4 * Math.sin(gx * 0.03 + gz * 0.02))
            : Math.max(-0.5, Math.min(6, (dist - halfW - 14) * 0.03));
      gPos.setY(i, hill - 0.5);
    } else {
      gPos.setY(i, -0.55);
    }
  }
  groundGeo.computeVertexNormals();
  groundGeo.setAttribute('uv2', groundGeo.attributes.uv);

  const groundMat = new THREE.MeshStandardMaterial({
    map: terrTex.map,
    normalMap: terrTex.normalMap,
    roughnessMap: terrTex.roughnessMap,
    aoMap: terrTex.aoMap,
    roughness: track.theme === 'coast' ? 0.55 : 0.92,
    metalness: track.theme === 'coast' ? 0.18 : 0.02,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // 3. Start/Finish Gantry Arch + Checkered Strip + Animated Start Lights
  const startS = samples[0];
  const gantry = new THREE.Group();
  gantry.position.copy(startS.pos);
  const startQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), startS.tangent);
  gantry.quaternion.copy(startQuat);

  const pillarGeo = new THREE.BoxGeometry(0.95, 7.6, 1.1);
  const trussGeo = new THREE.BoxGeometry(track.width + 4.4, 1.25, 1.4);
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.85, roughness: 0.3 });
  disposables.push(pillarGeo, trussGeo, trussMat, accentMat);

  const pL = new THREE.Mesh(pillarGeo, trussMat);
  pL.position.set(-(halfW + 1.8), 3.8, 0);
  pL.castShadow = !isSoftwareGl;
  const pR = pL.clone();
  pR.position.x = halfW + 1.8;
  const beam = new THREE.Mesh(trussGeo, trussMat);
  beam.position.set(0, 7.6, 0);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(track.width + 3.2, 0.22, 1.46), accentMat);
  strip.position.set(0, 7.1, 0);
  disposables.push(strip.geometry);
  gantry.add(pL, pR, beam, strip);

  // Checkered start line decal
  const chkCanvas = document.createElement('canvas');
  chkCanvas.width = 256;
  chkCanvas.height = 32;
  const cCtx = chkCanvas.getContext('2d')!;
  for (let cx = 0; cx < 16; cx++) {
    for (let cy = 0; cy < 2; cy++) {
      cCtx.fillStyle = (cx + cy) % 2 === 0 ? '#f8fafc' : '#0f172a';
      cCtx.fillRect(cx * 16, cy * 16, 16, 16);
    }
  }
  const chkTex = new THREE.CanvasTexture(chkCanvas);
  chkTex.colorSpace = THREE.SRGBColorSpace;
  const chkGeo = new THREE.PlaneGeometry(track.width - 0.6, 2.2);
  chkGeo.rotateX(-Math.PI / 2);
  const chkMat = new THREE.MeshBasicMaterial({
    map: chkTex,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const chkMesh = new THREE.Mesh(chkGeo, chkMat);
  chkMesh.position.y = 0.055;
  gantry.add(chkMesh);
  disposables.push(chkTex, chkGeo, chkMat);

  // 3 Start lights
  const startLights: THREE.MeshStandardMaterial[] = [];
  const lightGeo = new THREE.SphereGeometry(0.28, 12, 10);
  disposables.push(lightGeo);
  for (let i = -1; i <= 1; i++) {
    const lMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const lMesh = new THREE.Mesh(lightGeo, lMat);
    lMesh.position.set(i * 1.4, 6.7, 0.72);
    gantry.add(lMesh);
    startLights.push(lMat);
    disposables.push(lMat);
  }
  group.add(gantry);

  // 4. Streetlamps with Volumetric Light Cones along the track
  const lampCount = 26;
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.2, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.75 });
  const bulbGeo = new THREE.BoxGeometry(0.85, 0.18, 0.35);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: weather.id === 'night' || weather.id === 'rain' || weather.id === 'fog' ? 0xfbbf24 : 0x64748b,
    emissiveIntensity: weather.id === 'night' ? 3.5 : weather.id === 'rain' || weather.id === 'fog' ? 2.2 : 0.2,
  });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
  disposables.push(poleGeo, poleMat, bulbGeo, bulbMat);

  const volGeo = new THREE.ConeGeometry(4.2, 7.5, 10, 1, true);
  volGeo.translate(0, -3.75, 0);
  const volMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: weather.id === 'night' ? 0.085 : weather.id === 'fog' ? 0.07 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const volInst = enableVolumetrics && (weather.id === 'night' || weather.id === 'fog')
    ? new THREE.InstancedMesh(volGeo, volMat, lampCount)
    : null;
  disposables.push(volGeo, volMat);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const si = Math.floor((i / lampCount) * segments);
    const s = samples[si];
    const side = i % 2 === 0 ? 1 : -1;
    const lp = s.pos.clone().addScaledVector(s.binormal, side * (halfW + 2.4));
    dummy.position.set(lp.x, lp.y + 3.6, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    const bp = lp.clone().addScaledVector(s.binormal, -side * 1.1);
    dummy.position.set(bp.x, lp.y + 7.1, bp.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    if (volInst) {
      dummy.position.set(bp.x, lp.y + 7.0, bp.z);
      dummy.updateMatrix();
      volInst.setMatrixAt(i, dummy.matrix);
    }
  }
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, bulbInst);
  if (volInst) {
    volInst.computeBoundingSphere();
    group.add(volInst);
  }

  // 5. Theme-Specific Instanced Architecture & Nature Landmarks
  const propCount = 72;
  const dummyColor = new THREE.Color();

  if (track.theme === 'city') {
    const bTex = createBuildingWindowTexture(maxAniso);
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      map: bTex.map,
      emissive: 0xffffff,
      emissiveMap: bTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.45 : 0.45,
      roughness: 0.32,
      metalness: 0.65,
    });
    const inst = new THREE.InstancedMesh(bGeo, bMat, propCount);
    disposables.push(bTex.map, bTex.emissiveMap, bGeo, bMat);

    for (let i = 0; i < propCount; i++) {
      const s = samples[Math.floor((i / propCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 18 + ((i * 37) % 52);
      const h = 18 + ((i * 29) % 54);
      const w = 10 + ((i * 13) % 14);
      const d = 10 + ((i * 17) % 14);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      dummy.position.set(bp.x, bp.y + h * 0.5 - 1, bp.z);
      dummy.rotation.set(0, ((i * 19) % 10) * 0.08, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      dummyColor.setHSL(0.58 + (i % 5) * 0.02, 0.22, 0.55 + (i % 4) * 0.08);
      inst.setColorAt(i, dummyColor);
    }
    inst.computeBoundingSphere();
    group.add(inst);
  } else if (track.theme === 'desert') {
    // Sandstone mesas + turquoise Registon domes
    const domeGeo = new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5a4,
      roughness: 0.24,
      metalness: 0.15,
      clearcoat: 0.9,
    });
    const baseGeo = new THREE.BoxGeometry(1, 1, 1);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xc89f72, roughness: 0.88, metalness: 0.02 });
    const domes = new THREE.InstancedMesh(domeGeo, domeMat, 18);
    const bases = new THREE.InstancedMesh(baseGeo, baseMat, 18);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 1), baseMat, 48);
    disposables.push(domeGeo, domeMat, baseGeo, baseMat, rocks.geometry);

    for (let i = 0; i < 18; i++) {
      const s = samples[Math.floor((i / 18) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 24 + ((i * 23) % 44);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const r = 5 + (i % 4) * 1.8;
      dummy.position.set(bp.x, bp.y + 4.5, bp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r * 1.7, 10, r * 1.7);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bp.x, bp.y + 9.2, bp.z);
      dummy.scale.set(r, r * 1.15, r);
      dummy.updateMatrix();
      domes.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < 48; i++) {
      const s = samples[Math.floor((i / 48) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 10 + ((i * 19) % 58);
      const rp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const sc = 3 + ((i * 7) % 10);
      dummy.position.set(rp.x, rp.y + sc * 0.4, rp.z);
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      dummy.scale.set(sc * 1.4, sc, sc * 1.2);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    domes.computeBoundingSphere();
    bases.computeBoundingSphere();
    rocks.computeBoundingSphere();
    group.add(bases, domes, rocks);
  } else if (track.theme === 'mountain') {
    // Pine trees + granite boulders
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 3.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 });
    const leafGeo = new THREE.ConeGeometry(2.4, 7.5, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1e4d3b, roughness: 0.85 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 80);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, 80);
    disposables.push(trunkGeo, trunkMat, leafGeo, leafMat);

    for (let i = 0; i < 80; i++) {
      const s = samples[Math.floor((i / 80) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 7 + ((i * 13) % 34);
      const tp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const sc = 0.85 + ((i * 11) % 7) * 0.12;
      dummy.position.set(tp.x, tp.y + 1.4 * sc, tp.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 5.6 * sc, tp.z);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
      dummyColor.setHSL(0.41 + (i % 4) * 0.02, 0.4, 0.24 + (i % 3) * 0.05);
      leaves.setColorAt(i, dummyColor);
    }
    trunks.computeBoundingSphere();
    leaves.computeBoundingSphere();
    group.add(trunks, leaves);
  } else {
    // Coastal lighthouses / buoys & salt ridge boulders
    const towerGeo = new THREE.CylinderGeometry(1.4, 2.2, 16, 10);
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.15 });
    const capGeo = new THREE.CylinderGeometry(1.6, 1.6, 1.6, 10);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 1.4 });
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, 14);
    const caps = new THREE.InstancedMesh(capGeo, capMat, 14);
    disposables.push(towerGeo, towerMat, capGeo, capMat);

    for (let i = 0; i < 14; i++) {
      const s = samples[Math.floor((i / 14) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 22 + ((i * 19) % 30);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      dummy.position.set(bp.x, bp.y + 7.5, bp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bp.x, bp.y + 16, bp.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    towers.computeBoundingSphere();
    caps.computeBoundingSphere();
    group.add(towers, caps);
  }

  const getNearestInfo = (x: number, z: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < segments; i++) {
      const dx = x - samples[i].pos.x;
      const dz = z - samples[i].pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const s = samples[bestIdx];
    const relX = x - s.pos.x;
    const relZ = z - s.pos.z;
    const signedOffset = relX * s.binormal.x + relZ * s.binormal.z;
    return {
      index: bestIdx,
      t: bestIdx / segments,
      point: s.pos,
      tangent: s.tangent,
      distance: Math.sqrt(bestDistSq),
      signedOffset,
    };
  };

  return {
    group,
    curve,
    samples,
    totalLength,
    width: track.width,
    minimapPoints,
    getNearestInfo,
    startLights,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildGarageShowroom(
  maxAniso: number,
  isSoftwareGl: boolean,
  enablePlanarReflections: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const floorTex = createGarageFloorTextureSet(maxAniso);
  disposables.push(floorTex.map, floorTex.normalMap, floorTex.roughnessMap, floorTex.aoMap);

  // Polished concrete showroom floor (semi-transparent over Reflector when GPU allows!)
  const floorGeo = new THREE.CircleGeometry(28, 48);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: floorTex.map,
    normalMap: floorTex.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: floorTex.roughnessMap,
    aoMap: floorTex.aoMap,
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    transparent: !isSoftwareGl && enablePlanarReflections,
    opacity: !isSoftwareGl && enablePlanarReflections ? 0.72 : 1.0,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  floor.position.y = 0;
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  if (!isSoftwareGl && enablePlanarReflections) {
    const reflGeo = new THREE.CircleGeometry(20, 40);
    const reflector = new Reflector(reflGeo, {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x6b7280,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = -0.015;
    group.add(reflector);
    disposables.push(reflGeo);
  }

  // Showroom turntable ring with subtle amber LED rim
  const ringGeo = new THREE.TorusGeometry(3.75, 0.055, 10, 64);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.03;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  // Subtle architectural curved backdrop pillars
  const archGeo = new THREE.BoxGeometry(0.45, 7.5, 0.45);
  const archMat = new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.6, metalness: 0.5 });
  disposables.push(archGeo, archMat);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pil = new THREE.Mesh(archGeo, archMat);
    pil.position.set(Math.cos(a) * 14, 3.75, Math.sin(a) * 14);
    group.add(pil);
  }

  // Overhead softbox LED ceiling strips
  const stripGeo = new THREE.BoxGeometry(8.5, 0.14, 0.6);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  disposables.push(stripGeo, stripMat);
  for (const zOff of [-3.2, 0, 3.2]) {
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, 6.8, zOff);
    group.add(strip);
  }

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
