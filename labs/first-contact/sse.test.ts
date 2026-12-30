import { describe, expect, it } from "vitest";
import { parseSse, type SseEvent } from "./sse.ts";

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function collect(events: AsyncIterable<SseEvent>): Promise<SseEvent[]> {
  const collected: SseEvent[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

const cases: { name: string; input: string; expected: SseEvent[] }[] = [
  {
    name: "two events in one chunk",
    input: "event: a\ndata: 1\n\nevent: b\ndata: 2\n\n",
    expected: [
      { event: "a", data: "1" },
      { event: "b", data: "2" },
    ],
  },
  {
    name: "multi-line data",
    input: "data: first\ndata: second\n\n",
    expected: [{ data: "first\nsecond" }],
  },
  {
    name: "a comment line",
    input: ": keep-alive\n\ndata: 1\n: inside an event\n\n",
    expected: [{ data: "1" }],
  },
  {
    name: "\\r\\n line ends",
    input: "event: a\r\ndata: 1\r\n\r\ndata: 2\r\n\r\n",
    expected: [{ event: "a", data: "1" }, { data: "2" }],
  },
  {
    name: "no space after the colon",
    input: "event:a\ndata:1\n\n",
    expected: [{ event: "a", data: "1" }],
  },
  {
    name: "a last event without its closing empty line, which is dropped",
    input: "data: 1\n\ndata: 2\n",
    expected: [{ data: "1" }],
  },
  {
    name: "non-ASCII text",
    input: "data: β-hydroxybutyrate ≥1.5 😀\n\n",
    expected: [{ data: "β-hydroxybutyrate ≥1.5 😀" }],
  },
];

describe("parseSse", () => {
  it.each(cases)("$name, split at every position", async ({ input, expected }) => {
    const bytes = new TextEncoder().encode(input);
    for (let split = 0; split <= bytes.length; split++) {
      const stream = streamOf(bytes.slice(0, split), bytes.slice(split));
      const events = await collect(parseSse(stream));
      expect(events, `split at byte ${split}`).toEqual(expected);
    }
  });
});
