import './style.css';
import { LEVELS } from './levels.ts';
import {
  buildPlacedPieces,
  countModifiedPieces,
  createSimulation,
  normalizeAngleDelta,
  PHYSICS_DT,
  stepSimulation,
  type Simulation,
} from './physics.ts';
import {
  getRotateHandlePos,
  renderFactory,
  type Particle,
} from './renderer.ts';
import {
  CHOCOLATE_Y,
  WORLD_H,
  WORLD_W,
  type InventoryItem,
  type LevelDef,
  type PlacedPieceState,
} from './types.ts';
import { wonkaAudio } from './audio.ts';

const appEl = document.querySelector<HTMLElement>('#app');
if (!appEl) throw new Error('Missing #app in index.html');
const app: HTMLElement = appEl;

const STORAGE_KEY = 'wonka_solved_levels_v1';

function loadSolved(): Set<number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as number[];
    return new Set(parsed);
  } catch {
    return new Set();
  }
}

function saveSolved(solved: Set<number>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...solved]));
  } catch {
    // ignore
  }
}

interface DragState {
  mode: 'move' | 'rotate';
  pieceId: string;
  offsetX: number;
  offsetY: number;
  movedEnough: boolean;
  startX: number;
  startY: number;
}

let currentLevelIdx = 0;
let pieces: PlacedPieceState[] = [];
let sim: Simulation | null = null;
let selectedId: string | null = null;
let drag: DragState | null = null;
let showHints = false;
let hintPieceId: string | null = null;
let solvedLevels = loadSolved();
let particles: Particle[] = [];
let toastTimer: number | null = null;
let winModalOpen = false;
let lastFrameMs = performance.now();
let accumulatorMs = 0;

// Build static DOM skeleton
app.innerHTML = `
  <header class="wonka-header">
    <div class="brand-block">
      <h1 class="brand-title">Wonka’s Goldberg Toy Factory</h1>
      <p class="level-sub" id="level-subtitle"></p>
    </div>
    <nav class="level-strip" id="level-strip" aria-label="Levels 1 to 10"></nav>
  </header>

  <section class="stage-wrap">
    <canvas id="factory-canvas" width="${WORLD_W}" height="${WORLD_H}"></canvas>
    <div class="stage-toast" id="stage-toast" hidden></div>
    <div class="stage-modal" id="win-modal" hidden>
      <div class="golden-ticket-card">
        <h2 id="win-title">SCRUMDIDDLYUMPTIOUS!</h2>
        <p id="win-summary"></p>
        <p class="quote" id="win-quote"></p>
        <div class="ticket-actions">
          <button type="button" class="btn btn-ticket" id="btn-next-level">Next Contraption →</button>
          <button type="button" class="btn" id="btn-replay-level">Tinker Again</button>
        </div>
      </div>
    </div>
  </section>

  <footer class="wonka-dock">
    <div class="meter-panel">
      <span class="meter-badge" id="meter-badge">Level 1 • 0 / 1 Elements</span>
      <span class="meter-detail" id="meter-detail">Add or adjust 1 element</span>
    </div>

    <div class="satchel-tray" id="satchel-tray"></div>

    <div class="selection-bar" id="selection-bar" hidden>
      <span id="sel-name">Piece</span>
      <button type="button" class="btn btn-sm" id="btn-rot-ccw" title="Rotate Left (Q)">↺ 5°</button>
      <button type="button" class="btn btn-sm" id="btn-rot-cw" title="Rotate Right (E / R)">↻ 5°</button>
      <button type="button" class="btn btn-sm" id="btn-flip" title="Flip Direction (F)">⇄ Flip</button>
      <button type="button" class="btn btn-sm" id="btn-remove" title="Return to Satchel (Del)">↩ Return</button>
    </div>

    <div class="action-cluster">
      <button type="button" class="btn" id="btn-hint" title="Show Oompa Blueprint Hint (H)">Oompa Hint</button>
      <button type="button" class="btn" id="btn-mute" title="Toggle Sound (M)">🔊</button>
      <button type="button" class="btn" id="btn-reset">Reset</button>
      <button type="button" class="btn btn-lever" id="btn-lever">PULL LEVER!</button>
    </div>
  </footer>
`;

