import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export class DesktopHandTracker {
  constructor(videoEl, canvasEl, wrapperEl) {
    this.video = videoEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.wrapper = wrapperEl;
    this.landmarker = null;
    this.stream = null;
    this.isRunning = false;
    this.lastVideoTime = -1;
    this.latestHands = [];
  }

  async init() {
    if (this.landmarker) return;
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
    );
    this.landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minTrackingConfidence: 0.55
    });
  }

  async start() {
    await this.init();
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false
    });
    this.video.srcObject = this.stream;
    await this.video.play();

    this.canvas.width = this.video.videoWidth || 640;
    this.canvas.height = this.video.videoHeight || 480;
    this.wrapper.classList.remove('hidden');
    this.isRunning = true;
  }

  stop() {
    this.isRunning = false;
    this.latestHands = [];
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.wrapper.classList.add('hidden');
  }

  update() {
    if (!this.isRunning || !this.landmarker || this.video.readyState < 2) {
      return this.latestHands;
    }

    if (this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.latestHands = [];

      if (result.landmarks && result.landmarks.length > 0) {
        result.landmarks.forEach((lm, idx) => {
          this._drawLandmarks(lm);
          const handedness = result.handednesses?.[idx]?.[0]?.categoryName || `Hand-${idx}`;
          this.latestHands.push({
            hand: handedness,
            wrist: lm[0],
            middleMcp: lm[9],
            thumbTip: lm[4],
            indexTip: lm[8],
            ringTip: lm[16],
            pinkyTip: lm[20]
          });
        });
      }
    }
    return this.latestHands;
  }

  _drawLandmarks(landmarks) {
    const tips = new Set([4, 8, 16, 20]);
    landmarks.forEach((pt, i) => {
      const x = pt.x * this.canvas.width;
      const y = pt.y * this.canvas.height;
      this.ctx.beginPath();
      this.ctx.arc(x, y, tips.has(i) ? 6 : 3, 0, Math.PI * 2);
      this.ctx.fillStyle = tips.has(i) ? '#e0b878' : '#68b8a8';
      this.ctx.fill();
    });
  }
}
