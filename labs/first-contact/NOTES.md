# Notes

| | anthropic | openai | ollama |
| --- | --- | --- | --- |
| Model | claude-haiku-5-5 | gpt-6-luna | gpt-oss:20b |

Measured on 2026-12-30, prices verified the same day.

## 1. Latency

**Question:** how different are ttft and total time across providers, and how stable are they across five runs?

**Run:** `pnpm --filter first-contact start --runs 5`

| Provider | ok / runs | ttft min / median / max | Total min / median / max |
| --- | --- | --- | --- |
| anthropic | 5 / 5 | 604/810/1039 |1153/1308/1515 |
| openai | 5 / 5 | 264/273/857| 1068/1160/1707 |
| ollama | 5 / 5 | 3034/3882/7642|8015/8891/12573 |

One Ollama call made before the runs, to load the model, is not counted.

**Observations:**

- In these five runs OpenAI starts about 3x sooner than Anthropic (median ttft 273 vs 810 ms), but the total is close (1160 vs 1308 ms) and the ranges overlap.
- The size of the ttft gap changes between experiments. The median ttft of OpenAI was 305 ms in experiment 3, 425 ms in experiment 4 (a different prompt) and 422 ms in experiment 5 (low effort), while Anthropic stayed between 676 and 810 ms. OpenAI started first in every set where both ran, by about 1.6x to 3x.
- After the first text Anthropic is faster: 498 vs 880 ms to the end, median.
- For texts of similar length Anthropic counts about twice the tokens of OpenAI, which points to a different tokenizer. This does not explain the ttft gap.
- The slowest OpenAI ttft (857 ms) is its first call, the other four are between 264 and 315 ms. Connection setup is a possible cause, not verified.
- Ollama runs locally on a machine with 24 GB of RAM. Its ttft grows with the reasoning tokens (50 tokens: 3034 ms, 138 tokens: 7642 ms), while the time after the first text is always about 5 s.

**Answer:** OpenAI has the lowest ttft, but the two cloud providers are close on total time. Ollama is about 7x slower in total. OpenAI is usually fast, with occasional slow calls (experiment 3 had two in ten, 1112 and 1574 ms), Anthropic starts later but had no such slow calls (604 to 1039 ms), and Ollama is the least stable because the amount of reasoning changes at each call. Five runs show the large gaps, not which cloud provider is faster in total.

## 2. Tokens and cost

**Question:** how many tokens does the same prompt cost at each provider, and what is the ratio of input to output?

**Run:** none, same data as experiment 1.

| Provider | Input tokens | Output tokens, median | Input / output | Cost per call, median |
| --- | --- | --- | --- | --- |
| anthropic | 506 | 196 | 2.6 | $0.000149 |
| openai | 283 | 98 | 2.9 | $0.000077 |
| ollama | 344 | 172 | 2.0 | $0 |

**Observations:**

- The input count is identical in all five runs of a provider, the output changes: 186 to 245 for Anthropic, 96 to 100 for OpenAI, 158 to 245 for Ollama.
- The two cloud models have the same price per token, so the cost gap comes only from the number of tokens.
- Output is the smaller count but the larger cost, about two thirds of each cloud call, because an output token costs 5x an input token.
- Reasoning counts as output. In these five runs Ollama always reasons (median 64 tokens, estimated), Anthropic in two of five, OpenAI never. In experiment 4 OpenAI reasoned in 2 of 20 calls, 11 tokens each.

**Answer:** the same prompt is 506 tokens at Anthropic, 344 at Ollama and 283 at OpenAI. Input is 2 to 3 times the output at every provider. An Anthropic call costs about 1.9x an OpenAI call: $0.15 vs $0.08 per 1000 calls. The price per token is not enough to compare providers, the cost per call is.

## 3. Stability of the answer

**Question:** the same request ten times: how many distinct texts does each cloud provider return?

**Run:**

- `pnpm --filter first-contact start --provider anthropic --runs 10`
- `pnpm --filter first-contact start --provider openai --runs 10`

| Provider | ok / runs | Distinct texts | Distinct lists of criteria, by hand |
| --- | --- | --- | --- |
| anthropic | 10 / 10 | 7 | 1 |
| openai | 10 / 10 | 8 | 1 |

Two texts are distinct if a single character differs. The last column ignores wording and layout.

**Observations:**

- The texts differ only in small details: punctuation, `*` or `-` for the bullets, an opening title, and small wording changes such as "its" or "any of its".
- The six criteria are always the same.

**Answer:** Anthropic returned 7 distinct texts out of 10 and OpenAI 8 out of 10. Both returned one list of criteria.

