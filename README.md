# Catscapades

A small game about being a cat in somebody's flat. You have a to-do list. The
person who lives there has a day of their own and would like to get on with it.

The cat is thirteen and has decided to stop putting things off. The list is
its unfinished business, and each place in the game is a page of it: a short
lesson in the cat gym before anybody is up, then the house, the garden and the street, which
together are chapter 1. Chapters 2 and 3 and the finale are written but not built.
`docs/STORY.md` has the whole story and the plan for the rest.

Everything in it is generated when the page loads: the cat is grown from a
description of its bones, muscles and fat, the flat is built from code, and
every sound is synthesised. There are no model, texture or audio files.

```bash
npm install
npm run dev        # then open the address Vite prints
```

## What is in it

- **A story in seven places.** *The cat gym* is a room laid out as a round
  that teaches one move at a time, with the button for each at the bottom of
  the screen. *The house* is the day the game began with. *The garden* has
  the person working outdoors, a shed roof, a barbecue, a bird on the lawn
  and a gate that has never been gone through. *The street* has a garage, a
  car, a playground over the road with a dog tied up at its gap, and a removal
  van with blankets in it and a tail lift going up and down. A
  card before each says why the cat is there and a card after says what came
  of it; finishing one opens the next, and how far the player has got is
  remembered. Any of them can be opened directly with
  `index.html?level=tutorial`, `flat`, `garden`, `street`, `market`, `rooftops`, `night`,
  `pound`, `campsite`, `high` or `home`, and played as if earlier places had gone a
  given way with `&choose=warden:torch,pound:dog,fox:fed,keepsake:ribbon` (`src/main.ts` lists them).
- **A market, and the start of chapter 2.** The van's doors open behind a
  street market at dawn. Nobody here is the cat's person: a fishmonger who
  guards his stall and nobody else's, his best customer, a greengrocer on
  his round, a flower seller who keeps her buckets in order, a regular at
  the café, a tourist with a camera and a busker. There is an old tabby
  asleep on the cheese counter, pigeons, a gull that takes fish from cats in
  the open, and a terrier tied to a table. Lines on the list can take two
  steps, one of them can be done two ways and the market remembers which,
  and some things are worth doing that are not on the list at all.
- **The rooftops.** Four roofs with streets between: one to be jumped, one
  to be crossed by the washing line once the duvet is off it. A pigeon
  loft, a skylight with a dinner under it, a man who cannot play the
  trumpet, and a ginger tom who thinks the last roof is his and can be
  stared off it or paid in sandwich.
- **The night shift.** A street after dark and the alley behind three
  restaurants. Somebody whose job is cats walks it with a torch: in the
  light the cat is seen, behind things and up on things it is not, and a
  loud noise brings them to look. Three kitchens part with a dinner in
  three ways, and a tram goes from one end of the street to the other with
  whatever is on it.
- **The pound, and the start of chapter 3.** The cat wakes in a pen. Bolts
  that a swat only rattles and a patient paw works out; a dog that barks the
  warden over, a parrot that answers in the warden's voice, a feral that
  goes for the warden, rabbits, a tortoise. What the night shift took decides
  which way into the office is open, and whoever the cat holds the yard gate
  for is at the campsite in the morning.
- **The campsite.** Dawn by a river. Breakfast on the cook's table, a fox
  that takes anything to eat carried along the ground near it, and two ways
  to deal with the fox: shut it in the rubbish hut, or leave it a share. A
  cat that falls in the river is soaked, slow and short of jump until it has
  lain in the sun.
- **The high country.** The mountain in shelves, four lines and nothing
  under them. A big bird whose shadow crosses the open ground, marmots that
  whistle when it is up, and a lynx that blinks back. Whatever the cat is
  carrying when it is found is kept for the finale.
- **The finale: Everything.** Home again, the house as it was, the person
  asleep on the sofa and a new robot vacuum going round. Push things to the
  edge, and only the edge, and dotted lines join them up into one of three
  ways to the food; the person puts one back every time they get up for
  water. Then one swat at the mug, and
  the camera follows the chain through the house, down to the food in the
  bowl and the blanket in the sun.
- **Everybody is somebody.** Nineteen people, each with a build, an age, a
  face and a way of doing their hair, dressed for what they do: a fishmonger
  in a striped shirt and an apron, a chef in a tall hat, a hiker in a down
  waistcoat. Their eyes move, they blink, and their lips go with what they
  are thinking.
- **Animals with bodies.** The fox, the goats, the deer, the lynx, the dogs
  and the rest are grown the way the cat is, bones first, with fur, and walk
  on the gait of their own kind. The birds have feathers and fold them.
- **Weather, near enough.** Grass that bends under a paw, trees made of
  leaves with a breeze in them, cobbles, brick, moving water and a sky with
  clouds in it. All of it thins out with the picture quality.
- **Other cats.** Meeting one is a standoff: puff up, or sit down and blink
  slowly. Which works depends on the cat.
- **A cat with a name, if you give it one.** It goes at the top of its list,
  and the person shouts it when something breaks.
- **A cat built from anatomy.** A skeleton, two dozen muscles, nine fat pads
  and the skin that follows from them, with shell fur, seven coats and a
  slider from lean to round. Its mouth shuts to a furred crease and opens on
  gums, a tongue and teeth.
- **Movement that is solved, not played back.** Paws are planted on the real
  floor, the spine bends into turns, the hips follow the shoulders, and the
  rump and belly carry on moving after the rest of the cat has stopped.
  Steered forward and sideways at once it bends along the curve it is on,
  shoulders first, with its legs still in step. Its chin goes over the rim of
  the bed and its face stays out of the wall.
- **Eyes that say how it feels.** Slits in the sun, almonds indoors, wide
  after dark, and full round when it is hunting, has had a fright, or for no
  reason at all, as real ones do.
- **Claws, properly.** At a post it steps up, rears and drags one paw down
  after the other with its weight behind each.
- **A cat with a life of its own.** Leave it alone and it sits down, licks a
  paw and washes its face with it, yawns, lies down and goes to sleep with its
  chin on the floor. Later it wakes, yawns again, gets up and has a long
  stretch. It breathes all the while, in its ribs, flank and belly: hard after
  a run, slow and deep asleep. Touch a key and it drops all of it.
- **Leaps that look before they go.** Hold jump to see where the cat will land:
  up onto a worktop, down off a shelf, across a gap, along a narrow ledge.
  A tap goes for the nearest thing. Keep it held and the leap reaches
  further, about a metre further across a gap and more than that out and
  down: off the bed onto a stool on the far side of the rug, or from the
  table to the worktop without touching the floor.
