import { describe, expect, it } from "vitest";
import { pLimit } from "../src/utils/throttle.js";

describe("pLimit concurrency throttling", () => {
  it("enforces max concurrent operations", async () => {
    const limit = pLimit(2);
    let running = 0;
    let maxRunning = 0;

    const task = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      return true;
    };

    const results = await Promise.all([
      limit(task),
      limit(task),
      limit(task),
      limit(task),
      limit(task),
    ]);

    expect(results).toHaveLength(5);
    expect(maxRunning).toBeLessThanOrEqual(2);
  });
});
