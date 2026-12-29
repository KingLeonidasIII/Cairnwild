import * as THREE from 'three';
import { blockId } from '../../../shared/src/blocks.ts';
import { SEA } from '../../../shared/src/worldgen.ts';
import { ATLAS_COLS, ATLAS_ROWS } from './mesher.ts';

const SHADOW = 2048, AREA = 48, WATER_Y = SEA + 1;

// shared GLSL: noise, the sky (also used for fog and reflections) and tone mapping
export const COMMON = `
uniform vec3 uSun, uLightDir, uLightColor, uZenith, uHorizon, uAmbient;
uniform float uTime, uNight, uUnder;
float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1137, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hash(vec2 p) { return hash3(vec3(p, p.x * 0.37 + 11.0)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// one star at a random spot in a few of the cells of a 3D grid, so no rows appear
float stars(vec3 d, float scale, float rare) {
  vec3 cell = floor(d * scale);
  float r = hash3(cell + 7.0);
  if (r < rare) return 0.0;
  vec3 at = cell + 0.2 + 0.6 * vec3(hash3(cell + 1.3), hash3(cell + 4.7), hash3(cell + 9.1));
  float twinkle = 0.8 + 0.2 * sin(uTime * (1.0 + 3.0 * hash3(cell)) + r * 90.0);
  return smoothstep(0.22, 0.02, length(d * scale - at)) * twinkle * (0.3 + 0.7 * hash3(cell + 2.9));
}
vec3 waterFog() { return vec3(0.02, 0.16, 0.26) * (uAmbient * 1.8 + uLightColor * 0.4 + 0.08); }
vec3 sky(vec3 d) {
  if (uUnder > 0.5 && d.y <= 0.0) return waterFog();
  vec3 c = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.6, 0.25) * pow(s, 8.0) * 0.35 * (1.0 - uNight);
  // sun: a hot core that fades into a flickering corona
  float far = length(d - uSun);
  c += vec3(12.0, 9.5, 6.0) * smoothstep(0.036, 0.022, far);
  c += vec3(2.2, 1.3, 0.5) * exp(-far * 38.0) * (0.85 + 0.3 * vnoise(d.xy * 90.0 + uTime * 0.4));
  // moon: a lit ball with dark patches, craters and a shadowed side
  vec3 m = -uSun;
  vec3 right = normalize(cross(m, vec3(0.0, 0.0, 1.0))), up = cross(right, m);
  vec2 q = vec2(dot(d - m, right), dot(d - m, up)) / 0.035;
  float disc = step(dot(d, m), 0.0) > 0.5 ? 0.0 : smoothstep(1.0, 0.93, length(q));
  if (disc > 0.0) {
    vec3 ball = vec3(q, sqrt(max(1.0 - dot(q, q), 0.0)));
    float shade = smoothstep(-0.15, 0.55, dot(ball, normalize(vec3(0.65, 0.25, 0.7))));
    float seas = smoothstep(0.35, 0.7, vnoise(q * 2.2 + 3.0));
    float craters = vnoise(q * 7.0) * 0.5 + vnoise(q * 15.0) * 0.5;
    vec3 rock = vec3(1.25, 1.3, 1.4) * (1.0 - seas * 0.4) * (0.7 + craters * 0.6);
    c = mix(c, rock * shade + c * 0.4, disc);
  }
  c += vec3(0.25, 0.32, 0.5) * exp(-length(d - m) * 30.0) * uNight;
  if (d.y > 0.0) {
    c += uNight * (stars(d, 90.0, 0.93) + stars(d, 190.0, 0.95) * 0.5) * (1.0 - disc) * smoothstep(0.0, 0.15, d.y);
    vec2 p = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, 0.0);
    float n = vnoise(p) * 0.55 + vnoise(p * 2.3) * 0.3 + vnoise(p * 5.1) * 0.15;
    vec3 cloud = uAmbient * 1.3 + uLightColor * 0.35;
    c = mix(c, cloud, smoothstep(0.45, 0.78, n) * smoothstep(0.0, 0.18, d.y));
  }
  return c;
}
vec4 finish(vec3 c, float a) {
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); // filmic curve
  return vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), a);
}`;

