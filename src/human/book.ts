import * as THREE from "three";

/**
 * What the person reads: a paperback, held open. It is made here, like
 * everything else, of a cover, two blocks of pages and the lines of print on
 * them. It is built about the middle of the gutter between its pages, with
 * x to the reader's right, y up the page and z out of the page towards
 * whoever is reading it, so that whoever holds it can say where it is by
 * where its pages meet.
 */

/** How wide a page is, how tall, and how thick each half of the book is with it open in the middle, metres. */
export const PAGE_WIDTH = 0.122;
export const PAGE_HEIGHT = 0.19;
export const HALF_THICK = 0.011;
/** How far each half is from lying flat, radians: nobody holds a paperback open all the way. */
export const OPEN_ANGLE = 0.36;
const COVER_THICK = 0.0018;
const COVER_OVER = 0.003;
const LINES = 12;
const COLOURS = { cover: 0x8a2d3b, pages: 0xf1ead8, print: 0x7b7166 } as const;

const point = new THREE.Vector3();
const colour = new THREE.Color();

/** The book, as one mesh with its colours in its corners. */
export function buildBook(): THREE.Mesh {
  const positions: number[] = [];
  const colours: number[] = [];
  const cos = Math.cos(OPEN_ANGLE);
  const sin = Math.sin(OPEN_ANGLE);

  /**
   * A box in one half of the book: `u` across the page from the gutter, y up
   * it, and `w` out of the page. `side` is 1 for the page on the reader's
   * right and -1 for the one on their left, which is the same thing the
   * other way round; 0 is for what belongs to neither and is given as it lies.
   */
  const box = (u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, tint: number, side: -1 | 0 | 1): void => {
    const corner = (u: number, y: number, w: number): void => {
      if (side === 0) point.set(u, y, w);
      else point.set((u * cos - w * sin) * side, y, u * sin + w * cos);
      positions.push(point.x, point.y, point.z);
      colours.push(colour.r, colour.g, colour.b);
    };
    colour.setHex(tint, THREE.SRGBColorSpace);
    // Each face as two triangles, wound to face out; the left page is a reflection, so there they go round the other way.
    const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): void => {
      const order = side === -1 ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
      for (const [u, y, w] of order) corner(u, y, w);
    };
    quad([u0, y0, w1], [u1, y0, w1], [u1, y1, w1], [u0, y1, w1]);
    quad([u1, y0, w0], [u0, y0, w0], [u0, y1, w0], [u1, y1, w0]);
    quad([u1, y0, w1], [u1, y0, w0], [u1, y1, w0], [u1, y1, w1]);
    quad([u0, y0, w0], [u0, y0, w1], [u0, y1, w1], [u0, y1, w0]);
    quad([u0, y1, w1], [u1, y1, w1], [u1, y1, w0], [u0, y1, w0]);
    quad([u0, y0, w0], [u1, y0, w0], [u1, y0, w1], [u0, y0, w1]);
  };

  const half = PAGE_HEIGHT / 2;
  for (const side of [1, -1] as const) {
    box(0, PAGE_WIDTH + COVER_OVER, -half - COVER_OVER, half + COVER_OVER, -HALF_THICK - COVER_THICK, -HALF_THICK, COLOURS.cover, side);
    box(0.0015, PAGE_WIDTH, -half, half, -HALF_THICK, 0, COLOURS.pages, side);
    // Print: lines of it, the first of a paragraph set in and the last one short.
    const pitch = (PAGE_HEIGHT - 0.036) / (LINES - 1);
    for (let line = 0; line < LINES; line += 1) {
      const y = half - 0.018 - line * pitch;
      const starts = line % 5 === 0 ? 0.024 : 0.014;
      const ends = line % 5 === 4 || line === LINES - 1 ? PAGE_WIDTH * (side === 1 ? 0.55 : 0.7) : PAGE_WIDTH - 0.012;
      box(starts, ends, y - 0.0019, y + 0.0019, 0, 0.0004, COLOURS.print, side);
    }
  }
  // The spine, across the back of the gutter where the two halves of the cover do not meet.
  const gap = HALF_THICK * sin + 0.0035;
  box(-gap, gap, -half - COVER_OVER, half + COVER_OVER, -HALF_THICK * cos - COVER_THICK - 0.0012, -HALF_THICK * cos + 0.001, COLOURS.cover, 0);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }));
  mesh.castShadow = true;
  mesh.name = "book";
  return mesh;
}
