import type { PropKind } from "./prop-catalogue";

/** What to call things when talking to the player. */
const NAMES: Partial<Record<PropKind, string>> = {
  paperBall: "ball of paper",
  toyMouse: "toy mouse",
  pencilCup: "pencil pot",
  cerealBox: "cereal",
  shaker: "salt",
  succulent: "little plant",
  frame: "photo",
  yarn: "ball of wool",
  tin: "tin",
  box: "box",
  bigFish: "fish",
  flowerBucket: "bucket of flowers",
  bucket: "bucket of ice",
  scrap: "scraps",
  peg: "clothes peg",
};

export function propName(kind: PropKind): string {
  return NAMES[kind] ?? kind.replace(/([A-Z])/g, " $1").toLowerCase();
}
