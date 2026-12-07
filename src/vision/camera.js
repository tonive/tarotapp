/**
 * Camera controller with iOS Safari compatibility and graceful error handling.
 */
export class CameraController {
  /**
   * @param {HTMLVideoElement} videoElement
   */
  constructor(videoElement) {
    this.video = videoElement;
    this.stream = null;
    this.isRunning = false;
  }

  /**
   * Start the front-facing webcam stream.
   * @returns {Promise<{ width: number, height: number }>}
   */
  async start() {
    if (this.isRunning && this.stream) {
      return {
        width: this.video.videoWidth,
        height: this.video.videoHeight,
      };
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const isSecure = window.isSecureContext;
      throw new Error(
        isSecure
          ? '当前浏览器不支持摄像头 API，请使用鼠标/触控降级模式。'
          : '摄像头需要在 HTTPS 或 localhost 安全环境下运行，请切换 HTTPS 或使用降级模式。'
      );
    }

    // Ensure iOS Safari attributes are enforced before attaching stream
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.muted = true;
    this.video.autoplay = true;

    // 640x480 is optimal for MediaPipe HandLandmarker (which internally resizes to 224x224)
    // and reduces camera decode memory/bandwidth by ~75% compared to 720p/1080p.
    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new Error('摄像头权限被拒绝。请在浏览器地址栏允许访问摄像头，或切换降级模式。');
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        throw new Error('未检测到可用摄像头设备，已建议使用鼠标/触控降级模式。');
      }
      if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        throw new Error('摄像头正被其他应用占用，请关闭占用程序后重试。');
      }
      throw new Error(`无法启动摄像头：${err.message || err.name}`);
    }

    this.video.srcObject = this.stream;

    await new Promise((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('视频流加载失败，请重试。'));
      };
      const cleanup = () => {
        this.video.removeEventListener('loadedmetadata', onLoaded);
        this.video.removeEventListener('error', onError);
      };

      if (this.video.readyState >= 1) {
        resolve();
      } else {
        this.video.addEventListener('loadedmetadata', onLoaded, { once: true });
        this.video.addEventListener('error', onError, { once: true });
      }
    });

    await this.video.play();
    this.isRunning = true;

    return {
      width: this.video.videoWidth,
      height: this.video.videoHeight,
    };
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.isRunning = false;
  }
}