const canvas = app.querySelector<HTMLCanvasElement>('#factory-canvas')!;
const ctx = canvas.getContext('2d')!;
const levelSubtitle = app.querySelector<HTMLElement>('#level-subtitle')!;
const levelStrip = app.querySelector<HTMLElement>('#level-strip')!;
const stageToast = app.querySelector<HTMLElement>('#stage-toast')!;
const winModal = app.querySelector<HTMLElement>('#win-modal')!;
const winTitle = app.querySelector<HTMLElement>('#win-title')!;
const winSummary = app.querySelector<HTMLElement>('#win-summary')!;
const winQuote = app.querySelector<HTMLElement>('#win-quote')!;
const btnNextLevel = app.querySelector<HTMLButtonElement>('#btn-next-level')!;
const btnReplayLevel = app.querySelector<HTMLButtonElement>('#btn-replay-level')!;
const meterBadge = app.querySelector<HTMLElement>('#meter-badge')!;
const meterDetail = app.querySelector<HTMLElement>('#meter-detail')!;
const satchelTray = app.querySelector<HTMLElement>('#satchel-tray')!;
const selectionBar = app.querySelector<HTMLElement>('#selection-bar')!;
const selName = app.querySelector<HTMLElement>('#sel-name')!;
const btnRotCcw = app.querySelector<HTMLButtonElement>('#btn-rot-ccw')!;
const btnRotCw = app.querySelector<HTMLButtonElement>('#btn-rot-cw')!;
const btnFlip = app.querySelector<HTMLButtonElement>('#btn-flip')!;
const btnRemove = app.querySelector<HTMLButtonElement>('#btn-remove')!;
const btnHint = app.querySelector<HTMLButtonElement>('#btn-hint')!;
const btnMute = app.querySelector<HTMLButtonElement>('#btn-mute')!;
const btnReset = app.querySelector<HTMLButtonElement>('#btn-reset')!;
const btnLever = app.querySelector<HTMLButtonElement>('#btn-lever')!;

function currentLevel(): LevelDef {
  return LEVELS[currentLevelIdx]!;
}

function showToast(msg: string, isError = false, durationMs = 2600): void {
  stageToast.textContent = msg;
  stageToast.className = isError ? 'stage-toast error' : 'stage-toast';
  stageToast.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    stageToast.hidden = true;
    toastTimer = null;
  }, durationMs);
}

function loadLevel(idx: number): void {
  currentLevelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
  sim = null;
  selectedId = null;
  drag = null;
  showHints = false;
  hintPieceId = null;
  particles = [];
  winModalOpen = false;
  winModal.hidden = true;
  stageToast.hidden = true;
  pieces = buildPlacedPieces(currentLevel());
  syncUI();
}

function stopSimulationToEdit(): void {
  sim = null;
  winModalOpen = false;
  winModal.hidden = true;
  syncUI();
}

function toggleRun(): void {
  if (sim) {
    wonkaAudio.playSnap();
    stopSimulationToEdit();
    return;
  }
  const lvl = currentLevel();
  const counts = countModifiedPieces(pieces);
  if (counts.totalCount === 0) {
    showToast(`Hint: Try adding or adjusting ${lvl.id} element${lvl.id > 1 ? 's' : ''} first — or watch what happens!`, false, 2400);
  }
  wonkaAudio.playLever();
  selectedId = null;
  showHints = false;
  hintPieceId = null;
  winModalOpen = false;
  winModal.hidden = true;
  stageToast.hidden = true;
  sim = createSimulation(lvl, pieces);
  accumulatorMs = 0;
  syncUI();
}

