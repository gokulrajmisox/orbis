/**
 * Pure black luxury studio shaders (#050505).
 * 100% stationary studio chamber & sculpted satin-obsidian floor.
 * Zero moving waves, zero pointer-shifting backdrop, zero particles.
 */

export const blackStudioBackdropVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const blackStudioBackdropFragment = /* glsl */ `
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv = vUv;

    vec3 pureBlack    = vec3(0.0196, 0.0196, 0.0196); // #050505
    vec3 charcoalPool = vec3(0.0560, 0.0550, 0.0540); // stationary studio softbox falloff

    vec2 center = vec2(0.52, 0.52);
    float dist = length((uv - center) * vec2(1.0, 1.15));
    float spot = exp(-dist * dist * 4.4);

    vec3 col = mix(pureBlack, charcoalPool, spot);

    // Static screen-space dither to prevent 8-bit dark gradient banding
    float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0 * 1.8;
    col += dither;

    gl_FragColor = vec4(col, 1.0);
  }
`

export const blackStudioFloorVertex = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vWaveSlope;

  void main() {
    vec3 pos = position;
    // Stationary sculpted satin-obsidian studio sweep
    float w1 = sin(pos.x * 0.65) * cos(pos.y * 0.52);
    float w2 = sin(pos.x * 1.25 - pos.y * 0.85) * 0.45;
    float h = (w1 + w2) * 0.09;
    pos.z += h;

    vWaveSlope = cos(pos.x * 0.65) * 0.5 + 0.5;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

export const blackStudioFloorFragment = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vWaveSlope;

  void main() {
    vec2 xz = vWorldPos.xz;
    float d = length(xz);

    vec3 pureBlack     = vec3(0.0196, 0.0196, 0.0196);
    vec3 silverSheen   = vec3(0.0820, 0.0840, 0.0900);
    vec3 warmGoldSheen = vec3(0.1050, 0.0860, 0.0560);

    float ridge = pow(clamp(vWaveSlope, 0.0, 1.0), 3.6);
    float pool = exp(-d * d * 0.16);
    float fade = smoothstep(11.5, 1.4, d);
    float goldBias = smoothstep(-0.8, 1.8, xz.x);

    vec3 sheen = mix(silverSheen, warmGoldSheen, goldBias * 0.65);
    vec3 col = mix(pureBlack, sheen, ridge * pool * 0.72);
    gl_FragColor = vec4(col, fade * 0.96);
  }
`
