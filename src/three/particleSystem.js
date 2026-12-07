import * as THREE from 'three';
import { createGlowSpriteTexture } from './cardTextures.js';

const _scratchColor = new THREE.Color();

/**
 * Ambient deep-space cosmic nebula starfield that drifts slowly in the background.
 */
export class NebulaField {
  constructor(count = 1100) {
    this.count = count;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const gold = new THREE.Color('#f7d57a');
    const violet = new THREE.Color('#9f7aea');
    const cyan = new THREE.Color('#67e8f9');
    const temp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Distribute in a deep cosmic shell behind and around the deck
      const radius = 8 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.72;
      positions[i * 3 + 2] = -4 - Math.abs(radius * Math.cos(phi));

      const r = Math.random();
      if (r < 0.5) temp.copy(gold);
      else if (r < 0.85) temp.copy(violet);
      else temp.copy(cyan);

      const brightness = 0.45 + Math.random() * 0.55;
      colors[i * 3] = temp.r * brightness;
      colors[i * 3 + 1] = temp.g * brightness;
      colors[i * 3 + 2] = temp.b * brightness;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.24,
      map: createGlowSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, material);
  }

  update(dt, elapsed) {
    this.points.rotation.y = elapsed * 0.022;
    this.points.rotation.x = Math.sin(elapsed * 0.05) * 0.06;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

/**
 * Pooled dynamic particle system for:
 * - Golden stardust trails during SHUFFLE
 * - Cursor trail sparkles
 * - Radial light-burst explosion on INTERPRET card flip
 */
export class MagicParticles {
  constructor(maxParticles = 650) {
    this.maxParticles = maxParticles;
    this.cursor = 0;

    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.life = new Float32Array(maxParticles);
    this.maxLife = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.positions[i * 3 + 2] = 9999; // hidden offscreen
      this.life[i] = 0;
      this.maxLife[i] = 1;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.28,
      map: createGlowSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
  }

  /**
   * Spawn a single stardust particle (zero heap allocation).
   */
  spawn(x, y, z, vx, vy, vz, colorHex = '#ffd875', duration = 0.9) {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;

    this.positions[idx * 3] = x;
    this.positions[idx * 3 + 1] = y;
    this.positions[idx * 3 + 2] = z;

    this.velocities[idx * 3] = vx;
    this.velocities[idx * 3 + 1] = vy;
    this.velocities[idx * 3 + 2] = vz;

    _scratchColor.set(colorHex);
    this.colors[idx * 3] = _scratchColor.r;
    this.colors[idx * 3 + 1] = _scratchColor.g;
    this.colors[idx * 3 + 2] = _scratchColor.b;

    this.life[idx] = duration;
    this.maxLife[idx] = duration;
  }

  /**
   * Emit a dramatic radial light-burst explosion at (x, y, z).
   */
  emitBurst(x, y, z, count = 140) {
    const palette = ['#ffe89e', '#f5c451', '#c084fc', '#67e8f9', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 1.6 + Math.random() * 4.8;
      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      const vy = Math.sin(phi) * Math.sin(theta) * speed;
      const vz = Math.cos(phi) * speed * 0.65;
      const color = palette[i % palette.length];
      this.spawn(x, y, z, vx, vy, vz, color, 0.75 + Math.random() * 0.75);
    }
  }

  update(dt) {
    const posAttr = this.points.geometry.attributes.position;
    const colAttr = this.points.geometry.attributes.color;

    for (let i = 0; i < this.maxParticles; i++) {
      if (this.life[i] <= 0) continue;

      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 2] = 9999;
        continue;
      }

      const ratio = this.life[i] / this.maxLife[i];

      // Integrate velocity with gentle upward drift & drag
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;

      this.velocities[i * 3] *= 0.96;
      this.velocities[i * 3 + 1] = this.velocities[i * 3 + 1] * 0.96 + 0.15 * dt;
      this.velocities[i * 3 + 2] *= 0.96;

      // Fade brightness smoothly
      if (ratio < 0.35) {
        const fade = 0.92;
        this.colors[i * 3] *= fade;
        this.colors[i * 3 + 1] *= fade;
        this.colors[i * 3 + 2] *= fade;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
