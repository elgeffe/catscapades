import type { CritterKind } from "../cast/critter";
import { badgerCoat, deerCoat, foxCoat, frogSkin, goatCoat, hedgehogCoat, lynxCoat, plainCoat, rabbitCoat, tortoiseSkin, type TwoTone } from "./coats";
import type { BeastPlan, Coat, Joint, LegPlan, Station } from "./plan";

/**
 * The animals, each as a page of measurements. They were set down from side
 * views of real ones: a fox is mostly leg and brush, a badger is a wedge with
 * its legs at the corners, a deer's neck is as long as its foreleg.
 */

const fox = (): BeastPlan => ({
  name: "fox",
  cell: 0.0072,
  headCell: 0.0036,
  shells: 16,
  hair: { body: 0.021, neck: 0.027, face: 0.009, leg: 0.006, tail: 0.045, ruff: 0.021 },
  trunk: [[0.285, -0.19, 0.04, 0.05], [0.292, -0.13, 0.054, 0.064], [0.288, -0.04, 0.048, 0.055], [0.276, 0.06, 0.055, 0.074], [0.276, 0.14, 0.052, 0.074], [0.283, 0.18, 0.036, 0.052]],
  neck: [[0.302, 0.14, 0.042, 0.056], [0.355, 0.21, 0.036, 0.044], [0.398, 0.255, 0.031, 0.036]],
  skull: { at: [0.415, 0.285], size: [0.043, 0.037, 0.052] },
  muzzle: [[0.408, 0.31, 0.031, 0.027], [0.399, 0.345, 0.0195, 0.0175], [0.395, 0.378, 0.0135, 0.0125]],
  jaw: [[0.389, 0.3, 0.022, 0.011], [0.384, 0.358, 0.011, 0.007]],
  cheek: { at: [0.033, 0.397, 0.277], size: [0.024, 0.026, 0.026] },
  eye: { at: [0.0265, 0.42, 0.32], look: [0.62, 0.08, 0.78], size: 0.0085, iris: 0xc98a2a, pupil: "slit", lid: 0.3 },
  nose: { at: [0.398, 0.388], size: 0.009, colour: 0x17120f },
  ear: { at: [0.028, 0.438, 0.272], up: [0.26, 0.96, -0.06], facing: [0.42, 0, 0.9], length: 0.078, width: 0.056, round: 0.1, inside: 0xe6d9c6, outside: 0x2a1c14, fur: 0.005 },
  tail: [[0.298, -0.2, 0.016, 0.016], [0.265, -0.275, 0.02, 0.02], [0.2, -0.36, 0.026, 0.026], [0.155, -0.46, 0.025, 0.025], [0.145, -0.55, 0.01, 0.01]],
  front: { x: 0.036, out: 0.033, joints: [[0.272, 0.15], [0.205, 0.098], [0.072, 0.125], [0.016, 0.137]], thick: [0.029, 0.0195, 0.0115, 0.0115], foot: "paw", size: [0.0145, 0.0115, 0.022] },
  hind: { x: 0.038, out: 0.036, joints: [[0.285, -0.125], [0.19, -0.075], [0.098, -0.18], [0.016, -0.152]], thick: [0.042, 0.024, 0.0115, 0.0115], foot: "paw", size: [0.014, 0.0115, 0.022] },
  coat: foxCoat(0.42),
  motion: { gait: "walk", rest: "sit", graze: 0.55, tailUp: 0.25, wag: 0.1 },
});

