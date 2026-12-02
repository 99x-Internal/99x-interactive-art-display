uniform sampler2D uPrev;
uniform float uFade;
varying vec2 vUv;

void main() {
  gl_FragColor = texture2D(uPrev, vUv) * uFade;
}
