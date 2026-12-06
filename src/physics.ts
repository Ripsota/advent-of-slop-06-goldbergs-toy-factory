import Matter from 'matter-js';
import {
  CHOCOLATE_Y,
  WORLD_H,
  WORLD_W,
  type LevelDef,
  type PlacedPieceState,
  type SimEvent,
} from './types.ts';

const { Bodies, Body, Composite, Constraint, Engine, Events } = Matter;

export const PHYSICS_DT = 1000 / 120;

export interface BodyMeta {
  kind:
    | 'toy'
    | 'egg'
    | 'ramp'
    | 'wall'
    | 'bouncy'
    | 'bumper'
    | 'fan_base'
    | 'conveyor'
    | 'seesaw'
    | 'paddlewheel'
    | 'domino'
    | 'tube_in'
    | 'egg_trigger'
    | 'bell'
    | 'goal'
    | 'crate_wall';
  pieceId?: string;
}

export interface EggSwitchRuntime {
  pieceId: string;
  triggerBody: Matter.Body;
  eggBody: Matter.Body;
  latch: Matter.Constraint;
  triggered: boolean;
}

export interface PaddleRuntime {
  pieceId: string;
  body: Matter.Body;
  angularSpeed: number;
}

export interface TubeRuntime {
  pieceId: string;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  exitAngleDeg: number;
  exitSpeed: number;
  cooldownByBodyId: Map<number, number>;
}

export interface FanRuntime {
  pieceId: string;
  x: number;
  y: number;
  angleDeg: number;
  width: number;
  range: number;
  force: number;
}

export interface ConveyorRuntime {
  pieceId: string;
  body: Matter.Body;
  angleDeg: number;
  direction: 1 | -1;
  speed: number;
}

export interface Simulation {
  engine: Matter.Engine;
  toyBody: Matter.Body;
  eggBodies: Matter.Body[];
  dominoBodies: { pieceId: string; body: Matter.Body }[];
  seesawBodies: { pieceId: string; body: Matter.Body }[];
  paddles: PaddleRuntime[];
  fans: FanRuntime[];
  conveyors: ConveyorRuntime[];
  tubes: TubeRuntime[];
  eggSwitches: EggSwitchRuntime[];
  pieceFlash: Map<string, number>;
  bodyMeta: Map<number, BodyMeta>;
  level: LevelDef;
  pieces: PlacedPieceState[];
  steps: number;
  toyGlazed: boolean;
  bellTriggered: Set<string>;
  won: boolean;
  failedReason: string | null;
  events: SimEvent[];
}

const degToRad = (deg: number): number => (deg * Math.PI) / 180;

export function buildPlacedPieces(level: LevelDef): PlacedPieceState[] {
  return level.pieces.map((p) => ({
    id: p.id,
    kind: p.kind,
    label: p.label,
    x: p.x,
    y: p.y,
    angleDeg: p.angleDeg,
    width: p.width,
    height: p.height,
    radius: p.radius,
    direction: p.direction ?? 1,
    speed: p.speed,
    bounce: p.bounce,
    force: p.force,
    range: p.range,
    targetX: p.targetX,
    targetY: p.targetY,
    exitAngleDeg: p.exitAngleDeg,
    exitSpeed: p.exitSpeed,
    eggX: p.eggX,
    eggY: p.eggY,
    locked: p.locked,
    canMove: p.canMove ?? !p.locked,
    canRotate: p.canRotate ?? !p.locked,
    canFlip: p.canFlip ?? false,
    initialX: p.x,
    initialY: p.y,
    initialAngleDeg: p.angleDeg,
    initialDirection: p.direction ?? 1,
    solution: p.solution,
  }));
}

