import { CameraController } from './vision/camera.js';
import { HandTracker } from './vision/handTracker.js';
import { GestureRecognizer, GESTURE_STATE } from './vision/gestureRecognizer.js';
import { GestureStateMachine } from './state/gestureStateMachine.js';
import { FallbackController } from './input/fallbackController.js';
import { DebugOverlay } from './ui/debugOverlay.js';
import { HudController } from './ui/hud.js';
import { TarotScene } from './three/tarotScene.js';

const workspaceEl = document.getElementById('workspace');
const videoEl = document.getElementById('webcam-video');
const canvasEl = document.getElementById('landmark-canvas');
const stageEl = document.getElementById('camera-stage');
const pipEl = document.getElementById('camera-pip');
const fallbackStageEl = document.getElementById('fallback-stage');
const fallbackReticleEl = document.getElementById('fallback-reticle');
const overlayEl = document.getElementById('stage-overlay');
const overlayTitleEl = document.getElementById('overlay-title');
const overlayMessageEl = document.getElementById('overlay-message');

// Reading preview panel elements
const readingPanelEl = document.getElementById('reading-panel');
const readingNumeralEl = document.getElementById('reading-numeral');
const readingElementEl = document.getElementById('reading-element');
const readingOrientationEl = document.getElementById('reading-orientation');
const readingTitleZhEl = document.getElementById('reading-title-zh');
const readingTitleEnEl = document.getElementById('reading-title-en');
const readingKeywordsEl = document.getElementById('reading-keywords');
const readingMeaningEl = document.getElementById('reading-meaning');
const readingAdviceEl = document.getElementById('reading-advice');
const btnReadingClose = document.getElementById('btn-reading-close');

const btnToggleCamera = document.getElementById('btn-toggle-camera');
const btnToggleFallback = document.getElementById('btn-toggle-fallback');
const btnToggleDebug = document.getElementById('btn-toggle-debug');
const btnUnlockState = document.getElementById('btn-unlock-state');
const btnOverlayCamera = document.getElementById('btn-overlay-camera');
const btnOverlayFallback = document.getElementById('btn-overlay-fallback');
const btnClearLog = document.getElementById('btn-clear-log');

const camera = new CameraController(videoEl);
const tracker = new HandTracker();
const recognizer = new GestureRecognizer();
const fsm = new GestureStateMachine({
  debounceMs: 300,
  transitionLockMs: 400,
  interpretLockMs: 1800,
});
const fallback = new FallbackController(stageEl, fallbackReticleEl);
const overlay = new DebugOverlay(canvasEl);
const hud = new HudController();

// Three.js 3D Tarot Scene
const tarotScene = new TarotScene(stageEl, {
  onCardRevealed: ({ card, isReversed }) => {
    showReadingPanel(card, isReversed);
  },
});

let mode = 'IDLE'; // 'IDLE' | 'CAMERA' | 'FALLBACK'
let isStartingCamera = false;
let latestAnalysis = {
  handCount: 0,
  rawGesture: GESTURE_STATE.IDLE,
  subMode: 'NONE',
  fingers: null,
  vSpreadRatio: null,
  palmDistance: null,
  velocity: 0,
  pointer: null,
  pointerVelX: 0,
  twoHandCenter: null,
  hands: [],
};

// FPS & Adaptive MediaPipe inference throttling
let fpsFrameCount = 0;
let fpsLastSample = performance.now();
let lastInferenceMs = 0;
let isTabHidden = document.hidden;
const INFERENCE_INTERVAL_MS = window.innerWidth <= 768 ? 48 : 33; // ~20fps mobile / ~30fps desktop

function showReadingPanel(card, isReversed) {
  const reading = isReversed ? card.reversed : card.upright;
  readingNumeralEl.textContent = card.numeral;
  readingElementEl.textContent = `${card.element}元素`;
  readingTitleZhEl.textContent = card.nameZh;
  readingTitleEnEl.textContent = card.nameEn.toUpperCase();
  readingOrientationEl.textContent = isReversed ? '逆位 · Reversed' : '正位 · Upright';
  readingOrientationEl.classList.toggle('reversed', isReversed);
  readingOrientationEl.classList.toggle('upright', !isReversed);
  readingKeywordsEl.textContent = reading.keywords;
  readingMeaningEl.textContent = reading.meaning;
  readingAdviceEl.textContent = reading.advice;
  readingPanelEl.classList.remove('hidden');
}

function hideReadingPanel() {
  readingPanelEl.classList.add('hidden');
}

fsm.onChange((event) => {
  hud.appendLog(event);
  tarotScene.onStateChange(event.to, event.subMode);
  if (event.to !== GESTURE_STATE.INTERPRET) {
    hideReadingPanel();
  }
});

function showOverlay(title, message) {
  overlayTitleEl.textContent = title;
  overlayMessageEl.textContent = message;
  overlayEl.classList.remove('hidden');
}

function hideOverlay() {
  overlayEl.classList.add('hidden');
}

