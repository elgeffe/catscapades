import { growHideToOrder, hideBuffers, type HideReply, type HideRequest } from "./hide";

/**
 * The thread that grows hides. An order comes in and the hide goes back,
 * one at a time and in the order they were asked for; `CatGrower` is at the
 * other end, and decides what is worth asking for.
 */

/** As much of a worker's own scope as this needs. */
interface Scope {
  onmessage: ((event: MessageEvent<HideRequest>) => void) | null;
  postMessage(message: HideReply, transfer: Transferable[]): void;
}

const scope = self as unknown as Scope;

scope.onmessage = (event) => {
  const { id, order } = event.data;
  const hide = growHideToOrder(order);
  scope.postMessage({ id, hide }, hideBuffers(hide) as Transferable[]);
};
