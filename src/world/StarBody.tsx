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
 * The star, after the owner's concept: a burnt orange ball, lit from the upper left, covered in fine gold
 * lines. The lines are the contours of a land of hills and hollows, as on a map: they close in rings, one
 * inside the next, and no line ever meets another. It is layered as depth seen through: every fourth
 * contour, the index line of a map, is gold and sharp, as if drawn on a top pane of clear glass; the contours
 * between lie on panes under it, finer, softer and dimmer; and the ground goes down into the dark in the
 * hollows. A corona feeds the bloom. Swirls carry the land along and drift, so the contours flow like slow
 * ink. The star itself does not turn. Far off it is the same land drawn with less: the top pane's lines alone.
 */
const SURF_VERT = /* glsl */ `
varying vec3 vDir; varying vec3 vWorld; varying vec3 vN; varying float vRadius;
void main(){
  vDir = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vRadius = length(mat3(modelMatrix) * position);
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const SURF_FRAG = /* glsl */ `
uniform sampler2D tFlow; uniform float uTime; uniform float uGain; uniform float uLine; uniform float uPixel; uniform float uPlain;
varying vec3 vDir; varying vec3 vWorld; varying vec3 vN; varying float vRadius;
const float LINES = 36.0;                   // contour lines for each unit of the land's height
const float LAND = 2.8;                     // hills of the land to the ball's radius
const float WIDE = 0.8;                     // how far the wide swirl carries the land, and the finer one
const float FINE = 0.6;
const float CELLS = ${FLOW_CELLS}.0;                    // noise cells across the flow texture (starNoise.ts)
const float LOW = -0.42;                    // the land's heights, the deepest hollows to the highest ground
const float HIGH = 0.42;
const vec2 LIGHT = vec2(-0.8, 0.6);         // on the screen: the limb is brightest towards the upper left
const float VEIL = 0.07;

float hash(float n){ return fract(sin(n * 12.9898) * 43758.5453); }

