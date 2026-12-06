import {
  CHOCOLATE_Y,
  WORLD_H,
  WORLD_W,
  type LevelDef,
  type PlacedPieceState,
} from './types.ts';
import type { Simulation } from './physics.ts';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
  kind: 'spark' | 'bubble' | 'choco' | 'confetti' | 'steam';
  rot?: number;
  vrot?: number;
}

export interface RenderOptions {
  level: LevelDef;
  pieces: PlacedPieceState[];
  sim: Simulation | null;
  selectedId: string | null;
  showHints: boolean;
  hintPieceId: string | null;
  timeSec: number;
  particles: Particle[];
  isRunning: boolean;
}

const degToRad = (deg: number): number => (deg * Math.PI) / 180;

export function getRotateHandlePos(p: PlacedPieceState): { x: number; y: number } {
  const rad = degToRad(p.angleDeg);
  const dist = Math.max(58, (p.width ?? 120) / 2 + 26);
  return {
    x: p.x + Math.cos(rad) * dist,
    y: p.y + Math.sin(rad) * dist,
  };
}

export function renderFactory(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions,
): void {
  const { level, pieces, sim, selectedId, showHints, hintPieceId, timeSec, particles, isRunning } = opts;

  ctx.save();
  drawBackdrop(ctx, timeSec, sim?.won ?? false, isRunning);

  // Dropper & Goal
  drawDropper(ctx, level, timeSec, !sim);
  drawGoalCrate(ctx, level, timeSec, sim?.won ?? false, sim?.toyGlazed ?? false);

  // Hint Ghosts (behind live pieces)
  if (showHints && !isRunning) {
    drawHintGhosts(ctx, level, pieces, hintPieceId, timeSec);
  }

  // Draw Tube connecting pipes first (underneath endpoints)
  for (const p of pieces) {
    if (p.kind === 'tube' && p.targetX !== undefined && p.targetY !== undefined) {
      drawTubePipe(ctx, p, timeSec, sim?.pieceFlash.get(p.id) ?? 0);
    }
    if (p.kind === 'egg_switch' && p.eggX !== undefined && p.eggY !== undefined) {
      drawEggWire(ctx, p, sim?.eggSwitches.find((e) => e.pieceId === p.id)?.triggered ?? false);
    }
  }

  // Draw pieces
  const dominoMap = new Map(sim?.dominoBodies.map((d) => [d.pieceId, d.body]) ?? []);
  const seesawMap = new Map(sim?.seesawBodies.map((s) => [s.pieceId, s.body]) ?? []);
  const paddleMap = new Map(sim?.paddles.map((pd) => [pd.pieceId, pd.body]) ?? []);

  for (const p of pieces) {
    const flash = sim?.pieceFlash.get(p.id) ?? 0;
    const isSelected = p.id === selectedId && !isRunning;

    // Live transform overrides during simulation
    let drawX = p.x;
    let drawY = p.y;
    let drawRad = degToRad(p.angleDeg);

    const domBody = dominoMap.get(p.id);
    if (domBody) {
      drawX = domBody.position.x;
      drawY = domBody.position.y;
      drawRad = domBody.angle;
    }
    const seaBody = seesawMap.get(p.id);
    if (seaBody) {
      drawX = seaBody.position.x;
      drawY = seaBody.position.y;
      drawRad = seaBody.angle;
    }
    const padBody = paddleMap.get(p.id);
    if (padBody) {
      drawX = padBody.position.x;
      drawY = padBody.position.y;
      drawRad = padBody.angle;
    }

    drawPiece(ctx, p, drawX, drawY, drawRad, timeSec, flash, isSelected, sim);
  }

  // Draw Golden Eggs from Egg Switches
  if (sim) {
    for (const sw of sim.eggSwitches) {
      drawGoldenEgg(ctx, sw.eggBody.position.x, sw.eggBody.position.y, sw.eggBody.angle, sw.triggered);
    }
  } else {
    for (const p of pieces) {
      if (p.kind === 'egg_switch' && p.eggX !== undefined && p.eggY !== undefined) {
        drawGoldenEgg(ctx, p.eggX, p.eggY, 0, false);
      }
    }
  }

  // Draw Primary Toy Capsule
  if (sim) {
    drawToyCapsule(
      ctx,
      sim.toyBody.position.x,
      sim.toyBody.position.y,
      sim.toyBody.angle,
      level.toy,
      sim.toyGlazed,
      timeSec,
    );
  } else {
    drawToyCapsule(
      ctx,
      level.dropper.x,
      level.dropper.y,
      Math.sin(timeSec * 2) * 0.12,
      level.toy,
      false,
      timeSec,
    );
  }

  // Particles
  drawParticles(ctx, particles);

  // Foreground Chocolate River waves
  drawChocolateRiver(ctx, timeSec);

  // Selection gizmos on top of everything
  if (selectedId && !isRunning) {
    const sel = pieces.find((p) => p.id === selectedId);
    if (sel) drawSelectionGizmo(ctx, sel, timeSec);
  }

  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  t: number,
  won: boolean,
  isRunning: boolean,
): void {
  // Rich 1971 Technicolor Velvet Plum & Mahogany Inventing Room gradient
  const bg = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.38, 60, WORLD_W * 0.5, WORLD_H * 0.45, 760);
  bg.addColorStop(0, '#5a1e72');
  bg.addColorStop(0.55, '#331045');
  bg.addColorStop(1, '#1a0726');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Subtle blueprint / tiled wainscoting grid
  ctx.strokeStyle = 'rgba(245, 197, 66, 0.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= WORLD_W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CHOCOLATE_Y);
    ctx.stroke();
  }
  for (let y = 0; y <= CHOCOLATE_Y; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
  }

  // Arched Victorian Factory Windows in distant background
  const winXs = [210, 600, 990];
  for (const wx of winXs) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 214, 120, 0.05)';
    ctx.strokeStyle = 'rgba(232, 185, 49, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wx, 180, 74, Math.PI, 0);
    ctx.lineTo(wx + 74, 410);
    ctx.lineTo(wx - 74, 410);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Giant Whimsical Lollipops & Candy Canes in soft background silhouette
  drawBgLollipop(ctx, 92, 480, 44, '#ec4899', '#fdf2f8', t);
  drawBgLollipop(ctx, 1110, 465, 38, '#2dd4bf', '#fefce8', -t * 0.8);

  // Background spinning brass boiler gears
  drawBgGear(ctx, 145, 560, 56, 12, t * 0.25);
  drawBgGear(ctx, 1055, 145, 48, 10, -t * 0.3);
  drawBgGear(ctx, 595, 92, 40, 9, t * 0.35);

  // Horizontal Brass Boiler Pipes along ceiling & wainscoting
  const pipeGrad = ctx.createLinearGradient(0, 12, 0, 32);
  pipeGrad.addColorStop(0, '#925e18');
  pipeGrad.addColorStop(0.5, '#f4c95d');
  pipeGrad.addColorStop(1, '#6b420c');
  ctx.fillStyle = pipeGrad;
  ctx.fillRect(0, 16, WORLD_W, 14);
  for (let rx = 40; rx < WORLD_W; rx += 95) {
    ctx.fillStyle = '#d99b26';
    ctx.fillRect(rx - 5, 13, 10, 20);
  }

  // Brass pressure gauge on left wall
  drawPressureGauge(ctx, 64, 110, isRunning ? 0.5 + Math.sin(t * 7) * 0.35 : -0.7 + Math.sin(t * 1.4) * 0.08);

  // Two animated Oompa Loompa Workshop Helpers watching the contraption!
  drawOompaLoompa(ctx, 66, CHOCOLATE_Y - 12, t, won, isRunning, 1);
  drawOompaLoompa(ctx, WORLD_W - 66, CHOCOLATE_Y - 12, t + 1.2, won, isRunning, -1);
}

