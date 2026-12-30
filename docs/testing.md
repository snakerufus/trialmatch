# Testing

There are three kinds of test. The third exists only in `labs/first-contact` today, the only code that calls a model.

| Kind | What it checks | Where it lives | How to run it |
| --- | --- | --- | --- |
| Unit | Pure functions: the `core/` folders and the pure packages | Beside the code: `result.test.ts` next to `result.ts` | `pnpm test` |
| Integration | The shell: HTTP, database, wiring | `apps/api/test/*.int.test.ts` | `pnpm test:int` |
| Saved answer | Code that calls a model, against saved answers | Beside the code: `labs/first-contact/providers/*.test.ts` | `pnpm test` |

## Unit tests

They do no I/O and need no Docker, so they run in well under a second. Pass plain data in and compare the value that comes out.

## Integration tests

They need Docker running. Each test file starts its own Postgres through Testcontainers with `startPostgres()` in `apps/api/test/postgres.ts`, which uses the image named in `docker-compose.yml` and applies the real migrations. They do not use your local database or your `.env`.

A test that starts a container or a server stops it in `afterAll`, which runs even when a test fails.

## Saved-answer tests

They replace `fetch` with a saved answer, so they need no API key, no network and no Docker, and they give the same result every time. They check our own code: the request it sends, and how it reads the answer, including an error in the middle of the stream.

The saved answers are based on the examples in each provider's documentation, not recorded from live calls. They do not show whether a provider has changed its format, or whether a model answers well. Answers recorded from live calls are planned.

## Rules

- **Never mock your own code.** A test that replaces our own module checks the replacement. If a function is hard to test without a mock, move the logic into `core/` and test it as a pure function, or test the whole path against a real Postgres. Passing a test configuration is not mocking, and neither is replacing `fetch`, which is not our code.
- **No live model calls in CI.** They are slow, cost money, need a secret and change from run to run. CI uses saved answers.

## Running less than everything

    pnpm --filter @trialmatch/api test
    pnpm --filter @trialmatch/api test readiness

The first runs one package, the second only the test files whose path contains `readiness`.

## In CI

`.github/workflows/ci.yml` runs the unit and saved-answer tests in the `static` job, then the integration tests in the `integration` job.
