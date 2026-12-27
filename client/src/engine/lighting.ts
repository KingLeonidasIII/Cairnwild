import * as THREE from 'three';
import { blockId } from '../../../shared/src/blocks.ts';
import { SEA } from '../../../shared/src/worldgen.ts';
import { ATLAS_COLS, ATLAS_ROWS } from './mesher.ts';

const SHADOW = 2048, AREA = 48, WATER_Y = SEA + 1;

// shared GLSL: noise, the sky (also used for fog and reflections) and tone mapping
const COMMON = `
uniform vec3 uSun, uLightDir, uLightColor, uZenith, uHorizon, uAmbient;
uniform float uTime, uNight;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 sky(vec3 d) {
  vec3 c = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.6, 0.25) * pow(s, 8.0) * 0.35 * (1.0 - uNight);
  c += vec3(12.0, 9.0, 5.0) * smoothstep(0.9993, 0.9996, s);
  c += vec3(1.2, 1.35, 1.6) * smoothstep(0.9994, 0.9996, dot(d, -uSun));
  if (d.y > 0.0) {
    c += uNight * step(0.997, hash(floor(d.xz / (d.y + 0.3) * 180.0))) * 0.6;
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
attribute vec3 color;
varying vec2 vUv;
varying vec3 vLight, vWorld;
void main() {
  vUv = uv;
  vLight = color;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const TERRAIN = `${COMMON}
uniform sampler2D map, uShadowMap, uReflection;
uniform mat4 uShadowMatrix;
uniform vec4 uWater;
uniform vec2 uRes;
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
  if (tex.a < 0.1) discard;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;

  float direct = max(dot(n, uLightDir), 0.0) * smoothstep(0.2, 0.7, vLight.r);
  if (direct > 0.0) direct *= sunlight(n);
  // ambient comes from the sky above and warm bounce from below
  vec3 ambient = uAmbient * mix(vec3(0.75, 0.65, 0.55), vec3(1.0), n.y * 0.5 + 0.5);
  vec3 light = ambient * vLight.r + uLightColor * direct + vec3(1.5, 0.95, 0.5) * vLight.g + 0.015;
  vec3 c = tex.rgb * light;
  float alpha = tex.a;

  bool water = vUv.x > uWater.x && vUv.x < uWater.z && vUv.y > uWater.y && vUv.y < uWater.w;
  if (water && n.y > 0.5) {
    vec2 p = vWorld.xz;
    float t = uTime;
    n = normalize(vec3(
      (vnoise(p * 0.9 + t * 0.6) - 0.5) * 0.16 + (vnoise(p * 2.7 - t) - 0.5) * 0.08, 1.0,
      (vnoise(p * 0.9 - t * 0.5 + 17.0) - 0.5) * 0.16 + (vnoise(p * 2.7 + t + 5.0) - 0.5) * 0.08));
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
    vec2 screen = gl_FragCoord.xy / uRes;
    vec3 mirror = pow(texture2D(uReflection, vec2(screen.x, 1.0 - screen.y) + n.xz * 0.04).rgb, vec3(2.2));
    vec3 deep = vec3(0.015, 0.09, 0.14) * (uAmbient * 2.0 + uLightColor * 0.4);
    c = mix(deep, mirror, clamp(fresnel * 1.5 + 0.1, 0.0, 1.0));
    c += uLightColor * pow(max(dot(reflect(-V, n), uLightDir), 0.0), 250.0) * 6.0 * sunlight(vec3(0, 1, 0));
    alpha = mix(0.6, 0.97, fresnel);
  }
  float fog = smoothstep(uFar * 0.5, uFar, dist);
  c = mix(c, sky(normalize(vec3(-V.x, 0.03, -V.z))), fog);
  gl_FragColor = finish(c, alpha);
}`;

export function createLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene, map: THREE.Texture, far: number) {
  const target = new THREE.WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: new THREE.DepthTexture(SHADOW, SHADOW) });
  const reflection = new THREE.WebGLRenderTarget(512, 512);
  const water = blockId('water'), col = water % ATLAS_COLS, row = Math.floor(water / ATLAS_COLS);
  const color = () => ({ value: new THREE.Color() });
  const uniforms = {
    map: { value: map }, uShadowMap: { value: target.depthTexture }, uReflection: { value: reflection.texture },
    uShadowMatrix: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() },
    uWater: { value: new THREE.Vector4(col / ATLAS_COLS, 1 - (row + 1) / ATLAS_ROWS, (col + 1) / ATLAS_COLS, 1 - row / ATLAS_ROWS) },
    uSun: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3() },
    uLightColor: color(), uZenith: color(), uHorizon: color(), uAmbient: color(),
    uTime: { value: 0 }, uNight: { value: 0 }, uFar: { value: far }, uClipY: { value: -1000 },
  };
  const material = (options: object) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: TERRAIN, ...options });
  const solid = material({});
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

  function render(camera: THREE.PerspectiveCamera, time: number, seconds: number) {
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
    uniforms.uNight.value = 1 - THREE.MathUtils.smoothstep(sun.y, -0.15, 0.1);
    uniforms.uTime.value = seconds;
    camera.layers.enable(1);
    dome.position.copy(camera.position);

    // shadows: look from the sun at the area around the player, snapped to whole blocks
    center.copy(camera.position).round();
    sunCamera.position.copy(uniforms.uLightDir.value).multiplyScalar(160).add(center);
    sunCamera.lookAt(center);
    sunCamera.updateMatrixWorld();
    uniforms.uShadowMatrix.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
    scene.overrideMaterial = caster;
    renderer.setRenderTarget(target);
    renderer.render(scene, sunCamera);
    scene.overrideMaterial = null;

    renderer.getDrawingBufferSize(size);
    uniforms.uRes.value.copy(size);
    if (camera.position.y > WATER_Y) {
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
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
  return { solid, clear, render };
}