function drawBgLollipop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  c1: string,
  c2: string,
  rot: number,
): void {
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(x - 4, y, 8, CHOCOLATE_Y - y);
  ctx.translate(x, y);
  ctx.rotate(rot * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = c1;
  ctx.fill();
  ctx.strokeStyle = c2;
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 4.2; a += 0.25) {
    const sr = (a / (Math.PI * 4.2)) * (r - 6);
    const px = Math.cos(a) * sr;
    const py = Math.sin(a) * sr;
    if (a === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBgGear(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  teeth: number,
  rot: number,
): void {
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rr = i % 2 === 0 ? r : r - 11;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#2a0d38';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPressureGauge(ctx: CanvasRenderingContext2D, x: number, y: number, needleAngle: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 14, -Math.PI * 0.8, 0);
  ctx.stroke();
  ctx.rotate(needleAngle);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(0, -16);
  ctx.stroke();
  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOompaLoompa(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  t: number,
  won: boolean,
  isRunning: boolean,
  facing: 1 | -1,
): void {
  ctx.save();
  const bounce = won ? Math.abs(Math.sin(t * 9)) * 14 : isRunning ? Math.abs(Math.sin(t * 5)) * 4 : Math.sin(t * 2) * 1.5;
  ctx.translate(x, baseY - bounce);
  ctx.scale(facing, 1);

  // Brass platform under feet
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-22, 0, 44, 10);

  // Striped socks & brown turtleneck legs
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(-10, -16, 7, 16);
  ctx.fillRect(3, -16, 7, 16);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-10, -10, 7, 3);
  ctx.fillRect(3, -10, 7, 3);

  // White overalls over brown shirt
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(-13, -38, 26, 22);
  ctx.fillStyle = '#fefce8';
  ctx.fillRect(-11, -34, 22, 18);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(-7, -33, 3, 3);
  ctx.fillRect(4, -33, 3, 3);

  // Waving arm
  const armAngle = won ? -2.2 + Math.sin(t * 14) * 0.45 : isRunning ? -0.9 + Math.sin(t * 8) * 0.25 : -0.4;
  ctx.save();
  ctx.translate(12, -33);
  ctx.rotate(armAngle);
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(0, -3, 14, 6);
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(15, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Head (classic 1971 orange glow)
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(0, -49, 13, 0, Math.PI * 2);
  ctx.fill();

  // Iconic green hair crest
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.ellipse(-2, -61, 14, 7, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8, -58, 7, 0, Math.PI * 2);
  ctx.fill();

  // White eyebrows & cheerful smile
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-6, -54, 5, 2);
  ctx.fillRect(2, -54, 5, 2);
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(-3, -49, 1.8, 0, Math.PI * 2);
  ctx.arc(5, -49, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(1, -45, 5, 0.2, Math.PI - 0.2);
  ctx.stroke();

  ctx.restore();
}

function drawChocolateRiver(ctx: CanvasRenderingContext2D, t: number): void {
  ctx.save();
  // Glossy Chocolate River waves
  const chocoGrad = ctx.createLinearGradient(0, CHOCOLATE_Y - 6, 0, WORLD_H);
  chocoGrad.addColorStop(0, '#6e3416');
  chocoGrad.addColorStop(0.35, '#4b200b');
  chocoGrad.addColorStop(1, '#2b1004');
  ctx.fillStyle = chocoGrad;
  ctx.beginPath();
  ctx.moveTo(0, WORLD_H);
  for (let x = 0; x <= WORLD_W; x += 24) {
    const wy = CHOCOLATE_Y + Math.sin(x * 0.025 + t * 2.3) * 4 + Math.cos(x * 0.012 - t * 1.6) * 2;
    ctx.lineTo(x, wy);
  }
  ctx.lineTo(WORLD_W, WORLD_H);
  ctx.closePath();
  ctx.fill();

  // Creamy swirl highlights on surface
  ctx.strokeStyle = 'rgba(246, 209, 152, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= WORLD_W; x += 24) {
    const wy = CHOCOLATE_Y + Math.sin(x * 0.025 + t * 2.3) * 4 + Math.cos(x * 0.012 - t * 1.6) * 2;
    if (x === 0) ctx.moveTo(x, wy + 1);
    else ctx.lineTo(x, wy + 1);
  }
  ctx.stroke();

  // Subtle floating bubbles
  for (let i = 0; i < 9; i++) {
    const bx = ((i * 157 + t * 28) % (WORLD_W - 60)) + 30;
    const by = CHOCOLATE_Y + 14 + ((i * 23) % 16);
    const br = 3 + Math.sin(t * 3 + i) * 1.5;
    ctx.fillStyle = 'rgba(217, 155, 82, 0.32)';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDropper(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  t: number,
  idle: boolean,
): void {
  const { x, y } = level.dropper;
  ctx.save();
  ctx.translate(x, y);

  // Brass pipe from ceiling
  ctx.fillStyle = '#925e18';
  ctx.fillRect(-16, -y, 32, y - 28);
  ctx.fillStyle = '#f4c95d';
  ctx.fillRect(-8, -y, 8, y - 28);

  // Flared Wonka Hopper Funnel
  const grad = ctx.createLinearGradient(-34, -36, 34, -8);
  grad.addColorStop(0, '#b45309');
  grad.addColorStop(0.5, '#fde047');
  grad.addColorStop(1, '#92400e');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-32, -40);
  ctx.lineTo(32, -40);
  ctx.lineTo(20, -14);
  ctx.lineTo(-20, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (idle) {
    ctx.fillStyle = '#3b0764';
    ctx.font = '800 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, -27 + Math.sin(t * 3) * 0.6);
  }
  ctx.restore();
}

function drawGoalCrate(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  t: number,
  won: boolean,
  glazed: boolean,
): void {
  const { x, y, width, height, requireBell } = level.goal;
  ctx.save();
  ctx.translate(x, y);

  // Glowing aura behind crate
  const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, width * 0.9);
  glow.addColorStop(0, won ? 'rgba(250, 204, 21, 0.55)' : 'rgba(250, 204, 21, 0.22)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Golden Delivery Crate body
  const crateGrad = ctx.createLinearGradient(-width / 2, -height / 2, width / 2, height / 2);
  crateGrad.addColorStop(0, '#facc15');
  crateGrad.addColorStop(0.5, '#eab308');
  crateGrad.addColorStop(1, '#a16207');
  ctx.fillStyle = crateGrad;
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.5;

  // Left, right, bottom crate walls
  ctx.fillRect(-width / 2 - 8, -height / 2, 10, height + 10);
  ctx.fillRect(width / 2 - 2, -height / 2, 10, height + 10);
  ctx.fillRect(-width / 2 - 8, height / 2, width + 16, 12);

  // Front semi-transparent golden ticket panel
  ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
  ctx.fillRect(-width / 2, -height / 2 + 12, width, height - 12);
  ctx.strokeRect(-width / 2 - 8, -height / 2, width + 16, height + 12);

  // Wonka "W" crest
  ctx.fillStyle = '#4c1d95';
  ctx.font = 'italic 900 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('W', 0, 6);

  // Floating sign above crate
  ctx.fillStyle = requireBell && !glazed ? '#fda4af' : '#fef08a';
  ctx.font = '700 11px Georgia, serif';
  const sign = requireBell && !glazed ? 'RING BELL FIRST!' : 'DELIVERY CRATE';
  ctx.fillText(sign, 0, -height / 2 - 14 + Math.sin(t * 2.5) * 2);

  ctx.restore();
}

function drawHintGhosts(
  ctx: CanvasRenderingContext2D,
  level: LevelDef,
  pieces: PlacedPieceState[],
  hintPieceId: string | null,
  t: number,
): void {
  const pulse = 0.45 + Math.sin(t * 4) * 0.2;
  ctx.save();
  for (const p of pieces) {
    if (!p.locked && p.solution && (!hintPieceId || hintPieceId === p.id)) {
      const gx = p.solution.x ?? p.x;
      const gy = p.solution.y ?? p.y;
      const ga = degToRad(p.solution.angleDeg ?? p.angleDeg);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.translate(gx, gy);
      ctx.rotate(ga);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      if (p.radius) {
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const w = p.width ?? 150;
        const h = p.height ?? 18;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
      ctx.restore();
    }
  }
  for (const item of level.inventory) {
    if (hintPieceId && hintPieceId !== item.id) continue;
    const alreadyPlaced = pieces.some((p) => p.sourceInventoryId === item.id);
    if (alreadyPlaced) continue;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.translate(item.solution.x, item.solution.y);
    ctx.rotate(degToRad(item.solution.angleDeg));
    ctx.strokeStyle = '#5eead4';
    ctx.fillStyle = 'rgba(94, 234, 212, 0.14)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    if (item.radius) {
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const w = item.width ?? 150;
      const h = item.height ?? 18;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawTubePipe(
  ctx: CanvasRenderingContext2D,
  p: PlacedPieceState,
  t: number,
  flash: number,
): void {
  const outX = p.targetX ?? p.x;
  const outY = p.targetY ?? p.y;
  ctx.save();
  ctx.strokeStyle = flash > 0 ? '#fde047' : 'rgba(217, 155, 38, 0.52)';
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  const cx = (p.x + outX) / 2;
  const cy = Math.min(p.y, outY) - 80;
  ctx.quadraticCurveTo(cx, cy, outX, outY);
  ctx.stroke();

  // Animated suction dots moving through tube
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.8)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 16]);
  ctx.lineDashOffset = -t * 70;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.quadraticCurveTo(cx, cy, outX, outY);
  ctx.stroke();
  ctx.restore();
}

function drawEggWire(ctx: CanvasRenderingContext2D, p: PlacedPieceState, triggered: boolean): void {
  const ex = p.eggX ?? p.x;
  const ey = p.eggY ?? p.y - 100;
  ctx.save();
  ctx.strokeStyle = triggered ? '#fbbf24' : 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.restore();
}

function drawPiece(
  ctx: CanvasRenderingContext2D,
  p: PlacedPieceState,
  x: number,
  y: number,
  rad: number,
  t: number,
  flash: number,
  isSelected: boolean,
  sim: Simulation | null,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);

  // Tunable highlight aura
  if (!p.locked && !sim && !isSelected) {
    ctx.save();
    ctx.strokeStyle = p.sourceInventoryId
      ? 'rgba(94, 234, 212, 0.65)'
      : `rgba(250, 204, 21, ${0.45 + Math.sin(t * 4) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    if (p.radius) {
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const w = p.width ?? 140;
      const h = p.height ?? 16;
      ctx.strokeRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10);
    }
    ctx.restore();
  }

  switch (p.kind) {
    case 'ramp': {
      const w = p.width ?? 160;
      const h = p.height ?? 16;
      // Candy Cane peppermint stripe plank
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.clip();
      ctx.fillStyle = p.locked ? '#fdf2f8' : '#fef9c3';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = p.locked ? '#be123c' : '#d97706';
      for (let sx = -w - h; sx < w + h; sx += 24) {
        ctx.beginPath();
        ctx.moveTo(sx, -h / 2);
        ctx.lineTo(sx + 12, -h / 2);
        ctx.lineTo(sx + 2, h / 2);
        ctx.lineTo(sx - 10, h / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Brass border & rivets
      ctx.strokeStyle = p.locked ? '#b45309' : '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.stroke();
      drawEndCaps(ctx, w, p.locked);
      break;
    }

    case 'wall': {
      const w = p.width ?? 24;
      const h = p.height ?? 180;
      const wallGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      wallGrad.addColorStop(0, '#57280e');
      wallGrad.addColorStop(0.5, '#92400e');
      wallGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = wallGrad;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();
      // Rivets
      ctx.fillStyle = '#fbbf24';
      for (let ry = -h / 2 + 16; ry <= h / 2 - 16; ry += 28) {
        ctx.beginPath();
        ctx.arc(0, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bouncy': {
      const w = p.width ?? 120;
      const h = p.height ?? 22;
      const squish = flash > 0 ? Math.sin((flash / 14) * Math.PI) * 5 : 0;
      // Brass spring base
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-w * 0.35, h / 2);
      ctx.lineTo(-w * 0.25, h / 2 + 7);
      ctx.lineTo(-w * 0.15, h / 2);
      ctx.moveTo(w * 0.15, h / 2);
      ctx.lineTo(w * 0.25, h / 2 + 7);
      ctx.lineTo(w * 0.35, h / 2);
      ctx.stroke();

      // Marshmallow Taffy Cushion
      const taffy = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      taffy.addColorStop(0, '#fbcfe8');
      taffy.addColorStop(0.5, '#f472b6');
      taffy.addColorStop(1, '#be185d');
      ctx.fillStyle = taffy;
      ctx.strokeStyle = '#fdf2f8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + squish, w, h - squish * 0.5, 10);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bumper': {
      const r = p.radius ?? 26;
      const pulse = flash > 0 ? 1 + (flash / 16) * 0.2 : 1;
      ctx.scale(pulse, pulse);
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 3, 0, 0, r);
      grad.addColorStop(0, '#f5d0fe');
      grad.addColorStop(0.5, '#c026d3');
      grad.addColorStop(1, '#581c87');
      ctx.fillStyle = grad;
      ctx.strokeStyle = flash > 0 ? '#fde047' : '#f0abfc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(-r * 0.28, -r * 0.28, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'fan': {
      const w = p.width ?? 110;
      const h = p.height ?? 22;
      const range = p.range ?? 240;

      // Fizzy Lifting Bubble Stream column (pointing along local -Y)
      ctx.save();
      const colGrad = ctx.createLinearGradient(0, 0, 0, -range);
      colGrad.addColorStop(0, 'rgba(110, 231, 183, 0.30)');
      colGrad.addColorStop(0.7, 'rgba(167, 243, 208, 0.14)');
      colGrad.addColorStop(1, 'rgba(167, 243, 208, 0.0)');
      ctx.fillStyle = colGrad;
      ctx.fillRect(-w * 0.5, -range, w, range);

      // Rising fizzy bubbles inside stream
      for (let i = 0; i < 12; i++) {
        const phase = ((t * 110 + i * 37) % range);
        const bx = Math.sin(i * 2.1 + t * 2.5) * (w * 0.38);
        const by = -phase;
        const br = 3 + (i % 4) * 1.4;
        ctx.fillStyle = 'rgba(209, 250, 229, 0.6)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Brass Fizzy Emitter Housing
      const baseGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
      baseGrad.addColorStop(0, '#92400e');
      baseGrad.addColorStop(0.5, '#fbbf24');
      baseGrad.addColorStop(1, '#78350f');
      ctx.fillStyle = baseGrad;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // Label on fan
      ctx.fillStyle = '#1e1b4b';
      ctx.font = '800 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FIZZY LIFT', 0, 1);
      break;
    }

    case 'conveyor': {
      const w = p.width ?? 170;
      const h = p.height ?? 22;
      const dir = p.direction ?? 1;
      ctx.fillStyle = '#311042';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 10);
      ctx.fill();
      ctx.stroke();

      // Moving chevrons showing belt direction
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 4, -h / 2 + 3, w - 8, h - 6, 8);
      ctx.clip();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      const offset = ((t * 55 * dir) % 24 + 24) % 24;
      for (let cx = -w / 2 - 24 + offset; cx <= w / 2 + 24; cx += 24) {
        ctx.beginPath();
        ctx.moveTo(cx - 5 * dir, -5);
        ctx.lineTo(cx + 4 * dir, 0);
        ctx.lineTo(cx - 5 * dir, 5);
        ctx.stroke();
      }
      ctx.restore();

      // End rollers
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(-w / 2 + 10, 0, 7, 0, Math.PI * 2);
      ctx.arc(w / 2 - 10, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'seesaw': {
      const w = p.width ?? 180;
      const h = p.height ?? 14;
      // Draw fulcrum triangle in world space (un-rotated)
      ctx.save();
      ctx.rotate(-rad);
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(-18, 34);
      ctx.lineTo(18, 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Licorice & gold beam
      ctx.fillStyle = '#4c1d95';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'paddlewheel': {
      const r = p.radius ?? 52;
      // Blades
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        ctx.fillStyle = i % 2 === 0 ? '#be123c' : '#d97706';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-7, -r, 14, r, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      // Hub + direction arrow
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle spin indicator arc
      ctx.save();
      ctx.rotate(-rad);
      const dir = p.direction ?? 1;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, -0.5, 0.5);
      ctx.stroke();
      const arrowY = dir > 0 ? Math.sin(0.5) * (r + 10) : Math.sin(-0.5) * (r + 10);
      const arrowX = Math.cos(0.5) * (r + 10);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(arrowX, arrowY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'domino': {
      const w = p.width ?? 14;
      const h = p.height ?? 74;
      // Classic 1971 Wonka Chocolate Bar wrapper!
      ctx.fillStyle = '#6d28d9';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-w / 2 + 2, -h * 0.25, w - 4, h * 0.5);
      ctx.fillStyle = '#4c1d95';
      ctx.font = 'italic 900 9px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('W', 0, 0);
      break;
    }

    case 'tube': {
      const r = p.radius ?? 26;
      const outX = (p.targetX ?? x) - x;
      const outY = (p.targetY ?? y) - y;

      // Entrance funnel
      ctx.fillStyle = flash > 0 ? '#fde047' : '#d97706';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1f082b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('IN', 0, 0);

      // Exit nozzle
      ctx.save();
      ctx.translate(outX, outY);
      const er = degToRad(p.exitAngleDeg ?? 0);
      ctx.rotate(er);
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-20, -18, 40, 36, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 10px Georgia, serif';
      ctx.fillText('OUT→', 0, 0);
      ctx.restore();
      break;
    }

    case 'egg_switch': {
      const w = p.width ?? 56;
      const h = p.height ?? 14;
      const triggered = sim?.eggSwitches.find((e) => e.pieceId === p.id)?.triggered ?? false;
      ctx.fillStyle = triggered ? '#22c55e' : '#ef4444';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 8px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EGG DROP', 0, 0);
      break;
    }

    case 'bell': {
      const r = p.radius ?? 28;
      const rung = sim?.bellTriggered.has(p.id) ?? false;
      ctx.save();
      if (rung) ctx.rotate(Math.sin(t * 24) * 0.14);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, r + 10);
      glow.addColorStop(0, rung ? 'rgba(250, 204, 21, 0.55)' : 'rgba(250, 204, 21, 0.25)');
      glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
      ctx.fill();

      // Golden Glaze Bell
      ctx.fillStyle = rung ? '#fde047' : '#f59e0b';
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -4, r * 0.55, Math.PI, 0);
      ctx.lineTo(r * 0.72, r * 0.45);
      ctx.lineTo(-r * 0.72, r * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(0, r * 0.52, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

function drawEndCaps(ctx: CanvasRenderingContext2D, w: number, locked: boolean): void {
  ctx.fillStyle = locked ? '#78350f' : '#eab308';
  ctx.beginPath();
  ctx.arc(-w / 2 + 8, 0, 3.5, 0, Math.PI * 2);
  ctx.arc(w / 2 - 8, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoldenEgg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rad: number,
  released: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);
  if (!released) {
    // Claw latch above egg
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -22);
    ctx.lineTo(0, -14);
    ctx.lineTo(12, -22);
    ctx.stroke();
  }
  const eggGrad = ctx.createRadialGradient(-5, -6, 2, 0, 0, 18);
  eggGrad.addColorStop(0, '#fef9c3');
  eggGrad.addColorStop(0.45, '#facc15');
  eggGrad.addColorStop(1, '#a16207');
  ctx.fillStyle = eggGrad;
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawToyCapsule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rad: number,
  toy: LevelDef['toy'],
  glazed: boolean,
  t: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  if (glazed) {
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.7 + Math.sin(t * 10) * 0.3})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.rotate(rad);
  const grad = ctx.createRadialGradient(-6, -6, 3, 0, 0, 18);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.35, toy.color);
  grad.addColorStop(1, '#3b0764');
  ctx.fillStyle = grad;
  ctx.strokeStyle = glazed ? '#fde047' : toy.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Miniature toy emblem inside capsule
  ctx.fillStyle = toy.accent;
  switch (toy.icon) {
    case 'gobstopper':
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4, -4, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'duck':
      ctx.beginPath();
      ctx.arc(-1, 2, 6, 0, Math.PI * 2);
      ctx.arc(3, -5, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'rocket':
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(5, 5);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      break;
    case 'train':
      ctx.fillRect(-7, -3, 14, 7);
      ctx.fillRect(2, -7, 4, 4);
      break;
    case 'nutcracker':
      ctx.fillRect(-5, -7, 10, 14);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-3, -2, 6, 3);
      break;
  }

  ctx.restore();
}

function drawSelectionGizmo(
  ctx: CanvasRenderingContext2D,
  p: PlacedPieceState,
  t: number,
): void {
  ctx.save();
  // Pulsing selection halo
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(degToRad(p.angleDeg));
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = -t * 25;
  if (p.radius) {
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const w = p.width ?? 140;
    const h = p.height ?? 18;
    ctx.strokeRect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14);
  }
  ctx.restore();

  // Rotation knob
  if (p.canRotate) {
    const h = getRotateHandlePos(p);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#4c1d95';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4c1d95';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('↻', h.x, h.y + 0.5);
  }
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pt.x, pt.y);
    if (pt.kind === 'confetti') {
      ctx.rotate(pt.rot ?? 0);
      ctx.fillStyle = pt.color;
      ctx.fillRect(-pt.radius, -pt.radius * 0.55, pt.radius * 2, pt.radius * 1.1);
    } else if (pt.kind === 'bubble') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, pt.radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(0, 0, pt.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
