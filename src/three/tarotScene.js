import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { NebulaField, MagicParticles } from './particleSystem.js';
import { HandCursor3D } from './handCursor3D.js';
import { TarotDeck3D } from './tarotDeck3D.js';

/**
 * Main Three.js 3D scene orchestrator with UnrealBloomPass post-processing,
 * starry nebula, dynamic stardust particles, 3D hand cursor, and 22-card Tarot deck.
 */
export class TarotScene {
  /**
   * @param {HTMLElement} containerEl
   * @param {{ onCardRevealed?: (info: { card: any, isReversed: boolean }) => void }} [callbacks]
   */
  constructor(containerEl, callbacks = {}) {
    this.container = containerEl;
    this.clock = new THREE.Clock();

    const width = Math.max(containerEl.clientWidth, 1);
    const height = Math.max(containerEl.clientHeight, 1);
    this.isLowPower =
      window.innerWidth <= 768 ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4);

    // Scene & mystical fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#04050e');
    this.scene.fog = new THREE.FogExp2('#050612', 0.042);

    // Camera (portrait-aware FOV and distance so full 22-card fan never clips on phones)
    const aspect = width / height;
    this.isPortrait = aspect < 0.92;
    const fov = this.isPortrait ? 56 : 46;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 100);
    this.camera.position.set(0, 0.2, aspect < 0.72 ? 10.6 : this.isPortrait ? 9.4 : 7.4);

    // Renderer (adaptive DPR cap to save GPU fill-rate on high-DPI mobile screens)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isLowPower,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isLowPower ? 1.5 : 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.className = 'three-canvas';
    containerEl.prepend(this.renderer.domElement);

    // Post-processing: RenderPass -> UnrealBloomPass -> OutputPass
    // Half-resolution bloom on mobile/low-power cuts fragment load by ~75%
    const bloomScale = this.isLowPower ? 0.5 : 0.75;
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.round(width * bloomScale), Math.round(height * bloomScale)),
      0.58, // strength
      0.46, // radius
      0.34  // threshold
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // Lighting
    const ambient = new THREE.AmbientLight('#b8b2e8', 0.85);
    this.scene.add(ambient);

    const keyLight = new THREE.PointLight('#ffe299', 24, 24, 1.5);
    keyLight.position.set(2.5, 4.2, 5.5);
    this.scene.add(keyLight);

    const rimViolet = new THREE.PointLight('#a78bfa', 18, 24, 1.5);
    rimViolet.position.set(-4.5, -1.5, 3.5);
    this.scene.add(rimViolet);

    const frontFill = new THREE.DirectionalLight('#fff5db', 0.9);
    frontFill.position.set(0, 1.5, 6);
    this.scene.add(frontFill);

    // Scene actors (adaptive particle budgets for mobile/desktop)
    this.nebula = new NebulaField(this.isLowPower ? 550 : 1000);
    this.scene.add(this.nebula.points);

    this.magicParticles = new MagicParticles(this.isLowPower ? 340 : 600);
    this.scene.add(this.magicParticles.points);

    this.handCursor = new HandCursor3D();
    this.scene.add(this.handCursor.group);

    this.deck = new TarotDeck3D(callbacks);
    this.scene.add(this.deck.group);
  }

  onStateChange(newState, newSubMode) {
    this.deck.onStateChange(newState, newSubMode, this.magicParticles);
  }

  resize() {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    this.isPortrait = aspect < 0.92;

    this.camera.aspect = aspect;
    this.camera.fov = this.isPortrait ? 56 : 46;
    this.camera.position.z = aspect < 0.72 ? 10.6 : this.isPortrait ? 9.4 : 7.4;
    this.camera.updateProjectionMatrix();

    const bloomScale = this.isLowPower ? 0.5 : 0.75;
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(Math.round(width * bloomScale), Math.round(height * bloomScale));
  }

  render(analysis, fsmState, fsmSubMode, pendingState = null) {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.nebula.update(dt, elapsed);
    this.magicParticles.update(dt);
    this.handCursor.update(
      analysis,
      fsmState,
      fsmSubMode,
      dt,
      elapsed,
      this.magicParticles
    );
    this.deck.update(
      dt,
      elapsed,
      analysis,
      fsmState,
      fsmSubMode,
      this.magicParticles,
      pendingState,
      this.isPortrait
    );

    this.composer.render();
  }

  getDeckSelectionStatus() {
    return {
      isGrabbed: this.deck.grabbedSlot >= 0,
      selectedSlot: this.deck.selectedSlot,
    };
  }

  dispose() {
    this.nebula.dispose();
    this.magicParticles.dispose();
    this.handCursor.dispose();
    this.deck.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
