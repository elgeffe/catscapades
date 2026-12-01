# Touch controls

How Catscapades could be played on a phone or a tablet, and what a first
version should be. This is research and a recommendation. A first version
of it is in the game (see the end): it turns itself on on any touch screen,
`?touch=0` turns it off and `?touch=1` forces it on, mouse included.

## The recommendation in short

Do not put a gamepad on the glass. Give the player's two hands the two halves
of a cat:

- **The left thumb is the body.** A stick appears wherever the thumb lands
  and disappears when it lifts. Push it a little and the cat walks, further
  and it trots, out past the ring and it gallops. Rest the thumb a moment
  before moving and the cat lowers itself and creeps. Gait is how hard you
  push, never a separate button.
- **The right hand is the head and paws.** Drag to look. Tap to swat. Flick
  up to hop to the nearest thing. Rest a finger and the cat gathers itself
  for a leap; the longer the finger rests, the further it will go; drag that
  same finger to aim the leap (up is away from the camera, as on the stick),
  and lift it and the cat springs. Rest the finger *on the thing in front of the cat*
  and it lays a paw on it and pushes it slowly instead.
- **The cat itself is touchable.** Tap the cat and it meows. Stroke it
  downwards and it sits, and again to lie down.
- **Everything else is a chip** that only shows when it means something.
  The prompts the game already shows ("Pick up the mouse", "Eat", "Bite the
  hand") become things you tap. Meow, Sit, Claws, the list and pause sit in a
  small row in the top right corner.

Every action in the game but zoom can be done this way with one thumb on each
side and no fixed buttons under either thumb. The keyboard and gamepad stay as they
are; prompts follow whichever was touched last, as they already do.

## What the cat can do today

All of it comes through `src/game/input.ts` as one `InputState` a frame, and
the controller (`src/cat/controller.ts`) decides what each means in context.
That is good news for touch: the touch layer only has to produce the same
handful of intentions.

| Action | Keyboard / pad | What it means | Notes for touch |
|---|---|---|---|
| Move | WASD / left stick | Camera-relative, 0..1 | Walk below 0.62 of the stick, trot above it (controller) |
| Run | Shift / RT, held | Gallop, 3.7 m/s | |
| Creep | Ctrl / LT, held | 0.45 m/s, crouched, hunting | Needed to get near the bird and the fly |
| Look | Mouse / right stick | Orbit the camera | The camera already swings round behind a moving cat and steps aside from walls by itself |
| Zoom | Wheel | 0.75 to 2.8 m | Rarely needed |
| Jump | Space / A, held | Tap: the nearest thing ahead. Hold: aim at where the stick points, and the leap grows for about a second. Release: go | At a run, a press leaps at once. With prey ahead, holding is the stalk-and-wiggle, release is the pounce |
| Swat | E / X | Tap: bat the thing in front. Hold: lay a paw on it and push it slowly | The pushable thing is known (`simulation.pushable`) |
| Grab | F / B | Pick up, put down, eat, bite the hand | Its meaning is always in the on-screen prompt |
| Meow | Q / Y | | Also how to get fed and get the red dot |
| Sit | Z / D-pad down | Sit, again to lie down | |
| Scratch | R / RB, held | | |
| Picked up | | Any stick direction or holding jump wriggles; grab bites | |
| List, pause | Tab, Esc | | |
| Title, name, settings, cards | Mouse | Ordinary page buttons, sliders and a text field | Already work with a finger |

Two properties matter most. **Leaping is hold-to-aim with the direction taken
from the move stick**, so a touch design must let the two hands work together
while aiming. And **almost every button means different things at different
moments**, which the game already explains with prompts. That second point is
why context, not more buttons, is the way to go.

## What good touch games do

From reading the sources listed at the bottom:

- **Movement goes where the thumb lands.** Apple's game-controls guidance
  says to show the movement stick "wherever the player lands their thumb",
  hide it until then, put movement on the left and camera on the right, and
  turn the camera by dragging, not with a second stick. Frequently used
  controls should be at least 44 × 44 pt, menus at least 28 × 28 pt, and
  menus belong at the top.
- **Speed by deflection, with the edge meaning more.** Sky: Children of the
  Light walks inside its ring and runs when the thumb slides out past it, and
  a flick of the movement thumb jumps that way. Its designers chose "a simple
  set of familiar controls" after years of trying stranger ones, and added a
  two-handed mode later because players asked for it.
- **Do not aim with the camera.** Human: Fall Flat tried tying its arms to
  the camera on mobile and found aiming took far more camera movement than
  players wanted. What worked was a separate control for the arms, plus
  touching the thing directly. Holding still for half a second locked the
  arms so the player could let go.
- **Pull to aim, release to fire.** Microsoft's touch-layout guide has a
  `pullAction`: one touch that aims and fires by dragging out and letting go.
  It also says two thumbs is all most players will ever use at once, the
  most-used action belongs nearest the right thumb, and rare actions go in the
  upper zones.
- **Soft sticks are imprecise.** A small study (12 people, Android) found a
  floating soft joystick the least comfortable and the least accurate of four
  schemes for following a path. The lesson is not to avoid sticks but not to
  ask them for precision: here the cat's own leap planner does the precise
  part, choosing the landing spot, so the stick only has to say roughly which
  way.
- **Haptics are a bonus, not a channel.** `navigator.vibrate` works in Chrome
  on Android and nowhere on iOS; Safari has never implemented it, and the
  richer Web Haptics proposal is not shipped. Libraries exist that coax a
  tick out of iOS 18 by toggling a hidden switch-style checkbox; they are
  unofficial and are not used here. Every action must read through picture and
  sound first.

## The scheme, gesture by gesture

### Left thumb: the body

A thumb landing anywhere in the left 42% of the screen becomes the stick. A
ring appears under it and a knob follows the thumb.

| Thumb does | Cat does | Feedback |
|---|---|---|
| Pushes less than 12% of the ring | Nothing (dead zone) | |
| Pushes inside the ring | Walks, speeding up with the push | Ring outline |
| Pushes past 62% | Trots (the controller's own threshold) | Ring brightens; tick on Android |
| Pushes out past the ring (122%) | Gallops | Ring turns amber; stronger tick |
| Keeps going (155%) | Ring is dragged along under the thumb | So the thumb is never stranded |
| Rests still for 0.28 s before moving | Lowers itself and creeps until the thumb lifts | Ring goes dashed; tiny tick |
| Lifts | Stops | Ring disappears |

Creeping by resting first is the one new idea on this side, and it is meant
to feel like a cat: a stalk begins with stillness. A thumb that moves off at
once walks, so the delay costs nothing to ordinary walking. A thumb that
strays more than 6 px before the 0.28 s are up is walking, not resting.

### Right hand: head and paws

A finger anywhere else on the right is undecided for a moment, then becomes
one of these:

| Finger does | Becomes | Cat does |
|---|---|---|
| Drags more than 12 px | Look | Camera turns with the finger, like a mouse |
| Taps (under 12 px, under 0.25 s) | Swat | Bats the thing in front, or the fly |
| Flicks up (40 px in under 0.3 s) | Hop | Same as a tap of jump: the nearest thing ahead |
| Rests still for 0.22 s | Coil | Holds jump: turns to the aim, gathers, wiggles if there is prey. A ring closes in under the finger as the leap lengthens. Lift to spring |
| Rests still on the pushable thing | Paw | Holds swat: lays a paw on it and pushes slowly until lifted |

While coiling, the left thumb steers the aim exactly as the stick does now
with a gamepad, so you look at the shelf, rest a finger, nudge the stick
towards the shelf and let go. On a pounce the cat turns to the prey by itself.

The upward flick waits 0.15 s before turning the camera, so that a flick is
not also a glance at the ceiling.

### The cat, and chips

- **Tap the cat**: meow. A touch that lands within 12% of the screen's short
  side from the middle of the cat is on the cat. You talk to a cat by
  touching it, and it answers.
- **Stroke the cat downwards**: sit, and again to lie down.
- **Prompts are buttons.** The pill along the bottom that says "Pick up the
  mouse", "Eat", "Drop the sock" or "Bite the hand" is tappable. Grab has no
  gesture at all because its meaning changes so much, and the prompt always
  says what it will do.
- **The top-right row**: Meow, Sit, Claws (hold), the list, pause. These are
  44 pt tall, out of both thumbs' arcs, and clear of the to-do note on the
  left. Claws is the only held action left without a gesture.

### Picked up

Pushing the stick any way already wriggles, and resting a finger holds jump,
which wriggles too. "Bite the hand" is a prompt chip. A later version could
take rapid rubbing back and forth anywhere as a wriggle, which is what a
squirming cat feels like.

## Sizes, from small phones up

"Anything like an iPhone duo and above" was read as the small current
iPhones (13 mini, SE) and up. The smallest of those in landscape is about
667 × 375 points (SE) and 812 × 375 (mini), and the prototype was checked at
812 × 375.

- **Landscape on phones.** Two thumbs and a 3D camera need the width. In
  portrait the game should show a card asking for the phone to be turned,
  rather than squeezing the scheme.
- **The stick ring is 13% of the short side**, clamped to 46 to 72 px of
  radius: about 49 px on a mini, the size of a thumb pad.
- **Every chip is at least 44 pt tall.** The prompt pills are already about
  that size.
- **Safe areas.** The page asks for `viewport-fit=cover` and the chips keep
  clear of `env(safe-area-inset-*)`, so the notch and Dynamic Island never
  cover them and the home indicator does not swallow a gesture.
- **The page height uses `100dvh`**, so Safari's collapsing toolbar does not
  push the bottom of the picture off the screen.
- **Long presses** must not open the magnifier or a callout: the canvas
  stops `touchstart` and sets `touch-action: none` and `-webkit-touch-callout:
  none`.
- **Full screen.** Android Chrome can go full screen from a tap; iPhone Safari
  cannot for a page, so a later version should ask to be added to the home
  screen with a web app manifest, which gives a full-screen standalone
  window on both.

## Tablets and foldables

On a tablet the thumbs cannot reach the middle, and the screen is often held
in two hands at the bottom corners or lying flat.

- **The zones stay proportional** (left 42% for the stick), and because the
  stick floats it works wherever the hands are.
- **Sizes are clamped**, so the stick does not become a saucer: 72 px radius
  at most.
- **Portrait is allowed** on tablets and on the near-square inner screen of a
  book-style foldable. Two thumbs still fit at the bottom corners there.
- **Direct touch becomes more useful.** On a big screen the cat and the
  things near it are big enough to hit precisely, so tapping a thing to swat
  it, or resting a finger on a shelf edge to leap to it, are the natural
  extensions (see "Later" below).
- **A one-handed mode** for a tablet lying flat, as Sky added: tap the floor
  to walk there and tap a surface to leap to it. That needs a little help
  from the simulation to walk to a point, so it is not in the first version.
- **Foldables change size while playing.** Unfolding fires a resize. The
  renderer already follows the window size; the touch layer reads the window
  size every frame, so the zones and the ring size follow. A finger that is
  down when it happens is cancelled by the browser. A cancelled tap or flick
  does nothing, but a cancelled coil still lets go of jump, and the cat leaps.
  There is no way to call off a leap in the game at all yet; touch wants one
  (sliding the resting finger well away, say), and so does a fold.
- **Flip-style foldables folded half-open** (the "laptop" posture) are best
  played as a small landscape phone on the top half. Not worth special work.

## Performance is the other half of mobile

The control scheme is not the only thing between this game and a phone.
Shell fur, the skin grown on a worker and Rapier are all heavy. The game
already lowers its sharpness when frames are slow and has a Quality setting.
A phone should start on Low, and "playable at 30 fps on a three-year-old
iPhone" should be measured before touch is promised to anyone. WebGL 2 is
available in Safari from iOS 15.

## What a first version should include

The prototype below is most of it. To ship it:

1. ~~Turn on by itself on a touch screen, keeping `?touch=1` and `?touch=0`
   to force it.~~ Done: `detectTouch` in `src/game/input.ts`. On a phone or
   tablet (coarse main pointer) the prompts and the "How to be a cat" panel
   name gestures from the start; on a laptop with a touch screen the fingers
   are listened for but the mouse keeps the pointer lock, and the chips only
   show once a finger is used.
2. A first-time card that shows the three moves that matter (thumb to walk,
   rest a finger to leap, tap the cat), and touch wording in the cat gym's
   hints. The hints are in `src/game/lists.ts` and today say "tap" for the
   jump button, which on touch should read "flick up"; they need a touch
   variant.
3. A turn-your-phone card in portrait on phones.
4. Touch tests in `src/game/` that play the gym with gestures, as
   `tasks.test.ts` plays it with buttons, through a fake pointer source.
5. A setting for which side the stick is on (left-handed players), and one
   for haptics.
6. A web app manifest so it can be put on the home screen and run full
   screen.
7. A frame-rate check on a real mid-range iPhone and Android phone.

## Later

- **Pull to aim.** While coiled, dragging the resting finger back like a
  slingshot could set both the direction and the length of the leap, so the
  left thumb is not needed to aim. It needs the controller to take a leap
  length from the input rather than only from how long jump was held.
- **Touch a thing to act on it.** Tap the mug to swat the mug; rest a finger
  on the top of the bookcase to leap there. The game knows where things are
  on screen (`Game.project`), and the cat's leap planner can be asked about a
  point. Strongest on tablets.
- **Rub to wriggle**, when picked up.
- **Pinch to zoom.**
- **iOS haptics** through the hidden-switch trick, if it proves reliable and
  Apple does not close it.

## The prototype

Open the game on a phone or tablet, or with `?touch=1` anywhere (for example
`index.html?level=tutorial&touch=1`). It works with a finger, and with
`?touch=1` also with a mouse on a desktop for trying it out.

## Full screen

The title and pause screens have a Full screen button wherever the browser
has the Fullscreen API (desktops, Android, iPad). Safari on iPhone only gives
the whole screen to video, so there the button unfolds how to add the game
to the Home Screen instead: `index.html` carries a web-app manifest
(`display: fullscreen`) and Apple's meta tags, so started from its icon the
game has no address bar or tabs round it. A Home Screen copy keeps its own
storage, so saves made in Safari do not follow it there.

What is in it:

- `src/game/input.ts`: a `TouchControls` class that turns pointer events into
  the same `InputState` as the keyboard and gamepad, with the thresholds
  above as named constants at the top of the touch section. Input is still
  read only in this file.
- `src/ui/touch-view.ts`: draws the stick, the closing coil ring and the
  paw marker, and puts up the top-right chips. It reads nothing; a chip only
  says what it is for (`data-touch-action`).
- `src/ui/hud.ts`: prompts name gestures when the screen was touched last,
  and become tappable.
- `src/main.ts`: tells the touch layer where the cat and the pushable thing
  are on screen, and switches pointer lock off for touch.
- `index.html`: `viewport-fit=cover` and `100dvh`.
- `src/game/touch.test.ts`: the gesture and gait thresholds.

What was checked, in headless Chromium at 812 × 375 with touch emulation in
the cat gym: walk, trot, gallop and creep reach 0.61, 1.9, 3.68 and 0.45 m/s
(the controller's own speeds); a dragging finger turns the camera; a resting
finger puts the cat into aim and lifting it leaps; tapping the cat meows;
stroking it down sits it; the chips and prompts sit clear of the note. The
software renderer runs at about one frame a second, so quick taps were sent
from inside the page rather than through the emulated touchscreen.

What was **not** checked: how any of it feels on a real phone, whether the
0.22 s rest and 0.28 s creep delays are right, whether a thumb resting to
creep feels natural or gets triggered by accident, haptics on a real device,
and frame rate on a phone. Those are what the prototype is for.

## Sources

- Apple, Human Interface Guidelines: Game controls.
  https://developer.apple.com/design/human-interface-guidelines/game-controls
- Apple, Behind the Design: Sky: Children of the Light (2020).
  https://developer.apple.com/news/?id=zm47it7t
- thatgamecompany, How do I get my character to move? (Sky help).
  https://thatgamecompany.helpshift.com/hc/en/13-sky-beta/faq/375-how-do-i-get-my-character-to-move
- Game Developer, Designing touch controls for Human: Fall Flat (2021).
  https://gamedeveloper.com/design/designing-touch-controls-for-human-fall-flat
- Microsoft, Game streaming touch adaptation designer's guide.
  https://learn.microsoft.com/en-us/gaming/gdk/docs/features/common/game-streaming/building-touch-layouts/game-streaming-tak-designers-guide
- Bestard Lorigados, MacKenzie and Baljko, HCII 2022, joystick and button
  study. https://www.yorku.ca/mack/hcii2022a.html
- Software Mansion, Haptic feedback on the web (2026).
  https://swmansion.com/blog/haptic-feedback-on-the-web-why-the-web-deliberately-refuses-to-be-as-tactile-as-native-apps
