import * as THREE from 'three';
import MAJOR_ARCANA_LIST from '../data/majorArcana.json';
import { createCardBackTexture, createCardFrontTexture } from './cardTextures.js';
import { GESTURE_STATE, SHUFFLE_SUBMODE } from '../vision/gestureRecognizer.js';

const CARD_WIDTH = 1.22;
const CARD_HEIGHT = 2.1;
const CARD_THICKNESS = 0.042;
const _chargeTarget = new THREE.Vector3(0, 0.22, 2.55);

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * 3D Tarot Deck with 22 Major Arcana cards and smooth Lerp choreography across
 * IDLE, SHUFFLE (FIST / PALMS_FACING), SPREAD, SELECT_DRAG, and INTERPRET.
 */
export class TarotDeck3D {
  /**
   * @param {{ onCardRevealed?: (info: { card: any, isReversed: boolean }) => void }} [callbacks]
   */
  constructor(callbacks = {}) {
    this.group = new THREE.Group();
    this.callbacks = callbacks;

    this.cards = [];
    this.deckOrder = []; // indices into this.cards

    this.state = GESTURE_STATE.IDLE;
    this.subMode = SHUFFLE_SUBMODE.NONE;

    this.scrollPos = 10.5; // continuous index into the 22-card fan
    this.selectedSlot = 10; // integer slot in deckOrder
    this.grabbedSlot = -1; // -1 = browsing fan; >= 0 = card pulled out & locked for telekinetic drag / interpret
    this.steadyHoverTime = 0; // seconds hovering steadily on a card before auto-grabbing
    this.revealedCardIndex = -1;
    this.isRevealedReversed = false;

    this.dragTarget = new THREE.Vector3(0, 0, 2.2);
    this.particleTimer = 0;

    this.#buildDeck();
  }

