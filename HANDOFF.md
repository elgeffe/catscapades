# Handover

First written on 30 November 2026, when work on this branch was stopped
part-way at the owner's request, and brought up to date twice later the same
day after they said to carry on: once when the cat's movement and shape were
done, and again when the person could pick the cat up. It says what is
built, how it stands, what is known to be wrong and what is still to do, for
whoever picks it up next and has seen none of it. Read `AGENTS.md` first
(the rules of the house) and use the `README.md` as the long description of
everything that exists; this file only says where the work had got to.

## The latest: how the cat moves, again

Added on 30 December 2026. The owner said the cat walked oddly when steered
forward and sideways at once, that scratching the post looked wrong, that its
head went into the bed and the post, and that real cats' pupils sometimes go
fully round. They asked for the whole of how it moves to be brought up.

- **Steered on a curve** (`src/cat/locomotion.ts`). The camera swings round
  after the cat, so forward and sideways held together is a curve with no end.
  The cat used to go round it stiff and crabwise with its paws aimed along its
  middle, and a trot could fall out of step on the way in and never get back:
  held at 45 degrees one way, 54% of landings were out of step. Steered at
  random between straight, left and right at a trot it was 18%, and is now 2%.
  Now each end faces the way it is going (`bend`, `headingOf`), the
  paws are placed by the end they belong to, and a leg that has strayed out
  of step is brought back (`strayStep`). Narrower track, and the head lower
  and further forward at a walk.
- **The head** (`clearHead`). After everything else has had its say about the
  pose, the chin is lifted over what is below, the face turned aside from
  what is beside it and the neck drawn in from what is ahead. The shoulders
  stop a nose short of a wall (`shoulder`). It is off while the cat is in
  somebody's hands (`Cat.inHand`). The cat bed has a rim to the physics now,
  a ring of blocks; it had none, which is why its chin went through.
  Face inside something, over 150 seconds of random play on its feet: 10.1%
  of the time before and 2.3% now in the gym, 14.6 and 1.7 in the flat, 4.7
  and 1.3 in the street, 9.2 and 1.0 in the garden.
- **Scratching** (`beginScratch` to `poseScratch` in `controller.ts`). It
  steps up to the post first, puts both paws on it and pulls one down as the
  other goes up. Its hips are higher than they were, over hind legs still
  bent, and `house.test.ts` allows for that (0.19 where it said 0.13).
- **Pupils** (`updatePupils` in `cat.ts`, `eyes.ts`). `cat.light` is set by
  the simulation from where the cat is and the time of day.
- `window.__film(seconds, drive)` in both the lab and a `shot=1` picture
  plays on and draws again, for filming a frame at a time.

Looked at: films drawn frame by frame of a trot on a curve and of a scratch,
before and after; stills of the bed, the pupils and a trot. Not looked at: a
run on a curve, or any of it on a real graphics card or steered by hand.

**Known to be still wrong.** The change from walk to trot still comes all at
once. Its nose can brush the post as it lets go.

## Before that: how everything looks

Added on 26 December 2026. The owner asked for a review of the models and
the visual style, and then for all of what it found to be done. Nothing
about how the game plays was meant to change, and no collider was moved.

- Outdoors: real ground, grass, leaves, brick, roofs, rock, water and sky in
  every place (`src/world/greenery.ts`, `surfaces.ts`, `buildings.ts` and
  their neighbours; `src/game/sky.ts`). Light and exposure are set for each
  place.
- Animals: `src/beasts/`, in place of rounded lumps.
- People: `src/human/look.ts`, `cloth.ts`, `face.ts`, `wardrobe.ts` and
  `src/cast/people.ts`, in place of one person in different colours.
- The cat: almond eyes under brows that no longer droop, toes, furred ears,
  a chin set back under the nose, and a white bib that goes up to the chin.
- Triangles in one frame at the start, best quality: the market 7.4 million
  (7.2 before), the high country 6.9 (3.6 before). On the lowest: 1.7 to 3
  million in the places measured.

