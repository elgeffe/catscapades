# Catscapades

A small game about being a cat in somebody's flat. You have a to-do list. The
person who lives there has a day of their own and would like to get on with it.

Everything in it is generated when the page loads: the cat is grown from a
description of its bones, muscles and fat, the flat is built from code, and
every sound is synthesised. There are no model, texture or audio files.

```bash
npm install
npm run dev        # then open the address Vite prints
```

## What is in it

- **A cat built from anatomy.** A skeleton, two dozen muscles, nine fat pads
  and the skin that follows from them, with shell fur, seven coats and a
  slider from lean to round. Its mouth shuts to a furred crease and opens on
  gums, a tongue and teeth.
- **Movement that is solved, not played back.** Paws are planted on the real
  floor, the spine bends into turns, the hips follow the shoulders, and the
  rump and belly carry on moving after the rest of the cat has stopped.
- **A cat with a life of its own.** Leave it alone and it sits down, licks a
  paw and washes its face with it, yawns, lies down and goes to sleep with its
  chin on the floor. Later it wakes, yawns again, gets up and has a long
  stretch. It breathes all the while, in its ribs, flank and belly: hard after
  a run, slow and deep asleep. Touch a key and it drops all of it.
- **Leaps that look before they go.** Hold jump to see where the cat will land:
  up onto a worktop, down off a shelf, across a gap, along a narrow ledge.
- **A hunter.** There is a fly in the flat. It buzzes round the cat's head,
  comes down on the floor, and is gone the moment a cat walks up to it. Creep
  to within a spring of it and hold jump: the cat sinks onto its chest with
  its rump in the air, its hips start to swing and its hind paws to tread,
  faster and faster, and when you let go it comes down with both forepaws on
  the fly, holds it there and eats it. A quick paw can knock one out of the
  air. One it cannot get at, it sits and chatters its teeth at. Its own toys
  get sprung on too, and shoot out from under its paws.
- **A flat full of things that are not nailed down.** Four rooms and about 75
  loose objects with real physics: mugs smash, plants tip, the fish is there
  for the taking.
- **A person with a routine.** They work, make coffee, read, doze off, come
  running at a crash, put things back, shoo cats off worktops, fill the bowl
  when asked loudly enough, and occasionally fall over the cat.
- **A to-do list.** Fifteen small ambitions, from "Knock the mug off the
  desk" to "Leave the toy mouse on the human's pillow", ending in a nap.

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | WASD or arrows | Left stick |
| Look | Mouse | Right stick |
| Zoom | Mouse wheel | |
| Run | Shift | Right trigger |
| Creep | Ctrl or C | Left trigger |
| Jump (hold to aim, let go to leap or pounce) | Space | A |
| Swat | E or left click | X |
| Pick up, put down, eat | F or right click | B |
| Meow | Q | Y |
| Sit, then lie down | Z or X | D-pad down |
| Scratch | R | Right bumper |
| To-do list | Tab | Back |
| Pause | Esc or P | Start |

Prompts on screen follow whichever of the two you touched last. Coat, build,
picture quality, sound level and look speed are on the title and pause screens
and are remembered.

## Commands

```bash
npm run dev          # development server
npm run build        # type-check, then build the static site into dist/
npm run preview      # serve the built site
npm run typecheck    # strict TypeScript, no emit
npm test             # the whole game, played headless by vitest
npm run shot -- "<page and query>" out.png    # one headless screenshot
npm run listen -- leisure:yawn 3              # a level meter for one of the sounds
```

Pushing to `main` builds and publishes `dist/` to GitHub Pages.

## How the cat is made

1. **Anatomy** (`src/cat/anatomy.ts`). Joints at real feline proportions, then
   the masses that hang on them: rib cage, shoulder blades, the long thigh
   muscles, the belly pouch, rump fat. Each mass is a signed-distance shape
   that knows which bone, muscle or fat pad owns it. The mouth is grown ajar,
   with the upper lip carved to fit the jaw that shuts into it, and the rig
   holds it closed.
2. **Skin** (`src/creature/`). The smooth union of those shapes is skinned with
   Surface Nets into one watertight mesh. Every vertex asks which masses it is
   the surface of and inherits their bone weights, fur length, groom direction
   and coat region. Nothing is painted by hand: change a muscle and the
   silhouette, the skinning and the wobble all follow.