- **A hunter.** There is a fly in the flat. It buzzes round the cat's head,
  comes down on the floor, and is gone the moment a cat walks up to it. Creep
  to within a spring of it and hold jump: the cat sinks onto its chest with
  its rump in the air, its hips start to swing and its hind paws to tread,
  faster and faster, and when you let go it comes down with both forepaws on
  the fly, holds it there and eats it. A quick paw can knock one out of the
  air. One it cannot get at, it sits and chatters its teeth at. Its own toys
  get sprung on too, and shoot out from under its paws.
- **A bird, in the garden.** It comes down onto the lawn to look for worms,
  hopping and putting its head down. A cat that walks towards it is seen
  from across the garden and the bird is on the fence before the cat has got
  anywhere. A cat that creeps can get within a spring of it. Caught, it is
  under the cat's paws for a moment and then away over the fence.
- **A red dot.** Sit in front of the sofa while the person is on it, or meow
  at them there, and out comes the pointer. The dot is swept across the floor
  to rest a spring away from the cat's nose; the cat, which cannot take its
  eyes off it, turns on the spot to keep it there. Hold jump and it waits for
  the wiggle; let go and it is gone the instant the paws come down, with a
  word from the sofa about how close that was. Take too long over it and it
  moves on without you. There is nothing to catch, and it goes on for as long
  as the cat does.
- **A paw on something that is not yours.** Tap swat and a thing is batted
  across the room. Hold it, and the cat lays a paw against the thing instead
  and pushes it away towards the edge, a few centimetres at a time, with a
  pause after each push to see how that went down. If the person can see it,
  the cat does not watch the mug at all. It watches them. "Leave it," they
  say, and then "I mean it," with a hand up; and then they get up, come
  round, and take the mug away. Unless it has gone over the edge first.
- **A lap.** When the person sits down on the sofa they have one, and it is
  somewhere a cat can be: jump up from the floor at their knees or across
  from the coffee table, or walk onto it off the cushion beside them. Stop at
  their knees and they pat it and ask you up; get on them in the middle of a
  game with the red dot and the light is put away. Settle, and a hand comes
  over. It is held out by the cat's head
  first, and the cat pushes its head up into it; then it goes down the neck
  and the back to the tail, and the cat goes with it all the way: eyes shut
  and ears flat under the palm, back arched up to meet it, and at the end
  rump and tail straight up in the air on straightened hind legs, with its
  loose skin dragged along under the hand and its coat laid flat behind it.
  It purrs, and once it is pleased enough its forepaws start to tread. A cat
  that has sat down comes half-way up off its haunches for a scratch at the
  root of its tail. And all of it can be ended with one button: the head
  whips round, the teeth shut, the hand is snatched away and shaken, and it
  is some time before it is offered again.
- **Being picked up.** A cat that gets down when it is flapped at has been
  shooed. One that stays where it is, on the desk, the laptop, a worktop or
  the dining table, to see what they will do about it, is lifted off: two
  hands round its ribs, just behind its forelegs, whichever way it happens
  to be standing. It comes up forepaws first and leaves the table toes
  last, and then it hangs, as cats do: chest between the hands, back let
  out to its full length, hindquarters swinging under it. It is held up
  face to face and told what they think of it, brought in against their
  chest while they turn round, carried off in front of them and put down
  somewhere else, hind paws first. None of which has to be put up with.
  Push the stick any way at all, or hold jump, and it kicks and squirms
  until they cannot keep hold of it. The bite is quicker. Let go of in
  mid-air, it turns over and lands on its feet.
- **A flat full of things that are not nailed down.** Four rooms and about 75
  loose objects with real physics: mugs smash, plants tip, the fish is there
  for the taking. A mug that only falls over rolls round onto its handle and
  stops. The rugs are lying on the floor too: paws, yarn and whatever is
  knocked off the coffee table end up on top of them.
- **A person with a routine.** They work, make coffee, read, doze off, come
  running at a crash, put things back, shoo cats off worktops, pick up the
  ones that will not be shooed, fill the bowl when asked loudly enough, play
  with the cat, make a fuss of it, tell it not to, and occasionally fall
  over it. They smile when they are pleased with it, frown when they are
  not, and their mouth moves when they have something to say.
- **Hands that hold things.** Each of their hands has a palm, four fingers
  and a thumb, and what they pick up is held: a mug with a hand round it, a
  sock or the remote from above, a cushion or a plant pot between two. They
  walk to where a hand can get to the thing, and the rest of them follows
  the hand: a bow over a table, a squat for the floor, up on their toes for
  the top of the bookcase, whichever is least trouble and keeps their face
  out of the shelves. What lives on a shelf is brought up in front of it and
  put in over the edge. The same fingers type, hold a paperback open, pinch
  the pointer, wag at the cat, lie flat against its ribs to lift it and are
  shaken after a bite.
- **A voice, and a tune.** The cat says "meow" the way it is spelt: an "m"
  down its nose, an "ee" as the mouth opens, an "ah" with it wide and an
  "ow" as it closes. At a fly out of reach it chatters, in short volleys
  with its teeth meeting on every click and a thin twitter squeezed out
  between. It purrs on the breath in and the breath out, about 25 beats a
  second. All three are worked out sample by sample the way a speech
  synthesiser does it: a voice box that never repeats a beat exactly, and a
  throat, mouth and nose for it to ring through (`src/audio/voice.ts`). Under all of it a small band plays
  a tiptoe for plucked bass, marimba and glockenspiel, which stops now and
  then for a rest and comes back in another key. It can be switched off.
- **A to-do list.** Twenty small ambitions, from "Knock the mug off the
  desk" to "Be told not to. Do it anyway.", ending in a nap.

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | WASD or arrows | Left stick |
| Look | Mouse | Right stick |
| Zoom | Mouse wheel | |
| Run | Shift | Right trigger |
| Creep | Ctrl or C | Left trigger |
| Jump (hold to aim, let go to leap or pounce) | Space | A |
| Swat (hold to lay a paw on a thing and push it slowly) | E or left click | X |
| Pick up, put down, eat, bite the hand that is stroking you or has hold of you | F or right click | B |
| Meow | Q | Y |
| Sit, then lie down | Z or X | D-pad down |
| Scratch | R | Right bumper |
| Puff up at another cat | G | Left bumper |
| Blink slowly at another cat (sat down) | B | D-pad up |
| To-do list | Tab | Back |
| Pause | Esc or P | Start |

