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

  vec2 target = flow + uAttract * pull;
  v = mix(v, target, 1.0 - exp(-uResponse * uDt));

  // The edge acts as a wall: when a thread inside the target is about to step out, cancel the outward part
  // of its velocity so it slides along the outline. Applying this only at the boundary (not across the whole
  // blur band) matters: otherwise it ratchets every thread inward and squeezes narrow parts to a line.
  vec2 inward = vec2(fx1.b - fx0.b, fy1.b - fy0.b);
  bool leaving = f.r > 0.5 && length(v) > 1e-5 && fieldAt(p.xy + normalize(v) * e).r < 0.5;
  if (leaving && length(inward) > 1e-4) {
    vec2 n = normalize(inward);
    v -= n * min(dot(v, n), 0.0) * uEdge * uAttract;
  }
  gl_FragColor = vec4(v, 0.0, 1.0);
}
