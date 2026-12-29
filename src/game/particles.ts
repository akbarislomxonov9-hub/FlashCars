import * as THREE from 'three';
import type { WeatherId } from '../shared/types';
import { createSoftParticleTexture } from './textures';

export class ParticleFXManager {
  public readonly group = new THREE.Group();
  private weatherPoints: THREE.Points;
  private weatherPositions: Float32Array;
  private weatherCount = 720;
  private weatherMat: THREE.PointsMaterial;
  private currentWeather: WeatherId = 'sunny';

  // Car smoke / nitro / spray particles
  private fxCount = 120;
  private fxPoints: THREE.Points;
  private fxPositions: Float32Array;
  private fxVel: Float32Array;
  private fxLife: Float32Array;
  private fxColors: Float32Array;
  private fxCursor = 0;
  private fxMat: THREE.PointsMaterial;
  private softTex: THREE.CanvasTexture;

  constructor() {
    this.softTex = createSoftParticleTexture();

    // Weather system
    this.weatherPositions = new Float32Array(this.weatherCount * 3);
    for (let i = 0; i < this.weatherCount; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.weatherPositions[i * 3 + 1] = Math.random() * 35;
      this.weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.45,
      map: this.softTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(wGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.group.add(this.weatherPoints);

    // Exhaust / drift / spray particle pool
    this.fxPositions = new Float32Array(this.fxCount * 3);
    this.fxVel = new Float32Array(this.fxCount * 3);
    this.fxLife = new Float32Array(this.fxCount);
    this.fxColors = new Float32Array(this.fxCount * 3);
    for (let i = 0; i < this.fxCount; i++) {
      this.fxPositions[i * 3 + 1] = -999;
      this.fxLife[i] = 0;
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(this.fxPositions, 3));
    fGeo.setAttribute('color', new THREE.BufferAttribute(this.fxColors, 3));
    this.fxMat = new THREE.PointsMaterial({
      size: 1.05,
      map: this.softTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.fxPoints = new THREE.Points(fGeo, this.fxMat);
    this.fxPoints.frustumCulled = false;
    this.group.add(this.fxPoints);
  }

  public setWeather(weatherId: WeatherId, enabled: boolean) {
    this.currentWeather = weatherId;
    this.weatherPoints.visible = enabled && (weatherId === 'rain' || weatherId === 'snow' || weatherId === 'fog' || weatherId === 'sunny');
    if (weatherId === 'rain') {
      this.weatherMat.color.set(0xcbd5e1);
      this.weatherMat.size = 0.42;
      this.weatherMat.opacity = 0.55;
    } else if (weatherId === 'snow') {
      this.weatherMat.color.set(0xf8fafc);
      this.weatherMat.size = 0.65;
      this.weatherMat.opacity = 0.78;
    } else if (weatherId === 'fog') {
      this.weatherMat.color.set(0xe2e8f0);
      this.weatherMat.size = 0.9;
      this.weatherMat.opacity = 0.16;
    } else {
      this.weatherMat.color.set(0xfde68a);
      this.weatherMat.size = 0.35;
      this.weatherMat.opacity = 0.16;
    }
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life = 0.65,
  ) {
    const i = this.fxCursor;
    this.fxCursor = (this.fxCursor + 1) % this.fxCount;
    this.fxPositions[i * 3] = x;
    this.fxPositions[i * 3 + 1] = y;
    this.fxPositions[i * 3 + 2] = z;
    this.fxVel[i * 3] = vx;
    this.fxVel[i * 3 + 1] = vy;
    this.fxVel[i * 3 + 2] = vz;
    this.fxColors[i * 3] = r;
    this.fxColors[i * 3 + 1] = g;
    this.fxColors[i * 3 + 2] = b;
    this.fxLife[i] = life;
  }

  public update(dt: number, anchor: THREE.Vector3) {
    // Weather update anchored around active car/camera
    if (this.weatherPoints.visible) {
      const fallSpeed =
        this.currentWeather === 'rain' ? 38 : this.currentWeather === 'snow' ? 4.8 : 0.8;
      const driftX = this.currentWeather === 'snow' ? 2.4 : this.currentWeather === 'rain' ? 3.2 : 0.9;

      for (let i = 0; i < this.weatherCount; i++) {
        const idx = i * 3;
        this.weatherPositions[idx] += driftX * dt;
        this.weatherPositions[idx + 1] -= fallSpeed * dt;
        if (this.weatherPositions[idx + 1] < anchor.y - 2) {
          this.weatherPositions[idx] = anchor.x + (Math.random() - 0.5) * 90;
          this.weatherPositions[idx + 1] = anchor.y + 24 + Math.random() * 14;
          this.weatherPositions[idx + 2] = anchor.z + (Math.random() - 0.5) * 90;
        }
        // Wrap XZ softly
        if (this.weatherPositions[idx] - anchor.x > 48) this.weatherPositions[idx] -= 96;
        if (this.weatherPositions[idx] - anchor.x < -48) this.weatherPositions[idx] += 96;
        if (this.weatherPositions[idx + 2] - anchor.z > 48) this.weatherPositions[idx + 2] -= 96;
        if (this.weatherPositions[idx + 2] - anchor.z < -48) this.weatherPositions[idx + 2] += 96;
      }
      this.weatherPoints.geometry.attributes.position.needsUpdate = true;
    }

    // FX particles update
    for (let i = 0; i < this.fxCount; i++) {
      if (this.fxLife[i] <= 0) continue;
      this.fxLife[i] -= dt;
      const idx = i * 3;
      if (this.fxLife[i] <= 0) {
        this.fxPositions[idx + 1] = -999;
      } else {
        this.fxPositions[idx] += this.fxVel[idx] * dt;
        this.fxPositions[idx + 1] += this.fxVel[idx + 1] * dt;
        this.fxPositions[idx + 2] += this.fxVel[idx + 2] * dt;
        this.fxVel[idx] *= 0.96;
        this.fxVel[idx + 2] *= 0.96;
      }
    }
    this.fxPoints.geometry.attributes.position.needsUpdate = true;
    this.fxPoints.geometry.attributes.color.needsUpdate = true;
  }

  public dispose() {
    this.weatherPoints.geometry.dispose();
    this.weatherMat.dispose();
    this.fxPoints.geometry.dispose();
    this.fxMat.dispose();
    this.softTex.dispose();
  }
}
