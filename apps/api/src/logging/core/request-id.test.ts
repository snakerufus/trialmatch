import { describe, expect, it } from "vitest";
import { chooseRequestId } from "./request-id.js";

const generate = () => "generated";

describe("chooseRequestId", () => {
  it.each(["abc-1", "A.b_c-9", "x", "x".repeat(128)])("keeps the valid id '%s'", (incoming) => {
    expect(chooseRequestId(incoming, generate)).toBe(incoming);
  });

  it.each([
    { name: "a missing id", incoming: undefined },
    { name: "an empty id", incoming: "" },
    { name: "an id of 129 characters", incoming: "x".repeat(129) },
    { name: "an id with a space", incoming: "bad id" },
    { name: "an id with a forbidden character", incoming: "bad!" },
    { name: "an id with a trailing newline", incoming: "abc-1\n" },
    { name: "a list of ids", incoming: ["abc-1"] },
  ])("replaces $name", ({ incoming }) => {
    expect(chooseRequestId(incoming, generate)).toBe("generated");
  });

  it("does not generate an id when the incoming one is valid", () => {
    const failIfCalled = () => {
      throw new Error("generator called");
    };
    expect(chooseRequestId("abc-1", failIfCalled)).toBe("abc-1");
  });
});
