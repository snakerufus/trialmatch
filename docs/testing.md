# Testing

There are three kinds of test. The third covers the code that calls a model, in `packages/llm-gateway` and `labs/first-contact`.

| Kind | What it checks | Where it lives | How to run it |
| --- | --- | --- | --- |
| Unit | Pure functions: the `core/` folders and the pure packages | Beside the code: `result.test.ts` next to `result.ts` | `pnpm test` |
| Integration | The shell: HTTP, database, wiring | `apps/api/test/*.int.test.ts` | `pnpm test:int` |
| Saved answer | Code that calls a model, against saved answers | Beside the code: `providers.test.ts`, `generate-structured.test.ts` and `gateway.test.ts` in `packages/llm-gateway/src`, and `labs/first-contact/providers/*.test.ts` | `pnpm test` |

## Unit tests

They do no I/O and need no Docker, so they run in well under a second. Pass plain data in and compare the value that comes out.

## Integration tests

They need Docker running. Each test file starts its own Postgres through Testcontainers with `startPostgres()` in `apps/api/test/postgres.ts`, which uses the image named in `docker-compose.yml` and applies the real migrations. They do not use your local database or your `.env`.

A test that starts a container or a server stops it in `afterAll`, which runs even when a test fails.

## Saved-answer tests

No real model answers in these tests, so they need no API key, no network and no Docker, and they give the same result every time. There are two kinds:

- **`fetch` is replaced with a saved answer.** `packages/llm-gateway/src/providers.test.ts` and the tests of `labs/first-contact/providers` do this. They check the request that is sent and how the answer is read. In the lab this includes an error in the middle of the stream.
- **The model is replaced with the mock model of the AI SDK**, `MockLanguageModelV4`. `generate-structured.test.ts` and `gateway.test.ts` in `packages/llm-gateway/src` do this. The first checks what our code does with an answer: accept it, ask once for a repair, or return an error. The second checks what it does after a failure: try again, move to the next model, or stop. Its clock and its waits are fake, so it does not wait for real. A mock of the SDK is not a mock of our own code.

The saved answers of the lab are based on the examples in each provider's documentation, those of the gateway are short and written for the test. None is recorded from live calls. They do not show whether a provider has changed its format, or whether a model answers well. Answers recorded from live calls are planned.

The `extract:fixtures` script of `apps/api` is not a test. It calls real models, is run by hand, and its results are in [gateway-measurements.md](gateway-measurements.md).

## Rules

- **Never mock your own code.** A test that replaces our own module checks the replacement. If a function is hard to test without a mock, move the logic into `core/` and test it as a pure function, or test the whole path against a real Postgres. Passing a test configuration is not mocking, and neither is replacing `fetch`, which is not our code.
- **No live model calls in CI.** They are slow, cost money, need a secret and change from run to run. CI uses saved answers.

## Running less than everything

    pnpm --filter @trialmatch/api test
    pnpm --filter @trialmatch/api test readiness

The first runs one package, the second only the test files whose path contains `readiness`.

## In CI

`.github/workflows/ci.yml` runs the unit and saved-answer tests in the `static` job, then the integration tests in the `integration` job.
