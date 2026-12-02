uniform float uTime;
uniform float uDt;
uniform float uAttract;
uniform float uSpawnInside;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 p = texture2D(texturePosition, uv); // xy = position, z = remaining life, w = seed
  vec2 v = texture2D(textureVelocity, uv).xy;

  p.xy += v * uDt;
  p.z -= uDt;

  const float margin = 0.05;
  bool outside = p.x < -margin || p.x > uAspect + margin || p.y < -margin || p.y > 1.0 + margin;
  if (p.z <= 0.0 || outside) {
    float t = fract(uTime * 0.1234);
    p.x = hash(uv + t) * uAspect;
    p.y = hash(uv.yx + t + 0.37);
    // While drawn into a target, respawn some threads directly inside it so the figure fills evenly
    // rather than only from its extremities. Rejection-sample a few random points.
    if (hash(uv + t + 0.71) < uSpawnInside * uAttract) {
      for (int k = 0; k < 6; k++) {
        vec2 c = vec2(hash(uv + t + float(k) * 0.173) * uAspect, hash(uv.yx + t + float(k) * 0.311));
        if (fieldAt(c).r > 0.5) {
          p.xy = c;
          break;
        }
      }
    }
    p.z = lifespan(p.w);
  }
  gl_FragColor = p;
}
