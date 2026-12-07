import * as THREE from 'three';
import { createGlowSpriteTexture } from './cardTextures.js';

const _leftAnchor = new THREE.Vector3();
const _rightAnchor = new THREE.Vector3();

/**
 * 3D luminous mystic cursor mapping hand pointer coordinates into the 3D scene,
 * plus dual palm anchor rings when two-hand palm shuffling is active.
 */
export class HandCursor3D {
  constructor() {
    this.group = new THREE.Group();

    // Primary luminous orb
    const spriteMat = new THREE.SpriteMaterial({
      map: createGlowSpriteTexture(),
      color: new THREE.Color('#ffe599'),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.orb = new THREE.Sprite(spriteMat);
    this.orb.scale.set(0.75, 0.75, 1);
    this.orb.visible = false;
    this.group.add(this.orb);

    // Subtle outer halo ring
    const ringGeo = new THREE.RingGeometry(0.18, 0.22, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf7d57a,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.visible = false;
    this.group.add(this.ring);

    // Two-palm anchor rings for SHUFFLE (PALMS_FACING)
    this.leftPalmRing = this.#createPalmRing(0xf7d57a);
    this.rightPalmRing = this.#createPalmRing(0xb794f4);
    this.group.add(this.leftPalmRing, this.rightPalmRing);

    this.targetPos = new THREE.Vector3(0, 0, 2.2);
    this.currentPos = new THREE.Vector3(0, 0, 2.2);
    this.trailAccum = 0;
  }

  #createPalmRing(colorHex) {
    const geo = new THREE.RingGeometry(0.42, 0.48, 40);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    return mesh;
  }

  /**
   * Update 3D cursor position and visual tint based on gesture state.
   */
  update(analysis, state, subMode, dt, elapsed, magicParticles) {
    const hasPointer = Boolean(analysis?.pointer && analysis.handCount > 0);

    if (hasPointer) {
      const worldX = analysis.pointer.ndcX * 4.4;
      const worldY = analysis.pointer.ndcY * 2.7;
      this.targetPos.set(worldX, worldY, 2.2);
      this.currentPos.lerp(this.targetPos, Math.min(1, dt * 14));

      this.orb.visible = true;
      this.ring.visible = true;
      this.orb.position.copy(this.currentPos);
      this.ring.position.copy(this.currentPos);
      this.ring.rotation.z = elapsed * 1.4;

      const pulse = 1 + Math.sin(elapsed * 5) * 0.12;
      this.ring.scale.setScalar(pulse);

      // Tint orb by current FSM state
      if (state === 'INTERPRET') {
        this.orb.material.color.set('#d8b4fe');
        this.ring.material.color.set('#c084fc');
      } else if (state === 'SELECT_DRAG') {
        this.orb.material.color.set('#7dd3fc');
        this.ring.material.color.set('#38bdf8');
      } else {
        this.orb.material.color.set('#ffe599');
        this.ring.material.color.set('#f7d57a');
      }

      // Emit subtle cursor stardust trail
      this.trailAccum += dt;
      if (this.trailAccum > 0.045 && magicParticles) {
        this.trailAccum = 0;
        const hex = state === 'SELECT_DRAG' ? '#7dd3fc' : '#ffe28a';
        magicParticles.spawn(
          this.currentPos.x + (Math.random() - 0.5) * 0.14,
          this.currentPos.y + (Math.random() - 0.5) * 0.14,
          this.currentPos.z - 0.1,
          (Math.random() - 0.5) * 0.3,
          0.15 + Math.random() * 0.25,
          (Math.random() - 0.5) * 0.2,
          hex,
          0.45
        );
      }
    } else {
      this.orb.visible = false;
      this.ring.visible = false;
    }

    // Two-palm anchor rings in SHUFFLE (PALMS_FACING)
    if (state === 'SHUFFLE' && subMode === 'PALMS_FACING') {
      const span = Math.max(1.8, Math.min(4.8, (analysis?.palmDistance ?? 0.36) * 8.5));
      const cy = analysis?.twoHandCenter ? -(analysis.twoHandCenter.y * 2 - 1) * 1.6 : 0;

      this.leftPalmRing.visible = true;
      this.rightPalmRing.visible = true;
      _leftAnchor.set(-span, cy, 0.3);
      _rightAnchor.set(span, cy, 0.3);
      this.leftPalmRing.position.lerp(_leftAnchor, Math.min(1, dt * 10));
      this.rightPalmRing.position.lerp(_rightAnchor, Math.min(1, dt * 10));
      this.leftPalmRing.rotation.y = Math.PI * 0.38;
      this.rightPalmRing.rotation.y = -Math.PI * 0.38;
      this.leftPalmRing.rotation.z = elapsed * 1.8;
      this.rightPalmRing.rotation.z = -elapsed * 1.8;
    } else {
      this.leftPalmRing.visible = false;
      this.rightPalmRing.visible = false;
    }
  }

  dispose() {
    this.orb.material.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.leftPalmRing.geometry.dispose();
    this.leftPalmRing.material.dispose();
    this.rightPalmRing.geometry.dispose();
    this.rightPalmRing.material.dispose();
  }
}