/** A dog of a middling sort, `scale` times the size of one that comes up to a knee. */
function dogPlan(name: string, scale: number, coat: (eyes: number) => Coat, terrier: boolean): BeastPlan {
  const m = (value: number): number => value * scale;
  const row = (stations: readonly Station[]): Station[] => stations.map(([y, z, w, h]) => [m(y), m(z), m(w), m(h)]);
  const joints = (list: LegPlan["joints"]): LegPlan["joints"] => list.map(([y, z]) => [m(y), m(z)] as Joint) as unknown as LegPlan["joints"];
  const four = (list: LegPlan["thick"]): LegPlan["thick"] => list.map(m) as unknown as LegPlan["thick"];
  return {
    name,
    cell: 0.0105 * scale,
    headCell: 0.0052 * scale,
    shells: 14,
    hair: terrier
      ? { body: 0.013, neck: 0.015, face: 0.0075, leg: 0.007, tail: 0.013, beard: 0.016 }
      : { body: 0.024, neck: 0.03, face: 0.008, leg: 0.009, tail: 0.045 },
    strand: terrier ? 1.3 : 1.4,
    lean: terrier ? 0.5 : 0.72,
    trunk: row([[0.4, -0.24, 0.058, 0.07], [0.406, -0.17, 0.08, 0.094], [0.398, -0.05, 0.075, 0.085], [0.378, 0.09, 0.088, 0.116], [0.378, 0.19, 0.078, 0.112], [0.39, 0.24, 0.05, 0.076]]),
    neck: row([[0.43, 0.19, 0.064, 0.084], [0.5, 0.275, 0.053, 0.064], [0.56, 0.33, 0.048, 0.056]]),
    skull: { at: [m(0.59), m(0.37)], size: [m(0.062), m(0.054), m(0.07)] },
    muzzle: row(terrier
      ? [[0.573, 0.41, 0.045, 0.037], [0.561, 0.455, 0.036, 0.031], [0.556, 0.492, 0.03, 0.028]]
      : [[0.573, 0.41, 0.044, 0.036], [0.561, 0.455, 0.033, 0.029], [0.557, 0.492, 0.028, 0.0255]]),
    jaw: row([[0.545, 0.4, 0.034, 0.018], [0.534, 0.468, 0.022, 0.013]]),
    cheek: { at: [m(0.04), m(0.568), m(0.375)], size: [m(0.03), m(0.034), m(0.04)] },
    beard: terrier ? row([[0.54, 0.46, 0.026, 0.016], [0.526, 0.49, 0.02, 0.012]]) : undefined,
    eye: { at: [m(0.036), m(0.6), m(0.419)], look: [0.52, 0.1, 0.85], size: m(0.0125), iris: 0x5a3416, pupil: "round", lid: 0.24 },
    nose: { at: [m(0.565), m(terrier ? 0.515 : 0.512)], size: m(0.0155), colour: 0x14100e },
    ear: terrier
      ? { at: [m(0.042), m(0.632), m(0.35)], up: [0.3, 0.92, 0.1], facing: [0.35, 0.1, 0.9], length: m(0.105), width: m(0.075), round: 0.25, fold: 2.3, inside: 0xc99a86, outside: 0x7a4a2c, fur: 0.004 }
      : { at: [m(0.05), m(0.622), m(0.345)], up: [0.75, 0.62, 0.05], facing: [0.35, -0.3, 0.88], length: m(0.12), width: m(0.085), round: 0.45, fold: 2.0, inside: 0xb98a76, outside: 0x4a2c1a, fur: 0.01 },
    tail: terrier
      ? row([[0.44, -0.265, 0.022, 0.022], [0.5, -0.3, 0.018, 0.018], [0.57, -0.32, 0.013, 0.013], [0.62, -0.32, 0.007, 0.007]])
      : row([[0.42, -0.26, 0.022, 0.022], [0.38, -0.34, 0.02, 0.02], [0.35, -0.43, 0.018, 0.018], [0.36, -0.53, 0.013, 0.013], [0.395, -0.59, 0.007, 0.007]]),
    front: { x: m(0.06), out: m(0.056), joints: joints([[0.375, 0.205], [0.285, 0.14], [0.105, 0.175], [0.026, 0.19]]), thick: four([0.05, 0.031, 0.02, 0.019]), foot: "paw", size: [m(0.026), m(0.02), m(0.036)] },
    hind: { x: m(0.062), out: m(0.06), joints: joints([[0.395, -0.165], [0.27, -0.095], [0.135, -0.24], [0.026, -0.205]]), thick: four([0.066, 0.036, 0.018, 0.019]), foot: "paw", size: [m(0.025), m(0.02), m(0.036)] },
    coat: coat(m(0.6)),
    motion: { gait: "walk", rest: "sit", graze: 0.35, tailUp: terrier ? 0.1 : 0.7, wag: 0.55 },
  };
}

