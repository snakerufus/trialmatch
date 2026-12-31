import { describe, expect, it } from "vitest";
import { fullJitterDelayMs } from "./backoff.js";

const backoff = { baseMs: 500, capMs: 8000 };

describe("Backoff test", () => {
  it.each<{ randomness: number; result: number; attemptIndex: number }>([
    { randomness: 0, result: 0, attemptIndex: 0 },
    { randomness: 0.5, result: 250, attemptIndex: 0 },
    { randomness: 0.99, result: 495, attemptIndex: 0 },
    { randomness: 0, result: 0, attemptIndex: 1 },
    { randomness: 0.5, result: 500, attemptIndex: 1 },
    { randomness: 0.99, result: 990, attemptIndex: 1 },
  ])(
    "waits $result ms at index $attemptIndex with random $randomness",
    ({ randomness, result, attemptIndex }) => {
      expect(fullJitterDelayMs(attemptIndex, backoff, () => randomness)).toBe(result);
    },
  );

  it.each<{ randomness: number; attemptIndex: number }>([
    { randomness: 0.999, attemptIndex: 4 },
    { randomness: 0.999, attemptIndex: 5 },
  ])("stops at the cap at index $attemptIndex", ({ randomness, attemptIndex }) => {
    expect(fullJitterDelayMs(attemptIndex, backoff, () => randomness)).toBe(backoff.capMs * 0.999);
  });
});
