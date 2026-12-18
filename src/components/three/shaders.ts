import * as THREE from 'three';

/**
 * Multi-stop atmospheric sky dome shader with subtle sun halo disk.
 * Driven continuously by scroll-blended MOOD_PRESETS without reallocating textures.
 */
export function createSkyDomeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x3b5873) },
      uHorizonColor: { value: new THREE.Color(0xf2cfb0) },
      uSunGlowColor: { value: new THREE.Color(0xffd7a3) },
      uSunDir: { value: new THREE.Vector3(0.6, 0.3, -0.4).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        float horizonBlend = pow(clamp(d.y, 0.0, 1.0), 0.58);
        vec3 sky = mix(uHorizonColor, uTopColor, horizonBlend);

        // Soft warm Mie-like glow around sun direction
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.38;
        float core = pow(sunDot, 180.0) * 0.7;
        sky += uSunGlowColor * (halo + core) * smoothstep(-0.08, 0.12, d.y);

        // Soft grounding haze below horizon
        if (d.y < 0.0) {
          sky = mix(uHorizonColor, uTopColor * 0.55, clamp(-d.y * 2.4, 0.0, 1.0));
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

/**
 * Soft additive volumetric sun-shaft / lantern god-ray cone shader.
 * Fresnel + vertical falloff avoids hard geometry edges.
 */
export function createLightShaftMaterial(colorHex = 0xffe4b8) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.18 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        float fresnel = pow(abs(dot(vNormalV, vViewDir)), 1.65);
        float vertical = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float shimmer = 0.92 + 0.08 * sin(uTime * 0.8 + vUv.y * 6.0);
        float alpha = fresnel * vertical * uOpacity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Soft bokeh atmospheric dust/pollen mote Points shader.
 */
export function createAtmosphereMotesMaterial(colorHex = 0xffe8c2) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 0.52 },
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.45 + aPhase) * 0.45;
        p.x += cos(uTime * 0.31 + aPhase * 1.7) * 0.35;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aScale * uPixelRatio * (180.0 / max(-mvPos.z, 2.0));
        gl_PointSize = clamp(gl_PointSize, 1.5, 18.0);
        vAlpha = (0.4 + 0.6 * (0.5 + 0.5 * sin(uTime * 1.2 + aPhase * 3.1)));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.06, d);
        gl_FragColor = vec4(uColor, glow * vAlpha * uOpacity);
      }
    `,
  });
}