const rabbit = (tint: number): BeastPlan => ({
  name: "rabbit",
  cell: 0.0052,
  headCell: 0.003,
  shells: 15,
  hair: { body: 0.013, neck: 0.013, face: 0.006, leg: 0.006, tail: 0.016 },
  trunk: [[0.07, -0.095, 0.04, 0.044], [0.088, -0.052, 0.054, 0.064], [0.093, 0, 0.05, 0.062], [0.091, 0.042, 0.042, 0.053], [0.094, 0.066, 0.032, 0.041]],
  neck: [[0.106, 0.045, 0.033, 0.037], [0.142, 0.074, 0.027, 0.029]],
  skull: { at: [0.153, 0.094], size: [0.025, 0.0275, 0.034] },
  muzzle: [[0.148, 0.11, 0.02, 0.0205], [0.141, 0.131, 0.0145, 0.0145]],
  jaw: [[0.131, 0.104, 0.014, 0.008], [0.13, 0.125, 0.009, 0.006]],
  cheek: { at: [0.012, 0.14, 0.115], size: [0.013, 0.013, 0.017] },
  eye: { at: [0.0205, 0.16, 0.105], look: [0.93, 0.12, 0.35], size: 0.0078, iris: 0x4a2c18, pupil: "round", lid: 0.18 },
  nose: { at: [0.145, 0.1435], size: 0.0042, colour: 0xc08a80 },
  ear: { at: [0.0105, 0.176, 0.078], up: [0.2, 0.92, -0.34], facing: [0.75, 0.1, 0.66], length: 0.088, width: 0.03, round: 0.75, inside: 0xd9a596, outside: tint, fur: 0.0035 },
  tail: [[0.082, -0.128, 0.012, 0.012], [0.096, -0.14, 0.01, 0.01]],
  front: { x: 0.02, out: 0.018, joints: [[0.078, 0.052], [0.05, 0.028], [0.02, 0.05], [0.007, 0.057]], thick: [0.019, 0.013, 0.008, 0.008], foot: "paw", size: [0.0085, 0.0065, 0.0135] },
  hind: { x: 0.036, out: 0.036, joints: [[0.08, -0.058], [0.062, -0.002], [0.018, -0.078], [0.007, -0.022]], thick: [0.036, 0.017, 0.0095, 0.0095], foot: "flat", size: [0.0095, 0.0065, 0.018] },
  coat: rabbitCoat(tint),
  motion: { gait: "hop", rest: "stand", graze: 0.5 },
});

const badger = (): BeastPlan => ({
  name: "badger",
  cell: 0.0085,
  headCell: 0.0042,
  shells: 15,
  hair: { body: 0.034, neck: 0.022, face: 0.0085, leg: 0.009, tail: 0.04, ruff: 0.014 },
  strand: 1.8,
  lean: 0.78,
  trunk: [[0.17, -0.2, 0.062, 0.058], [0.182, -0.13, 0.095, 0.083], [0.178, 0, 0.105, 0.088], [0.168, 0.12, 0.088, 0.076], [0.168, 0.19, 0.06, 0.057]],
  neck: [[0.177, 0.14, 0.066, 0.062], [0.182, 0.215, 0.052, 0.049], [0.182, 0.265, 0.044, 0.042]],
  skull: { at: [0.185, 0.292], size: [0.046, 0.039, 0.058] },
  muzzle: [[0.177, 0.328, 0.033, 0.028], [0.168, 0.368, 0.0235, 0.021], [0.164, 0.396, 0.0185, 0.0165]],
  jaw: [[0.154, 0.318, 0.026, 0.013], [0.149, 0.378, 0.016, 0.009]],
  cheek: { at: [0.032, 0.172, 0.288], size: [0.019, 0.025, 0.036] },
  eye: { at: [0.0265, 0.19, 0.336], look: [0.7, 0.2, 0.68], size: 0.0072, iris: 0x2a1a10, pupil: "round", lid: 0.2 },
  nose: { at: [0.168, 0.411], size: 0.0125, colour: 0x17120f },
  ear: { at: [0.036, 0.212, 0.268], up: [0.55, 0.8, -0.2], facing: [0.5, 0, 0.86], length: 0.024, width: 0.03, round: 1, inside: 0x3a2f2a, outside: 0x17161a, tip: 0xf0ece2, fur: 0.004 },
  tail: [[0.185, -0.225, 0.02, 0.018], [0.165, -0.29, 0.017, 0.015], [0.145, -0.335, 0.007, 0.007]],
  front: { x: 0.07, out: 0.075, joints: [[0.155, 0.15], [0.105, 0.098], [0.042, 0.128], [0.015, 0.14]], thick: [0.042, 0.031, 0.021, 0.02], foot: "flat", size: [0.024, 0.0135, 0.03] },
  hind: { x: 0.068, out: 0.075, joints: [[0.16, -0.125], [0.1, -0.068], [0.045, -0.15], [0.014, -0.12]], thick: [0.05, 0.031, 0.02, 0.018], foot: "flat", size: [0.021, 0.0125, 0.03] },
  claws: { length: 0.018, colour: 0xcbb994 },
  coat: badgerCoat(0.187),
  motion: { gait: "plod", rest: "stand", graze: 0.35, wag: 0.05 },
});

