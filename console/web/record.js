// Video recording. The picture is copied to a canvas of constant size, because recorders
// do not follow resolution changes.
const TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

export class Recorder {
  static get supported() {
    return "MediaRecorder" in window && !!HTMLCanvasElement.prototype.captureStream;
  }

  constructor(source, done) {
    this.source = source;
    const c = (this.canvas = document.createElement("canvas"));
    c.width = Math.max(source.width, 640);
    c.height = Math.max(source.height, 480);
    this.ctx = c.getContext("2d", { alpha: false });
    this.dirty = true;
    this.draw();
    this.stream = c.captureStream(15);
    const mimeType = TYPES.find((m) => MediaRecorder.isTypeSupported(m));
    this.rec = new MediaRecorder(this.stream, { mimeType, videoBitsPerSecond: 4e6 });
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.onstop = () => {
      for (const t of this.stream.getTracks()) t.stop();
      const type = this.rec.mimeType.split(";")[0];
      done(new Blob(this.chunks, { type }), type.endsWith("mp4") ? "mp4" : "webm");
    };
    this.rec.onerror = () => {
      clearInterval(this.timer);
      done(null);
    };
    this.started = Date.now();
    this.rec.start(1000);
    let idle = 0;
    this.timer = setInterval(() => {
      // Redrawn now and then even when nothing changes, so that time passes in the video.
      if (this.dirty || ++idle >= 8) {
        idle = 0;
        this.draw();
      }
    }, 66);
  }

  draw() {
    this.dirty = false;
    const { source: s, canvas: c, ctx } = this;
    if (!s.width || !s.height) return;
    const k = Math.min(c.width / s.width, c.height / s.height);
    const w = Math.round(s.width * k), h = Math.round(s.height * k);
    if (w < c.width || h < c.height) ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(s, (c.width - w) >> 1, (c.height - h) >> 1, w, h);
  }

  get seconds() {
    return Math.floor((Date.now() - this.started) / 1000);
  }

  stop() {
    clearInterval(this.timer);
    this.draw();
    if (this.rec.state !== "inactive") this.rec.stop();
  }
}
