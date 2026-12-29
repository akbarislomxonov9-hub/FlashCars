import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const MotionBlurAndGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0.0 },
    uExposure: { value: 1.0 },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.1 },
    uWarmth: { value: 0.03 },
    uVignette: { value: 0.28 },
    uGradeTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurStrength;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    uniform vec3 uGradeTint;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.46);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Speed-based radial Motion Blur
      if (uBlurStrength > 0.002) {
        vec3 sum = col;
        float weight = 1.0;
        vec2 stepVec = dir * uBlurStrength * smoothstep(0.08, 0.72, dist);
        for (int i = 1; i <= 5; i++) {
          float fi = float(i) / 5.0;
          sum += texture2D(tDiffuse, clamp(vUv - stepVec * fi, 0.001, 0.999)).rgb * (1.0 - fi * 0.45);
          weight += (1.0 - fi * 0.45);
        }
        col = sum / weight;
      }

      // Color grading: exposure, subtle S-curve contrast, split toning
      col *= uExposure * uGradeTint;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));

      // Warm highlights / cool shadows split tone
      vec3 shadowTint = vec3(-0.015, 0.0, 0.025);
      vec3 highlightTint = vec3(uWarmth, uWarmth * 0.35, -uWarmth * 0.45);
      col += mix(shadowTint, highlightTint, smoothstep(0.15, 0.85, luma));

      // Filmic subtle vignette
      float vig = 1.0 - smoothstep(0.45, 0.98, dist * 1.18) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface PostFXPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  setSize: (w: number, h: number, pixelRatio: number) => void;
  setMotionBlur: (amount: number) => void;
  setColorGrade: (preset: 'cinematic' | 'warm' | 'cool' | 'vivid') => void;
  dispose: () => void;
}

export function createPostFXPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): PostFXPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
    0.38,
    0.45,
    0.88,
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(MotionBlurAndGradeShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const setColorGrade = (preset: 'cinematic' | 'warm' | 'cool' | 'vivid') => {
    const u = gradePass.uniforms;
    if (preset === 'warm') {
      u.uContrast.value = 1.09;
      u.uSaturation.value = 1.14;
      u.uWarmth.value = 0.065;
      u.uGradeTint.value.set(1.04, 1.0, 0.95);
    } else if (preset === 'cool') {
      u.uContrast.value = 1.11;
      u.uSaturation.value = 1.05;
      u.uWarmth.value = -0.025;
      u.uGradeTint.value.set(0.95, 1.0, 1.06);
    } else if (preset === 'vivid') {
      u.uContrast.value = 1.14;
      u.uSaturation.value = 1.28;
      u.uWarmth.value = 0.03;
      u.uGradeTint.value.set(1.02, 1.01, 1.02);
    } else {
      u.uContrast.value = 1.08;
      u.uSaturation.value = 1.1;
      u.uWarmth.value = 0.032;
      u.uGradeTint.value.set(1.01, 1.0, 0.99);
    }
  };

  return {
    composer,
    bloomPass,
    gradePass,
    setSize: (w: number, h: number, pr: number) => {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    },
    setMotionBlur: (amount: number) => {
      gradePass.uniforms.uBlurStrength.value = THREE.MathUtils.clamp(amount, 0, 0.055);
    },
    setColorGrade,
    dispose: () => {
      bloomPass.dispose();
      composer.dispose();
    },
  };
}