const hedgehog = (): BeastPlan => ({
  name: "hedgehog",
  cell: 0.0042,
  headCell: 0.0024,
  shells: 12,
  hair: { body: 0.008, neck: 0.007, face: 0.0035, leg: 0.003, tail: 0.002 },
  trunk: [[0.047, -0.078, 0.03, 0.028], [0.057, -0.042, 0.052, 0.045], [0.06, 0.01, 0.057, 0.049], [0.053, 0.052, 0.042, 0.038]],
  neck: [[0.05, 0.045, 0.036, 0.034], [0.044, 0.078, 0.025, 0.024]],
  skull: { at: [0.043, 0.084], size: [0.022, 0.02, 0.026] },
  muzzle: [[0.04, 0.102, 0.013, 0.0125], [0.037, 0.12, 0.0075, 0.0072], [0.038, 0.133, 0.0045, 0.0045]],
  jaw: [[0.03, 0.1, 0.009, 0.005], [0.031, 0.119, 0.005, 0.003]],
  eye: { at: [0.0135, 0.049, 0.103], look: [0.7, 0.35, 0.62], size: 0.0042, iris: 0x120c08, pupil: "round", lid: 0.1 },
  nose: { at: [0.039, 0.1365], size: 0.0048, colour: 0x17120f },
  ear: { at: [0.0195, 0.056, 0.082], up: [0.6, 0.8, 0.05], facing: [0.5, 0, 0.86], length: 0.014, width: 0.016, round: 1, inside: 0x6b5140, outside: 0x8a6f52, fur: 0.0015 },
  tail: [[0.042, -0.1, 0.004, 0.004], [0.036, -0.112, 0.002, 0.002]],
  front: { x: 0.026, out: 0.028, joints: [[0.042, 0.042], [0.029, 0.026], [0.014, 0.038], [0.005, 0.044]], thick: [0.014, 0.0105, 0.007, 0.006], foot: "flat", size: [0.0075, 0.0045, 0.011] },
  hind: { x: 0.028, out: 0.03, joints: [[0.042, -0.045], [0.029, -0.028], [0.014, -0.05], [0.005, -0.038]], thick: [0.017, 0.011, 0.007, 0.006], foot: "flat", size: [0.0075, 0.0045, 0.012] },
  claws: { length: 0.004, colour: 0x8a7a60 },
  coat: hedgehogCoat(),
  extra: "spines",
  motion: { gait: "plod", rest: "stand", graze: 0.15 },
});

