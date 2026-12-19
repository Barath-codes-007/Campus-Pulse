import * as THREE from 'three';

/**
 * Physical atmospheric sky dome shader with:
 * - Multi-stop zenith/horizon Rayleigh gradient
 * - Warm Mie solar scattering halo + soft disc
 * - Drifting high-altitude cirrus cloud wisps
 * - Subtle twinkling starfield fading in naturally during twilight & nightfall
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
      uTime: { value: 0 },
      uStarOpacity: { value: 0 },
      uCloudOpacity: { value: 0.22 },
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
      uniform float uTime;
      uniform float uStarOpacity;
      uniform float uCloudOpacity;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2(p);
          p *= 2.04;
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float horizonBlend = pow(clamp(d.y, 0.0, 1.0), 0.55);
        vec3 sky = mix(uHorizonColor, uTopColor, horizonBlend);

        // Mie forward scattering halo & sun disc
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * 0.42;
        float tightGlow = pow(sunDot, 64.0) * 0.45;
        float core = pow(sunDot, 420.0) * 1.15;
        sky += uSunGlowColor * (halo + tightGlow + core) * smoothstep(-0.08, 0.14, d.y);

        // Soft drifting cirrus cloud bands (planar sky projection)
        if (d.y > 0.02 && uCloudOpacity > 0.005) {
          vec2 cUv = d.xz / (d.y + 0.18) * 1.35 + vec2(uTime * 0.006, -uTime * 0.002);
          float c = fbm(cUv);
          float wisp = smoothstep(0.46, 0.80, c) * smoothstep(0.02, 0.24, d.y);
          vec3 cloudCol = mix(uHorizonColor, uSunGlowColor, 0.35 + pow(sunDot, 6.0) * 0.5);
          sky = mix(sky, cloudCol, wisp * uCloudOpacity);
        }

        // Restrained astronomical starfield for twilight & nightfall
        if (d.y > 0.05 && uStarOpacity > 0.01) {
          vec2 sUv = floor(d.xz / (d.y + 0.32) * 145.0);
          float s = hash21(sUv);
          if (s > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.1 + s * 400.0);
            float elevFade = smoothstep(0.05, 0.35, d.y);
            sky += vec3(0.92, 0.94, 1.0) * twinkle * elevFade * uStarOpacity * 0.72;
          }
        }

        // Warm grounding horizon haze below horizon
        if (d.y < 0.0) {
          sky = mix(uHorizonColor, uTopColor * 0.48, clamp(-d.y * 2.6, 0.0, 1.0));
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
      uOpacity: { value: 0.16 },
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
        float fresnel = pow(abs(dot(vNormalV, vViewDir)), 1.85);
        float vertical = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float shimmer = 0.93 + 0.07 * sin(uTime * 0.72 + vUv.y * 5.0);
        float alpha = fresnel * vertical * uOpacity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Subtle architectural dust/pollen mote Points shader (depth-attenuated bokeh).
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
      uOpacity: { value: 0.38 },
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.4 + aPhase) * 0.42;
        p.x += cos(uTime * 0.28 + aPhase * 1.6) * 0.32;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aScale * uPixelRatio * (150.0 / max(-mvPos.z, 2.5));
        gl_PointSize = clamp(gl_PointSize, 1.2, 12.0);
        float distFade = smoothstep(38.0, 10.0, -mvPos.z);
        vAlpha = distFade * (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.1 + aPhase * 3.1)));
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
        float glow = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(uColor, glow * vAlpha * uOpacity);
      }
    `,
  });
}

/**
 * Refined architectural drafting blueprint-to-photoreal scanline shader.
 * Subtle hairline elevation plane hovering across the courtyard during Scene 03 / Scene 06.
 */
export function createBlueprintGridMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xd6b07a) },
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        vec2 g1 = abs(fract(vWorldPos.xz * 0.5 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 0.5);
        float lineMajor = 1.0 - min(min(g1.x, g1.y), 1.0);
        vec2 g2 = abs(fract(vWorldPos.xz * 2.0 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 2.0);
        float lineMinor = (1.0 - min(min(g2.x, g2.y), 1.0)) * 0.25;

        float dist = length(vWorldPos.xz - vec2(0.0, -1.0));
        float radialFade = smoothstep(22.0, 5.0, dist);
        float pulse = 0.85 + 0.15 * sin(dist * 0.55 - uTime * 1.4);
        float alpha = (lineMajor * 0.65 + lineMinor) * radialFade * pulse * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}