**Not known, or worth doing next.** The frame rate has not been measured on
a real phone or graphics card, only what is drawn. A place with a crowd takes
a few seconds longer to load, because everybody in it is grown; it could be
moved onto the second thread as the cat's was. Changing the picture quality
during a game does not grow the strangers again: that waits for the next
place. Coats and skirts are carried by the hips and thighs and do not swing.

## Before that: the finale

Added on 1 December 2026, on the same branch, after chapter 3. **The
finale, "Everything", is built, in the house alone** (`?level=home`, with
`&choose=keepsake:ribbon` or `cone`, `feather`, `glove`, `nothing`).
`docs/STORY.md` says what was built and what was left out.

- `src/world/home.ts` is the house of chapter 1 (`buildLevel`) with the
  vacuum (a `Mover` with no colliders), the cat food, the blanket and the
  four keepsakes added; the scene puts away the three that did not come.
- `src/game/scenes/home.ts` is all of it: the three ways to the food
  (`WAYS`, which the list reads too), the links and whether each is
  poised, the teetering (a thing that slides up to an edge stops there,
  and the paw comes off it: `CatController.letGo`), the person and their
  thirst, the vacuum, the chain and the ending. It tells everything as
  beats (`poised:<id>`, `way:joined:<way>`, `way:short:<way>`,
  `chain:link:<id>`, `chain:skip:<id>`,
  `ball:gathered:<kind>`, `chain:done:<count>`), and `lists-home.ts` only
  listens.
- `Simulation.watching` is a point the camera follows instead of the cat
  while it is set (`game.ts`), and `Simulation.guides` the dotted lines
  `GuideView` draws. `Ticker.show(id)` reveals a hidden line; `spare: -1`
  means the last line never reveals itself.
- The play-throughs are in `src/game/finale.test.ts`. Most of them put the
  links at their edges by hand; one pushes the dining-table vase there.

**Known to be wrong, or worth doing next.** Nobody has played it. The
links are fixed, not found, and the chain is scripted once it goes: each
link is given a shove over its edge, and the yarn rolls along a set path.
The person sits upright rather than lying asleep, and does not pick the
cat up at the end. There is no garden or street, and no counting card at
the end.

## Before that: chapter 3

Added on 1 December 2026, on branch `claude/project-thread-mx2jyu`, on top
of pull request 12. The owner asked for chapter 3 and then the finale. **The
three places of chapter 3 are built: the pound, the campsite and the high
country.** `docs/STORY.md` says, place by place,
what was built and what was left out.

- The other animals are one small machine, `Critter` (`src/cast/critter.ts`):
  a home, a pace, a patch to potter in, a distance at which a cat is too
  near, and errands a scene sends it on (`goTo`, `follow`, `stay`, `take`).
  It goes round things only by sliding along them and, when stuck with
  nowhere else to try, stepping out to one side; give it a `Paths` for
  anything with walls. `src/game/critter-view.ts` draws them all
  (from `src/beasts/`, since December).
- The big bird is `Raptor` (`src/cast/raptor.ts`), drawn by `BirdView` with
  a shadow on the ground. It knows nothing of cover: the scene gives it a
  `cover` test, sets `kept` while something keeps it off, and puts the cat
  back when it is told `raptor:took`.
- Water is `scenes/water.ts`: in it, the cat is soaked
  (`CatController.sodden`), put out on the bank, and dries in the sun. A
  soaked cat walks slower, has no sprint, and sees landings only so far
  ahead (`CatJump.reach`), which is what stops it making the last jump.
- `?choose=line:way,...` (`src/main.ts`, `settleChoices` in `record.ts`)
  starts a place as if earlier ones had gone that way, for playtesting.
- Each place's play-throughs are in `src/game/wild.test.ts`. They teleport
  between the moments that matter and wait for whoever has to move, as the
  chapter 2 ones do. A cat that has just been shooed is bolting and cannot
  be teleported until it stops.

