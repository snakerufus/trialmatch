import { describe, expect, it } from "vitest";
import { resolveRoute, type RouteEntry, type Routes } from "./routes.js";

const first: RouteEntry = { model: "openai:gpt-6-luna", effort: "low", timeoutMs: 30_000 };
const second: RouteEntry = { model: "ollama:gpt-oss:20b", effort: "none", timeoutMs: 180_000 };

const routes: Routes = { extract: [first, second], empty: [] };

describe("resolveRoute", () => {
  it.each([
    { name: "the entries of a task in order", task: "extract", expected: [first, second] },
    { name: "an empty route as it is", task: "empty", expected: [] },
  ])("returns $name", ({ task, expected }) => {
    expect(resolveRoute(routes, task)).toEqual({ ok: true, value: expected });
  });

  it.each(["missing", "toString", "__proto__"])("does not know the task %s", (task) => {
    expect(resolveRoute(routes, task)).toEqual({ ok: false, error: { kind: "unknown_task" } });
  });
});