const frog = (tint: number): BeastPlan => ({
  name: "frog",
  cell: 0.0022,
  headCell: 0.0016,
  shells: 0,
  hair: { body: 0, neck: 0, face: 0, leg: 0, tail: 0 },
  rough: 0.32,
  trunk: [[0.021, -0.036, 0.016, 0.011], [0.026, -0.016, 0.0245, 0.017], [0.031, 0.01, 0.027, 0.02], [0.034, 0.032, 0.024, 0.016]],
  neck: [[0.034, 0.025, 0.024, 0.0165], [0.035, 0.04, 0.0235, 0.0145]],
  skull: { at: [0.0355, 0.043], size: [0.024, 0.0135, 0.021] },
  muzzle: [[0.034, 0.05, 0.021, 0.0105], [0.032, 0.063, 0.013, 0.0072]],
  jaw: [[0.026, 0.045, 0.02, 0.0065], [0.026, 0.06, 0.012, 0.004]],
  eye: { at: [0.0165, 0.0475, 0.044], look: [0.8, 0.35, 0.48], size: 0.0072, iris: 0xc9a13a, pupil: "bar", rim: 0x3a4a22, lid: 0.12 },
  tail: [[0.02, -0.038, 0.006, 0.005], [0.018, -0.043, 0.004, 0.003]],
  front: { x: 0.021, out: 0.03, joints: [[0.026, 0.03], [0.018, 0.018], [0.007, 0.034], [0.003, 0.038]], thick: [0.0075, 0.006, 0.0042, 0.0036], foot: "flat", size: [0.0085, 0.0022, 0.0085] },
  hind: { x: 0.018, out: 0.034, joints: [[0.024, -0.03], [0.02, 0.012], [0.008, -0.034], [0.003, 0.0]], thick: [0.014, 0.0095, 0.005, 0.0042], foot: "flat", size: [0.0125, 0.002, 0.016] },
  coat: frogSkin(tint),
  motion: { gait: "hop", rest: "stand", graze: 0 },
});

const marmot = (): BeastPlan => ({
  name: "marmot",
  cell: 0.0066,
  headCell: 0.0036,
  shells: 15,
  hair: { body: 0.021, neck: 0.018, face: 0.007, leg: 0.007, tail: 0.026 },
  trunk: [[0.09, -0.12, 0.05, 0.05], [0.105, -0.06, 0.077, 0.077], [0.111, 0.02, 0.071, 0.07], [0.115, 0.09, 0.052, 0.054], [0.12, 0.12, 0.038, 0.042]],
  neck: [[0.127, 0.085, 0.048, 0.048], [0.153, 0.13, 0.04, 0.041]],
  skull: { at: [0.168, 0.155], size: [0.038, 0.034, 0.044] },
  muzzle: [[0.162, 0.18, 0.0285, 0.0245], [0.155, 0.208, 0.0195, 0.0185]],
  jaw: [[0.144, 0.172, 0.022, 0.011], [0.14, 0.2, 0.013, 0.008]],
  cheek: { at: [0.022, 0.154, 0.175], size: [0.02, 0.02, 0.026] },
  eye: { at: [0.027, 0.178, 0.178], look: [0.82, 0.2, 0.54], size: 0.0068, iris: 0x1c120a, pupil: "round", lid: 0.2 },
  nose: { at: [0.16, 0.2245], size: 0.0078, colour: 0x17120f },
  ear: { at: [0.031, 0.188, 0.142], up: [0.65, 0.75, -0.1], facing: [0.45, 0, 0.9], length: 0.017, width: 0.022, round: 1, inside: 0x6b5140, outside: 0x7a5c3c, fur: 0.004 },
  tail: [[0.092, -0.15, 0.016, 0.014], [0.075, -0.21, 0.016, 0.013], [0.062, -0.27, 0.008, 0.007]],
  front: { x: 0.044, out: 0.046, joints: [[0.1, 0.09], [0.066, 0.056], [0.027, 0.083], [0.009, 0.093]], thick: [0.029, 0.021, 0.013, 0.012], foot: "flat", size: [0.014, 0.0085, 0.019] },
  hind: { x: 0.05, out: 0.053, joints: [[0.095, -0.058], [0.066, 0.0], [0.024, -0.075], [0.009, -0.04]], thick: [0.041, 0.024, 0.014, 0.012], foot: "flat", size: [0.0145, 0.0085, 0.023] },
  claws: { length: 0.008, colour: 0x2c2018 },
  coat: plainCoat({ back: 0x6b5238, side: 0x9a7a52, under: 0xc49a66 }, { legs: 0xa88455, tail: 0x2c2018, nose: 0xb9ad98, eyes: 0.178, low: 0.03 }),
  motion: { gait: "walk", rest: "stand", graze: 0.45, upright: true, wag: 0.1 },
});

