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
| Chapter 2: The big city | The market | Built |
| | The rooftops | Built |
| | The night shift | Built |
| Chapter 3: The big wild | The pound | Built |
| | The campsite | Built |
| | The high country | Built |
| The finale | Everything (the return home) | Built (the house only) |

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
out."); get a sausage off the barbecue; knock the gnome off his stump;
stalk the bird on the lawn and catch it; bury a sock in the flower bed; tip over the watering can; sit
in the clean washing; be told off three times. Last, hidden: **Find out what
is past the side gate.**

**The two puzzles** (`src/game/scenes/garden.ts`). The other lines are things
to go and do; these two have something in the way.

- *The sausages.* A sausage taken while the person is by the barbecue and
  can see is taken straight back ("Drop it. DROP it."). So either something
  has to make them go and look (a pot off the wall will do it), or the cat
  sits at their feet while they cook and looks up at them until they give
  in ("Oh, go on then. Don't tell anyone."). The line is written again for
  whichever it was, and the record keeps it (`choices.sausage`).
- *The side gate* is shut and bolted on the far side. The way out is the
  way next door's cat comes in: up the potting bench to the shed roof, off
  that onto the board along the top of the west fence, along it to the
  gate, round on the flat top of the gate, and down into the passage.
  Next door's cat (a proud tuxedo) sits halfway along the board and lashes
  out at anybody who walks straight up to her, which on a board that width
  ends with the cat in the flower bed. She can be stared off it (make
  yourself big), or be brought a sausage, after which she walks on ahead
  and shows the way. `choices.neighbour` keeps which. A wheelie bin in the
  passage is the way back up for a cat that gets down there too soon.

**The bird** comes down onto the lawn to look for worms. Walk at it and it
is on the fence before the cat has got anywhere. Creep, and the cat can get
within a spring of it. It is caught, held for a moment, and gone over the
fence a feather short and no worse.

**What it adds:** climbing by a route (bench, then roof), stalking, an open
space with real sunshine everywhere, and the first task that is simply about
going somewhere new.

**After:** "The gate was shut. The fence was not."

### 3. The street

*Built. `src/world/street.ts`.*

**Before:** the front of the house, late in the afternoon. The person thinks
the cat is asleep on the sofa. Next door a removal van has its doors open and
a great many blankets inside.

**The place:** the front of the house with its doorstep and slippers, a low
front wall, the drive with the car on it, the garage with its door up and
shelves along a workbench, two bins, the pavement and the road, the removal
van with its tail lift and the removal men's lunch on a packing case, and
across the road a small playground: a slide, swings, a sandpit, a park bench
and a ball.

**Nobody the cat knows is about.** Its person is indoors. The people out
here are strangers who want nothing to do with it, which is a taste of
chapter 2. There are three small puzzles, so that the street is not only a
list of things to knock over:

- **The van.** Its floor is higher than a cat can jump. One of the men works
  the tail lift up and down as they load (down for a while, up for a while):
  the way in is to be on it when it goes up. He tells a cat in the van to get
  out, but he cannot reach into it.
- **The sandwich.** The other man eats his lunch on a packing case and minds
  it: a cat that comes for it is shooed, and one that gets it is made to drop
  it. Something has to make him go and look, and the bins going over will:
  he walks round to put them back ("Foxes."), and while he is gone the
  sandwich is anybody's. The line on the page has two steps.
- **The dog.** Somebody's dog is tied up at the gap into the playground, with
  rope enough to cover all of it, and it rushes any cat that comes near. The
  ball, the slide, the sandpit and the bench are all past it. It can be bought
  off for good with the sandwich, put down where it can reach; or it can be
  let rush at the cat until it has had enough and lies down for a while. The
  ball's line says which.

**The page:** tip over both bins; walk the front wall from end to end; leave
paw prints on the roof of the car; clear five things off the garage shelves;
take a slipper from the doorstep and leave it in the sandpit; get to the top
of the slide; put the ball in the sandpit; sharpen your claws on the park
bench; steal the removal men's sandwich. Last, hidden: **Have a nap somewhere
new.** The only place that counts is the blankets in the back of the van.

**After, and the end of the chapter:** "They were very good blankets. You did
not hear the doors shut, or the engine, or anything else for some hours. When
you wake the van has stopped, and nothing outside it smells of home."

## How the list grows

*Design only. Chapter 1 is built with the first two rows; the rest is not.*

Chapter 1 teaches the page: one line, one act, one tick. If chapters 2 and 3
only had more lines of the same kind they would feel like the same level in
a new place. So the lines themselves grow up, a step at a time, and no level
asks for two new kinds of line at once.

| Where | What a line can be | An example |
| --- | --- | --- |
| The gym, the house | One act | Knock the mug off the table |
| The garden, the street | An act that is counted, or carried somewhere | Dig up three flowers |
| The market | Two steps: get something ready, then do it | Send the pigeons through the fish stall, then take the fish |
| The rooftops | Three steps, and lines that need another line done first | The loft's hatch is held shut by the washing line |
| The night shift | A chain right across the level, with a clock in it | Lure the warden off, take the keys, get them onto the tram before it leaves |
| The pound | Chains made of other creatures: make A do B so that C | Show the dog the rabbits, so the warden leaves the office |
| The campsite | Chains with somebody working against them | Breakfast has to reach the far bank before the fox does |
| The high country | Very few lines, and each one is a whole journey | Get above the trees |
| Everything | One chain, and the player designs it | The finale |

