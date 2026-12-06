import { LEVELS } from '../src/levels.ts';
import {
  buildPlacedPieces,
  countModifiedPieces,
  createSimulation,
  stepSimulation,
} from '../src/physics.ts';
import type { LevelDef, PlacedPieceState } from '../src/types.ts';

function applySolution(level: LevelDef): PlacedPieceState[] {
  const pieces = buildPlacedPieces(level);

  // Tune editable pieces to their solution
  for (const p of pieces) {
    if (!p.locked && p.solution) {
      if (p.solution.x !== undefined) p.x = p.solution.x;
      if (p.solution.y !== undefined) p.y = p.solution.y;
      if (p.solution.angleDeg !== undefined) p.angleDeg = p.solution.angleDeg;
      if (p.solution.direction !== undefined) p.direction = p.solution.direction;
    }
  }

  // Place all inventory pieces at their solution
  for (const item of level.inventory) {
    pieces.push({
      id: `inv_${item.id}`,
      sourceInventoryId: item.id,
      kind: item.kind,
      label: item.label,
      x: item.solution.x,
      y: item.solution.y,
      angleDeg: item.solution.angleDeg,
      width: item.width,
      height: item.height,
      radius: item.radius,
      direction: item.solution.direction ?? item.direction ?? 1,
      speed: item.speed,
      bounce: item.bounce,
      force: item.force,
      range: item.range,
      locked: false,
      canMove: true,
      canRotate: item.canRotate ?? true,
      canFlip: item.canFlip ?? false,
      initialX: item.solution.x,
      initialY: item.solution.y,
      initialAngleDeg: item.solution.angleDeg,
      initialDirection: item.solution.direction ?? item.direction ?? 1,
      solution: item.solution,
    });
  }

  return pieces;
}

function runSim(level: LevelDef, pieces: PlacedPieceState[], maxSteps = 2400, trace = false) {
  const sim = createSimulation(level, pieces);
  const points: string[] = [];
  for (let i = 0; i < maxSteps; i++) {
    stepSimulation(sim);
    if (trace && i % 60 === 0) {
      points.push(`(${Math.round(sim.toyBody.position.x)},${Math.round(sim.toyBody.position.y)})`);
    }
    if (sim.won || sim.failedReason) break;
  }
  if (trace) {
    const eggs = sim.eggSwitches.map((e) => `${e.pieceId}:${e.triggered}@(${Math.round(e.eggBody.position.x)},${Math.round(e.eggBody.position.y)})`).join(',');
    console.log(`  trace L${level.id} (glazed=${sim.toyGlazed}${eggs ? `, eggs=${eggs}` : ''}):`, points.join(' -> '));
  }
  return sim;
}

let allPassed = true;

for (const level of LEVELS) {
  const initialPieces = buildPlacedPieces(level);
  const solvedPieces = applySolution(level);
  const counts = countModifiedPieces(solvedPieces);

  const rawSim = runSim(level, initialPieces, 1500);
  const solSim = runSim(level, solvedPieces, 2400, process.argv.includes('--trace'));

  const countOk = counts.totalCount === level.id;
  const rawFails = !rawSim.won;
  const solWins = solSim.won;

  const status = countOk && rawFails && solWins ? 'PASS' : 'FAIL';
  if (status === 'FAIL') allPassed = false;

  console.log(
    `Level ${String(level.id).padStart(2)} (${level.title}): ${status} | ` +
      `mods=${counts.totalCount}/${level.id} (tuned=${counts.tunedCount}, added=${counts.addedCount}) | ` +
      `rawWon=${rawSim.won} | solWon=${solSim.won} in ${(solSim.steps / 120).toFixed(2)}s ` +
      `(endPos=${Math.round(solSim.toyBody.position.x)},${Math.round(solSim.toyBody.position.y)}` +
      `${solSim.failedReason ? `, err="${solSim.failedReason}"` : ''})`,
  );
}

if (!allPassed) {
  process.exit(1);
}
