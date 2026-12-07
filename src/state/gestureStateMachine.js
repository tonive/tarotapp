import { GESTURE_STATE, SHUFFLE_SUBMODE } from '../vision/gestureRecognizer.js';

export const STATE_META = Object.freeze({
  [GESTURE_STATE.IDLE]: {
    label: 'IDLE · 待机',
    desc: '等待手势输入...',
    priority: 0,
  },
  [GESTURE_STATE.SHUFFLE]: {
    label: 'SHUFFLE · 洗牌中',
    desc: '牌堆高速旋转 / 双掌飞舞交错',
    priority: 3,
  },
  [GESTURE_STATE.SPREAD]: {
    label: 'SPREAD · 扇形分牌',
    desc: '展开半圆形 3D 悬浮牌阵',
    priority: 2,
  },
  [GESTURE_STATE.SELECT_DRAG]: {
    label: 'SELECT & DRAG · 滑牌/控牌',
    desc: '双指滑动选牌并隔空跟随移动',
    priority: 3,
  },
  [GESTURE_STATE.INTERPRET]: {
    label: 'INTERPRET · 翻转解读',
    desc: '卡牌翻转并弹出塔罗占卜解读',
    priority: 4,
  },
});

/**
 * Finite State Machine with:
 * - 300ms hold debounce confirmation
 * - Single-frame dropout grace (90ms)
 * - State locking & priority rules to avoid accidental jitter
 */
export class GestureStateMachine {
  /**
   * @param {{ debounceMs?: number, transitionLockMs?: number, interpretLockMs?: number }} [options]
   */
  constructor(options = {}) {
    this.debounceMs = options.debounceMs ?? 300;
    this.transitionLockMs = options.transitionLockMs ?? 400;
    this.interpretLockMs = options.interpretLockMs ?? 1800;
    this.dropoutGraceMs = options.dropoutGraceMs ?? 90;

    this.currentState = GESTURE_STATE.IDLE;
    this.subMode = SHUFFLE_SUBMODE.NONE;

    this.pendingState = null;
    this.pendingSubMode = SHUFFLE_SUBMODE.NONE;
    this.pendingStartMs = 0;
    this.lastSeenPendingMs = 0;

    this.lockUntilMs = 0;
    this.lockReason = '';

    this.listeners = new Set();
  }

