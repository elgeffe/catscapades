import { LEVEL_ORDER, type LevelId } from "../world/levels";

/**
 * The story, as far as the game tells it: what is said before each place
 * and after it. The cat never says anything. All of it is in the second
 * person and none of it is in a hurry. The whole of the plan, with the
 * chapters that are not built yet, is in docs/STORY.md.
 */

export interface StoryCard {
  /** Where in the story this is, for the small print over the title. */
  readonly chapter: string;
  readonly title: string;
  /** What comes before it: a paragraph to a line. */
  readonly intro: readonly string[];
  /** What the button that starts it says. */
  readonly start: string;
  readonly outro: { readonly title: string; readonly text: readonly string[] };
  /** What to say while it is being got ready: three things, in order. */
  readonly loading: readonly [string, string, string];
}

export const STORY: Readonly<Record<LevelId, StoryCard>> = {
  tutorial: {
    chapter: "Before breakfast",
    title: "The cat gym",
    intro: [
      "You are thirteen, which is a respectable age, and you have spent most of it asleep on the same four cushions. It came to you in the night that there are a number of things you have never got round to.",
      "Your person once spent a whole weekend turning the spare room into a gym for you. You have only ever slept in the box it came in. Nobody else is up yet. Before the list, find out what still works.",
    ],
    start: "Get up",
    outro: {
      title: "Everything still works",
      text: [
        "A little stiff coming down off the top shelf, perhaps, but it is all there, and some of it goes further than you remembered.",
        "Down the hall an alarm clock is about to go off. Time to start on the list.",
      ],
    },
    loading: ["Drawing the curtains", "Putting out the mats", "Letting everybody else sleep"],
  },
  flat: {
    chapter: "Chapter 1 · Close to home",
    title: "The house",
    intro: [
      "The list starts with what has been within reach all along: the top of the fridge, the alarm clock, the fish.",
      "Your person works from home these days and would like a quiet one. They are not on the list. They are, however, in the way.",
    ],
    start: "Start the day",
    outro: {
      title: "A good day's work",
      text: [
        "Everything indoors that needed doing has been done, and there was a nap in the sun to finish. Your person will be finding things for weeks.",
        "They have also decided that tomorrow they will work in the garden, where it is peaceful.",
      ],
    },
    loading: ["Waking the human", "Furnishing the house", "Opening the curtains"],
  },
  garden: {
    chapter: "Chapter 1 · Close to home",
    title: "The garden",
    intro: [
      "Your person has carried the laptop outside for some peace and quiet, and left the back door open behind them. You have looked at this garden through glass for thirteen years.",
      "There is a shed roof, an apple tree, a row of pots on a wall and a small bearded man in the flower bed who has had it coming. There is also a gate down the side of the house, and you have never been through it.",
    ],
    start: "Go outside",
    outro: {
      title: "Out",
      text: [
        "The gate was shut. The fence was not. Past it there is a drive, a wall, a street, and a great deal that is not yours yet.",
        "Behind you somebody is asking the garden in general where the sausages went.",
      ],
    },
    loading: ["Finding the human a sun hat", "Mowing the lawn", "Leaving the back door open"],
  },
  street: {
    chapter: "Chapter 1 · Close to home",
    title: "The street",
    intro: [
      "The front of the house, late in the afternoon. The garage is open, the bins are out, and there is a playground over the road with a dog tied up at the gap into it. Next door are moving out, and have stopped for lunch. Your person thinks you are asleep on the sofa.",
      "Next door a removal van has its doors open and a great many blankets inside. That is for afterwards. The street comes first.",
    ],
    start: "Go and look",
    outro: {
      title: "To be continued",
      text: [
        "They were very good blankets. You did not hear the doors shut, or the engine, or anything else for some hours.",
        "When you wake the van has stopped, and nothing outside it smells of home.",
      ],
    },
    loading: ["Putting the bins out", "Sweeping the pavement", "Parking the van"],
  },
  market: {
    chapter: "Chapter 2 · The big city",
    title: "The market",
    intro: [
      "The doors are open. Outside there are cobbles, and stalls going up, and more people than you have met in thirteen years, none of whom is yours.",
      "It smells of fish and oranges and several hundred pigeons. Home is not in any direction you can smell. First things first: find out where this is. Then breakfast.",
    ],
    start: "Get out of the van",
    outro: {
      title: "Up",
      text: [
        "From the top of the fire escape there are roofs, and more roofs, and chimneys, all the way to a line of hills that you have seen before, very small, from the bedroom window.",
        "That way, then. Over the top of everything.",
      ],
    },
    loading: ["Putting up the stalls", "Counting the oranges", "Annoying the pigeons"],
  },
  rooftops: {
    chapter: "Chapter 2 · The big city",
    title: "The rooftops",
    intro: [
      "It is the afternoon, and the city is underneath you, where it belongs. Up here there are chimney pots, somebody's washing, a man who cannot play the trumpet, and a great deal of nothing between one roof and the next.",
      "There is also a smell of another cat, a large one, on everything. Home is not in sight. The hills are. Start with the nearest roof.",
    ],
    start: "Look over the edge",
    outro: {
      title: "Down",
      text: [
        "From the end of the plank there is nothing higher, and nothing between you and the hills but an evening's worth of city. Nothing about the hills is home. You have simply decided.",
        "It is getting dark, and you have not eaten since the sandwich, or since not having the sandwich.",
      ],
    },
    loading: ["Hanging out the washing", "Warming the roof", "Waking the tom"],
  },
  night: {
    chapter: "Chapter 2 · The big city",
    title: "The night shift",
    intro: [
      "It has rained, and stopped. The street is full of lights that are also in the puddles, and the kitchens along the back of it have started throwing things out.",
      "There is somebody about with a torch whose job, as far as you can make out, is cats. You do not have a job. You have a list. Dinner first: three courses, three kitchens.",
    ],
    start: "Come down off the drainpipe",
    outro: {
      title: "To be continued",
      text: [
        "It was an excellent box. It was dry, it was in a doorway, and it was exactly the right size.",
        "That ought to have been a clue.",
      ],
    },
    loading: ["Filling the puddles", "Lighting the lamps", "Winding up the tram"],
  },
  pound: {
    chapter: "Chapter 3 · The big wild",
    title: "The pound",
    intro: [
      "The box had a lid, and the lid had a van round it, and the van had a building at the end of the drive. You are in a pen. It has a blanket in it, which is something, and a bolt on the door, which is something else.",
      "Everybody else here is in a pen too. The old cat next door has been in three times and out twice, and does not explain anything. Watch him.",
    ],
    start: "Look at the bolt",
    outro: {
      title: "Out",
      text: [
        "The gate swung to behind you, and the noise of everybody being let out at once went on without you on the other side of it.",
        "Past the fence there are trees, a great many of them, and it is getting light. Home is somewhere the other side of all of it.",
      ],
    },
    loading: ["Locking the pens", "Feeding the parrot", "Putting the kettle on"],
  },
  campsite: {
    chapter: "Chapter 3 · The big wild",
    title: "The campsite",
    intro: [
      "The trees ran out at a river, and on this side of the river people are asleep in bags, or nearly, and one of them is cooking sausages. You have not eaten since the night before last, if the night shift counts, which it does not.",
      "Something with a long red tail is watching the sausages as well. It has seen you. It does not seem worried.",
    ],
    start: "Smell the sausages",
    outro: {
      title: "Up",
      text: [
        "The trail goes up between the trees on the far bank, and keeps going up, and nobody on it is cooking anything.",
        "You are fairly sure that home is over the top. You are not sure of anything else, and you are dry, mostly.",
      ],
    },
    loading: ["Filling the river", "Pitching the tents", "Lighting the stove"],
  },
  high: {
    chapter: "Chapter 3 · The big wild",
    title: "The high country",
    intro: [
      "Up, and up, out of the trees. Up here the air is thin and cold and smells of nothing at all, and the sky is so big that something is going round in it, slowly, a long way up, and looking down.",
      "You have stopped writing things down, mostly. There are only a few things left to do, and they are all the same thing.",
    ],
    start: "Look up",
    outro: {
      title: "Found",
      text: [
        "The ranger drove you home in the back of the truck, on a blanket, and you slept the whole way, which is how all this started.",
        "The house has not changed at all. There is one thing left on the list.",
      ],
    },
    loading: ["Piling up the snow", "Teaching the marmots to whistle", "Waking the lynx"],
  },
  home: {
    chapter: "The finale",
    title: "Everything",
    intro: [
      "Home. The person cried, and fed you twice, and fell asleep on the sofa with the posters still in their lap. While you were away they put everything breakable up high and pushed it well back, and bought a robot vacuum, for the company.",
      "The house has not changed at all. You have been to the city and up a mountain, and there is one thing left on the list, which is all of it, at once.",
    ],
    start: "Look at the mug",
    outro: {
      title: "The end",
      text: [
        "They laughed until they had to sit down again, in the middle of what used to be a house, and then they picked you up, and you let them.",
        "The list is not finished. It was never going to be. But you know that now, and you have stopped minding.",
      ],
    },
    loading: ["Pushing things back from the edge", "Charging the vacuum", "Finding the sun"],
  },
};

/** The place that comes after `level`, or null after the last that there is. */
export function nextLevel(level: LevelId): LevelId | null {
  return LEVEL_ORDER[LEVEL_ORDER.indexOf(level) + 1] ?? null;
}