Prompts on screen follow whichever of the two you touched last. On a phone
or tablet touch controls switch on by themselves (`?touch=0` turns them off,
`?touch=1` forces them on); `docs/TOUCH.md` describes them, and how to go full
screen on an iPhone. Coat, build
and picture quality are on the title and pause screens; sound level, music
and look speed are on the pause screen. All of them are remembered, and none
of them starts anything again: the cat changes coat where it stands, gets
fatter or thinner as the slider is dragged, and the picture changes as it is
being drawn.

Holding jump with something to hunt in front of the cat turns it to face
that; the prompt says what letting go would do. If what it was stalking gets
away while the button is down, letting go does nothing: a cat that wanted a
fly does not spring at the floor instead.

Swat works the other way about. A tap is a blow. Keep the button down and
the paw goes out and lies against the thing, and it is pushed for as long as
the button stays down; let go before the first push and it gets the blow
after all, let go after one and the paw simply comes away. Only light things
that stand on the same floor, table or shelf as the cat can be pushed, and
the prompt says when one is in reach.

Jump, tapped in front of somebody's knees, puts the cat on their lap, and the
prompt says when it would. The cat does not have to be square on to them: a
jump made roughly their way from the floor or off the coffee table is taken
to be meant for the lap and not for the cushion beside it, unless jump is
held and steered somewhere else. Nothing has to be pressed to be stroked: the cat
does that by itself for as long as it is left there. The pick-up button
becomes the bite for as long as a hand is on the cat or coming down to it.

Picked up, the cat is out of its own hands, and the prompts say what is left
to it. Wriggling is the stick pushed any way at all, or jump or scratch held
down: the harder it is pushed the harder it kicks, and flat out they cannot
keep hold of it for much more than a second. A cat that only half means it
takes twice as long. The pick-up button bites one of the hands that has it,
and both of them open at once. Meow still works. Do nothing, and it is
carried to open floor and put down.

## Commands

```bash
npm run dev          # development server
npm run build        # type-check, then build the static site into dist/
npm run preview      # serve the built site
npm run typecheck    # strict TypeScript, no emit
npm test             # the whole game, played headless by vitest
npm run shot -- "<page and query>" out.png    # one headless screenshot
npm run listen -- leisure:yawn 3              # a level meter for one of the sounds
npm run listen -- meow:1 1 --wav meow.wav     # the same, and what was played saved to listen to
```

Pushing to `main` builds and publishes `dist/` to GitHub Pages.

## How the cat is made

1. **Anatomy** (`src/cat/anatomy.ts`). Joints at real feline proportions, then
   the masses that hang on them: rib cage, shoulder blades, the long thigh
   muscles, the belly pouch, rump fat. Each mass is a signed-distance shape
   that knows which bone, muscle or fat pad owns it. The cat underneath is a
   lean one: narrow and deep in the chest, drawn up behind its ribs, its
   elbows level with the bottom of its chest so that the whole forearm shows
   under it, standing on a track narrower than its hips, with shoulder blades
   whose tops lie beside the spine and show when they rise. What the build
   slider adds to that is fat, and it takes nothing away. The mouth is grown
   ajar, with the upper lip carved to fit the jaw that shuts into it, and the
   rig holds it closed.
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
   digitigrade feet, shoulder blades that ride free on the rib cage. A blade
   swings with its leg, slides up past the spine as the leg under it folds or
   takes the weight, and hangs when its paw is in the air. Because of that a
   shoulder is no fixed point, and whoever plans the steps can ask the rig
   where the top of a leg will be for a paw that has not been put down yet
   (`limbTop`). The body wall hangs on bones of its own along the spine, which
   swell with the breath and carry the belly and the muscles slung from them
   out with it.
5. **Soft tissue** (`src/creature/soft-tissue.ts`). Once the bones are posed,
   each muscle is re-hung between its attachments, stretches, swells as it
   shortens and stiffens when its group fires; each fat pad is a looser sprung
   mass that sags, lags and squashes. Slack tissue ripples on a landing and a
   driving haunch does not.
6. **Locomotion and jumping** (`src/cat/locomotion.ts`, `src/cat/jump.ts`).
   A stride clock decides when a paw may lift, and it keeps a real cat's time
   for its size: half a second and 45 cm to a stride at a walk, in the order
   left hind, left fore, right hind, right fore; three strides a second at a
   trot, on diagonal pairs with a moment in the air between them; four and a
   half at a gallop, hind paws and then forepaws. A lifted paw is aimed at
   real ground under where its hip or shoulder will be half-way through its
   next stance, round the curve the cat is turning on, and it is never put
   down further off than its leg is long. A leg that is about to run out of
   length lets go at once. So nothing ever has to drag the body down to a
   paw, and a cat steered with keys, which ask for full speed one way and the
   next moment full speed another, keeps its feet under it.

   What the body does on top of its legs is read off them, not added. Each
   end rises over its standing leg at a walk, and the two ends take it in
   turns; both sink together onto each pair of legs at a trot; at a gallop
   they rock against one another while the back bunches as the hind paws
   come under and stretches as the forepaws reach. Weight goes over to the
   side that is standing, the hips swing after each hind leg, and the head is
   carried level and still over all of it. The body has weight too: setting
   off it hangs back and sits down on its hind legs, pulling up it carries on
   over its forepaws, and its head goes a little further than the rest of it
   both times. Sat or lying, it squares up its hind paws under it.

   A cat asked to face another way without going anywhere turns about its
   own middle: the shoulders step round one way and the hips the other, and
   it ends up standing where it was. Jumps are planned arcs to a landing
   found by reading the scene, with crouch, thrust, flight and landing all
   solved by the same rig; a shelf a little to one side of where the cat is
   looking is preferred to a drop dead ahead. A cat sat right at the foot of
   what it wants to be on, with no room to lean into the jump, stands up on
   its haunches under the edge and goes straight up.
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
   from where the forepaws must come down. A cat that has been winding up
   for one thing will not make do with another, and unwinds if it loses it.
9. **The slow push** (`src/cat/controller.ts`, `src/game/cat-body.ts`). The
   one place where the cat moves a thing by leaning on it. The simulation
   says which way the thing is to go (away from the cat, bent a little
   towards an edge if there is one that way) and where its near side lies,
   found by sweeping a ball the size of a paw at it; the cat shuffles round
   until it stands behind that, and its paw is given a goal there like any
   other paw's. While the paw lies against the thing it is a solid ball
   in the physics scene, so the push is the paw itself going forward four
   centimetres, slow to start and slow to stop, and the thing goes because
   it is in the way. A thing that will not go is given up. The head is free
   the whole time, and looks at whoever is watching.
