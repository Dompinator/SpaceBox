import * as THREE from 'three';

/**
 * Extends MeshStandardMaterial via onBeforeCompile with dynamic magma/thermal
 * emission driven by global impact heat + up to 4 localized impact crater scars.
 */
export function applyThermalMagmaShader(
  material: THREE.MeshStandardMaterial
): {
  uTime: { value: number };
  uGlobalHeat: { value: number };
  uScars: { value: THREE.Vector4[] };
  uScarHeats: { value: number[] };
} {
  const uniforms = {
    uTime: { value: 0 },
    uGlobalHeat: { value: 0 },
    uScars: {
      value: [
        new THREE.Vector4(0, 1, 0, 0),
        new THREE.Vector4(0, 1, 0, 0),
        new THREE.Vector4(0, 1, 0, 0),
        new THREE.Vector4(0, 1, 0, 0),
      ],
    },
    uScarHeats: { value: [0, 0, 0, 0] },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uGlobalHeat = uniforms.uGlobalHeat;
    shader.uniforms.uScars = uniforms.uScars;
    shader.uniforms.uScarHeats = uniforms.uScarHeats;

    shader.vertexShader =
      `varying vec3 vLocalPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvLocalPos = normalize(position);`
      );

    const fragHeader = `
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform float uGlobalHeat;
      uniform vec4 uScars[4];
      uniform float uScarHeats[4];

      float sbHash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float sbNoise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(sbHash(i + vec3(0,0,0)), sbHash(i + vec3(1,0,0)), f.x),
              mix(sbHash(i + vec3(0,1,0)), sbHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(sbHash(i + vec3(0,0,1)), sbHash(i + vec3(1,0,1)), f.x),
              mix(sbHash(i + vec3(0,1,1)), sbHash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float sbLavaFissures(vec3 p) {
        float n1 = sbNoise(p * 6.5 + vec3(uTime * 0.08));
        float n2 = sbNoise(p * 14.0 - vec3(uTime * 0.12));
        float cracks = 1.0 - abs(n2 - 0.5) * 4.2;
        return clamp(n1 * 0.55 + clamp(cracks, 0.0, 1.0) * 0.75, 0.0, 1.0);
      }
    `;

    shader.fragmentShader =
      fragHeader +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 dirN = normalize(vLocalPos);
        float scarGlow = 0.0;
        for (int i = 0; i < 4; i++) {
          float rad = uScars[i].w;
          float h = uScarHeats[i];
          if (rad > 0.001 && h > 0.001) {
            float ang = acos(clamp(dot(dirN, normalize(uScars[i].xyz)), -1.0, 1.0));
            float rimMask = 1.0 - smoothstep(rad * 0.25, rad * 1.15, ang);
            // Hotter crater rim & fractured center
            float ringBoost = smoothstep(rad * 0.3, rad * 0.75, ang) * (1.0 - smoothstep(rad * 0.75, rad * 1.1, ang));
            scarGlow = max(scarGlow, h * (rimMask * 0.85 + ringBoost * 0.65));
          }
        }
        float totalThermal = clamp(uGlobalHeat + scarGlow * 1.25, 0.0, 1.8);
        if (totalThermal > 0.01) {
          float fissures = sbLavaFissures(dirN);
          float heatMask = clamp(totalThermal * (0.35 + fissures * 0.95), 0.0, 1.5);
          vec3 magmaCold = vec3(0.45, 0.04, 0.0);
          vec3 magmaMid = vec3(1.15, 0.28, 0.02);
          vec3 magmaHot = vec3(2.2, 1.35, 0.55);
          vec3 lavaCol = mix(magmaCold, magmaMid, clamp(heatMask * 1.2, 0.0, 1.0));
          lavaCol = mix(lavaCol, magmaHot, clamp((heatMask - 0.65) * 1.6, 0.0, 1.0));
          totalEmissiveRadiance += lavaCol * smoothstep(0.05, 0.9, heatMask);
        }
        `
      );
  };

  material.customProgramCacheKey = () => 'sb-thermal-magma-v1';
  return uniforms;
}

/**
 * Rayleigh-inspired atmospheric rim scattering halo (lit on star-facing side).
 */
export function createAtmosphereMaterial(colorHex: string, density: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uDensity: { value: density },
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uSunDir;
      uniform float uDensity;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = pow(clamp(1.0 - max(0.0, dot(vViewDir, vWorldNormal)), 0.0, 1.0), 2.8);
        float day = smoothstep(-0.35, 0.65, dot(vWorldNormal, normalize(uSunDir)));
        float alpha = rim * (0.18 + 0.82 * day) * uDensity;
        vec3 warmSunset = mix(vec3(1.0, 0.45, 0.18), uColor, smoothstep(-0.1, 0.4, dot(vWorldNormal, normalize(uSunDir))));
        gl_FragColor = vec4(warmSunset * (1.0 + rim * 0.4), clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Animated solar granulation & limb-darkening shader for stars.
 */
export function createStarMaterial(colors: string[]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColLow: { value: new THREE.Color(colors[0] ?? '#ff6b00') },
      uColMid: { value: new THREE.Color(colors[1] ?? '#ffd166') },
      uColHigh: { value: new THREE.Color(colors[2] ?? '#fff7d6') },
    },
    vertexShader: `
      varying vec3 vLocal;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vLocal = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalV = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColLow;
      uniform vec3 uColMid;
      uniform vec3 uColHigh;
      varying vec3 vLocal;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.1 + vec3(uTime * 0.06);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float gran = fbm(vLocal * 7.5 + vec3(uTime * 0.05, -uTime * 0.04, uTime * 0.03));
        float spots = smoothstep(0.28, 0.55, noise(vLocal * 3.5 - vec3(uTime * 0.02)));
        float intensity = clamp(gran * 0.85 + spots * 0.35, 0.0, 1.0);
        vec3 col = mix(uColLow, uColMid, smoothstep(0.15, 0.6, intensity));
        col = mix(col, uColHigh, smoothstep(0.6, 0.95, intensity));

        // Limb darkening + bright edge chromosphere
        float ndv = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(ndv, 0.45);
        col *= mix(0.65, 1.45, limb);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Swirling Doppler-tinted accretion disk shader for black holes.
 */
export function createAccretionDiskMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocal;
      void main() {
        vUv = uv;
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vLocal;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        float r = length(vLocal.xy);
        float ang = atan(vLocal.y, vLocal.x);
        float swirl = noise(vec2(r * 4.0, ang * 3.0 - uTime * 2.4 + 6.0 / max(r, 0.5)));
        float rings = 0.5 + 0.5 * sin(r * 22.0 - uTime * 3.0 + swirl * 3.0);
        float radialMask = smoothstep(1.3, 1.75, r) * (1.0 - smoothstep(2.6, 4.2, r));
        float intensity = radialMask * (0.45 + 0.55 * rings) * (0.6 + 0.5 * swirl);

        vec3 innerHot = vec3(1.9, 1.45, 0.9);
        vec3 midOrange = vec3(1.3, 0.45, 0.08);
        vec3 outerBlue = vec3(0.35, 0.65, 1.2);
        vec3 col = mix(innerHot, midOrange, smoothstep(1.4, 2.7, r));
        col = mix(col, outerBlue, smoothstep(2.6, 4.0, r) * 0.45);
        gl_FragColor = vec4(col * intensity * 1.4, clamp(intensity * 1.25, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Planetary ring shader with Cassini-style divisions and planet shadow casting.
 */
export function createPlanetaryRingMaterial(
  colorHex: string,
  opacity: number,
  innerRatio: number,
  outerRatio: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uInner: { value: innerRatio },
      uOuter: { value: outerRatio },
      uSunDirLocal: { value: new THREE.Vector3(1, 0.2, 0) },
    },
    vertexShader: `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uInner;
      uniform float uOuter;
      uniform vec3 uSunDirLocal;
      varying vec3 vLocal;

      void main() {
        float r = length(vLocal.xy);
        float t = clamp((r - uInner) / max(uOuter - uInner, 0.01), 0.0, 1.0);

        // Multi-frequency ringlets + Cassini gap around t = 0.62
        float ringlets = 0.65 + 0.35 * sin(t * 95.0) * cos(t * 27.0);
        float cassini = 1.0 - 0.85 * exp(-pow((t - 0.62) / 0.035, 2.0));
        float edgeFade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.9, 1.0, t));
        float alpha = uOpacity * ringlets * cassini * edgeFade;

        // Planet shadow projection onto ring plane (planet sphere radius = 1 in local space)
        vec3 sunDir = normalize(uSunDirLocal);
        float proj = dot(vLocal, sunDir);
        float shadow = 1.0;
        if (proj < 0.0) {
          vec3 perp = vLocal - sunDir * proj;
          float d = length(perp);
          shadow = smoothstep(0.95, 1.05, d);
        }

        vec3 tint = mix(uColor * 0.72, uColor * 1.15, sin(t * 14.0) * 0.5 + 0.5);
        vec3 lit = tint * mix(0.08, 1.0, shadow);
        gl_FragColor = vec4(lit, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
