import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const WASM_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';

const MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/**
 * Wrapper around Google MediaPipe HandLandmarker supporting 2-hand tracking.
 */
export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.isReady = false;
    this.lastVideoTime = -1;
    this.delegate = 'GPU';
  }

  /**
   * Initialize MediaPipe WASM and HandLandmarker model.
   * Falls back from GPU to CPU delegate automatically if needed.
   * @param {(statusText: string, progress?: number) => void} [onStatus]
   */
  async init(onStatus) {
    if (this.isReady && this.landmarker) return;

    onStatus?.('正在加载 MediaPipe Vision 运行时 (WASM)...', 32);
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN_URL);

    onStatus?.('正在下载双手追踪 AI 模型...', 60);
    try {
      this.landmarker = await this.#createLandmarker(vision, 'GPU');
      this.delegate = 'GPU';
    } catch (gpuError) {
      console.warn('[HandTracker] GPU delegate failed, falling back to CPU:', gpuError);
      onStatus?.('GPU 加速不可用，正在切换 CPU 模式...', 80);
      this.landmarker = await this.#createLandmarker(vision, 'CPU');
      this.delegate = 'CPU';
    }

    onStatus?.('手势引擎已就绪！', 100);
    this.isReady = true;
  }

  async #createLandmarker(vision, delegate) {
    return HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_URL,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.5,
    });
  }

  /**
   * Detect hand landmarks for the current video frame.
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs
   * @returns {import('@mediapipe/tasks-vision').HandLandmarkerResult | null}
   */
  detectForVideo(video, timestampMs) {
    if (!this.isReady || !this.landmarker) return null;
    if (video.readyState < 2 || video.videoWidth === 0) return null;

    if (video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = video.currentTime;

    return this.landmarker.detectForVideo(video, timestampMs);
  }

  dispose() {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.isReady = false;
  }
}
