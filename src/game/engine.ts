import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { CARS, TRACKS, WEATHERS, getCarEffectiveStats } from '../shared/catalog';
import type {
  CameraMode,
  CarId,
  CarUpgrades,
  CarVisualConfig,
  GraphicsSettings,
  RoomPlayer,
  TelemetryPacket,
  TrackId,
  WeatherId,
} from '../shared/types';
import { RacingAudioEngine } from './audio';
import { buildCarModel, type BuiltCar } from './carBuilder';
import { ParticleFXManager } from './particles';
import { createPostFXPipeline, type PostFXPipeline } from './postprocessing';
import { createHDRISkyRig, type HDRISkyRig } from './sky';
import { buildGarageShowroom, buildTrackScene, type BuiltTrack } from './trackBuilder';

export interface RaceHudSnapshot {
  mode: 'garage' | 'race';
  speedKmh: number;
  rpmRatio: number;
  gear: number;
  nitro: number; // 0..100
  steer: number; // -1 (right) .. +1 (left)
  throttle: number; // 0..1
  brake: number; // 0..1
  turboBar: number; // 0..1.9 BAR (or kW ratio for EV)
  engineTempC: number; // 72..112
  fuelPct: number; // 0..100
  absActive: boolean;
  driftActive: boolean;
  isEV: boolean;
  cameraMode: CameraMode;
  carName: string;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  elapsedMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  countdown: number | null; // 3,2,1,0 (GO!)
  wrongWay: boolean;
  crashed: boolean;
  finished: boolean;
  minimapPoints: Array<{ x: number; y: number }>;
  racerDots: Array<{ id: string; name: string; x: number; y: number; color: string; isSelf: boolean }>;
  nameTags: Array<{ id: string; name: string; x: number; y: number; position: number; visible: boolean }>;
}

interface RemoteCarState {
  playerId: string;
  name: string;
  carId: CarId;
  built: BuiltCar;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  targetRoll: number;
  speed: number;
  steer: number;
  nitro: boolean;
  braking: boolean;
  lap: number;
  progress: number;
  finished: boolean;
  color: string;
}

interface BotCarState {
  id: string;
  name: string;
  carId: CarId;
  built: BuiltCar;
  t: number;
  laneOffset: number;
  targetLaneOffset: number;
  speed: number;
  baseSpeed: number;
  lap: number;
  finished: boolean;
  finishTimeMs: number | null;
  color: string;
  // Crash / launch physics state
  crashed: boolean;
  crashTimer: number;
  crashCooldown: number;
  flyX: number;
  flyY: number;
  flyZ: number;
  velX: number;
  velY: number;
  velZ: number;
  rotPitch: number;
  rotRoll: number;
  rotYaw: number;
  angVelPitch: number;
  angVelRoll: number;
  angVelYaw: number;
  laneVel: number;
  bumpRoll: number;
}

export interface RaceStartParams {
  roomId: string | null;
  trackId: TrackId;
  weatherId: WeatherId;
  laps: number;
  startAt: number;
  selfPlayerId: string;
  selfCarId: CarId;
  selfConfig: CarVisualConfig;
  selfUpgrades: CarUpgrades;
  opponents: RoomPlayer[];
  addBots: boolean;
}