  #buildDeck() {
    const geometry = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_THICKNESS);
    const backTex = createCardBackTexture();

    // Share one card-back material and one dark placeholder front material across all 22 cards.
    // Individual high-res front textures are generated lazily ONLY when a card is revealed!
    this.sharedBackMat = new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.42,
      metalness: 0.28,
      emissive: new THREE.Color('#2a1d4f'),
      emissiveIntensity: 0.14,
    });

    this.sharedPlaceholderFrontMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#120f26'),
      roughness: 0.4,
      metalness: 0.2,
    });

    MAJOR_ARCANA_LIST.forEach((data, idx) => {
      const edgeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#d4af37'),
        emissive: new THREE.Color('#c9972c'),
        emissiveIntensity: 0.35,
        metalness: 0.85,
        roughness: 0.25,
      });

      // BoxGeometry faces: +X, -X, +Y, -Y, +Z (back facing camera), -Z (front revealed on Y-flip)
      const materials = [
        edgeMat,
        edgeMat,
        edgeMat,
        edgeMat,
        this.sharedBackMat,
        this.sharedPlaceholderFrontMat,
      ];
      const mesh = new THREE.Mesh(geometry, materials);

      // Initial stack position
      mesh.position.set(0, 0, -idx * (CARD_THICKNESS + 0.004));

      this.group.add(mesh);
      this.cards.push({
        id: data.id,
        data,
        mesh,
        edgeMat,
        frontMat: null,
        targetPos: new THREE.Vector3(0, 0, 0),
        targetRot: new THREE.Euler(0, 0, 0),
        targetScale: 1,
        orbitPhase: (idx / MAJOR_ARCANA_LIST.length) * Math.PI * 2,
        orbitRadius: 1.55 + (idx % 4) * 0.24,
        orbitHeight: ((idx % 7) - 3) * 0.34,
      });
      this.deckOrder.push(idx);
    });
  }

  /**
   * Lazily generate and bind a card's front face texture only when it is about to flip.
   */
  #ensureCardFrontLoaded(cardObj) {
    if (!cardObj || cardObj.frontMat) return;
    const frontTex = createCardFrontTexture(cardObj.data);
    cardObj.frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      roughness: 0.36,
      metalness: 0.2,
      emissive: new THREE.Color(cardObj.data.accent),
      emissiveIntensity: 0.08,
    });
    cardObj.mesh.material[5] = cardObj.frontMat;
  }

  /**
   * Fisher-Yates shuffle the logical deck order.
   */
  shuffleOrder() {
    for (let i = this.deckOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deckOrder[i], this.deckOrder[j]] = [this.deckOrder[j], this.deckOrder[i]];
    }
  }

  /**
   * Handle FSM state transitions cleanly.
   */
  onStateChange(newState, newSubMode, magicParticles) {
    const prevState = this.state;
    this.state = newState;
    this.subMode = newSubMode || SHUFFLE_SUBMODE.NONE;

    if (newState === GESTURE_STATE.SHUFFLE && prevState !== GESTURE_STATE.SHUFFLE) {
      this.shuffleOrder();
      this.revealedCardIndex = -1;
      this.grabbedSlot = -1;
      this.steadyHoverTime = 0;
    }

    if (newState === GESTURE_STATE.SPREAD) {
      this.revealedCardIndex = -1;
      this.grabbedSlot = -1;
      this.steadyHoverTime = 0;
      this.scrollPos = (this.deckOrder.length - 1) * 0.5;
      this.selectedSlot = Math.round(this.scrollPos);
    }

    if (newState === GESTURE_STATE.SELECT_DRAG && prevState !== GESTURE_STATE.SELECT_DRAG) {
      this.grabbedSlot = -1;
      this.steadyHoverTime = 0;
    }

    if (newState === GESTURE_STATE.INTERPRET) {
      const slot =
        this.grabbedSlot >= 0
          ? this.grabbedSlot
          : clamp(Math.round(this.scrollPos), 0, this.deckOrder.length - 1);
      this.selectedSlot = slot;
      this.grabbedSlot = slot;
      this.revealedCardIndex = this.deckOrder[slot];
      this.isRevealedReversed = Math.random() < 0.38;

      if (magicParticles) {
        magicParticles.emitBurst(0, 0.15, 2.6, 155);
      }

      const cardObj = this.cards[this.revealedCardIndex];
      this.#ensureCardFrontLoaded(cardObj);
      if (cardObj && this.callbacks.onCardRevealed) {
        this.callbacks.onCardRevealed({
          card: cardObj.data,
          isReversed: this.isRevealedReversed,
        });
      }
    }

    if (newState === GESTURE_STATE.IDLE) {
      this.revealedCardIndex = -1;
      this.grabbedSlot = -1;
      this.steadyHoverTime = 0;
    }
  }

  /**
   * Frame update for all 22 cards.
   */
  update(
    dt,
    elapsed,
    analysis,
    fsmState,
    fsmSubMode,
    magicParticles,
    pendingState = null,
    isPortrait = false
  ) {
    this.state = fsmState;
    this.subMode = fsmSubMode || SHUFFLE_SUBMODE.NONE;

    const count = this.deckOrder.length;
    const pointer = analysis?.pointer || null;
    const pointerVelX = analysis?.pointerVelX || 0;
    const isChargingInterpret = pendingState === GESTURE_STATE.INTERPRET;

    // Handle browsing vs grabbing (隔空拿出控牌) in SELECT_DRAG
    if (this.state === GESTURE_STATE.SELECT_DRAG && pointer) {
      if (isChargingInterpret) {
        // Freeze selection immediately while user opens fingers into V-sign!
        if (this.grabbedSlot < 0) {
          this.grabbedSlot = this.selectedSlot;
        }
        this.dragTarget.lerp(_chargeTarget, Math.min(1, dt * 6));
      } else if (this.grabbedSlot < 0) {
        // Browsing mode: scroll the fan smoothly with horizontal hand motion
        if (Math.abs(pointerVelX) > 0.14) {
          this.scrollPos -= pointerVelX * dt * 6.5;
          this.steadyHoverTime = 0;
        } else {
          const targetByPos = pointer.x * (count - 1);
          this.scrollPos = lerp(this.scrollPos, targetByPos, Math.min(1, dt * 1.1));
          this.steadyHoverTime += dt;
        }
        this.scrollPos = clamp(this.scrollPos, 0, count - 1);
        this.selectedSlot = Math.round(this.scrollPos);

        // Pull card out into telekinetic control when holding steady for 0.35s OR lifting fingers up
        if (this.steadyHoverTime >= 0.35 || pointer.ndcY > 0.16) {
          this.grabbedSlot = this.selectedSlot;
        }
      } else {
        // Grabbed / Telekinetic Drag mode: card stays locked and follows two-finger midpoint!
        this.selectedSlot = this.grabbedSlot;
        this.dragTarget.set(
          clamp(pointer.ndcX * 2.8, -3.2, 3.2),
          clamp(pointer.ndcY * 1.55 + 0.18, -1.5, 1.85),
          2.45
        );

        // Fast horizontal flick releases the grabbed card back to browsing
        if (Math.abs(pointerVelX) > 1.15) {
          this.grabbedSlot = -1;
          this.steadyHoverTime = 0;
        }
      }
    }

    // Particle emission cadence during SHUFFLE
    this.particleTimer += dt;
    const shouldEmitShuffleDust =
      this.state === GESTURE_STATE.SHUFFLE && this.particleTimer > 0.025 && magicParticles;
    if (shouldEmitShuffleDust) {
      this.particleTimer = 0;
    }

    const palmSpan = clamp((analysis?.palmDistance ?? 0.36) * 8.5, 1.8, 4.8);
    const twoHandCenterY = analysis?.twoHandCenter
      ? -(analysis.twoHandCenter.y * 2 - 1) * 1.4
      : 0;
    const fistCenterX = pointer ? clamp(pointer.ndcX * 1.8, -2.2, 2.2) : 0;
    const fistCenterY = pointer ? clamp(pointer.ndcY * 1.1, -1.2, 1.2) : 0;

    for (let slot = 0; slot < count; slot++) {
      const cardIdx = this.deckOrder[slot];
      const card = this.cards[cardIdx];
      let lerpSpeed = 6.5;
      let edgeGlow = 0.35;

      if (this.state === GESTURE_STATE.IDLE) {
        // Neat floating mystic stack
        const zOffset = -slot * (CARD_THICKNESS + 0.004);
        const breathe = Math.sin(elapsed * 1.6 + slot * 0.08) * 0.08;
        card.targetPos.set(0, breathe, zOffset);
        card.targetRot.set(
          Math.sin(elapsed * 0.7) * 0.04,
          Math.sin(elapsed * 0.5) * 0.12,
          0
        );
        card.targetScale = 1.0;
        edgeGlow = 0.3 + Math.sin(elapsed * 2 + slot * 0.2) * 0.12;
      } else if (this.state === GESTURE_STATE.SHUFFLE) {
        lerpSpeed = 9.5;
        if (this.subMode === SHUFFLE_SUBMODE.PALMS_FACING) {
          // Two-hand braided figure-8 flying cards between left & right palms
          const t = elapsed * 3.4 + slot * 0.42;
          const x = Math.sin(t) * palmSpan;
          const y = twoHandCenterY + Math.sin(t * 2) * 0.75 + ((slot % 3) - 1) * 0.18;
          const z = Math.cos(t) * 1.05;

          card.targetPos.set(x, y, z);
          card.targetRot.set(
            Math.cos(t * 2) * 0.35,
            Math.cos(t) * 0.85,
            -Math.cos(t) * 0.45
          );
          card.targetScale = 0.88;
          edgeGlow = 1.05;

          if (shouldEmitShuffleDust && slot % 5 === 0) {
            magicParticles.spawn(
              card.mesh.position.x,
              card.mesh.position.y,
              card.mesh.position.z,
              (Math.random() - 0.5) * 0.8,
              (Math.random() - 0.5) * 0.8,
              (Math.random() - 0.5) * 0.5,
              slot % 2 === 0 ? '#ffe082' : '#c084fc',
              0.6
            );
          }
        } else {
          // Single-hand FIST: high-speed swirling vortex orbit around fist center
          const angle = elapsed * 4.6 + card.orbitPhase;
          const r = card.orbitRadius + Math.sin(elapsed * 3 + slot) * 0.2;
          const x = fistCenterX + Math.cos(angle) * r;
          const z = Math.sin(angle) * r * 0.9;
          const y = fistCenterY + card.orbitHeight + Math.sin(elapsed * 4 + slot * 0.5) * 0.25;

          card.targetPos.set(x, y, z);
          card.targetRot.set(
            Math.sin(angle) * 0.25,
            -angle + Math.PI * 0.5,
            Math.cos(angle) * 0.22
          );
          card.targetScale = 0.9;
          edgeGlow = 1.25;

          if (shouldEmitShuffleDust && slot % 4 === 0) {
            magicParticles.spawn(
              card.mesh.position.x,
              card.mesh.position.y,
              card.mesh.position.z,
              -Math.sin(angle) * 0.9,
              0.35,
              Math.cos(angle) * 0.9,
              '#ffd970',
              0.72
            );
          }
        }
      } else if (this.state === GESTURE_STATE.SPREAD) {
        // Smooth 3D semi-circular suspended fan arc (tighter horizontal radius on mobile portrait)
        const norm = (slot / (count - 1)) * 2 - 1; // -1 .. +1
        const arcAngle = norm * (isPortrait ? 0.92 : 1.15);
        const arcRadius = isPortrait ? 3.5 : 4.6;
        const x = Math.sin(arcAngle) * arcRadius;
        const z = Math.cos(arcAngle) * arcRadius - (isPortrait ? 3.2 : 4.1);
        const y = -Math.abs(norm) * 0.45 + Math.sin(elapsed * 2.1 + slot * 0.35) * 0.08;

        card.targetPos.set(x, y, z);
        card.targetRot.set(0.06, -arcAngle * 0.85, -norm * 0.14);
        card.targetScale = isPortrait ? 0.86 : 0.94;
        edgeGlow = 0.48 + Math.sin(elapsed * 2.6 + slot * 0.3) * 0.25;
      } else if (this.state === GESTURE_STATE.SELECT_DRAG) {
        const isGrabbed = slot === this.grabbedSlot;
        const isFocused = slot === this.selectedSlot;

        if (isGrabbed) {
          // Telekinetic levitation following index+middle midpoint with smooth Lerp damping
          lerpSpeed = 8.5;
          card.targetPos.copy(this.dragTarget);
          const tiltY = isChargingInterpret ? 0 : clamp(pointerVelX * 0.35, -0.42, 0.42);
          const tiltX = isChargingInterpret
            ? 0
            : clamp((this.dragTarget.y - card.mesh.position.y) * 0.35, -0.25, 0.25);
          card.targetRot.set(tiltX, tiltY, -tiltY * 0.35);
          card.targetScale = isChargingInterpret ? 1.2 : 1.14;
          edgeGlow = isChargingInterpret ? 2.4 + Math.sin(elapsed * 14) * 0.4 : 1.85;
        } else {
          // Fan arc cards: center-focused card lifts forward & glows while browsing
          const rel = slot - this.scrollPos;
          const arcAngle = clamp(rel * 0.14, -1.35, 1.35);
          const arcRadius = 5.0;
          const x = Math.sin(arcAngle) * arcRadius;
          const baseZ = Math.cos(arcAngle) * arcRadius - (this.grabbedSlot >= 0 ? 5.3 : 4.5);
          const focusBoostZ = isFocused && this.grabbedSlot < 0 ? 0.95 : 0;
          const focusBoostY = isFocused && this.grabbedSlot < 0 ? 0.35 : 0;
          const y =
            -0.35 -
            Math.abs(arcAngle) * 0.35 +
            focusBoostY +
            Math.sin(elapsed * 1.8 + slot * 0.3) * 0.05;

          card.targetPos.set(x, y, baseZ + focusBoostZ);
          card.targetRot.set(0.04, -arcAngle * 0.82, -arcAngle * 0.12);
          card.targetScale = isFocused && this.grabbedSlot < 0 ? 1.04 : 0.86;
          edgeGlow = isFocused && this.grabbedSlot < 0 ? 1.35 : 0.32;
        }
      } else if (this.state === GESTURE_STATE.INTERPRET) {
        const isRevealed = cardIdx === this.revealedCardIndex;

        if (isRevealed) {
          lerpSpeed = 5.5;
          // On portrait phones, lift the revealed card into the upper half above the bottom reading sheet
          const baseY = isPortrait ? 1.35 : 0.18;
          const floatY = baseY + Math.sin(elapsed * 2.2) * 0.07;
          card.targetPos.set(0, floatY, isPortrait ? 2.1 : 2.55);
          // Flip Y to PI to reveal front face; rotate Z by PI if reversed (逆位)
          card.targetRot.set(
            Math.sin(elapsed * 1.4) * 0.05,
            Math.PI + Math.sin(elapsed * 0.9) * 0.1,
            this.isRevealedReversed ? Math.PI : 0
          );
          card.targetScale = isPortrait ? 1.12 : 1.28;
          edgeGlow = 2.0 + Math.sin(elapsed * 4) * 0.35;
        } else {
          // Dimmed background ring for other cards
          const norm = (slot / (count - 1)) * 2 - 1;
          const arcAngle = norm * 1.25;
          const arcRadius = 5.8;
          card.targetPos.set(
            Math.sin(arcAngle) * arcRadius,
            -0.85,
            Math.cos(arcAngle) * arcRadius - 7.0
          );
          card.targetRot.set(0, -arcAngle * 0.8, 0);
          card.targetScale = 0.75;
          edgeGlow = 0.15;
        }
      }

      // Smooth Lerp damping for position, rotation, scale, and glow
      const alpha = Math.min(1, dt * lerpSpeed);
      card.mesh.position.lerp(card.targetPos, alpha);
      card.mesh.rotation.x = lerp(card.mesh.rotation.x, card.targetRot.x, alpha);
      card.mesh.rotation.y = lerp(card.mesh.rotation.y, card.targetRot.y, alpha);
      card.mesh.rotation.z = lerp(card.mesh.rotation.z, card.targetRot.z, alpha);

      const nextScale = lerp(card.mesh.scale.x, card.targetScale, alpha);
      card.mesh.scale.setScalar(nextScale);

      card.edgeMat.emissiveIntensity = lerp(
        card.edgeMat.emissiveIntensity,
        edgeGlow,
        Math.min(1, dt * 6)
      );
    }
  }

  getSelectedCardData() {
    const slot = clamp(this.selectedSlot, 0, this.deckOrder.length - 1);
    return this.cards[this.deckOrder[slot]]?.data || null;
  }

  dispose() {
    if (this.cards.length > 0) {
      this.cards[0].mesh.geometry.dispose();
    }
    this.sharedBackMat?.dispose();
    this.sharedPlaceholderFrontMat?.dispose();
    this.cards.forEach((c) => {
      c.edgeMat.dispose();
      c.frontMat?.dispose();
    });
  }
}