function syncUI(): void {
  const lvl = currentLevel();
  const isRunning = sim !== null;
  canvas.classList.toggle('running', isRunning);

  levelSubtitle.innerHTML = `<strong>Level ${lvl.id}: ${lvl.title}</strong> — ${lvl.subtitle}`;

  // Level medallions 1..10
  levelStrip.innerHTML = '';
  for (let i = 0; i < LEVELS.length; i++) {
    const l = LEVELS[i]!;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lvl-btn';
    if (i === currentLevelIdx) btn.classList.add('active');
    if (solvedLevels.has(l.id)) btn.classList.add('solved');
    btn.textContent = String(l.id);
    btn.title = `Level ${l.id}: ${l.title} (${l.id} element${l.id > 1 ? 's' : ''})`;
    btn.addEventListener('click', () => loadLevel(i));
    levelStrip.append(btn);
  }

  // Modification meter
  const counts = countModifiedPieces(pieces);
  const tunableTotal = lvl.pieces.filter((p) => !p.locked).length;
  const addTotal = lvl.inventory.length;
  meterBadge.textContent = `Level ${lvl.id} • ${counts.totalCount} / ${lvl.id} Elements`;
  const parts: string[] = [];
  if (tunableTotal > 0) parts.push(`Tuned ${counts.tunedCount}/${tunableTotal}`);
  if (addTotal > 0) parts.push(`Added ${counts.addedCount}/${addTotal}`);
  meterDetail.textContent = parts.join(' • ');

  // Satchel tray
  satchelTray.innerHTML = '';
  for (const item of lvl.inventory) {
    const placed = pieces.find((p) => p.sourceInventoryId === item.id);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = placed ? 'satchel-chip placed' : 'satchel-chip';
    chip.disabled = isRunning;
    chip.draggable = !isRunning && !placed;
    chip.innerHTML = `<span>${iconForKind(item.kind)}</span><span>${item.label}${placed ? ' ✓' : ''}</span>`;
    chip.title = placed
      ? 'Already on the board — click to select'
      : 'Click to place on board, or drag directly onto the factory';

    chip.addEventListener('click', () => {
      if (isRunning) return;
      if (placed) {
        selectedId = placed.id;
        syncUI();
      } else {
        placeInventoryItem(item, 560 + (Math.random() - 0.5) * 80, 310 + (Math.random() - 0.5) * 60);
      }
    });

    chip.addEventListener('dragstart', (e) => {
      if (isRunning || placed) {
        e.preventDefault();
        return;
      }
      e.dataTransfer?.setData('text/plain', item.id);
    });

    satchelTray.append(chip);
  }

  // Selected piece quick bar
  const sel = pieces.find((p) => p.id === selectedId);
  if (sel && !isRunning) {
    selectionBar.hidden = false;
    selName.textContent = sel.label ?? prettyKind(sel.kind);
    btnRotCcw.hidden = !sel.canRotate;
    btnRotCw.hidden = !sel.canRotate;
    btnFlip.hidden = !sel.canFlip;
    btnRemove.hidden = !sel.sourceInventoryId;
  } else {
    selectionBar.hidden = true;
  }

  // Action buttons
  btnLever.textContent = isRunning ? 'STOP & EDIT' : 'PULL LEVER!';
  btnLever.classList.toggle('running', isRunning);
  btnHint.textContent = showHints ? 'Hide Hint' : 'Oompa Hint';
  btnHint.disabled = isRunning;
  btnMute.textContent = wonkaAudio.isMuted() ? '🔇' : '🔊';
}

function iconForKind(kind: string): string {
  switch (kind) {
    case 'ramp':
      return '🍬';
    case 'bouncy':
      return '🍥';
    case 'bumper':
      return '🟣';
    case 'fan':
      return '🫧';
    case 'conveyor':
      return '⚙️';
    case 'paddlewheel':
      return '🎡';
    default:
      return '🔧';
  }
}

function prettyKind(kind: string): string {
  switch (kind) {
    case 'ramp':
      return 'Candy Ramp';
    case 'bouncy':
      return 'Taffy Pad';
    case 'bumper':
      return 'Snozzberry Bumper';
    case 'fan':
      return 'Fizzy Fan';
    case 'conveyor':
      return 'Conveyor Belt';
    case 'paddlewheel':
      return 'Paddlewheel';
    default:
      return 'Contraption';
  }
}

function placeInventoryItem(item: InventoryItem, x: number, y: number): void {
  const clampedX = Math.max(70, Math.min(WORLD_W - 70, x));
  const clampedY = Math.max(85, Math.min(CHOCOLATE_Y - 35, y));
  const newPiece: PlacedPieceState = {
    id: `inv_${item.id}`,
    sourceInventoryId: item.id,
    kind: item.kind,
    label: item.label,
    x: clampedX,
    y: clampedY,
    angleDeg: item.angleDeg,
    width: item.width,
    height: item.height,
    radius: item.radius,
    direction: item.direction ?? 1,
    speed: item.speed,
    bounce: item.bounce,
    force: item.force,
    range: item.range,
    locked: false,
    canMove: true,
    canRotate: item.canRotate ?? true,
    canFlip: item.canFlip ?? false,
    initialX: clampedX,
    initialY: clampedY,
    initialAngleDeg: item.angleDeg,
    initialDirection: item.direction ?? 1,
    solution: item.solution,
  };
  pieces.push(newPiece);
  selectedId = newPiece.id;
  wonkaAudio.playSnap();
  syncUI();
}