**Known to be wrong, or worth doing next.** Nobody has walked round any of
the three places; they have been seen in a few headless pictures. The
critters do not move their legs. The warden, the cook and the ranger are
the person's build in other clothes. Only the first animal let out of the
pound follows the cat, and only that one can have the gate held for it.
The bird's passes are on a timer, not on where the cat is going.

## The latest: the market, and what chapters 2 and 3 are built from

Added on 1 December 2026, on branch `claude/project-thread-2jhoqz`, on top
of the saves and baskets of pull request 10. The owner asked for chapter 2
(the market, the rooftops, the night shift) built as systems that chapter 3
can use. **All of it is built: the systems, the market, the rooftops and the night
shift.** Each leaves things out, and `docs/STORY.md` says which.

- Changing place no longer reloads the page. `Game.goTo` in
  `src/game/game.ts` keeps the renderer (`Graphics`), the cat's model and its
  grower, and the person's body; `Graphics.clearPlace` throws away the rest of
  the scene and puts the light back to the afternoon, `Physics.dispose` frees
  the old Rapier world, and `boot()` in `src/main.ts` builds a new HUD for
  each place (`enter()`). The AO pass is built again after each place
  (`Graphics.placeSet`) because it takes its list of special meshes when made.
  Tried in a headless browser once (market to gym, then walked); not over many
  switches, so a slow leak would not have shown.
- In the house, the kitchen sink is a real basin 0.2 deep (`sinkRun` in
  `src/world/furniture.ts`: the counter is built round the hole), and the two
  cardboard boxes are fixed open boxes (`furniture.openBox`) instead of
  movable props, because a cat stands only on fixed ground and so could never
  have stood in a box that moves. Both are in and out by a jump; their sides
  are thicker to the physics than they look, so the leap planner, which looks
  at the ground every 4 cm, cannot miss them. Tried by `src/game/house.test.ts`
  and looked at in two still pictures. The gym's, garden's and market's
  movable boxes are as they were. Turning round inside a box is slow (it is
  barely a cat long), so the way out is easiest facing a side.
