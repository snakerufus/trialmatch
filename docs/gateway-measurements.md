# Gateway measurements

How well do three models extract facts from a clinical trial record, at what cost and how fast?

## What was measured

The extraction of `StudyFacts` (id, title, conditions, sex, ages, summaries of the criteria and a list of key exclusions) from the 25 studies in [evals/fixtures/ctgov](../evals/fixtures/ctgov). Measured on 2026-12-30, one run per model, with the same studies, prompt and schema.

**Run:** `pnpm --filter @trialmatch/api extract:fixtures <ModelRef>`, where `<ModelRef>` is `anthropic:claude-haiku-5-5`, `openai:gpt-6-luna` or `ollama:gpt-oss:20b`. The calls to the first two cost money.

Prices are in [labs/first-contact/prices.json](../labs/first-contact/prices.json), verified the same day. The script writes the answers to `evals/results/extractions.jsonl`, which is not in git.

## Results

| | claude-haiku-5-5 | gpt-6-luna | gpt-oss:20b |
| --- | --- | --- | --- |
| Validity rate | 25 / 25 | 25 / 25 | 25 / 25 |
| Repair rate | 0 / 25 | 0 / 25 | 0 / 25 |
| Wrong copies | 0 / 100 | 0 / 100 | 1 / 100 |
| Mean input / output tokens | 1830 / 950 | 899 / 495 | 1019 / 1020 |
| Mean cost per study | $0.00066 | $0.00035 | $0 |
| Latency, median / maximum | 3.7 / 7.2 s | 3.3 / 7.5 s | 46.2 / 121.3 s |

How to read it:

- **Validity:** the answer fits the schema. It does not say that the content is correct.
- **Repair:** the answer was valid only at the second attempt, after the model was shown its error.
- **Wrong copies:** `nctId`, `title`, `conditions` and `sex` are compared exactly with the registry, 4 fields x 25 studies = 100 comparisons.
- **Cost:** input and output tokens at the price of the provider, mean of the 25 studies.
- **Latency:** seconds from the request to the checked answer, for one study.

## Notes on the numbers

- The cost of gpt-6-luna includes cache writes. In 6 studies the prompt was over 1,024 tokens and OpenAI stored it, at 1.25 times the input price (this rate is not in `prices.json`). Without the extra charge the mean is $0.00034.
- gpt-oss:20b runs locally through Ollama on an Apple M2 with 24 GB, context 8192. Cost 0 means no invoice, not that the run is free.
- Ollama does not report reasoning tokens: the 0 in the results file means unknown.
- Ollama does not show the schema to the model, so the gateway also sends it as a message. The input tokens of gpt-oss:20b include it.
- The two cloud models are close on latency: gpt-6-luna was faster in 14 studies of 25.
- The wrong copy is one letter lost in the title of NCT05665920: "BrEat" instead of "BrEast". The ages, compared separately, all match the registry.

## What reading the answers showed

Three studies were read by hand for all three models, against the text of the registry.

**NCT07167693.** All six exclusion criteria are there in every answer. gpt-oss:20b writes "moderate" alcohol intoxication where the source says "at least moderate", so a severe one is no longer named.

**NCT07095023.** The source excludes other cancers of the past 5 years, except four that it names.

- claude-haiku-5-5 lost the exception.
- gpt-6-luna says that there are permitted cancers, but not which.
- gpt-oss:20b keeps the exception by copying the text, against the instruction to write a short phrase. In the inclusion summary it lost another one: stage T1cN0M0 is not admitted.

**NCT05665920.** The source is unclear on non-melanoma skin cancer: it names it under "History of another neoplasm" in the exclusions, and the sentence can be read as an exclusion or as an exception.

- claude-haiku-5-5 contradicts itself: allowed in the summary, excluded in the list.
- gpt-6-luna says allowed, gpt-oss:20b says excluded. Neither says that the source is unclear.
- The source excludes chemotherapy during the radiotherapy, and allows trastuzumab or hormone blockade. gpt-oss:20b excludes chemotherapy "unless" it includes one of these two, which admits patients that the source excludes.

**The limit of 10.** The schema asks for at most 10 key exclusions, which cuts long texts. NCT07282743 has 32 and pregnancy is the last: it is in no list. The summaries of claude-haiku-5-5 and gpt-6-luna mention it, the one of gpt-oss:20b does not.

## Conclusion

Validity, repair and wrong copies do not separate the models, reading does. The most common mistake is a lost or distorted exception.

Provisional order for the extraction:

1. **gpt-6-luna:** about half the cost of claude-haiku-5-5, with close latency.
2. **claude-haiku-5-5**
3. **gpt-oss:20b:** no invoice, but a median of 46.2 s against 3.3 and 3.7 s.

## What these runs cannot tell

- How often the mistakes happen: this is one run, and the three studies were chosen by hand.
- Whether the summaries are correct in general: no automatic measure checks them.
- Rare failures: with 0 failures in 25 the real rate could still be about 11% (95% confidence).
