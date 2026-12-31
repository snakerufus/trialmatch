import { err, ok, type Result } from "@trialmatch/result";
import type { ModelRef } from "./model-ref.js";

/** "none" means thinking off. */
export type Effort = "none" | "low" | "medium" | "high";
export type RouteEntry = { model: ModelRef; effort: Effort; timeoutMs: number };

/** For each task name, the models to try in order. */
export type Routes = Readonly<Record<string, readonly RouteEntry[]>>;

/** Looks only at the keys of routes: "toString" is inherited, so it is an unknown task. */
export function resolveRoute(
  routes: Routes,
  task: string,
): Result<readonly RouteEntry[], { kind: "unknown_task" }> {
  const route = Object.hasOwn(routes, task) ? routes[task] : undefined;
  return route === undefined ? err({ kind: "unknown_task" }) : ok(route);
}
