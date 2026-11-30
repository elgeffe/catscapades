import type { CatBuild } from "./anatomy";
import type { CatModel } from "./cat-model";
import { growHideToOrder, sameBuild, type HideOrder, type HideReply, type HideRequest } from "./hide";

/**
 * Regrows a cat while the game goes on around it.
 *
 * A new hide takes a second or two to grow, which is far too long to stop
 * the picture for, so the growing is done on another thread and the cat
 * changes when the hide arrives. Asked for a different build, it has a rough
 * hide grown first, which takes a fraction of a second: the cat is seen to
 * change while a slider is still being dragged. The proper one follows.
 *
 * Only what was asked for last counts. A rough hide already on its way is
 * waited for, since it will be here in a moment and shows the cat changing;
 * a proper one for a cat that is no longer wanted is abandoned.
 */

/** The little of a worker thread that is used here, so that a test can stand in for one. */
export interface HideWorker {
  post(request: HideRequest): void;
  /** Who hears each hide come back, and who hears that the thread has failed. */
  listen(onReply: (reply: HideReply) => void, onError: () => void): void;
  stop(): void;
}

/** A real worker thread running `hide.worker.ts`, as a `HideWorker`. */
export function threadWorker(worker: Worker): HideWorker {
  return {
    post: (request) => worker.postMessage(request),
    listen: (onReply, onError) => {
      worker.onmessage = (event: MessageEvent<HideReply>) => onReply(event.data);
      worker.onerror = () => onError();
    },
    stop: () => worker.terminate(),
  };
}

/** How coarse a rough hide is, metres: a quarter of the vertices of a proper one, in about a sixth of the time. */
const ROUGH_CELL = 0.006;

export class CatGrower {
  /** Called each time the cat has just been given a new hide. */
  onGrown: (() => void) | null = null;

  private worker: HideWorker | null = null;
  /** The thread could not be started, or fell over: from then on hides are grown here. */
  private failed = false;
  private running: { readonly id: number; readonly order: HideOrder; readonly rough: boolean } | null = null;
  private wanted: { readonly build: CatBuild; readonly cell: number } | null = null;
  private serial = 0;

  /**
   * @param spawn starts a thread to grow hides on. Null where there are no threads to be had: hides are then
   *   grown on the spot, and the game waits for them.
   * @param roughCell how coarse the rough hide grown first for a new build is, metres
   */
  constructor(private readonly model: CatModel, private readonly spawn: (() => HideWorker) | null, private readonly roughCell = ROUGH_CELL) {}

  /** True while a hide is being grown. */
  get busy(): boolean {
    return this.running !== null;
  }

  /** Asks for the cat to be of this build, with its skin this dense. Returns at once; the cat changes when its hide is ready. */
  want(build: CatBuild, cell: number): void {
    this.wanted = { build, cell };
    const running = this.running;
    if (running && !running.rough && !(sameBuild(running.order.build, build) && running.order.cell === cell)) this.abandon();
    if (!this.running) this.next();
  }

  /** Stops whatever is being grown. The cat stays as it is. */
  dispose(): void {
    this.wanted = null;
    this.abandon();
  }

  private abandon(): void {
    this.worker?.stop();
    this.worker = null;
    this.running = null;
  }

  /** Orders whatever would bring the cat nearer to what is wanted, if anything would. */
  private next(): void {
    const wanted = this.wanted;
    if (!wanted) return;
    const model = this.model;
    const shaped = sameBuild(model.anatomy.build, wanted.build);
    if (shaped && model.cell === wanted.cell) {
      this.wanted = null;
      return;
    }
    const worker = this.thread();
    if (!worker) {
      // Nowhere to grow it but here, and everything waits while it grows: so the proper one, once.
      const order: HideOrder = { build: wanted.build, coat: model.coat.style, cell: wanted.cell, relax: model.relax };
      this.wanted = null;
      model.adopt(order.build, growHideToOrder(order), order.cell, order.coat);
      this.onGrown?.();
      return;
    }
    // A cat of the right shape only wants its skin at the right density. One of the wrong shape is given the right
    // shape roughly first, unless what is wanted is as rough as that anyway.
    const cell = shaped ? wanted.cell : Math.max(wanted.cell, this.roughCell);
    const order: HideOrder = { build: wanted.build, coat: model.coat.style, cell, relax: model.relax };
    this.serial += 1;
    this.running = { id: this.serial, order, rough: cell !== wanted.cell };
    worker.post({ id: this.serial, order });
  }

  private thread(): HideWorker | null {
    if (this.worker) return this.worker;
    if (!this.spawn || this.failed) return null;
    try {
      const worker = this.spawn();
      worker.listen((reply) => this.landed(reply), () => this.fell());
      this.worker = worker;
    } catch {
      this.failed = true;
    }
    return this.worker;
  }

  private landed(reply: HideReply): void {
    const running = this.running;
    if (!running || reply.id !== running.id) return;
    this.running = null;
    const { order } = running;
    this.model.adopt(order.build, reply.hide, order.cell, order.coat);
    this.onGrown?.();
    this.next();
  }

  private fell(): void {
    this.failed = true;
    this.abandon();
    this.next();
  }
}