**How a chain looks on the page.** A line with steps is written as one line,
the way the cat would think of it. When the cat first gets near it, the steps
appear under it, indented, in a smaller and more hurried hand, and they are
ticked one by one. A step the cat has not worked out yet is a smudge. Nothing
tells the player the answer: the steps name what has to be true ("the
fishmonger is looking the other way"), not what to press.

**More than one way.** From the market onward most chains can be done two
ways, usually a loud one and a quiet one. The page does not say so. It only
writes down, afterwards, which way it went.

### How long a level is

The harder a line is to work out, the fewer of them there should be. A
chain takes thinking, and thinking is time, so a level made of chains has
to be shorter on paper to take the same while to play and less on paper
again to feel light. The rule: **lines times steps stays about the same**,
and the time it buys goes down a little as the game goes on.

| Level | Lines on the page | Steps in the longest | First time through |
| --- | --- | --- | --- |
| The house | 13 | 1 | About 20 minutes |
| The market | 8 | 2 | 15 to 20 |
| The rooftops | 7 | 3 | About 15 |
| The night shift | 5 | 4 | About 15 |
| The pound | 6 | 3, with others | 12 to 15 |
| The campsite | 6 | 3, against the fox | About 12 |
| The high country | 4 | a whole route | About 10 |
| Everything | 1 | as many as the player builds | As long as they like |

Three things keep the harder levels from feeling like work:

- **A chain that goes wrong puts itself back.** The fishmonger turns round
  again, the tram comes back, the dog stops barking. The cat is never sent
  to the start of a level for a mistake in the middle of a chain.
- **Each finished step is kept.** Once the rope is off the hook it stays
  off, whatever happens next.
- **The time saved goes off the page.** A shorter list leaves room for the
  people, the toys and the secrets, which the player takes at their own
  pace or not at all.

### Choices

The cat is never shown a menu. A choice is a line that can be ticked in two
different ways, where the two ways are both a thing a cat would do, and the
world remembers which one happened. The page remembers too: the line is
crossed through and written again in the cat's own words ("Out-stare the
tom" becomes "Had lunch with the tom. His idea.").

There is no wrong answer. One way is not the good one. But choices weigh
more as the game goes on, and they grow the same way the chains do:

- **Early, a choice costs nothing.** In the market and on the rooftops it
  changes how the place feels and what the page says, and no more. The
  player is learning that the game notices.
- **In the middle, a choice opens one way and shuts another.** From the
  night shift on, each choice decides which of two or three routes through
  the next level exists. The others are simply not there this time: a door
  that stays locked, a friend who does not come.
- **At the end, a choice is kept.** What the cat carries home is in the
  finale, and decides the last link of the chain.

A level can always be finished whatever was chosen: when one way shuts, its
sibling is open. What is lost is a way of doing it, a line or two that only
that way had, and some of what could be found off the page. On the page, a
line that can no longer be done is struck through by the cat itself, with a
note: "Did not want to anyway." It is a reason to play a chapter again, and
the level picker shows, for each level, the ways that have been seen.

| Level | The choice | What it changes |
| --- | --- | --- |
| The market | Take the fish, or be given it | Nothing but the mood: whether the stallholders watch for the cat or feed it |
| The rooftops | Out-stare the tom, or bring him lunch | One small thing in the night shift: he turns up as a help or as a thief |
| The night shift | Which of the warden's things goes missing: keys, torch or net | **Which way through the pound is open**: the office, the dark corridors, or the yard |
| The pound | Who the door is held for on the way out | **Which way into the campsite's breakfast exists**, and which camper can never be got near again |
| The campsite | Beat the fox, or leave it a share | **Which trail the cat takes up the mountain**: the fox's way through the trees, or the open way alone |
| The high country | What the cat is carrying when it is found | **The last link of the finale**, and the last picture in the game |

The card at the end of the game lists them, in the cat's hand, as a short
account of the trip: friends made, enemies made, things taken.

## Saving, checkpoints and starting again

**What there is today (built):** three baskets, each its own cat (name,
coat, chonkiness) with its own place in the story. Every tick on the list
is a checkpoint: the list as it stood, anything a watcher asked to keep, the
last place the cat was safely on its feet, what it had in its mouth, and the
time and figures for the end card. A paw print shows in the corner when it
is kept. The title screen offers "Carry on" (with how much is done) and
"Start this again", which asks first; the pause screen has "Back to the
last tick" beside it. Each place keeps its own last tick, so playing an
earlier place again does not lose the later one. If the browser will not
keep anything, the game says so once and plays on. All of this lives in
`src/game/saves.ts`, and a new place gets it without doing anything; a
watcher with something of its own to remember (a choice, a count) calls
`ticker.keep(save, load)`.

Not yet: things a remaining line depends on being left where the cat left
them (the room is simply tidy), being caught as a checkpoint, a record of
choices carried between places, and "carry on from here" in the picker.

**What it should be:**

- **Every tick is a checkpoint.** When a line or a step is ticked, the game
  saves without being asked: what is ticked, what has been chosen, what is
  on the back of the page, what the cat is carrying, and the last safe
  place the cat was. A small paw print shows in the corner for a moment.
- **Continue.** The title screen offers "Carry on" first, and it puts the
  cat back at that safe place with the page as it was. The room is tidy
  again (the person, or the morning, has been round), apart from the few
  things a remaining line depends on, which are where the cat left them.
- **Back to the last tick.** On the pause screen, beside "Start this
  again": undo the mess since the last checkpoint. It is for the player who
  has rolled the thing they needed under the sofa.
- **Start this again** stays, and asks first once there is something to
  lose.
- **Being caught is a checkpoint too.** Chased off by the tom, carried
  down by the bird or netted by the warden, the cat is put back at the last
  safe place and nothing ticked is lost.
- **Three baskets.** Three saves, each its own cat with its own name, coat
  and story so far, picked on the title screen. Choices lock paths, so a
  second cat is how a player sees the other way without losing the first.
- **Playing a level again** from the picker does not change the story so
  far unless the player says "carry on from here", which tears out the
  pages after it.
- **If the browser will not keep anything**, the game says so once and
  plays on, as it does for settings today.

The first two could be built for chapter 1 now, and should come before any
level with a chain in it.

## Room to play

*Design only.*

The list is the reason to be in a place. It should not be the only thing to
do there. Half the pleasure of a game like this is the thing nobody asked
for: finding out that the man with the newspaper will put up with exactly
three interruptions and what he does on the fourth.

So every level from the market on has things in it that are on no list.
There are three kinds.

- **People with a habit.** Each stranger is doing something, cares about one
  thing, and can be annoyed in one way that is theirs alone. Annoying them
  is a little game of three rounds: the first time they put it right, the
  second time they put it right and look for who did it, the third time
  they do something new. They move the thing out of reach, or give up and
  let the cat have it, or start guarding it and leave something else
  unguarded. Nobody is ever hurt and nobody stays angry.
- **Toys.** Things that do something satisfying and are for nothing at all:
  a bell, a set of scales, an awning that bounces, a piano.
- **Secrets.** Quiet things for the player who looks behind the bins. Some
  run through the whole game: there is a cardboard box of exactly the right
  size somewhere in every level, a patch of sun to nap in, and the toy mouse
  from the gym, which keeps turning up in places it has no business being.

**The back of the page.** None of this is listed in advance. The first time
the cat does one of these things, it is written on the back of the page
(turn it over with the same button that shows the list) in a different ink
and with a small drawing.

The back of the page never counts towards finishing a level. The moment it
does, it is a second list, and play turns into work. It is rewarded three
other ways:

- **It is kept.** The end card says "and four other things", and after a
  level has been finished once it says out of how many, with a blank line
  for each one not found. A blank line gives away nothing but that there is
  something.
- **A full back earns a paw print** on that level's card in the picker,
  next to the tick for finishing it.
- **Every level has one find that gives the cat something to keep**: a
  collar from the market, a bell, a new coat after the chimney, a second
  meow learned from the parrot. They change how the cat looks or sounds and
  nothing about what it can do, and they are in the Cat options from then
  on.

**How much, and where.** Room to play grows with the game. The house, the
garden and the street have a little already (the piano of things to knock
over, the lap, the red dot). The market has a handful of people to bother.
By the night shift and the campsite there is as much to do off the page as
on it. The high country has less to break than anywhere, and its play is
quieter and stranger to match.

**The rule for inventing more.** A thing belongs off the page if a cat would
do it for no reason, if a person's reaction is the reward, and if it can be
found by being curious and not by being told.

## The other animals

*Design only. The fly and the garden bird are the only creatures built.*

Chapter 1 is a cat and a person. Once the cat leaves home it is one animal
among many, and the places should feel lived in by things that are not
people: things that have their own business, notice the cat, and remember
it.

**How an animal works.** Every animal wants one thing, is afraid of one
thing, and reads the cat's body the way the garden bird already does: how
fast it is coming, whether it is creeping, whether it is looking. None of
them has a health bar and none is beaten by hitting it. The cat deals with
them using what it already has (the creep, the sit, the stare, the meow, the
swat, the pounce) and two things it learns for the purpose:

- **Puffing up**: back arched, side on, tail like a brush. It makes the cat
  bigger than it is, and it is how a cat says no.
- **The slow blink**: sit, look, and close your eyes for a moment. It is
  how a cat says it means no harm, and it only works on things that speak
  cat.

**Three kinds.**

- **Adversaries** want the cat gone, or want what the cat has. They chase,
  steal, block and ambush. The worst any of them does is drive the cat back
  to the last safe place and take what it was carrying. They can be got
  round, faced down, tricked, or sometimes won over, and which of those
  works is different for each.
- **Friends** have to be earned and are worth it: they show a way, keep
  watch, cause a distraction, or just come along for a while.
- **Everybody else** is the weather of the place: flocks that go up, things
  that scatter, things to stalk for no reason. They make noise at the wrong
  moment and give the cat away, or cover for it.

**Other cats** are the heart of it, because they are the only ones who play
the same game. A meeting with another cat is a standoff: the two of them
stop, some way apart, and what the player does next decides it. Hold the
stare and puff up, and it is a contest of nerve that somebody loses. Blink
slowly and look away, and it may become something else. Turn and run, and
the other cat has learned something about this one. Each cat has its own
temper: some back down from a stare, some are only made worse by it, and
one or two cannot be faced down at all.

**Word gets round.** Cats talk. How the cat has treated the cats it has met
(faced them down, or made friends) is how the next ones greet it: a cat with
a hard name gets more room and fewer favours, a cat with a soft one gets the
opposite. It is the same record the choices are kept in.

| Level | Other cats | The rest |
| --- | --- | --- |
| The market | The old market cat, asleep on the cheese counter | Pigeons, gulls that steal, a terrier tied to a table, rats under the stalls |
| The rooftops | The ginger tom; a shy grey mother and three kittens | Crows that trade and bear grudges, the pigeons in the loft |
| The night shift | The bin cats and their one-eyed queen; a black cat who owns the tram stop | A yard dog on a chain, a heron, moths, rats that are not afraid |
| The pound | An old hand in the next pen; a feral nobody goes near | The dog, the parrot, the rabbits, a tortoise |
| The campsite | A camper's cat on a lead | The fox, a badger, ducks, a squirrel, a hedgehog, frogs |
| The high country | The lynx | The big bird, marmots, goats, deer |
| Everything | Whoever the cat made friends with, on the garden wall | The robin from the garden, who has not forgotten |

## Chapter 2: The big city

*All three places are built. What each leaves out is said at the end of its section.*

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
- **The first chains (two steps):** the big fish is never left alone, so the
  fishmonger has to be looking somewhere else first: send the pigeons
  through his stall, or tip the ice bucket over his shoes. The awning only
  comes down once its rope has been worked off the hook, and only counts if
  somebody is sitting under it.
- **The choice:** the fish can be stolen, or it can be given. Sit by the
  fishmonger's best customer and stare, and in the end she buys the cat a
  fish of its own. Steal it and every stallholder knows about the cat for
  the rest of the morning: they watch their own stalls harder, and the chase
  is on. Be given it and the market decides the cat is the market's cat:
  people feed it, and it is much easier to get close to things.
- **Off the page:** the flower seller keeps her buckets in order of colour;
  move one and she puts it back, three times, and the fourth time she gives
  the cat a flower to carry. A busker's open case can be sat in, which
  doubles what people throw into it, and meowing along makes him change the
  tune. The greengrocer's scales can be sat on, and he reads the weight out
  loud (it is the chonkiness the player chose). The café's menu board lies
  on the ground while the chalk dries: walk across it and customers start
  ordering the paw print. A man is reading a newspaper. One stall is selling
  the toy mouse from the gym.
- **Who lives here:** an old tabby has lived in the market longer than most
  of the stalls and sleeps on the cheese counter. She is the first other
  cat in the game, and she is easy: blink at her and she gets up, stretches,
  and walks the cat round to the back door where the fishmonger throws the
  heads. Puff up at her and she goes back to sleep, and the back door stays
  a secret. Gulls sit on the awnings and will take a fish straight out of a
  cat's mouth if it crosses open ground with one, so the way back with the
  fish goes under the stalls. A terrier is tied to a café table and would
  like to kill the cat; the table comes with it. Rats under the stalls run
  from the cat in a straight line, through whatever is in the way.
- **The way out:** the hidden last line is **Get up high and look for home.**
  A fire escape at the end of the market goes up to the roofs.

**What of this is built** (`src/world/market.ts`, `src/game/scenes/market.ts`,
the `market` list in `src/game/lists-city.ts`): the whole page, with both
chains and the choice; the fishmonger, his customer, the greengrocer on his
round, the flower seller, a regular at the café, a tourist with a camera and
a busker; the tabby and her back door, two flocks of pigeons, the gull, and
the terrier with its table. Six finds are on the back of the page: the
flower, the scales, the busker's case, a cardboard box, the back door and
the terrier in the ice water. **Left out for now:** the awning as a way up
(it only comes down), the menu board's paw prints, the man with the
newspaper, the toy mouse stall and the rats. Meowing along with the busker
changes what he says and not the tune.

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
- **Chains (three steps, and lines that lean on each other):** the washing
  line cannot be walked while there is a sheet on it, so the pegs come off
  first, and the sheet has to land somewhere. The pigeon loft's hatch is
  tied shut with the far end of that same line, so the loft cannot be done
  until the line has. Dinner under the skylight means being seen, then being
  heard, then being patient until somebody fetches the pole that opens it.
- **The choice:** the tom. He can be out-stared, which takes nerve and
  leaves him sulking on a lower roof. Or the cat can bring him the lunch
  from the roof garden and put it down in front of him, and he moves over.
  He remembers either way. In the night shift a tom who was beaten steals
  one of the cat's three dinners. A tom who was fed walks through the
  warden's torch beam, once, exactly when it is needed.
- **Off the page:** a man is practising the trumpet on his roof, not well;
  a meow on the wrong note makes him lose his place, and three of them make
  him start playing to the cat. A sunbather moves his towel to follow the
  sun, and the cat can always be on it first. A television aerial can be
  leaned on, and somebody downstairs groans as the football turns to snow.
  A weathervane spins. A painter has left an easel and a wet canvas. One
  chimney is still in use: go and look down it and the cat comes away a
  different colour until it finds the leaking water tank.
- **Who lives here:** the tom is the first real adversary. He patrols, and
  any roof he can see is his. Caught in the open by him, the cat is chased
  to the edge of the building and loses a little nerve for the next
  standoff, so the early part of the level is spent learning his rounds and
  keeping chimneys in between. A grey cat is raising three kittens in the
  roof garden and wants nothing to do with anybody; leave her alone, or
  bring one thing to eat and put it down a long way off, and the kittens
  start to follow the cat about and copy it. Three kittens copying a swat
  clear a windowsill very fast. The crows are the clever ones: go near the
  nest and they dive at the cat for the rest of the level and shout
  wherever it is hiding, but leave something shiny on their chimney and they
  leave something in its place, and one of those things is the peg that
  holds the loft's hatch.
- **The way out:** from the highest place, the hidden last line: **Go
  towards the hills.** Nothing about the hills is home. The cat has simply
  decided.

**What of this is built** (`src/world/rooftops.ts`,
`src/game/scenes/rooftops.ts`, the `rooftops` list in
`src/game/lists-city.ts`): four roofs, all at one height; the leap over the
street; the pegs, the duvet and the line; the loft, whose hatch comes untied
when the line has been crossed; dinner through the skylight in three steps;
the tom, who is proud, patrols his roof, can be stared down or brought the
sandwich, and is remembered either way; his place in the sun; the water
tank, and the hoarding towards the hills. Six finds: the trumpet, the
sunbather's towel, the aerial, the chimney, the loft's roof, and how far
down it is. **Left out
for now:** the grey cat and her kittens, the crows, the weathervane, the
easel, and the cat coming away from the chimney a different colour. The
duvet lands on a balcony and not on anybody. A cat can fall off a roof, and is put back
where it last had its feet under it: walking and creeping it stops at an
edge, but run flat out at one, or jumped at with nowhere to land, an edge
with no wall on it is gone over.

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
- **Chains (across the whole level, against a clock):** each kitchen opens
  its back door at its own time and wants its own trick: one cook only
  comes out if the bins go over, one only feeds a cat that is sitting
  politely, one never comes out at all and the window has to do. The
  warden's line is the longest chain so far: make a noise that takes the
  warden away from the van, take the thing from the open door, carry it
  through the gaps in the torch's beat, and have it on the tram before the
  tram leaves. Miss the tram and the next one is two minutes away, which is
  a long time to hide with something heavy in your mouth.
- **The choice:** which of the warden's things goes for a ride. The keys,
  and in the pound the office door will not lock. The torch, and the pound's
  corridors are dark enough to walk down the middle of. The net, and nobody
  in the pound's yard can do more than shout. The cat can only carry one.
- **Off the page:** a couple are having a first date at a window table, and
  a wet cat can sit on the sill outside and look at their food. The
  station's doors open for anything that walks up to them, and the guard
  gets up to look every time. A photo booth takes four pictures of whatever
  is on the stool (the strip is on the end card). There is a piano in the
  concourse for anyone to play. A taxi driver is asleep with his elbow near
  the horn. A man with an umbrella is waiting for the tram and would like to
  be left alone. And the lamp post with the poster on it is a perfectly good
  place to sit, directly underneath, looking the other way.
- **Who lives here:** the alleys belong to the bin cats, a dozen strays with
  an order among them and a one-eyed queen at the top of it. The second
  restaurant is theirs. A cat that walks in and eats is set on by all of
  them. A cat that sits at the edge, waits, and blinks when she looks is
  let in last, and eats last, and after that has a dozen pairs of eyes that
  yowl when the warden's torch turns into the alley. She can be faced down
  too, by a cat with nerve to spare, and then the colony scatters and the
  warden has an easy night. The tram stop is one black cat's patch, and he
  is the one who cannot be stared out: he comes from behind, without a
  sound, and the only answers are to be above him or not to be there. A
  yard dog on a chain guards the third kitchen, and the chain is a known
  length. A heron stands in the station fountain as still as a lamp post
  and takes any fish carried past it. Moths go round the lamps for the cat
  to jump at. The rats here do not run.
- **The way out:** the hidden last line is **Have a sit in that box.** It is
  an excellent cardboard box, in a dry doorway, exactly the right size. It is
  the warden's. The card afterwards: "It was exactly the right size. That
  ought to have been a clue."

**What of this is built** (`src/world/night.ts`,
`src/game/scenes/night.ts`, the `night` list in `src/game/lists-city.ts`):
a street with a tram line, a row of three restaurants and the alley behind
them. The warden walks a beat with a torch that is a real cone of light,
comes to look at any loud noise (a bin going over, the taxi's horn), and
nets a cat that waits to be netted, which puts it back at the start with
nothing lost. Three dinners: one for tipping the bins, one for sitting
politely by the cook, one off a window sill along a ledge over a chained
dog. The tram goes from one end of the street to the other and back, and a
cat on it goes too, sat down if it likes. The choice is which of the keys,
the torch and the net is in the cat's mouth when the tram gets to the end
of the line; the warden then has no torch, or no net. The tom is
remembered: beaten, he has had the first dinner; fed, he is sat in the
passage and the first chase is called off. Four finds: the window sill, the
taxi, the man with the umbrella, the lamp post. **Left out for now:** the
station, the photo booth and the piano; the bin cats and their queen; the
black cat at the tram stop; the heron, the moths and the rats; kitchens
that keep to a clock; the tom actually walking through the beam (the warden
only says that he did). The tram comes every half a minute and not every
two.

## Chapter 3: The big wild

*All three places are built. What each leaves out is said at the end of its section.*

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
- **Chains (made of other creatures):** nothing here can be done by the cat
  alone. The dog barks at whatever it can see, so what the dog is shown
  decides where the warden goes. The parrot repeats the last thing it
  heard, so a parrot carried to the radio answers a call nobody made. The
  rabbits go wherever there is a gap, so which doors are open decides which
  room fills up with rabbits. Every line has a loud answer and a quiet one.
  What went missing in the night shift is missing here too, and makes one
  of the routes easier.
- **The choice:** who gets out with the cat. The back door swings shut on
  its own, and a cat sitting in a doorway holds it for exactly one more:
  the dog, the parrot, or as many rabbits as fit. Whoever it is, is at the
  campsite in the morning. The dog has been adopted by a family and guards
  their breakfast with its life. The parrot is in a tree doing the warden's
  voice at the campers. The rabbits are in everything.
- **Off the page:** the warden's chair spins. The warden's radio has other
  stations, and the warden dances a little when they think no one is
  looking. There is an ink pad on the desk and a stack of forms, and a cat
  that walks over one and then the other has signed its own release (the
  end card says so). The photocopier copies whatever sits on it, and the
  warden pins the copies up. The laundry has a basket of towels straight
  from the dryer. The lost property box has a toy mouse in it.
- **Who lives here:** the pen next door holds a thin old cat with half an
  ear who has been in here three times and out of here twice. He does not
  explain anything. He lifts his own latch, slowly, where the cat can see,
  and then lets it drop again, because he gets fed here. Watching him is
  how the latch is learned. At the far end is a feral who has never been
  touched and goes for anything that moves, the warden included. Nobody
  wants that pen open, and it is the single most useful thing in the
  building if it is opened at the right moment and the cat is somewhere
  high. There is also a tortoise. It starts walking towards the yard the
  moment its pen is opened, and if every door on its way is left open it
  gets there as the level ends.
- **The way out:** the hidden last line is **Leave.** In the confusion of
  every pen being open at once, the back door of the yard is, briefly, not
  shut. Past the fence there are trees, and it is getting light.

**As built** (`src/world/pound.ts`, `src/game/scenes/pound.ts`): seven pens,
the office, the laundry, the back passage and the yard. What the night
shift took decides the way into the office: no keys and its door will not
lock, no torch and the back passage is dark and its door propped, no net
and the window onto the yard is open. A bolt is worked out by a paw laid on
it and pushed (the slow push), and a swat only rattles it. The big red
button on the filing cabinet opens every pen, sends the warden off and
unlocks the yard gate; the first animal let out follows the cat, and
sitting in the gateway holds the gate for it (`choices.pound`). The feral,
let out, goes for the warden, who sits in the van for a while. **Left out
for now:** vents; the store room; the radio's other stations and the
warden's dancing; the photocopier making copies to pin up (sitting on it is
a find); carrying the parrot to the radio. The parrot answers a meow near
its pen in the warden's voice instead.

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
- **Chains (with somebody working against them):** the fox wants what the
  cat wants and is quicker on the flat. Breakfast is the model: the cook
  has to be drawn off (the fox is good for that, if it is shown the cool
  box), the sausage has to be taken, and it has to get across the river
  before the fox is back, by a way that does not end in the water, because
  a wet cat cannot make the last jump. A plan that worked a moment ago
  stops working when the fox moves, and that is the new thing.
- **The choice:** the fox can be beaten for good, shut in the rubbish store
  with a latch the cat learned in the pound. Or the cat can leave it a
  share, once, on purpose, which no line asks for. A fox that has been fed
  stops stealing, shows where the stepping stones are, and is somewhere on
  the mountain in the next level, going up the same way. A fox that has
  been shut in is let out by a camper, and is not seen again.
- **Off the page:** somebody is asleep in a tent, and from inside a cat
  walking over the roof is four small dents coming closer. A woman is
  stretching on a mat at dawn; stretch beside her and she copies the cat. A
  man is fishing with a bucket beside him, and the bucket is not being
  watched. A birdwatcher has waited all morning for something rare, and
  writes "cat" in his book. An air bed has a slow way of going down. There
  is a map on a picnic table with a family leaning over it, and the right
  place to sit is where they are trying to go. Whoever came out of the
  pound with the cat is here as well, being a problem for someone.
- **Who lives here:** the fox is an adversary who can become a friend, and
  the badger is one who cannot. It comes to the rubbish store at dawn, it
  is not impressed by a puffed-up cat, and the only thing to do is know
  where it is. One family has brought their own cat, a large clean one in a
  harness on a long lead, who watches everything the cat does with her
  mouth slightly open. She is friendly, she knows which cool box the
  chicken is in, and her lead unclips. Ducks on the river have ducklings
  that will line up behind anything that walks slowly, which is a way to
  cross the campsite without anyone looking at the cat. A squirrel buries
  whatever is left lying about and digs it up somewhere worse. The hedgehog
  is the one thing in the game that a swat is a mistake on. The frogs are
  for pouncing.
- **The way out:** the trail goes up on the far bank. The hidden last line:
  **Keep going up.**

**As built** (`src/world/campsite.ts`, `src/game/scenes/campsite.ts`): the
river runs across the middle, crossed dry by two stepping stones, a log that
stops a jump short, or the closed footbridge with a hole in it. A cat that
goes in is put out on the shingle, soaked: slower, and with a short reach to
its jumps (`CatJump.reach`), until it has lain in the sun. Breakfast is two
sausages on the cook's table; the cook goes to the cool box every
twenty-odd seconds, and whoever came out of the pound is another way to get
them looking elsewhere (the dog begs, the parrot calls from the tree, the
rabbits get into the tent). The fox takes food carried along the ground
near it home to the rubbish hut; puffing up at it gets it back. Knocking
the stick from under the hut door while the fox is inside shuts it in;
putting food down in front of it feeds it, and it goes and sits by the
stepping stones (`choices.fox`). **Left out for now:** the badger, the
squirrel, the frogs, the camper's cat on a lead; the yoga mat; the air bed;
the fox stealing what is left lying about rather than only what is carried;
the shut fox being let out by a camper.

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
- **Chains (each line is a journey):** there are four lines where the
  market had eight, and each is longer than anything before it. "Get above
  the trees" is a route from shelter to shelter, timed to the bird's
  shadow, with a river to cross dry at the start because a wet cat is too
  slow for the open ground after it. No steps are written under these
  lines. By now the player does not need them, and the cat has stopped
  writing things down.
- **The choice:** what to carry. Anything small on the mountain can be
  picked up, and a cat has one mouth: a pine cone, a feather the big bird
  dropped, a hiker's glove, the red ribbon from a trail marker. Whatever
  the cat has when it sits down on the ranger's desk goes home in the truck
  with it. It is in the house in the finale, it can be made a link in the
  chain, and it is the last thing in the last picture. Carrying nothing is
  also an answer.
- **Off the page:** the cliff has an echo, and a meow comes back. Paw
  prints stay in the snow, and a thing rolled through snow gets bigger,
  which is worth knowing before the finale. The deer have never seen a cat
  and follow it in a line. Hikers have built a pile of stones at the
  viewpoint and rebuild it, patiently, every time. Somebody is taking a
  very wide photograph very slowly, and a cat that keeps up with the camera
  is in it five times. There is a book at the top for people to sign. If
  the fox was fed, it is here, and it goes first across the one bit of open
  ground where the bird is.
- **Who lives here:** the marmots are on the cat's side without meaning to
  be: they whistle when the big bird is up, and a player who has learned to
  listen never needs to look. Stalk a marmot and they stop whistling for a
  while, which is a bad trade. Goats stand on ledges no cat could find and
  so show where the ledges are, and they will not share one. And there is
  the lynx. It is the last other cat in the game and it is three times the
  size. It is seen first as a shape on a rock a long way off, and then
  closer, and it never comes when it is looked for. It cannot be stared
  down and does not need to be. If the cat holds still and blinks, it
  blinks back, and for one stretch of the trail it walks alongside. Under
  it the bird does not come. Then it turns off into the trees, because it
  lives here, and the cat goes on up, because it does not.
- **Being found:** the ranger station has a notice board, and on it, faded,
  is the poster. The cat gets up on the ranger's desk and sits on the
  paperwork, because that is what one does, and the ranger looks from the cat
  to the board and back.

**As built** (`src/world/high.ts`, `src/game/scenes/high.ts`): shelves going
north, each a jump up by way of a boulder: the trees and the stream, the
meadow (the bird's ground, with bushes to get under and the marmots'
burrows), the rocks with goats on ledges, the snow, and the lookout with
the ranger station, the cairn and the book. The bird (`src/cast/raptor.ts`)
comes over low every eleven seconds or so, after a warning the marmots
whistle; a cat its shadow finds in the open is put down at the last bush it
was under. The lynx comes down to the meadow once the cat is on it, blinks
back at a cat that blinks, and walks with it until the cat goes up the
rocks; the bird stays off while it does. A fed fox goes first across the
meadow, and the bird stays off for that too. Sitting on the ranger's
paperwork is being found, with whatever is in the cat's mouth
(`choices.keepsake`). **Left out for now:** the waterfall; paw prints in the
snow, and snow that makes a rolled thing bigger; the very wide photograph;
the hikers rebuilding the cairn; the goats refusing to share a ledge; the
ranger's truck.

**After:** the ranger drives the cat home. It sleeps the whole way in the
back of the truck, on a blanket, which is how all this started. There is one
level left.

## The finale: Everything

*Built in the house alone; see "As built" at the end of this section.*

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
- **What came home with the cat.** The thing carried down the mountain is
  on the hall floor where the ranger put it, and can be built into the
  chain like anything else. The other choices show in small ways and change
  no rules: a postcard on the fridge from the market if the market liked
  the cat, a ginger shape on the garden wall that might be anybody. When
  the chain goes, every cat the player made friends with is sitting along
  that wall to watch, and the robin from the garden is on the shed, a good
  deal further away than last time.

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

**As built** (`src/world/home.ts`, `src/game/scenes/home.ts`,
`src/game/lists-home.ts`): the house of chapter 1 as it was, with the
person asleep on the sofa, the robot vacuum going round the sitting room
and the dining end, the cat food on top of the fridge, the cat's blanket in
its bed, and on the floor whatever came down the mountain
(`choices.keepsake`). There are three ways from the mug to the food on the
fridge, and any one of them will do: **along the shelves** (the book on
the window seat, the lamp, the vase on the dining table, the fruit bowl),
**down the cat tree** (the vase on the bookcase, and the yarn put on top
of the tree), and **through the study** (the desk lamp and the mug on the
desk). The list has a line for each way with its links as steps, and the
keepsake put in the bed. A thing pushed to within a paw of an edge
teeters there and stays (only a hard knock sends it over), and is
poised; dotted lines run from the mug along each way as far as it is
ready, bright where the next link is too. Until one way is joined all
the way to the food, the mug will not go either: swatted, it teeters on
the coffee table. The person gets
up for water every fifty seconds and puts one poised thing back; a crash
wakes them, and they put back two. The vacuum bumps what is on the floor
and goes the other way when swatted. One swat at the mug, with anything
a way joined, and the camera follows the chain down every way in turn,
each as far as it was got ready, the rest of it left standing; the yarn
rolls off the tree and across the room to the kitchen picking up what is
on the floor, the vacuum too if it is in the way; the food tips into the bowl, the blanket slides into the sun with
the keepsake on it if it was in the bed, and the person gets up and
laughs. Then the last line: a nap in the sun, on the blanket. Finds: the
vacuum turned, the vacuum rolled up, the person woken, five things in the
ball. **Left out for now:** the garden and the street joined on, so the
chain stays indoors; the fridge, the tablecloth, the books stood on end,
the washing line, the bins and the car; the cats on the wall and the
robin; the person picking the cat up; the counting card at the end. The
links are fixed, not found: the player chooses which to make ready, not
what they are, and which way, or how many of them.

## One new thing at a time

Each level adds one idea to what the player already has, and nothing is
taught by a wall of text.

| Level | The new thing |
| --- | --- |
| The cat gym | The cat itself, one move at a time |
| The house | The person: being seen, told off, lifted, liked |
| The garden | Routes upward, stalking a bird, going somewhere new |
| The street | A bigger space, strangers who will not be won over, and a way round each |
| The market | Crowds of strangers who each behave differently |
| The rooftops | Real height, and a rival who is beaten by nerve |
| The night shift | Being looked for: light, shadow, and the creep |
| The pound | Getting out: latches, other animals, distractions |
| The campsite | Water, and something that steals from the thief |
| The high country | One real threat, and a list that is nearly empty |
| Everything | Leaving things poised, and one chain made of all the rest |

## What would have to be built for chapters 2 and 3

In rough order of how much each one unlocks. **The first five are built**, in
`src/cast/` (strangers, other cats and the standoff, flocks, a dog, a gull,
a warden), `src/game/tasks.ts` (steps, lines that are rewritten, finds for
the back of the page), `src/game/record.ts` (what was chosen and who was
met, kept in the basket) and `src/game/scenes/` (what happens between the
cast and the cat in one place). Chapter 2 uses all of them but the cat that cannot be faced down, which is
tested on its own and waits for chapter 3.

1. **More than one kind of person.** Everything the person does now assumes
   one household. Strangers need a lighter version: a beat to walk, a thing
   they guard, and one or two reactions each.
2. **Other animals.** The fly and the garden bird are the only creatures
   besides the cat today, and the bird is the right start: it already reads
   how the cat is moving. The rest are that idea with more in it: a want, a
   fear, and a memory. **Other cats come first**, because the cat's own
   body and movement can be reused for them with another coat and build,
   and the standoff (with puffing up and the slow blink) is the one new
   piece of play the later chapters most depend on. Flocks are the second
   thing, and the cheapest way to make a place feel alive.
3. **Being seen as a rule of the level.** The torch beam in the night shift
   and the bird's shadow in the high country are the same idea: a moving
   region where the cat must not be.
4. **Bigger places.** The street is about the largest single place the
   current way of building levels is comfortable with. The rooftops and the
   trail want to be longer than that, and probably built as a chain of
   smaller places.
5. **Water**, and a wet cat.
6. **Things that open:** latches, tent zips, cage doors.
7. **Lines with steps.** The list can already run in order with a hint for
   each step (the gym does). What is missing is steps that belong to one
   line, appear under it, and can be met in more than one way.
8. **Remembering.** Today only "which level was reached" is kept between
   levels. Choices need a small record that is carried forward and read by
   the next place when it is built.
9. **People with a habit:** a routine, one thing they mind, and a reaction
   that changes the third time. This is the lighter stranger from item 1
   with a counter in it, and it is most of what makes a level feel alive.
10. **The back of the page**: things that are noticed and written down
    without having been listed.
11. **Checkpoints and saves**, as set out above. Paths that lock make these
    necessary and not just kind.

Items 7 and 10 could be tried in chapter 1 as it stands. The house already
has the person, who is the richest "person with a habit" the game will ever
have, and a first handful of off-the-page things there (walking on the
laptop, sitting on the newspaper, the box the cat tree came in) would prove
the idea before any new place is made.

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

- How many ways through should a locked level have? Two is twice the
  building and three is three times. Two, with the third as a smaller
  difference, is the suggestion.
- How long should a chapter 2 level be? The house takes about twenty minutes
  the first time. The garden and the street are shorter, on purpose.