3. **Coat and fur** (`src/cat/coat.ts`, `src/creature/fur.ts`). Patterns are
   evaluated per vertex in the rest pose, so stripes slide with the muscle
   under them. Fur is a stack of instanced shells with tapering strands and
   its own inertia.
4. **Rig** (`src/cat/rig.ts`). The pose is a few world-space goals: where the
   hips and shoulders are, where each paw stands, what the head looks at. The
   rig solves the rest: spline spine and neck, two-bone leg chains with
   digitigrade feet, shoulder blades that ride free on the rib cage. The body
   wall hangs on bones of its own along the spine, which swell with the breath
   and carry the belly and the muscles slung from them out with it.
5. **Soft tissue** (`src/creature/soft-tissue.ts`). Once the bones are posed,
   each muscle is re-hung between its attachments, stretches, swells as it
   shortens and stiffens when its group fires; each fat pad is a looser sprung
   mass that sags, lags and squashes. Slack tissue ripples on a landing and a
   driving haunch does not.
6. **Locomotion and jumping** (`src/cat/locomotion.ts`, `src/cat/jump.ts`).
   A stride clock decides when a paw may lift; a lifted paw is aimed at real
   ground under where its hip will be. Jumps are planned arcs to a landing
   found by reading the scene, with crouch, thrust, flight and landing all
   solved by the same rig.
7. **Leisure** (`src/cat/leisure.ts`). What the cat does when nothing is asked
   of it, as goals for the same rig: a paw held up in front of a head that
   leans into it, forepaws walked out ahead of a chest that goes down to the
   floor, a jaw let go as far as it opens. Nothing here is a recorded
   movement either, so a stretch stops at a wall and a wash ends the moment
   the cat is wanted.
8. **The hunt** (`src/cat/controller.ts`, `src/cat/jump.ts`). The coil is a
   posture like sitting: chest down over the forepaws, hind paws drawn up
   under hips that stay high, spine bunched. The wiggle is nothing but the
   hips swung from side to side over hind paws that are picked up and put
   down again in turn, each one real step; the head does not move. What the
   rump, the thighs and the belly do about it is left to the soft tissue,
   which is why the rump of the roundest cat swings nearly twice as far as
   the leanest one's. A pounce is a jump whose landing is worked backwards
   from where the forepaws must come down.

## Where things are

| Path | What it is |
|---|---|
| `src/main.ts` | Start-up, the frame loop, title, pause and end |
| `src/game/simulation.ts` | The game without the picture: physics, flat, props, cat, human and the rules between them. Runs headless |
| `src/game/game.ts` | The simulation plus renderer, camera, prompts and day's statistics |
| `src/game/tasks.ts` | The to-do list. It only watches the simulation |
| `src/game/fly.ts`, `fly-view.ts` | The fly: where it goes and what frightens it, and separately how it is drawn |
| `src/game/graphics.ts`, `camera.ts`, `input.ts`, `settings.ts` | Renderer and post-processing, follow camera, keyboard and gamepad, saved settings |
| `src/game/script.ts` | Scripted input for tests and screenshots |
| `src/cat/` | Anatomy, coat, rig, locomotion, jumping, behaviour, leisure, tail, eyes, ears, whiskers, teeth |
| `src/creature/` | Shared machinery for generated bodies: SDF shapes, Surface Nets, skin binding, fur, soft tissue, reading a colour back off the skin |
| `src/human/` | The person: generated body, rig, way-finding and the brain |
| `src/world/` | The flat (`level.ts` is the only file that knows where things are), furniture, the prop catalogue, procedural textures |
| `src/physics/physics.ts` | Rapier, wrapped. Props are dynamic; the cat and the human are kinematic |
| `src/audio/audio.ts` | Every sound, synthesised |
| `src/ui/` | The heads-up display, in plain DOM and CSS |
| `src/lab/lab.ts`, `lab.html` | The creature lab: the cat or the human alone on a contact sheet |
| `scripts/shot.mjs` | Headless screenshots of either page |
| `scripts/listen.mjs` | A level meter for any one of the sounds, played headless |

