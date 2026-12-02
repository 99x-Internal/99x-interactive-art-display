// One line segment per particle: position.xy = particle's texel in the simulation, position.z = 0 tail / 1 head.

uniform sampler2D uPos;
uniform sampler2D uVel;
uniform float uSegment;
uniform float uAlpha;
uniform float uBodyBoost;
uniform float uAttract;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uBodyColor;

varying vec3 vColor;

void main() {
  vec4 p = texture2D(uPos, position.xy);
  vec2 v = texture2D(uVel, position.xy).xy;

  vec2 w = p.xy - v * uSegment * (1.0 - position.z);
  gl_Position = vec4(w.x / uAspect * 2.0 - 1.0, w.y * 2.0 - 1.0, 0.0, 1.0);

  float body = fieldAt(p.xy).r * uAttract;
  vec3 c = p.w < 0.5 ? mix(uColorA, uColorB, p.w * 2.0) : mix(uColorB, uColorC, p.w * 2.0 - 1.0);
  c = mix(c, uBodyColor, body * 0.5);

  float age = lifespan(p.w) - p.z;
  float fade = smoothstep(0.0, 0.6, age) * smoothstep(0.0, 1.0, p.z);
  vColor = c * uAlpha * fade * mix(1.0, uBodyBoost, body);
}
