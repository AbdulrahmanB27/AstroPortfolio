import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { STAR_POS, STAR_R, STAR_SYSTEM_SCALE } from './constants'
import { fx } from './rig'
import { BELL } from './glsl'
import { FLOW_CELLS, starFlow, starNoise } from './starNoise'
import { qa } from '../qa/params'
import { app } from '../state/store'

/**
 * The star, drawn the way the simple view's header draws it (tools/art/hero.mjs): a burnt orange ball, lit
 * from the upper left, crossed by bundles of fine gold lines with dotted lines in the open between them, and
 * a corona that feeds the bloom. The lines are the contours of a field that swirls carry along, and the
 * swirls drift, so the lines flow like slow ink while the whole star turns.
 */
const SURF_VERT = /* glsl */ `
varying vec3 vDir; varying vec3 vWorld; varying vec3 vN;
void main(){
  vDir = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const SURF_FRAG = /* glsl */ `
uniform sampler2D tFlow; uniform float uTime; uniform float uGain; uniform float uLine;
varying vec3 vDir; varying vec3 vWorld; varying vec3 vN;
const float LINES = 96.0;                    // contour levels for each unit of the field
const float BUNDLE = 13.0;                   // levels from one bundle of lines to the next
const float DOTS = 400.0;                    // dots round the star on a dotted line
const float CELLS = ${FLOW_CELLS}.0;                    // noise cells across the flow texture (starNoise.ts)
const float TURN = 0.016;                    // the star's turning, radians a second: once round in six and a half minutes
const vec3 SWEEP = vec3(0.2, 0.96, 0.18);   // the slope runs along the star's axis, a little off it
const vec3 EAST = vec3(0.979, -0.204, 0.0); // two directions across that axis: the angle round it is the place along a line
const vec3 NORTH = vec3(0.037, 0.177, -0.984);
const vec2 LIGHT = vec2(-0.8, 0.6);         // on the screen: the limb is brightest towards the upper left
const float VEIL = 0.07;

float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
// steady values strung along a number line, eased from one to the next
float wave(float x){ float i = floor(x); float f = x - i; return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }

// One swirl. A stream function lies in each of the three planes and the surface is carried along its
// contours: that bends the lines into long folds without squeezing them together or pulling them apart, like
// marbled ink. (A field of hills alone gives rings round every hill: a contour map.) Returns how far the
// surface is carried, and the stream function itself; the three planes are blended, so there is no seam.
vec4 swirl(vec3 p, vec3 w, float count, float seed){
  float s = count / CELLS;
  vec4 x = texture2D(tFlow, p.yz * s + seed);
  vec4 y = texture2D(tFlow, p.zx * s + seed + 0.37);
  vec4 z = texture2D(tFlow, p.xy * s + seed + 0.71);
  return vec4(0.0, x.b, -x.g, x.r) * w.x + vec4(-y.g, 0.0, y.b, y.r) * w.y + vec4(z.b, -z.g, 0.0, z.r) * w.z;
}
// the smooth field, read the same way
float smoothAt(vec3 p, vec3 w, float s){
  return texture2D(tFlow, p.yz * s + 0.13).a * w.x + texture2D(tFlow, p.zx * s + 0.52).a * w.y + texture2D(tFlow, p.xy * s + 0.86).a * w.z;
}
// The lines come in bundles: of every 'size' levels a run is drawn (45% to 80% of them) and the rest is left
// open. 1 on a level that is drawn.
float bundled(float level, float size){
  float q = (level + 0.5) / size;
  float n = floor(q);
  float from = 0.04 + 0.12 * hash(n + size);
  float to = from + mix(0.45, 0.8, hash(n * 1.37 + size + 40.0));
  return step(from, q - n) * step(q - n, to);
}
// the nearest line of a family: every k-th contour, the first of them o levels in
float nearest(float lt, float k, float o){ return floor((lt - o) / k + 0.5) * k + o; }
// The ink this pixel takes from one line, and how heavy that line is. No two lines are alike: each has its
// own weight and sits a little off its even place, as lines drawn by hand do. A line keeps both in whichever
// family draws it; lift (0..1) brightens it once the finer family has gone, its width stays.
vec2 stroke(float lt, float line, float steep, float shown, float lift){
  float away = abs(lt - line - 0.3 * (hash(line * 1.9 + 4.0) - 0.5)) / steep;   // pixels from the line
  float weight = hash(line * 3.7 + 17.0);
  float halfWidth = mix(0.4, 0.95, weight * weight * weight) * uLine;
  float ink = (1.0 - smoothstep(halfWidth - 0.6, halfWidth + 0.6, away)) * mix(0.62 + 0.38 * weight, 1.0, lift) * shown;
  return vec2(ink, weight);
}
// Burnt brown, orange, a saturated yellow, cream only at the very top. The colours keep their blue low even
// at the hottest, so the tone curve leaves them golden rather than white.
vec3 ramp(float t){
  t = clamp(t, 0.0, 1.0) * 5.0;
  vec3 c = mix(vec3(0.085, 0.016, 0.002), vec3(0.3, 0.054, 0.002), clamp(t, 0.0, 1.0));
  c = mix(c, vec3(0.72, 0.135, 0.004), clamp(t - 1.0, 0.0, 1.0));
  c = mix(c, vec3(1.08, 0.25, 0.012), clamp(t - 2.0, 0.0, 1.0));
  c = mix(c, vec3(1.3, 0.5, 0.045), clamp(t - 3.0, 0.0, 1.0));
  return mix(c, vec3(1.5, 0.86, 0.19), clamp(t - 4.0, 0.0, 1.0));
}

