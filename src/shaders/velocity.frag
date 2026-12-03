uniform float uTime;
uniform float uDt;
uniform float uAttract;
uniform float uFlowSpeed;
uniform float uFlowScale;
uniform float uFlowEvolve;
uniform float uPull;
uniform float uReach;
uniform float uEdge;
uniform float uInsideFlow;
uniform float uResponse;

#define MAX_HANDS 4
// xy = world position, z = radius, w = push strength (0 = inactive).
uniform vec4 uHands[MAX_HANDS];
// xy = world velocity.
uniform vec2 uHandVel[MAX_HANDS];
uniform float uHandSweep;
uniform float uBurstForce;
// Downward drift, world units/s (threads flowing into the tapestry as a visitor leaves).
uniform float uDrift;

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 p = texture2D(texturePosition, uv);
  vec2 v = texture2D(textureVelocity, uv).xy;

  const float e = 0.01;
  vec4 f = fieldAt(p.xy);
  vec4 fx1 = fieldAt(p.xy + vec2(e, 0.0));
  vec4 fx0 = fieldAt(p.xy - vec2(e, 0.0));
  vec4 fy1 = fieldAt(p.xy + vec2(0.0, e));
  vec4 fy0 = fieldAt(p.xy - vec2(0.0, e));

  // Outside the target, pull toward its nearest point (down the distance field).
  // Beyond uReach the pull weakens, so distant threads keep drifting instead of all streaming in.
  vec2 gDist = vec2(fx1.g - fx0.g, fy1.g - fy0.g);
  float reach = mix(0.2, 1.0, 1.0 - smoothstep(0.0, uReach, f.g));
  vec2 pull = length(gDist) > 1e-5 ? -normalize(gDist) * uPull * (1.0 - f.r) * reach : vec2(0.0);
  float inside = f.r * uAttract;
  vec2 flow = curlNoise(p.xy * uFlowScale, uTime * uFlowEvolve) * uFlowSpeed * mix(1.0, uInsideFlow, inside);

  vec2 target = flow + uAttract * pull - vec2(0.0, uDrift);

  // Hands part the threads (push away from the palm) and sweep them along with the hand's motion.
  float handInfluence = 0.0;
  for (int i = 0; i < MAX_HANDS; i++) {
    vec4 h = uHands[i];
    if (h.w <= 0.0) continue;
    vec2 d = p.xy - h.xy;
    float dist = length(d);
    if (dist >= h.z || dist < 1e-5) continue;
    float k = 1.0 - dist / h.z;
    k *= k;
    target += d / dist * k * h.w + uHandVel[i] * k * uHandSweep;
    handInfluence = max(handInfluence, k);
  }

  v = mix(v, target, 1.0 - exp(-uResponse * uDt));

  // A wave throws threads outward from the hand.
  if (uBurst.z > 0.0) {
    vec2 d = p.xy - uBurst.xy;
    float dist = length(d);
    if (dist < uBurst.w && dist > 1e-5) v += d / dist * (1.0 - dist / uBurst.w) * uBurst.z * uBurstForce * uDt;
  }

  // The edge acts as a wall: when a thread inside the target is about to step out, cancel the outward part
  // of its velocity so it slides along the outline. Applying this only at the boundary (not across the whole
  // blur band) matters: otherwise it ratchets every thread inward and squeezes narrow parts to a line.
  vec2 inward = vec2(fx1.b - fx0.b, fy1.b - fy0.b);
  bool leaving = f.r > 0.5 && length(v) > 1e-5 && fieldAt(p.xy + normalize(v) * e).r < 0.5;
  if (leaving && length(inward) > 1e-4) {
    vec2 n = normalize(inward);
    // Hands can still pull threads out through the outline.
    v -= n * min(dot(v, n), 0.0) * uEdge * uAttract * (1.0 - handInfluence);
  }
  gl_FragColor = vec4(v, 0.0, 1.0);
}
