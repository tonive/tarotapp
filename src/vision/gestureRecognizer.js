/**
 * Pure geometric gesture recognizer operating on MediaPipe 21-point hand landmarks.
 */

export const GESTURE_STATE = Object.freeze({
  IDLE: 'IDLE',
  SHUFFLE: 'SHUFFLE',
  SPREAD: 'SPREAD',
  SELECT_DRAG: 'SELECT_DRAG',
  INTERPRET: 'INTERPRET',
});

export const SHUFFLE_SUBMODE = Object.freeze({
  NONE: 'NONE',
  FIST: 'FIST',
  PALMS_FACING: 'PALMS_FACING',
});

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function getPalmCenter(lm) {
  const pts = [lm[0], lm[5], lm[9], lm[13], lm[17]];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
    z += p.z || 0;
  }
  return { x: x / pts.length, y: y / pts.length, z: z / pts.length };
}

/**
 * Evaluate which of the 5 fingers are extended using scale-invariant ratios.
 * @param {Array<{x:number, y:number, z:number}>} lm
 */
function analyzeFingers(lm) {
  const wrist = lm[0];
  const palmScale = Math.max(dist2D(wrist, lm[9]), 0.001);

  // Thumb: compare tip distance to pinky MCP vs IP joint distance + distance from index MCP
  const thumbExtended =
    dist2D(lm[4], lm[17]) > dist2D(lm[3], lm[17]) * 1.06 &&
    dist2D(lm[4], lm[5]) > palmScale * 0.42;

  const isExtended = (mcpIdx, pipIdx, tipIdx) => {
    const wristToTip = dist2D(wrist, lm[tipIdx]);
    const wristToPip = dist2D(wrist, lm[pipIdx]);
    const mcpToTip = dist2D(lm[mcpIdx], lm[tipIdx]);
    const mcpToPip = dist2D(lm[mcpIdx], lm[pipIdx]);
    return wristToTip > wristToPip * 1.1 && mcpToTip > mcpToPip * 1.15;
  };

  const isCurled = (mcpIdx, pipIdx, tipIdx) => {
    const wristToTip = dist2D(wrist, lm[tipIdx]);
    const wristToPip = dist2D(wrist, lm[pipIdx]);
    return wristToTip < wristToPip * 1.05;
  };

  const index = isExtended(5, 6, 8);
  const middle = isExtended(9, 10, 12);
  const ring = isExtended(13, 14, 16);
  const pinky = isExtended(17, 18, 20);

  const indexCurled = isCurled(5, 6, 8);
  const middleCurled = isCurled(9, 10, 12);
  const ringCurled = isCurled(13, 14, 16);
  const pinkyCurled = isCurled(17, 18, 20);

  const vSpreadRatio = dist2D(lm[8], lm[12]) / palmScale;

  return {
    palmScale,
    extended: {
      thumb: thumbExtended,
      index,
      middle,
      ring,
      pinky,
    },
    extendedArray: [thumbExtended, index, middle, ring, pinky],
    extendedCount: [thumbExtended, index, middle, ring, pinky].filter(Boolean).length,
    fourFingersCurled: indexCurled && middleCurled && ringCurled && pinkyCurled,
    vSpreadRatio,
  };
}

export class GestureRecognizer {
  constructor() {
    this.prevPalmCenter = null;
    this.prevPointer = null;
    this.prevTimestamp = 0;
    this.smoothedVelocity = 0;
    this.smoothedPointerVelX = 0;
    this.lastTwoFingerGesture = null; // hysteresis between SELECT_DRAG and INTERPRET
  }

  reset() {
    this.prevPalmCenter = null;
    this.prevPointer = null;
    this.prevTimestamp = 0;
    this.smoothedVelocity = 0;
    this.smoothedPointerVelX = 0;
    this.lastTwoFingerGesture = null;
  }

