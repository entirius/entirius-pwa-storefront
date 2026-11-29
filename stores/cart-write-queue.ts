// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The backend keeps the later of two writes to one cart, and writes sent side by side may arrive in either order.
// Everything on this device that changes the cart's identity or lines (the sync of the local cart, the merge at
// login) runs through this queue, one at a time in the order it was asked for, so a write never starts while an
// earlier one is in flight and never works from what an earlier one has since replaced.
// A write must not wait for another write of the queue (it would wait for itself).
let tail: Promise<unknown> = Promise.resolve();

export function in_cart_write_order<T>(write: () => Promise<T>): Promise<T> {
  const result = tail.then(write);
  tail = result.catch(() => undefined);
  return result;
}
