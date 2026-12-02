// Shared by the simulation and thread shaders.
// World space: x in [0, uAspect], y in [0, 1] (y up), so distances are isotropic.

uniform float uAspect;
uniform float uLifeMin;
uniform float uLifeMax;

// Target field: R = sharp mask, G = distance to mask in field widths (0 inside), B = narrow blur (inward normal at the edge).
uniform sampler2D uField;
// fieldUv = screenUv * uFieldXform.xy + uFieldXform.zw
uniform vec4 uFieldXform;

vec4 fieldAt(vec2 world) {
  vec2 s = vec2(world.x / uAspect, world.y);
  vec2 f = s * uFieldXform.xy + uFieldXform.zw;
  if (any(lessThan(f, vec2(0.0))) || any(greaterThan(f, vec2(1.0)))) return vec4(0.0);
  return texture2D(uField, f);
}

// Each particle has a fixed lifespan derived from its seed, so age can be recovered from remaining life.
float lifespan(float seed) {
  return mix(uLifeMin, uLifeMax, fract(seed * 7.13));
}