const VERTEX = `
uniform vec4 uWater;
uniform float uTime;
attribute vec3 color;
varying vec2 vUv;
varying vec3 vLight, vWorld;
void main() {
  vUv = uv;
  vLight = color;
  vec4 world = modelMatrix * vec4(position, 1.0);
  // water really rises and falls; it only dips below its block, so no gaps open above the shore
  if (uv.x > uWater.x && uv.x < uWater.z && uv.y > uWater.y && uv.y < uWater.w) {
    float swell = sin(world.x * 1.1 + uTime * 1.6) + sin(world.z * 0.8 - uTime * 1.3) + sin((world.x + world.z) * 2.1 + uTime * 2.4) * 0.5;
    world.y -= (swell + 2.5) * 0.035;
  }
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const TERRAIN = `${COMMON}
uniform sampler2D map, uShadowMap, uReflection, uScene;
uniform float uMirror;
uniform mat4 uShadowMatrix;
uniform vec4 uWater;
uniform vec2 uRes, uTexel;
uniform float uFar, uClipY;
varying vec2 vUv;
varying vec3 vLight, vWorld;

float sunlight(vec3 n) {
  vec4 p = uShadowMatrix * vec4(vWorld + n * 0.09, 1.0);
  vec3 s = p.xyz / p.w * 0.5 + 0.5;
  if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
  float lit = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
    lit += step(s.z - 0.0004, texture2D(uShadowMap, s.xy + vec2(float(i), float(j)) / ${SHADOW}.0).r);
  return lit / 9.0;
}