10. **Being stroked** (`src/human/fuss.ts`, `src/cat/controller.ts`,
    `src/cat/cat.ts`). All the person is told about the cat is a line: the
    top of it from between the ears to the root of the tail, as it is posed
    at that moment, with which way the skin faces at each point. The line is
    a dozen points found on the skin when the cat is made, each carried by
    the same bones, in the same shares, as the skin under it, so it stays on
    the fur that is drawn: behind the skull of a cat looking straight up,
    over the shoulder blades of one that crouches, at the root of a tail held
    high. The hand
    goes down that line whatever shape the cat is in, laid square to the
    skin, and tells the cat only how far along it has got and how firmly it
    lies. What the cat does about it is posture, solved by the rig like
    everything else: the spine bends up into an arch under the hand or
    hollows in front of it, and the fore or the hind legs push their end of
    the cat up as far as they are long, over paws that stay where they are.
    The hand's own movement is handed to the soft tissue, which drags along
    whatever loose masses lie under it (the scruff most, a muscle that is
    working least), and to the fur, which is laid flat under the palm and
    stays down for a moment in its wake.
11. **Another cat, where this one stands** (`src/cat/cat-model.ts`,
    `src/cat/hide.ts`, `src/cat/grower.ts`). A coat is only paint: the skin
    is kept as it was grown, with what each vertex is the surface of, so
    another coat is the pattern asked again of every vertex and the colours
    handed to the graphics card. A build is flesh: fatter or thinner moves
    no joint, so the skeleton stays as it is posed, the muscles and fat pads
    are re-hung where the new anatomy rests them, and only the hide is grown
    again. That takes a second or two, so it is done on a second thread and
    swapped in when it arrives: a rough hide first, which is quick, and the
    proper one after it. A slider being dragged is followed in rough and
    made fine once it stops, and nothing is finished that is no longer
    wanted. The gums, the eyelids and the line the person strokes along are
    made over to match.
12. **Hanging from a pair of hands** (`src/cat/hang.ts`, `src/cat/jump.ts`).
    Picked up, the cat is told one thing each step: where the hands that
    have it by the ribs have got to. There are three rules, and what is
    seen comes out of them. The chest is between the hands and goes where
    they go; it cannot twist in them, but it tips, as on an axle, according
    to where the hindquarters are. The hindquarters are a weight on a
    string as long as the back: while a hind paw is on something they
    stand on it, and when neither is they swing, and are kept out of the
    furniture as they do. And a paw on something stays on it until its leg
    runs out, then lets go and hangs, and stands again on whatever comes up
    under it. So a cat lifted off a worktop comes up forepaws first, rears,
    leaves it toes last and swings; one lowered to the floor meets it hind
    paws first and sits back on its heels as its chest comes down. What the
    rump and the belly do about being swung is left to the soft tissue. A
    cat that fights draws its hind legs up and kicks, and one that bites
    turns its head to a hand. Let go of standing, it drops onto its
    forepaws and is a cat on a floor again. Let go of with nothing under
    it, it falls, turns over and lands on its feet.

## How the person takes hold of things

The person grows out of the same machinery as the cat, drawn far more
simply: no muscles and no fur. Their hands are where the trouble was taken.

1. **A hand** (`src/human/hand.ts`). A palm, and three joints to each finger
   and to the thumb, with flesh on them as masses like the cat's. It is
   modelled open, fingers fanned out and thumb held away to the side, so
   that they grow as separate surfaces; the rig closes it up again. A finger
   is 16 mm thick, so the hands are skinned at a grain of 2.5 mm against
   the body's 8.5 and meet it inside the cuff of the jumper, and every
   vertex is then put back on the surface it was sampled from
   (`src/creature/surface-nets.ts`): a finger lying askew to the sample
   grid comes out ribbed otherwise.
2. **Its shapes** (`src/human/hand.ts`, `src/human/human-rig.ts`). A shape
   is a few numbers: how far each finger is bent at the knuckle and curled
   beyond it, how far the fingers are spread, and where the thumb has got
   to. Fourteen of them have names (a fist, one finger out, the one that
   lies on a keyboard), and anything part of the way from one to another is
   a shape as well. The rig is told which way a palm is to face and turns
   the hand there with the forearm and the wrist, each as far as it goes.
3. **Which way to take a thing** (`src/human/human.ts`). Nothing in the
   prop catalogue says how a thing is held. It follows from its shape: what
   lies flat and is no wider than a hand is taken from above; what a hand
   goes round is taken round the side, thumb uppermost, a lamp by its stem;
   anything bigger goes between two flat hands. How far the fingers close
   is the size of the thing.
4. **Where to stand** (`src/human/nav.ts`). Rings of spots round the thing
   are tried for one they can walk to, with nothing between it and the
   thing at the height a hand comes at it, and with room in front of it for
   what they are carrying. A spot nearer the thing is worth only so much
   more walking.
5. **Getting the hand there** (`src/human/human-body.ts`). The wrists are
   aimed first, and then the body is held whichever way gets them there
   with the least trouble: bowed from the hips, down on the heels, leant in
   from the ankles or up on the toes, or some of each, with being short of
   the thing costing more than any of them. What is in front of them is
   measured every frame they are reaching: how far ahead the house and the
   furniture begin, at nine heights from the shin to above the head. A
   posture that would put hips, chest or head into any of it costs more
   again than being short does, which is why they stand off a bookcase on
   tiptoe and do not lean into it.
6. **Putting it where it goes** (`src/human/human.ts`). If something the
   size of the thing can be swept straight from the hand to its place, the
   hand takes it there. If a shelf or the edge of one is in the way, it is
   taken up in front of that until it is level with its place, and then in
   over the edge for as far as the arm has reach. There the hand lets go,
   and the thing goes the rest of the way by itself. For most things that
   is less than five centimetres. For the succulent on the shelf over the
   desk it is fourteen, and for the vase that lives on top of the bookcase
   about thirty, up past the edge and over, which looks like the toss it
   is.
7. **In the hand** (`src/human/human.ts`). A thing goes with the hand from
   the moment it is taken, from exactly where it stood. What is left
   between that and the way it is carried is let out over the next moments
   in the hand's own frame, so it neither jumps into the hand nor is left
   behind by it.