const goat = (tint: number): BeastPlan => ({
  name: "goat",
  cell: 0.0145,
  headCell: 0.0066,
  shells: 15,
  hair: { body: 0.05, neck: 0.05, face: 0.01, leg: 0.012, tail: 0.04, beard: 0.05 },
  strand: 2.8,
  lean: 0.8,
  trunk: [[0.6, -0.28, 0.07, 0.078], [0.607, -0.19, 0.1, 0.11], [0.578, -0.04, 0.122, 0.138], [0.572, 0.11, 0.113, 0.145], [0.59, 0.2, 0.088, 0.125], [0.622, 0.265, 0.055, 0.082]],
  neck: [[0.64, 0.2, 0.06, 0.096], [0.73, 0.3, 0.043, 0.066], [0.82, 0.355, 0.038, 0.05]],
  skull: { at: [0.85, 0.385], size: [0.048, 0.05, 0.068] },
  muzzle: [[0.832, 0.435, 0.036, 0.038], [0.797, 0.49, 0.0275, 0.031], [0.772, 0.527, 0.0245, 0.0255]],
  jaw: [[0.795, 0.435, 0.024, 0.016], [0.757, 0.505, 0.017, 0.011]],
  eye: { at: [0.0425, 0.862, 0.42], look: [0.9, 0.14, 0.42], size: 0.0135, iris: 0xc9a045, pupil: "bar", lid: 0.24 },
  nose: { at: [0.777, 0.539], size: 0.0195, colour: 0x9a7566 },
  ear: { at: [0.045, 0.868, 0.36], up: [0.93, 0.05, -0.25], facing: [0.2, 0.1, 0.95], length: 0.115, width: 0.05, round: 0.45, fold: 0.5, inside: 0xd9b0a0, outside: tint, fur: 0.008 },
  beard: [[0.758, 0.475, 0.015, 0.012], [0.715, 0.472, 0.01, 0.009], [0.67, 0.46, 0.004, 0.004]],
  tail: [[0.655, -0.33, 0.018, 0.014], [0.68, -0.375, 0.016, 0.012], [0.69, -0.42, 0.008, 0.007]],
  front: { x: 0.068, out: 0.066, joints: [[0.585, 0.21], [0.46, 0.145], [0.24, 0.17], [0.075, 0.172]], thick: [0.062, 0.037, 0.026, 0.0195], foot: "hoof", size: [0.026, 0.036, 0.034] },
  hind: { x: 0.074, out: 0.07, joints: [[0.6, -0.19], [0.43, -0.095], [0.27, -0.26], [0.075, -0.23]], thick: [0.08, 0.043, 0.023, 0.0195], foot: "hoof", size: [0.025, 0.036, 0.034] },
  horns: { at: [0.021, 0.893, 0.372], length: 0.34, thick: 0.017, colour: 0x5a4c3c },
  coat: goatCoat(tint),
  motion: { gait: "walk", rest: "stand", graze: 2.0, tailUp: 0.3, wag: 0.25 },
});