- Scratching against something upright now rears the cat most of the way
  up (`REAR_CHEST`, `REAR_PELVIS`, `REAR_SHORTEN` in `src/cat/locomotion.ts`):
  the chest 0.17 higher than it was carried, the hips on the haunches, the
  back shorter along the floor, and the paws higher up the post. It used to
  lift the chest 7 cm and hold its paws out level in front, because a paw held
  up on the post still counted as one stood on, and the body was kept within
  reach of it; held paws no longer count. Looked at in still pictures at the
  house's cat tree. Nothing stops the head going into what is over the post
  (the cat tree's first shelf comes close).
- The garden has a scene now (`src/game/scenes/garden.ts`) and two puzzles
  in the chapter 2 manner: the sausages are taken back if the person sees
  them go, so they are got during a distraction or begged for (two endings,
  `choices.sausage`); and the side gate is shut, so the way out is along a
  board on top of the west fence, past next door's cat (`choices.neighbour`).
  `Human.speak` lets a scene put words in the person's mouth.
  `beginPlace` now forgets every choice of a place (`CHOICES_OF`), not one.
  Tried by `src/game/garden.test.ts` and the chapter walkthrough in
  `chapter.test.ts`, and looked at in two still pictures. Nobody has played
  it, so how long the begging takes (4.5 s) and how hard she is to stare
  down are guesses. She walks off along the board slowly once faced down,
  and the cat can walk through her if it catches her up.
- The street has a scene now (`src/game/scenes/street.ts`) and three puzzles:
  the van's floor (1.45) is out of jumping reach, so the way in is the tail
  lift (a `Mover` the scene runs up and down); the sandwich is minded by a
  removal man on a packing case, who goes to put the bins back when one goes
  over; and a dog on a rope guards the gap into the playground until it is
  fed the sandwich or has rushed the cat four times. The ball's line and the
  sandwich's have steps. `outdoors.van` takes a floor height and can leave its
  own lift out. Tried by `src/game/street.test.ts` and the chapter
  walkthrough. Nobody has played it: the lift's timing (7 s down, 5 s up) and
  the dog's patience are guesses.
- `src/cast/`: everybody who is not the cat or its person. `stranger.ts` is
  a person with a post or a round, one thing they guard and a temper;
  `other-cat.ts` is another cat and the standoff with it (puff up, or sit
  and blink slowly; three tempers); `flock.ts` is birds that go up together;
  `dog.ts` is a dog on a lead that drags what it is tied to; `gull.ts` takes
  what a cat carries across open ground; `warden.ts` is somebody with a net
  whom the cat is to keep out of sight of; `paths.ts` is how any of them
  walks round things; `cast.ts` holds them. All of it runs headless.
- `src/game/scenes/`: what happens between the cast and the cat in one
  place. `market.ts`, `rooftops.ts` and `night.ts`. A scene tells the story with beats
  (`sim.tell("fish:given")`), and the lists and the record listen.
- `src/game/tasks.ts`: a line can have steps that are shown under it, can be
  rewritten when a choice is made, and a list can have finds, which go on
  the back of the page and are not needed to finish. All three are kept by
  a checkpoint. `src/game/lists-city.ts` is chapter 2's lists.
- `src/game/record.ts`: which way each choice went, which cats are friends
  and what was found. It lives in the basket (`saves.ts`), not on its own.
- `src/world/city.ts` and `market.ts`: stalls, crates, café furniture, a
  fire escape, and the one file that knows where they are.
- `src/game/cast-view.ts` draws the cast. Strangers share the person's body
  and are repainted; other cats are the cat's own model with a coarser
  hide; pigeons and the gull are the garden bird in other plumage.
- The cat's fur stands up when it is puffed (`Cat.bristle`). Two new
  buttons: puff up (G, left bumper) and slow blink (B, D-pad up), both only
  offered in a standoff.

How it stands: `npm run typecheck`, `npm test` (365 tests in 37 files) and
`npm run build` pass. `src/game/city.test.ts` plays the market through with a scripted cat both
ways (fish stolen, fish given) and checks the chase, the gull, the awning
and all six finds; `src/cast/cast.test.ts` holds the three tempers of cat
and the warden to what the story says of them. The market has been looked
at in seven headless pictures (the square from above, the alley, the café,
the fish stall with the steps under the line, the tabby, the standoff
prompts, the fish given). **Nobody has walked round it**, and none of it has
been tried with a gamepad.

What is known to be thin or missing: the cast makes no sound; a fall
is stiff (see below); the
back of the page is only shown in the list, with no way to turn to it;
strangers all have the person's build. The unmovable cat is in no place
yet.

The rooftops came second (`src/world/rooftops.ts`,
`src/game/scenes/rooftops.ts`). Every roof is at height nought, because
neither strangers nor other cats can climb or jump: they walk on the flat.
The tom is a `proud` cat with a `territory` and a `beat`; `OtherCat` learned
two things for him, `befriend()` (he has been brought something) and
`settled` in its spec (how things stood when a tick was taken). A cat can
fall off a place that has a `pit` (`Simulation.updateBrink`): walking, it
stops at an edge as it does at the edge of a table, but run flat out at one
for a third of a second, or jumped at with nothing to land on, it goes
over, and `rescue` puts it back where it last stood with floor all round
it. The fall is the cat moved stiffly along an arc and then a blink of the
screen: it does not turn over in the air. `city.test.ts` plays the
rooftops through both ways, finds all six things and falls off twice. Looked at in six
headless pictures; nobody has walked round it.

The night shift came third (`src/world/night.ts`,
`src/game/scenes/night.ts`). `Graphics.setNight` turns the sun into a thin
moon and leaves the lighting to the place's lamps; `CastView` gives each
warden a spotlight the shape of what they can see. The tram is a `Mover`
that the scene drives, and a cat on it is moved by the same amount
(`Simulation.carry`, `CatLocomotion.carry`): its paws stay planted on the
floor of the tram and it can sit down. The warden hears further the louder
the noise (`Warden.hear`) and can be called off and dazzled
(`Warden.callOff`). A warden walking back to the beat after a look is still
looking: the scripted play-through waits up on a ledge for that reason.
`city.test.ts` plays it through with the torch stolen, nets the cat once,
tries both memories of the tom and finds all four things. Looked at in four
headless pictures; nobody has walked round it, and how hard the warden is
to live with has only been judged by a script that knows where they are.

For chapter 3: add each place to `LevelId` and `LEVEL_ORDER`
(`src/world/levels.ts`), a builder file, a list (a `lists-wild.ts` would be
the pattern), a card in `story.ts`, a scene in `src/game/scenes/` and a
play-through test; put its choice in `CHOICE_OF` in `record.ts`. What the
warden lost is `record.choices.warden`, and decides which way through the
pound is open.

## Before that: a story, a lesson and two more places

Added on 1 December 2026, on branch `claude/project-thread-abjdli`, after
pull request 6 was merged. The owner asked for a storyline (boredom or old
age as the cat's reason), a tutorial that brings the moves in one at a time,
the flat as the first real level, two more levels in and around the house to
make a chapter 1, and chapters 2 (the big city) and 3 (the big wild) in
writing only. `docs/STORY.md` is that design. What was built:

- `src/world/levels.ts`: the places and their order. `Level` lost what only
  the person needs to a `home` of its own (`src/world/level.ts`), so a place
  can have nobody in it. `Simulation.create({ level })` picks one.
- `src/game/lists.ts`: a list for each place. `tasks.ts` is now only the
  machinery, and can run a list in any order or one line at a time with the
  button to press beside it (`Tasks.current`, shown by `Game.prompts`).
- `src/world/outdoors.ts`, `garden.ts`, `street.ts`: the two new places.
- `src/game/story.ts`, `progress.ts`, and the title and end cards in
  `src/ui/hud.ts`: what is said, which place is next, and what is remembered.

How it stands: `npm run typecheck`, `npm test` (315 tests in 34 files) and
`npm run build` pass. `src/world/places.test.ts` holds every place to the flat's
rules (nothing falls over on its own, the person's paths are clear),
`src/game/chapter.test.ts` plays the lesson, the garden and the street
through with a scripted cat, and `src/game/roam.test.ts` lets a random cat
loose in both new places. The garden and the street have each been looked at
in about a dozen headless pictures, from above and from behind the cat.
**Nobody has walked round them.** Not tried at all: the lap on the garden
sofa, a gamepad on the new cards, and whether the lists are any fun.

What is known to be thin: the person in the garden says a few new things but
otherwise has the house's day; the street has nobody in it by design, and
could do with a passer-by.

**Later the same day**, on what the owner said after reading the above:

- The tutorial is a room of its own, the cat gym (`src/world/gym.ts`), laid
  out as a round of fourteen steps. The house is no longer used for it.
- A held jump reaches further (`POWER_REACH` in `src/cat/jump.ts`): about a
  metre further across, 1.3 m further out and down. A tap is unchanged, and
  so is anything the cat does of its own accord. The whole suite passes with
  it, but where in the house it now lets a cat get to has not been looked at.
- The garden has a bird and not a fly (`src/game/bird.ts`, a subclass of
  `Fly`, so that everything the cat's eyes and paws do about a fly they do
  about it). Its numbers (`TOO_CLOSE`, `CREEP`, `SEEN_FROM`) were set by
  reasoning and by a scripted cat, and want playing with.
- The cat can be given a name (`Settings.name`), the settings read
  "Chonkiness" and "Quality", the cat is thirteen, and what the player reads
  calls the flat "the house". In the code it is still `flat` and `level.ts`.
- `docs/STORY.md` has a finale: one chain of chaos through the whole house,
  set off with a single paw. Written down only.

## Where it stood before that

- Branch `claude/project-thread-2sgweq`, pull request 6 into `main`, open and
  not merged. Pull request 7 (the cat's purr, meow and chatter, rebuilt) was
  merged into this branch and is part of it.
- At the commit that last changed this file: `npm run typecheck` passes,
  `npm test` passes (292 tests in 32 files, about 40 seconds), `npm run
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

The last feedback, and what became of it:

1. "I got stuck in the bed for some reason." Done; see "A cat that cannot
   be left stuck".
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
cat up. Nobody asked for it by name: it was the next thing planned under the
brief. It was set aside for them, and finished afterwards when the owner
said to continue. See "The person picks the cat up".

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
that take hold of things, a lap, a hand to stroke the cat with and two to
pick it up with (`src/human/`); a to-do list of mischief
(`src/game/tasks.ts`); coats and builds that change while the cat is drawn;
sound made from nothing (`src/audio/`); a title screen, settings and a pause
menu (`src/ui/`).

## The last thing done: the person picks the cat up

**What it is.** A cat that will not be shooed is lifted off what it is on,
told off, carried to open floor and put down, and can fight or bite its way
out of that. The README says how it plays ("Being picked up", and the
paragraph on being held under "Controls") and how it is made ("Hanging from
a pair of hands" for the cat's side, "A cat" for the person's).

**When it happens** (`mayLift`, `beginLift` and the chase in `think`, all
in `src/human/human.ts`). In the chase that shoos it, a cat on one of
`PERCHES` (the desk, the laptop, the kitchen worktops, the dining table),
with the person's hands empty, nothing in its mouth and no go at it in the
last `LIFT_REST` seconds, is given `LIFT_BEAT` to show what it means to do.
Sat down, or still for `LIFT_STILL`, it is lifted. Otherwise it is flapped
at as it always was. The `lift` activity goes through `go`, `take`, `scold`
(held up for 1.7 seconds), `carry`, `put` and `after`, and the moments the
simulation reports are `lift`, `putdown`, `slip` (it fought its way out) and
`bite`. Either of the last two does the to-do item `escape`.

**Where each part of it lives.**

- `src/cat/hang.ts`, `CatHang`: the cat's side, and all of it. `take`, then
  `carry` every step with where the hands have got to; `struggle` (0 to 1),
  `bite(side)`, `look` and `letGo`. The pelvis is a ball (`RUMP`) on a
  string as long as the back, swept against the house and against whoever
  has it. `TIP` is how far the chest will tip either way, `CRUMPLE` and
  `STRETCH` how short and how long the back will go.
- `src/cat/jump.ts`, `CatJump.drop()`: let go of with nothing under it, it
  falls, turns over and lands.
- `src/cat/controller.ts`: `pickUp`, `holdAt`, `putDown`, and `inHands`,
  which is what the stick and the buttons do while it is held.
- `src/human/lift.ts`: `Liftable`, the door the person reaches the cat
  through, and `Lift`, what the two hands do with it (`reach`, `have`,
  `lower`, `done`). `shown` holds it up in front of their face, `close` in
  against their chest.
- `src/human/human-body.ts`: nothing here knows about cats. What was added
  is for anything had by its sides in two hands. Both wrists follow one
  point between them (`between`) and come down from above onto a thing that
  is turned across them (`FROM_ABOVE`); the thing can be held up (`raise`)
  or up and in (`high`); and something `heavy` is moved slowly, and stays
  where it has got to in the room while it is being put down (`handWas`).
- `src/human/human.ts`: the activity itself (`liftCat`), where the cat is
  taken (`carryOff`), which way round they turn with it (`wayRound`,
  `roundClear`), and what is said.
- `src/world/level.ts`: `setDowns`, the three places a cat is put down.
- `src/game/simulation.ts` is what answers to `Liftable`. While the cat is
  held the person is moved before it each step, so that it is posed where
  their hands are and not where they were.
- `src/game/tasks.ts` and `src/game/game.ts`: the to-do item and the two
  prompts.
- `src/lab/lab.ts`: `scene=held`, the two of them alone with a box.

**How it is tested.** Three ways, each with less left out than the one
before. `src/cat/hang.test.ts` (six tests) plays the cat alone, in hands
that are only a point and a turn. `src/human/hands.test.ts` (four of its
25) plays the body alone, with a stand-in for the cat that goes where it is
taken. `src/human/lift.test.ts` (eight) plays the two of them in the flat:
off the desk from either end, off the worktop face to face, a cat that
walks off, one that walks out from between the hands, fighting,
half-hearted fighting, and a bite. `src/world/level.test.ts` and
`src/human/human.test.ts` hold the places a cat is put down to open floor
that the person can get to. `src/game/tasks.test.ts` only holds the to-do
item to getting away and not to being put down: it is told the moments and
plays none of it, so the item is done for real in `lift.test.ts`.

**How it measures.** Played from seven places with a cat that does nothing
about it. The times are seconds into the day.

| where the cat is | told off | lifted | put down |
| --- | --- | --- | --- |
| stood on the desk, east end (4.75, 0.74, 3.95) | 0.0 | 4.1 | 9.9 |
| stood on the desk, west end (3.9, 0.74, 3.95) | 0.0 | 1.9 | 7.8 |
| sat on the laptop (4.3, 0.76, 3.93) | 0.0 | 1.9 | 8.3 |
| sat on the worktop (-1.2, 0.9, 3.95) | 28.2 | 31.9 | 38.5 |
| stood at the worktop's east end (0.2, 0.9, 3.9) | 28.4 | 31.5 | 37.8 |
| stood on the worktop's west arm (-3.62, 0.9, 3.0) | 28.0 | 32.4 | 41.2 |
| stood at the edge of the dining table (-0.4, 0.78, 1.5) | 27.5 | 30.7 | 36.6 |

Carried, the cat hangs within 42 degrees of upright at all seven. Lowering
it takes 1.3 to 1.5 seconds, and it is let go of with its ribs about 36 cm
off the floor and its hind paws on it. Fighting flat out gets it out in 1.3
seconds, and a bite at once.

**Three faults found on the way, and what found them.**

- Fingertips came through the far side of a cat that stood across the
  person, because each hand made its own way to its side of it. Seen in
  pictures from the lab. The two now follow one point between them, and
  come down onto such a cat from above.
- The cat dipped 6 cm too low as it was put down. The hands are steered in
  the frame of the shoulders, and the shoulders came down a second time
  when the person went from bowing to squatting. Found by the test of the
  hands alone, the first time it was run: the test in the flat had passed.
  Something heavy that is on its way down is now kept where it is in the
  room.
- Off the desk, the cat was dragged level across the back of the desk
  chair. They set off while they were still turning, as they do with empty
  hands, and what they held out in front of them went sideways through
  whatever stood next to them. Seen in the first pictures from the game,
  with every test passing. Now they bring it in against their chest, turn
  round where they stand, the long way if the chair is in the short way,
  and only then set off; and the tests measure how upright it hangs while
  it is carried.

**What was looked at, and what was not.** Looked at, in pictures from the
headless renderer. In the lab: strips of the whole of it in clay and in
fur, from the side, from three-quarters, from in front and from above,
with the cat square to the person, across them either way, facing them and
at angles between, standing and sat; a cat fighting, biting, and let go of
in mid-air; and the put-down and the turn against the chest again after
each was changed. In the game: six moments of a cat being taken off the
desk, one fighting, one biting, and the turn and the put-down in the
kitchen. Not looked at: anything moving. Being held up face to face in the
kitchen was only seen from behind. The prompts were seen with the
keyboard's names on them and not a gamepad's. What the cat says about being
picked up is its ordinary meow at 0.7 of its level and 0.42 seconds long,
and was not metered by itself.

**Known to be still wrong.**

- The palms go about a centimetre into the cat's sides while one taken
  side-on is brought round square (`TURN_RATE` in `src/human/lift.ts`).
- Only the pelvis is kept out of things, as a ball (`RUMP` in
  `src/cat/hang.ts`). A hanging hind foot or the tail can pass through the
  edge of something, and the tip of the tail dips a centimetre or two into
  the floor for a frame as the cat is put down.
- Where neither way round is clear they turn the short way, and the cat's
  hindquarters ride up over whatever is there. The east end of the worktop
  is the worst of the seven places: that is where it tips to 42 degrees.
- Sat back on its hind paws as it is put down, its hocks are not laid on
  the floor as a sitting cat's are (`heel` is 0 all through `hang.ts`).
- To get both hands to a cat at the back of a worktop they bow a long way
  over it, where a person would step in closer.
- It hangs from two hands by its ribs all the way. Anybody carrying a cat
  further than across a room has a hand under its hindquarters.

## Before that: how the cat moves, and its shape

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

## And before that: a cat that cannot be left stuck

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

Nothing is part-built. What is left is what nobody has done yet, what is
known to be wrong, and what was meant to come next.

**Nobody has played it.** Every picture was taken by the headless renderer,
of one moment, and every sound was metered. Whether the cat moves well,
whether being picked up feels like being picked up and whether any of it
sounds right wants a person with a keyboard, a gamepad and ears. That comes
before building anything more, because it will say what to build.

**What is known to be wrong** is listed at the end of each of the three
sections above.

**What was meant to come next.** For the story, `docs/STORY.md` ends with
a list of what chapters 2 and 3 need that does not exist yet (strangers,
other animals, being looked for, bigger places, water). For the rest:

- Picking a cat up off the floor: one that is under their feet in the
  kitchen, or one that has the fish in its mouth. `mayLift` in
  `src/human/human.ts` only looks at `PERCHES`, and will not have a cat
  with something in its mouth. `CatHang` does not mind what it is lifted
  off: its tests lift it off a floor. Whether the body can get two hands
  down to a cat at its feet has not been tried.
- A hand under its hindquarters once it is being carried, and the cat
  settling onto it.
- A figure of its own on the card at the end of the day. Being lifted is
  counted with being shooed (`src/game/game.ts`).
- More places to be put down than three, and one chosen for a reason and
  not only for being the nearest: out of the room it was in, or on its bed.
- From the list under how the cat moves: a
  step across a gap narrower than the cat, paws in one line on a ledge, a
  walk that breaks into a trot gradually.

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
- The person's hands are steered in the frame of their shoulders and
  low-passed there. When the trunk moves (a bow becoming a squat) whatever
  they hold moves with it, and comes to rest late. What has to stay where
  it is in the room has to be held there in the room's frame (`handWas` in
  `src/human/human-body.ts`).
- Two hands on one thing cannot each find their own way to it. One arrives
  first and goes through the thing. Steer the point between them.
- A person who sets off while still turning swings what they hold out
  through whatever is beside them. Their way across the flat is found for
  their feet, not for what is in their hands.
- A cat let go of in mid-air is not `jump.airborne` until its own next
  step. For that one step it was a cat standing at the feet of whoever let
  go of it, and they tripped over it. Ask `Simulation.catAirborne`.
- `day()`, `carried()` and `until()` in `src/human/lift.test.ts` are the
  instruments for anything about being picked up: copy them into a script,
  run it with `npx vite-node`, and print what the tests only compare. The
  person does not get to the kitchen until about 28 seconds into the day,
  so anything played there is slow.
- A camera placed by hand for a picture in the game (`cam=`, `look=`) is as
  often as not inside a wall the first time. Look at every picture before
  believing it shows anything.