void main(){
  float rot = uTime * TURN;
  float cr = cos(rot), sr = sin(rot);
  vec3 d0 = normalize(vDir);
  vec3 d = vec3(cr * d0.x + sr * d0.z, d0.y, -sr * d0.x + cr * d0.z);
  vec3 w = pow(abs(d), vec3(4.0));
  w /= (w.x + w.y + w.z);

  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vN);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float out2 = 1.0 - mu * mu;                // 0 at the middle of the disc .. 1 at its limb

  // A slope from pole to pole, carried along by three swirls, each finer than the last: the recipe of the
  // header's drawing. The contours of a slope run on round the whole ball; the swirls fold them into long
  // bundles with an eddy here and there. Each swirl drifts its own way, so the folds form and pass.
  float t = uTime;
  float grain = length(fwidth(d));           // of the ball's radius, to a pixel
  vec4 wide = swirl(d + t * vec3(0.0036, -0.0013, 0.0025), w, 1.5, 0.0);
  vec3 at = d + wide.xyz * 0.19;
  // A fold has to be some tens of pixels across to hold a few lines. A swirl whose folds would be smaller
  // than that on the screen is eased out, so a far-off star has only the wide folds, drawn clean.
  vec4 mid = swirl(at + t * vec3(-0.0031, 0.0018, 0.0035), w, 3.6, 0.31);
  at += mid.xyz * 0.048 * (1.0 - smoothstep(0.0056, 0.0125, grain));
  vec4 fine = swirl(at + t * vec3(0.0024, 0.0042, -0.0036), w, 8.5, 0.67);
  at += fine.xyz * 0.007 * (1.0 - smoothstep(0.0026, 0.0059, grain));
  float f = dot(at, SWEEP) + 0.2 * (smoothAt(at + t * vec3(0.0014, 0.0, -0.0014), w, 0.65) - 0.5);

  // Where the folds are tighter than the screen can hold (a far-off star, the grazing view at the limb) the
  // field cannot be read from pixel to pixel: no line is drawn there, only the lines' average light.
  float held = 1.0 - smoothstep(0.032, 0.07, length(fwidth(at)));

  // Lines of constant field, a steady width on the screen whatever the slope and however far the star is.
  // Every fourth line and every sixteenth are families of their own: as the star shrinks and the lines would
  // touch, the fine ones are let go and the fourth ones carry on, whole, then the sixteenth ones. Their
  // bundles widen with them, so a far-off star is still a star of bundles.
  float lt = f * LINES;
  vec2 slope = vec2(dFdx(lt), dFdy(lt));
  float steep = max(length(slope), 1e-5);    // contour levels crossed per pixel
  float crowd = steep * uLine;
  float gone1 = smoothstep(0.29, 0.43, crowd);
  float gone4 = smoothstep(0.29, 0.43, crowd / 4.0);
  float gone16 = smoothstep(0.29, 0.43, crowd / 16.0);
  float n1 = nearest(lt, 1.0, 0.5);
  float n4 = nearest(lt, 4.0, 1.5);
  float n16 = nearest(lt, 16.0, 5.5);
  float in1 = bundled(n1 - 0.5, BUNDLE);
  float stray = (1.0 - in1) * step(0.9, hash(n1 * 5.3));                 // a line alone in the open
  float in4 = mix(bundled(n4 - 0.5, BUNDLE), bundled(n4 - 0.5, BUNDLE * 4.0), gone1);
  float in16 = mix(mix(bundled(n16 - 0.5, BUNDLE), bundled(n16 - 0.5, BUNDLE * 4.0), gone1), bundled(n16 - 0.5, BUNDLE * 16.0), gone4);
  // a line across a flat patch would be a blot
  float drawn = held * smoothstep(0.0015, 0.006, steep);
  vec2 l1 = stroke(lt, n1, steep, max(in1, stray * 0.7) * (1.0 - gone1), 0.0);
  vec2 l4 = stroke(lt, n4, steep, in4 * (1.0 - gone4), gone1);
  vec2 l16 = stroke(lt, n16, steep, in16 * (1.0 - gone16), gone4);
  vec2 line = l1.x > l4.x ? l1 : l4;
  line = line.x > l16.x ? line : l16;
  float ink = line.x * drawn;

  // In the open most levels are dotted: dots of uneven size, a little off their places, some missing. A dot's
  // place along its line is the angle round the star's axis, read at the nearest point of the line, so the
  // dot stays round.
  vec2 e = vec2(dot(at, EAST), dot(at, NORTH));
  vec2 round = (e.x * vec2(dFdx(e.y), dFdy(e.y)) - e.y * vec2(dFdx(e.x), dFdy(e.x))) / max(dot(e, e), 1e-5) * (DOTS / 6.2831853);
  float off = (lt - n1) / steep;             // pixels off the line
  float place = atan(e.y, e.x) * (DOTS / 6.2831853) - off * dot(round, slope) / steep + hash(n1 * 2.9);
  float gap = steep / max(abs(round.x * slope.y - round.y * slope.x), 1e-7);   // pixels from one dot to the next
  float which = floor(place);
  float id = mod(which, DOTS) + n1 * 31.0;
  float along = abs(place - which - 0.5 - 0.3 * (hash(id + 0.21) - 0.5)) * gap;
  float size = (0.42 + 0.7 * hash(id + 0.22)) * uLine;
  // they thin out in clouds
  float dotted = (1.0 - in1) * (1.0 - step(0.9, hash(n1 * 5.3))) * step(hash(id + 0.23), 0.3 + 0.62 * smoothstep(-0.22, 0.12, fine.w + 0.5 * mid.w));
  float dotInk = (1.0 - smoothstep(size - 0.6, size + 0.6, length(vec2(off + (hash(id + 0.24) - 0.5) * 1.3 * uLine, along)))) * dotted
               * smoothstep(2.4, 3.6, gap / uLine) * (1.0 - gone1) * drawn;

  // what the lines that were let go would add, seen from too far to tell them apart
  float veil = max(gone1 * clamp(steep * 0.7, 0.0, VEIL), (1.0 - held) * VEIL);

  // The body: burnt orange, mottled, darker away from the light and yellow towards the lit limb. Its tones
  // step at the lines, as in marbling.
  vec3 nv = mat3(viewMatrix) * N;
  float facing = dot(nv.xy / max(length(nv.xy), 1e-4), LIGHT);
  float lit = smoothstep(-0.55, 0.95, facing);            // 1 on the bright limb .. 0 opposite it
  float toLight = smoothstep(0.55, 0.97, facing);
  float side = 0.5 + 0.5 * dot(nv.xy, LIGHT);
  float rim = sqrt(out2);
  float mottle = wide.w * 0.9 + mid.w * 0.6;
  float fineLines = 1.0 - gone1;
  float tier = (wave(floor(lt + 0.5) * 0.23) - 0.5) * fineLines * held;
  float shine = wave(n1 / BUNDLE / 2.2 + 7.0);            // some bundles are brighter than others
  float tone = 0.26 + 0.2 * smoothstep(0.55, 1.0, side) - 0.12 * (1.0 - smoothstep(0.2, 0.6, side)) + (0.32 - 0.16 * side) * mottle;
  tone += 0.2 * pow(rim, 6.0) * (0.3 + 0.7 * lit);
  tone += 0.015 * tier;
  tone += (0.1 * smoothstep(0.8, 0.95, rim) + 0.1 * pow(smoothstep(0.7, 1.0, rim), 2.0)) * toLight;
  tone = min(tone, 0.8);                                   // the body stops at yellow
  tone += 0.03 * in1 * fineLines * drawn;                  // a bundle lightens the ground it crosses
  vec3 col = ramp(tone);
  col = mix(col, ramp(0.72 + 0.1 * rim), veil);
  // The lines are gold, always lighter than the ground they cross, and uneven: a line swells and fades along
  // its length, and some bundles are brighter than others.
  float run = 0.7 + 0.3 * smoothstep(-0.2, 0.2, mid.w - 0.6 * wide.w);
  float mark = max(ink * mix(run, 1.0, gone1), dotInk);
  col = mix(col, ramp(max(0.68 + 0.08 * line.y + 0.16 * shine, tone + 0.2)), mark);
  // the lit limb: a crescent of light that grows to the edge, the lines brightening into it
  float crescent = pow(smoothstep(0.88, 0.985, rim), 2.0) * smoothstep(0.3, 0.9, facing);
  col = mix(col, ramp(1.0) * 1.12, crescent);
  // the limb itself, all the way round: a band of light with a thin hot edge
  float band = smoothstep(0.81, 1.0, out2);
  col = mix(col, ramp(0.86), band * band * (0.25 + 0.4 * lit) * (1.0 - crescent));
  col = mix(col, ramp(1.0), smoothstep(0.962, 0.99, out2) * (0.7 + 0.3 * lit));

  col *= uGain;
  // the very edge melts into the corona
  col = mix(vec3(1.0, 0.5, 0.16) * 1.15, col, smoothstep(0.0, 0.06, mu));
  gl_FragColor = vec4(col, 1.0);
}`

const BILL_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const CORONA_FRAG = /* glsl */ `
${BELL}
uniform sampler2D tNoise; uniform float uTime; uniform float uExtent; uniform float uGain;
varying vec2 vUv;

