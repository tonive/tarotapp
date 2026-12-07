/**
 * 2D Canvas overlay for visualizing MediaPipe 21-point hand skeletons,
 * glowing mystic fingertip cursor, and inter-palm energy bridge.
 */

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],                              // Palm base
];

export class DebugOverlay {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resizeToMatch(containerEl) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = containerEl.clientWidth;
    const height = containerEl.clientHeight;
    if (width === 0 || height === 0) return;

    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== Math.round(height * dpr)) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  clear() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.ctx.clearRect(0, 0, this.canvas.width / dpr, this.canvas.height / dpr);
  }

  /**
   * Render detected hands and visual cues.
   * Video is CSS mirrored (scaleX(-1)), so we mirror X here as (1 - lm.x) * width.
   * @param {ReturnType<import('../vision/gestureRecognizer.js').GestureRecognizer['analyze']>} analysis
   * @param {string} currentState
   */
  render(analysis, currentState) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = this.canvas.width / dpr;
    const height = this.canvas.height / dpr;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, width, height);

    if (!analysis || !analysis.hands || analysis.hands.length === 0) {
      return;
    }

    const toScreen = (pt) => ({
      x: (1 - pt.x) * width,
      y: pt.y * height,
    });

    // Draw inter-palm golden bridge when 2 hands are detected
    if (analysis.hands.length >= 2) {
      const p1 = toScreen(analysis.hands[0].center);
      const p2 = toScreen(analysis.hands[1].center);

      ctx.save();
      const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
      grad.addColorStop(0, 'rgba(212, 175, 55, 0.25)');
      grad.addColorStop(0.5, 'rgba(255, 224, 130, 0.95)');
      grad.addColorStop(1, 'rgba(212, 175, 55, 0.25)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Midpoint orb
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5;
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 215, 102, 0.9)';
      ctx.shadowColor = '#ffd766';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw each hand skeleton
    analysis.hands.forEach((hand, handIdx) => {
      const lm = hand.landmarks;
      const accent = handIdx === 0 ? '#e5c158' : '#a78bfa';

      // Connections
      ctx.save();
      ctx.strokeStyle = handIdx === 0 ? 'rgba(229, 193, 88, 0.7)' : 'rgba(167, 139, 250, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = toScreen(lm[a]);
        const pb = toScreen(lm[b]);
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.stroke();

      // Landmark dots
      for (let i = 0; i < lm.length; i++) {
        const p = toScreen(lm[i]);
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        ctx.fillStyle = isTip ? '#fff7d6' : accent;
        ctx.beginPath();
        ctx.arc(p.x, p.y, isTip ? 4.5 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // Draw glowing mystic pointer cursor at index/middle midpoint
    if (analysis.pointer) {
      const px = analysis.pointer.x * width;
      const py = analysis.pointer.y * height;

      ctx.save();
      const ringColor =
        currentState === 'INTERPRET'
          ? '#c084fc'
          : currentState === 'SELECT_DRAG'
          ? '#38bdf8'
          : '#f5d061';

      const radial = ctx.createRadialGradient(px, py, 2, px, py, 22);
      radial.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      radial.addColorStop(0.35, ringColor);
      radial.addColorStop(1, 'rgba(245, 208, 97, 0)');

      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(px, py, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
