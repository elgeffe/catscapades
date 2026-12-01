# The story of Catscapades

What the game is about, where it goes, and how much of that is built. The
words the player actually reads are in `src/game/story.ts` (the cards before
and after each place) and `src/game/lists.ts` (the to-do lists). This file is
the plan those are written from.

| | Place | State |
| --- | --- | --- |
| Before breakfast | The cat gym (the tutorial) | Built |
| Chapter 1: Close to home | The house | Built |
| | The garden | Built |
| | The street | Built |
| Chapter 2: The big city | The market, The rooftops, The night shift | Outline only |
| Chapter 3: The big wild | The pound, The campsite, The high country | Outline only |
| The finale | Everything (the return home) | Outline only |

## The cat

The cat is thirteen, which is a respectable age, and has spent most of it
asleep on the same four cushions. Nothing is wrong with it. That is the
trouble. Its person works from home now, so every day is the same day: the
same lap, the same window, the same fly.

One night it comes to the cat that there are things it has never got round
to. It has never seen the top of the fridge. It has never found out what the
fish would do. It has never been through the gate at the side of the house.
Thirteen is not old, but it is old enough to count what is left, and the cat
decides to stop putting things off.

So the cat has a list. This is the centre of the whole design: **the to-do
list on screen is the cat's own list of unfinished business**, and each place
in the game is a page of it. Mischief is not spite. It is a cat of a certain
age working through things it always meant to do, with complete seriousness,
in a house that belongs to somebody who would like a quiet morning.

Two forces drive it, and the three chapters lean on them differently:

- **Boredom** starts it. Chapter 1 is a cat making its own entertainment.
- **Age** gives it weight. The list gets bigger than the cat meant it to
  (chapter 2), and then it gets shorter and plainer (chapter 3), until the
  last thing on it is the first thing the cat ever liked.

The shape of the whole story is *there and back again*: every level in
chapter 1 goes one door further from the cushion, chapter 2 takes the cat
somewhere it cannot walk home from, and chapter 3 is the long way back. Then
there is one level more, at home, where everything the cat has learned goes
into a single evening's work. The last task of the game is the same line as the last task of the house: **Have a
nap in the sun.** It means something different the second time.

### The person

The person is never named and is not the enemy. In chapter 1 they are the
only other character: fond, busy, and in the way. They tell the cat off, lift
it off the keyboard, feed it, and get the red dot out when they sit down.

From chapter 2 on they are absent, and the game should let that be felt
without saying so: nobody to scold, nobody to feed, nobody's lap. Their
presence comes back as paper. A "LOST" poster with a bad photograph of the
cat turns up on a lamp post at the end of chapter 2, and again, sun-bleached,
on a ranger's notice board at the end of chapter 3. They have been looking
the whole time.

### How it is told

- The cat never speaks and never thinks in words on screen. Everything is
  told in the second person, by somebody dry who is entirely on the cat's
  side: "They are not on the list. They are, however, in the way."
- Three places carry all of the story: a short card before each level, the
  wording of the list itself, and a short card after. No cutscenes.
- The last item on every list is hidden until most of the rest is done, and
  it is always the door to the next place. The player finds out where the
  story is going at the moment the cat does.
- People talk only in speech bubbles, a few words at a time, about what the
  cat has just done.
- Everything stays original: no names, characters or places from anything
  else.