  /**
   * Recognize raw gesture & extract telemetry from MediaPipe HandLandmarkerResult.
   * @param {import('@mediapipe/tasks-vision').HandLandmarkerResult | null} result
   * @param {number} timestampMs
   */
  analyze(result, timestampMs) {
    const hands = result?.landmarks || [];
    const dtSec =
      this.prevTimestamp > 0 ? Math.max((timestampMs - this.prevTimestamp) / 1000, 0.008) : 0.016;
    this.prevTimestamp = timestampMs;

    if (hands.length === 0) {
      this.prevPalmCenter = null;
      this.prevPointer = null;
      this.smoothedVelocity *= 0.7;
      this.smoothedPointerVelX *= 0.7;
      return {
        handCount: 0,
        rawGesture: GESTURE_STATE.IDLE,
        subMode: SHUFFLE_SUBMODE.NONE,
        fingers: null,
        vSpreadRatio: null,
        palmDistance: null,
        velocity: 0,
        pointer: null,
        pointerVelX: 0,
        twoHandCenter: null,
        hands: [],
      };
    }

    const handAnalyses = hands.map((lm) => ({
      landmarks: lm,
      center: getPalmCenter(lm),
      fingers: analyzeFingers(lm),
    }));

    // Primary hand = first detected hand
    const primary = handAnalyses[0];

    // Compute primary hand movement speed (normalized units / sec)
    if (this.prevPalmCenter) {
      const instantVel = dist2D(primary.center, this.prevPalmCenter) / dtSec;
      this.smoothedVelocity = this.smoothedVelocity * 0.72 + instantVel * 0.28;
    } else {
      this.smoothedVelocity = 0;
    }
    this.prevPalmCenter = primary.center;

    // Mirror X coordinate so right hand movement maps to right on screen
    const indexTip = primary.landmarks[8];
    const middleTip = primary.landmarks[12];
    const rawPointerX = 1 - (indexTip.x + middleTip.x) * 0.5;
    const rawPointerY = (indexTip.y + middleTip.y) * 0.5;
    const pointer = {
      x: rawPointerX,
      y: rawPointerY,
      ndcX: rawPointerX * 2 - 1,
      ndcY: -(rawPointerY * 2 - 1),
    };

    if (this.prevPointer) {
      const instantVx = (pointer.x - this.prevPointer.x) / dtSec;
      this.smoothedPointerVelX = this.smoothedPointerVelX * 0.65 + instantVx * 0.35;
    } else {
      this.smoothedPointerVelX = 0;
    }
    this.prevPointer = pointer;

    // 1. Check Two-Hand Palms Facing Shuffle (highest priority when 2 hands are open/active)
    let palmDistance = null;
    let twoHandCenter = null;
    if (handAnalyses.length >= 2) {
      const h1 = handAnalyses[0];
      const h2 = handAnalyses[1];
      palmDistance = dist2D(h1.center, h2.center);
      twoHandCenter = {
        x: 1 - (h1.center.x + h2.center.x) * 0.5,
        y: (h1.center.y + h2.center.y) * 0.5,
      };

      const verticalAligned = Math.abs(h1.center.y - h2.center.y) < 0.3;
      const reasonableGap = palmDistance > 0.08 && palmDistance < 0.88;
      const bothHandsActive =
        h1.fingers.extendedCount >= 3 && h2.fingers.extendedCount >= 3;

      if (verticalAligned && reasonableGap && bothHandsActive) {
        return {
          handCount: handAnalyses.length,
          rawGesture: GESTURE_STATE.SHUFFLE,
          subMode: SHUFFLE_SUBMODE.PALMS_FACING,
          fingers: primary.fingers.extendedArray,
          vSpreadRatio: primary.fingers.vSpreadRatio,
          palmDistance,
          velocity: this.smoothedVelocity,
          pointer,
          pointerVelX: this.smoothedPointerVelX,
          twoHandCenter,
          hands: handAnalyses,
        };
      }
    }

    // 2. Classify single-hand gesture (check primary hand first, then secondary if primary is neutral)
    let rawGesture = GESTURE_STATE.IDLE;
    let subMode = SHUFFLE_SUBMODE.NONE;
    let activeHand = primary;

    for (const h of handAnalyses) {
      const classified = this.#classifySingleHand(h.fingers, this.smoothedVelocity);
      if (classified.gesture !== GESTURE_STATE.IDLE) {
        rawGesture = classified.gesture;
        subMode = classified.subMode;
        activeHand = h;
        break;
      }
    }

    return {
      handCount: handAnalyses.length,
      rawGesture,
      subMode,
      fingers: activeHand.fingers.extendedArray,
      vSpreadRatio: activeHand.fingers.vSpreadRatio,
      palmDistance,
      velocity: this.smoothedVelocity,
      pointer,
      pointerVelX: this.smoothedPointerVelX,
      twoHandCenter,
      hands: handAnalyses,
    };
  }

  #classifySingleHand(fingers, velocity) {
    const { extended, fourFingersCurled, vSpreadRatio } = fingers;

    // A. Fist -> SHUFFLE (FIST)
    if (fourFingersCurled && !extended.thumb) {
      this.lastTwoFingerGesture = null;
      return { gesture: GESTURE_STATE.SHUFFLE, subMode: SHUFFLE_SUBMODE.FIST };
    }

    // B. Two-finger gestures: Index + Middle extended, Ring + Pinky curled
    if (extended.index && extended.middle && !extended.ring && !extended.pinky) {
      // Hysteresis thresholds to separate V-sign (INTERPRET) from closed two fingers (SELECT_DRAG)
      const enterInterpretThreshold = 0.34;
      const exitInterpretThreshold = 0.27;

      let isVSign;
      if (this.lastTwoFingerGesture === GESTURE_STATE.INTERPRET) {
        isVSign = vSpreadRatio >= exitInterpretThreshold;
      } else {
        isVSign = vSpreadRatio >= enterInterpretThreshold;
      }

      if (isVSign) {
        this.lastTwoFingerGesture = GESTURE_STATE.INTERPRET;
        return { gesture: GESTURE_STATE.INTERPRET, subMode: SHUFFLE_SUBMODE.NONE };
      } else {
        this.lastTwoFingerGesture = GESTURE_STATE.SELECT_DRAG;
        return { gesture: GESTURE_STATE.SELECT_DRAG, subMode: SHUFFLE_SUBMODE.NONE };
      }
    }

    this.lastTwoFingerGesture = null;

    // C. Open Palm (all 5 fingers extended & relatively still) -> SPREAD
    if (
      extended.thumb &&
      extended.index &&
      extended.middle &&
      extended.ring &&
      extended.pinky
    ) {
      // Allow spread when hand is steady (velocity < 0.75 normalized units/sec)
      if (velocity < 0.75) {
        return { gesture: GESTURE_STATE.SPREAD, subMode: SHUFFLE_SUBMODE.NONE };
      }
    }

    return { gesture: GESTURE_STATE.IDLE, subMode: SHUFFLE_SUBMODE.NONE };
  }
}