// One swirl, 'count' of its cells to the ball's radius. A stream function lies in each of the three planes and
// the surface is carried along its contours: that draws the land out and folds it without squeezing it, like
// marbled ink. Where the flow carries a point is worked out once, in the texture, so one lookup takes the
// surface the whole way round a fold. Returns how far the surface is carried, and the stream function
// itself; the three planes are blended, so there is no seam. 'field' is the texture's smooth field, read
// from the same three places.
vec4 swirl(vec3 p, vec3 w, float count, float seed, out float field){
  float s = count / CELLS;
  vec4 x = texture2D(tFlow, p.yz * s + seed);
  vec4 y = texture2D(tFlow, p.zx * s + seed + 0.37);
  vec4 z = texture2D(tFlow, p.xy * s + seed + 0.71);
  field = x.a * w.x + y.a * w.y + z.a * w.z;
  vec4 carried = vec4(0.0, x.b, -x.g, x.r) * w.x + vec4(-y.g, 0.0, y.b, y.r) * w.y + vec4(z.b, -z.g, 0.0, z.r) * w.z;
  return vec4(carried.xyz / count, carried.w);
}
// The land's height at a point: hills and hollows of one size with gentler ground under them.
float land(vec3 p, vec3 w){
  float s = LAND / CELLS;
  vec4 v = texture2D(tFlow, p.yz * s + 0.13) * w.x + texture2D(tFlow, p.zx * s + 0.52) * w.y + texture2D(tFlow, p.xy * s + 0.86) * w.z;
  return v.r + 0.7 * (v.a - 0.5);
}
// the nearest line of a family: every k-th contour, the first of them o levels in
float nearest(float lt, float k, float o){ return floor((lt - o) / k + 0.5) * k + o; }
// The contours are drawn as if on three panes of clear glass, one over the other. Every fourth contour, the
// index line of a map, is on the top pane; the one halfway between two of those is on the middle pane; the
// two left are on the deepest. So everywhere on the star dimmer lines lie between the bright ones, and
// none crosses another. How deep a contour lies: 0, a half or 1.
float paneOf(float line){
  float k = floor(mod(line - 1.5, 4.0) + 0.5);            // 0 or 4 on an index line, 2 halfway between two
  return mod(k, 2.0) > 0.5 ? 1.0 : (abs(k - 2.0) < 0.5 ? 0.5 : 0.0);
}
// The ink this pixel takes from one contour, that contour's own weight, and how deep it lies. A line on the
// top pane is heavy and sharp; a deeper one is finer and out of focus. lift (0..1) is how far the finer
// family has gone: the line is then drawn a little finer and fainter.
vec3 stroke(float lt, float line, float steep, float shown, float lift){
  float deep = paneOf(line);
  float away = abs(lt - line) / steep;                    // pixels from the line
  float weight = hash(line * 3.7 + 17.0);
  float halfWidth = mix(0.6, 0.46, deep) * (0.85 + 0.3 * weight) * uLine * (1.0 - 0.12 * lift);
  float core = 1.0 - smoothstep(halfWidth - 0.55 - 0.5 * deep * uLine, halfWidth + 0.55 + 3.8 * deep * uLine, away);
  return vec3(core * mix(1.0, 0.9, lift) * shown, weight, deep);
}
// Burnt brown, orange, a saturated yellow, cream only at the very top. The colours keep their blue low even
// at the hottest, so the tone curve leaves them golden rather than white.
vec3 ramp(float t){
  t = clamp(t, 0.0, 1.0) * 5.0;
  vec3 c = mix(vec3(0.08, 0.025, 0.005), vec3(0.29, 0.071, 0.005), clamp(t, 0.0, 1.0));
  c = mix(c, vec3(0.72, 0.135, 0.004), clamp(t - 1.0, 0.0, 1.0));
  c = mix(c, vec3(1.08, 0.25, 0.012), clamp(t - 2.0, 0.0, 1.0));
  c = mix(c, vec3(1.32, 0.5, 0.035), clamp(t - 3.0, 0.0, 1.0));
  return mix(c, vec3(1.55, 0.85, 0.12), clamp(t - 4.0, 0.0, 1.0));
}