async function startCameraMode() {
  if (isStartingCamera) return;
  isStartingCamera = true;

  try {
    fallback.setEnabled(false);
    fallbackStageEl.classList.add('hidden');
    showOverlay('正在启动摄像头...', '请在浏览器弹窗中允许摄像头权限。');

    await camera.start();
    showOverlay('正在初始化 MediaPipe...', '首次加载双手追踪模型可能需要几秒钟，请稍候...');

    await tracker.init((statusText) => {
      overlayMessageEl.textContent = statusText;
    });

    mode = 'CAMERA';
    recognizer.reset();
    pipEl.classList.remove('hidden');
    hideOverlay();
    btnToggleCamera.textContent = '关闭摄像头';
    btnToggleFallback.textContent = '鼠标/触控降级模式';
    hud.setModeBadge(`CAM · ${tracker.delegate}`);
  } catch (err) {
    console.error('[App] Camera startup error:', err);
    camera.stop();
    pipEl.classList.add('hidden');
    mode = 'IDLE';
    btnToggleCamera.textContent = '启动摄像头';
    showOverlay('摄像头启动失败', err.message || '请检查权限设置或切换降级模式。');
    hud.setModeBadge('ERROR');
  } finally {
    isStartingCamera = false;
  }
}

function stopCameraMode() {
  camera.stop();
  overlay.clear();
  pipEl.classList.add('hidden');
  mode = 'IDLE';
  btnToggleCamera.textContent = '启动摄像头';
  hud.setModeBadge('IDLE');
  showOverlay(
    '摄像头已关闭',
    '点击「启动摄像头」继续手势占卜，或切换「无摄像头降级模式」体验 3D 交互。'
  );
}

function enableFallbackMode() {
  camera.stop();
  overlay.clear();
  pipEl.classList.add('hidden');
  mode = 'FALLBACK';
  fallback.setEnabled(true);
  fallbackStageEl.classList.remove('hidden');
  hideOverlay();
  btnToggleCamera.textContent = '启动摄像头';
  btnToggleFallback.textContent = '降级模式运行中';
  hud.setModeBadge('FALLBACK');
}

// Button bindings
btnToggleCamera.addEventListener('click', () => {
  if (mode === 'CAMERA') stopCameraMode();
  else startCameraMode();
});

btnOverlayCamera.addEventListener('click', () => startCameraMode());
btnToggleFallback.addEventListener('click', () => enableFallbackMode());
btnOverlayFallback.addEventListener('click', () => enableFallbackMode());

btnToggleDebug.addEventListener('click', () => {
  const collapsed = workspaceEl.classList.toggle('debug-collapsed');
  btnToggleDebug.textContent = collapsed ? '显示遥测面板' : '隐藏遥测面板';
  // Resize Three.js canvas after grid reflow
  requestAnimationFrame(() => tarotScene.resize());
});

btnUnlockState.addEventListener('click', () => {
  hideReadingPanel();
  fsm.reset(performance.now());
});

btnReadingClose.addEventListener('click', () => {
  hideReadingPanel();
  fsm.reset(performance.now());
});

btnClearLog.addEventListener('click', () => {
  hud.clearLog();
});

// Clicking any gesture card in the bottom strip triggers simulation
document.querySelectorAll('.gesture-card').forEach((card) => {
  card.addEventListener('click', () => {
    const simKey = card.dataset.sim;
    if (!simKey) return;
    if (mode === 'IDLE') {
      enableFallbackMode();
    }
    if (mode === 'FALLBACK') {
      fallback.triggerSimulation(simKey, 450);
    }
  });
});

// Pause rendering & MediaPipe inference when tab is hidden (0% background CPU/GPU)
document.addEventListener('visibilitychange', () => {
  isTabHidden = document.hidden;
  if (!isTabHidden) {
    tarotScene.clock.getDelta(); // reset delta spike after returning
  }
});

// Main animation loop (60fps Three.js + throttled 20-30Hz MediaPipe inference)
function tick(nowMs) {
  requestAnimationFrame(tick);
  if (isTabHidden) return;

  // FPS measurement
  fpsFrameCount += 1;
  if (nowMs - fpsLastSample >= 500) {
    const fps = (fpsFrameCount * 1000) / (nowMs - fpsLastSample);
    hud.setFps(fps);
    fpsFrameCount = 0;
    fpsLastSample = nowMs;
  }

  if (mode === 'CAMERA' && camera.isRunning && tracker.isReady) {
    overlay.resizeToMatch(pipEl);
    if (nowMs - lastInferenceMs >= INFERENCE_INTERVAL_MS) {
      lastInferenceMs = nowMs;
      const result = tracker.detectForVideo(videoEl, nowMs);
      if (result) {
        latestAnalysis = recognizer.analyze(result, nowMs);
        const snapshot = fsm.update(latestAnalysis, nowMs);
        overlay.render(latestAnalysis, snapshot.currentState);
        hud.update(snapshot, latestAnalysis, tarotScene.getDeckSelectionStatus());
      }
    } else {
      const snapshot = fsm.getSnapshot(nowMs, fsm.pendingState || 'IDLE');
      hud.elLockStatus.textContent = snapshot.isLocked
        ? `锁定 ${snapshot.lockRemainingMs}ms`
        : '未锁定';
    }
  } else if (mode === 'FALLBACK') {
    latestAnalysis = fallback.sample(nowMs);
    const snapshot = fsm.update(latestAnalysis, nowMs);
    hud.update(snapshot, latestAnalysis, tarotScene.getDeckSelectionStatus());
  }

  // Always render the 3D scene smoothly at 60fps
  tarotScene.render(latestAnalysis, fsm.currentState, fsm.subMode, fsm.pendingState);
}

window.addEventListener('resize', () => {
  tarotScene.resize();
  if (!pipEl.classList.contains('hidden')) {
    overlay.resizeToMatch(pipEl);
  }
});

requestAnimationFrame(tick);
