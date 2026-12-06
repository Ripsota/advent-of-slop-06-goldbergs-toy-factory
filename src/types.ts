export const WORLD_W = 1200;
export const WORLD_H = 680;
export const CHOCOLATE_Y = 640;

export type PieceKind =
  | 'ramp'
  | 'bouncy'
  | 'bumper'
  | 'fan'
  | 'conveyor'
  | 'seesaw'
  | 'paddlewheel'
  | 'domino'
  | 'tube'
  | 'egg_switch'
  | 'bell'
  | 'wall';

export interface PieceSolution {
  x?: number;
  y?: number;
  angleDeg?: number;
  direction?: 1 | -1;
}

export interface LevelPiece {
  id: string;
  kind: PieceKind;
  label?: string;
  x: number;
  y: number;
  angleDeg: number;
  width?: number;
  height?: number;
  radius?: number;
  direction?: 1 | -1;
  speed?: number;
  bounce?: number;
  force?: number;
  range?: number;
  targetX?: number;
  targetY?: number;
  exitAngleDeg?: number;
  exitSpeed?: number;
  eggX?: number;
  eggY?: number;
  locked: boolean;
  canMove?: boolean;
  canRotate?: boolean;
  canFlip?: boolean;
  solution?: PieceSolution;
}

export interface InventoryItem {
  id: string;
  kind: PieceKind;
  label: string;
  width?: number;
  height?: number;
  radius?: number;
  angleDeg: number;
  direction?: 1 | -1;
  speed?: number;
  bounce?: number;
  force?: number;
  range?: number;
  canRotate?: boolean;
  canFlip?: boolean;
  solution: {
    x: number;
    y: number;
    angleDeg: number;
    direction?: 1 | -1;
  };
}

export interface ToySpec {
  name: string;
  icon: 'gobstopper' | 'duck' | 'rocket' | 'train' | 'nutcracker';
  color: string;
  accent: string;
}

export interface LevelDef {
  id: number;
  title: string;
  subtitle: string;
  quote: string;
  toy: ToySpec;
  dropper: {
    x: number;
    y: number;
    vx?: number;
  };
  goal: {
    x: number;
    y: number;
    width: number;
    height: number;
    requireBell?: boolean;
  };
  pieces: LevelPiece[];
  inventory: InventoryItem[];
}

export interface PlacedPieceState {
  id: string;
  sourceInventoryId?: string;
  kind: PieceKind;
  label?: string;
  x: number;
  y: number;
  angleDeg: number;
  width?: number;
  height?: number;
  radius?: number;
  direction?: 1 | -1;
  speed?: number;
  bounce?: number;
  force?: number;
  range?: number;
  targetX?: number;
  targetY?: number;
  exitAngleDeg?: number;
  exitSpeed?: number;
  eggX?: number;
  eggY?: number;
  locked: boolean;
  canMove: boolean;
  canRotate: boolean;
  canFlip: boolean;
  initialX: number;
  initialY: number;
  initialAngleDeg: number;
  initialDirection: 1 | -1;
  solution?: PieceSolution;
}

export interface SimEvent {
  type:
    | 'bounce'
    | 'bumper'
    | 'domino'
    | 'tube'
    | 'egg_release'
    | 'bell'
    | 'fizz'
    | 'win'
    | 'chocolate'
    | 'wall';
  x: number;
  y: number;
  intensity?: number;
}
