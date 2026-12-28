import { describe, expect, it } from "vitest";
import { toReadiness } from "./readiness.js";

describe("toReadiness", () => {
  it("is ok when the database is up", () => {
    expect(toReadiness(true)).toEqual({ status: "ok", checks: { database: "up" } });
  });

  it("is unavailable and names the database when it is down", () => {
    expect(toReadiness(false)).toEqual({ status: "unavailable", checks: { database: "down" } });
  });
});
