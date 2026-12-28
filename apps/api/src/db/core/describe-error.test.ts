import { describe, expect, it } from "vitest";
import { describeError } from "./describe-error.js";

describe("describeError", () => {
  it.each([
    {
      name: "keeps the code of an AggregateError with an empty message",
      cause: Object.assign(new AggregateError([]), { code: "ECONNREFUSED" }),
      expected: { name: "AggregateError", code: "ECONNREFUSED", message: "" },
    },
    {
      name: "keeps the numeric code of a timeout",
      cause: new DOMException("too slow", "TimeoutError"),
      expected: { name: "TimeoutError", code: 23, message: "too slow" },
    },
    {
      name: "has a null code when the error has none",
      cause: new Error("boom"),
      expected: { name: "Error", code: null, message: "boom" },
    },
    {
      name: "drops every other property",
      cause: Object.assign(new Error("boom"), { input: "postgresql://app:example@localhost" }),
      expected: { name: "Error", code: null, message: "boom" },
    },
    {
      name: "does not repeat a thrown value that is not an error",
      cause: "postgresql://app:example@localhost",
      expected: {
        name: "UnknownError",
        code: null,
        message: "A value that is not an Error was thrown",
      },
    },
  ])("$name", ({ cause, expected }) => {
    expect(describeError(cause)).toEqual(expected);
  });
});
