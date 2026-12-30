import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { TrackSpec, WeatherSpec } from '../shared/catalog';
import {
  createApartmentFacadeTexture,
  createAsphaltTextureSet,
  createBuildingWindowTexture,
  createChaletTexture,
  createCurbTexture,
  createGarageFloorTextureSet,
  createLightPoolTexture,
  createRegistonFacadeTexture,
  createStripedLighthouseTexture,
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

  // 4. Streetlamps with Curved Arms, Volumetric Cones, Ground Light Pools & Roadside Guide Posts
  const lampCount = 28;
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(1.45, 0.12, 0.14);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.78 });
  const bulbGeo = new THREE.BoxGeometry(0.85, 0.16, 0.34);
  const isLitWeather = weather.id === 'night' || weather.id === 'rain' || weather.id === 'fog' || weather.id === 'snow';
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: isLitWeather ? 0xfbbf24 : 0x64748b,
    emissiveIntensity: weather.id === 'night' ? 3.8 : weather.id === 'rain' || weather.id === 'fog' ? 2.4 : weather.id === 'snow' ? 1.5 : 0.15,
  });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
  disposables.push(poleGeo, armGeo, poleMat, bulbGeo, bulbMat);

  const volGeo = new THREE.ConeGeometry(4.6, 7.8, 12, 1, true);
  volGeo.translate(0, -3.9, 0);
  const volMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: weather.id === 'night' ? 0.095 : weather.id === 'fog' ? 0.08 : weather.id === 'snow' ? 0.04 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const volInst = enableVolumetrics && isLitWeather
    ? new THREE.InstancedMesh(volGeo, volMat, lampCount)
    : null;
  disposables.push(volGeo, volMat);

  const poolTex = createLightPoolTexture();
  const poolGeo = new THREE.PlaneGeometry(13.5, 13.5);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: weather.id === 'night' ? 0.65 : weather.id === 'fog' ? 0.48 : weather.id === 'rain' ? 0.45 : weather.id === 'snow' ? 0.25 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolInst = isLitWeather ? new THREE.InstancedMesh(poolGeo, poolMat, lampCount) : null;
  disposables.push(poolTex, poolGeo, poolMat);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const si = Math.floor((i / lampCount) * segments);
    const s = samples[si];
    const side = i % 2 === 0 ? 1 : -1;
    const lp = s.pos.clone().addScaledVector(s.binormal, side * (halfW + 2.45));
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    dummy.position.set(lp.x, lp.y + 3.8, lp.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    const ap = lp.clone().addScaledVector(s.binormal, -side * 0.72);
    dummy.position.set(ap.x, lp.y + 7.52, ap.z);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    const bp = lp.clone().addScaledVector(s.binormal, -side * 1.25);
    dummy.position.set(bp.x, lp.y + 7.36, bp.z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    if (volInst) {
      dummy.position.set(bp.x, lp.y + 7.25, bp.z);
      dummy.updateMatrix();
      volInst.setMatrixAt(i, dummy.matrix);
    }
    if (poolInst) {
      const roadPool = s.pos.clone().addScaledVector(s.binormal, side * (halfW - 1.9));
      dummy.position.set(roadPool.x, s.pos.y + 0.08, roadPool.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);
    }
  }
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, armInst, bulbInst);
  if (volInst) {
    volInst.computeBoundingSphere();
    group.add(volInst);
  }
  if (poolInst) {
    poolInst.computeBoundingSphere();
    group.add(poolInst);
  }

  // Reflective roadside guide bollards along both barrier shoulders
  const bollardCount = 80;
  const bollardGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const refGeo = new THREE.BoxGeometry(0.16, 0.14, 0.16);
  const refMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: isLitWeather ? 2.1 : 0.35,
  });
  const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCount);
  const refInst = new THREE.InstancedMesh(refGeo, refMat, bollardCount);
  disposables.push(bollardGeo, bollardMat, refGeo, refMat);
  for (let i = 0; i < bollardCount; i++) {
    const si = Math.floor((i / bollardCount) * segments);
    const s = samples[si];
    const side = i % 2 === 0 ? 1 : -1;
    const p = s.pos.clone().addScaledVector(s.binormal, side * (halfW + 1.52));
    dummy.position.set(p.x, p.y + 1.25, p.z);
    dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y + 1.48, p.z);
    dummy.updateMatrix();
    refInst.setMatrixAt(i, dummy.matrix);
  }
  bollardInst.computeBoundingSphere();
  refInst.computeBoundingSphere();
  group.add(bollardInst, refInst);

  // 5. Realistic Theme-Specific Architecture, Landmarks & Nature
  const dummyColor = new THREE.Color();

  if (track.theme === 'city') {
    const towerTex = createBuildingWindowTexture(maxAniso);
    const aptTex = createApartmentFacadeTexture(maxAniso);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.6 });
    const podiumMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.48, metalness: 0.45 });
    const neonCrownMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xfbbf24,
      emissiveIntensity: weather.id === 'night' ? 2.4 : 0.6,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: isLitWeather ? 3.2 : 0.5,
    });

    const towerMat = new THREE.MeshStandardMaterial({
      map: towerTex.map,
      emissive: 0xffffff,
      emissiveMap: towerTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.55 : isLitWeather ? 0.85 : 0.42,
      roughness: 0.24,
      metalness: 0.72,
    });
    const aptMat = new THREE.MeshStandardMaterial({
      map: aptTex.map,
      emissive: 0xffffff,
      emissiveMap: aptTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.35 : isLitWeather ? 0.7 : 0.25,
      roughness: 0.72,
      metalness: 0.12,
    });

    const towerCount = 34;
    const aptCount = 36;
    const towerBodies = new THREE.InstancedMesh(unitBox, towerMat, towerCount);
    const towerPodiums = new THREE.InstancedMesh(unitBox, podiumMat, towerCount);
    const towerCrowns = new THREE.InstancedMesh(unitBox, roofTrimMat, towerCount);
    const towerLights = new THREE.InstancedMesh(unitBox, neonCrownMat, towerCount);
    const aptBodies = new THREE.InstancedMesh(unitBox, aptMat, aptCount);
    const aptRoofs = new THREE.InstancedMesh(unitBox, roofTrimMat, aptCount);
    disposables.push(
      towerTex.map, towerTex.emissiveMap,
      aptTex.map, aptTex.emissiveMap,
      unitBox, roofTrimMat, podiumMat, neonCrownMat, beaconMat, towerMat, aptMat,
    );

    // Multi-tier modern glass skyscrapers
    for (let i = 0; i < towerCount; i++) {
      const s = samples[Math.floor((i / towerCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const dist = halfW + 26 + ((i * 37) % 44);
      const h = 26 + ((i * 29) % 52);
      const w = 11 + ((i * 13) % 10);
      const d = 11 + ((i * 17) % 9);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);

      // Ground podium
      dummy.position.set(bp.x, bp.y + 3.2 - 0.6, bp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w * 1.24, 6.4, d * 1.24);
      dummy.updateMatrix();
      towerPodiums.setMatrixAt(i, dummy.matrix);

      // Main glass tower shaft
      dummy.position.set(bp.x, bp.y + h * 0.5 - 0.5, bp.z);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      towerBodies.setMatrixAt(i, dummy.matrix);
      dummyColor.setHSL(0.57 + (i % 5) * 0.025, 0.25, 0.72 + (i % 3) * 0.08);
      towerBodies.setColorAt(i, dummyColor);

      // Setback penthouse crown
      dummy.position.set(bp.x, bp.y + h + 2.2 - 0.5, bp.z);
      dummy.scale.set(w * 0.68, 4.4, d * 0.68);
      dummy.updateMatrix();
      towerCrowns.setMatrixAt(i, dummy.matrix);

      // Subtle glowing rooftop accent band
      dummy.position.set(bp.x, bp.y + h - 0.9, bp.z);
      dummy.scale.set(w * 1.03, 0.55, d * 1.03);
      dummy.updateMatrix();
      towerLights.setMatrixAt(i, dummy.matrix);
    }

    // Closer warm residential apartment blocks with balconies
    for (let i = 0; i < aptCount; i++) {
      const s = samples[Math.floor(((i + 0.5) / aptCount) * segments) % segments];
      const side = i % 2 === 0 ? -1 : 1;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const dist = halfW + 14.5 + ((i * 11) % 10);
      const h = 13 + ((i * 7) % 13);
      const w = 13 + ((i * 5) % 9);
      const d = 8.5 + ((i * 3) % 4);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);

      dummy.position.set(bp.x, bp.y + h * 0.5 - 0.6, bp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      aptBodies.setMatrixAt(i, dummy.matrix);
      const tints = [0xe8d9c4, 0xd8dee9, 0xd6cfc2, 0xcbd5e1, 0xe5d3cb];
      dummyColor.setHex(tints[i % tints.length]);
      aptBodies.setColorAt(i, dummyColor);

      dummy.position.set(bp.x, bp.y + h - 0.35, bp.z);
      dummy.scale.set(w + 0.6, 0.8, d + 0.6);
      dummy.updateMatrix();
      aptRoofs.setMatrixAt(i, dummy.matrix);
    }

    towerBodies.computeBoundingSphere();
    towerPodiums.computeBoundingSphere();
    towerCrowns.computeBoundingSphere();
    towerLights.computeBoundingSphere();
    aptBodies.computeBoundingSphere();
    aptRoofs.computeBoundingSphere();
    group.add(towerPodiums, towerBodies, towerCrowns, towerLights, aptBodies, aptRoofs);

    // Iconic Toshkent TV Tower Landmark inside the city skyline
    const tvTower = new THREE.Group();
    tvTower.position.set(trackCenter.x + 24, 0, trackCenter.z - 22);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.78 });
    const cyanRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: weather.id === 'night' ? 2.6 : 0.8,
    });
    const shaftGeo = new THREE.CylinderGeometry(1.4, 3.6, 98, 12);
    const shaft = new THREE.Mesh(shaftGeo, steelMat);
    shaft.position.y = 49;
    tvTower.add(shaft);
    disposables.push(steelMat, cyanRingMat, shaftGeo);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const legGeo = new THREE.CylinderGeometry(0.65, 1.4, 48, 8);
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(Math.cos(a) * 10.5, 20, Math.sin(a) * 10.5);
      leg.rotation.z = Math.cos(a) * 0.34;
      leg.rotation.x = -Math.sin(a) * 0.34;
      tvTower.add(leg);
      disposables.push(legGeo);
    }
    const deck1Geo = new THREE.CylinderGeometry(7.6, 5.2, 7.5, 16);
    const deck1 = new THREE.Mesh(deck1Geo, roofTrimMat);
    deck1.position.y = 54;
    const deck2Geo = new THREE.CylinderGeometry(5.6, 4.2, 5.0, 16);
    const deck2 = new THREE.Mesh(deck2Geo, roofTrimMat);
    deck2.position.y = 66;
    const ringGeo = new THREE.TorusGeometry(6.8, 0.45, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ring1 = new THREE.Mesh(ringGeo, cyanRingMat);
    ring1.position.y = 57.5;
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.9, 36, 8);
    const spire = new THREE.Mesh(spireGeo, steelMat);
    spire.position.y = 114;
    const beaconGeo = new THREE.SphereGeometry(1.1, 12, 10);
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.y = 132;
    tvTower.add(deck1, deck2, ring1, spire, beacon);
    disposables.push(deck1Geo, deck2Geo, ringGeo, spireGeo, beaconGeo);
    group.add(tvTower);

    // Boulevard trees lining outer sidewalks
    const treeCount = 64;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3.0, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.92 });
    const crownGeo = new THREE.IcosahedronGeometry(2.1, 1);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2e6f40, roughness: 0.85 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);
    for (let i = 0; i < treeCount; i++) {
      const s = samples[Math.floor((i / treeCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const tp = s.pos.clone().addScaledVector(s.binormal, side * (halfW + 6.8 + (i % 3) * 1.1));
      const sc = 0.85 + (i % 4) * 0.14;
      dummy.position.set(tp.x, tp.y + 1.4 * sc, tp.z);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tp.x, tp.y + 3.8 * sc, tp.z);
      dummy.scale.set(sc * 1.1, sc * 0.95, sc * 1.1);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      dummyColor.setHSL(0.32 + (i % 3) * 0.02, 0.38, 0.28 + (i % 3) * 0.05);
      crowns.setColorAt(i, dummyColor);
    }
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    group.add(trunks, crowns);
  } else if (track.theme === 'desert') {
    // Realistic Registon Madrasahs with turquoise domes, minarets, mosaic arches & courtyard houses
    const regTex = createRegistonFacadeTexture(maxAniso);
    const domeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5a4,
      roughness: 0.2,
      metalness: 0.18,
      clearcoat: 0.95,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.88 });
    const regMat = new THREE.MeshStandardMaterial({
      map: regTex.map,
      emissive: 0xffffff,
      emissiveMap: regTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.4 : isLitWeather ? 0.65 : 0.2,
      roughness: 0.78,
      metalness: 0.05,
    });
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xc99c6e, roughness: 0.88, metalness: 0.02 });
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const minGeo = new THREE.CylinderGeometry(1.1, 1.55, 1, 12);
    const finialGeo = new THREE.ConeGeometry(0.42, 2.8, 8);
    const drumGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
    const regCount = 14;
    const houseCount = 34;

    const madrasahs = new THREE.InstancedMesh(boxGeo, regMat, regCount);
    const drums = new THREE.InstancedMesh(drumGeo, brickMat, regCount);
    const domes = new THREE.InstancedMesh(domeGeo, domeMat, regCount);
    const finials = new THREE.InstancedMesh(finialGeo, goldMat, regCount);
    const minarets = new THREE.InstancedMesh(minGeo, brickMat, regCount * 2);
    const houses = new THREE.InstancedMesh(boxGeo, brickMat, houseCount);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 1), brickMat, 36);
    disposables.push(regTex.map, regTex.emissiveMap, domeGeo, domeMat, goldMat, regMat, brickMat, boxGeo, minGeo, finialGeo, drumGeo, rocks.geometry);

    for (let i = 0; i < regCount; i++) {
      const s = samples[Math.floor((i / regCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z) + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      const dist = halfW + 24 + ((i * 23) % 28);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const sc = 1 + (i % 3) * 0.16;

      // Arched mosaic portal facade
      dummy.position.set(bp.x, bp.y + 8.5 * sc - 0.5, bp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(16 * sc, 17 * sc, 12 * sc);
      dummy.updateMatrix();
      madrasahs.setMatrixAt(i, dummy.matrix);

      // Dome drum + ribbed glazed dome + gold spire
      dummy.position.set(bp.x, bp.y + 18.2 * sc, bp.z);
      dummy.scale.set(4.5 * sc, 3.8 * sc, 4.5 * sc);
      dummy.updateMatrix();
      drums.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bp.x, bp.y + 19.6 * sc, bp.z);
      dummy.scale.set(5.2 * sc, 6.2 * sc, 5.2 * sc);
      dummy.updateMatrix();
      domes.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bp.x, bp.y + 26.2 * sc, bp.z);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      finials.setMatrixAt(i, dummy.matrix);

      // Twin flanking minarets
      for (let m = 0; m < 2; m++) {
        const off = m === 0 ? -1 : 1;
        const mp = bp.clone().addScaledVector(s.tangent, off * 9.5 * sc);
        dummy.position.set(mp.x, bp.y + 13.5 * sc, mp.z);
        dummy.scale.set(sc, 27 * sc, sc);
        dummy.updateMatrix();
        minarets.setMatrixAt(i * 2 + m, dummy.matrix);
      }
    }

    // Adobe neighborhood houses with warm tones
    for (let i = 0; i < houseCount; i++) {
      const s = samples[Math.floor(((i + 0.5) / houseCount) * segments) % segments];
      const side = i % 2 === 0 ? -1 : 1;
      const dist = halfW + 13 + ((i * 15) % 24);
      const hp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const h = 4.6 + (i % 4) * 1.4;
      dummy.position.set(hp.x, hp.y + h * 0.5 - 0.5, hp.z);
      dummy.rotation.set(0, Math.atan2(-s.tangent.x, -s.tangent.z), 0);
      dummy.scale.set(8 + (i % 5) * 1.5, h, 7 + (i % 3) * 1.8);
      dummy.updateMatrix();
      houses.setMatrixAt(i, dummy.matrix);
      dummyColor.setHSL(0.08 + (i % 3) * 0.015, 0.34, 0.58 + (i % 3) * 0.06);
      houses.setColorAt(i, dummyColor);
    }

    for (let i = 0; i < 36; i++) {
      const s = samples[Math.floor((i / 36) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 36 + ((i * 19) % 48);
      const rp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const sc = 4 + ((i * 7) % 10);
      dummy.position.set(rp.x, rp.y + sc * 0.38, rp.z);
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      dummy.scale.set(sc * 1.5, sc, sc * 1.2);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    madrasahs.computeBoundingSphere();
    drums.computeBoundingSphere();
    domes.computeBoundingSphere();
    finials.computeBoundingSphere();
    minarets.computeBoundingSphere();
    houses.computeBoundingSphere();
    rocks.computeBoundingSphere();
    group.add(madrasahs, drums, domes, finials, minarets, houses, rocks);
  } else if (track.theme === 'mountain') {
    // Cozy Chimyon timber chalets with snow-capped pitched roofs + multi-tiered snow-dusted pine trees
    const chaletTex = createChaletTexture(maxAniso);
    const chaletMat = new THREE.MeshStandardMaterial({
      map: chaletTex.map,
      emissive: 0xffffff,
      emissiveMap: chaletTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.8 : weather.id === 'fog' ? 1.2 : 0.65,
      roughness: 0.78,
    });
    const roofGeo = new THREE.ConeGeometry(1, 1, 4);
    roofGeo.rotateY(Math.PI / 4);
    const snowRoofMat = new THREE.MeshStandardMaterial({ color: 0xe8f1f8, roughness: 0.58 });
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const chaletCount = 22;

    const chalets = new THREE.InstancedMesh(boxGeo, chaletMat, chaletCount);
    const roofs = new THREE.InstancedMesh(roofGeo, snowRoofMat, chaletCount);
    const chimneys = new THREE.InstancedMesh(boxGeo, chimneyMat, chaletCount);
    disposables.push(chaletTex.map, chaletTex.emissiveMap, chaletMat, roofGeo, snowRoofMat, boxGeo, chimneyMat);

    for (let i = 0; i < chaletCount; i++) {
      const s = samples[Math.floor((i / chaletCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 17 + ((i * 19) % 24);
      const cp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const w = 9.5 + (i % 3) * 1.8;
      const h = 5.4 + (i % 2) * 1.4;
      const d = 7.4 + (i % 3) * 1.2;

      dummy.position.set(cp.x, cp.y + h * 0.5 - 0.5, cp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      chalets.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cp.x, cp.y + h + 1.85 - 0.5, cp.z);
      dummy.scale.set(w * 0.86, 4.2, d * 0.88);
      dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);

      const chp = cp.clone().addScaledVector(s.tangent, 1.8);
      dummy.position.set(chp.x, cp.y + h + 3.1, chp.z);
      dummy.scale.set(0.95, 2.5, 0.95);
      dummy.updateMatrix();
      chimneys.setMatrixAt(i, dummy.matrix);
    }
    chalets.computeBoundingSphere();
    roofs.computeBoundingSphere();
    chimneys.computeBoundingSphere();
    group.add(chalets, roofs, chimneys);

    // 3-tier snow-dusted mountain pine trees
    const treeCount = 72;
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.92 });
    const leafGeo = new THREE.ConeGeometry(2.4, 4.2, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1e4d3b, roughness: 0.84 });
    const snowTipGeo = new THREE.ConeGeometry(1.15, 1.9, 7);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount * 2);
    const snowTips = new THREE.InstancedMesh(snowTipGeo, snowRoofMat, treeCount);
    disposables.push(trunkGeo, trunkMat, leafGeo, leafMat, snowTipGeo);

    for (let i = 0; i < treeCount; i++) {
      const s = samples[Math.floor((i / treeCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 7.5 + ((i * 13) % 30);
      const tp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const sc = 0.85 + ((i * 11) % 6) * 0.14;
      dummy.position.set(tp.x, tp.y + 1.3 * sc, tp.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 3.8 * sc, tp.z);
      dummy.scale.set(sc * 1.18, sc * 1.0, sc * 1.18);
      dummy.updateMatrix();
      leaves.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 6.2 * sc, tp.z);
      dummy.scale.set(sc * 0.82, sc * 0.92, sc * 0.82);
      dummy.updateMatrix();
      leaves.setMatrixAt(i * 2 + 1, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 8.1 * sc, tp.z);
      dummy.scale.set(sc * 0.78, sc * 0.82, sc * 0.78);
      dummy.updateMatrix();
      snowTips.setMatrixAt(i, dummy.matrix);

      dummyColor.setHSL(0.41 + (i % 4) * 0.02, 0.4, 0.23 + (i % 3) * 0.05);
      leaves.setColorAt(i * 2, dummyColor);
      leaves.setColorAt(i * 2 + 1, dummyColor);
    }
    trunks.computeBoundingSphere();
    leaves.computeBoundingSphere();
    snowTips.computeBoundingSphere();
    group.add(trunks, leaves, snowTips);
  } else {
    // Orol Coastal Waterfront Villas + Red-and-White Striped Lighthouses
    const aptTex = createApartmentFacadeTexture(maxAniso);
    const villaMat = new THREE.MeshStandardMaterial({
      map: aptTex.map,
      emissive: 0xffffff,
      emissiveMap: aptTex.emissiveMap,
      emissiveIntensity: weather.id === 'night' ? 1.45 : 0.45,
      color: 0xf1f5f9,
      roughness: 0.42,
    });
    const terraceMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.15 });
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const villaCount = 24;
    const villas = new THREE.InstancedMesh(boxGeo, villaMat, villaCount);
    const terraces = new THREE.InstancedMesh(boxGeo, terraceMat, villaCount);
    disposables.push(aptTex.map, aptTex.emissiveMap, villaMat, terraceMat, boxGeo);

    for (let i = 0; i < villaCount; i++) {
      const s = samples[Math.floor((i / villaCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 17 + ((i * 17) % 24);
      const vp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      const h = 6.5 + (i % 3) * 3.0;
      dummy.position.set(vp.x, vp.y + h * 0.5 - 0.5, vp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(11 + (i % 3) * 2.2, h, 8.5);
      dummy.updateMatrix();
      villas.setMatrixAt(i, dummy.matrix);

      dummy.position.set(vp.x, vp.y + h - 0.15, vp.z);
      dummy.scale.set(12.2 + (i % 3) * 2.2, 0.75, 9.6);
      dummy.updateMatrix();
      terraces.setMatrixAt(i, dummy.matrix);
    }
    villas.computeBoundingSphere();
    terraces.computeBoundingSphere();
    group.add(villas, terraces);

    const lhTex = createStripedLighthouseTexture(maxAniso);
    const towerGeo = new THREE.CylinderGeometry(1.4, 2.5, 19, 14);
    const towerMat = new THREE.MeshStandardMaterial({ map: lhTex, roughness: 0.55, metalness: 0.12 });
    const galleryGeo = new THREE.CylinderGeometry(2.3, 1.9, 0.7, 14);
    const lanternGeo = new THREE.CylinderGeometry(1.35, 1.35, 2.4, 12);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: isLitWeather ? 3.2 : 1.1,
    });
    const domeCapGeo = new THREE.SphereGeometry(1.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });

    const lhCount = 10;
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, lhCount);
    const galleries = new THREE.InstancedMesh(galleryGeo, terraceMat, lhCount);
    const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, lhCount);
    const caps = new THREE.InstancedMesh(domeCapGeo, capMat, lhCount);
    disposables.push(lhTex, towerGeo, towerMat, galleryGeo, lanternGeo, lanternMat, domeCapGeo, capMat);

    for (let i = 0; i < lhCount; i++) {
      const s = samples[Math.floor((i / lhCount) * segments)];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = halfW + 28 + ((i * 19) % 24);
      const bp = s.pos.clone().addScaledVector(s.binormal, side * dist);
      dummy.position.set(bp.x, bp.y + 9.0, bp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bp.x, bp.y + 18.8, bp.z);
      dummy.updateMatrix();
      galleries.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bp.x, bp.y + 20.2, bp.z);
      dummy.updateMatrix();
      lanterns.setMatrixAt(i, dummy.matrix);
      dummy.position.set(bp.x, bp.y + 21.4, bp.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    towers.computeBoundingSphere();
    galleries.computeBoundingSphere();
    lanterns.computeBoundingSphere();
    caps.computeBoundingSphere();
    group.add(towers, galleries, lanterns, caps);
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