export function createSimulation(level: LevelDef, pieces: PlacedPieceState[]): Simulation {
  const engine = Engine.create({
    gravity: { x: 0, y: 1, scale: 0.001 },
    positionIterations: 10,
    velocityIterations: 8,
  });

  const bodyMeta = new Map<number, BodyMeta>();
  const register = (body: Matter.Body, meta: BodyMeta): void => {
    bodyMeta.set(body.id, meta);
  };

  // Side walls to keep stray bounces inside the Inventing Room
  const leftWall = Bodies.rectangle(-25, WORLD_H / 2, 50, WORLD_H * 2, {
    isStatic: true,
    restitution: 0.4,
    friction: 0.02,
  });
  const rightWall = Bodies.rectangle(WORLD_W + 25, WORLD_H / 2, 50, WORLD_H * 2, {
    isStatic: true,
    restitution: 0.4,
    friction: 0.02,
  });
  const ceiling = Bodies.rectangle(WORLD_W / 2, -30, WORLD_W + 100, 60, {
    isStatic: true,
    restitution: 0.3,
  });
  Composite.add(engine.world, [leftWall, rightWall, ceiling]);

  // Primary Toy Capsule
  const toyBody = Bodies.circle(level.dropper.x, level.dropper.y, 18, {
    restitution: 0.35,
    friction: 0.015,
    frictionStatic: 0.05,
    frictionAir: 0.0025,
    density: 0.004,
    label: 'toy',
  });
  if (level.dropper.vx) {
    Body.setVelocity(toyBody, { x: level.dropper.vx, y: 0 });
  }
  register(toyBody, { kind: 'toy' });
  Composite.add(engine.world, toyBody);

  // Golden Delivery Crate (Goal sensor + side/bottom walls)
  const gx = level.goal.x;
  const gy = level.goal.y;
  const gw = level.goal.width;
  const gh = level.goal.height;

  const goalSensor = Bodies.rectangle(gx, gy + 4, gw - 14, gh - 12, {
    isStatic: true,
    isSensor: true,
    label: 'goal',
  });
  register(goalSensor, { kind: 'goal' });

  const crateFloor = Bodies.rectangle(gx, gy + gh / 2 + 6, gw + 12, 14, {
    isStatic: true,
    restitution: 0.15,
    friction: 0.6,
  });
  const crateLeft = Bodies.rectangle(gx - gw / 2 - 4, gy + 2, 10, gh + 8, {
    isStatic: true,
    restitution: 0.2,
    friction: 0.2,
  });
  const crateRight = Bodies.rectangle(gx + gw / 2 + 4, gy + 2, 10, gh + 8, {
    isStatic: true,
    restitution: 0.2,
    friction: 0.2,
  });
  register(crateFloor, { kind: 'crate_wall' });
  register(crateLeft, { kind: 'crate_wall' });
  register(crateRight, { kind: 'crate_wall' });
  Composite.add(engine.world, [goalSensor, crateFloor, crateLeft, crateRight]);

  const eggBodies: Matter.Body[] = [];
  const dominoBodies: { pieceId: string; body: Matter.Body }[] = [];
  const seesawBodies: { pieceId: string; body: Matter.Body }[] = [];
  const paddles: PaddleRuntime[] = [];
  const fans: FanRuntime[] = [];
  const conveyors: ConveyorRuntime[] = [];
  const tubes: TubeRuntime[] = [];
  const eggSwitches: EggSwitchRuntime[] = [];
  const pieceFlash = new Map<string, number>();

  for (const p of pieces) {
    const rad = degToRad(p.angleDeg);
    switch (p.kind) {
      case 'ramp':
      case 'wall': {
        const w = p.width ?? 160;
        const h = p.height ?? 16;
        const body = Bodies.rectangle(p.x, p.y, w, h, {
          isStatic: true,
          angle: rad,
          restitution: p.kind === 'wall' ? 0.05 : 0.2,
          friction: 0.012,
          frictionStatic: 0.02,
        });
        register(body, { kind: p.kind, pieceId: p.id });
        Composite.add(engine.world, body);
        break;
      }

      case 'bouncy': {
        const w = p.width ?? 110;
        const h = p.height ?? 20;
        const body = Bodies.rectangle(p.x, p.y, w, h, {
          isStatic: true,
          angle: rad,
          restitution: 0.9,
          friction: 0.02,
          label: 'bouncy',
        });
        register(body, { kind: 'bouncy', pieceId: p.id });
        Composite.add(engine.world, body);
        break;
      }

      case 'bumper': {
        const r = p.radius ?? 26;
        const body = Bodies.circle(p.x, p.y, r, {
          isStatic: true,
          restitution: 1.0,
          friction: 0.01,
          label: 'bumper',
        });
        register(body, { kind: 'bumper', pieceId: p.id });
        Composite.add(engine.world, body);
        break;
      }

      case 'fan': {
        const w = p.width ?? 86;
        const h = p.height ?? 22;
        const nx = Math.sin(rad);
        const ny = -Math.cos(rad);
        // Solid base slightly behind the emitter so balls falling from above ride the breeze cleanly
        const base = Bodies.rectangle(p.x - nx * 4, p.y - ny * 4, w, h, {
          isStatic: true,
          angle: rad,
          restitution: 0.25,
          friction: 0.05,
        });
        register(base, { kind: 'fan_base', pieceId: p.id });
        Composite.add(engine.world, base);
        fans.push({
          pieceId: p.id,
          x: p.x,
          y: p.y,
          angleDeg: p.angleDeg,
          width: w,
          range: p.range ?? 240,
          force: p.force ?? 0.0021,
        });
        break;
      }

      case 'conveyor': {
        const w = p.width ?? 170;
        const h = p.height ?? 22;
        const body = Bodies.rectangle(p.x, p.y, w, h, {
          isStatic: true,
          angle: rad,
          restitution: 0.1,
          friction: 0.1,
        });
        register(body, { kind: 'conveyor', pieceId: p.id });
        Composite.add(engine.world, body);
        conveyors.push({
          pieceId: p.id,
          body,
          angleDeg: p.angleDeg,
          direction: p.direction ?? 1,
          speed: p.speed ?? 4.2,
        });
        break;
      }

      case 'seesaw': {
        const w = p.width ?? 180;
        const h = p.height ?? 14;
        const beam = Bodies.rectangle(p.x, p.y, w, h, {
          angle: rad,
          density: 0.0008,
          friction: 0.02,
          frictionAir: 0.07,
          restitution: 0,
        });
        const pivot = Constraint.create({
          pointA: { x: p.x, y: p.y },
          bodyB: beam,
          stiffness: 1,
          length: 0,
        });
        register(beam, { kind: 'seesaw', pieceId: p.id });
        Composite.add(engine.world, [beam, pivot]);
        seesawBodies.push({ pieceId: p.id, body: beam });
        break;
      }

      case 'paddlewheel': {
        const r = p.radius ?? 52;
        const blade1 = Bodies.rectangle(p.x, p.y, r * 2, 12, {
          friction: 0.3,
          restitution: 0.3,
        });
        const blade2 = Bodies.rectangle(p.x, p.y, 12, r * 2, {
          friction: 0.3,
          restitution: 0.3,
        });
        const wheel = Body.create({
          parts: [blade1, blade2],
          angle: rad,
          density: 0.02,
          frictionAir: 0,
          restitution: 0.3,
        });
        const pivot = Constraint.create({
          pointA: { x: p.x, y: p.y },
          bodyB: wheel,
          stiffness: 1,
          length: 0,
        });
        register(wheel, { kind: 'paddlewheel', pieceId: p.id });
        for (const part of wheel.parts) {
          register(part, { kind: 'paddlewheel', pieceId: p.id });
        }
        Composite.add(engine.world, [wheel, pivot]);
        paddles.push({
          pieceId: p.id,
          body: wheel,
          angularSpeed: (p.direction ?? 1) * (p.speed ?? 0.042),
        });
        break;
      }

      case 'domino': {
        const w = p.width ?? 14;
        const h = p.height ?? 74;
        const domino = Bodies.rectangle(p.x, p.y, w, h, {
          angle: rad,
          density: 0.0011,
          friction: 0.65,
          frictionStatic: 0.9,
          frictionAir: 0.002,
          restitution: 0.15,
        });
        register(domino, { kind: 'domino', pieceId: p.id });
        Composite.add(engine.world, domino);
        dominoBodies.push({ pieceId: p.id, body: domino });
        break;
      }

      case 'tube': {
        const outX = p.targetX ?? p.x + 200;
        const outY = p.targetY ?? p.y;
        const sensor = Bodies.circle(p.x, p.y, p.radius ?? 26, {
          isStatic: true,
          isSensor: true,
        });
        register(sensor, { kind: 'tube_in', pieceId: p.id });
        Composite.add(engine.world, sensor);
        tubes.push({
          pieceId: p.id,
          inX: p.x,
          inY: p.y,
          outX,
          outY,
          exitAngleDeg: p.exitAngleDeg ?? 0,
          exitSpeed: p.exitSpeed ?? 9.5,
          cooldownByBodyId: new Map(),
        });
        break;
      }

      case 'egg_switch': {
        const w = p.width ?? 56;
        const h = p.height ?? 14;
        const triggerBody = Bodies.rectangle(p.x, p.y, w, h, {
          isStatic: true,
          isSensor: true,
          angle: rad,
        });
        const eggX = p.eggX ?? p.x + 120;
        const eggY = p.eggY ?? p.y - 120;
        const eggBody = Bodies.circle(eggX, eggY, 17, {
          restitution: 0.15,
          friction: 0.015,
          frictionAir: 0.002,
          density: 0.025,
          label: 'egg',
        });
        const latch = Constraint.create({
          pointA: { x: eggX, y: eggY },
          bodyB: eggBody,
          stiffness: 1,
          length: 0,
        });
        register(triggerBody, { kind: 'egg_trigger', pieceId: p.id });
        register(eggBody, { kind: 'egg', pieceId: p.id });
        Composite.add(engine.world, [triggerBody, eggBody, latch]);
        eggBodies.push(eggBody);
        eggSwitches.push({
          pieceId: p.id,
          triggerBody,
          eggBody,
          latch,
          triggered: false,
        });
        break;
      }

      case 'bell': {
        const sensor = Bodies.circle(p.x, p.y, p.radius ?? 28, {
          isStatic: true,
          isSensor: true,
        });
        register(sensor, { kind: 'bell', pieceId: p.id });
        Composite.add(engine.world, sensor);
        break;
      }
    }
  }

  const pieceById = new Map(pieces.map((p) => [p.id, p]));

  const sim: Simulation = {
    engine,
    toyBody,
    eggBodies,
    dominoBodies,
    seesawBodies,
    paddles,
    fans,
    conveyors,
    tubes,
    eggSwitches,
    pieceFlash,
    bodyMeta,
    level,
    pieces,
    steps: 0,
    toyGlazed: false,
    bellTriggered: new Set(),
    won: false,
    failedReason: null,
    events: [],
  };

  const isDynamicBall = (meta?: BodyMeta): boolean =>
    meta?.kind === 'toy' || meta?.kind === 'egg';

  Events.on(engine, 'collisionStart', (ev) => {
    for (const pair of ev.pairs) {
      const metaA = bodyMeta.get(pair.bodyA.id);
      const metaB = bodyMeta.get(pair.bodyB.id);
      if (!metaA || !metaB) continue;

      const handlePair = (
        first: Matter.Body,
        mFirst: BodyMeta,
        second: Matter.Body,
        mSecond: BodyMeta,
      ): void => {
        // Bouncy taffy pad
        if (mFirst.kind === 'bouncy' && isDynamicBall(mSecond) && mFirst.pieceId) {
          const piece = pieceById.get(mFirst.pieceId);
          if (piece) {
            const rad = degToRad(piece.angleDeg);
            const nx = Math.sin(rad);
            const ny = -Math.cos(rad);
            const tx = Math.cos(rad);
            const ty = Math.sin(rad);
            const tang = second.velocity.x * tx + second.velocity.y * ty;
            const bounceSpeed = piece.bounce ?? 12.2;
            Body.setVelocity(second, {
              x: nx * bounceSpeed + tx * tang * 0.45,
              y: ny * bounceSpeed + ty * tang * 0.45,
            });
            sim.pieceFlash.set(piece.id, 14);
            sim.events.push({ type: 'bounce', x: piece.x, y: piece.y });
          }
        }

        // Snozzberry bumper
        if (mFirst.kind === 'bumper' && isDynamicBall(mSecond) && mFirst.pieceId) {
          const piece = pieceById.get(mFirst.pieceId);
          if (piece) {
            const dx = second.position.x - first.position.x;
            const dy = second.position.y - first.position.y;
            const len = Math.hypot(dx, dy) || 1;
            const speed = piece.bounce ?? 11.2;
            Body.setVelocity(second, {
              x: (dx / len) * speed,
              y: (dy / len) * speed,
            });
            sim.pieceFlash.set(piece.id, 16);
            sim.events.push({ type: 'bumper', x: piece.x, y: piece.y });
          }
        }

        // Domino clack
        if (
          mFirst.kind === 'domino' &&
          (isDynamicBall(mSecond) || mSecond.kind === 'domino')
        ) {
          sim.events.push({
            type: 'domino',
            x: first.position.x,
            y: first.position.y,
          });
        }

        // Pneumatic tube entrance
        if (mFirst.kind === 'tube_in' && isDynamicBall(mSecond) && mFirst.pieceId) {
          const tube = sim.tubes.find((t) => t.pieceId === mFirst.pieceId);
          if (tube && (tube.cooldownByBodyId.get(second.id) ?? 0) === 0) {
            tube.cooldownByBodyId.set(second.id, 45);
            const er = degToRad(tube.exitAngleDeg);
            Body.setPosition(second, { x: tube.outX, y: tube.outY });
            Body.setVelocity(second, {
              x: Math.cos(er) * tube.exitSpeed,
              y: Math.sin(er) * tube.exitSpeed,
            });
            sim.pieceFlash.set(tube.pieceId, 18);
            sim.events.push({ type: 'tube', x: tube.inX, y: tube.inY });
            sim.events.push({ type: 'tube', x: tube.outX, y: tube.outY });
          }
        }

        // Egg switch trigger
        if (
          mFirst.kind === 'egg_trigger' &&
          (isDynamicBall(mSecond) || mSecond.kind === 'domino') &&
          mFirst.pieceId
        ) {
          const sw = sim.eggSwitches.find((e) => e.pieceId === mFirst.pieceId);
          if (sw && !sw.triggered) {
            sw.triggered = true;
            Composite.remove(sim.engine.world, sw.latch);
            Body.setVelocity(sw.eggBody, { x: 0.3, y: 1.5 });
            sim.pieceFlash.set(sw.pieceId, 20);
            sim.events.push({
              type: 'egg_release',
              x: sw.eggBody.position.x,
              y: sw.eggBody.position.y,
            });
          }
        }

        // Candy Bell checkpoint
        if (mFirst.kind === 'bell' && mSecond.kind === 'toy' && mFirst.pieceId) {
          if (!sim.bellTriggered.has(mFirst.pieceId)) {
            sim.bellTriggered.add(mFirst.pieceId);
            sim.toyGlazed = true;
            sim.pieceFlash.set(mFirst.pieceId, 24);
            sim.events.push({
              type: 'bell',
              x: first.position.x,
              y: first.position.y,
            });
          }
        }

        // Goal crate!
        if (mFirst.kind === 'goal' && mSecond.kind === 'toy') {
          if (sim.level.goal.requireBell && !sim.toyGlazed) {
            sim.failedReason = 'The toy needs to pass through the Golden Glaze Bell first!';
          } else if (!sim.won) {
            sim.won = true;
            sim.events.push({
              type: 'win',
              x: second.position.x,
              y: second.position.y,
            });
          }
        }
      };

      handlePair(pair.bodyA, metaA, pair.bodyB, metaB);
      handlePair(pair.bodyB, metaB, pair.bodyA, metaA);
    }
  });

  // Active conveyor pushing
  Events.on(engine, 'collisionActive', (ev) => {
    for (const pair of ev.pairs) {
      const metaA = bodyMeta.get(pair.bodyA.id);
      const metaB = bodyMeta.get(pair.bodyB.id);
      if (!metaA || !metaB) continue;

      const applyConveyor = (convBody: Matter.Body, convMeta: BodyMeta, rider: Matter.Body, riderMeta: BodyMeta): void => {
        if (convMeta.kind !== 'conveyor' || !convMeta.pieceId) return;
        if (riderMeta.kind !== 'toy' && riderMeta.kind !== 'egg' && riderMeta.kind !== 'domino') return;
        const conv = sim.conveyors.find((c) => c.pieceId === convMeta.pieceId);
        if (!conv) return;
        const rad = degToRad(conv.angleDeg);
        const tx = Math.cos(rad) * conv.direction;
        const ty = Math.sin(rad) * conv.direction;
        const currentTang = rider.velocity.x * tx + rider.velocity.y * ty;
        const targetTang = conv.speed;
        const blend = 0.28;
        const dv = (targetTang - currentTang) * blend;
        Body.setVelocity(rider, {
          x: rider.velocity.x + tx * dv,
          y: rider.velocity.y + ty * dv,
        });
      };

      applyConveyor(pair.bodyA, metaA, pair.bodyB, metaB);
      applyConveyor(pair.bodyB, metaB, pair.bodyA, metaA);
    }
  });

  return sim;
}