// an arch of plasma standing on the limb: an ellipse squashed along the limb, of which only the part
// above the surface shows, broken into strands
float prominence(vec2 p, float ang, float rho, float squash, float seed){
  vec2 er = vec2(cos(ang), sin(ang));
  vec2 et = vec2(-er.y, er.x);
  vec2 q = p - er * (1.0 - rho * 0.25);
  vec2 l = vec2(dot(q, et) / squash, dot(q, er));
  float dist = abs(length(l) - rho);
  float along = atan(l.y, l.x);
  float strands = texture2D(tNoise, vec2(along * 0.35 + seed * 0.37, uTime * 0.004 + seed)).g;
  float body = bell(dist / (rho * 0.2)) * (0.3 + 1.0 * strands) + bell(dist / (rho * 0.5)) * 0.22;
  return body * smoothstep(-0.1, 0.35, l.y / rho);
}

void main(){
  vec2 p = vUv * uExtent;                     // in star radii
  float r = length(p);
  if (r > uExtent) discard;
  float a = atan(p.y, p.x) / 6.2831853;       // the texture tiles, so whole turns join without a seam
  float t = uTime;
  float n1 = texture2D(tNoise, vec2(a * 2.0 + 0.11, 0.23 + t * 0.0016)).g;
  float n2 = texture2D(tNoise, vec2(a * 5.0 + 0.47, 0.61 - t * 0.0023)).g;
  float fine = texture2D(tNoise, vec2(a * 14.0, r * 0.06 - t * 0.003)).g;
  float tongues = texture2D(tNoise, vec2(a * 11.0 + 0.3, 0.87 + t * 0.006)).g;
  float reach = 0.4 + 1.2 * n1 * n1 + 0.4 * n2 + 2.2 * pow(tongues, 4.0);
  float x = max(r - 0.985, 0.0);
  float inner = exp(-x * 15.0 / reach);
  float mid = exp(-x * 3.1 / reach) * (0.12 + 0.12 * fine);
  float haze = exp(-x * 0.85) * 0.03;
  vec3 col = vec3(1.0, 0.62, 0.24) * inner * 1.05 + vec3(1.0, 0.45, 0.12) * mid + vec3(0.9, 0.36, 0.09) * haze;
  float loops = prominence(p, 1.12, 0.1, 0.62, 1.0) + prominence(p, 2.3, 0.065, 1.35, 2.0) + prominence(p, 2.86, 0.12, 0.8, 3.0)
              + prominence(p, 0.5, 0.075, 0.55, 4.0) + prominence(p, 3.9, 0.09, 1.2, 5.0) + prominence(p, 5.25, 0.11, 0.7, 6.0);
  col += vec3(1.0, 0.36, 0.1) * loops * 0.5 * smoothstep(0.975, 1.005, r);
  float edge = smoothstep(uExtent, uExtent * 0.72, r);
  gl_FragColor = vec4(col * edge * uGain, 1.0);
}`

export function StarBody() {
  const corona = useRef<THREE.Mesh>(null)
  const root = useRef<THREE.Group>(null)
  const { surfMat, coronaMat } = useMemo(() => {
    const tNoise = { value: starNoise() }
    const surfMat = new THREE.ShaderMaterial({
      vertexShader: SURF_VERT,
      fragmentShader: SURF_FRAG,
      uniforms: { tFlow: { value: starFlow() }, uTime: { value: 0 }, uGain: { value: 1.0 }, uLine: { value: 1.0 } },
    })
    const coronaMat = new THREE.ShaderMaterial({
      vertexShader: BILL_VERT,
      fragmentShader: CORONA_FRAG,
      uniforms: { tNoise, uTime: { value: 0 }, uExtent: { value: 5.2 }, uGain: { value: 1.0 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
    return { surfMat, coronaMat }
  }, [])

  useFrame(({ camera, gl }) => {
    surfMat.uniforms.uTime.value = fx.time
    // a line is about a point and a half wide: more pixels on a dense screen
    surfMat.uniforms.uLine.value = Math.min(2, Math.max(1, gl.getPixelRatio()))
    coronaMat.uniforms.uTime.value = fx.time
    // inside the cockpit the window only shows the zone right at the limb: keep space dark there
    coronaMat.uniforms.uGain.value = app().mode === 'cockpit' ? 0.16 : 1
    if (corona.current) corona.current.quaternion.copy(camera.quaternion)
    if (root.current) root.current.scale.setScalar(1 + (STAR_SYSTEM_SCALE - 1) * fx.system)
  })

  const extent = 5.2
  return (
    <group ref={root} position={STAR_POS}>
      <mesh material={surfMat} renderOrder={-5} visible={!qa.debug.has('nostar')}>
        <sphereGeometry args={[STAR_R, 96, 64]} />
      </mesh>
      <mesh ref={corona} material={coronaMat} renderOrder={-4} visible={!qa.debug.has('nocorona')}>
        <planeGeometry args={[STAR_R * 2 * extent, STAR_R * 2 * extent]} />
      </mesh>
    </group>
  )
}