## Looking at things without playing

The game and the lab both take their set-up from the address, and both set
`window.__ready` and `window.__info` when a frame is done, which is what
`scripts/shot.mjs` waits for.

```bash
# The cat from four sides, then in clay, then yawning, then a trot as six successive moments
npm run shot -- "lab.html?views=side,quarter,front,face" cat.png
npm run shot -- "lab.html?views=side,quarter&mat=clay" clay.png
npm run shot -- "lab.html?views=face&jaw=1" yawn.png
npm run shot -- "lab.html?scene=walk&speed=1.9&t=2&strip=6&interval=0.06" trot.png

# A full breath; a wash as sixteen successive moments; the cat a minute and a half into being left alone
npm run shot -- "lab.html?views=side,front&breath=1" breath.png
npm run shot -- "lab.html?scene=idle&posture=sit&do=wash&t=1.55&strip=16&interval=0.36&views=hero&columns=4" wash.png
npm run shot -- "lab.html?scene=idle&t=89.4&views=side" stretch.png

# The wiggle from behind as eight successive moments, in clay; then the same with the flesh frozen to the bones
npm run shot -- "lab.html?scene=play&drive=idle:0.5,jump:3&t=2&strip=8&interval=0.035&views=rump&mat=clay" wiggle.png
npm run shot -- "lab.html?scene=play&drive=idle:0.5,jump:3&t=2&strip=8&interval=0.035&views=rump&mat=clay&loose=0" stiff.png
# A pounce on something a metre off, from the wind-up to the eating of it
npm run shot -- "lab.html?scene=play&prey=0,0.005,0.95&drive=idle:0.5,jump:1.6,idle:2&t=2&strip=10&interval=0.07" pounce.png

# One frame of the game: start by the sofa, scratch it for five seconds, look from the side
npm run shot -- "index.html?shot=1&hud=play&at=-2.62,0,-1.6,-90&drive=idle:0.4,scratch:5&t=0.3&orbit=20,18,1.5" sofa.png
# The fly sat down a metre in front of the cat, and the cat about to spring on it
npm run shot -- "index.html?shot=1&hud=play&at=0.6,0,-0.4,0&fly=0.6,0.004,0.6&drive=idle:0.3,jump:0.75&t=0&orbit=35,14,1.25" stalk.png
```

The parameters are listed at the top of `src/main.ts` and `src/lab/lab.ts`,
and the little language `drive=` speaks is described in `src/game/script.ts`.

Sound has a meter in place of a picture. `npm run listen -- meow:1` plays one
of the simulation's events in a headless browser and prints its level and
where its energy sits, twenty times a second; `purr` is held on and breathed
through, and `buzz:3` is the fly hanging in the air three metres off.

## Tests

`npm test` plays the game without a renderer: the rig returns the rest pose for
the rest goals, paws do not slide in stance, the belly swings when the cat
brakes and then settles, the mouth shuts with neither lining nor a tooth left
showing, a breath moves the skin of the flank by millimetres and the paws not
at all, a cat left alone sits, washes, yawns, sleeps, wakes and stretches and
drops any of it when asked, the jump planner reaches the worktop but not the
top of the wardrobe, a cat about to spring swings its hips over paws that
tread without sliding while its head stays where it is, both forepaws come
down on what it sprang at, the fly sits for a cat that creeps and is gone
before one that walks, can be knocked out of the air and never sits inside
the furniture,
the human makes coffee, comes running, shoos, tidies and feeds, and a scripted
cat gets through every item on the to-do list.

## Known limitations

- Desktop browsers with WebGL 2 only. There are no touch controls.
- The picture is tuned by eye in a software renderer; sharpness adapts to the
  frame rate, and "Picture" on the title screen trades fur and shadows for
  speed.
- Sound has been metered, not heard: its levels and timing are checked with
  `npm run listen`, and whether a yawn sounds like a yawn still needs ears.
- The fly is drawn nearly twice life size so that it can be found at all, and
  across the room it is still a speck: the buzz and the cat's own head, which
  follows it, are the better guides. A sitting fly is the only one that can
  be sprung on.
- One flat, one person, one day.

## Licence

Apache 2.0. See `LICENSE`.
