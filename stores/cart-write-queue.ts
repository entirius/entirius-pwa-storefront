// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The backend keeps the later of two writes to one cart, and writes sent side by side may arrive in either order.
// Everything on this device that changes the cart's identity or lines (the sync of the local cart, the merge at
// login) runs through this queue, one at a time in the order it was asked for, so a write never starts while an
// earlier one is in flight and never works from what an earlier one has since replaced.
// A write must not wait for another write of the queue (it would wait for itself).
// The fetch engine has no timeout of its own, so a request stuck on a dropped connection would hold the queue (and the
// login waiting behind it) for good: every request of a queued write carries `cart_write_signal()`, which aborts it
// after CART_WRITE_TIMEOUT_MS. The engine answers an aborted request with an error, so the write ends like any
// failed one, leaves what it had not changed as it was, and the next write runs.
export const CART_WRITE_TIMEOUT_MS = 15_000;
export const cart_write_signal = () => AbortSignal.timeout(CART_WRITE_TIMEOUT_MS);

let tail: Promise<unknown> = Promise.resolve();

export function in_cart_write_order<T>(write: () => Promise<T>): Promise<T> {
  const result = tail.then(write);
  tail = result.catch(() => undefined);
  return result;
}
