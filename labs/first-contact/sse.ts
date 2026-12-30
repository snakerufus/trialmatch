export type SseEvent = { event?: string; data: string };

/** Yields the lines of a UTF-8 stream, without their \n or \r\n, wherever the chunks are cut. */
export async function* readLines(stream: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) yield withoutCarriageReturn(line);
  }
  rest += decoder.decode();
  if (rest !== "") yield withoutCarriageReturn(rest);
}

/** Yields the events of a server-sent event stream. An event not closed by an empty line is dropped. */
export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncIterable<SseEvent> {
  let event: string | undefined;
  let data: string[] = [];
  for await (const line of readLines(stream)) {
    if (line === "") {
      if (data.length > 0) {
        yield { ...(event !== undefined && { event }), data: data.join("\n") };
      }
      event = undefined;
      data = [];
      continue;
    }
    const { name, value } = parseField(line);
    if (name === "event") event = value;
    if (name === "data") data.push(value);
  }
}

/** A comment line starts with a colon, so its field name is empty and the caller ignores it. */
function parseField(line: string): { name: string; value: string } {
  const colon = line.indexOf(":");
  if (colon === -1) return { name: line, value: "" };
  const value = line.slice(colon + 1);
  return { name: line.slice(0, colon), value: value.startsWith(" ") ? value.slice(1) : value };
}

function withoutCarriageReturn(line: string): string {
  return line.endsWith("\r") ? line.slice(0, -1) : line;
}
