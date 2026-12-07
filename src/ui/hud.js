import { STATE_META } from '../state/gestureStateMachine.js';
import { GESTURE_STATE, SHUFFLE_SUBMODE } from '../vision/gestureRecognizer.js';

const FINGER_NAMES = ['拇', '食', '中', '无', '小'];

/**
 * Manages the corner HUD, telemetry debug panel, and state transition log.
 */
export class HudController {
  constructor() {
    // Corner HUD elements
    this.elModeBadge = document.getElementById('hud-mode-badge');
    this.elFps = document.getElementById('hud-fps');
    this.elStateName = document.getElementById('hud-state-name');
    this.elSubstate = document.getElementById('hud-substate');
    this.elPendingLabel = document.getElementById('hud-pending-label');
    this.elPendingPct = document.getElementById('hud-pending-pct');
    this.elProgressBar = document.getElementById('hud-progress-bar');
    this.elLockStatus = document.getElementById('hud-lock-status');
    this.elHandsCount = document.getElementById('hud-hands-count');

    // Debug telemetry elements
    this.elDbgState = document.getElementById('dbg-current-state');
    this.elDbgRaw = document.getElementById('dbg-raw-gesture');
    this.elDbgDebounce = document.getElementById('dbg-debounce-ms');
    this.elDbgLock = document.getElementById('dbg-lock-info');
    this.elDbgHandCount = document.getElementById('dbg-hand-count');
    this.elDbgPalmDist = document.getElementById('dbg-palm-dist');
    this.elDbgVelocity = document.getElementById('dbg-velocity');
    this.elDbgVSpread = document.getElementById('dbg-v-spread');
    this.elDbgPointer = document.getElementById('dbg-pointer-pos');
    this.elDbgFingers = document.getElementById('dbg-fingers');
    this.elLogList = document.getElementById('fsm-log-list');

    this.gestureCards = Array.from(document.querySelectorAll('.gesture-card'));
  }

  setModeBadge(modeText) {
    this.elModeBadge.textContent = modeText;
  }

  setFps(fps) {
    this.elFps.textContent = `${Math.round(fps)} FPS`;
  }

  /**
   * Update HUD and telemetry panel each frame.
   */
  update(snapshot, analysis, deckStatus = null) {
    const meta = STATE_META[snapshot.currentState] || STATE_META[GESTURE_STATE.IDLE];

    this.elStateName.textContent = meta.label;
    this.elStateName.dataset.state = snapshot.currentState;

    if (snapshot.blockedReason) {
      this.elSubstate.textContent = `⚠ ${snapshot.blockedReason}`;
    } else if (snapshot.currentState === GESTURE_STATE.SHUFFLE) {
      this.elSubstate.textContent =
        snapshot.subMode === SHUFFLE_SUBMODE.PALMS_FACING
          ? '双掌相对 · 空间飞牌交错模式'
          : '单手攥拳 · 牌堆高速自旋模式';
    } else if (snapshot.currentState === GESTURE_STATE.SELECT_DRAG && deckStatus) {
      this.elSubstate.textContent = deckStatus.isGrabbed
        ? `已吸出第 ${deckStatus.selectedSlot + 1} 张 · 张开双指比耶 ✌️ 即可翻牌（快滑换牌）`
        : '左右滑牌 · 停顿或上提双指即可吸出控牌';
    } else if (snapshot.currentState === GESTURE_STATE.SPREAD) {
      this.elSubstate.textContent = '牌阵已展开 · 伸出并拢双指即可滑牌控牌';
    } else {
      this.elSubstate.textContent = meta.desc;
    }

    // Debounce progress bar
    const pct = Math.round(snapshot.debounceProgress * 100);
    this.elProgressBar.style.width = `${pct}%`;
    this.elPendingPct.textContent = `${pct}%`;
    this.elPendingLabel.textContent = snapshot.pendingState
      ? `确认中 → ${snapshot.pendingState}`
      : `防抖确认 (${snapshot.debounceMs}ms)`;

    // Lock status
    if (snapshot.isLocked) {
      this.elLockStatus.textContent = `锁定 ${snapshot.lockRemainingMs}ms`;
      this.elLockStatus.classList.remove('unlocked');
      this.elLockStatus.classList.add('locked');
    } else {
      this.elLockStatus.textContent = '未锁定';
      this.elLockStatus.classList.remove('locked');
      this.elLockStatus.classList.add('unlocked');
    }

    this.elHandsCount.textContent = `${analysis.handCount} 只手`;

    // Telemetry panel
    this.elDbgState.textContent =
      snapshot.subMode !== SHUFFLE_SUBMODE.NONE
        ? `${snapshot.currentState} (${snapshot.subMode})`
        : snapshot.currentState;
    this.elDbgRaw.textContent =
      analysis.subMode !== SHUFFLE_SUBMODE.NONE
        ? `${analysis.rawGesture} (${analysis.subMode})`
        : analysis.rawGesture;
    this.elDbgDebounce.textContent = `${snapshot.debounceElapsedMs} / ${snapshot.debounceMs} ms`;
    this.elDbgLock.textContent = snapshot.isLocked
      ? `${snapshot.lockReason} (${snapshot.lockRemainingMs}ms)`
      : 'OFF';

    this.elDbgHandCount.textContent = String(analysis.handCount);
    this.elDbgPalmDist.textContent =
      analysis.palmDistance != null ? analysis.palmDistance.toFixed(3) : '--';
    this.elDbgVelocity.textContent = analysis.velocity.toFixed(3);
    this.elDbgVSpread.textContent =
      analysis.vSpreadRatio != null ? analysis.vSpreadRatio.toFixed(3) : '--';

    if (analysis.pointer) {
      this.elDbgPointer.textContent = `x: ${analysis.pointer.ndcX.toFixed(2)}, y: ${analysis.pointer.ndcY.toFixed(2)} (vx: ${analysis.pointerVelX.toFixed(2)})`;
    } else {
      this.elDbgPointer.textContent = 'x: --, y: --';
    }

    if (analysis.fingers) {
      const formatted = analysis.fingers
        .map((ext, i) => `${FINGER_NAMES[i]}:${ext ? '伸' : '曲'}`)
        .join('  ');
      this.elDbgFingers.textContent = formatted;
    } else {
      this.elDbgFingers.textContent = '[ - , - , - , - , - ]';
    }

    // Highlight matching gesture card
    this.gestureCards.forEach((card) => {
      const sim = card.dataset.sim;
      const isMatch =
        (sim === 'SHUFFLE_FIST' &&
          snapshot.currentState === GESTURE_STATE.SHUFFLE &&
          snapshot.subMode === SHUFFLE_SUBMODE.FIST) ||
        (sim === 'SHUFFLE_PALMS' &&
          snapshot.currentState === GESTURE_STATE.SHUFFLE &&
          snapshot.subMode === SHUFFLE_SUBMODE.PALMS_FACING) ||
        sim === snapshot.currentState;
      card.classList.toggle('active', isMatch);
    });
  }

  appendLog(event) {
    const li = document.createElement('li');
    li.className = 'log-item';
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const sub =
      event.subMode && event.subMode !== SHUFFLE_SUBMODE.NONE
        ? ` [${event.subMode}]`
        : '';
    li.innerHTML = `<span class="log-time">${time}</span> <span class="log-from">${event.from}</span> → <strong class="log-to">${event.to}${sub}</strong>`;
    this.elLogList.prepend(li);

    // Keep latest 30 entries
    while (this.elLogList.children.length > 30) {
      this.elLogList.lastElementChild?.remove();
    }
  }

  clearLog() {
    this.elLogList.innerHTML = '';
  }
}
