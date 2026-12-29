import { describe, expect, it } from "vitest";
import { andThen, err, fromPromise, map, mapErr, ok, type Result } from "./result.js";

const double = (n: number): number => n * 2;
const shout = (s: string): string => s.toUpperCase();
const half = (n: number): Result<number, string> => (n % 2 === 0 ? ok(n / 2) : err("odd"));

describe("ok and err", () => {
  it.each<{ name: string; actual: Result<number, string>; expected: unknown }>([
    { name: "ok wraps a value", actual: ok(1), expected: { ok: true, value: 1 } },
    { name: "err wraps an error", actual: err("boom"), expected: { ok: false, error: "boom" } },
  ])("$name", ({ actual, expected }) => {
    expect(actual).toEqual(expected);
  });
});

describe("map", () => {
  it.each<{ name: string; input: Result<number, string>; expected: Result<number, string> }>([
    { name: "transforms the value of ok", input: ok(2), expected: ok(4) },
    { name: "passes err through", input: err("boom"), expected: err("boom") },
  ])("$name", ({ input, expected }) => {
    expect(map(input, double)).toEqual(expected);
  });
});

describe("mapErr", () => {
  it.each<{ name: string; input: Result<number, string>; expected: Result<number, string> }>([
    { name: "transforms the error of err", input: err("boom"), expected: err("BOOM") },
    { name: "passes ok through", input: ok(2), expected: ok(2) },
  ])("$name", ({ input, expected }) => {
    expect(mapErr(input, shout)).toEqual(expected);
  });
});

describe("andThen", () => {
  it.each<{ name: string; input: Result<number, string>; expected: Result<number, string> }>([
    { name: "chains ok into ok", input: ok(4), expected: ok(2) },
    { name: "chains ok into err", input: ok(3), expected: err("odd") },
    { name: "short-circuits on err", input: err("boom"), expected: err("boom") },
  ])("$name", ({ input, expected }) => {
    expect(andThen(input, half)).toEqual(expected);
  });
});

describe("fromPromise", () => {
  const messageOf = (cause: unknown): string =>
    cause instanceof Error ? cause.message : "unknown";

  it.each<{ name: string; input: () => Promise<number>; expected: Result<number, string> }>([
    { name: "turns a resolved promise into ok", input: () => Promise.resolve(1), expected: ok(1) },
    {
      name: "turns a rejected promise into a mapped err",
      input: () => Promise.reject(new Error("boom")),
      expected: err("boom"),
    },
  ])("$name", async ({ input, expected }) => {
    expect(await fromPromise(input(), messageOf)).toEqual(expected);
  });
});
