// Where the video sits on screen: cover-fit (crop to fill) and optionally mirrored.

export class VideoMapping {
  /** Video rect in screen UV (y down). */
  x0 = 0;
  y0 = 0;
  w = 1;
  h = 1;
  mirror = true;
  /** Screen width / height; world space is x in [0, aspect], y in [0, 1] with y up. */
  aspect = 1;

  update(videoWidth: number, videoHeight: number, screenWidth: number, screenHeight: number, mirror: boolean) {
    const scale = Math.max(screenWidth / videoWidth, screenHeight / videoHeight);
    this.w = (videoWidth * scale) / screenWidth;
    this.h = (videoHeight * scale) / screenHeight;
    this.x0 = (1 - this.w) / 2;
    this.y0 = (1 - this.h) / 2;
    this.mirror = mirror;
    this.aspect = screenWidth / screenHeight;
  }

  /** Normalized, unmirrored video coordinates (y down) → world. */
  toWorld(x: number, y: number): [number, number] {
    const sx = this.x0 + (this.mirror ? 1 - x : x) * this.w;
    const sy = this.y0 + y * this.h;
    return [sx * this.aspect, 1 - sy];
  }

  /** A velocity in normalized video units → world units. */
  velocityToWorld(vx: number, vy: number): [number, number] {
    return [(this.mirror ? -vx : vx) * this.w * this.aspect, -vy * this.h];
  }
}