function toWorldCoords(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WORLD_W,
    y: ((clientY - rect.top) / rect.height) * WORLD_H,
  };
}

function hitTestPiece(wx: number, wy: number): PlacedPieceState | null {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i]!;
    if (p.locked) continue;

    if (p.radius) {
      if (Math.hypot(wx - p.x, wy - p.y) <= p.radius + 14) return p;
    } else {
      const w = p.width ?? 140;
      const h = p.height ?? 18;
      const rad = -(p.angleDeg * Math.PI) / 180;
      const dx = wx - p.x;
      const dy = wy - p.y;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= w / 2 + 12 && Math.abs(ly) <= h / 2 + 16) return p;
    }
  }
  return null;
}

// Canvas Drag & Drop from satchel
canvas.addEventListener('dragover', (e) => {
  if (sim) return;
  e.preventDefault();
});

canvas.addEventListener('drop', (e) => {
  if (sim) return;
  e.preventDefault();
  const itemId = e.dataTransfer?.getData('text/plain');
  if (!itemId) return;
  const item = currentLevel().inventory.find((i) => i.id === itemId);
  if (!item || pieces.some((p) => p.sourceInventoryId === item.id)) return;
  const pt = toWorldCoords(e.clientX, e.clientY);
  placeInventoryItem(item, pt.x, pt.y);
});

