// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { afterEach, describe, expect, it, vi } from "vitest";
import { CART_WRITE_TIMEOUT_MS, cart_write_signal, in_cart_write_order } from "./cart-write-queue";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("in_cart_write_order", () => {
  afterEach(() => vi.restoreAllMocks());

  it("runs the writes one at a time, in the order they were asked for", async () => {
    const log: string[] = [];
    let finish_first: () => void = () => undefined;
    const first = in_cart_write_order(async () => {
      log.push("first start");
      await new Promise<void>((resolve) => (finish_first = resolve));
      log.push("first end");
    });
    const second = in_cart_write_order(async () => void log.push("second"));
    await flush();
    expect(log).toEqual(["first start"]);

    finish_first();
    await Promise.all([first, second]);
    expect(log).toEqual(["first start", "first end", "second"]);
  });

  it("a rejected write does not block the queue, and its caller still sees the error", async () => {
    const failed = in_cart_write_order(async () => {
      throw new Error("boom");
    });
    const next = in_cart_write_order(async () => "ran");

    await expect(failed).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ran");
  });

  it("a held write whose request is aborted by its timeout ends, and the next write runs", async () => {
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      expect(ms).toBe(CART_WRITE_TIMEOUT_MS);
      return timeout.signal;
    });
    // A request that answers only when aborted, as the fetch engine does: an error tuple, never a throw.
    const stuck_request = (signal: AbortSignal) =>
      new Promise<[Error | undefined]>((resolve) => signal.addEventListener("abort", () => resolve([new Error("aborted")])));
    const stuck = in_cart_write_order(async () => {
      const [error] = await stuck_request(cart_write_signal());
      if (error) throw error;
    });
    const next = in_cart_write_order(async () => "ran");
    await flush();

    timeout.abort();

    await expect(stuck).rejects.toThrow("aborted");
    await expect(next).resolves.toBe("ran");
  });
});
