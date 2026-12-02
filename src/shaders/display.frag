uniform sampler2D uTrail;
uniform vec3 uBackground;
uniform float uExposure;
varying vec2 vUv;

void main() {
  vec3 light = texture2D(uTrail, vUv).rgb;
  vec3 col = uBackground + (1.0 - exp(-light * uExposure));
  float vignette = smoothstep(1.1, 0.35, length((vUv - 0.5) * vec2(1.3, 1.0)));
  gl_FragColor = vec4(col * mix(0.7, 1.0, vignette), 1.0);
}
