import type Phaser from 'phaser';

export const TEX_SCALE = 2;

function createHiResCanvas(logicalW: number, logicalH: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(logicalW * TEX_SCALE);
  canvas.height = Math.ceil(logicalH * TEX_SCALE);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(TEX_SCALE, TEX_SCALE);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { canvas, ctx };
}

function registerCanvas(
  scene: Phaser.Scene,
  key: string,
  canvas: HTMLCanvasElement
): void {
  if (scene.textures.exists(key)) {
    scene.textures.remove(key);
  }
  scene.textures.addCanvas(key, canvas);
}

// Richly shaded painted wooden farm notice/order board matching the hand-painted PNG art style
function buildOrderBoardTexture(scene: Phaser.Scene): void {
  const w = 110;
  const h = 112;
  const cx = w / 2;
  const baseY = 86;
  const { canvas, ctx } = createHiResCanvas(w, h);

  // Soft elliptical ground shadow
  const sh = ctx.createRadialGradient(cx, baseY + 4, 4, cx, baseY + 4, 34);
  sh.addColorStop(0, 'rgba(35, 58, 12, 0.42)');
  sh.addColorStop(1, 'rgba(35, 58, 12, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 4, 34, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Two shaded timber posts
  const postGrad = ctx.createLinearGradient(cx - 24, 0, cx - 15, 0);
  postGrad.addColorStop(0, '#b57435');
  postGrad.addColorStop(0.55, '#8c511f');
  postGrad.addColorStop(1, '#5e3210');

  ctx.strokeStyle = '#3b1f0b';
  ctx.lineWidth = 1.6;
  const posts = [cx - 23, cx + 15];
  for (let i = 0; i < posts.length; i++) {
    ctx.fillStyle = postGrad;
    ctx.fillRect(posts[i], baseY - 36, 8, 40);
    ctx.strokeRect(posts[i], baseY - 36, 8, 40);
  }

  // Wooden frame backing with bevel (Safari 12 safe, no ctx.roundRect)
  const frameGrad = ctx.createLinearGradient(cx, baseY - 62, cx, baseY - 22);
  frameGrad.addColorStop(0, '#c7833e');
  frameGrad.addColorStop(0.5, '#9e5d24');
  frameGrad.addColorStop(1, '#6e3c12');
  ctx.fillStyle = frameGrad;
  ctx.fillRect(cx - 32, baseY - 60, 64, 38);
  ctx.strokeRect(cx - 32, baseY - 60, 64, 38);

  // Cork / warm wood recessed board interior
  const corkGrad = ctx.createLinearGradient(cx, baseY - 55, cx, baseY - 27);
  corkGrad.addColorStop(0, '#e3ba7d');
  corkGrad.addColorStop(1, '#c79554');
  ctx.fillStyle = corkGrad;
  ctx.fillRect(cx - 26, baseY - 54, 52, 26);
  ctx.strokeStyle = '#633813';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(cx - 26, baseY - 54, 52, 26);

  // Three pinned paper notes with drop shadows
  const notes = [
    { x: cx - 22, y: baseY - 51, w: 14, h: 18, rot: -0.08, col: '#fffdf2' },
    { x: cx + 7, y: baseY - 50, w: 14, h: 18, rot: 0.07, col: '#fff3d6' },
    { x: cx - 8, y: baseY - 52, w: 17, h: 21, rot: -0.02, col: '#ffffff' },
  ];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    ctx.save();
    ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
    ctx.rotate(n.rot);
    ctx.fillStyle = 'rgba(60, 30, 10, 0.25)';
    ctx.fillRect(-n.w / 2 + 1.5, -n.h / 2 + 2, n.w, n.h);
    ctx.fillStyle = n.col;
    ctx.strokeStyle = '#997a52';
    ctx.lineWidth = 1;
    ctx.fillRect(-n.w / 2, -n.h / 2, n.w, n.h);
    ctx.strokeRect(-n.w / 2, -n.h / 2, n.w, n.h);
    // Red pin
    ctx.fillStyle = '#e03124';
    ctx.beginPath();
    ctx.arc(0, -n.h / 2 + 2.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Bold red checkmark on center order sheet
  ctx.strokeStyle = '#e02922';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(cx - 4, baseY - 41);
  ctx.lineTo(cx, baseY - 36);
  ctx.lineTo(cx + 6, baseY - 46);
  ctx.stroke();

  // Terracotta shingled little roof overhang
  const roofGrad = ctx.createLinearGradient(cx, baseY - 76, cx, baseY - 56);
  roofGrad.addColorStop(0, '#f26a44');
  roofGrad.addColorStop(0.55, '#d64424');
  roofGrad.addColorStop(1, '#9c2811');
  ctx.fillStyle = roofGrad;
  ctx.strokeStyle = '#3b1f0b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 38, baseY - 58);
  ctx.lineTo(cx, baseY - 76);
  ctx.lineTo(cx + 38, baseY - 58);
  ctx.lineTo(cx + 34, baseY - 53);
  ctx.lineTo(cx, baseY - 68);
  ctx.lineTo(cx - 34, baseY - 53);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny flower tufts at base of posts
  const tufts = [cx - 22, cx + 19];
  for (let i = 0; i < tufts.length; i++) {
    ctx.fillStyle = '#47a629';
    ctx.beginPath();
    ctx.arc(tufts[i], baseY + 1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5c77';
    ctx.beginPath();
    ctx.arc(tufts[i] - 1.5, baseY - 1, 2, 0, Math.PI * 2);
    ctx.arc(tufts[i] + 2, baseY, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  registerCanvas(scene, 'b_order_board', canvas);
}

// Soft radial shadow texture for grounding painted PNG buildings & trees
function buildSoftShadowTexture(scene: Phaser.Scene): void {
  const w = 140;
  const h = 72;
  const { canvas, ctx } = createHiResCanvas(w, h);
  const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2 - 4);
  grad.addColorStop(0, 'rgba(32, 54, 12, 0.36)');
  grad.addColorStop(0.65, 'rgba(32, 54, 12, 0.16)');
  grad.addColorStop(1, 'rgba(32, 54, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  registerCanvas(scene, 'soft_shadow', canvas);
}

export function generateProceduralTextures(scene: Phaser.Scene): void {
  buildOrderBoardTexture(scene);
  buildSoftShadowTexture(scene);
}