export function stepSimulation(sim: Simulation): void {
  sim.steps += 1;

  // Decay visual flashes and tube cooldowns
  for (const [id, ticks] of sim.pieceFlash.entries()) {
    if (ticks <= 1) sim.pieceFlash.delete(id);
    else sim.pieceFlash.set(id, ticks - 1);
  }
  for (const tube of sim.tubes) {
    for (const [bodyId, cd] of tube.cooldownByBodyId.entries()) {
      if (cd <= 1) tube.cooldownByBodyId.delete(bodyId);
      else tube.cooldownByBodyId.set(bodyId, cd - 1);
    }
  }

  // Keep paddlewheels spinning smoothly at constant angular velocity
  for (const paddle of sim.paddles) {
    Body.setAngularVelocity(paddle.body, paddle.angularSpeed);
  }

  // Keep un-triggered egg latches rock steady and apply Fizzy Lifting Fan forces
  for (const sw of sim.eggSwitches) {
    if (!sw.triggered) {
      Body.setPosition(sw.eggBody, sw.latch.pointA);
      Body.setVelocity(sw.eggBody, { x: 0, y: 0 });
    }
  }

  const dynamicBodies: Matter.Body[] = [
    sim.toyBody,
    ...sim.eggSwitches.filter((e) => e.triggered).map((e) => e.eggBody),
  ];

  for (const fan of sim.fans) {
    const rad = degToRad(fan.angleDeg);
    const nx = Math.sin(rad);
    const ny = -Math.cos(rad);
    const tx = Math.cos(rad);
    const ty = Math.sin(rad);

    for (const b of dynamicBodies) {
      const dx = b.position.x - fan.x;
      const dy = b.position.y - fan.y;
      const along = dx * nx + dy * ny;
      const perp = dx * tx + dy * ty;
      if (along >= -10 && along <= fan.range && Math.abs(perp) <= fan.width * 0.62) {
        // Gentle falloff near the top of the fizz column
        const strength = 1 - Math.max(0, along / fan.range) * 0.25;
        Body.applyForce(b, b.position, {
          x: nx * fan.force * b.mass * strength,
          y: ny * fan.force * b.mass * strength,
        });
        // Subtle aerodynamic centering & vertical damping so it floats whimsically
        Body.setVelocity(b, {
          x: b.velocity.x * 0.994 - tx * perp * 0.0005,
          y: b.velocity.y * 0.99,
        });
        if (sim.steps % 18 === 0) {
          sim.events.push({ type: 'fizz', x: b.position.x, y: b.position.y });
        }
      }
    }
  }

  Engine.update(sim.engine, PHYSICS_DT);

  // Check if Toy fell into the Chocolate River!
  if (!sim.won && !sim.failedReason && sim.toyBody.position.y > CHOCOLATE_Y + 8) {
    sim.failedReason = 'Sploosh! Swept into the Chocolate River!';
    sim.events.push({
      type: 'chocolate',
      x: sim.toyBody.position.x,
      y: CHOCOLATE_Y,
    });
  }
}

export function countModifiedPieces(pieces: PlacedPieceState[]): {
  tunedCount: number;
  addedCount: number;
  totalCount: number;
} {
  let tunedCount = 0;
  let addedCount = 0;
  for (const p of pieces) {
    if (p.sourceInventoryId) {
      addedCount += 1;
    } else if (!p.locked) {
      const moved =
        Math.hypot(p.x - p.initialX, p.y - p.initialY) > 6 ||
        Math.abs(normalizeAngleDelta(p.angleDeg - p.initialAngleDeg)) > 2 ||
        p.direction !== p.initialDirection;
      if (moved) tunedCount += 1;
    }
  }
  return { tunedCount, addedCount, totalCount: tunedCount + addedCount };
}

export function normalizeAngleDelta(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}