  /**
   * Subscribe to state transition events.
   * @param {(event: { from: string, to: string, subMode: string, timestamp: number, reason: string }) => void} fn
   */
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  #emitChange(from, to, subMode, timestamp, reason) {
    const payload = { from, to, subMode, timestamp, reason };
    for (const fn of this.listeners) {
      fn(payload);
    }
  }

  /**
   * Update FSM with the latest raw gesture from camera or fallback controller.
   * @param {{ rawGesture: string, subMode?: string }} input
   * @param {number} nowMs
   */
  update(input, nowMs) {
    const rawGesture = input?.rawGesture || GESTURE_STATE.IDLE;
    const rawSubMode = input?.subMode || SHUFFLE_SUBMODE.NONE;

    const isLocked = nowMs < this.lockUntilMs;

    // Update shuffle subMode seamlessly while already in SHUFFLE
    if (
      this.currentState === GESTURE_STATE.SHUFFLE &&
      rawGesture === GESTURE_STATE.SHUFFLE &&
      rawSubMode !== SHUFFLE_SUBMODE.NONE &&
      rawSubMode !== this.subMode
    ) {
      this.subMode = rawSubMode;
    }

    // If raw gesture is IDLE, we keep the current active state locked (tarot deck stays spread/selected/interpreted)
    // and only clear any pending transition after dropout grace.
    if (rawGesture === GESTURE_STATE.IDLE || rawGesture === this.currentState) {
      if (this.pendingState && nowMs - this.lastSeenPendingMs > this.dropoutGraceMs) {
        this.pendingState = null;
        this.pendingSubMode = SHUFFLE_SUBMODE.NONE;
        this.pendingStartMs = 0;
      }
      return this.getSnapshot(nowMs, rawGesture);
    }

    // While locked, ignore lower-priority transitions
    if (isLocked) {
      this.pendingState = null;
      this.pendingStartMs = 0;
      return this.getSnapshot(nowMs, rawGesture);
    }

    // Enforce transition validity:
    // Cannot jump straight from IDLE -> INTERPRET without first spreading/selecting,
    // EXCEPT we allow it if user is already in SPREAD or SELECT_DRAG (or allow from any active state for smooth testing).
    if (
      this.currentState === GESTURE_STATE.IDLE &&
      rawGesture === GESTURE_STATE.INTERPRET
    ) {
      // Allow in Phase 1? Better: show lock/guard hint or require SHUFFLE/SPREAD/SELECT first.
      // Let's allow SELECT_DRAG/SPREAD/SHUFFLE from IDLE, and INTERPRET from SPREAD/SELECT_DRAG/SHUFFLE.
      this.pendingState = null;
      this.pendingStartMs = 0;
      return {
        ...this.getSnapshot(nowMs, rawGesture),
        blockedReason: '请先洗牌或分牌，再比耶解读',
      };
    }

    // Debounce accumulation
    if (this.pendingState !== rawGesture) {
      this.pendingState = rawGesture;
      this.pendingSubMode = rawSubMode;
      this.pendingStartMs = nowMs;
      this.lastSeenPendingMs = nowMs;
    } else {
      this.lastSeenPendingMs = nowMs;
      this.pendingSubMode = rawSubMode;
    }

    const elapsed = nowMs - this.pendingStartMs;
    if (elapsed >= this.debounceMs) {
      const prev = this.currentState;
      this.currentState = this.pendingState;
      this.subMode =
        this.currentState === GESTURE_STATE.SHUFFLE
          ? this.pendingSubMode
          : SHUFFLE_SUBMODE.NONE;

      // Apply state lock
      if (this.currentState === GESTURE_STATE.INTERPRET) {
        this.lockUntilMs = nowMs + this.interpretLockMs;
        this.lockReason = '解读状态保护锁';
      } else {
        this.lockUntilMs = nowMs + this.transitionLockMs;
        this.lockReason = '切换防抖锁';
      }

      this.pendingState = null;
      this.pendingSubMode = SHUFFLE_SUBMODE.NONE;
      this.pendingStartMs = 0;

      this.#emitChange(prev, this.currentState, this.subMode, nowMs, 'gesture_confirmed');
    }

    return this.getSnapshot(nowMs, rawGesture);
  }

  /**
   * Reset FSM back to IDLE and clear any locks.
   */
  reset(nowMs = performance.now()) {
    const prev = this.currentState;
    this.currentState = GESTURE_STATE.IDLE;
    this.subMode = SHUFFLE_SUBMODE.NONE;
    this.pendingState = null;
    this.pendingSubMode = SHUFFLE_SUBMODE.NONE;
    this.pendingStartMs = 0;
    this.lockUntilMs = 0;
    this.lockReason = '';

    if (prev !== GESTURE_STATE.IDLE) {
      this.#emitChange(prev, GESTURE_STATE.IDLE, SHUFFLE_SUBMODE.NONE, nowMs, 'manual_reset');
    }
  }

  getSnapshot(nowMs, rawGesture = GESTURE_STATE.IDLE) {
    const elapsedMs = this.pendingState ? Math.max(0, nowMs - this.pendingStartMs) : 0;
    const progress = this.pendingState
      ? Math.min(1, elapsedMs / this.debounceMs)
      : 0;
    const lockRemainingMs = Math.max(0, Math.round(this.lockUntilMs - nowMs));

    return {
      currentState: this.currentState,
      subMode: this.subMode,
      rawGesture,
      pendingState: this.pendingState,
      debounceElapsedMs: Math.round(elapsedMs),
      debounceMs: this.debounceMs,
      debounceProgress: progress,
      isLocked: lockRemainingMs > 0,
      lockRemainingMs,
      lockReason: lockRemainingMs > 0 ? this.lockReason : '',
      blockedReason: '',
    };
  }
}
