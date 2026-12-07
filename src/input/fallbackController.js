import { GESTURE_STATE, SHUFFLE_SUBMODE } from '../vision/gestureRecognizer.js';

const SIM_PRESETS = {
  SHUFFLE_FIST: {
    rawGesture: GESTURE_STATE.SHUFFLE,
    subMode: SHUFFLE_SUBMODE.FIST,
    fingers: [false, false, false, false, false],
    vSpreadRatio: 0.12,
    palmDistance: null,
    handCount: 1,
  },
  SHUFFLE_PALMS: {
    rawGesture: GESTURE_STATE.SHUFFLE,
    subMode: SHUFFLE_SUBMODE.PALMS_FACING,
    fingers: [true, true, true, true, true],
    vSpreadRatio: 0.25,
    palmDistance: 0.36,
    handCount: 2,
  },
  SPREAD: {
    rawGesture: GESTURE_STATE.SPREAD,
    subMode: SHUFFLE_SUBMODE.NONE,
    fingers: [true, true, true, true, true],
    vSpreadRatio: 0.28,
    palmDistance: null,
    handCount: 1,
  },
  SELECT_DRAG: {
    rawGesture: GESTURE_STATE.SELECT_DRAG,
    subMode: SHUFFLE_SUBMODE.NONE,
    fingers: [false, true, true, false, false],
    vSpreadRatio: 0.18,
    palmDistance: null,
    handCount: 1,
  },
  INTERPRET: {
    rawGesture: GESTURE_STATE.INTERPRET,
    subMode: SHUFFLE_SUBMODE.NONE,
    fingers: [false, true, true, false, false],
    vSpreadRatio: 0.54,
    palmDistance: null,
    handCount: 1,
  },
};

/**
 * Mouse / Touch / Keyboard fallback input controller.
 * Allows testing the entire FSM and 3D interactions without a webcam.
 */
export class FallbackController {
  /**
   * @param {HTMLElement} stageEl
   * @param {HTMLElement} reticleEl
   */
  constructor(stageEl, reticleEl) {
    this.stageEl = stageEl;
    this.reticleEl = reticleEl;
    this.enabled = false;

    this.activeSimKey = null;
    this.simExpireAt = 0;

    this.pointer = { x: 0.5, y: 0.5, ndcX: 0, ndcY: 0 };
    this.prevPointerX = 0.5;
    this.pointerVelX = 0;
    this.velocity = 0;
    this.lastMoveTime = 0;

    this.#bindEvents();
  }

  #bindEvents() {
    const updatePointer = (clientX, clientY) => {
      if (!this.enabled) return;
      const rect = this.stageEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      const now = performance.now();
      const dt = Math.max((now - this.lastMoveTime) / 1000, 0.016);
      const dx = x - this.pointer.x;
      const dy = y - this.pointer.y;

      this.pointerVelX = this.pointerVelX * 0.5 + (dx / dt) * 0.5;
      this.velocity = this.velocity * 0.5 + (Math.hypot(dx, dy) / dt) * 0.5;
      this.pointer = {
        x,
        y,
        ndcX: x * 2 - 1,
        ndcY: -(y * 2 - 1),
      };
      this.lastMoveTime = now;

      if (this.reticleEl) {
        this.reticleEl.style.left = `${x * 100}%`;
        this.reticleEl.style.top = `${y * 100}%`;
      }
    };

    this.stageEl.addEventListener('pointermove', (e) => {
      updatePointer(e.clientX, e.clientY);
    });

    this.stageEl.addEventListener('pointerdown', (e) => {
      updatePointer(e.clientX, e.clientY);
    });

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const keyMap = {
        '1': 'SHUFFLE_FIST',
        '2': 'SHUFFLE_PALMS',
        '3': 'SPREAD',
        '4': 'SELECT_DRAG',
        '5': 'INTERPRET',
      };
      if (keyMap[e.key]) {
        this.triggerSimulation(keyMap[e.key]);
      }
    });
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (!flag) {
      this.activeSimKey = null;
    }
  }

  /**
   * Simulate holding a gesture long enough to pass the 300ms debounce smoothly.
   * @param {string} simKey
   * @param {number} [holdMs=450]
   */
  triggerSimulation(simKey, holdMs = 450) {
    if (!SIM_PRESETS[simKey]) return;
    this.activeSimKey = simKey;
    this.simExpireAt = performance.now() + holdMs;
  }

  /**
   * Produce a frame payload identical in shape to GestureRecognizer.analyze().
   * @param {number} nowMs
   */
  sample(nowMs) {
    // Decay pointer velocity smoothly when still
    if (nowMs - this.lastMoveTime > 60) {
      this.velocity *= 0.8;
      this.pointerVelX *= 0.8;
    }

    if (this.activeSimKey && nowMs > this.simExpireAt) {
      this.activeSimKey = null;
    }

    const preset = this.activeSimKey ? SIM_PRESETS[this.activeSimKey] : null;
    const dynamicPalmDist =
      preset?.subMode === SHUFFLE_SUBMODE.PALMS_FACING
        ? Number((0.18 + Math.abs(this.pointer.ndcX) * 0.45).toFixed(3))
        : null;

    return {
      handCount: preset ? preset.handCount : 1,
      rawGesture: preset ? preset.rawGesture : GESTURE_STATE.IDLE,
      subMode: preset ? preset.subMode : SHUFFLE_SUBMODE.NONE,
      fingers: preset ? preset.fingers : [false, false, false, false, false],
      vSpreadRatio: preset ? preset.vSpreadRatio : null,
      palmDistance: dynamicPalmDist,
      velocity: this.velocity,
      pointer: this.pointer,
      pointerVelX: this.pointerVelX,
      twoHandCenter:
        preset?.subMode === SHUFFLE_SUBMODE.PALMS_FACING ? this.pointer : null,
      hands: [],
    };
  }
}
