import * as THREE from 'three';
import type { WeatherSpec } from '../shared/catalog';

export interface HDRISkyRig {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  sunDirection: THREE.Vector3;
  update: (time: number, weather: WeatherSpec, cameraPos: THREE.Vector3) => void;
  bakeEnvironment: (renderer: THREE.WebGLRenderer, weather: WeatherSpec) => THREE.Texture;
}

const skyVertexShader = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const skyFragmentShader = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uCloudCover;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, -0.2, 1.0);
    float horizonT = pow(1.0 - max(elev, 0.0), 2.4);

    // Base Rayleigh gradient
    vec3 col = mix(uTopColor, uHorizonColor, horizonT);

    // Mie sun scattering halo
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunHalo = pow(sunDot, 12.0) * 0.42 + pow(sunDot, 180.0) * 2.2;
    col += uSunColor * sunHalo * (1.0 - uCloudCover * 0.55);

    // Volumetric procedural FBM clouds
    if (dir.y > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
      float c = fbm(cloudUv);
      float cloudMask = smoothstep(0.56 - uCloudCover * 0.34, 0.85, c) * smoothstep(0.02, 0.22, dir.y);
      vec3 cloudLit = mix(uHorizonColor * 0.65, uSunColor * 1.15, pow(sunDot, 3.0) * 0.6 + 0.35);
      col = mix(col, cloudLit, cloudMask * (0.45 + uCloudCover * 0.35));
    }

    // Crisp HDR starfield at night
    if (uNightFactor > 0.01 && dir.y > 0.0) {
      vec2 starUv = floor(dir.xz / (dir.y + 0.3) * 160.0);
      float s = hash(starUv);
      if (s > 0.9965) {
        float twinkle = 0.7 + 0.3 * sin(uTime * 2.4 + s * 200.0);
        col += vec3(0.85, 0.92, 1.0) * twinkle * uNightFactor * smoothstep(0.02, 0.25, dir.y);
      }
    }

    // Ground bounce tint below horizon
    if (dir.y < 0.0) {
      col = mix(uHorizonColor * 0.55, uHorizonColor * 0.2, smoothstep(0.0, -0.35, dir.y));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createHDRISkyRig(initialWeather: WeatherSpec): HDRISkyRig {
  const sunDirection = new THREE.Vector3(0.45, 0.38, -0.8).normalize();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: { value: new THREE.Color(initialWeather.skyTop) },
      uHorizonColor: { value: new THREE.Color(initialWeather.skyHorizon) },
      uSunColor: { value: new THREE.Color(initialWeather.sunColor) },
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
      uNightFactor: { value: initialWeather.id === 'night' ? 1 : 0 },
      uCloudCover: { value: initialWeather.id === 'rain' ? 0.85 : initialWeather.id === 'fog' ? 0.95 : initialWeather.id === 'snow' ? 0.75 : 0.32 },
    },
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const geo = new THREE.SphereGeometry(950, 32, 20);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;

  const update = (time: number, weather: WeatherSpec, cameraPos: THREE.Vector3) => {
    mesh.position.copy(cameraPos);
    material.uniforms.uTime.value = time;
    material.uniforms.uTopColor.value.set(weather.skyTop);
    material.uniforms.uHorizonColor.value.set(weather.skyHorizon);
    material.uniforms.uSunColor.value.set(weather.sunColor);
    material.uniforms.uNightFactor.value = weather.id === 'night' ? 1 : 0;
    material.uniforms.uCloudCover.value =
      weather.id === 'rain'
        ? 0.85
        : weather.id === 'fog'
          ? 0.95
          : weather.id === 'snow'
            ? 0.72
            : 0.32;
    if (weather.id === 'night') {
      sunDirection.set(-0.35, 0.42, -0.82).normalize();
    } else if (weather.id === 'sunny') {
      sunDirection.set(0.55, 0.32, -0.78).normalize();
    } else {
      sunDirection.set(0.38, 0.48, -0.78).normalize();
    }
    material.uniforms.uSunDir.value.copy(sunDirection);
  };

  const bakeEnvironment = (renderer: THREE.WebGLRenderer, weather: WeatherSpec): THREE.Texture => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const skyClone = new THREE.Mesh(
      new THREE.SphereGeometry(40, 24, 16),
      material.clone(),
    );
    skyClone.material.uniforms.uTopColor.value.set(weather.skyTop);
    skyClone.material.uniforms.uHorizonColor.value.set(weather.skyHorizon);
    skyClone.material.uniforms.uSunColor.value.set(weather.sunColor);
    skyClone.material.uniforms.uNightFactor.value = weather.id === 'night' ? 1 : 0;
    envScene.add(skyClone);

    // Add bright softbox panels inside environment scene so metallic car paint catches crisp specular ribbons
    const panelMat1 = new THREE.MeshBasicMaterial({ color: weather.id === 'night' ? 0x6ea8fe : 0xfff5e4 });
    const panel1 = new THREE.Mesh(new THREE.PlaneGeometry(18, 4), panelMat1);
    panel1.position.set(0, 14, 0);
    panel1.rotation.x = Math.PI / 2;
    envScene.add(panel1);

    const panelMat2 = new THREE.MeshBasicMaterial({ color: weather.id === 'night' ? 0xf59e0b : 0xffffff });
    const panel2 = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), panelMat2);
    panel2.position.set(-16, 6, 0);
    panel2.lookAt(0, 0, 0);
    envScene.add(panel2);

    const tex = pmrem.fromScene(envScene, 0.035).texture;
    skyClone.geometry.dispose();
    skyClone.material.dispose();
    panel1.geometry.dispose();
    panelMat1.dispose();
    panel2.geometry.dispose();
    panelMat2.dispose();
    pmrem.dispose();
    return tex;
  };

  return { mesh, material, sunDirection, update, bakeEnvironment };
}
