# Catscapades Agent Guide

These instructions apply to the whole repository.

Catscapades is a desktop browser game about a cat making mischief in a flat,
written in strict TypeScript with Three.js, Rapier and Vite. Everything is
generated at load: there are no model, texture or audio files, and none should
be added. The README has the map of the source tree.

## How the code is divided

- `src/game/simulation.ts` is the game without the picture. It must keep
  running under vitest with no renderer and no DOM. Anything that decides what
  happens belongs here or below it.
- `src/game/game.ts`, `src/game/fly-view.ts`, `src/game/dot-view.ts`,
  `src/ui/`, `src/audio/` and `src/game/graphics.ts` only present what the
  simulation reports. They listen to its events; they do not reach into
  Rapier and they do not change the rules.
- There is more than one place to play in (`src/world/levels.ts`). Each is
  built by one file, and that file is the only one that knows where things
  are there: `gym.ts`, `level.ts` for the house (which the code calls the
  flat), `garden.ts`, `street.ts`. What the
  person needs of a place (somewhere to work, ways to walk, where the bowl
  is) is its `home`, and a place with nobody in it has none. What there is
  to do in each is in `src/game/lists.ts`, and what is said about it in
  `src/game/story.ts`; `docs/STORY.md` is the plan both are written from.
  A new place needs all four, a line in `src/world/places.test.ts`, and a
  scripted play-through in `src/game/chapter.test.ts` (`city.test.ts` for
  chapter 2). Furniture
  makes its collider in the same call that makes its mesh, so the two cannot
  drift apart. That goes for what lies on the floor as well: a rug is a thing
  with a top, not a picture of one, or everything put on it sinks into it.
- Everybody who is not the cat or its person is in `src/cast/`: strangers,
  other cats, flocks, a dog, a gull, a warden. Each knows the cat only
  through `CastWorld`, runs headless, and knows nothing of any one place:
  where it stands and walks comes from the place's `posts`, `spots` and
  `routes`. What happens between them and the cat in one place is a scene
  (`src/game/scenes/`), which is the only file that knows that story. A
  scene says what happened with `sim.tell(beat)`; lists, the record and the
  picture listen for beats and are never called by a scene directly.
  `src/game/cast-view.ts` draws the cast and decides nothing.
- What a stranger looks like is a line in `src/cast/people.ts`, and what an
  animal looks like is a plan in `src/beasts/kinds.ts`. Look at either in
  `beasts.html` (parameters at the top of `src/lab/beasts.ts`).
- What the cat chose, whom it met and what it found is the record
  (`src/game/record.ts`). It is kept in the basket with everything else: do
  not give it storage of its own.
- `src/cat/anatomy.ts` is the cat. Its silhouette, skin weights, fur and
  wobble are all derived from the masses described there. Fix a shape by
  changing the anatomy, not by patching vertices afterwards.
- The cat can be given another coat or another build while it is being
  drawn (`CatModel.setCoat`, `CatGrower`). Whatever is worked out once from
  the skin, or from where the flesh rests, has to be worked out again when
  that happens: `CatModel.dress` for what is drawn, `Cat.regrown` for what
  is posed. Growing a hide is slow and is done on a second thread
  (`src/cat/hide.worker.ts`), so `src/cat/hide.ts` and all it imports must
  run where there is no page.
- `src/creature/` is shared by the cat and the human and knows about neither.
- The cat and the human are kinematic: their rigs move them and physics is
  asked questions. Only props are dynamic bodies. The cat's trunk, legs and
  head shove what it walks into. A blow from a paw is a knock the simulation
  gives the thing, not a collision. A paw laid against a thing to push it
  slowly is the exception: it is made solid for as long as it lies there.
- Motion is solved from goals (where the paws stand, where the hips are), never
  played back from clips. A paw in stance does not move.
- The person knows the cat only through `HumanWorld`, and touches it in two
  ways. A hand is laid on it only along one line: the top of it, from
  between its ears to the root of its tail (`Strokable` in
  `src/human/fuss.ts`). A hand is told where that line is and tells the cat
  how far along it lies and how firmly. And it is picked up only by its
  ribs, in two hands (`Liftable` in `src/human/lift.ts`): the hands are told
  where its ribs are and how they are turned, and from then on tell the cat
  where they have got to with it. What the cat does about either is posture
  and soft tissue like everything else: the person never poses it, and
  hanging from a pair of hands is the cat's own affair (`src/cat/hang.ts`).
  Anything else that is to be laid on the cat comes through the same doors.