**A test that needs a stable answer:** in CI, do not call the model. Replace `fetch` with a saved response and test our own code, which is then deterministic. In a separate test that calls the model, check the content (six criteria, none missing or added), never the exact text. Run it several times, because one pass proves little.

## 4. JSON without a schema

**Question:** how many of 20 texts parse as JSON as they are?

**Run:** `pnpm --filter first-contact start --provider openai --runs 20 --prompt fixtures/json.txt`

| Provider | ok / runs | Parse as JSON | Do not parse |
| --- | --- | --- | --- |
| openai | 20 / 20 | 20 | 0 |

**One text that does not parse, and why:** none in these 20 runs.

**Observations:**
- The output is stable. All 20 OpenAI texts are valid JSON, but 20 runs cannot rule out rare failures.
- Valid JSON is not the same as a correct answer. All 20 arrays were also checked for content, and each has the six criteria.

**Answer:**
All 20

**What would code that reads this answer need?** Parse the text without crashing, check that it is an array of strings, and decide what to do when it is not: retry or report an error. A missing criterion passes the parsing and type checks, so completeness needs its own check against known correct answers.

## 5. Reasoning

**Question:** what share of the output is reasoning? With less of it, how much do ttft and cost drop, and is the list of exclusion criteria still complete?

**Run:** `pnpm --filter first-contact start --runs 5 --effort low`, compared with experiment 1.

Medians, except the last column.

| Provider | Effort | Output tokens | Reasoning tokens | Reasoning / output | ttft | Cost per call | Complete lists / ok |
| --- | --- | --- | --- | --- | --- | --- | --- |
| anthropic | default | 196 | 0 | 0% | 810 ms | $0.000149 | 5 / 5 |
| anthropic | low | 193 | 0 | 0% | 676 ms | $0.000147 | 5 / 5 |
| openai | default | 98 | 0 | 0% | 273 ms | $0.000077 | 5 / 5 |
| openai | low | 100 | 0 | 0% | 422 ms | $0.000078 | 5 / 5 |
| ollama | default | 172 | 64 | 37% | 3882 ms | $0 | 5 / 5 |
| ollama | low | 120 | 9 | 7% | 969 ms | $0 | 5 / 5 |

| Provider | ttft drop, % | Cost drop, % |
| --- | --- | --- |
| anthropic | 17 | 1 |
| openai | -55 | -1 |
| ollama | 75 | not applicable |

Drop = (default - low) / default. The reasoning count of Ollama is an estimate, and its cost is always 0.

A list is complete if it has all six exclusion criteria, with nothing added and no meaning changed. Checked by hand:

1. Renal replacement therapy for chronic kidney disease
2. Type 1 diabetes or GAD65 autoantibody positivity
3. Cirrhosis or advanced chronic liver disease
4. Pregnancy
5. Allergy to arginine or its components
6. At least moderate acute alcohol intoxication

**Observations:**

- Ollama is the only clear effect: the median reasoning goes from 64 to 9 tokens and ttft from 3882 to 969 ms.
- The first low call of Ollama took 5670 ms with only 8 reasoning tokens. Loading the model is the likely cause, still not verified: Ollama had been idle for about 25 minutes, and by default it unloads a model after 5.
- OpenAI did not reason in either set, so low effort had nothing to reduce. Its higher ttft is probably normal variation: the ranges overlap (264 to 857 ms and 255 to 622 ms).
- The Anthropic median hides the reasoning: two of the five default calls used 57 and 73 tokens, 12% of all its output. No low call reasoned, but five calls are too few to say that the effort is the cause.

**Answer:** by median, reasoning is 37% of the output for Ollama and 0% for the cloud providers. With low effort, ttft drops by 75% for Ollama. For the cloud providers there is no clear change in ttft, and the median cost moves by about 1%. The list is complete in all 30 texts, so less reasoning is enough for this task.

## Conclusions

What I learned:

- Compare providers by cost per call, not by price per token: the same text is a different number of tokens at each one.
- ttft and total time are two different measures. OpenAI starts sooner, but the total is close to Anthropic.
- Reasoning delays the first visible text. Where the model reasons, a lower effort is the first thing to try, with a check that the answer is still correct.
- The same request gives different texts with the same content. A test should check the content, here the six criteria, and not compare the whole text.
- Asking for JSON in the prompt worked 20 times out of 20, but nothing guarantees it. Code that reads the answer must still validate it and handle a failure.

What these runs cannot tell me:

- Rare failures: with 0 failures in 20 calls, the real rate could still be as high as about 14% (95% confidence).
- Which cloud provider is faster in total: the ranges overlap, and all the calls were made in less than half an hour, from one machine.
- How the models do on harder work: copying six criteria from one text is easy. Deciding whether a patient meets a criterion needs its own test, with known correct answers.