// Pointer interaction on canvas
canvas.addEventListener('pointerdown', (e) => {
  if (sim) return;
  const pt = toWorldCoords(e.clientX, e.clientY);

  // Check rotation handle of currently selected piece
  if (selectedId) {
    const sel = pieces.find((p) => p.id === selectedId);
    if (sel && sel.canRotate) {
      const handle = getRotateHandlePos(sel);
      if (Math.hypot(pt.x - handle.x, pt.y - handle.y) <= 22) {
        drag = {
          mode: 'rotate',
          pieceId: sel.id,
          offsetX: 0,
          offsetY: 0,
          movedEnough: false,
          startX: pt.x,
          startY: pt.y,
        };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
  }

  const hit = hitTestPiece(pt.x, pt.y);
  if (!hit) {
    selectedId = null;
    syncUI();
    return;
  }

  selectedId = hit.id;
  if (hit.canMove) {
    drag = {
      mode: 'move',
      pieceId: hit.id,
      offsetX: hit.x - pt.x,
      offsetY: hit.y - pt.y,
      movedEnough: false,
      startX: pt.x,
      startY: pt.y,
    };
  } else if (hit.canRotate) {
    drag = {
      mode: 'rotate',
      pieceId: hit.id,
      offsetX: 0,
      offsetY: 0,
      movedEnough: false,
      startX: pt.x,
      startY: pt.y,
    };
  } else if (hit.canFlip) {
    hit.direction = hit.direction === -1 ? 1 : -1;
    wonkaAudio.playSnap();
  }
  canvas.setPointerCapture(e.pointerId);
  syncUI();
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag || sim) return;
  const pt = toWorldCoords(e.clientX, e.clientY);
  const p = pieces.find((x) => x.id === drag?.pieceId);
  if (!p) return;

  if (Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 3) {
    drag.movedEnough = true;
  }

  if (drag.mode === 'move') {
    p.x = Math.max(60, Math.min(WORLD_W - 60, pt.x + drag.offsetX));
    p.y = Math.max(70, Math.min(CHOCOLATE_Y - 28, pt.y + drag.offsetY));
  } else if (drag.mode === 'rotate') {
    let deg = (Math.atan2(pt.y - p.y, pt.x - p.x) * 180) / Math.PI;
    const step = e.shiftKey ? 5 : 1;
    deg = Math.round(deg / step) * step;
    p.angleDeg = deg;
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (drag && !drag.movedEnough) {
    const p = pieces.find((x) => x.id === drag?.pieceId);
    if (p && p.canFlip && !p.canRotate && !p.canMove) {
      p.direction = p.direction === -1 ? 1 : -1;
    }
  }
  if (drag?.movedEnough) {
    wonkaAudio.playSnap();
    syncUI();
  }
  drag = null;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
});

// Quick selection buttons
btnRotCcw.addEventListener('click', () => rotateSelected(-5));
btnRotCw.addEventListener('click', () => rotateSelected(5));
btnFlip.addEventListener('click', () => {
  const p = pieces.find((x) => x.id === selectedId);
  if (!p || !p.canFlip || sim) return;
  p.direction = p.direction === -1 ? 1 : -1;
  wonkaAudio.playSnap();
  syncUI();
});
btnRemove.addEventListener('click', removeSelected);

function rotateSelected(deltaDeg: number): void {
  const p = pieces.find((x) => x.id === selectedId);
  if (!p || !p.canRotate || sim) return;
  p.angleDeg = Math.round(p.angleDeg + deltaDeg);
  wonkaAudio.playSnap();
  syncUI();
}

function removeSelected(): void {
  const idx = pieces.findIndex((x) => x.id === selectedId);
  if (idx === -1 || sim) return;
  if (!pieces[idx]!.sourceInventoryId) return;
  pieces.splice(idx, 1);
  selectedId = null;
  wonkaAudio.playSnap();
  syncUI();
}

// Oompa Hint cycling: reveals one unsolved tunable or inventory piece at a time
btnHint.addEventListener('click', () => {
  if (sim) return;
  if (showHints) {
    showHints = false;
    hintPieceId = null;
    syncUI();
    return;
  }
  const lvl = currentLevel();
  const nextUnsolvedTunable = pieces.find((p) => {
    if (p.locked || p.sourceInventoryId || !p.solution) return false;
    const angleOff =
      p.solution.angleDeg !== undefined &&
      Math.abs(normalizeAngleDelta(p.angleDeg - p.solution.angleDeg)) > 5;
    const dirOff =
      p.solution.direction !== undefined && p.direction !== p.solution.direction;
    return angleOff || dirOff;
  });
  const nextMissingInv = lvl.inventory.find(
    (item) => !pieces.some((p) => p.sourceInventoryId === item.id),
  );
  hintPieceId = nextUnsolvedTunable?.id ?? nextMissingInv?.id ?? null;
  showHints = true;
  wonkaAudio.playSnap();
  showToast(
    hintPieceId
      ? 'Oompa Blueprint Hint shown as a glowing outline!'
      : 'All pieces are on the board — fine-tune angles or pull the lever!',
  );
  syncUI();
});

btnMute.addEventListener('click', () => {
  wonkaAudio.setMuted(!wonkaAudio.isMuted());
  syncUI();
});

btnReset.addEventListener('click', () => {
  wonkaAudio.playSnap();
  loadLevel(currentLevelIdx);
});

btnLever.addEventListener('click', toggleRun);

btnNextLevel.addEventListener('click', () => {
  if (currentLevelIdx < LEVELS.length - 1) {
    loadLevel(currentLevelIdx + 1);
  } else {
    loadLevel(0);
  }
});

btnReplayLevel.addEventListener('click', stopSimulationToEdit);

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    toggleRun();
  } else if (e.key === 'r' || e.key === 'R' || e.key === 'e' || e.key === 'E') {
    rotateSelected(5);
  } else if (e.key === 'q' || e.key === 'Q') {
    rotateSelected(-5);
  } else if (e.key === 'f' || e.key === 'F') {
    btnFlip.click();
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    removeSelected();
  } else if (e.key === 'h' || e.key === 'H') {
    btnHint.click();
  } else if (e.key === 'm' || e.key === 'M') {
    btnMute.click();
  }
});

function spawnBurst(
  x: number,
  y: number,
  count: number,
  colors: string[],
  kind: Particle['kind'],
  speed = 4,
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (0.35 + Math.random() * 0.85) * speed;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - (kind === 'confetti' ? 2.5 : 0.8),
      life: 32 + Math.random() * 28,
      maxLife: 60,
      radius: kind === 'confetti' ? 5 + Math.random() * 4 : 3 + Math.random() * 3,
      color: colors[i % colors.length]!,
      kind,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
    });
  }
}

