export type Readiness =
  | { readonly status: "ok"; readonly checks: { readonly database: "up" } }
  | { readonly status: "unavailable"; readonly checks: { readonly database: "down" } };

export function toReadiness(databaseIsUp: boolean): Readiness {
  return databaseIsUp
    ? { status: "ok", checks: { database: "up" } }
    : { status: "unavailable", checks: { database: "down" } };
}