- The person's body (`src/human/human-body.ts`) knows nothing about the
  flat. Where to stand to get a hand to something comes from `Nav.approach`,
  and how much room there is in front of them once they are there is
  measured by the brain and handed over as `body.room`. How a thing is held
  is worked out from its shape (`handhold` in `src/human/human.ts`): the
  prop catalogue does not say, and should not start to.
- A lap is a `perch` in the physics: it holds up paws and whatever is put
  down on it, stops nobody and hides nothing. Only what is part of the house
  goes on the ground layer, because that layer blocks lines of sight and the
  camera too.
- Input is read in `src/game/input.ts` and nowhere else. Settings go through
  `src/game/settings.ts`, which must survive storage being unavailable.

## Before you change something

1. Read the code you are about to change and its tests.
2. If it can be seen, look at it before and after. The headless renderer is
   slow but honest:

   ```bash
   npm run shot -- "lab.html?views=side,quarter,front,face" before.png
   npm run shot -- "lab.html?scene=walk&speed=1.9&t=2&strip=6&interval=0.06" trot.png
   npm run shot -- "index.html?shot=1&hud=play&at=-2.62,0,-1.6,-90&drive=idle:0.4,scratch:5&t=0.3" sofa.png
   ```

   `mat=clay` in the lab shows the bare skin, which is where rig and skinning
   faults are easiest to see. Parameters are documented at the top of
   `src/main.ts` and `src/lab/lab.ts`; the `drive=` script language is in
   `src/game/script.ts`.
   Sound cannot be looked at, but it can be measured. `npm run listen --
   leisure:yawn 3` plays one of the simulation's events and prints how loud it
   is and where its energy sits over time. Compare a new sound with `meow:1`
   before deciding it is loud enough, and say that you measured it and did not
   hear it. `--wav out.wav` saves what was played, for a spectrogram. Measure
   a sound a dozen times and not once: one that comes out wrong now and then
   is what a meter is for. A curve for an `AudioParam` is scheduled by
   itself and a moment ahead, never with a value at the same instant (`utter`
   in `src/audio/audio.ts` says why). The tune is written down in
   `src/audio/tune.ts`, where a test holds it to its chords.
3. If it changes what can happen in the game, add or extend a test that plays
   it. `src/game/tasks.test.ts` proves every item on the to-do list can be
   done by a scripted cat; keep that true. `src/game/roam.test.ts` lets a
   cat loose with orders at random and expects that it can always walk or
   jump on from wherever that leaves it: when a cat gets stuck somewhere,
   make that test find the place (a wider patch, another seed) before
   mending it, and do not write a test for the one spot. The items that need the person
   there to do their part are played for real beside what they belong to:
   being told not to in `src/game/nudge.test.ts`, being stroked and biting
   the hand in `src/human/fuss.test.ts`, being picked up and getting out of
   it in `src/human/lift.test.ts`. What the person's hands do is
   played twice: by the body alone in `src/human/hands.test.ts`, and in the
   flat, with things to fetch and furniture in the way, in
   `src/human/handling.test.ts`. What a cat does in a pair of hands is
   played with no person there at all in `src/cat/hang.test.ts`.

## Before you commit

```bash
npm run typecheck
npm test
npm run build
git diff --check
```

A failing test or a type error is a blocker. The large-chunk notice from Vite
is expected: Three.js and Rapier are most of the bundle.

## Conventions

- Strict types, no `any`.
- Metres, +Y up. A creature at yaw 0 faces +Z, and its heading is
  `(sin yaw, cos yaw)`.
- Comments say why, in plain words. Each file opens with what it is for.
- Keyboard and standard gamepads must both work, and prompts must name the
  right button for whichever was touched last.
- A to-do item must be reachable, prompted on screen, and survive the human
  tidying up.
- Passing tests show the game can be completed. They do not show that it
  looks right or feels good: say which of those you actually checked.
- Keep the name **Catscapades**. This is an original game: no names,
  characters, art or levels from other games.
- Do not commit `dist/` or `node_modules/`.
- Update the README when setup, controls, layout or limitations change.