8. **A cat** (`src/human/lift.ts`, `src/human/human.ts`). The one thing they
   take hold of that has views of its own. They are told where its ribs are
   and how its chest is turned, and no more (`Liftable`). A flat hand goes
   on either side of them: from behind it or from either side it is taken
   facing the way they face, and from in front, face to face. Where it
   stands across them the hands come down onto it from above, and the two
   of them then keep to one point between them while it is brought round
   square, so that neither comes through the cat on the way. It is kept up
   and out in front of them for as long as it has a hind paw on what it was
   taken off: brought in sooner, it would be pulled over backwards.
   Something that heavy is moved slowly. Turning round with it they hold it
   in against their chest, and go the long way round if the short way would
   swing its hindquarters into something and the long way would not; only
   once they have turned do they set off, and let it down to where it is
   carried. It is taken to the nearest of the places the flat keeps for
   putting cats down (`setDowns` in `src/world/level.ts`) that is far
   enough from where it was. Putting it down, the hands stay where they
   have got to in the room while the rest of the person gets down after
   them, wait for its hind paws to find the floor, and let go once it has
   sat back on them. Hands with a fighting cat in them are turned this way
   and that by it, and after long enough of that they have not got it any
   more.

## How everybody else is made

The other animals (`src/beasts/`) are a shorter version of the same recipe. A
`BeastPlan` gives the joints, the masses on them and the coat; `body.ts`
grows it, `pelt.ts` puts fur on it and `beast-rig.ts` walks it. An animal is
grown once for its kind and coat, however many of them there are, and wears
less fur the further off it is.

People (`src/human/`) are all the same skeleton, so whatever moves one of them
moves all of them. A `Look` (`look.ts`) says what is different: build, age,
nose, jaw, hair, beard and clothes. `human-anatomy.ts` grows that as one skin,
clothes and all; `cloth.ts` says what each part of the skin is made of and
draws the stitches; `face.ts` is what moves in a face, and `wardrobe.ts` cuts
aprons, coats, skirts and hats to fit whoever has them on. Who they all are
is one table, `src/cast/people.ts`. Strangers are grown more coarsely than
the person in the flat (`STRANGER` in `src/game/game.ts`), and more coarsely
again on the lower picture qualities.

## Where things are

| Path | What it is |
|---|---|
| `src/main.ts` | Start-up, the frame loop, title, pause and end |
| `src/game/simulation.ts` | The game without the picture: physics, flat, props, cat, human and the rules between them. Runs headless |
| `src/game/game.ts` | The simulation plus renderer, camera, prompts and day's statistics |
| `src/game/tasks.ts`, `lists.ts` | The to-do list, which only watches the simulation, and what is on it in each place |
| `src/game/guide-view.ts` | The finale's dotted lines from one poised thing to the next (`Simulation.guides`) |
| `src/game/lists-city.ts`, `lists-wild.ts`, `lists-home.ts`, `record.ts` | Chapters 2 and 3's lists, and the finale's; and what the cat chose, whom it met and what it found, which is kept in the basket |
| `src/cast/` | Everybody who is not the cat or its person: `stranger.ts`, `other-cat.ts` (and the standoff), `flock.ts`, `dog.ts`, `gull.ts`, `warden.ts`, `critter.ts` (every other animal), `raptor.ts` (the big bird), `paths.ts` for how they walk, `cast.ts` to hold them |
| `src/game/scenes/` | What happens between the cast and the cat in one place: `market.ts`, `rooftops.ts`, `night.ts`, `pound.ts`, `campsite.ts`, `high.ts`, `home.ts` (the finale); and `water.ts`, cold water wherever there is some |
| `src/game/cast-view.ts`, `critter-view.ts` | How the cast is drawn |
| `src/game/sky.ts` | The sky: its colours, clouds and what is on the horizon |
| `src/game/story.ts`, `progress.ts` | What is said before and after each place, and how far the player has got |
| `src/game/fly.ts`, `fly-view.ts` | The fly: where it goes and what frightens it, and separately how it is drawn |
| `src/game/dot.ts`, `dot-view.ts` | The red dot: where it is put down and when it is whisked away, and separately the light, the glare and the pointer |
| `src/game/graphics.ts`, `camera.ts`, `input.ts`, `settings.ts` | Renderer and post-processing, follow camera, keyboard, gamepad and the touch prototype, saved settings |
| `src/game/script.ts` | Scripted input for tests and screenshots |
| `src/cat/` | Anatomy, coat, rig, locomotion, jumping, behaviour, leisure, tail, eyes, ears, whiskers, teeth. `hide.ts` is the slow part of making a cat, `hide.worker.ts` does it on a second thread and `grower.ts` decides what is grown when; `chatter.ts` is when the teeth meet, for the jaw and the sound alike; `hang.ts` is what the cat does in a pair of hands |
| `src/creature/` | Shared machinery for generated bodies: SDF shapes, Surface Nets, skin binding, fur, soft tissue, reading a colour back off the skin |
| `src/beasts/` | The other animals: `kinds.ts` is what each is like, `body.ts`, `pelt.ts` and `ear.ts` grow it, `beast-rig.ts` moves it; `birds.ts` and `bird-model.ts` are the birds, `shell.ts` the tortoise's |
| `src/cast/people.ts` | Who everybody is: colours, build, hair and clothes |
| `src/human/` | People, and the one in the flat in particular: generated body, looks and clothes (see above), rig, way-finding and the brain; `hand.ts` is a hand and the shapes it folds into, `book.ts` what they read, `fuss.ts` the hand that strokes the cat, `lift.ts` the two that pick it up |
| `src/game/bird.ts`, `bird-view.ts` | The bird in the garden, which stands where the fly stands in the simulation and behaves nothing like it |
| `src/world/` | The places: `levels.ts` lists them, and `gym.ts`, `level.ts` (the house), `garden.ts`, `street.ts`, `market.ts`, `rooftops.ts`, `night.ts`, `pound.ts`, `campsite.ts`, `high.ts` and `home.ts` are each the only file that knows where things are in one of them. `city.ts` is stalls, crates and café furniture. `outdoors.ts` is fences, trees, sheds and the rest of what stands outside, `greenery.ts` and `plants.ts` what grows, `buildings.ts`, `vehicles.ts`, `rocks.ts` and `signs.ts` what they say, `surfaces.ts` what the ground and walls are made of, `breeze.ts` the wind and what treads on the grass; then furniture, the prop catalogue, procedural textures |
| `docs/STORY.md` | The story: the cat, the three chapters, what is built and what is only planned |
| `docs/TOUCH.md` | Research and design for touch controls, and what the `?touch=1` prototype does |
| `src/physics/physics.ts` | Rapier, wrapped. Props are dynamic; the cat and the human are kinematic; a lap is a perch, which holds up paws and hides nothing. A ball or an upright post can be swept through the house to ask whether something would fit |
| `src/audio/` | Every sound, synthesised. `audio.ts` is the room and plays the cat's voice, `voice.ts` works the purr, meow and chatter out sample by sample, `tune.ts` the music as it is written down and the conductor that hands it out, `music.ts` the band |
| `src/ui/` | The heads-up display, in plain DOM and CSS, and the touch overlay |
| `src/lab/lab.ts`, `lab.html` | The creature lab: the cat or the human alone on a contact sheet |
| `src/lab/beasts.ts`, `beasts.html` | The same for the other animals, the birds and everybody else |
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
npm run shot -- "beasts.html?kind=fox,goat&views=side,quarter,face" beasts.png
npm run shot -- "beasts.html?kind=deer&speed=0.8&strip=8&interval=0.1" deer-walking.png
npm run shot -- "beasts.html?kind=person:florist,person:busker&views=front,rear,face" people.png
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
# A hundred seconds into the person's day, when they have sat down on the sofa: the red dot out, and the cat in the air after it
npm run shot -- "index.html?shot=1&hud=play&skip=101.6&at=-1.2,0,-0.4,-90&drive=idle:1.6,jump:0.9,idle:0.55&t=0&cam=-0.35,0.36,0.8&look=-2.21,0.3,0.07&fov=40" dot.png
# The same moment of the day, with the cat on the coffee table: three seconds into pushing their mug, and being told about it
npm run shot -- "index.html?shot=1&hud=play&list=0&skip=101.6&at=-2.05,0.41,-1.72,180&drive=idle:0.5,push:3.19&t=0&cam=-1.5,0.78,-2.95&look=-2.42,0.66,-1.5&fov=42" push.png
# A little later, with the cat on their lap: the hand at the root of its tail, and then what the cat can do about that
npm run shot -- "index.html?shot=1&hud=play&list=0&skip=104&at=-3.08,0.56,-1.2,180&drive=idle:3.49&t=0&cam=-2.25,1.0,-0.75&look=-3.1,0.78,-1.2&fov=34" fuss.png
npm run shot -- "index.html?shot=1&hud=play&list=0&skip=104&at=-3.08,0.56,-1.2,180&drive=idle:3.2,grab:0.39&t=0&cam=-2.25,1.0,-0.75&look=-3.1,0.78,-1.2&fov=34" nip.png