- **The cat's name is the player's to give**, on the title screen, next to
  its coat. A cat that has one has it at the top of its list ("Biscuit's
  list"), on the card at the end of each place, and shouted across the room
  by the person when something breaks. A cat that has not been given one is
  "you", "madam" and "oh, for goodness' sake", and loses nothing by it. Later
  it is the name on the lost-cat poster, and the first thing the ranger says.

## Before breakfast: The cat gym

*Built. `src/world/gym.ts`; the list is `tutorial` in `src/game/lists.ts`.*

The spare room, first thing in the morning. The person once spent a weekend
and a good deal of money turning it into a gym for the cat, and the cat has
only ever slept in the box it came in. Nobody else is up, there is nobody to
mind, and nothing here can go wrong. The cat finds out what still works.

The room is laid out as a round, and the list is the only one that comes one
line at a time, in order, with the button it is about at the bottom of the
screen. Each station teaches one thing and needs only what the ones before it
taught.

| Step | The list says | The station | What it teaches |
| --- | --- | --- | --- |
| 1 | Get out of bed | The cat's bed, in the corner | Walking, and looking round |
| 2 | Run the length of the mat | A long mat down one wall | Running |
| 3 | Get to the top of the steps | Three padded blocks, each higher than the last | The plain jump: walk up to something and tap |
| 4 | Cross the platforms to the red block | Two platforms on posts, with gaps between | The aimed leap: hold, see where it lands, let go |
| 5 | Leap to the blue block in one go | A red block and a blue one with 1.7 metres of nothing between them | The long leap: hold longer, go further |
| 6 | Climb to the top shelf | Two shelves up the wall | Leaping upwards, and landing somewhere narrow |
| 7 | Walk the beam from end to end | A beam a paw wide | Getting down, getting up, and balance |
| 8 | Sharpen your claws on the post | A sisal post | Scratching |
| 9 | Clear the bench | A bench with three tins stood along it | Swatting and pushing |
| 10 | Pounce on the toy mouse | A mouse on a mat | The pounce |
| 11 | Pick the mouse up | | Carrying |
| 12 | Put it in your bed | | Putting things where they belong |
| 13 | Say something about all this | | The meow |
| 14 | Sit down. Then lie down. | | Sitting, lying, and how every level ends |

**The long leap** is the one new piece of movement that came with the gym. A
tap of the jump button still goes for the nearest thing. Held, the leap
reaches further the longer it is held: about a metre further across a gap,
and a good deal further out and down. That is what gets a cat from the bed to
a stool on the far side of the rug in one go, or from the table to the
worktop without touching the floor, and it works everywhere, not only here.

It ends with the cat lying down, on purpose: every later level ends with a
rest somewhere, and the player has now done one. The card afterwards hands
over to the day: "Down the hall an alarm clock is about to go off. Time to
start on the list."

The gym can be skipped. The house is open from the first visit, for anybody
who would rather find out for themselves.

## Chapter 1: Close to home

Three places, each one door further out. The chapter teaches the game's
whole vocabulary and ends with the cat leaving by accident.

### 1. The house

*Built. This is the level the game began with, unchanged.*

**Before:** the list starts with what has been within reach all along. The
person would like a quiet one.

**The page:** twenty things, in any order. The top of the fridge, the mug on
the desk, five things off high places, the laptop, the kitchen bin, the fish,
the vase; then the ones that need the person: get fed, make them come
running, be told not to and do it anyway, get under their feet, chase the red
dot, be stroked, bite the hand, fight your way out of being carried, and
leave the toy mouse on their pillow. Last, hidden until nearly everything is
done: **Have a nap in the sun.**

**What it adds to the tutorial:** the person. Being seen, being told off,
being lifted, being liked.

**After:** "They have also decided that tomorrow they will work in the
garden, where it is peaceful."

### 2. The garden

*Built. `src/world/garden.ts`.*

**Before:** the person has carried the laptop outside and left the back door
open. The cat has looked at this garden through glass for thirteen years.

**The place:** a back garden with a fence all round. A patio with the
person's table and laptop, a garden sofa, a cool box, a barbecue with
sausages on the table beside it, a low wall with a row of flowerpots, an
apple tree, a washing line with a basket of clean washing under it, a flower
bed with a gnome on a stump, a watering can, a shed with a potting bench that
makes a way up to the roof, and a narrow passage down the side of the house
with a gate at the end.

**The person** has a day here too, the same person with the same habits moved
outdoors: the laptop, the barbecue, a sit on the garden sofa with the red
dot, the cool box, the washing line. They have things to say about what is
theirs here: "Not the keyboard!", "Off. That's dinner."

**The page:** get on the roof of the shed; sharpen your claws on the apple
tree; push three flowerpots off the wall; sit on the laptop ("It followed you
out."); steal a sausage from the barbecue; knock the gnome off his stump;
stalk the bird on the lawn and catch it; bury a sock in the flower bed; tip over the watering can; sit
in the clean washing; be told off three times. Last, hidden: **Find out what
is past the side gate.**

**The bird** comes down onto the lawn to look for worms. Walk at it and it
is on the fence before the cat has got anywhere. Creep, and the cat can get
within a spring of it. It is caught, held for a moment, and gone over the
fence a feather short and no worse.

**What it adds:** climbing by a route (bench, then roof), stalking, an open
space with real sunshine everywhere, and the first task that is simply about
going somewhere new.

**After:** "It was not even shut properly."

### 3. The street

*Built. `src/world/street.ts`.*

**Before:** the front of the house, late in the afternoon. The person thinks
the cat is asleep on the sofa. Next door a removal van has its doors open and
a great many blankets inside.

**The place:** the front of the house with its doorstep and slippers, a low
front wall, the drive with the car on it, the garage with its door up and
shelves along a workbench, two bins, the pavement and the road, the removal
van with its tail lift down and the removal men's lunch on it, and across the
road a small playground: a slide, swings, a sandpit, a park bench and a ball.

**Nobody is about.** This is on purpose. After two levels of being watched,
the cat is alone for the first time, and the level is quieter and wider. It
is a taste of chapter 2.

**The page:** tip over both bins; walk the front wall from end to end; leave
paw prints on the roof of the car; clear five things off the garage shelves;
take a slipper from the doorstep and leave it in the sandpit; get to the top
of the slide; put the ball in the sandpit; sharpen your claws on the park
bench; steal the removal men's sandwich. Last, hidden: **Have a nap somewhere
new.** The only place that counts is the blankets in the back of the van.

**After, and the end of the chapter:** "They were very good blankets. You did
not hear the doors shut, or the engine, or anything else for some hours. When
you wake the van has stopped, and nothing outside it smells of home."

## Chapter 2: The big city

*Outline only. Nothing here is built.*

The cat wakes up a long way from the cushion. It is not frightened, because
it is a cat, but the list has changed without being asked: the first line of
the new page is **Find out where this is.** The chapter is the list getting
away from the cat. It is also the cat having the time of its life.

What changes for the player: there is no person, so nobody feeds the cat and
nobody tells it off by name. There are many people instead, strangers, and
they are not all the same. Some shoo, some feed, some want a photograph. The
places are taller than they are wide. Creeping, which chapter 1 barely
needed, starts to matter.

### 1. The market

The van's doors open at dawn in the yard behind a street market. Stalls,
awnings, crates, a fishmonger, a flower stall, a café with tables outside,
pigeons.

- **New:** crowds. Legs to weave through and get under; stallholders who each
  guard their own stall and nobody else's; customers who will share a
  sandwich if stared at for long enough (sit, and wait). Awnings sag and
  bounce: a way up, and a way to drop things on people.
- **The page, roughly:** find out where this is; make a whole flock of
  pigeons take off at once; steal a fish that is a great deal bigger than the
  last one; be fed by a stranger; sleep in a crate of something that is not
  for sleeping in; knock a tower of oranges into the road; be photographed;
  bring the awning down on the café.
- **The way out:** the hidden last line is **Get up high and look for home.**
  A fire escape at the end of the market goes up to the roofs.

### 2. The rooftops

The city from above, in the afternoon. Chimney pots, washing lines strung
between buildings, skylights, water tanks, a pigeon loft, a roof garden with
somebody's lunch on it. Home is not in sight. A long way off, though, there
are hills.

- **New:** proper height, with long aimed leaps across alleys and lines to
  walk. And another cat: a large ginger tom who has decided that the roofs
  are his. He does not fight. He stares, he yowls, and he sits in the way.
  Getting past him is a contest of nerve done with the meow and the sit, and
  it is the first time the game puts the cat opposite something like itself.
- **The page, roughly:** cross the street without touching the ground; walk a
  washing line from one building to the next; get into the pigeon loft; look
  down through a skylight at a dinner you are not invited to, and then be
  invited; out-stare the tom; take his place in the sun and keep it; find
  the highest place there is.
- **The way out:** from the highest place, the hidden last line: **Go
  towards the hills.** Nothing about the hills is home. The cat has simply
  decided.

### 3. The night shift

Street level again, after dark and in the rain's aftermath: the alleys behind
restaurants, a tram stop, a station concourse, neon in the puddles. The city
has people in it whose job is cats. A warden from animal control is working
the district with a torch, a van and a net.

- **New:** being looked for. The warden walks a beat and the torch is a cone
  of light: in it, the cat is seen; behind bins, under cars and up on ledges
  it is not. This is the creep and the shadows doing real work. Kitchens
  throw scraps out of back doors at fixed times. A tram can be ridden.
- **The page, roughly:** eat at three restaurants without going in the front
  of any of them; ride the tram to the end of the line; walk through the
  torch beam and not be there when it comes back; put something of the
  warden's somewhere the warden will not find it; pass a lamp post with a
  poster on it (the player sees the photograph; the cat does not look up).
- **The way out:** the hidden last line is **Have a sit in that box.** It is
  an excellent cardboard box, in a dry doorway, exactly the right size. It is
  the warden's. The card afterwards: "It was exactly the right size. That
  ought to have been a clue."

## Chapter 3: The big wild

*Outline only. Nothing here is built.*

The cat is caught, gets out, and comes out on the wrong side of everything:
the animal control building is on the edge of town, and past its back fence
there is nothing but country. The chapter is the way home, and the list
changes character as it goes. The lines get fewer and plainer. By the end it
is not a list of things to do to the world at all.

### 1. The pound

Night, inside animal control. A kennel block with a row of pens, an office, a
store room, a laundry, a yard with the vans in it. One warden on the night
shift, a radio, a lot of doors.

- **New:** getting out of things rather than up on them. Latches that lift
  with a patient paw (the slow push from chapter 1, used on purpose). Other
  animals in the other pens, each of whom is a tool and a risk: a dog that
  barks at everything and brings the warden, which is useful if the warden
  needs to be somewhere else; a parrot that says what the warden says;
  rabbits that go everywhere at once when let out. Vents and high shelves
  are the cat's roads.
- **The page, roughly:** get out of the pen; let somebody else out; make the
  warden go and look at something; get into the office; find the card with
  your photograph on it and sit on it; let everybody out.
- **The way out:** the hidden last line is **Leave.** In the confusion of
  every pen being open at once, the back door of the yard is, briefly, not
  shut. Past the fence there are trees, and it is getting light.

### 2. The campsite

Dawn at the edge of a national park. A campsite by a river: tents, camp
chairs, a breakfast being cooked, cool boxes (the cat knows about cool
boxes), a rubbish store, a ranger's truck, a footbridge that is closed for
repairs and stepping stones that are not.

- **New:** the outdoors as something that does not care. Water: the cat can
  cross it on stones and logs, and falling in is not the end of anything, but
  a wet cat is slow, cannot jump far and is very unhappy until it has found
  some sun to dry off in. A fox that steals whatever the cat has stolen if it
  is left on the ground. Campers are the last strangers in the game, and the
  kindest.
- **The page, roughly:** steal breakfast; get into a tent, and then get out
  of a sleeping bag; lose something to the fox; take it back; dry off in the
  sun; cross the river without getting wet.
- **The way out:** the trail goes up on the far bank. The hidden last line:
  **Keep going up.**

### 3. The high country

The last level: a mountain trail from the tree line to a ranger station at a
lookout, through an afternoon into evening. Pines, boulders, a waterfall, a
patch of old snow, deer that do not know what a cat is, and a large bird that
knows exactly.

- **New:** one thing to be afraid of. When the bird's shadow crosses the
  ground, the cat wants to be under something. It is the game's only real
  threat, it never does worse than carry the cat back down to the last
  shelter, and it is there so that the top feels earned. Otherwise this level
  has the fewest things to knock over in the game. It is about the climb.
- **The page:** short, and not like the others. Get above the trees. Drink
  from the stream. Sit in the snow, briefly. See how far you have come. And
  then, hidden, the plainest line in the game: **Be found.**
- **Being found:** the ranger station has a notice board, and on it, faded,
  is the poster. The cat gets up on the ranger's desk and sits on the
  paperwork, because that is what one does, and the ranger looks from the cat
  to the board and back.

**After:** the ranger drives the cat home. It sleeps the whole way in the
back of the truck, on a blanket, which is how all this started. There is one
level left.

## The finale: Everything

*Outline only. Nothing here is built.*

The last level, and the only one that is a single piece of mischief. The cat
is home. It has been to the city and up a mountain, it has every trick it
learned on the way, and the house has not changed at all. So it does the one
thing left on the list, which is all of it, at once.

The idea in a line: **the cat spends the level quietly building one enormous
chain of accidents out of the whole house, and ends it with a single paw.**
The building is the game. The unleashing is the reward, and the player only
watches.

### The setup

The evening the cat comes home. The person has cried, fed it twice, and
fallen asleep on the sofa with the lost-cat posters still in their lap. While
it was away they cat-proofed the house: everything breakable is up high and
pushed well back, and there is a new robot vacuum, bought for the company,
which goes round on its own and does not like things being left on the floor.

The page has one line at the top that cannot be ticked yet: **Everything.**
Under it the cat writes its own plan, a line at a time, as the player finds
the pieces.

The place is all of chapter 1 joined up: the house, with the back door and
the front door both open, the garden beyond one and the street beyond the
other. Nothing in it is new. Everything in it is something the player has
already knocked over once, on its own.

### Getting it ready

Things can now be left **poised**: pushed to the very edge and no further,
stood on end, balanced on something that rolls. A poised thing wobbles and
settles and shows a faint dotted line to whatever it would hit if it went.
When two poised things are linked, the line joins up. The player can see the
chain growing through the house, and can see the gaps.

- **Small things start it.** The chain has to begin with something a paw can
  move and end with things no cat could. So it is built in sizes: a mug tips
  a row of books stood on end along a shelf, the last book drops on the
  kitchen bin's pedal, the lid throws a tin, and so on up.
- **The ball.** The yarn ball is the heart of it. Rolled off the top of the
  cat tree it picks up what it rolls over: socks, cutlery, the tablecloth
  and everything on the tablecloth. It gets bigger and heavier as it goes,
  and what it could not have moved at the start of the hall it goes straight
  through at the end. Where it is sent, and what is laid in its path, is
  most of what the player decides.
- **Every chapter gives one piece.** The washing line carries something
  across the garden the way the rooftop lines did. A latch lifted with a
  patient paw holds the shed door until it is wanted. The watering can is
  left where it will fall into the barbecue. The bins are stood at the top
  of the drive, and the car is left with its handbrake looked at very hard.
- **The plan, roughly:** stand the books up; put the ball at the top of the
  tree; drag the tablecloth's corner over the edge; push the vase to the
  edge, and only the edge; open the fridge; hang the toy mouse from the lamp
  cord; get the washing line across the gate; stand both bins on the slope;
  leave something on the removal van's tail lift.

### What is in the way

This is the boss, and it is not a fight. Two things undo the cat's work, and
neither means any harm.

- **The robot vacuum** goes round on a beat, bumps what is poised and sets
  bits of the chain off early, alone, to no effect. It can be shut in a
  room, turned over, led away with a sock, or worked into the plan. It is the
  best thing in the house to wrap the yarn round.
- **The person**, half asleep, gets up now and then for a glass of water and
  puts one thing back where it goes without really waking. Creeping matters:
  a crash before the end wakes them properly, and they tidy a whole room.

Nothing here can be lost. A piece that goes off early is stood up again. The
only question is how much of the house is in the chain when the cat decides
it is ready, and that is the player's to judge.

### The last act

When the cat has had enough of getting ready, it goes back to where the game
began: the coffee table, and the mug. The line at the top of the page can be
ticked now. One swat.

Then the camera leaves the cat and follows the chain. The mug, the books, the
bin, the ball coming down the cat tree and through the sitting room gathering
the tablecloth and the dinner on it, the bookcase going over like the last
domino, the fridge emptying itself, the ball out through the back door with
the robot vacuum inside it and still running, the washing line, the gnome,
the barbecue, the shed; round the side of the house, the bins down the drive,
the car, the playground, and the removal van's tail lift, which goes up.

The player has one button during all this, and it is the meow.

Every link that fires is counted on screen, the way the list was. Links that
were never joined simply stay standing, which is its own small joke, and a
reason to play it again.

### The happy ending

The last thing in the chain is not a crash. Whatever the player built, it
ends the same way: the bag of cat food tips into the bowl, the cat's bed
slides to a stop in the last patch of evening sun, and the person, awake now,
sitting in the middle of what used to be a house, looks at all of it and then
at the cat, and laughs until they have to sit down again.

They pick the cat up. It lets them.

Then the page has its last line, the same as the first page's: **Have a nap
in the sun.** The cat has it in the wreckage, on the person, with the robot
vacuum still going round somewhere under the tablecloth.

The list is not finished. It was never going to be. But the cat knows that
now, and has stopped minding.

**The card at the end** counts it up: links in the chain, things knocked off
things, things broken, the biggest thing moved, how far the ball got, and
how long it all took from the mug to the bowl.

## One new thing at a time

Each level adds one idea to what the player already has, and nothing is
taught by a wall of text.

| Level | The new thing |
| --- | --- |
| The cat gym | The cat itself, one move at a time |
| The house | The person: being seen, told off, lifted, liked |
| The garden | Routes upward, stalking a bird, going somewhere new |
| The street | Being alone; a bigger space with no one to react |
| The market | Crowds of strangers who each behave differently |
| The rooftops | Real height, and a rival who is beaten by nerve |
| The night shift | Being looked for: light, shadow, and the creep |
| The pound | Getting out: latches, other animals, distractions |
| The campsite | Water, and something that steals from the thief |
| The high country | One real threat, and a list that is nearly empty |
| Everything | Leaving things poised, and one chain made of all the rest |

## What would have to be built for chapters 2 and 3

In rough order of how much each one unlocks:

1. **More than one kind of person.** Everything the person does now assumes
   one household. Strangers need a lighter version: a beat to walk, a thing
   they guard, and one or two reactions each.
2. **Other animals.** Pigeons in a flock, the ginger tom, the fox, the dog,
   the bird. The fly is the only creature besides the cat today.
3. **Being seen as a rule of the level.** The torch beam in the night shift
   and the bird's shadow in the high country are the same idea: a moving
   region where the cat must not be.
4. **Bigger places.** The street is about the largest single place the
   current way of building levels is comfortable with. The rooftops and the
   trail want to be longer than that, and probably built as a chain of
   smaller places.
5. **Water**, and a wet cat.
6. **Things that open:** latches, tent zips, cage doors.

The finale needs things of its own, and most of them could be tried in the
house as it stands, long before chapters 2 and 3 exist:

1. **Poised things**: a thing left on an edge that knows what it would hit,
   and the dotted line that shows it.
2. **Furniture that falls.** Today the furniture is fixed and only the props
   move. The bookcase, the chairs and the bins have to be able to go over.
3. **The ball that gathers**: things it rolls over stick to it and add to
   its size and weight.
4. **A camera that follows the chain** and not the cat.
5. **The robot vacuum**, which is the first thing in the house besides the
   person to move about on its own.
6. **The three places as one**, with the doors open between them.

## Open questions

- Should the gym have its own light (a grey dawn)? It would sell "before
  breakfast", and it is cheap.
- How long should a chapter 2 level be? The house takes about twenty minutes
  the first time. The garden and the street are shorter, on purpose.