const deer = (): BeastPlan => ({
  name: "deer",
  cell: 0.0165,
  headCell: 0.0072,
  shells: 11,
  hair: { body: 0.014, neck: 0.017, face: 0.007, leg: 0.006, tail: 0.03 },
  strand: 1.6,
  lean: 0.85,
  trunk: [[0.86, -0.31, 0.062, 0.072], [0.872, -0.22, 0.103, 0.118], [0.848, -0.05, 0.11, 0.124], [0.826, 0.12, 0.112, 0.152], [0.84, 0.23, 0.09, 0.136], [0.876, 0.295, 0.055, 0.086]],
  neck: [[0.9, 0.235, 0.056, 0.098], [1.02, 0.34, 0.042, 0.064], [1.15, 0.4, 0.036, 0.047]],
  skull: { at: [1.195, 0.425], size: [0.0445, 0.044, 0.064] },
  muzzle: [[1.18, 0.475, 0.0335, 0.0325], [1.151, 0.535, 0.022, 0.0245], [1.137, 0.578, 0.0195, 0.0205]],
  jaw: [[1.148, 0.475, 0.021, 0.013], [1.12, 0.558, 0.014, 0.009]],
  eye: { at: [0.0355, 1.207, 0.463], look: [0.88, 0.1, 0.46], size: 0.0135, iris: 0x2a180c, pupil: "bar", lid: 0.22 },
  nose: { at: [1.142, 0.588], size: 0.0175, colour: 0x14100e },
  ear: { at: [0.036, 1.224, 0.392], up: [0.78, 0.62, -0.12], facing: [0.35, -0.05, 0.93], length: 0.15, width: 0.07, round: 0.42, inside: 0xe6d6c4, outside: 0x8a5a36, fur: 0.007 },
  tail: [[0.905, -0.365, 0.02, 0.014], [0.86, -0.405, 0.018, 0.012], [0.79, -0.42, 0.007, 0.006]],
  front: { x: 0.06, out: 0.055, joints: [[0.845, 0.235], [0.7, 0.165], [0.37, 0.195], [0.1, 0.195]], thick: [0.068, 0.036, 0.0225, 0.0155], foot: "hoof", size: [0.021, 0.045, 0.033] },
  hind: { x: 0.066, out: 0.06, joints: [[0.865, -0.215], [0.66, -0.12], [0.43, -0.32], [0.1, -0.27]], thick: [0.098, 0.048, 0.0215, 0.0155], foot: "hoof", size: [0.0205, 0.045, 0.033] },
  coat: deerCoat(1.207),
  motion: { gait: "walk", rest: "stand", graze: 2.5, tailUp: 0.2, wag: 0.2 },
});

const lynx = (): BeastPlan => ({
  name: "lynx",
  cell: 0.0105,
  headCell: 0.0052,
  shells: 16,
  hair: { body: 0.024, neck: 0.03, face: 0.0095, leg: 0.012, tail: 0.022, ruff: 0.04 },
  strand: 1.5,
  trunk: [[0.465, -0.3, 0.062, 0.07], [0.478, -0.21, 0.09, 0.1], [0.452, -0.05, 0.086, 0.095], [0.438, 0.12, 0.094, 0.118], [0.442, 0.22, 0.08, 0.108], [0.462, 0.275, 0.052, 0.072]],
  neck: [[0.492, 0.22, 0.068, 0.084], [0.55, 0.3, 0.06, 0.068], [0.585, 0.345, 0.056, 0.06]],
  skull: { at: [0.604, 0.378], size: [0.069, 0.061, 0.074] },
  muzzle: [[0.584, 0.418, 0.044, 0.035], [0.576, 0.455, 0.034, 0.028]],
  jaw: [[0.556, 0.41, 0.034, 0.018], [0.552, 0.45, 0.022, 0.013]],
  cheek: { at: [0.05, 0.572, 0.372], size: [0.027, 0.034, 0.032] },
  eye: { at: [0.0325, 0.609, 0.437], look: [0.36, 0.06, 0.93], size: 0.0148, iris: 0xc9a24a, pupil: "round", lid: 0.3 },
  nose: { at: [0.588, 0.481], size: 0.0105, colour: 0xb07a68 },
  ear: { at: [0.045, 0.648, 0.36], up: [0.36, 0.93, -0.05], facing: [0.45, 0, 0.89], length: 0.085, width: 0.072, round: 0.12, inside: 0xe6d9c6, outside: 0x4a3a2c, tip: 0x17120f, fur: 0.008 },
  tail: [[0.505, -0.335, 0.024, 0.024], [0.49, -0.395, 0.022, 0.022], [0.465, -0.435, 0.013, 0.013]],
  front: { x: 0.066, out: 0.064, joints: [[0.445, 0.23], [0.325, 0.155], [0.115, 0.188], [0.03, 0.202]], thick: [0.054, 0.036, 0.027, 0.0265], foot: "paw", size: [0.036, 0.026, 0.044] },
  hind: { x: 0.068, out: 0.068, joints: [[0.47, -0.205], [0.31, -0.095], [0.165, -0.265], [0.03, -0.225]], thick: [0.082, 0.044, 0.024, 0.0245], foot: "paw", size: [0.034, 0.025, 0.045] },
  coat: lynxCoat(0.609),
  extra: "tufts",
  motion: { gait: "walk", rest: "lie", graze: 0.1, wag: 0.3 },
});