# The person's face, pleased and saying something, as eight successive moments
npm run shot -- "lab.html?scene=human&views=hface&expr=pleased&talk=1&t=0.3&strip=8&interval=0.06" talk.png
# One of their hands made into a fist, seen from in front of them and from the palm's side
npm run shot -- "lab.html?scene=human&shape=fist&views=handFront,handInside&mat=clay" fist.png
# Stood in front of a box with a mug on it: going for it, taking it, standing up with it and putting it back
npm run shot -- "lab.html?scene=human&speed=0&views=hquarter&box=-0.3,0,0.32,0.3,0.4,0.9&gesture=reach&reach=0,0.447,0.5&grasp=around&girth=0.041&depth=0.047&thing=1&take=0.9&put=2&t=0.3&strip=8&interval=0.3" reach.png
# The two of them: a cat stood across them on a box, picked up, held up, turned round with and put down, as twelve successive moments
npm run shot -- "lab.html?scene=held&views=hside&on=0.9&catYaw=90&takeAt=0.3&showAt=2&showFor=1.5&turnAt=3.6&turnTo=150&downAt=5.4&t=0.2&strip=12&interval=0.68" held.png

# The mug on the coffee table pushed for six seconds: the cat getting down, and the hand that has come for the mug
npm run shot -- "index.html?shot=1&list=0&skip=103&at=-2.05,0.41,-1.72,180&drive=idle:0.5,push:6,idle:2.46&t=0&cam=-2.42,1.3,-3.32&look=-2.12,0.5,-1.85&fov=50" taken.png
# The vase from the top of the bookcase left on the rug (put= moves a thing before the day starts), and on its way back up
npm run shot -- "index.html?shot=1&list=0&skip=104&at=5.5,0,-3,0&put=vase:0.9,0.14,-2.3,0&drive=idle:39.3&t=0&cam=-0.3,1.55,-3.0&look=1.7,1.45,-3.12&fov=36" vase.png
# A cat that stands on the desk in front of them from the start of the day: carried off, and then the same cat making a fight of it
npm run shot -- "index.html?shot=1&hud=play&list=0&at=4.75,0.7425,3.95,-90&drive=idle:7.7&t=0&cam=3.2,1.35,1.0&look=4.35,0.95,2.5&fov=40" carried.png
npm run shot -- "index.html?shot=1&hud=play&list=0&at=4.75,0.7425,3.95,-90&drive=idle:4.9,jump:1.0&t=0&cam=3.3,1.75,1.5&look=4.7,1.0,3.6&fov=40" wriggle.png
```

The parameters are listed at the top of `src/main.ts` and `src/lab/lab.ts`,
and the little language `drive=` speaks is described in `src/game/script.ts`.

Sound has a meter in place of a picture. `npm run listen -- meow:1` plays one
of the simulation's events in a headless browser and prints its level and
where its energy sits, twenty times a second; `purr` is held on and breathed
through, `buzz:3` is the fly hanging in the air three metres off, and `music`
is the tune from its first bar. The sounds a thing makes are asked for by
what it is made of: `nudge:ceramic` is a mug being pushed along a table,
`impact:glass,4` a glass coming down hard. `--wav out.wav` saves what was
played, which is how the meow and the chatter were looked at as
spectrograms.

A meter earns its keep. Of sixteen meows recorded one after another, three
were silent and three came out at twice the level, the one of those that was
looked into being on a single flat note: Chrome, told at the same instant
what value to be at and what curve to follow from there, now and then keeps
the value and never starts on the curve (6 times in 120, tried by itself).
The cat's voice has since been taken off Web Audio's curves altogether: it
is worked out into a buffer and played as it is, so there is no curve to lose.

## Tests

`npm test` plays the game without a renderer: the rig returns the rest pose for
the rest goals and says where a shoulder will be before the paw is put
there, paws do not slide in stance, a walk, a trot and a gallop take a real
cat's strides and keep its time, each end of the cat rises over its standing
leg at a walk, sinks onto each pair of legs at a trot and rocks against the
other at a gallop, its head stays still while its shoulders and hips swing,
each shoulder blade rides up as the leg under it takes the weight, a cat
steered with keys has a new heading every half second and keeps its feet
under it, with no paw sliding, no leg asked for more than its length and
neither end of it snatched up or down, it sets off and pulls up without a
lurch, sits square and upright on its haunches, lies with its forearms laid
out in front of it, the belly swings when the cat
brakes and then settles, the mouth shuts with neither lining nor a tooth left
showing, a breath moves the skin of the flank by millimetres and the paws not
at all, a cat left alone sits, washes, yawns, sleeps, wakes and stretches and
drops any of it when asked, the jump planner reaches the worktop but not the
top of the wardrobe, a cat sat at the foot of a seat rears up on its
haunches to spring onto it, a cat about to spring swings its hips over paws that
tread without sliding while its head stays where it is, both forepaws come
down on what it sprang at, a cat turns on the spot without its middle
straying a centimetre or a planted paw sliding, one that loses what it was
stalking does not spring, the fly sits for a cat that creeps and is gone
before one that walks, can be knocked out of the air and never sits inside
the furniture, the red dot waits for a cat that is winding up and is gone
when its paws come down, will not be walked onto, and is kept to clear floor
in front of whoever holds it for a minute and a half of play, a held paw
pushes a mug off the coffee table in three pushes or more, never at more
than a creep and without the paws it stands on sliding, leaves it alone
between pushes, gives up a thing that has a wall behind it and will not try
at all with a plant pot, the cat looks the person in the eye while it does
it and is told not to, thanked for stopping, or has the mug taken away, and
is shouted at when the mug goes over, the rugs hold up paws, a dropped pen
and a rolled ball, the human makes coffee, comes running, shoos, tidies,
puts back what they were carrying when something interrupts them, feeds,
gets the dot out when looked at or meowed at and puts it away for a crash,
has a lap for as long as they are on the sofa and none after, pats it at a
cat that stops at their knees, a jump made a hand's breadth to one side of
their knees or off the coffee table lands on it and one made at the far end
of the sofa does not, the red dot is put away without a word for a cat that
climbs onto them, they lay a hand on one that jumps up and take it
from ears to tail without ever putting it through the cat, the line it
follows stays within millimetres of the skin on a cat that looks straight
up, crouches or holds its tail in the air, the cat lifts its
head to the hand, shuts its eyes under it, arches under it and puts its rump
and tail up at the end of it, sitting or standing, purrs itself up to
treading and comes down off the boil slowly, a bite ends it with the hand
snatched away and nothing offered for twenty seconds, somebody asleep is
woken by a cat arriving and not by one that was there already, a cat is
asked to get down before they get up and thrown off when something smashes,
a hand shuts into a fist with every fingertip in at the palm, points with
one finger and never bends one back through itself, the left hand is the
right one the other way round, a hand sent to the floor takes them down
onto their heels with the other hand on a knee, one sent to a table bows
them, to the back of a desk leans them in over it and overhead puts them
up on their toes, with a bookcase in front of them it comes up short of
the top sooner than their face goes into the shelves, somewhere to stand is
found in front of a desk and never under it, round the far side of the bed
and on the same side of a wall as the thing, and nowhere at all for the
middle of the bed, a remote, a mug and a plate left on the study floor are
taken from above, round the side and between two hands, do not leave the
hand that has them on the way and are put back where they live to within a
centimetre, a lamp is carried by its stem, a trophy goes up in front of
its shelf and in over the edge with the person clear of the bookcase, the
vase goes back on top of it from tiptoe, up past the edge and over, a mug
on its side stops on its handle and a glass stops in the end without one,
a book is in both hands while they read, on the sofa and at the bookcase,
and not while they doze or walk, a cat can walk away from the coffee table
whichever side it walked into it from, jumps down from under a shelf that
juts out over the one it is on, jumps flatter where a ceiling is in the way,
does not put its paws up on a shelf there is no room for the rest of it on,
turns round the other way where the way it began to turn is shut, backs out
of somewhere too narrow to turn round in, and has a way down off the kitchen
cupboards and the cat tree, a cat set down anywhere on the bed and given ten
minutes of orders at random can always walk on from wherever they leave it,
one let loose over the whole flat with leaps thrown in can always walk or
jump on, one put down inside the mattress or the sofa comes out on top of
it, no paw is put down on air or on a rail the rest of the cat could not
follow it onto, a cat given another coat is the cat that would
have been built in it, one grown again fatter or more finely made is the one
that would have been built so, and one that was already up and about is
carried through it with its pose, its flesh and the line of its back, a cat
of another build gets a rough hide first and the proper one after, a slider
is followed without finishing what is no longer wanted, a coat that changed
while a hide was on its way is painted over, the hide is grown on the spot
where there is no second thread to be had, a chattering cat clicks in short
volleys at about seven a second with its mouth barely open and its teeth
together on every click, the tune is written eight places to the bar with
every note belonging to its chord or stepping to the next and within reach
of its instrument in every key, it is handed out once, in order and in good
time, stops with the clock and does not rush to catch up after being left,
a cat taken by the ribs comes up forepaws first, rears, leaves the floor
toes last and hangs, is never longer than its back or tipped past what a
cat can be however it is thrown about, is put down hind paws first, sits
back on them and is a cat on a floor again when it is let go of, falls and
lands on its feet when it is let go of over nothing, fights as hard as it
is pushed and snaps at one hand and then the other, two hands close on its
ribs from behind it and down onto it from above without either coming
through it, hold it up in front of their face, in against their chest and
down where it is carried, put it on the floor without dropping it and close
on nothing if it has gone, a cat that stays on the desk is picked up, told
what they think of it, turned round with the right way up, carried off and
put down on its feet, the long way round if the back of the chair is in
the way of the short one, one sat on the worktop is taken face to face and
put down by its bowls, one that has walked off is flapped at as it always
was, one that walks out from between their hands is tried for once more,
fighting gets it out in a second or so and twice that if it only half
means it, a bite opens both hands at once, there is open floor at every
place a cat is put down and a way for the person to each of them, and a
scripted cat gets through every item on the to-do list.

## Known limitations

- Made for desktop browsers with WebGL 2. Touch controls turn on by
  themselves on a touch screen (`docs/TOUCH.md`); they have been tried in an
  emulated iPhone and not yet much on real phones.
- The picture is tuned by eye in a software renderer; sharpness adapts to the
  frame rate, and "Quality" on the title and pause screens trades fur,
  shadows and the fineness of the cat's skin for speed.
- A cat of another build is grown on a second thread, which takes a second or
  two: a rougher one stands in for it meanwhile, and its skin can be seen to
  sharpen when the proper one arrives. Painting a new coat holds the picture
  up for less than a tenth of a second, measured in a software renderer; how
  either feels on a real graphics card has not been measured.
- Sound has been metered, not heard: its levels and timing are checked with
  `npm run listen`, and whether a yawn sounds like a yawn still needs ears.
  The purr, meow and chatter are built on published measurements of real
  cats (Schötz & Eklund 2011 for the purr; Herbst et al. 2023 on how the
  larynx makes it) and checked against spectrograms, but chattering has
  never been measured by anyone, and none of the three has been compared
  with a recording here.
  The tune was written on paper: every note of it has been found in a
  recording at the pitch and the moment it is written, and its level set a
  good way under the meow, but nobody has heard whether it is any good.
- There is one tune. It comes round every hundred seconds or so, in four
  keys, and takes no notice of what is happening in the flat.
- The fly is drawn nearly twice life size so that it can be found at all, and
  across the room it is still a speck: the buzz and the cat's own head, which
  follows it, are the better guides. A sitting fly is the only one that can
  be sprung on.
- The red dot comes out only on the sofa, and is kept to the floor: the
  person does not run it up the walls or over the furniture. It is drawn a
  good deal bigger than a real one, and makes no sound.
- A slow push goes one way: away from the cat, bent by no more than
  twenty-five degrees towards an edge. The cat cannot pull a thing towards
  itself or steer it once it has begun, pushes with a forepaw only, and
  does not reach up or down to a thing on another level. Only the person's own things are any of their
  business: nobody minds what happens to the yarn.
- Only the sofa leaves the person a lap. They stroke with one hand, whichever
  can reach more of the cat, and only down its back: not under its chin,
  along its cheeks or, wisely, on its belly. The coat going flat under the
  palm is slight: it shows close to, and not from where the camera usually
  is. A bite always finds the hand if there is one on the cat or coming down
  to it.
- The person's fingers close to the size of a thing, not onto its surface:
  they are near enough on a mug and can stand a little off or a little into
  something of an odd shape. Only hips, chest and head are kept out of the
  furniture, and only what is in front of them: a hand and forearm go
  through the edge of a shelf to put something on it, knees are not kept
  out of a low table by a squat, and a thing carried round while they turn
  can pass through what is beside them. Picking up does not go round an
  edge the way putting down does. A thing held up over their head tips
  over with the hand, the vase by a good thirty degrees. What an arm cannot
  reach is let go of and goes the last of the way by itself, which for the
  vase on top of the bookcase is thirty centimetres of plain cheating.
- Only a cat that stays put on the desk, the laptop, the kitchen worktops
  or the dining table is picked up, and only by somebody with both hands
  free, when it has nothing in its mouth. Anywhere else it is flapped at as
  before, and it is never picked up off the floor. There are three places
  it is put down. All the hands know of it is its ribs: the palms go about
  a centimetre into its sides while a cat taken side-on is brought round
  square, and its hindquarters are kept out of the furniture as one ball,
  so a dangling hind foot can pass through the edge of something. Where
  there is no clear way round at all they turn the short way, and its
  hindquarters ride up over what is in the way. Its tail dips a centimetre
  or two into the floor for a moment as it is put down. What it says about
  being picked up is its ordinary meow cut short, and has not been metered
  by itself. All of this was measured in tests and looked at as still
  pictures and strips of successive moments; nobody has watched it move.
- The person's mouth opens and shuts for as long as a line takes to say. It
  does not shape the words.
- How the cat moves was set against measurements of real cats (how long a
  stride is and how often it comes for an animal of its size, which paws are
  down when) and looked at as still pictures and strips of successive
  moments. It has been measured frame by frame, but nobody has watched it
  move or steered it by hand.
- The cat's head is kept out of what is under it, beside it and in front of
  it, but not perfectly: in random play its face is a little way into
  something for one or two moments in a hundred, on its feet or in a leap.
  Letting go of a post, its nose can brush it.
- At the most gathered moment of a gallop the breast bunches up between the
  elbows more than a real cat's does.
- In a jump only the middle of the cat is kept out of things. Springing onto
  a seat from right under its edge, its nose and shoulders pass through the
  edge on the way up.
- The cat puts a paw a long way down only where the rest of it can follow.
  So it does not step down into the gap between the two pillows, or off the
  side of one onto the strip of mattress beside it: it turns away, or is
  jumped down. It does not step across a gap like that either.
- A cat that is in a wall or a piece of furniture is eased out of it
  sideways and cannot go further in, and a leap lands with room for its nose
  and its rump. In random play it still brushes a few centimetres into the
  top edge of an armrest now and then, where the way out is up and not
  sideways.
- Chapters 1 to 3. The finale is written down in `docs/STORY.md` and not
  built yet. The places of chapter 3 have each been played through by a
  scripted cat (`src/game/wild.test.ts`) and seen in a few still pictures,
  and nobody has walked round any of them; the animals are rounded lumps
  that walk without legs moving. The three places of chapter 2 have each
  been played through by a scripted cat and seen in half a dozen still
  pictures, and nobody has walked round any of them. Nobody in it makes a
  sound, and the strangers all have the person's build in other clothes.
- The garden and the street were built after the flat and
  have had far less looking at: each has been seen in a dozen still pictures
  and played through by a scripted cat in the tests, and nobody has walked
  round either. The person's day in the garden is the flat's day with the
  furniture moved outdoors.
- Nobody lives in the street, and the cars do not move.
- Going from one place to the next stays in the page (`Game.goTo`): the
  renderer, the cat's body and the person's body are kept, and everything
  else (the world, the physics, the list, the HUD) is built again. It has
  been tried in a headless browser from the market's title to the gym's and
  played on from there, not on a phone or over many switches in a row.
- A place can be at dawn (`dawn` on its level, `Graphics.setDawn`: the gym
  and the market) or at night (`night`, `Graphics.setNight`: the night
  shift). Everywhere else is the same afternoon.
- A place is saved as it goes, into one of three baskets
  (`src/game/saves.ts`), with what the cat chose and found along with it.
- The bird makes no sound, and is the same bird every time.
- The long leap has been tried in the gym and in the tests and nowhere else:
  where else in the house it lets a cat get to has not been looked at.

## Where the work stopped

`HANDOFF.md` says what was under way when work on this was last put down,
what is known to be wrong and what is still to do.

## Licence

Apache 2.0. See `LICENSE`.
