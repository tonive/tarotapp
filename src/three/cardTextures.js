import * as THREE from 'three';

const CARD_W = 512;
const CARD_H = 880;

let cachedBackTexture = null;
let cachedGlowTexture = null;
const frontTextureCache = new Map();

/**
 * Soft radial glow texture for stardust particles, light bursts, and 3D cursor.
 */
export function createGlowSpriteTexture() {
  if (cachedGlowTexture) return cachedGlowTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 236, 175, 0.85)');
  grad.addColorStop(0.55, 'rgba(186, 138, 255, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedGlowTexture = tex;
  return tex;
}

/**
 * Procedurally generate a high-resolution mystic golden sacred-geometry card back.
 */
export function createCardBackTexture() {
  if (cachedBackTexture) return cachedBackTexture;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');

  // Deep obsidian-indigo background
  const bg = ctx.createRadialGradient(
    CARD_W * 0.5,
    CARD_H * 0.5,
    40,
    CARD_W * 0.5,
    CARD_H * 0.5,
    CARD_H * 0.62
  );
  bg.addColorStop(0, '#1e1942');
  bg.addColorStop(0.55, '#0d0c22');
  bg.addColorStop(1, '#060611');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle starfield dust on card back
  for (let i = 0; i < 120; i++) {
    const x = (Math.sin(i * 127.1) * 0.5 + 0.5) * CARD_W;
    const y = (Math.sin(i * 311.7) * 0.5 + 0.5) * CARD_H;
    const r = (i % 3 === 0 ? 1.8 : 0.9);
    ctx.fillStyle = `rgba(255, 232, 160, ${0.15 + (i % 5) * 0.08})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Metallic gold gradient stroke
  const goldGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  goldGrad.addColorStop(0, '#f9e39d');
  goldGrad.addColorStop(0.35, '#c89b3c');
  goldGrad.addColorStop(0.65, '#ffe7a0');
  goldGrad.addColorStop(1, '#9d7424');

  // Outer & inner ornate frames
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 8;
  ctx.strokeRect(22, 22, CARD_W - 44, CARD_H - 44);

  ctx.lineWidth = 2.5;
  ctx.strokeRect(38, 38, CARD_W - 76, CARD_H - 76);

  ctx.strokeStyle = 'rgba(232, 198, 106, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(50, 50, CARD_W - 100, CARD_H - 100);

  // Corner diamonds
  const corners = [
    [50, 50],
    [CARD_W - 50, 50],
    [50, CARD_H - 50],
    [CARD_W - 50, CARD_H - 50],
  ];
  ctx.fillStyle = goldGrad;
  for (const [cx, cy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-8, -8, 16, 16);
    ctx.restore();
  }

  // Center sacred geometry astrolabe
  const cx = CARD_W / 2;
  const cy = CARD_H / 2;

  ctx.save();
  ctx.translate(cx, cy);

  // Concentric rings
  const radii = [175, 152, 118, 72, 26];
  radii.forEach((r, idx) => {
    ctx.strokeStyle = idx % 2 === 0 ? goldGrad : 'rgba(232, 198, 106, 0.55)';
    ctx.lineWidth = idx === 0 ? 3 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 16 radial celestial rays
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const inner = i % 2 === 0 ? 28 : 72;
    const outer = i % 2 === 0 ? 175 : 152;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 228, 145, 0.72)' : 'rgba(212, 175, 55, 0.35)';
    ctx.lineWidth = i % 2 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.stroke();
  }

  // 8-point mystic star polygon
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8 - Math.PI / 2;
    const r = i % 2 === 0 ? 148 : 56;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // Inner luminous core
  const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  coreGrad.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
  coreGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.45)');
  coreGrad.addColorStop(1, 'rgba(212, 175, 55, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();

  // Top & bottom crescent moons
  const drawCrescent = (yOffset, flip) => {
    ctx.save();
    ctx.translate(0, yOffset);
    ctx.scale(1, flip ? -1 : 1);
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0.25 * Math.PI, 0.75 * Math.PI, false);
    ctx.arc(0, -14, 30, 0.72 * Math.PI, 0.28 * Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawCrescent(-258, false);
  drawCrescent(258, true);

  // Vertical spine line
  ctx.strokeStyle = 'rgba(232, 198, 106, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -355);
  ctx.lineTo(0, -175);
  ctx.moveTo(0, 175);
  ctx.lineTo(0, 355);
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedBackTexture = tex;
  return tex;
}

/**
 * Procedurally generate an ornate tarot card front face texture for a Major Arcana card.
 * @param {{ id: number, numeral: string, nameZh: string, nameEn: string, glyph: string, accent: string }} card
 */
export function createCardFrontTexture(card) {
  if (frontTextureCache.has(card.id)) {
    return frontTextureCache.get(card.id);
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');

  // Deep mystic velvet card face
  const bg = ctx.createRadialGradient(
    CARD_W * 0.5,
    CARD_H * 0.44,
    30,
    CARD_W * 0.5,
    CARD_H * 0.5,
    CARD_H * 0.65
  );
  bg.addColorStop(0, '#221c44');
  bg.addColorStop(0.55, '#110f28');
  bg.addColorStop(1, '#070713');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Accent aura behind central emblem
  const aura = ctx.createRadialGradient(
    CARD_W * 0.5,
    CARD_H * 0.44,
    10,
    CARD_W * 0.5,
    CARD_H * 0.44,
    210
  );
  aura.addColorStop(0, `${card.accent}44`);
  aura.addColorStop(0.6, `${card.accent}12`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Gold frame
  const goldGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  goldGrad.addColorStop(0, '#ffe8a3');
  goldGrad.addColorStop(0.5, '#d4af37');
  goldGrad.addColorStop(1, '#9c7322');

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 7;
  ctx.strokeRect(22, 22, CARD_W - 44, CARD_H - 44);

  ctx.lineWidth = 2;
  ctx.strokeRect(38, 38, CARD_W - 76, CARD_H - 76);

  // Arch window inside the card
  ctx.strokeStyle = 'rgba(232, 198, 106, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 650);
  ctx.lineTo(64, 240);
  ctx.arc(CARD_W / 2, 240, CARD_W / 2 - 64, Math.PI, 0, false);
  ctx.lineTo(CARD_W - 64, 650);
  ctx.closePath();
  ctx.stroke();

  // Top Roman Numeral
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '700 42px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.numeral, CARD_W / 2, 92);

  // Central arcane geometry & glyph
  const cx = CARD_W / 2;
  const cy = CARD_H * 0.44;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = card.accent;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, 152, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Rotating sacred triangle/hexagon unique per card index
  const sides = 3 + (card.id % 5);
  ctx.strokeStyle = 'rgba(255, 232, 165, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= sides; i++) {
    const a = (i * Math.PI * 2) / sides - Math.PI / 2;
    const x = Math.cos(a) * 116;
    const y = Math.sin(a) * 116;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Central symbolic glyph
  ctx.globalAlpha = 1;
  ctx.shadowColor = card.accent;
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#fff5d6';
  ctx.font = '400 112px "Segoe UI Symbol", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.glyph, 0, 6);
  ctx.restore();

  // Bottom title banner
  ctx.fillStyle = 'rgba(10, 10, 24, 0.85)';
  ctx.fillRect(54, 678, CARD_W - 108, 136);
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 678, CARD_W - 108, 136);

  ctx.fillStyle = '#ffe8a3';
  ctx.font = '700 44px "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.nameZh, CARD_W / 2, 728);

  ctx.fillStyle = 'rgba(220, 214, 240, 0.82)';
  ctx.font = '500 22px Georgia, serif';
  ctx.fillText(card.nameEn.toUpperCase(), CARD_W / 2, 780);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  frontTextureCache.set(card.id, tex);
  return tex;
}
