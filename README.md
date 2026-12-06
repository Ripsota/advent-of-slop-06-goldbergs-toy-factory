# Wonka’s Goldberg Toy Factory (Advent of AI Slop, Day 6)

An interactive 2D Rube Goldberg toy-making contraption builder styled after the 1971 *Willy Wonka & the Chocolate Factory* Inventing Room, built for Day 6 ("Goldberg’s toy factory") of [Advent of AI Slop](https://advent-of-slop.quesma.com/day/6/).

## What was built

- **10 Escalating Inventing Room Levels (`src/levels.ts`, `src/physics.ts`)**:
  - Powered by deterministic fixed-timestep 2D rigid-body physics (`matter-js`).
  - Each level increases the challenge by requiring one more element to be changed or added — starting at **1 element** in Level 1 up to **10 elements** in Level 10 (`tuned + added = level number`).
  - Contraption elements include Candy Cane Ramps, Marshmallow Taffy Trampolines, Snozzberry Pinball Bumpers, Fizzy Lifting Fans, Whipple-Scrumptious Conveyors, Oompa Seesaws, Chocolate Paddlewheels, Giant Wonka-Bar Dominoes, Augustus’s Pneumatic Vacuum Pipes, Golden Egg Drop Switches, and Golden Glaze Bells.
- **1971 Wonka Inventing Room Visuals & Audio (`src/renderer.ts`, `src/audio.ts`)**:
  - Technicolor velvet-plum & brass Inventing Room backdrop with arched Victorian factory windows, boiler gears, wobbling pressure gauge, animated Oompa Loompa helpers, and a flowing Chocolate River along the factory floor.
  - Drag-and-drop Toymaker’s Satchel, on-canvas drag & rotation gizmo (`Q`/`E`/`R`, `F` to flip, `Space` to pull the lever), Oompa Blueprint Hint ghosts (`H`), and Golden Ticket celebrations.
  - Synthesized Web Audio sound effects for levers, taffy bounces, pinball chimes, fizzy bubbles, domino clacks, pneumatic whooshes, chocolate splashes, and calliope win fanfare.

## Sources

- **Physics engine**: [Matter.js](https://brm.io/matter-js/) (`matter-js`)
- **Typography**: [Cinzel Decorative](https://fonts.google.com/specimen/Cinzel+Decorative) and [Playfair Display](https://fonts.google.com/specimen/Playfair+Display) via Google Fonts
- **Artwork & Audio**: Custom HTML5 Canvas 2D artwork and procedural Web Audio API synthesis (no external image or audio assets)
- **Aesthetic inspiration**: *Willy Wonka & the Chocolate Factory* (1971)

## How it was made

- **Model**: Gemini 4 Hydrogen (High)
- **Agent**: Antigravity
- **Tokens used**: Not exposed inside the agent runtime (tracked in the Antigravity session UI)

## Commands

```sh
pnpm install
pnpm dev                # http://localhost:5173/
pnpm build              # typecheck and build to dist/
node scripts/verify-levels.ts   # verify all 10 levels solve cleanly
```
