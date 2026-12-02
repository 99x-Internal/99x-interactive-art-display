// The video input: either a live webcam or a looping video file (for development and as a demo backup).

export type SourceKind = 'webcam' | 'file';

export class VideoSource {
  readonly video = document.createElement('video');
  kind: SourceKind | null = null;
  label = '';
  private stream: MediaStream | null = null;
  private objectUrl: string | null = null;

  constructor() {
    this.video.muted = true;
    this.video.playsInline = true;
  }

  get ready() {
    return this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && this.video.videoWidth > 0;
  }

  async useWebcam(deviceId?: string) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
      },
    });
    this.stop();
    this.stream = stream;
    this.video.loop = false;
    this.video.srcObject = stream;
    await this.video.play();
    this.kind = 'webcam';
    this.label = stream.getVideoTracks()[0]?.label || 'webcam';
  }

  async useFile(file: File | string) {
    this.stop();
    if (typeof file === 'string') {
      this.video.src = file;
      this.label = file;
    } else {
      this.objectUrl = URL.createObjectURL(file);
      this.video.src = this.objectUrl;
      this.label = file.name;
    }
    this.video.loop = true;
    await this.video.play();
    this.kind = 'file';
  }

  static async listCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  private stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.video.srcObject = null;
    this.video.removeAttribute('src');
    this.kind = null;
  }
}