function handleSimEvents(activeSim: Simulation): void {
  while (activeSim.events.length > 0) {
    const ev = activeSim.events.shift()!;
    switch (ev.type) {
      case 'bounce':
        wonkaAudio.playBounce();
        spawnBurst(ev.x, ev.y, 10, ['#fbcfe8', '#f472b6', '#fef08a'], 'spark', 4.5);
        break;
      case 'bumper':
        wonkaAudio.playBumper();
        spawnBurst(ev.x, ev.y, 14, ['#f0abfc', '#c026d3', '#fde047'], 'spark', 5.2);
        break;
      case 'domino':
        wonkaAudio.playDomino();
        break;
      case 'tube':
        wonkaAudio.playTube();
        spawnBurst(ev.x, ev.y, 14, ['#fde047', '#f59e0b', '#fef9c3'], 'spark', 4.8);
        break;
      case 'egg_release':
        wonkaAudio.playEggRelease();
        spawnBurst(ev.x, ev.y, 16, ['#facc15', '#fef08a', '#ffffff'], 'spark', 4.5);
        break;
      case 'bell':
        wonkaAudio.playBell();
        spawnBurst(ev.x, ev.y, 22, ['#fde047', '#facc15', '#fffbeb'], 'spark', 5.5);
        showToast('Ding! Toy glazed with Wonka Golden Sheen!');
        break;
      case 'fizz':
        wonkaAudio.playFizz();
        particles.push({
          x: ev.x + (Math.random() - 0.5) * 18,
          y: ev.y + 8,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -1.6 - Math.random() * 1.2,
          life: 28,
          maxLife: 28,
          radius: 4 + Math.random() * 3,
          color: '#a7f3d0',
          kind: 'bubble',
        });
        break;
      case 'chocolate':
        wonkaAudio.playChocolate();
        spawnBurst(ev.x, ev.y, 20, ['#6e3416', '#92400e', '#f6d198'], 'choco', 5);
        break;
      case 'win':
        wonkaAudio.playWin();
        spawnBurst(
          ev.x,
          ev.y - 24,
          65,
          ['#fde047', '#f472b6', '#5eead4', '#a855f7', '#fb7185'],
          'confetti',
          7.5,
        );
        onLevelWon(activeSim);
        break;
    }
  }

  if (activeSim.failedReason && !winModalOpen && stageToast.hidden) {
    showToast(activeSim.failedReason, true, 3600);
  }
}

function onLevelWon(activeSim: Simulation): void {
  const lvl = activeSim.level;
  solvedLevels.add(lvl.id);
  saveSolved(solvedLevels);
  syncUI();

  winModalOpen = true;
  const counts = countModifiedPieces(pieces);
  const allTenSolved = solvedLevels.size === LEVELS.length;

  winTitle.textContent =
    lvl.id === LEVELS.length && allTenSolved
      ? 'THE CHOCOLATE FACTORY IS YOURS!'
      : 'SCRUMDIDDLYUMPTIOUS!';
  winSummary.textContent = `${lvl.toy.name} delivered in ${(activeSim.steps / 120).toFixed(1)}s using ${counts.totalCount} adjustment${counts.totalCount === 1 ? '' : 's'}!`;
  winQuote.textContent = lvl.quote;
  btnNextLevel.textContent =
    lvl.id < LEVELS.length ? `Level ${lvl.id + 1}: ${LEVELS[lvl.id]!.title} →` : 'Replay from Level 1 ↻';
  winModal.hidden = false;
}

function updateParticles(): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i]!;
    pt.x += pt.vx;
    pt.y += pt.vy;
    if (pt.kind === 'choco' || pt.kind === 'confetti') {
      pt.vy += pt.kind === 'choco' ? 0.22 : 0.08;
    }
    if (pt.rot !== undefined && pt.vrot !== undefined) {
      pt.rot += pt.vrot;
    }
    pt.life -= 1;
    if (pt.life <= 0) particles.splice(i, 1);
  }
}

function tick(nowMs: number): void {
  const dtMs = Math.min(60, nowMs - lastFrameMs);
  lastFrameMs = nowMs;

  if (sim && !sim.won && !sim.failedReason) {
    accumulatorMs += dtMs;
    let stepsThisFrame = 0;
    while (accumulatorMs >= PHYSICS_DT && stepsThisFrame < 4) {
      stepSimulation(sim);
      accumulatorMs -= PHYSICS_DT;
      stepsThisFrame += 1;
      if (sim.won || sim.failedReason) break;
    }
    handleSimEvents(sim);
  }

  updateParticles();

  renderFactory(ctx, {
    level: currentLevel(),
    pieces,
    sim,
    selectedId,
    showHints,
    hintPieceId,
    timeSec: nowMs / 1000,
    particles,
    isRunning: sim !== null,
  });

  requestAnimationFrame(tick);
}

// Start on Level 1 (or ?level=N if provided)
const urlLvl = Number(new URLSearchParams(location.search).get('level'));
const startIdx = Number.isInteger(urlLvl) && urlLvl >= 1 && urlLvl <= LEVELS.length ? urlLvl - 1 : 0;
loadLevel(startIdx);
requestAnimationFrame(tick);