const _vec3 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _botBin = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RacingEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private postfx: PostFXPipeline | null = null;
  private skyRig: HDRISkyRig;
  private particles: ParticleFXManager;
  public readonly audio = new RacingAudioEngine();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private garageLights: THREE.RectAreaLight[] = [];

  private garageGroup: { group: THREE.Group; dispose: () => void } | null = null;
  private garageCar: BuiltCar | null = null;
  private trackBuilt: BuiltTrack | null = null;
  private playerCar: BuiltCar | null = null;
  private remoteCars = new Map<string, RemoteCarState>();
  private botCars: BotCarState[] = [];

  private mode: 'garage' | 'race' = 'garage';
  private cameraMode: CameraMode = 'chase';
  private weatherId: WeatherId = 'night';
  private trackId: TrackId = 'toshkent';
  private graphics: GraphicsSettings = {
    planarReflections: true,
    volumetricLights: true,
    motionBlur: true,
    particles: true,
    shadows: true,
    colorGrade: 'cinematic',
  };

  // Current garage selection
  private selectedCarId: CarId = 'bmw_m3_e46';
  private selectedCarConfig: CarVisualConfig | null = null;
  private selectedCarUpgrades: CarUpgrades | null = null;

  // Garage orbit drag state
  private orbitAngle = 0.65;
  private orbitPitch = 0.28;
  private orbitDist = 7.4;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private garageSteer = 0;

  // Race state
  private roomId: string | null = null;
  private selfPlayerId = '';
  private totalLaps = 2;
  private raceStartAt = 0;
  private lastCountdownBeep = 99;
  private carX = 0;
  private carY = 0;
  private carZ = 0;
  private carYaw = 0;
  private carSpeed = 0; // m/s
  private carSteer = 0;
  private carDrift = 0;
  private carPitch = 0;
  private carRoll = 0;
  private wheelSpin = 0;
  private nitroAmount = 100;
  private nitroActive = false;
  private lap = 1;
  private maxTrackTReached = 0;
  private checkpointPassed = false;
  private lapStartMs = 0;
  private bestLapMs: number | null = null;
  private finished = false;
  private finishTimeMs: number | null = null;
  private wrongWay = false;
  private shakeIntensity = 0;
  private isCrashed = false;
  private crashTimer = 0;
  private crashCooldown = 0;
  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private crashPitch = 0;
  private crashRoll = 0;
  private crashYawSpin = 0;
  private angVelPitch = 0;
  private angVelRoll = 0;
  private angVelYaw = 0;
  private slideVelX = 0;
  private slideVelZ = 0;
  private bumpRoll = 0;
  private bumpPitch = 0;
  private currentStats = getCarEffectiveStats('bmw_m3_e46', { engine: 1, turbo: 1, handling: 1, brakes: 1, nitro: 1 });
  private finishNotified = false;
  private engineTempC = 82;
  private fuelPct = 100;
  private turboBar = 0;

  // Input state
  private keys = new Set<string>();
  private touchInput: {
    throttle: boolean;
    brake: boolean;
    left: boolean;
    right: boolean;
    nitro: boolean;
    drift: boolean;
    steerAxis: number | null;
  } = { throttle: false, brake: false, left: false, right: false, nitro: false, drift: false, steerAxis: null };

  // Callbacks
  private onHudUpdate: (snap: RaceHudSnapshot) => void;
  private onTelemetrySend: (pkt: TelemetryPacket) => void;
  private onRaceFinish: (info: {
    roomId: string | null;
    trackId: TrackId;
    laps: number;
    position: number;
    finishTimeMs: number;
    bestLapMs: number | null;
    standings: Array<{ name: string; position: number; finishTimeMs: number | null; isSelf: boolean; isBot: boolean; carId: CarId }>;
  }) => void;
  private onContextLost?: () => void;

  // Loop timers
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudTimer = 0;
  private telemetryTimer = 0;
  private envTexture: THREE.Texture | null = null;
  private envBakedFor: WeatherId | null = null;

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (snap: RaceHudSnapshot) => void;
      onTelemetrySend: (pkt: TelemetryPacket) => void;
      onRaceFinish: RacingEngine['onRaceFinish'];
      onContextLost?: () => void;
    },
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onTelemetrySend = callbacks.onTelemetrySend;
    this.onRaceFinish = callbacks.onRaceFinish;
    this.onContextLost = callbacks.onContextLost;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.graphics.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x162540, 0.0022);

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.2, 1300);
    this.camera.position.set(5.5, 2.4, 5.5);

    const weatherSpec = WEATHERS.find((wt) => wt.id === this.weatherId) ?? WEATHERS[0];
    this.skyRig = createHDRISkyRig(weatherSpec);
    this.scene.add(this.skyRig.mesh);

    this.particles = new ParticleFXManager();
    this.scene.add(this.particles.group);

    // 3-Point Warm/Cool Lighting Rig
    this.keyLight = new THREE.DirectionalLight(weatherSpec.sunColor, weatherSpec.sunIntensity);
    this.keyLight.position.set(45, 70, -45);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -45;
    this.keyLight.shadow.camera.right = 45;
    this.keyLight.shadow.camera.top = 45;
    this.keyLight.shadow.camera.bottom = -45;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 220;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(
      weatherSpec.hemiSky,
      weatherSpec.hemiGround,
      weatherSpec.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
    this.rimLight.position.set(-30, 18, 30);
    this.scene.add(this.rimLight);

    // Studio softboxes (RectAreaLight) for luxury garage sheen on GPU
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const s1 = new THREE.RectAreaLight(0xfff5e4, 4.5, 9, 2.2);
      s1.position.set(0, 6.2, -3);
      s1.lookAt(0, 0.5, 0);
      const s2 = new THREE.RectAreaLight(0xbae6fd, 3.8, 9, 2.2);
      s2.position.set(0, 6.2, 3);
      s2.lookAt(0, 0.5, 0);
      this.garageLights = [s1, s2];
      this.scene.add(s1, s2);
    }

    this.applyWeatherLighting(this.weatherId);

    if (!this.isSoftwareGl) {
      this.postfx = createPostFXPipeline(this.renderer, this.scene, this.camera, w, h);
      this.postfx.setColorGrade(this.graphics.colorGrade);
    }

    this.bindEvents();
    this.enterGarage(this.selectedCarId, {
      paintColor: '#d9480f',
      finish: 'metallic',
      rimStyle: 'sport',
      rimColor: '#cbd5e1',
      spoiler: 'lip',
      underglow: 'none',
      windowTint: 0.72,
      caliperColor: '#ef4444',
    }, this.weatherId);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.loop();
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleResize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.postfx?.setSize(w, h, pr);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.audio.unlock();
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'c' && this.mode === 'race') {
      this.cycleCamera();
    } else if (k === 'r' && this.mode === 'race') {
      this.resetCarToTrack();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.mode !== 'garage' && this.cameraMode !== 'orbit') return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.orbitAngle -= dx * 0.008;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.08, 0.85);
  };

  private handlePointerUp = () => {
    this.isDragging = false;
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.mode !== 'garage') return;
    this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.004, 4.8, 12.0);
  };

  public setTouchInput(partial: Partial<typeof this.touchInput>) {
    Object.assign(this.touchInput, partial);
    if (partial.throttle || partial.nitro) this.audio.unlock();
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['chase', 'cockpit', 'far', 'hood', 'orbit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  public setGraphicsSettings(next: GraphicsSettings) {
    this.graphics = next;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadows;
    this.keyLight.castShadow = !this.isSoftwareGl && next.shadows;
    this.postfx?.setColorGrade(next.colorGrade);
    this.particles.setWeather(this.weatherId, next.particles);
    if (this.garageCar) {
      this.garageCar.headlightConeGroup.visible =
        next.volumetricLights && (this.weatherId === 'night' || this.weatherId === 'fog' || this.weatherId === 'rain');
    }
    if (this.playerCar) {
      this.playerCar.headlightConeGroup.visible =
        next.volumetricLights && (this.weatherId === 'night' || this.weatherId === 'fog' || this.weatherId === 'rain');
    }
    // Rebuild garage floor if planarReflections toggled
    if (this.mode === 'garage' && this.selectedCarConfig) {
      this.rebuildGarageFloor();
    }
  }

  private applyWeatherLighting(weatherId: WeatherId) {
    const spec = WEATHERS.find((w) => w.id === weatherId) ?? WEATHERS[0];
    this.weatherId = weatherId;
    this.keyLight.color.set(spec.sunColor);
    this.keyLight.intensity = spec.sunIntensity;
    this.hemiLight.color.set(spec.hemiSky);
    this.hemiLight.groundColor.set(spec.hemiGround);
    this.hemiLight.intensity = spec.hemiIntensity;
    this.renderer.toneMappingExposure = spec.exposure;
    this.scene.background = new THREE.Color(spec.skyHorizon);
    this.scene.fog = new THREE.FogExp2(spec.skyHorizon, this.mode === 'garage' ? 0.012 : spec.fogDensity);
    this.particles.setWeather(weatherId, this.graphics.particles);

    if (this.envBakedFor !== weatherId) {
      const nextEnv = this.skyRig.bakeEnvironment(this.renderer, spec);
      if (this.envTexture) this.envTexture.dispose();
      this.envTexture = nextEnv;
      this.scene.environment = nextEnv;
      this.envBakedFor = weatherId;
    }
  }

  private clearRaceObjects() {
    if (this.trackBuilt) {
      this.scene.remove(this.trackBuilt.group);
      this.trackBuilt.dispose();
      this.trackBuilt = null;
    }
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
      this.playerCar.dispose();
      this.playerCar = null;
    }
    this.remoteCars.forEach((rc) => {
      this.scene.remove(rc.built.root);
      rc.built.dispose();
    });
    this.remoteCars.clear();
    for (const bot of this.botCars) {
      this.scene.remove(bot.built.root);
      bot.built.dispose();
    }
    this.botCars = [];
  }

  private rebuildGarageFloor() {
    if (this.garageGroup) {
      this.scene.remove(this.garageGroup.group);
      this.garageGroup.dispose();
    }
    this.garageGroup = buildGarageShowroom(
      this.maxAniso,
      this.isSoftwareGl,
      this.graphics.planarReflections,
    );
    this.scene.add(this.garageGroup.group);
  }

  public enterGarage(carId: CarId, config: CarVisualConfig, weatherId: WeatherId) {
    this.mode = 'garage';
    this.roomId = null;
    this.selectedCarId = carId;
    this.selectedCarConfig = config;
    this.clearRaceObjects();
    this.audio.updateDriving(false, 0, 0, 0, false, false);
    this.postfx?.setMotionBlur(0);

    for (const gl of this.garageLights) gl.visible = true;
    this.applyWeatherLighting(weatherId);

    if (!this.garageGroup) {
      this.rebuildGarageFloor();
    }
    this.updateGarageCar(carId, config);
  }

  public updateGarageCar(carId: CarId, config: CarVisualConfig) {
    this.selectedCarId = carId;
    this.selectedCarConfig = config;
    if (this.mode !== 'garage') return;
    if (this.garageCar) {
      this.scene.remove(this.garageCar.root);
      this.garageCar.dispose();
      this.garageCar = null;
    }
    this.garageCar = buildCarModel(
      carId,
      config,
      this.maxAniso,
      this.isSoftwareGl,
      this.graphics.volumetricLights && (this.weatherId === 'night' || this.weatherId === 'fog' || this.weatherId === 'rain'),
    );
    this.garageCar.root.position.set(0, 0, 0);
    this.scene.add(this.garageCar.root);
  }

  public setGarageWeather(weatherId: WeatherId) {
    this.applyWeatherLighting(weatherId);
    if (this.garageCar) {
      this.garageCar.headlightConeGroup.visible =
        this.graphics.volumetricLights && (weatherId === 'night' || weatherId === 'fog' || weatherId === 'rain');
    }
  }

  public startRace(params: RaceStartParams) {
    this.audio.unlock();
    this.mode = 'race';
    this.roomId = params.roomId;
    this.selfPlayerId = params.selfPlayerId;
    this.trackId = params.trackId;
    this.weatherId = params.weatherId;
    this.totalLaps = params.laps;
    this.raceStartAt = params.startAt;
    this.lastCountdownBeep = 99;
    this.finished = false;
    this.finishNotified = false;
    this.finishTimeMs = null;
    this.lap = 1;
    this.maxTrackTReached = 0;
    this.checkpointPassed = false;
    this.lapStartMs = params.startAt;
    this.bestLapMs = null;
    this.nitroAmount = 100;
    this.carSpeed = 0;
    this.carSteer = 0;
    this.carDrift = 0;
    this.isCrashed = false;
    this.crashTimer = 0;
    this.crashCooldown = 0;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.crashPitch = 0;
    this.crashRoll = 0;
    this.crashYawSpin = 0;
    this.angVelPitch = 0;
    this.angVelRoll = 0;
    this.angVelYaw = 0;
    this.slideVelX = 0;
    this.slideVelZ = 0;
    this.bumpRoll = 0;
    this.bumpPitch = 0;
    this.engineTempC = 82;
    this.fuelPct = 100;
    this.turboBar = 0;
    this.cameraMode = 'chase';
    this.selectedCarUpgrades = params.selfUpgrades;
    this.currentStats = getCarEffectiveStats(params.selfCarId, params.selfUpgrades);

    // Tear down garage
    if (this.garageGroup) {
      this.scene.remove(this.garageGroup.group);
      this.garageGroup.dispose();
      this.garageGroup = null;
    }
    if (this.garageCar) {
      this.scene.remove(this.garageCar.root);
      this.garageCar.dispose();
      this.garageCar = null;
    }
    for (const gl of this.garageLights) gl.visible = false;
    this.clearRaceObjects();

    const trackSpec = TRACKS.find((t) => t.id === params.trackId) ?? TRACKS[0];
    const weatherSpec = WEATHERS.find((w) => w.id === params.weatherId) ?? WEATHERS[0];
    this.applyWeatherLighting(params.weatherId);

    this.trackBuilt = buildTrackScene(
      trackSpec,
      weatherSpec,
      this.maxAniso,
      this.isSoftwareGl,
      this.graphics.planarReflections,
      this.graphics.volumetricLights,
    );
    this.scene.add(this.trackBuilt.group);

    // Spawn player car on starting grid
    const showVol = this.graphics.volumetricLights && (params.weatherId === 'night' || params.weatherId === 'fog' || params.weatherId === 'rain');
    this.playerCar = buildCarModel(params.selfCarId, params.selfConfig, this.maxAniso, this.isSoftwareGl, showVol);
    this.playerCar.root.rotation.order = 'YXZ';
    this.scene.add(this.playerCar.root);

    const startS = this.trackBuilt.samples[0];
    const startYaw = Math.atan2(-startS.tangent.x, -startS.tangent.z);
    const allGrid = [
      { id: params.selfPlayerId, self: true },
      ...params.opponents.filter((o) => o.playerId !== params.selfPlayerId).map((o) => ({ id: o.playerId, self: false })),
    ];
    const selfGridIdx = 0;
    const gridPos = this.getGridPosition(selfGridIdx);
    this.carX = gridPos.x;
    this.carY = gridPos.y;
    this.carZ = gridPos.z;
    this.carYaw = startYaw;
    this.playerCar.root.position.set(this.carX, this.carY, this.carZ);
    this.playerCar.root.rotation.set(0, this.carYaw, 0);

    // Spawn remote multiplayer opponents
    let gridSlot = 1;
    for (const op of params.opponents) {
      if (op.playerId === params.selfPlayerId) continue;
      const gp = this.getGridPosition(gridSlot++);
      const built = buildCarModel(op.selectedCar, op.carConfig, this.maxAniso, this.isSoftwareGl, showVol);
      built.root.rotation.order = 'YXZ';
      built.root.position.set(gp.x, gp.y, gp.z);
      built.root.rotation.set(0, startYaw, 0);
      this.scene.add(built.root);
      this.remoteCars.set(op.playerId, {
        playerId: op.playerId,
        name: op.name,
        carId: op.selectedCar,
        built,
        targetX: gp.x,
        targetY: gp.y,
        targetZ: gp.z,
        targetYaw: startYaw,
        targetPitch: 0,
        targetRoll: 0,
        speed: 0,
        steer: 0,
        nitro: false,
        braking: false,
        lap: 1,
        progress: 0,
        finished: false,
        color: op.carConfig.paintColor,
      });
    }

    // Add AI rivals ONLY if explicitly requested (solo quick race or host allowBots enabled)
    if (params.addBots) {
      const botNames = ['Jasur', 'Azizbek', 'Sarvar', 'Dilshod'];
      const rivalPool: CarId[] = [
        'bmw_m4_g82',
        'merc_c63_amg',
        'tesla_model_s',
        'porsche_911_gt3rs',
        'audi_r8_v10',
        'lamborghini_aventador',
        'ferrari_sf90',
        'merc_g63_amg',
        'tesla_cybertruck',
        'nissan_gtr_r35',
        'ford_mustang_gt',
        'dodge_challenger',
        'audi_rs6',
        'bugatti_chiron',
      ].filter((id) => id !== params.selfCarId) as CarId[];
      const shuffled = [...rivalPool].sort(() => Math.random() - 0.5);
      const targetCount = Math.max(0, 4 - allGrid.length);
      for (let i = 0; i < targetCount; i++) {
        const rivalId = shuffled[i % shuffled.length];
        const carSpec = CARS.find((c) => c.id === rivalId) ?? CARS[i % CARS.length];
        const cfg: CarVisualConfig = {
          paintColor: carSpec.defaultColor,
          finish: carSpec.defaultFinish ?? 'metallic',
          rimStyle: carSpec.defaultRimStyle ?? 'sport',
          rimColor: carSpec.defaultRimColor ?? '#cbd5e1',
          spoiler: carSpec.defaultSpoiler ?? 'lip',
          underglow: 'none',
          windowTint: 0.72,
          caliperColor: '#f59e0b',
        };
        const built = buildCarModel(carSpec.id, cfg, this.maxAniso, this.isSoftwareGl, showVol);
        const startT = Math.max(0.955, 0.996 - gridSlot * 0.004);
        const lane = gridSlot % 2 === 0 ? -3.4 : 3.4;
        const p = this.trackBuilt.curve.getPointAt(startT);
        const tang = this.trackBuilt.curve.getTangentAt(startT).normalize();
        const bin = new THREE.Vector3().crossVectors(tang, new THREE.Vector3(0, 1, 0)).normalize();
        built.root.rotation.order = 'YXZ';
        built.root.position.copy(p).addScaledVector(bin, lane);
        built.root.rotation.set(0, Math.atan2(-tang.x, -tang.z), 0);
        this.scene.add(built.root);

        this.botCars.push({
          id: `bot_${i}`,
          name: botNames[i % botNames.length],
          carId: carSpec.id,
          built,
          t: startT,
          laneOffset: lane,
          targetLaneOffset: lane,
          speed: 0,
          baseSpeed: 0.03 + i * 0.0028 + Math.random() * 0.0025,
          lap: 1,
          finished: false,
          finishTimeMs: null,
          color: cfg.paintColor,
          crashed: false,
          crashTimer: 0,
          crashCooldown: 0,
          flyX: 0,
          flyY: 0,
          flyZ: 0,
          velX: 0,
          velY: 0,
          velZ: 0,
          rotPitch: 0,
          rotRoll: 0,
          rotYaw: 0,
          angVelPitch: 0,
          angVelRoll: 0,
          angVelYaw: 0,
          laneVel: 0,
          bumpRoll: 0,
        });
        gridSlot++;
      }
    }

    // Snap camera right behind player car
    const fx = -Math.sin(this.carYaw);
    const fz = -Math.cos(this.carYaw);
    this.camera.position.set(this.carX - fx * 9.5, this.carY + 4.1, this.carZ - fz * 9.5);
    this.camera.lookAt(this.carX, this.carY + 1.2, this.carZ);
  }

  private getGridPosition(slot: number): THREE.Vector3 {
    if (!this.trackBuilt) return new THREE.Vector3();
    const backIdx = (this.trackBuilt.samples.length - 4 - Math.floor(slot / 2) * 3) % this.trackBuilt.samples.length;
    const s = this.trackBuilt.samples[Math.max(0, backIdx)];
    const lane = slot % 2 === 0 ? -3.4 : 3.4;
    return s.pos.clone().addScaledVector(s.binormal, lane);
  }

  public applyRemoteTelemetry(data: TelemetryPacket) {
    const rc = this.remoteCars.get(data.playerId);
    if (!rc) return;
    rc.targetX = data.x;
    rc.targetY = data.y;
    rc.targetZ = data.z;
    rc.targetYaw = data.yaw;
    rc.targetPitch = data.pitch;
    rc.targetRoll = data.roll;
    rc.speed = data.speed;
    rc.steer = data.steer;
    rc.nitro = data.nitro;
    rc.braking = data.braking;
    rc.lap = data.lap;
    rc.progress = data.progress;
    rc.finished = data.finished;
  }

  public resetCarToTrack() {
    if (this.mode !== 'race' || !this.trackBuilt) return;
    const info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);
    this.carX = info.point.x;
    this.carY = info.point.y;
    this.carZ = info.point.z;
    this.carYaw = Math.atan2(-info.tangent.x, -info.tangent.z);
    this.carSpeed = 0;
    this.carPitch = 0;
    this.carRoll = 0;
    this.carDrift = 0;
    this.isCrashed = false;
    this.crashTimer = 0;
    this.crashCooldown = 1.4;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.crashPitch = 0;
    this.crashRoll = 0;
    this.crashYawSpin = 0;
    this.angVelPitch = 0;
    this.angVelRoll = 0;
    this.angVelYaw = 0;
    this.slideVelX = 0;
    this.slideVelZ = 0;
    this.bumpRoll = 0;
    this.bumpPitch = 0;
    if (this.playerCar) {
      this.playerCar.root.position.set(this.carX, this.carY, this.carZ);
      this.playerCar.root.rotation.set(0, this.carYaw, 0);
      this.playerCar.bodyGroup.rotation.set(0, 0, 0);
    }
  }

  private emitCrashSparks(x: number, y: number, z: number, count: number, intensity = 1) {
    if (!this.graphics.particles) return;
    const sparkCount = Math.max(4, Math.round(count));
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 11) * intensity;
      const isSmoke = i % 4 === 0;
      if (isSmoke) {
        this.particles.emit(
          x + (Math.random() - 0.5) * 1.1,
          y + 0.35 + Math.random() * 0.5,
          z + (Math.random() - 0.5) * 1.1,
          Math.cos(ang) * spd * 0.25,
          2.2 + Math.random() * 3.0,
          Math.sin(ang) * spd * 0.25,
          0.32,
          0.33,
          0.36,
          0.9 + Math.random() * 0.5,
        );
      } else {
        const hot = Math.random();
        this.particles.emit(
          x + (Math.random() - 0.5) * 0.8,
          y + 0.3 + Math.random() * 0.4,
          z + (Math.random() - 0.5) * 0.8,
          Math.cos(ang) * spd,
          2.8 + Math.random() * 8.5 * intensity,
          Math.sin(ang) * spd,
          1.0,
          hot > 0.45 ? 0.68 : 0.32,
          hot > 0.78 ? 0.45 : 0.06,
          0.26 + Math.random() * 0.16,
        );
      }
    }
  }

  private triggerPlayerCrash(impX: number, impZ: number, intensity: number) {
    const clamped = Math.max(0.55, Math.min(1.5, intensity));
    this.isCrashed = true;
    this.crashTimer = 0;
    this.nitroActive = false;
    this.velX = impX;
    this.velY = 8.8 + clamped * 6.4;
    this.velZ = impZ;
    this.crashPitch = 0;
    this.crashRoll = 0;
    this.crashYawSpin = 0;
    this.angVelPitch = (Math.random() > 0.45 ? 1 : -1) * (4.2 + Math.random() * 3.4) * clamped;
    this.angVelRoll = (Math.random() > 0.5 ? 1 : -1) * (5.2 + Math.random() * 4.2) * clamped;
    this.angVelYaw = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 2.8) * clamped;
    this.carSpeed *= 0.35;
    this.shakeIntensity = Math.min(0.85, 0.42 + clamped * 0.3);
    this.audio.playCrash(clamped);
    this.emitCrashSparks(this.carX, this.carY + 0.5, this.carZ, 26, clamped);
  }

  private triggerBotCrash(bot: BotCarState, impX: number, impZ: number, intensity: number) {
    const clamped = Math.max(0.55, Math.min(1.5, intensity));
    bot.crashed = true;
    bot.crashTimer = 0;
    bot.flyX = bot.built.root.position.x;
    bot.flyY = bot.built.root.position.y + 0.2;
    bot.flyZ = bot.built.root.position.z;
    bot.velX = impX;
    bot.velY = 9.5 + clamped * 7.0;
    bot.velZ = impZ;
    bot.rotYaw = bot.built.root.rotation.y;
    bot.rotPitch = 0;
    bot.rotRoll = 0;
    bot.angVelPitch = (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 4.0) * clamped;
    bot.angVelRoll = (Math.random() > 0.5 ? 1 : -1) * (5.5 + Math.random() * 4.5) * clamped;
    bot.angVelYaw = (Math.random() > 0.5 ? 1 : -1) * (3.0 + Math.random() * 3.0) * clamped;
    this.emitCrashSparks(bot.flyX, bot.flyY + 0.5, bot.flyZ, 22, clamped);
  }

  private loop = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const elapsedSec = now * 0.001;

    if (this.mode === 'garage') {
      this.updateGarageFrame(dt, elapsedSec);
    } else {
      this.updateRaceFrame(dt, elapsedSec);
    }

    if (this.postfx && !this.isSoftwareGl) {
      this.postfx.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 90);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateGarageFrame(dt: number, elapsedSec: number) {
    if (!this.isDragging) {
      this.orbitAngle += dt * 0.16;
    }
    const tx = Math.sin(this.orbitAngle) * Math.cos(this.orbitPitch) * this.orbitDist;
    const ty = Math.sin(this.orbitPitch) * this.orbitDist + 0.85;
    const tz = Math.cos(this.orbitAngle) * Math.cos(this.orbitPitch) * this.orbitDist;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, tx, 5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, ty, 5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, tz, 5, dt);
    this.camera.lookAt(0, 0.72, 0);

    // Live garage steering wheel & front wheel preview using A/D or Arrow keys
    const gKeySteer =
      (this.keys.has('a') || this.keys.has('arrowleft') || this.touchInput.left ? 1 : 0) -
      (this.keys.has('d') || this.keys.has('arrowright') || this.touchInput.right ? 1 : 0);
    const gTargetSteer =
      this.touchInput.steerAxis !== null ? THREE.MathUtils.clamp(this.touchInput.steerAxis, -1, 1) : gKeySteer;
    this.garageSteer = THREE.MathUtils.damp(this.garageSteer, gTargetSteer, 8.5, dt);
    if (this.garageCar) {
      this.garageCar.frontSteerPivots.forEach((p) => (p.rotation.y = this.garageSteer * 0.48));
      this.garageCar.steeringWheel.rotation.z = this.garageSteer * 2.35;
    }

    const wSpec = WEATHERS.find((w) => w.id === this.weatherId) ?? WEATHERS[0];
    this.skyRig.update(elapsedSec, wSpec, this.camera.position);
    this.particles.update(dt, _vec3.set(0, 0, 0));

    this.hudTimer += dt;
    if (this.hudTimer > 0.25) {
      this.hudTimer = 0;
      this.onHudUpdate({
        mode: 'garage',
        speedKmh: 0,
        rpmRatio: 0,
        gear: 1,
        nitro: 100,
        steer: this.garageSteer,
        throttle: 0,
        brake: 0,
        turboBar: 0,
        engineTempC: 82,
        fuelPct: 100,
        absActive: false,
        driftActive: false,
        isEV: false,
        cameraMode: this.cameraMode,
        carName: '',
        lap: 1,
        totalLaps: this.totalLaps,
        position: 1,
        totalRacers: 1,
        elapsedMs: 0,
        currentLapMs: 0,
        bestLapMs: null,
        countdown: null,
        wrongWay: false,
        crashed: false,
        finished: false,
        minimapPoints: [],
        racerDots: [],
        nameTags: [],
      });
    }
  }

  private updateRaceFrame(dt: number, elapsedSec: number) {
    if (!this.trackBuilt || !this.playerCar) return;
    const weatherSpec = WEATHERS.find((w) => w.id === this.weatherId) ?? WEATHERS[0];
    const nowWall = Date.now();
    const msToStart = this.raceStartAt - nowWall;
    const countdown = msToStart > 0 ? Math.ceil(msToStart / 1000) : msToStart > -650 ? 0 : null;
    const canDrive = msToStart <= 0 && !this.finished;

    // Start gantry light choreography & countdown beeps
    if (countdown !== null) {
      if (countdown !== this.lastCountdownBeep) {
        this.lastCountdownBeep = countdown;
        this.audio.playCountdown(countdown === 0);
      }
      this.trackBuilt.startLights.forEach((mat, idx) => {
        if (countdown === 0) {
          mat.emissive.set(0x22c55e);
          mat.emissiveIntensity = 4.0;
        } else if (idx < 4 - countdown) {
          mat.emissive.set(0xef4444);
          mat.emissiveIntensity = 4.0;
        } else {
          mat.emissiveIntensity = 0;
        }
      });
    }

    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    const activeDrive = canDrive && !this.isCrashed;

    // Inputs
    const throttle = activeDrive && (this.keys.has('w') || this.keys.has('arrowup') || this.touchInput.throttle) ? 1 : 0;
    const brake = activeDrive && (this.keys.has('s') || this.keys.has('arrowdown') || this.touchInput.brake) ? 1 : 0;
    const keySteer =
      (this.keys.has('a') || this.keys.has('arrowleft') || this.touchInput.left ? 1 : 0) -
      (this.keys.has('d') || this.keys.has('arrowright') || this.touchInput.right ? 1 : 0);
    const steerIn = this.touchInput.steerAxis !== null ? THREE.MathUtils.clamp(this.touchInput.steerAxis, -1, 1) : keySteer;
    const driftKey = activeDrive && (this.keys.has(' ') || this.touchInput.drift);
    const wantNitro = activeDrive && (this.keys.has('shift') || this.touchInput.nitro) && throttle > 0 && this.nitroAmount > 2;

    const maxSpeedMs = this.currentStats.topSpeedKmh / 3.6;
    const accelForce = 11 + (this.currentStats.accel / 100) * 16;
    const brakeForce = 19 + (this.currentStats.braking / 100) * 18;
    const gripFactor = weatherSpec.grip * (0.85 + (this.currentStats.handling / 100) * 0.35);

    this.nitroActive = wantNitro;
    if (this.nitroActive) {
      const drain = 26 - (this.currentStats.nitro / 100) * 9;
      this.nitroAmount = Math.max(0, this.nitroAmount - drain * dt);
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0.08, 8, dt);
    } else {
      this.nitroAmount = Math.min(100, this.nitroAmount + (driftKey ? 14 : 6) * dt);
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, this.isCrashed ? 3.2 : 8, dt);
    }

    const fwdX = -Math.sin(this.carYaw);
    const fwdZ = -Math.cos(this.carYaw);
    const halfTrack = this.trackBuilt.width * 0.5;
    const maxOffset = halfTrack + 0.35;

    let info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);

    if (this.isCrashed) {
      // Airborne tumbling & bouncing crash simulation
      this.crashTimer += dt;
      this.velY -= 27 * dt;
      this.carX += this.velX * dt;
      this.carY += this.velY * dt;
      this.carZ += this.velZ * dt;

      this.crashPitch += this.angVelPitch * dt;
      this.crashRoll += this.angVelRoll * dt;
      this.crashYawSpin += this.angVelYaw * dt;

      // Keep airborne car within outer barrier walls with sparks bounce
      info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);
      if (Math.abs(info.signedOffset) > maxOffset) {
        const sign = Math.sign(info.signedOffset);
        const binX = -info.tangent.z;
        const binZ = info.tangent.x;
        this.carX = info.point.x + binX * sign * maxOffset;
        this.carZ = info.point.z + binZ * sign * maxOffset;
        const vn = this.velX * binX + this.velZ * binZ;
        if (vn * sign > 0) {
          this.velX -= binX * vn * 1.45;
          this.velZ -= binZ * vn * 1.45;
          this.emitCrashSparks(this.carX, this.carY + 0.4, this.carZ, 8, 0.7);
          this.audio.playImpact(0.65);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
        }
      }

      // Compute dynamic height offset so flipped roof/hood bounces cleanly above asphalt
      const flipLift = Math.abs(Math.sin(this.crashPitch)) * 0.62 + Math.abs(Math.sin(this.crashRoll)) * 0.5;
      const groundLevel = info.point.y + flipLift;
      if (this.carY <= groundLevel) {
        const hitSpeed = -this.velY;
        this.carY = groundLevel;
        if (hitSpeed > 2.2) {
          this.velY = hitSpeed * 0.42;
          this.velX *= 0.74;
          this.velZ *= 0.74;
          this.angVelPitch *= 0.66;
          this.angVelRoll *= 0.64;
          this.angVelYaw *= 0.72;
          if (hitSpeed > 3.5) {
            this.audio.playImpact(Math.min(1, hitSpeed / 14));
            this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.55, hitSpeed * 0.04));
            this.emitCrashSparks(this.carX, info.point.y + 0.15, this.carZ, 12, Math.min(1, hitSpeed / 12));
          }
        } else {
          this.velY = 0;
          this.velX *= Math.exp(-3.4 * dt);
          this.velZ *= Math.exp(-3.4 * dt);
          this.angVelPitch *= Math.exp(-3.0 * dt);
          this.angVelRoll *= Math.exp(-3.0 * dt);
          this.angVelYaw *= Math.exp(-3.0 * dt);
        }
      }

      // Continuous trailing smoke & sparks during flight
      if (this.graphics.particles && Math.random() < 0.6) {
        this.particles.emit(
          this.carX + (Math.random() - 0.5) * 0.8,
          this.carY + 0.3,
          this.carZ + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 1.8,
          1.4 + Math.random() * 1.8,
          (Math.random() - 0.5) * 1.8,
          0.35,
          0.34,
          0.36,
          0.7,
        );
      }

      const settled =
        Math.hypot(this.velX, this.velZ) < 3.2 &&
        Math.abs(this.velY) < 1.5 &&
        this.crashTimer > 1.55;
      if (this.crashTimer >= 2.25 || settled) {
        this.resetCarToTrack();
        info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);
      }
    } else if (canDrive) {
      const nitroBoost = this.nitroActive ? 1.48 : 1.0;
      const effectiveMax = maxSpeedMs * (this.nitroActive ? 1.2 : 1.0);
      if (throttle > 0) {
        this.carSpeed += accelForce * nitroBoost * dt;
      } else if (brake > 0) {
        if (this.carSpeed > 0.5) {
          this.carSpeed -= brakeForce * dt;
        } else {
          this.carSpeed -= accelForce * 0.48 * dt;
        }
      } else {
        this.carSpeed *= Math.exp(-0.95 * dt);
      }

      this.carSpeed = THREE.MathUtils.clamp(this.carSpeed, -18, effectiveMax);

      // Steering curve scaled by velocity
      const speedNorm = Math.min(1, Math.abs(this.carSpeed) / 16);
      const steerRate = (driftKey ? 2.45 : 1.95) * gripFactor;
      const dirSign = this.carSpeed >= -0.2 ? 1 : -1;
      this.carSteer = THREE.MathUtils.damp(this.carSteer, steerIn, 10, dt);
      this.carYaw += this.carSteer * steerRate * speedNorm * dirSign * dt;

      // Drift slip feeling
      const targetDrift = Math.abs(this.carSteer) * speedNorm * (driftKey ? 1.0 : 0.35 / gripFactor);
      this.carDrift = THREE.MathUtils.damp(this.carDrift, targetDrift, 6, dt);

      const moveAngle = this.carYaw + this.carSteer * (driftKey ? 0.14 : 0.03);
      this.carX += (-Math.sin(moveAngle) * this.carSpeed + this.slideVelX) * dt;
      this.carZ += (-Math.cos(moveAngle) * this.carSpeed + this.slideVelZ) * dt;

      // Smoothly decay lateral slide velocity & suspension bump jolt from gentle hits
      const slideDamp = Math.exp(-5.8 * dt);
      this.slideVelX *= slideDamp;
      this.slideVelZ *= slideDamp;
      this.bumpRoll = THREE.MathUtils.damp(this.bumpRoll, 0, 9.5, dt);
      this.bumpPitch = THREE.MathUtils.damp(this.bumpPitch, 0, 9.5, dt);

      // Track barrier collision: slow/glancing hits slide smoothly; extreme high-speed head-on launches!
      info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);
      if (Math.abs(info.signedOffset) > maxOffset) {
        const sign = Math.sign(info.signedOffset);
        // binormal = tangent x (0, 1, 0) = (-tangent.z, 0, tangent.x)
        const binX = -info.tangent.z;
        const binZ = info.tangent.x;
        this.carX = info.point.x + binX * sign * maxOffset;
        this.carZ = info.point.z + binZ * sign * maxOffset;

        const absSpd = Math.abs(this.carSpeed);
        const wallImpactDot = Math.abs(fwdX * binX + fwdZ * binZ);
        const isSevereWallCrash =
          this.crashCooldown <= 0 &&
          ((absSpd > 40 && wallImpactDot > 0.56) || (absSpd > 54 && wallImpactDot > 0.38));

        if (isSevereWallCrash) {
          const intensity = Math.min(1.4, absSpd / 42);
          const rebound = -sign * (9 + intensity * 7);
          this.triggerPlayerCrash(
            binX * rebound + fwdX * (this.carSpeed * 0.25),
            binZ * rebound + fwdZ * (this.carSpeed * 0.25),
            intensity,
          );
        } else {
          // Smooth slide/deflect along the barrier without flying!
          const normalSpd = absSpd * wallImpactDot;
          const push = Math.min(7.5, Math.max(1.4, normalSpd * 0.42));
          this.slideVelX = -sign * binX * push;
          this.slideVelZ = -sign * binZ * push;
          // Preserve speed naturally on glancing scrapes, slow more on direct nose bumps
          const retain = Math.max(0.52, 0.96 - wallImpactDot * 0.42);
          this.carSpeed *= retain;
          this.bumpRoll = THREE.MathUtils.clamp(sign * (0.04 + Math.min(0.11, normalSpd * 0.005)), -0.14, 0.14);
          this.bumpPitch = Math.min(0.08, normalSpd * 0.003);

          // Gently guide car heading slightly back toward track direction when scraping wall
          const tangYaw = Math.atan2(-info.tangent.x, -info.tangent.z);
          let dYaw = tangYaw - this.carYaw;
          while (dYaw > Math.PI) dYaw -= Math.PI * 2;
          while (dYaw < -Math.PI) dYaw += Math.PI * 2;
          if (Math.abs(dYaw) < 1.2) {
            this.carYaw += dYaw * Math.min(0.32, 3.5 * dt);
          }

          if (normalSpd > 4.5 || absSpd > 14) {
            this.audio.playImpact(Math.min(0.85, Math.max(0.2, normalSpd / 28)));
            this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.22, normalSpd * 0.012));
          }
          if (absSpd > 15 && Math.random() < 0.55) {
            this.emitCrashSparks(this.carX + binX * sign * 0.6, this.carY + 0.45, this.carZ + binZ * sign * 0.6, 4, 0.4);
          }
        }
      } else if (Math.abs(info.signedOffset) > halfTrack - 0.5) {
        // Riding apex curb slightly reduces speed
        this.carSpeed *= Math.exp(-0.25 * dt);
      }

      if (!this.isCrashed) {
        this.carY = THREE.MathUtils.damp(this.carY, info.point.y, 14, dt);
      }

      // Car-to-car collisions with AI bots: smooth lateral shove/slide unless extreme high-speed ram!
      if (!this.isCrashed) {
        for (const bot of this.botCars) {
          if (bot.crashed && bot.flyY - info.point.y > 1.8) continue;
          const bx = bot.built.root.position.x;
          const bz = bot.built.root.position.z;
          const dx = this.carX - bx;
          const dz = this.carZ - bz;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.95 && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = 2.95 - dist;
            this.carX += nx * overlap * 0.55;
            this.carZ += nz * overlap * 0.55;

            const absSpd = Math.abs(this.carSpeed);
            const hitDot = Math.abs(fwdX * -nx + fwdZ * -nz);
            const isExtremeBotLaunch = (absSpd > 38 && hitDot > 0.45) || (this.nitroActive && absSpd > 33 && hitDot > 0.35);

            // Compute bot lateral side direction for clean sideways slide
            const bt = this.trackBuilt.curve.getTangentAt(bot.t).normalize();
            const bBinX = -bt.z;
            const bBinZ = bt.x;
            const sidePushSign = -nx * bBinX + -nz * bBinZ >= 0 ? 1 : -1;

            if (isExtremeBotLaunch) {
              const intensity = Math.min(1.4, absSpd / 38);
              if (!bot.crashed) {
                this.triggerBotCrash(
                  bot,
                  -nx * (13 + intensity * 11) + fwdX * this.carSpeed * 0.32,
                  -nz * (13 + intensity * 11) + fwdZ * this.carSpeed * 0.32,
                  intensity,
                );
              }
              if (this.crashCooldown <= 0 && absSpd > 48 && hitDot > 0.58) {
                this.triggerPlayerCrash(
                  nx * (8 + intensity * 6) + fwdX * this.carSpeed * 0.25,
                  nz * (8 + intensity * 6) + fwdZ * this.carSpeed * 0.25,
                  intensity * 0.9,
                );
                break;
              } else {
                this.slideVelX += nx * 5.2;
                this.slideVelZ += nz * 5.2;
                this.audio.playImpact(Math.min(1, intensity));
                this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
                this.emitCrashSparks((this.carX + bx) * 0.5, this.carY + 0.5, (this.carZ + bz) * 0.5, 9, 0.7);
                this.carSpeed *= 0.82;
              }
            } else {
              // Gentle or moderate collision: BOTH cars just slide smoothly sideways!
              const pushStr = Math.min(6.2, Math.max(1.8, absSpd * 0.24));
              this.slideVelX = nx * pushStr;
              this.slideVelZ = nz * pushStr;
              bot.laneVel = THREE.MathUtils.clamp(bot.laneVel + sidePushSign * (pushStr * 1.15), -11, 11);
              bot.bumpRoll = THREE.MathUtils.clamp(-sidePushSign * 0.12, -0.15, 0.15);
              this.bumpRoll = THREE.MathUtils.clamp(sidePushSign * 0.08, -0.12, 0.12);
              this.carSpeed *= Math.max(0.84, 0.96 - hitDot * 0.14);
              this.audio.playImpact(Math.min(0.6, Math.max(0.18, absSpd / 45)));
              this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.16, absSpd * 0.006));
              if (absSpd > 16) {
                this.emitCrashSparks((this.carX + bx) * 0.5, this.carY + 0.5, (this.carZ + bz) * 0.5, 4, 0.4);
              }
            }
          }
        }
      }

      // Car-to-car collisions with remote multiplayer cars
      if (!this.isCrashed) {
        for (const rc of this.remoteCars.values()) {
          const rx = rc.built.root.position.x;
          const rz = rc.built.root.position.z;
          const dx = this.carX - rx;
          const dz = this.carZ - rz;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.95 && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = 2.95 - dist;
            this.carX += nx * overlap * 0.7;
            this.carZ += nz * overlap * 0.7;
            const absSpd = Math.abs(this.carSpeed);
            const hitDot = Math.abs(fwdX * -nx + fwdZ * -nz);
            if (absSpd > 44 && hitDot > 0.56 && this.crashCooldown <= 0) {
              const intensity = Math.min(1.4, absSpd / 40);
              this.triggerPlayerCrash(nx * (11 + intensity * 8), nz * (11 + intensity * 8), intensity);
              break;
            } else {
              const pushStr = Math.min(6.5, Math.max(1.8, absSpd * 0.25));
              this.slideVelX = nx * pushStr;
              this.slideVelZ = nz * pushStr;
              this.carSpeed *= Math.max(0.84, 0.96 - hitDot * 0.14);
              if (absSpd > 4) {
                this.audio.playImpact(Math.min(0.65, Math.max(0.18, absSpd / 42)));
                this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.18, absSpd * 0.007));
              }
              if (absSpd > 16) {
                this.emitCrashSparks((this.carX + rx) * 0.5, this.carY + 0.5, (this.carZ + rz) * 0.5, 4, 0.42);
              }
            }
          }
        }
      }
    } else if (this.finished) {
      this.carSpeed *= Math.exp(-1.5 * dt);
      this.carX += -Math.sin(this.carYaw) * this.carSpeed * dt;
      this.carZ += -Math.cos(this.carYaw) * this.carSpeed * dt;
      info = this.trackBuilt.getNearestInfo(this.carX, this.carZ);
      this.carY = THREE.MathUtils.damp(this.carY, info.point.y, 14, dt);
    }

    // Wrong way check
    const dotTang = fwdX * info.tangent.x + fwdZ * info.tangent.z;
    this.wrongWay = !this.isCrashed && this.carSpeed > 4 && dotTang < -0.45;

    // Lap progression
    const t = info.t;
    if (t > 0.35 && t < 0.72) {
      this.checkpointPassed = true;
    }
    if (this.checkpointPassed && t < 0.1 && this.maxTrackTReached > 0.72) {
      const lapElapsed = nowWall - this.lapStartMs;
      if (!this.bestLapMs || lapElapsed < this.bestLapMs) {
        this.bestLapMs = lapElapsed;
      }
      this.lapStartMs = nowWall;
      this.checkpointPassed = false;
      this.maxTrackTReached = 0;

      if (this.lap >= this.totalLaps) {
        this.finished = true;
        this.finishTimeMs = nowWall - this.raceStartAt;
        this.audio.playVictory();
      } else {
        this.lap += 1;
        this.audio.playTone(660, 0.22, 'triangle', 0.16);
      }
    }
    if (t > this.maxTrackTReached && (t - this.maxTrackTReached < 0.35 || this.maxTrackTReached === 0)) {
      this.maxTrackTReached = t;
    }

    // Visual body kinematics (pitch, roll, wheel spin, nitro flames, brake glow)
    if (this.isCrashed) {
      this.playerCar.root.position.set(this.carX, this.carY, this.carZ);
      this.playerCar.root.rotation.set(this.crashPitch, this.carYaw + this.crashYawSpin, this.crashRoll);
      this.playerCar.bodyGroup.rotation.set(0, 0, 0);
      this.playerCar.brakeLightMat.emissiveIntensity = 3.2;
    } else {
      this.carPitch = THREE.MathUtils.damp(this.carPitch, (brake - throttle) * 0.045 - (this.nitroActive ? 0.035 : 0), 8, dt);
      this.carRoll = THREE.MathUtils.damp(this.carRoll, -this.carSteer * Math.min(1, Math.abs(this.carSpeed) / 30) * 0.085, 8, dt);
      this.wheelSpin += (this.carSpeed / 0.36) * dt;
      this.playerCar.root.position.set(this.carX, this.carY, this.carZ);
      this.playerCar.root.rotation.set(0, this.carYaw, 0);
      this.playerCar.bodyGroup.rotation.set(this.carPitch + this.bumpPitch, 0, this.carRoll + this.bumpRoll);
      this.playerCar.brakeLightMat.emissiveIntensity = brake > 0 ? 5.0 : 1.4;
      this.playerCar.frontSteerPivots.forEach((p) => (p.rotation.y = this.carSteer * 0.48));
      this.playerCar.steeringWheel.rotation.z = this.carSteer * 2.35;
      this.playerCar.wheels.forEach((w) => (w.rotation.x = -this.wheelSpin));
    }
    this.playerCar.nitroFlames.forEach((fl) => {
      fl.visible = this.nitroActive && !this.isCrashed;
      if (this.nitroActive && !this.isCrashed) {
        fl.scale.set(1, 0.8 + Math.random() * 0.65, 1);
      }
    });

    // Particle FX emissions (drift smoke / nitro sparks / rain spray)
    if (this.graphics.particles && Math.abs(this.carSpeed) > 10) {
      if (this.carDrift > 0.38 || (this.weatherId === 'rain' && Math.abs(this.carSpeed) > 16)) {
        const rearX = this.carX - fwdX * 1.65;
        const rearZ = this.carZ - fwdZ * 1.65;
        const isRain = this.weatherId === 'rain';
        this.particles.emit(
          rearX + (Math.random() - 0.5) * 1.4,
          this.carY + 0.25,
          rearZ + (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.6,
          1.2 + Math.random() * 1.2,
          (Math.random() - 0.5) * 1.6,
          isRain ? 0.75 : 0.88,
          isRain ? 0.84 : 0.88,
          isRain ? 0.94 : 0.9,
          0.55,
        );
      }
      if (this.nitroActive) {
        this.particles.emit(
          this.carX - fwdX * 2.5,
          this.carY + 0.32,
          this.carZ - fwdZ * 2.5,
          -fwdX * 6 + (Math.random() - 0.5) * 2,
          0.4,
          -fwdZ * 6 + (Math.random() - 0.5) * 2,
          0.25,
          0.78,
          1.0,
          0.28,
        );
      }
    }

    // Update Remote Multiplayer Cars (smooth exponential damping)
    this.remoteCars.forEach((rc) => {
      rc.built.root.position.x = THREE.MathUtils.damp(rc.built.root.position.x, rc.targetX, 10, dt);
      rc.built.root.position.y = THREE.MathUtils.damp(rc.built.root.position.y, rc.targetY, 10, dt);
      rc.built.root.position.z = THREE.MathUtils.damp(rc.built.root.position.z, rc.targetZ, 10, dt);
      let dYaw = rc.targetYaw - rc.built.root.rotation.y;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const newYaw = rc.built.root.rotation.y + dYaw * Math.min(1, dt * 10);
      const isRemoteFlipped = Math.abs(rc.targetPitch) > 0.28 || Math.abs(rc.targetRoll) > 0.28;
      if (isRemoteFlipped) {
        rc.built.root.rotation.set(rc.targetPitch, newYaw, rc.targetRoll);
        rc.built.bodyGroup.rotation.set(0, 0, 0);
      } else {
        rc.built.root.rotation.set(0, newYaw, 0);
        rc.built.bodyGroup.rotation.set(rc.targetPitch, 0, rc.targetRoll);
      }
      rc.built.brakeLightMat.emissiveIntensity = rc.braking ? 4.5 : 1.4;
      rc.built.nitroFlames.forEach((f) => (f.visible = rc.nitro));
      rc.built.wheels.forEach((w) => (w.rotation.x -= (rc.speed / 0.36) * dt));
    });

    // Update AI bots (normal racing + flying crash physics when rammed)
    for (const bot of this.botCars) {
      bot.crashCooldown = Math.max(0, bot.crashCooldown - dt);
      if (bot.crashed) {
        bot.crashTimer += dt;
        bot.velY -= 27 * dt;
        bot.flyX += bot.velX * dt;
        bot.flyY += bot.velY * dt;
        bot.flyZ += bot.velZ * dt;
        bot.rotPitch += bot.angVelPitch * dt;
        bot.rotRoll += bot.angVelRoll * dt;
        bot.rotYaw += bot.angVelYaw * dt;

        const bInfo = this.trackBuilt.getNearestInfo(bot.flyX, bot.flyZ);
        if (Math.abs(bInfo.signedOffset) > maxOffset) {
          const sign = Math.sign(bInfo.signedOffset);
          const binX = -bInfo.tangent.z;
          const binZ = bInfo.tangent.x;
          bot.flyX = bInfo.point.x + binX * sign * maxOffset;
          bot.flyZ = bInfo.point.z + binZ * sign * maxOffset;
          const vn = bot.velX * binX + bot.velZ * binZ;
          if (vn * sign > 0) {
            bot.velX -= binX * vn * 1.4;
            bot.velZ -= binZ * vn * 1.4;
          }
        }
        const bFlipLift = Math.abs(Math.sin(bot.rotPitch)) * 0.62 + Math.abs(Math.sin(bot.rotRoll)) * 0.5;
        if (bot.flyY <= bInfo.point.y + bFlipLift) {
          const hit = -bot.velY;
          bot.flyY = bInfo.point.y + bFlipLift;
          if (hit > 2.2) {
            bot.velY = hit * 0.42;
            bot.velX *= 0.72;
            bot.velZ *= 0.72;
            bot.angVelPitch *= 0.64;
            bot.angVelRoll *= 0.64;
            if (hit > 4.0) {
              this.emitCrashSparks(bot.flyX, bInfo.point.y + 0.2, bot.flyZ, 7, 0.65);
            }
          } else {
            bot.velY = 0;
            bot.velX *= Math.exp(-3.2 * dt);
            bot.velZ *= Math.exp(-3.2 * dt);
          }
        }
        bot.built.root.position.set(bot.flyX, bot.flyY, bot.flyZ);
        bot.built.root.rotation.set(bot.rotPitch, bot.rotYaw, bot.rotRoll);
        if (bot.crashTimer > 2.35) {
          bot.crashed = false;
          bot.crashCooldown = 1.5;
          bot.speed = bot.baseSpeed * 0.55;
          bot.t = bInfo.t;
          bot.laneVel = 0;
          bot.bumpRoll = 0;
          bot.built.root.rotation.set(0, bot.rotYaw, 0);
          bot.built.bodyGroup.rotation.set(0, 0, 0);
        }
        continue;
      }

      if (msToStart <= 0 && !bot.finished) {
        const targetSpd = bot.baseSpeed * (0.94 + Math.sin(elapsedSec * 0.5 + bot.laneOffset) * 0.08);
        bot.speed = THREE.MathUtils.damp(bot.speed, targetSpd, 1.8, dt);
        const prevT = bot.t;
        bot.t = (bot.t + bot.speed * dt) % 1;
        if (prevT > 0.85 && bot.t < 0.15) {
          if (bot.lap >= this.totalLaps) {
            bot.finished = true;
            bot.finishTimeMs = nowWall - this.raceStartAt;
          } else {
            bot.lap += 1;
          }
        }
      }
      // Integrate smooth lateral sliding velocity when bumped gently
      bot.laneOffset += bot.laneVel * dt;
      bot.laneVel *= Math.exp(-5.0 * dt);
      const laneLimit = Math.max(2, halfTrack - 1.4);
      if (Math.abs(bot.laneOffset) > laneLimit) {
        bot.laneOffset = Math.sign(bot.laneOffset) * laneLimit;
        bot.laneVel *= -0.35;
      }
      if (Math.abs(bot.laneVel) < 0.35) {
        bot.laneOffset = THREE.MathUtils.damp(bot.laneOffset, bot.targetLaneOffset, 0.85, dt);
      }
      bot.bumpRoll = THREE.MathUtils.damp(bot.bumpRoll, 0, 8.5, dt);

      const bp = this.trackBuilt.curve.getPointAt(bot.t);
      const btang = this.trackBuilt.curve.getTangentAt(bot.t).normalize();
      _botBin.crossVectors(btang, _upAxis).normalize();
      bot.built.root.position.copy(bp).addScaledVector(_botBin, bot.laneOffset);
      bot.built.root.rotation.set(0, Math.atan2(-btang.x, -btang.z), 0);
      bot.built.bodyGroup.rotation.set(0, 0, bot.bumpRoll);
      bot.built.wheels.forEach((w) => (w.rotation.x -= bot.speed * 140 * dt));
    }

    // Dynamic Chase / Far / Hood / Orbit Camera
    const speedRatio = Math.min(1, Math.abs(this.carSpeed) / maxSpeedMs);
    const targetFov = 56 + speedRatio * 14 + (this.nitroActive ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
    this.camera.updateProjectionMatrix();

    if (this.isCrashed) {
      const dist = 12.2;
      const height = 4.9;
      _desiredCam.set(
        this.carX - fwdX * dist + (Math.random() - 0.5) * this.shakeIntensity,
        Math.max(info.point.y + 3.2, this.carY + height) + (Math.random() - 0.5) * this.shakeIntensity,
        this.carZ - fwdZ * dist,
      );
      this.camera.position.lerp(_desiredCam, Math.min(1, dt * 4.5));
      _camTarget.set(this.carX, this.carY + 0.65, this.carZ);
      this.camera.lookAt(_camTarget);
    } else if (this.cameraMode === 'cockpit') {
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const isSpeedCar = this.selectedCarId === 'speed_car_x';
      const backDist = isSpeedCar ? 0.18 : 0.20;
      const eyeY = isSpeedCar ? 1.13 : 1.24;
      const lookY = isSpeedCar ? 0.92 : 1.00;
      // Driver seat view framed behind the rotating 3D steering wheel & cluster
      _desiredCam.set(
        this.carX - rightX * 0.34 - fwdX * backDist,
        this.carY + eyeY,
        this.carZ - rightZ * 0.34 - fwdZ * backDist,
      );
      _camTarget.set(
        this.carX - rightX * 0.31 + fwdX * 14,
        this.carY + lookY,
        this.carZ - rightZ * 0.31 + fwdZ * 14,
      );
      this.camera.position.copy(_desiredCam);
      this.camera.lookAt(_camTarget);
    } else if (this.cameraMode === 'hood') {
      _desiredCam.set(this.carX + fwdX * 0.55, this.carY + 1.48, this.carZ + fwdZ * 0.55);
      _camTarget.set(this.carX + fwdX * 28, this.carY + 1.1, this.carZ + fwdZ * 28);
      this.camera.position.copy(_desiredCam);
      this.camera.lookAt(_camTarget);
    } else if (this.cameraMode === 'orbit') {
      _desiredCam.set(
        this.carX + Math.sin(this.orbitAngle) * 8.5,
        this.carY + 3.6,
        this.carZ + Math.cos(this.orbitAngle) * 8.5,
      );
      this.camera.position.lerp(_desiredCam, Math.min(1, dt * 8));
      this.camera.lookAt(this.carX, this.carY + 1.0, this.carZ);
    } else {
      const dist = this.cameraMode === 'far' ? 11.8 : 8.4;
      const height = this.cameraMode === 'far' ? 4.8 : 3.35;
      _desiredCam.set(
        this.carX - fwdX * dist + (Math.random() - 0.5) * this.shakeIntensity,
        this.carY + height + (Math.random() - 0.5) * this.shakeIntensity,
        this.carZ - fwdZ * dist,
      );
      this.camera.position.lerp(_desiredCam, Math.min(1, dt * 7.5));
      _camTarget.set(this.carX + fwdX * 7, this.carY + 1.15, this.carZ + fwdZ * 7);
      this.camera.lookAt(_camTarget);
    }

    // Keep shadow frustum anchored tightly around player car
    this.keyLight.position.set(this.carX + 42, this.carY + 65, this.carZ - 38);
    this.keyLight.target.position.set(this.carX, this.carY, this.carZ);

    // Update Sky, Particles, PostFX Motion Blur, and Audio
    this.skyRig.update(elapsedSec, weatherSpec, this.camera.position);
    this.particles.update(dt, _vec3.set(this.carX, this.carY, this.carZ));
    if (this.postfx) {
      const blur = this.graphics.motionBlur
        ? Math.max(0, speedRatio - 0.35) * 0.022 + (this.nitroActive ? 0.018 : 0)
        : 0;
      this.postfx.setMotionBlur(blur);
    }

    this.audio.updateDriving(
      canDrive,
      speedRatio,
      throttle,
      this.carDrift,
      this.nitroActive,
      this.weatherId === 'rain',
    );

    // Compute live standings
    const selfScore = (this.finished ? 1000 : this.lap) + (this.checkpointPassed ? 0.5 + t : t);
    const standings = [
      {
        id: this.selfPlayerId,
        name: 'Siz',
        score: selfScore,
        finishTimeMs: this.finishTimeMs,
        isSelf: true,
        isBot: false,
        carId: this.selectedCarId,
      },
      ...Array.from(this.remoteCars.values()).map((rc) => ({
        id: rc.playerId,
        name: rc.name,
        score: (rc.finished ? 1000 : rc.lap) + rc.progress,
        finishTimeMs: null,
        isSelf: false,
        isBot: false,
        carId: rc.carId,
      })),
      ...this.botCars.map((b) => ({
        id: b.id,
        name: b.name,
        score: (b.finished ? 1000 : b.lap) + (b.t > 0.8 && b.lap === 1 ? 0 : b.t),
        finishTimeMs: b.finishTimeMs,
        isSelf: false,
        isBot: true,
        carId: b.carId,
      })),
    ].sort((a, b) => {
      if (a.finishTimeMs && b.finishTimeMs) return a.finishTimeMs - b.finishTimeMs;
      return b.score - a.score;
    });
    const position = standings.findIndex((s) => s.isSelf) + 1;

    if (this.finished && !this.finishNotified) {
      this.finishNotified = true;
      this.onRaceFinish({
        roomId: this.roomId,
        trackId: this.trackId,
        laps: this.totalLaps,
        position,
        finishTimeMs: this.finishTimeMs ?? nowWall - this.raceStartAt,
        bestLapMs: this.bestLapMs,
        standings: standings.map((s, idx) => ({
          name: s.name,
          position: idx + 1,
          finishTimeMs: s.finishTimeMs,
          isSelf: s.isSelf,
          isBot: s.isBot,
          carId: s.carId,
        })),
      });
    }

    // Send throttled multiplayer telemetry (~15 Hz)
    this.telemetryTimer += dt;
    if (this.roomId && this.telemetryTimer > 0.066) {
      this.telemetryTimer = 0;
      this.onTelemetrySend({
        roomId: this.roomId,
        playerId: this.selfPlayerId,
        x: this.carX,
        y: this.carY,
        z: this.carZ,
        yaw: this.isCrashed ? this.carYaw + this.crashYawSpin : this.carYaw,
        pitch: this.isCrashed ? this.crashPitch : this.carPitch,
        roll: this.isCrashed ? this.crashRoll : this.carRoll,
        speed: this.carSpeed,
        steer: this.carSteer,
        nitro: this.nitroActive,
        braking: brake > 0,
        drifting: this.carDrift > 0.4,
        lap: this.lap,
        progress: t,
        position,
        finished: this.finished,
        finishTimeMs: this.finishTimeMs,
        bestLapMs: this.bestLapMs,
      });
    }

    // Send throttled React HUD snapshot (~15 Hz)
    this.hudTimer += dt;
    if (this.hudTimer > 0.066) {
      this.hudTimer = 0;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      const nameTags: RaceHudSnapshot['nameTags'] = [];
      this.remoteCars.forEach((rc) => {
        _projVec.copy(rc.built.root.position);
        _projVec.y += 2.15;
        _projVec.project(this.camera);
        const vis = _projVec.z < 1 && _projVec.x > -1 && _projVec.x < 1 && _projVec.y > -1 && _projVec.y < 1;
        nameTags.push({
          id: rc.playerId,
          name: rc.name,
          x: (_projVec.x * 0.5 + 0.5) * w,
          y: (-_projVec.y * 0.5 + 0.5) * h,
          position: standings.findIndex((s) => s.id === rc.playerId) + 1,
          visible: vis,
        });
      });

      const dotAt = (px: number, pz: number) => {
        const near = this.trackBuilt!.getNearestInfo(px, pz);
        const mp = this.trackBuilt!.minimapPoints;
        return mp[Math.floor((near.t * mp.length) % mp.length)] ?? { x: 50, y: 50 };
      };

      const selfDot = dotAt(this.carX, this.carZ);
      const speedKmh = Math.round(Math.abs(this.carSpeed) * 3.6);
      const gearFloat = Math.min(5.99, speedRatio * 5.6);
      const gear = this.carSpeed < -1.2 ? -1 : Math.max(1, Math.floor(gearFloat) + 1);
      const rpmRatio = Math.min(1, 0.18 + (gearFloat - Math.floor(gearFloat)) * 0.78 + (throttle > 0 && speedKmh < 8 ? 0.25 : 0));

      const targetTemp = 82 + throttle * 11 + (this.nitroActive ? 14 : 0) + speedRatio * 6;
      this.engineTempC = THREE.MathUtils.damp(this.engineTempC, targetTemp, 0.9, dt);
      const targetTurbo = throttle > 0 ? Math.min(1.9, 0.25 + speedRatio * 1.15 + (this.nitroActive ? 0.55 : 0)) : 0;
      this.turboBar = THREE.MathUtils.damp(this.turboBar, targetTurbo, 6.5, dt);
      if (canDrive) {
        this.fuelPct = Math.max(12, this.fuelPct - (throttle * 0.12 + (this.nitroActive ? 0.35 : 0)) * dt);
      }
      const carSpec = CARS.find((c) => c.id === this.selectedCarId);

      this.onHudUpdate({
        mode: 'race',
        speedKmh,
        rpmRatio,
        gear,
        nitro: Math.round(this.nitroAmount),
        steer: this.carSteer,
        throttle,
        brake,
        turboBar: Number(this.turboBar.toFixed(2)),
        engineTempC: Math.round(this.engineTempC),
        fuelPct: Math.round(this.fuelPct),
        absActive: brake > 0 && speedKmh > 38,
        driftActive: this.carDrift > 0.36,
        isEV: Boolean(carSpec?.isEV),
        cameraMode: this.cameraMode,
        carName: carSpec?.name ?? '',
        lap: this.lap,
        totalLaps: this.totalLaps,
        position,
        totalRacers: standings.length,
        elapsedMs: Math.max(0, nowWall - this.raceStartAt),
        currentLapMs: Math.max(0, nowWall - this.lapStartMs),
        bestLapMs: this.bestLapMs,
        countdown,
        wrongWay: this.wrongWay,
        crashed: this.isCrashed,
        finished: this.finished,
        minimapPoints: this.trackBuilt.minimapPoints,
        racerDots: [
          { id: 'self', name: 'Siz', x: selfDot.x, y: selfDot.y, color: '#f59e0b', isSelf: true },
          ...Array.from(this.remoteCars.values()).map((rc) => {
            const d = dotAt(rc.built.root.position.x, rc.built.root.position.z);
            return { id: rc.playerId, name: rc.name, x: d.x, y: d.y, color: rc.color, isSelf: false };
          }),
          ...this.botCars.map((b) => {
            const d = dotAt(b.built.root.position.x, b.built.root.position.z);
            return { id: b.id, name: b.name, x: d.x, y: d.y, color: b.color, isSelf: false };
          }),
        ],
        nameTags,
      });
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.clearRaceObjects();
    this.garageGroup?.dispose();
    this.garageCar?.dispose();
    this.particles.dispose();
    this.postfx?.dispose();
    this.envTexture?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
