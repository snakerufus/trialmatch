export type Provider = "anthropic" | "openai" | "ollama";
export type ModelRef = `${Provider}:${string}`;

/** Splits at the first colon only: the name of an Ollama model can contain others. */
export function splitModelRef(ref: ModelRef): { provider: Provider; model: string } {
  const colon = ref.indexOf(":");
  return { provider: ref.slice(0, colon) as Provider, model: ref.slice(colon + 1) };
}
