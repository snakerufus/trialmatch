# first-contact

## What it is

This lab sends the same prompt to Anthropic, OpenAI and Ollama with plain `fetch`, no SDK. For each call it measures tokens, cost, time to the first visible text and total time. It is a throwaway experiment.

## Before you start

Run every command in this file from the root of the repository.

1. Install the dependencies: `pnpm install`.
2. Set `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the `.env` file at the root. Both are optional: a provider without a key is skipped.
3. Start Ollama and download the model named in the `ollama` entry of `models.json`: `ollama pull <model>`. Without Ollama, that provider is skipped.

Live calls to Anthropic and OpenAI cost money. The prices that the lab uses are in `prices.json`.

## Check without live calls

```
pnpm --filter first-contact test
pnpm typecheck
pnpm lint
pnpm format:check
```

All four must pass. Then check the skipped case:

```
ANTHROPIC_API_KEY= OPENAI_API_KEY= pnpm --filter first-contact start --provider openai
```

Expect a header and one row with status `skipped`. The empty values win over the ones in `.env`, so no call is made.

## Check with live calls

1. Use a wrong OpenAI key. Expect one row, `failed 401 invalid_api_key`, and no part of the key in the output.

   ```
   OPENAI_API_KEY=wrong pnpm --filter first-contact start --provider openai
   ```

2. Call all providers. Expect three rows with status `ok` and the stop reasons `end_turn`, `completed` and `stop`.

   ```
   pnpm --filter first-contact start
   ```

   The first Ollama call also loads the model, so it is much slower than the next ones.

3. Repeat the call. Expect three rows, then a summary line: minimum, median and maximum of both times, how many texts are distinct, and how many parse as JSON.

   ```
   pnpm --filter first-contact start --provider ollama --runs 3
   ```

4. Ask for JSON. The summary line says how many of the three texts parse as JSON as they are. It can be fewer than three, because a model may add other text around the JSON. This shows whether asking for JSON in the prompt is enough to get an answer that code can read.

   ```
   pnpm --filter first-contact start --provider ollama --runs 3 --prompt fixtures/json.txt
   ```

5. Lower the effort. Compare the reasoning column with step 3: fewer tokens are expected, not guaranteed.

   ```
   pnpm --filter first-contact start --provider ollama --runs 3 --effort low
   ```

6. Open `labs/first-contact/results/runs.jsonl`. Expect one line for each successful call, with its text. The file is not in git.

## Options

| Option | Meaning | Default |
| --- | --- | --- |
| `--provider <name>` | `anthropic`, `openai` or `ollama` | all |
| `--prompt <file>` | Prompt file, relative to `labs/first-contact` | `fixtures/prompt.txt` |
| `--runs <n>` | Calls per provider, one after the other | 1 |
| `--effort <level>` | Reasoning effort. The levels differ by provider and are not checked | not sent |

## Reading the output

| Status | What to do |
| --- | --- |
| `ok` | Nothing. A `-` under ttft means no visible text: look at the stop reason. |
| `skipped` | Set the key in `.env`, start Ollama, or check the network. |
| `failed <HTTP status> <code>` | Look up the code in the provider's documentation. Ollama sends no code: `failed 404` usually means that the model is not downloaded. |
| `failed 200 <code>` | The error came after the answer had started. Run it again. `stream_error` means that the provider gave no code, `empty_response` that the answer had no body. |
| `failed timeout` | The call took more than 3 minutes. Run it again, or try a lower `--effort`. |
| `failed connection_lost` | Check the network and run it again. |
| `failed incomplete_stream` | The answer ended without its token counts or stop reason. Run it again. |
| `failed unknown_model` | Add the model to `prices.json`, as `provider:model`. |
| `failed unexpected_error` | Probably a bug, or an answer in an unknown format. Debug from `main.ts`. |

The exit code is 0 even when calls fail. It is 1 only for a wrong option, or for a file that cannot be read or written.

The reasoning count of Ollama is an estimate: Ollama does not report it, so the lab counts the lines of the stream that carry reasoning.
