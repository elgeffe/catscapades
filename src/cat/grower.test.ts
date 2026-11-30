import { describe, expect, it } from "vitest";
import { DEFAULT_BUILD, type CatBuild } from "./anatomy";
import { CatModel } from "./cat-model";
import { CatGrower, type HideWorker } from "./grower";
import { growHideToOrder, type HideReply, type HideRequest } from "./hide";

/**
 * Regrowing the cat behind the game's back: what is asked of the other
 * thread and in what order, with a stand-in for the thread that does each
 * job when it is told to and not before.
 */

const FINE = 0.011;
const ROUGH = 0.018;

class Thread implements HideWorker {
  readonly waiting: HideRequest[] = [];
  stopped = false;
  private onReply: ((reply: HideReply) => void) | null = null;
  private onError: (() => void) | null = null;

  post(request: HideRequest): void {
    this.waiting.push(request);
  }

  listen(onReply: (reply: HideReply) => void, onError: () => void): void {
    this.onReply = onReply;
    this.onError = onError;
  }

  stop(): void {
    this.stopped = true;
  }

  /** Does the job that has waited longest, and sends the hide back. */
  finish(): void {
    const request = this.waiting.shift();
    if (!request) throw new Error("the thread has nothing to do");
    this.onReply?.({ id: request.id, hide: growHideToOrder(request.order) });
  }

  fall(): void {
    this.onError?.();
  }
}

function setUp(coat = "tabby"): { model: CatModel; grower: CatGrower; threads: Thread[]; grown: { count: number } } {
  const model = new CatModel({ coat, cell: FINE, shells: 4 });
  const threads: Thread[] = [];
  const grower = new CatGrower(model, () => {
    const thread = new Thread();
    threads.push(thread);
    return thread;
  }, ROUGH);
  const grown = { count: 0 };
  grower.onGrown = () => (grown.count += 1);
  return { model, grower, threads, grown };
}

const build = (chonk: number): CatBuild => ({ ...DEFAULT_BUILD, chonk });

function sameSkin(got: CatModel, want: CatModel): void {
  expect(got.body.vertexCount).toBe(want.body.vertexCount);
  expect(Array.from(got.body.positions)).toEqual(Array.from(want.body.positions));
  expect(Array.from(got.body.colors)).toEqual(Array.from(want.body.colors));
}

describe("CatGrower", () => {
  it("gives a cat of another build a rough hide first, and then the proper one", () => {
    const { model, grower, threads, grown } = setUp();
    grower.want(build(0.9), FINE);
    // Nothing has changed yet, and nothing is held up: the order is with the thread.
    expect(model.anatomy.build.chonk).toBe(DEFAULT_BUILD.chonk);
    expect(grower.busy).toBe(true);
    const thread = threads[0] as Thread;
    expect(thread.waiting.map((request) => request.order.cell)).toEqual([ROUGH]);

    thread.finish();
    expect(grown.count).toBe(1);
    expect(model.anatomy.build.chonk).toBe(0.9);
    expect(model.cell).toBe(ROUGH);
    expect(thread.waiting.map((request) => request.order.cell)).toEqual([FINE]);

    thread.finish();
    expect(grown.count).toBe(2);
    expect(grower.busy).toBe(false);
    expect(threads.length).toBe(1);
    sameSkin(model, new CatModel({ build: build(0.9), cell: FINE, shells: 4 }));
  });

  it("follows a slider: waits for the rough hide that is coming, then goes for what was asked for last", () => {
    const { model, grower, threads } = setUp();
    const thread = (): Thread => threads[threads.length - 1] as Thread;
    grower.want(build(0.5), FINE);
    grower.want(build(0.6), FINE);
    grower.want(build(0.7), FINE);
    expect(threads.length).toBe(1);
    expect(thread().waiting.length).toBe(1);
    thread().finish();
    // The cat is seen to move, though to where the slider was a moment ago.
    expect(model.anatomy.build.chonk).toBe(0.5);
    expect(thread().waiting.map((request) => [request.order.build.chonk, request.order.cell])).toEqual([[0.7, ROUGH]]);
    thread().finish();
    expect(model.anatomy.build.chonk).toBe(0.7);
    thread().finish();
    expect(model.cell).toBe(FINE);
    expect(grower.busy).toBe(false);
  });

  it("gives up a proper hide for a cat that is no longer wanted", () => {
    const { model, grower, threads } = setUp();
    grower.want(build(0.8), FINE);
    (threads[0] as Thread).finish();
    expect((threads[0] as Thread).waiting[0]?.order.cell).toBe(FINE);
    // The slider moves again while the proper hide for 0.8 is being grown.
    grower.want(build(0.2), FINE);
    expect((threads[0] as Thread).stopped).toBe(true);
    expect(threads.length).toBe(2);
    const second = threads[1] as Thread;
    expect(second.waiting.map((request) => [request.order.build.chonk, request.order.cell])).toEqual([[0.2, ROUGH]]);
    second.finish();
    second.finish();
    expect(model.anatomy.build.chonk).toBe(0.2);
    expect(model.cell).toBe(FINE);
    // Asking again for what is already on its way, or already there, starts nothing.
    grower.want(build(0.2), FINE);
    expect(grower.busy).toBe(false);
    expect(threads.length).toBe(2);
  });

  it("only makes the skin finer when it is the picture that has changed, and not the cat", () => {
    const { model, grower, threads } = setUp();
    grower.want(build(DEFAULT_BUILD.chonk), 0.009);
    const thread = threads[0] as Thread;
    expect(thread.waiting.map((request) => request.order.cell)).toEqual([0.009]);
    thread.finish();
    expect(model.cell).toBe(0.009);
    expect(grower.busy).toBe(false);
  });

  it("paints over a coat that went out of fashion while the hide was on its way", () => {
    const { model, grower, threads } = setUp("tabby");
    grower.want(build(0.9), ROUGH);
    model.setCoat("ginger");
    (threads[0] as Thread).finish();
    expect(model.coat.style.id).toBe("ginger");
    sameSkin(model, new CatModel({ build: build(0.9), coat: "ginger", cell: ROUGH, shells: 4 }));
  });

  it("grows the hide on the spot where there are no threads to be had", () => {
    const model = new CatModel({ cell: FINE, shells: 4 });
    const grower = new CatGrower(model, null, ROUGH);
    let grown = 0;
    grower.onGrown = () => (grown += 1);
    grower.want(build(0.9), FINE);
    expect(grown).toBe(1);
    expect(grower.busy).toBe(false);
    sameSkin(model, new CatModel({ build: build(0.9), cell: FINE, shells: 4 }));
  });

  it("takes to growing them on the spot if the thread falls over", () => {
    const { model, grower, threads, grown } = setUp();
    grower.want(build(0.9), FINE);
    (threads[0] as Thread).fall();
    expect(grown.count).toBe(1);
    expect(model.anatomy.build.chonk).toBe(0.9);
    expect(model.cell).toBe(FINE);
    grower.want(build(0.1), FINE);
    expect(threads.length).toBe(1);
    expect(model.anatomy.build.chonk).toBe(0.1);
  });
});