void main() {
  if (vWorld.y < uClipY) discard;
  vec4 tex = texture2D(map, vUv);
#ifdef SOLID
  if (tex.a < 0.4) discard;
#else
  if (tex.a < 0.1) discard;
#endif
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;

  // relief: treat bright texels as raised, so the sun catches every stone and board
  vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
  vec2 duv1 = dFdx(vUv), duv2 = dFdy(vUv);
  vec3 across = cross(dp2, n), along = cross(n, dp1);
  vec3 T = across * duv1.x + along * duv2.x, B = across * duv1.y + along * duv2.y;
  vec3 weights = vec3(0.3, 0.55, 0.15);
  float gx = dot(texture2D(map, vUv + vec2(uTexel.x, 0.0)).rgb - texture2D(map, vUv - vec2(uTexel.x, 0.0)).rgb, weights);
  float gy = dot(texture2D(map, vUv + vec2(0.0, uTexel.y)).rgb - texture2D(map, vUv - vec2(0.0, uTexel.y)).rgb, weights);
  float bump = tex.a > 0.9 ? 1.1 * (1.0 - smoothstep(12.0, 30.0, dist)) : 0.0;
  vec3 surface = normalize(n - (normalize(T + 1e-6) * gx + normalize(B + 1e-6) * gy) * bump);

  float direct = max(dot(surface, uLightDir), 0.0) * step(0.0, dot(n, uLightDir)) * smoothstep(0.2, 0.7, vLight.r);
  if (direct > 0.0) direct *= sunlight(n);
  // ambient comes from the sky above and warm bounce from below
  vec3 ambient = uAmbient * mix(vec3(0.75, 0.65, 0.55), vec3(1.0), surface.y * 0.5 + 0.5);
  vec3 light = ambient * vLight.r + uLightColor * direct + vec3(1.5, 0.95, 0.5) * vLight.g + 0.015;
  vec3 c = tex.rgb * light;
  float alpha = tex.a;

  bool water = vUv.x > uWater.x && vUv.x < uWater.z && vUv.y > uWater.y && vUv.y < uWater.w;
  float fresnel = 0.0;
  if (water && n.y > 0.5 && uUnder < 0.5) {
    vec2 p = vWorld.xz;
    float t = uTime;
    // slopes of several wave trains running in different directions, plus small chop
    vec2 slope = vec2(0.0);
    slope += vec2(0.89, 0.45) * cos(dot(p, vec2(0.89, 0.45)) * 1.3 + t * 1.7) * 0.11;
    slope += vec2(-0.35, 0.94) * cos(dot(p, vec2(-0.35, 0.94)) * 2.1 + t * 2.2) * 0.08;
    slope += vec2(0.6, -0.8) * cos(dot(p, vec2(0.6, -0.8)) * 3.7 + t * 3.1) * 0.05;
    slope += (vec2(vnoise(p * 2.7 - t), vnoise(p * 2.7 + t + 5.0)) - 0.5) * 0.22;
    n = normalize(vec3(-slope.x, 1.0, -slope.y));
    fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
    vec2 screen = gl_FragCoord.xy / uRes;
    vec2 wobble = clamp(vec2(screen.x, 1.0 - screen.y) + n.xz * 0.11, 0.002, 0.998);
    // the mirrored picture only fits water at sea level; elsewhere reflect the sky itself
    vec3 mirror = uMirror > 0.5 && abs(vWorld.y - ${WATER_Y}.0 + 0.09) < 0.2
      ? pow(texture2D(uReflection, wobble).rgb, vec3(2.2))
      : sky(reflect(-V, n)) * smoothstep(0.1, 0.9, vLight.r);
    vec3 deep = vec3(0.015, 0.09, 0.14) * (uAmbient * 2.0 + uLightColor * 0.4);
    c = mix(deep, mirror, clamp(fresnel * 1.5 + 0.1, 0.0, 1.0));
    c += uLightColor * pow(max(dot(reflect(-V, n), uLightDir), 0.0), 250.0) * 6.0 * sunlight(vec3(0, 1, 0));
    alpha = mix(0.6, 0.97, fresnel);
  }
  if (uUnder > 0.5 && vWorld.y < max(${WATER_Y}.0 + 0.1, cameraPosition.y + 1.5)) {
    // rippling light on surfaces, blue absorption and short visibility
    float ripple = vnoise(vWorld.xz * 1.4 + uTime * 0.7) - vnoise(vWorld.xz * 1.4 - uTime * 0.5 + 9.0);
    c *= 1.0 + pow(max(1.0 - abs(ripple) * 3.0, 0.0), 6.0) * 0.8 * vLight.r;
    c = mix(c * vec3(0.45, 0.8, 1.0), waterFog(), 1.0 - exp(-dist * 0.11));
  } else if (uUnder < 0.5) {
    float fog = smoothstep(uFar * 0.5, uFar, dist);
    c = mix(c, sky(normalize(vec3(-V.x, 0.03, -V.z))), fog);
  }
  gl_FragColor = finish(c, alpha);

  // refraction: what lies beyond the surface is bent by the waves
  vec2 screen = gl_FragCoord.xy / uRes;
  if (water && uUnder > 0.5) {
    vec2 bend = vec2(vnoise(vWorld.xz * 1.3 + uTime) - 0.5, vnoise(vWorld.xz * 1.3 - uTime + 7.0) - 0.5) * 0.09;
    vec3 above = texture2D(uScene, clamp(screen + bend, 0.002, 0.998)).rgb;
    // looking up steeply shows the world above; at a flat angle the surface turns into a mirror
    float opening = smoothstep(0.45, 0.7, abs(V.y) + bend.x);
    vec3 body = finish(waterFog(), 1.0).rgb;
    vec3 seen = mix(body, above * vec3(0.78, 0.94, 1.0), opening);
    gl_FragColor = vec4(mix(seen, body, 1.0 - exp(-dist * 0.03)), 1.0);
  } else if (water && n.y > 0.5) {
    vec2 bend = n.xz * 0.3 / (1.0 + dist * 0.1);
    vec3 behind = texture2D(uScene, clamp(screen + bend, 0.002, 0.998)).rgb * vec3(0.68, 0.86, 0.93);
    float keep = clamp(fresnel * 1.2 + 0.18 + smoothstep(uFar * 0.5, uFar, dist), 0.0, 1.0);
    gl_FragColor = vec4(mix(behind, gl_FragColor.rgb, keep), 1.0);
  }
#ifdef SOLID
  // anything below 1 here would let the white web page shine through leaves and grass
  gl_FragColor.a = 1.0;
#endif
}`;

export function createLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene, map: THREE.Texture, far: number) {
  const target = new THREE.WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: new THREE.DepthTexture(SHADOW, SHADOW) });
  const reflection = new THREE.WebGLRenderTarget(512, 512);
  const water = blockId('water'), col = water % ATLAS_COLS, row = Math.floor(water / ATLAS_COLS);
  // smaller copies stop far blocks from shimmering; tiles are a power of two, so they never bleed
  map.generateMipmaps = true;
  map.minFilter = THREE.NearestMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const image = map.image as { width: number; height: number };
  const color = () => ({ value: new THREE.Color() });
  const uniforms = {
    map: { value: map }, uShadowMap: { value: target.depthTexture }, uReflection: { value: reflection.texture },
    uShadowMatrix: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2(1 / image.width, 1 / image.height) },
    uWater: { value: new THREE.Vector4(col / ATLAS_COLS, 1 - (row + 1) / ATLAS_ROWS, (col + 1) / ATLAS_COLS, 1 - row / ATLAS_ROWS) },
    uSun: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() },
    uLightColor: color(), uZenith: color(), uHorizon: color(), uAmbient: color(),
    uTime: { value: 0 }, uMirror: { value: 0 }, uScene: { value: null as unknown as THREE.Texture }, uUnder: { value: 0 }, uNight: { value: 0 }, uFar: { value: far }, uClipY: { value: -1000 },
  };
  const material = (options: object) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: TERRAIN, ...options });
  const solid = material({ defines: { SOLID: 1 } });
  const clear = material({ transparent: true, depthWrite: false });
  const caster = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, side: THREE.DoubleSide,
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(1.0); }' });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, side: THREE.BackSide, depthWrite: false,
    fragmentShader: `${COMMON} varying vec3 vWorld; void main() { gl_FragColor = finish(sky(normalize(vWorld - cameraPosition)), 1.0); }`,
  }));
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);
  scene.fog = null;
  scene.background = null; // the dome is the sky, and a background would wipe the second pass
  let grab: THREE.FramebufferTexture | undefined;

  // layers: 0 everything, 1 glass and water, 2 shadow casters
  const sunCamera = new THREE.OrthographicCamera(-AREA, AREA, AREA, -AREA, 1, 320);
  sunCamera.layers.set(2);
  const mirror = new THREE.PerspectiveCamera();
  mirror.rotation.order = 'YXZ';
  const center = new THREE.Vector3(), size = new THREE.Vector2();

  const blend = (out: THREE.Color, night: string, dusk: string, noon: string, height: number) => {
    const day = THREE.MathUtils.smoothstep(height, 0.05, 0.5);
    out.set(night).lerp(new THREE.Color(dusk), THREE.MathUtils.smoothstep(height, -0.2, 0.05)).lerp(new THREE.Color(noon), day);
  };

  const tint = new THREE.Color('#b9d3ea'), goal = new THREE.Color();
  let haze = 0;
  // shadows only need redrawing when something they depend on changes
  let version = 0, drawnShadow = '', frames = 0;
  // resolution follows the frame rate
  const sharpest = renderer.getPixelRatio();
  let ratio = sharpest, average = 16, previous = 0, adjusted = 0;
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4();
  function adapt(seconds: number) {
    average += (Math.min(100, (seconds - previous) * 1000) - average) * 0.05;
    previous = seconds;
    const since = seconds - adjusted;
    const next = since > 3 && average > 24 ? Math.max(0.85, ratio - 0.15) : since > 15 && average < 17.5 ? Math.min(sharpest, ratio + 0.15) : ratio;
    if (next !== ratio) { renderer.setPixelRatio((ratio = next)); adjusted = seconds; }
  }
  /** Is any water or glass on screen? Without it, two expensive steps are skipped. */
  function glassInView(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return scene.children.some((c) => {
      const glassy = (c as THREE.Group).isGroup ? (c.children[1] as THREE.Mesh | undefined) : undefined;
      return !!glassy?.geometry?.index?.count && frustum.intersectsObject(glassy);
    });
  }
  function render(camera: THREE.PerspectiveCamera, time: number, seconds: number, under: boolean, mood: [string, number]) {
    // ease toward the biome's mood, so crossing a border is never a jump
    tint.lerp(goal.set(mood[0]), 0.015);
    haze += (mood[1] - haze) * 0.015;
    uniforms.uFar.value = far * (1 - haze);
    uniforms.uUnder.value = under ? 1 : 0;
    const angle = time * Math.PI * 2;
    const sun = uniforms.uSun.value.set(Math.cos(angle), Math.sin(angle), 0.35).normalize();
    const night = sun.y < 0;
    uniforms.uLightDir.value.copy(sun).multiplyScalar(night ? -1 : 1);
    const strength = THREE.MathUtils.smoothstep(Math.abs(sun.y), 0, 0.18);
    blend(uniforms.uLightColor.value, '#6f8fd0', '#ff9a4a', '#fff0d6', sun.y);
    uniforms.uLightColor.value.multiplyScalar(strength * (night ? 0.35 : 2.2));
    blend(uniforms.uZenith.value, '#050a18', '#3b5f96', '#4f8fd8', sun.y);
    blend(uniforms.uHorizon.value, '#0d1830', '#e79a6b', '#b9d3ea', sun.y);
    blend(uniforms.uAmbient.value, '#1a2744', '#6a6a88', '#9db6d8', sun.y);
    const shade = tint.clone().multiplyScalar(uniforms.uHorizon.value.g * 1.2);
    uniforms.uHorizon.value.lerp(shade, 0.6);
    uniforms.uZenith.value.lerp(shade, haze * 0.7);
    uniforms.uAmbient.value.lerp(shade, 0.2);
    uniforms.uNight.value = 1 - THREE.MathUtils.smoothstep(sun.y, -0.15, 0.1);
    uniforms.uTime.value = seconds;
    camera.layers.enable(1);
    dome.position.copy(camera.position);

    // shadows: look from the sun at the area around the player, snapped to whole blocks
    adapt(seconds);
    const wet = under || glassInView(camera);
    center.copy(camera.position).divideScalar(4).round().multiplyScalar(4);
    sunCamera.position.copy(uniforms.uLightDir.value).multiplyScalar(160).add(center);
    sunCamera.lookAt(center);
    sunCamera.updateMatrixWorld();
    uniforms.uShadowMatrix.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
    const state = `${center.x},${center.y},${center.z},${Math.floor(time * 3000)},${version},${Math.floor(++frames / 30)}`;
    if (state !== drawnShadow) {
      drawnShadow = state;
      scene.overrideMaterial = caster;
      renderer.setRenderTarget(target);
      renderer.render(scene, sunCamera);
      scene.overrideMaterial = null;
    }

    renderer.getDrawingBufferSize(size);
    uniforms.uRes.value.copy(size);
    if (wet && camera.position.y > WATER_Y && !under) {
      const w = Math.floor(size.x / 2), h = Math.floor(size.y / 2);
      if (reflection.width !== w || reflection.height !== h) reflection.setSize(w, h);
      mirror.position.set(camera.position.x, 2 * WATER_Y - camera.position.y, camera.position.z);
      mirror.rotation.set(-camera.rotation.x, camera.rotation.y, 0);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      dome.position.copy(mirror.position);
      uniforms.uClipY.value = WATER_Y - 0.05;
      // a texture cannot be sampled while it is being drawn into
      const image = uniforms.uReflection.value;
      uniforms.uReflection.value = null as unknown as THREE.Texture;
      renderer.setRenderTarget(reflection);
      renderer.render(scene, mirror);
      uniforms.uReflection.value = image;
      uniforms.uClipY.value = -1000;
      dome.position.copy(camera.position);
    }
    uniforms.uMirror.value = !under && camera.position.y > WATER_Y ? 1 : 0;
    renderer.setRenderTarget(null);
    // first everything solid, then keep a copy of it for the water to bend
    camera.layers.set(0);
    renderer.render(scene, camera);
    if (!grab || grab.image.width !== size.x || grab.image.height !== size.y) {
      grab?.dispose();
      grab = new THREE.FramebufferTexture(size.x, size.y);
      uniforms.uScene.value = grab;
    }
    if (wet) renderer.copyFramebufferToTexture(grab);
    camera.layers.set(1);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.enableAll();
  }
  return { solid, clear, render, uniforms, invalidate: () => { version++; } };
}