const tortoise = (): BeastPlan => ({
  name: "tortoise",
  cell: 0.0052,
  headCell: 0.0026,
  shells: 0,
  hair: { body: 0, neck: 0, face: 0, leg: 0, tail: 0 },
  rough: 0.72,
  trunk: [[0.052, -0.1, 0.055, 0.02], [0.05, 0, 0.082, 0.024], [0.056, 0.1, 0.05, 0.02]],
  neck: [[0.052, 0.07, 0.022, 0.02], [0.06, 0.135, 0.017, 0.017], [0.074, 0.168, 0.016, 0.016]],
  skull: { at: [0.079, 0.184], size: [0.0185, 0.0165, 0.0245] },
  muzzle: [[0.076, 0.195, 0.0145, 0.0115], [0.072, 0.209, 0.008, 0.0078]],
  jaw: [[0.067, 0.19, 0.0125, 0.006], [0.064, 0.204, 0.0065, 0.004]],
  eye: { at: [0.014, 0.0825, 0.196], look: [0.86, 0.15, 0.48], size: 0.0045, iris: 0x1c130a, pupil: "round", rim: 0x4b4630, lid: 0.3 },
  tail: [[0.045, -0.115, 0.008, 0.007], [0.032, -0.145, 0.003, 0.003]],
  front: { x: 0.068, out: 0.092, joints: [[0.052, 0.07], [0.042, 0.075], [0.024, 0.082], [0.01, 0.088]], thick: [0.019, 0.018, 0.0165, 0.0155], foot: "flat", size: [0.0155, 0.009, 0.0165] },
  hind: { x: 0.062, out: 0.075, joints: [[0.05, -0.07], [0.042, -0.072], [0.024, -0.08], [0.01, -0.084]], thick: [0.02, 0.019, 0.017, 0.016], foot: "flat", size: [0.0155, 0.009, 0.016] },
  claws: { length: 0.006, colour: 0x3a3428 },
  coat: tortoiseSkin(),
  extra: "shell",
  motion: { gait: "plod", rest: "stand", graze: 0.3 },
});

const BROWN: TwoTone = { back: 0x5a3a20, side: 0x9a6a3c, under: 0xd9b98a };

/** The animal of a kind, in the colour asked for where it comes in colours. Birds are not among them. */
export function beastPlan(kind: CritterKind, tint?: number): BeastPlan | null {
  switch (kind) {
    case "fox": return fox();
    case "dog": return dogPlan("dog", 0.92, (eyes) => plainCoat(BROWN, { white: 0xf0e8da, eyes, low: 0.09 }), false);
    case "rabbit": return rabbit(tint ?? 0x8a7a68);
    case "badger": return badger();
    case "hedgehog": return hedgehog();
    case "frog": return frog(tint ?? 0x5d8450);
    case "marmot": return marmot();
    case "goat": return goat(tint ?? 0xe9e2d2);
    case "deer": return deer();
    case "lynx": return lynx();
    case "tortoise": return tortoise();
    default: return null;
  }
}

/** The dog on the rope: a rough-haired terrier, white with brown patches unless told otherwise. */
export function terrierPlan(tint = 0xe9e2d2): BeastPlan {
  return dogPlan("terrier", 0.56, (eyes) => plainCoat({ back: tint, side: tint, under: 0xf0eade }, { patch: 0x7d4e2e, eyes, seed: 7 }), true);
}
