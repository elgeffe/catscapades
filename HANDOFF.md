# Handover

Written on 30 November 2026, when work on this branch was stopped part-way
at the owner's request. It says what is built, how it stands, what is known
to be wrong and what is still to do, for whoever picks it up next and has
seen none of it. Read `AGENTS.md` first (the rules of the house) and use the
`README.md` as the long description of everything that exists; this file
only says where the work had got to.

## Where it stands

- Branch `claude/project-thread-2sgweq`, pull request 6 into `main`, open and
  not merged. Pull request 7 (the cat's purr, meow and chatter, rebuilt) was
  merged into this branch and is part of it.
- At the commit that added this file: `npm run typecheck` passes, `npm test`
  passes (260 tests in 30 files, about 40 seconds), `npm run build` passes.
- What has been looked at and what has only been tested is said in each
  section below. Nothing here has been played by hand: every picture was
  taken by the headless renderer and every sound was metered, not heard.

## What the owner asked for

The brief: push the cat to the limit of what can be done. Movement of the
quality of the cat in *Stray*, soft tissue and muscle that move like the real
thing, in a game of mischief in the manner of *Untitled Goose Game*, with
full freedom over how. It stays an original game: nothing is copied from
either, and no asset files are added.

The last feedback, which is what the unfinished work below comes from:

1. "I got stuck in the bed for some reason." Done; see the next section.
2. "I also still think the locomotion of the cat can be improved
   significantly, and the body shape." Not started. It is good now, they
   said, but the model in *Stray* was so much better that they wonder how
   close this can get.

The piece under way when that arrived was the person picking the cat up.
Nobody asked for it: it was the next thing planned under the brief. It is
part built and was set aside for the two items above.

## What is built

The README describes all of it; in a paragraph: a cat grown at load from an
anatomy of bones, muscles and fat (`src/cat/anatomy.ts`), skinned, furred,
breathing, with soft tissue that lags and wobbles; a rig that is solved from
goals and never played back (`src/cat/rig.ts`); footfalls planned on the real
ground at a walk, trot and gallop, turning on the spot, stepping up and down
(`src/cat/locomotion.ts`); leaps that look first (`src/cat/jump.ts`); a cat
that hunts, pounces, swats, pushes things off tables, washes, sleeps and
chatters (`src/cat/controller.ts`, `leisure.ts`, `chatter.ts`); a flat with
furniture and props (`src/world/`); a person with a day of their own, hands
that take hold of things, a lap, and a hand to stroke the cat with
(`src/human/`); a to-do list of mischief (`src/game/tasks.ts`); coats and
builds that change while the cat is drawn; sound made from nothing
(`src/audio/`); a title screen, settings and a pause menu (`src/ui/`).

## The last thing done: a cat that cannot be left stuck

**What was wrong.** The bed's frame stood 3 cm proud of the mattress all
round, as ground, 22 cm below the mattress top. Beside the pillows, where the
duvet does not cover it, a paw could step down onto that rim. Each end of the
cat reckons its height from where its paws stand, so that end then reckoned
itself inside the mattress, and from there every way on looked like either
no floor or a drop. The cat could not walk any way at all. In random play on
the bed, 11 of 60 goes ended like that.

**What was changed.**

- `src/world/furniture.ts`: the bed's frame is an obstacle, not ground.
- `src/cat/locomotion.ts`:
  - `surface()`: an end of the cat that finds itself inside what it is over
    is taken to stand on top of it.
  - `footing()` and `same()`: a paw goes a long way down (`DEEP`, 12 cm)
    only where the end of the cat it belongs to is going too.
  - `holdToFloor()`: the body goes down a deep step only where there is room
    for it at the bottom, and "no floor found" from a point that is inside
    something is no longer taken for a drop.
  - `advanceSwing()`: a paw whose landing has no floor under it is brought
    nearer the body until it has (`NEARER`). No paw is put down on air.
  - The pull that keeps the shoulders from leaving the hips now asks whether
    there is room, where it used to move them through walls.
- `src/physics/physics.ts`: `slide()` used to ignore whatever the body was
  already in, so a body a few millimetres into a wall could walk on through
  it. Now it is eased out the shortest way (`waysOut`, `EASE_OUT`) and
  cannot go further in. People are left out of that on purpose: a cat on a
  lap is up against whoever's lap it is.
- `src/cat/jump.ts`: `roomToStand()`. A leap lands with room for the cat's
  nose and rump, moved back from a wall if need be, and is not made at all
  where there is none. It asks `CatEnvironment.room()`, which is new: unlike
  `sweep()` it counts what the ball starts inside, and it does not count
  people.

**How it was found, and how to find the next one.** Not by looking at the
bed. `src/game/roam.test.ts` sets a cat down at random, gives it orders at
random (every direction, every pace, and leaps), and whenever it has been
told to go for a second and has got nowhere, tries all eight directions on
foot and then a leap each way. A cat that still has not got anywhere is
stuck, and the place is printed. To hunt for more, copy `roam()` into a
script, run it with `npx vite-node`, and raise the number of goes and their
length; counting the steps on which `physics.ballIsIn()` finds either end
of the cat in something shows how it gets into things as well.

**How it measures now.** 150 goes of 25 seconds over the whole flat, with
leaps (583 of them, landing at 26 different heights): stuck 0 times. Steps
spent with an end of the cat in something: 914, down from 9341; the deepest
3.5 cm, down from 25 cm. On the bed alone the 40 goes in the test pass; a
longer run of 150, made before the last changes to how leaps land, found
none either.

**What the tests do and do not show.** Against the code as it was, the bed
test finds five stuck places and "comes out on top of whatever it finds
itself inside" fails. The whole-flat test passes against the old code as
well, because there a leap always got the cat out: it guards against new
traps and is not proof of the old one. The bed was looked at in two
pictures after the change, beside the pillows and along its edge; the cat
stood on it with its paws on it. Nobody has played it.

**Known to be still wrong here.**

- A body still gets up to 3.5 cm into the top edge of something now and then,
  where the way out is up and not sideways: the armrest of the chair in the
  study at about (5.08, 0.44, 1.26), and where a top at 0.90 m meets one at
  1.08 m at about (-0.23, 4.2). It comes out again by itself.
- A leap from the top of the tallest furniture takes the middle of the cat
  to 2.54 m under a ceiling at 2.6 m. `arcClear()` sweeps a ball of 5.5 cm,
  so its back and ears probably show through the ceiling for a moment. Not
  looked into.
- The cat no longer steps down into the gap between the two pillows, or off
  the side of a pillow onto the strip of mattress beside it. It turns away,
  or has to be jumped. Stepping across a gap narrower than itself is the
  proper answer and belongs with the work on how it walks.
- `holdToFloor()` lets a probe that is inside something pass as "not a
  drop". That is safe only because `slide()` now stops a body going further
  into anything. If `slide()` is loosened, look at this again.

## Still to do, in the order it was asked for

### 1. How the cat moves

Not started. The owner's words are in "What the owner asked for". The aim is
a walk, a trot and a gallop that could be set beside film of a real cat.

Where it lives: the stride clock, footfalls, the two girdles and their
heights in `src/cat/locomotion.ts` (`strideLength`, `dutyFactor`, the phase
lags in the section headed "stride clock", `solve`); the spine, neck,
shoulder blades and legs in `src/cat/rig.ts`; the paces in `SPEED` in
`src/cat/controller.ts` (sneak 0.45, walk 0.85, trot 1.9, run 3.7 m/s).

Start by looking, before changing anything:

```bash
npm run shot -- "lab.html?scene=walk&speed=0.85&t=2&strip=8&interval=0.05&views=side" walk.png
npm run shot -- "lab.html?scene=walk&speed=1.9&t=2&strip=8&interval=0.04&views=side" trot.png
npm run shot -- "lab.html?scene=walk&speed=3.7&t=2&strip=8&interval=0.03&views=side" gallop.png
```

and the same with `views=top`, `views=front` and `mat=clay`. Then set each
strip beside what a real cat does. What follows is from memory of the
literature and is a list of things to check, not of faults found: none of it
has been compared with the model yet.

- **Walk.** Four beats in lateral sequence: left hind, left fore, right hind,
  right fore. Two or three paws on the ground at any moment. The hind paw
  comes down in or just behind the print the forepaw on its side has left.
  The shoulder blades rise in turn above the line of the back, which is most
  of what makes a walking cat look like one. The hips sway and roll a
  little, the back bends from side to side, and the head is carried almost
  level: it neither bobs nor swings with the shoulders.
- **Trot.** Diagonal pairs, two beats, the back held nearly straight.
- **Gallop.** At speed a rotary gallop: the hind paws land one after the
  other, then the forepaws in the same order round. The back does much of
  the work: it rounds as the hind legs come under and through past the
  forepaws, and straightens as they drive, and there is a moment in the air
  after each. The head still stays level while the body works under it.
- **Weight.** The body is carried over the paws that are down, so it moves
  from side to side and fore and aft through a stride, and the legs that
  carry it give a little as they take the load.
- **Sources to start from**, to be verified before they are relied on:
  Hildebrand's gait diagrams for footfall timing, and Goslow, Reinking and
  Stuart (1973), "The cat step cycle", for joint angles through a stride.

Also noted while fixing the bed: a cat should step across a gap narrower
than itself (pillow to pillow, nightstand to bed), and on a ledge narrower
than its stance it should put its paws in one line.

Rules that hold: motion is solved from goals and never played back; a paw in
stance does not move (there are tests for both, and they must keep
passing); say what was seen in pictures and what was only tested.

### 2. The cat's shape

Not started. The owner thinks the body shape can be improved a good deal.

Where it lives: `src/cat/anatomy.ts` and nowhere else. The rule in
`AGENTS.md` is to fix a shape by changing the anatomy (where a bone is, how
big a muscle or a fat pad is), never by moving vertices afterwards. Skin
weights, fur, the coat's regions and the wobble all follow from it, and so
do the builds the sliders offer.

Start by looking:

```bash
npm run shot -- "lab.html?views=side,quarter,front,top" shape.png
npm run shot -- "lab.html?views=side,quarter,front,face&mat=clay" clay.png
```

and measure the model before changing it (the lab draws a grid of 10 cm
squares; the skeleton's rest pose and `anatomy.landmarks` have the
numbers), then set it
beside photographs of a real cat from the side, the front and above. Things
to compare, again as a list to check and not as faults found: how long the
body is against how tall it stands at the shoulder; how deep the chest is
against the tuck of the belly behind it; the size of the head against the
body and the length of the neck; how far the shoulder blades and the hips
show; the angles of the hind leg and how high the hock is; the size of the
paws; the set and size of the ears; the length and thickness of the tail.

A change of shape has to survive everything that is derived from it. The
tests that will say so are `src/cat/cat-model.test.ts`, `grower.test.ts`,
`back.test.ts`, `mouth.test.ts`, `breath.test.ts` and `rig.test.ts`; the
line a hand strokes along (`src/human/fuss.test.ts`) is held to the skin to
within millimetres and will move with it.

### 3. The person picking the cat up

Part built, never run, and nothing uses it yet.

What is in the tree:

- `src/cat/hang.ts`, `CatHang`: the cat's side of being held. Two hands have
  it round the ribs (`take`, then `carry` each step); the chest goes where
  the hands go; the hindquarters hang from the back as a weight on a string
  and swing; a paw stays on what it stands on until its leg runs out and
  then hangs; it can kick (`struggle`), snap at a hand (`bite`), and be let
  go of (`letGo`) to come down onto its forepaws or, with nothing under it,
  to fall. **This file has never been executed.** Treat it as a careful
  draft.
- `CatJump.drop()` in `src/cat/jump.ts`: a cat let go of in mid-air falls,
  turns over and lands on its feet. Written with `landing()` split out of
  the leap for it to share. Not tested.
- `ribs` among the landmarks in `src/cat/anatomy.ts` and `Cat.ribs()` in
  `src/cat/cat.ts`: where the hands go and how wide the cat is there.
  `Cat.heading` now answers sensibly for a cat that is up on end.

What is not there, and was the plan:

- A door for it in `HumanWorld`, like `Strokable` in `src/human/fuss.ts`:
  the person knows the cat only through that interface, and `AGENTS.md`
  says anything else laid on the cat comes through the same door. Call it
  `Liftable`, in a new `src/human/lift.ts`.
- An activity for the person: walk up, get down to it, two hands round its
  ribs, lift, carry, put down, let go. When they do it is still to be
  decided; lifting a cat off the worktop or the table instead of shooing it
  was the first idea.
- Somewhere to put it down, which only `src/world/level.ts` may know.
- A held state in `src/cat/controller.ts`: what the stick and the buttons
  do in somebody's hands (wriggle, bite, be dropped).
- While it is held, the person has to be moved before the cat in
  `src/game/simulation.ts`, so that the hands are where they are this step.
- A test that plays it in the flat (`src/game/carry.test.ts` was the name
  meant for it) and a scene in the lab to look at it (`scene=held`).

## Things that cost time, so that they need not again

- Tests and the lab stand the cat on a `BoxEnvironment`; the game stands it
  on Rapier through `PhysicsEnvironment`. They do not behave alike when a
  body is inside something, and the box world has no people in it. Anything
  about getting into or out of furniture has to be played in the real flat:
  see `flat()` in `src/game/roam.test.ts`.
- `sampleGround()` looks down from `maxY`. From inside a solid thing it
  finds nothing, which reads as "no floor". Half of the bed bug was that.
- `sweep()` ignores what the ball starts in, so that a cat against a wall
  can jump away from it. `room()` does not. Use `room()` when asking
  whether something can be somewhere, and `sweep()` when asking whether it
  can get there.
- Whatever is asked about the cat's body sees the person too (`queryBody`
  is the house and the person). A rule meant for walls will fire on a lap.
  `src/human/fuss.test.ts` is what catches it; it caught two of the changes
  above before they were right.
- Each end of the cat has its own point on the ground, and its height is a
  smoothed mean of where its paws stand, not a ray cast under it.
- `npm run shot` uses a dev server at `http://127.0.0.1:5173` if one is
  running and starts one if not. The renderer is in software and slow.
- Run one file with `npx vitest run src/cat/locomotion.test.ts`. After a
  failure, run only what failed until it passes.
