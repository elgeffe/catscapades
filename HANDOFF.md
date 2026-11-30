# Handover

First written on 30 November 2026, when work on this branch was stopped
part-way at the owner's request, and brought up to date later the same day
after they said to carry on and the cat's movement and shape were done. It
says what is built, how it stands, what is known to be wrong and what is
still to do, for whoever picks it up next and has seen none of it. Read `AGENTS.md` first (the rules of the house) and use the
`README.md` as the long description of everything that exists; this file
only says where the work had got to.

## Where it stands

- Branch `claude/project-thread-2sgweq`, pull request 6 into `main`, open and
  not merged. Pull request 7 (the cat's purr, meow and chatter, rebuilt) was
  merged into this branch and is part of it.
- At the commit that last changed this file: `npm run typecheck` passes,
  `npm test` passes (272 tests in 30 files, about 40 seconds), `npm run
  build` passes.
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
   significantly, and the body shape." It is good now, they said, but the
   model in *Stray* was so much better that they wonder how close this can
   get. Done; see "How the cat moves, and its shape".
3. Later: "the physics of the goose in untitled goose game was also
   remarkable for such a simple game". Taken as what to aim the movement at:
   a body with weight that leans and gives, a head that stays steady, and
   legs put down on the real ground, all worked out and none of it played
   back.

The piece under way when the first two arrived was the person picking the
cat up. Nobody asked for it: it was the next thing planned under the brief.
It is part built, was set aside for them, and is what is left to do.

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

## The last thing done: how the cat moves, and its shape

**What was wrong.** Found by measuring, frame by frame, before anything was
changed. The numbers are for the commit before this work (`8d1a9f8`).

- Steered the way keys steer, which is full speed in one of eight directions
  and a new one every half second, a running cat's standing paws slid by up
  to 61 mm, its hips fell 131 mm in a single frame and were as low as 44 mm
  off the floor; trotting, its hips fell 50 mm in a frame. The cause was one
  thing: a paw was put down, or kept down by the rule that a paw only just
  planted stays a moment, further off than its leg could reach, and the rule
  that a cat stands no taller than its legs are long then pulled the body
  down to it. The keyboard plays a trot (1.9 m/s) and sprint a gallop
  (3.7 m/s), so this is most of what a player saw.
- Pulling up from a trot dropped the chest 23 mm in a frame.
- The walk was a shuffle: 34 cm to a stride at 0.85 m/s, where a cat of this
  size takes 45 to 50, and each end of it rose less than a millimetre over
  its standing leg.
- The shoulder blades went the wrong way: the one over the standing leg sat
  17 mm lower than the one over the leg in the air.
- The rise and fall of the body went through a spring and so came after the
  legs that caused it. At a trot it was a sawtooth.
- The body was a barrel: nearly as wide as it was deep, with short thick
  forelegs set wide apart. It sat hunched, with its chest down over its
  forepaws, and lay with its forepaws drawn back and its elbows up.

**What was changed.**

- `src/cat/anatomy.ts`: the shape. Narrow and deep in the chest, drawn up
  behind the ribs, elbows level with the bottom of the chest, a narrower
  track, a thinner neck and tail, shoulder blades whose tops lie beside the
  spine. The trunk is now given as a top line, a bottom line and a width at
  each station, which is how it is measured off a photograph. The line a
  hand strokes along is sampled a little to either side of the middle.
- `src/cat/rig.ts`: a shoulder blade rides up under a leg that carries
  weight and hangs over one that does not (`LegTarget.weight`,
  `scapulaLift`). `limbLength` is how long each leg really is, and
  `limbTop()` says where the top of a leg will be for a paw that has not
  been put there yet, blade and all. It agrees with what `solve()` then does
  to within half a millimetre (there is a test), and that is what makes
  planning steps within reach possible at all: reckoned from a fixed
  shoulder, reach was out by up to 16 mm in a sharp turn.
- `src/cat/locomotion.ts`, most of it:
  - `strideLength` and `dutyFactor` keep a real cat's time for its size.
  - `withinReach()`: every frame of a swing, touchdown included, the landing
    is brought inside `LAND_WITHIN` of the leg's length from where the top
    of the leg will be. `ahead()` and `back()` carry points forward and back
    round the curve the cat is turning on (`veer`).
  - A leg about to be stretched past `LET_GO` lets go at once, whatever the
    clock says and however lately it was put down (`spent`); and if that
    leaves both paws of a pair in the air, the other is hurried down
    (`CATCH`).
  - `Girdle.bounce`: the rise and fall of each end is read straight off how
    far through their swing its paws are (`strideBounce`), and added after
    the spring that carries the posture, not put through it.
  - The back's give along its length (`spineGive`, `lengthen`) is worked out
    from where the paws are, and the hind paws' homes move with it.
  - Weight: `surge`, the squat and the nod of the head on setting off and
    pulling up; the lean out over the standing leg; hips that swing more
    than shoulders; a head that takes little of any of it (`HEAD_SWING`,
    `HEAD_SWAY`, `HEAD_ROLL`).
  - `footing()`: a paw goes down a deep step only where there is room for
    that end of the cat when it gets there. The test with the bed rail
    caught a paw aimed at the rail for one frame while the cat was slowing.
  - Sat or lying, hind paws are squared up to within `STRAY_FOLDED`. A hind
    leg folded that tight turns 2 cm of difference at the paw into a knee
    stuck out on one side.
- `src/cat/jump.ts`: `JumpTarget.rear`. A cat with no room to lean into a
  jump up (sat at somebody's knees, or under the edge of a seat) stands up
  on its haunches and goes straight up. `arcClear()` now says whether the
  way to the take-off or the flight itself was what was blocked.
- `src/human/fuss.ts`: `reach()` finds the far end of what a hand can get to
  by halving, so the hand reaches the root of the tail on the new back.
- Two faults that the cat's new path through the flat turned up, both mended
  where they were and not in their tests. `src/game/dot.ts`: the red dot
  asked for room round where it was aimed, and then wandered 3 mm with the
  hand's tremble; it now asks for that much more (`CLEAR`).
  `src/human/human.ts`: a mug they watched go over the edge was only tidied
  up if they happened to stop where they could see it on the floor; now
  having watched it go is enough (`defied`).

**How it measures now.** Sixteen ways of being steered (setting off and
stopping at four paces, a corner and an about turn at three, circles, a
zigzag, and the eight keys at a trot and a run): no standing paw slides at
all and no leg is ever asked for more than its length. The most either end
of the body moves in one frame is 4 mm walking, 8 mm trotting and 10 mm
running, and running that is the gallop's own bounce (21 mm at the
shoulders, 31 mm at the hips, four and a half times a second). The lowest
the hips get in any of it is 171 mm.

| | walk 0.85 m/s | trot 1.9 m/s | gallop 3.7 m/s |
| --- | --- | --- | --- |
| stride | 0.45 m | 0.63 m | 0.82 m |
| strides a second | 1.9 | 3.0 | 4.5 |
| share of the time a paw is down | 0.53 to 0.58 | 0.38 to 0.40 | 0.25 to 0.28 |
| rise and fall at the shoulders | 4 mm | 7 mm | 21 mm |
| the two ends | turn about | together | turn about |
| head: up and down | 3 mm | 2 mm | 14 mm |

At a walk the hips swing 18 degrees and the shoulders 12 while the head
turns 1.4; the hips go 20 mm from side to side, the shoulders 13 and the
head 3. The blade over a standing foreleg rides 17 mm higher than the other.

**How to measure it again.** `steady()` and `ride()` in
`src/cat/locomotion.test.ts` are the instruments: copy one into a script,
run it with `npx vite-node`, and print what the tests only compare. The
seven tests under "the gaits of a cat" and "a cat that is steered about"
all fail against the code as it was.

**What was looked at, and what was not.** Looked at, in pictures from the
headless renderer: the bare model and the furred one from the side, the
front, above and behind; the walk, trot and gallop as strips of eight
successive moments from the side and from above, in clay and in fur; the
sit, the lie, the crouch, the stretch and the wash; and in the game itself
a trot, a run, five successive moments of a corner taken at a trot, one of
a corner at a run, a cat pulling up, and a cat sat on the floor. Not looked
at: anything moving. Nobody has watched it walk or steered it by hand, and
that is the test that counts.

**Known to be still wrong, or worth doing next.**

- At the most gathered moment of a gallop the breast bunches up between the
  elbows (the `breast` fat pad and the pectorals, probably).
- In a jump only a ball at the middle of the cat is kept out of things.
  Rearing up under the edge of a seat, its nose and shoulders pass through
  the edge.
- A walking cat carries its head lower and further forward than this one
  does: about level with its back when it is going somewhere.
- A cat that sits down leaves its forepaws where they stood, which can be
  3 cm behind where the sit would best have them.
- The change from walk to trot comes at a set speed and all at once.
- A cat should step across a gap narrower than itself (pillow to pillow),
  and on a ledge narrower than its stance should put its paws in one line.
  Neither is done.
- The reading behind the numbers: Halbertsma (1983) for how the length of a
  cat's stride goes with its speed; Hildebrand for which paws are down when
  in each gait; Alexander's rule that animals of different sizes move alike
  at equal Froude numbers, for scaling to this cat's legs. Recalled, not
  looked up again: check them before leaning on them further.

## Before that: a cat that cannot be left stuck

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

## Still to do

### The person picking the cat up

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
- The keyboard is not a stick. It asks for full speed in one of eight
  directions and changes its mind at once, which is far harder on a planner
  of steps than any smooth path, and it is how the game is mostly played.
  Measure movement with `keys()` in `src/cat/locomotion.test.ts` before
  believing a straight line.
- A change to how the cat moves changes where it is at every later moment,
  and so what the fly, the red dot and the person do about it. Tests a long
  way from the cat fail. Both that did this time had found a real fault of
  their own that the old path happened to miss.
- A shoulder is not a fixed point on the chest: the blade swings and slides
  with the leg. Reach reckoned from a fixed point is out by more than a
  centimetre in a sharp turn. Ask `rig.limbTop()`.
- Anything that goes through a spring arrives late. What has to keep time
  with the legs (the rise and fall of a stride) is read off the legs and
  added after the spring.
