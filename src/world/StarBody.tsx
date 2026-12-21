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
 * The star, after the owner's concept: a burnt orange ball, lit from the upper left, covered in fine
 * lines. The lines are the contours of a land of hills and hollows, as on a map: they close in rings, one
 * inside the next, and no line ever meets another. It is layered as depth seen through: the contours lie on
 * four panes of clear glass. The top pane holds few lines, thin and sharp; each pane under it holds more,
 * dimmer and further out of focus; and under them all the deep of the ball glows in soft patches of its own
 * that the lines pass over. The lines are undertones, by the owner's word: each is the ground it crosses made
 * a little lighter, not a colour of its own. A corona feeds the bloom. The star moves like plasma, slowly:
 * its land is two lands laid together, one rising and one sinking, so its rings swell, join and part as the
 * blobs of a lava lamp do, and the glow under them rises and sinks the same way. It does not turn. In the
 * system view it has no lines: they and the glow fade out as the system fades in, and what is left is a
 * faint marbling, the ground a little lighter on the land's hills and a little darker in its hollows.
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
const float LINES = 34.0;                   // contour lines for each unit of the land's height
const float BUNDLE = 0.66;                  // the share of the ground from one top-pane line to the next that its bundle takes
const float GATHER = 0.75;                  // how far the contours are gathered into bundles: 0 is evenly spread
const float LAND = 2.8;                     // hills of the land to the ball's radius
const float WIDE = 0.8;                     // how far the wide swirl carries the land, and the finer one
const float FINE = 0.6;
const float DEEP = 3.9;                     // patches of the glow under the panes to the ball's radius
const float MARBLE = 0.3;                  // in the system view, how far the ground's tone follows the land's height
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
// A land's height at a point: hills and hollows of one size, 'count' of them to the ball's radius, with
// gentler ground under them. 'seed' is where in the texture its three planes are read.
float land(vec3 p, vec3 w, float count, vec3 seed){
  float s = count / CELLS;
  vec4 v = texture2D(tFlow, p.yz * s + seed.x) * w.x + texture2D(tFlow, p.zx * s + seed.y) * w.y + texture2D(tFlow, p.xy * s + seed.z) * w.z;
  return v.r + 0.7 * (v.a - 0.5);
}
// The glow in the deep of the ball, under every pane: soft light and dark of its own, which the land above
// knows nothing of. The lines pass over it, and that is what shows them to be on glass.
float glowUnder(vec3 p, vec3 w, float count, vec3 seed){
  float s = count / CELLS;
  return texture2D(tFlow, p.yz * s + seed.x).a * w.x + texture2D(tFlow, p.zx * s + seed.y).a * w.y + texture2D(tFlow, p.xy * s + seed.z).a * w.z;
}
// the nearest line of a family: every k-th contour, the first of them o levels in
float nearest(float lt, float k, float o){ return floor((lt - o) / k + 0.5) * k + o; }
// The contours are drawn as if on four panes of clear glass, one over the other. Every eighth contour is on
// the top pane; the one halfway between two of those on the second; the ones halfway between those on the
// third; and every other contour, half of them all, on the deepest. So the bright lines are few, more and
// dimmer lines lie between them the deeper one looks, and none crosses another.
// The ink this pixel takes from the nearest line of one pane (0 is the top), and that line's own weight. The
// pane's lines are every 'period'-th contour, the first of them 'first' levels in. A line on the top pane is
// thin and sharp; each pane down is further out of focus, though never so far that its light would reach the
// next line of its own pane. lift (0..1) is how far the finer pane has gone: the line is then drawn a little
// finer and fainter.
vec2 stroke(float lt, float pane, float period, float first, float steep, float shown, float lift){
  float line = nearest(lt, period, first);
  float away = abs(lt - line) / steep;                    // pixels from the line
  float weight = hash(line * 3.7 + 17.0);
  float halfWidth = (pane < 0.5 ? 0.425 : 0.5 - 0.04 * pane) * (0.85 + 0.3 * weight) * uLine * (1.0 - 0.12 * lift);
  float blur = min(0.54 * pane * sqrt(pane) * uLine, max(0.5 * period / steep - 0.9 * uLine, 0.0));
  float core = 1.0 - smoothstep(halfWidth - 0.5 - 0.15 * blur, halfWidth + 0.5 + blur, away);
  return vec2(core * mix(1.0, 0.9, lift) * shown, weight);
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
// One pane's lines laid over what is under them. The lines are undertones: a line is the ground it crosses
// made 'lighter' by a step of tone, laid on thinly ('ink'), so it has no colour of its own and is as faint on
// the dark side of the ball as on the light. The top pane's step is the largest and its lines the sharpest;
// each pane down is a smaller step, and the deeper a line lies the more it is lit by the glow round it: it
// fades where that is dark and down in the hollows.
vec3 laid(vec3 col, vec2 line, float pane, float lighter, float ink, float tone, float shown, float under, float pit){
  float sunk = mix(1.0, mix(0.6, 1.0, under) * (1.0 - 0.4 * pit), pane / 3.0);
  float lineTone = tone + lighter * (0.92 + 0.16 * line.y);
  // on the hot limb the ground is as light as the colours go: there the lines burn brighter than that
  return mix(col, ramp(lineTone) * (1.0 + 1.2 * max(lineTone - 1.0, 0.0)), ink * line.x * shown * sunk);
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
  // swirl drifts its own way, slowly, and carries the land a little further and a little less far in turn
  // (the two never in step), so the folds draw out and ease back as a blob of a lava lamp stretches.
  // The finer swirl's folds would be too small on a far-off star to hold a line, so there it is eased out.
  // (By the pixels the star's radius covers: a larger or denser screen keeps it on a smaller star.)
  float unused;
  float broad;
  vec4 wide = swirl(d + t * vec3(0.0011, -0.0004, 0.0008), w, 1.8, 0.0, broad);
  vec3 base = d + wide.xyz * WIDE * (1.0 + 0.2 * sin(t * 0.11));
  float close = 1.0 - smoothstep(0.0056, 0.0105, grain);
  vec4 mid = swirl(base + t * vec3(-0.0008, 0.00045, 0.00085), w, 3.4, 0.31, unused);
  vec3 at = base + mid.xyz * (FINE * close) * (1.0 + 0.2 * sin(t * 0.173 + 2.0));
  // The land, read where the surface has been carried to, on wide rises and basins that stay where they are.
  // The star's lines are its contours: rings round every hill and hollow, one inside the next, and no line
  // ever meets another.
  // It moves like plasma. The land is two lands laid together, one rising slowly and one sinking: where two
  // hills pass the ground swells, where a hill passes a hollow it sinks away, so rings are born, join, part
  // and close up where they stand. Nothing slides across the ball as a whole. (One land creeping along, as it
  // was, flowed like ink: the owner asked for plasma.)
  vec3 rising = t * vec3(0.0009, 0.0029, -0.0011);
  vec3 sinking = t * vec3(0.0007, -0.0023, 0.0013);
  float rise = 0.6 * (broad - 0.5);
  float f = 0.7071 * (land(at + rising, w, LAND, vec3(0.13, 0.52, 0.86)) + land(at + sinking, w, 1.13 * LAND, vec3(0.61, 0.24, 0.43))) + rise;

  // Where the folds are tighter than the screen can hold (a far-off star, the grazing view at the limb) the
  // field cannot be read from pixel to pixel: no line is drawn there, only the lines' average light.
  float held = 1.0 - smoothstep(0.07, 0.16, length(fwidth(at)));

  // Contours, a steady width on the screen whatever the slope and however far the star is. Where they would
  // touch (a steep slope) the deepest pane's are let go, then the third pane's, then the second's, down to
  // every second line of the top pane. A star that is shrinking away is drawn with less: there the contours
  // are let go by the star's size on the screen, sooner than they would touch, and evenly, so a line is whole
  // or not there.
  // They run in bundles, as the concept's do, with open ground between. The land is terraced: from one line
  // of the top pane to the next, most of the contours are gathered round those two lines and the ground
  // halfway is left nearly level. So a bundle is a gold line with dimmer, softer lines to either side, and
  // the second pane's line runs alone through the open ground. Gathered or not, they are the contours of
  // one land, and close in the same rings.
  float even = f * LINES;                                   // the contours, evenly spread
  float along = (even - 1.5) / 8.0 + 0.5;                   // a whole number halfway between two top-pane lines
  float turn = fract(along);
  float across = clamp((turn - 0.5) / (0.5 * BUNDLE), -1.0, 1.0);          // -1 .. 1 across a bundle
  float fourth = across * across * across * across;
  float lt = (floor(along) + mix(turn, 0.5 + 0.625 * across * (1.0 - 0.2 * fourth), GATHER) - 0.5) * 8.0 + 1.5;
  // How much closer than evenly the contours run here. It is worked out, not read from the pixels around:
  // those cannot follow a slope that changes within a few pixels, and the soft lines come out stippled.
  float closer = mix(1.0, 1.25 * (1.0 - fourth) / BUNDLE, GATHER);
  float slope = length(vec2(dFdx(even), dFdy(even)));       // contours crossed per pixel, evenly spread
  float steep = max(slope * closer, 1e-5);                  // and as they are gathered
  // the contours to a pixel on a middling slope (measured), and that for a far-off star as if they ran three and a half times as close
  float reach = 1.07 * LINES * grain * uLine;
  float crowd = max(steep * uLine, reach * (3.6 - 2.6 * close));
  float gone1 = smoothstep(0.29, 0.43, crowd);
  float gone2 = smoothstep(0.29, 0.43, crowd / 2.0);
  float gone4 = smoothstep(0.29, 0.43, crowd / 4.0);
  // the last lines stay until they would touch: the smallest star still has a few
  float gone8 = smoothstep(0.3, 0.7, max(steep * uLine, reach) / 8.0);
  // A line across a flat top would be a blot (flat for the star's size: a far-off star's slopes are all steep
  // to the pixel). A far-off star lets its lines fade sooner: a ring a few pixels across is a stray mark there.
  float drawn = held * smoothstep(mix(0.1, 0.05, close), mix(0.3, 0.22, close), slope * uLine / reach);
  vec2 top = stroke(lt, 0.0, 8.0, 1.5, steep, 1.0 - gone8, gone4);
  vec2 second = stroke(lt, 1.0, 8.0, 5.5, steep, 1.0 - gone4, gone2);
  vec2 third = stroke(lt, 2.0, 4.0, 3.5, steep, 1.0 - gone2, gone1);
  vec2 deepest = stroke(lt, 3.0, 2.0, 0.5, steep, 1.0 - gone1, 0.0);
  // In the system view the star has no lines, by the owner's word: they fade out as the system fades in, and
  // the glow's light and dark even out with them. It is not left quite plain (the owner found that "a bit
  // plain" and asked for "just a little bit of texture"): see MARBLE, below.
  float lined = 1.0 - uPlain;

  // where the folds are too tight to draw, what their lines would add
  float veil = (1.0 - held) * VEIL;

  // The ground is the deep of the ball, seen through every pane: a burnt orange, hot towards the light. Its
  // light and dark are a glow of its own, in soft patches that do not follow the land, so the lines are seen
  // to pass over it. The glow is two glows laid together, one rising and one sinking, so its patches swell,
  // join and part as the land's rings do, in their own time. The deepest hollows of the land are a shade
  // darker, no more: with lines this faint, a ground that followed them would read as shading. There is no
  // step anywhere, and the top pane's lines light the ground a little way to either side.
  vec3 nv = mat3(viewMatrix) * N;
  float facing = dot(nv.xy / max(length(nv.xy), 1e-4), LIGHT);
  float towards = smoothstep(-0.55, 0.95, facing);        // 1 on the bright limb .. 0 opposite it
  float side = 0.5 + 0.5 * dot(nv.xy, LIGHT);
  float rim = sqrt(out2);
  float height = smoothstep(LOW - 0.12, HIGH + 0.12, f);  // 0 in the deepest hollow .. 1 on the highest ground
  float ground = 0.106 + 0.215 * pow(smoothstep(0.5, 0.95, side), 1.4);
  float glow = glowUnder(d + t * vec3(-0.0018, 0.0057, 0.0015), w, DEEP, vec3(0.29, 0.64, 0.07))
    + glowUnder(d + t * vec3(0.0021, -0.0045, -0.0012), w, 0.87 * DEEP, vec3(0.83, 0.16, 0.55));
  float under = smoothstep(0.29, 0.71, 0.5 + 0.7071 * (glow - 1.0));
  float pit = (1.0 - smoothstep(-0.05, 0.55, height)) * held * lined;   // 1 down in the deepest hollows
  float tone = ground * mix(0.61, 1.34, mix(0.5, under, lined)) * (1.0 - 0.075 * pit);
  // The far star's texture: its ground follows the land, a little lighter on the hills and darker in the
  // hollows. It is the land the near star's lines are the contours of, folded by the same swirls, so the
  // far star is marbled where the near one is lined, and it moves the same way. No line comes of it: the
  // tone has no step.
  tone *= 1.0 + 2.0 * MARBLE * uPlain * held * (height - 0.5);
  // the top pane's own light on the ground beside its lines, and what the lines let go would have added
  float halo = (1.0 - smoothstep(0.0, 5.0 * uLine, abs(lt - nearest(lt, 8.0, 1.5)) / steep)) * (1.0 - gone8) * drawn * lined;
  // (what the lines let go would have added is added evenly)
  tone += ground * (0.06 * halo + 0.1 * max(gone1, uPlain) * held);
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
  // A line swells and fades a little along its length.
  float swell = 0.75 + 0.25 * smoothstep(-0.2, 0.2, mid.w - 0.6 * wide.w);
  float shown = drawn * lined * mix(swell, 1.0, gone1) * edgeOn;
  // the panes, the deepest first: each pane's lines lie over the light of the panes under it
  col = laid(col, deepest, 3.0, 0.07, 0.2, tone, shown, under, pit);
  col = laid(col, third, 2.0, 0.11, 0.29, tone, shown, under, pit);
  col = laid(col, second, 1.0, 0.18, 0.35, tone, shown, under, pit);
  col = laid(col, top, 0.0, 0.44, 0.3, tone, shown, under, pit);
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

/** The star's surface and corona. Also used by tools/art/herostar.html, so the simple view's star is this one. */
export function makeStarMaterials() {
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
}

export function StarBody() {
  const corona = useRef<THREE.Mesh>(null)
  const root = useRef<THREE.Group>(null)
  const { surfMat, coronaMat } = useMemo(makeStarMaterials, [])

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