void main(){
  vec3 d = normalize(vDir);
  // Each of the three planes has its say by how squarely it faces the point. (A sharper change from plane to
  // plane bends the surface once more where they change over, and the lines crossing there come out as a
  // flight of stairs.)
  vec3 w = d * d;

  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vN);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float out2 = 1.0 - mu * mu;                // 0 at the middle of the disc .. 1 at its limb

  float t = uTime;
  // How much of the ball's radius a pixel covers here, worked out from the camera. (Read from the pixels
  // around, it steps at every facet of the ball, and whatever tone leans on it shows the facets.)
  float grain = length(cameraPosition - vWorld) * uPixel / vRadius * sqrt(1.0 + 1.0 / max(mu * mu, 0.01));
  // The surface is carried along by two swirls, a wide one and a finer one. The star does not turn: each
  // swirl drifts its own way, so the land they carry is drawn out, folded and let go, and its lines flow.
  // The finer swirl's folds would be too small on a far-off star to hold a line, so there it is eased out.
  // (By the pixels the star's radius covers: a larger or denser screen keeps it on a smaller star.)
  float unused;
  float broad;
  vec4 wide = swirl(d + t * vec3(0.0025, -0.0009, 0.0018), w, 1.8, 0.0, broad);
  vec3 base = d + wide.xyz * WIDE;
  float close = 1.0 - smoothstep(0.0056, 0.0105, grain);
  vec4 mid = swirl(base + t * vec3(-0.0017, 0.001, 0.0019), w, 3.4, 0.31, unused);
  vec3 at = base + mid.xyz * (FINE * close);
  // The land, read where the surface has been carried to, on wide rises and basins that stay where they are.
  // The star's lines are its contours: rings round every hill and hollow, one inside the next, and no line
  // ever meets another.
  vec3 creep = t * vec3(0.0009, 0.0006, -0.0011);
  float rise = 0.6 * (broad - 0.5);
  float f = land(at + creep, w) + rise;

  // Where the folds are tighter than the screen can hold (a far-off star, the grazing view at the limb) the
  // field cannot be read from pixel to pixel: no line is drawn there, only the lines' average light.
  float held = 1.0 - smoothstep(0.07, 0.16, length(fwidth(at)));

  // Contours, a steady width on the screen whatever the slope and however far the star is. Where they would
  // touch (a steep slope) every second one is let go, then every second of those, down to every second index
  // line. A far-off star is drawn with less: there the contours are let go by the star's size on the screen,
  // sooner than they would touch, and evenly, so a line is whole or not there.
  float lt = f * LINES;
  float steep = max(length(vec2(dFdx(lt), dFdy(lt))), 1e-5);    // contours crossed per pixel
  // the contours to a pixel on a middling slope (measured), and that for a far-off star as if they ran three and a half times as close
  float reach = 1.07 * LINES * grain * uLine;
  float crowd = max(steep * uLine, reach * (3.6 - 2.6 * close));
  float gone1 = smoothstep(0.29, 0.43, crowd);
  float gone2 = smoothstep(0.29, 0.43, crowd / 2.0);
  float gone4 = smoothstep(0.29, 0.43, crowd / 4.0);
  // the last lines stay until they would touch: the smallest star still has a few
  float gone8 = smoothstep(0.3, 0.7, max(steep * uLine, reach) / 8.0);
  float n1 = nearest(lt, 1.0, 0.5);
  // A line across a flat top would be a blot (flat for the star's size: a far-off star's slopes are all steep
  // to the pixel). A far-off star lets its lines fade sooner: a ring a few pixels across is a stray mark there.
  float drawn = held * smoothstep(mix(0.1, 0.03, close), mix(0.3, 0.18, close), steep * uLine / reach);
  vec3 line = stroke(lt, n1, steep, 1.0 - gone1, 0.0);
  // The thinned families are worked out only where the finer one is going: elsewhere they would draw the
  // lines already drawn, at the same cost again.
  if (gone1 > 0.0) {
    vec3 l2 = stroke(lt, nearest(lt, 2.0, 1.5), steep, 1.0 - gone2, gone1);
    if (l2.x >= line.x) line = l2;
    if (gone2 > 0.0) {
      vec3 l4 = stroke(lt, nearest(lt, 4.0, 1.5), steep, 1.0 - gone4, gone2);
      if (l4.x >= line.x) line = l4;
      if (gone4 > 0.0) {
        vec3 l8 = stroke(lt, nearest(lt, 8.0, 1.5), steep, 1.0 - gone8, gone4);
        if (l8.x >= line.x) line = l8;
      }
    }
  }
  // In the system view the star is plain, by the owner's word: its lines fade out as the system fades in,
  // and the ground's light and dark even out with them.
  float lined = 1.0 - uPlain;
  float ink = line.x * drawn * lined;

  // where the folds are too tight to draw, what their lines would add
  float veil = (1.0 - held) * VEIL;

  // The ground is the deep of the ball, seen through every pane: a burnt orange, hot towards the light. It
  // is lightest under the high ground and goes down into the dark in the hollows, with no step anywhere,
  // and the top pane's lines light it a little way to either side.
  vec3 nv = mat3(viewMatrix) * N;
  float facing = dot(nv.xy / max(length(nv.xy), 1e-4), LIGHT);
  float towards = smoothstep(-0.55, 0.95, facing);        // 1 on the bright limb .. 0 opposite it
  float side = 0.5 + 0.5 * dot(nv.xy, LIGHT);
  float rim = sqrt(out2);
  float height = smoothstep(LOW - 0.12, HIGH + 0.12, f);  // 0 in the deepest hollow .. 1 on the highest ground
  float ground = 0.106 + 0.215 * pow(smoothstep(0.5, 0.95, side), 1.4);
  float tone = ground * mix(0.62, 1.3, mix(0.5, height, held * lined));
  // the lines' own light on the ground beside them, and what the lines let go would have added
  float halo = (1.0 - smoothstep(0.0, 4.5 * uLine, abs(lt - nearest(lt, 4.0, 1.5)) / steep)) * (1.0 - gone4) * drawn * lined;
  // (what the lines let go would have added is added evenly)
  tone += ground * (0.15 * halo + 0.1 * max(gone1, uPlain) * held);
  tone += 0.1 * pow(rim, 6.0) * (0.3 + 0.7 * towards);
  // The lit limb. The light comes over the upper left edge: a crescent of white heat, widest towards the
  // light and gone a sixth of the way round on either side, yellow inside it, fading a long way into the
  // orange. (How far a point lies outside a circle the size of the disc, set a little away from the light.)
  // The lines run on through it.
  vec2 onDisc = nv.xy / max(length(nv.xy), 1e-4) * rim;
  float nearLight = length(onDisc + LIGHT * 0.2);
  float hot = smoothstep(1.11, 1.19, nearLight);
  tone += 0.36 * pow(smoothstep(0.78, 1.12, nearLight), 1.3) + 0.4 * hot;
  tone = clamp(tone, 0.05, 0.64 + 0.36 * smoothstep(1.02, 1.12, nearLight));   // the body stops at a hot orange, all but the lit limb

  vec3 col = ramp(tone) * (1.0 + 0.35 * hot);            // the crescent is hotter than the colours go
  col = mix(col, ramp(0.72 + 0.1 * rim), veil);
  // edge-on at the limb the lines would run together, so most of their ink goes there; not on the lit side,
  // where they run on into the light
  float edgeOn = 1.0 - 0.6 * smoothstep(0.95, 0.995, rim) * (1.0 - smoothstep(1.02, 1.1, nearLight));
  // The top pane's lines are gold; the middle pane's a hot orange; the deepest pane's a dim one, half lost
  // in the ground. Every line is lighter than the ground it crosses, and all of them are dimmer down in the
  // hollows. A line swells and fades a little along its length.
  float swell = 0.75 + 0.25 * smoothstep(-0.2, 0.2, mid.w - 0.6 * wide.w);
  float lower = min(2.0 * line.z, 1.0);                   // 0 on the top pane, 1 on the two under it
  float lowest = max(2.0 * line.z - 1.0, 0.0);
  float mark = 0.9 * ink * mix(swell, 1.0, gone1) * edgeOn * mix(mix(1.0, 0.7, lower), 0.46, lowest) * (0.72 + 0.28 * height);
  float lineTone = mix(mix(max(0.68 + 0.08 * line.y, tone + 0.27), max(0.41, tone + 0.1), lower), max(0.3, tone + 0.05), lowest);
  // on the hot limb the ground is as light as the colours go: there the lines burn brighter than that
  vec3 gold = ramp(lineTone) * (1.0 + 1.2 * max(lineTone - 1.0, 0.0));
  col = mix(col, gold, mark);
  // the limb itself, all the way round: a narrow glow with a thin hot edge
  float band = smoothstep(0.9, 1.0, out2);
  col = mix(col, ramp(0.62), band * band * (0.08 + 0.22 * towards));
  col = mix(col, ramp(0.82 + 0.18 * towards), smoothstep(0.962, 0.99, out2) * (0.7 + 0.3 * towards));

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
      uniforms: { tFlow: { value: starFlow() }, uTime: { value: 0 }, uGain: { value: 1.0 }, uLine: { value: 1.0 }, uPixel: { value: 0.001 }, uPlain: { value: 0 } },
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

  useFrame(({ camera, gl, size }) => {
    surfMat.uniforms.uTime.value = fx.time
    surfMat.uniforms.uPlain.value = fx.system
    // a line is about a pixel wide, and on a dense screen a little more: finer there than a point
    surfMat.uniforms.uLine.value = Math.min(2, Math.max(1, 0.8 * gl.getPixelRatio()))
    // the angle one pixel of the picture covers
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50
    surfMat.uniforms.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)) / (size.height * gl.getPixelRatio())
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
