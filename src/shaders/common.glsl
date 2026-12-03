// Shared by the simulation and thread shaders.
// World space: x in [0, uAspect], y in [0, 1] (y up), so distances are isotropic.

uniform float uAspect;
uniform float uLifeMin;
uniform float uLifeMax;

// Target fields: R = sharp mask, G = distance to mask in field widths (0 inside), B = narrow blur (inward normal at the edge).
// Two fields are blended by uFieldMix, so the threads morph from one shape to the next.
uniform sampler2D uFieldA;
uniform sampler2D uFieldB;
// fieldUv = screenUv * xform.xy + xform.zw
uniform vec4 uFieldXformA;
uniform vec4 uFieldXformB;
uniform float uFieldMix;

// Wave sparks: xy = centre (world), z = strength 0..1 (decays), w = radius.
uniform vec4 uBurst;

vec4 sampleField(sampler2D field, vec4 xform, vec2 s) {
  vec2 f = s * xform.xy + xform.zw;
  if (any(lessThan(f, vec2(0.0))) || any(greaterThan(f, vec2(1.0)))) return vec4(0.0, 1.0, 0.0, 0.0); // outside: far away
  return texture2D(field, f);
}

vec4 fieldAt(vec2 world) {
  vec2 s = vec2(world.x / uAspect, world.y);
  return mix(sampleField(uFieldA, uFieldXformA, s), sampleField(uFieldB, uFieldXformB, s), uFieldMix);
}

// Each particle has a fixed lifespan derived from its seed, so age can be recovered from remaining life.
float lifespan(float seed) {
  return mix(uLifeMin, uLifeMax, fract(seed * 7.13));
}
