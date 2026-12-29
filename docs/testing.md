# Testing

There are three kinds of test. The first two exist today; the third arrives with the first code that calls a model.

| Kind | What it checks | Where it lives | How to run it |
| --- | --- | --- | --- |
| Unit | Pure functions: the `core/` folders and the pure packages | Beside the code: `result.test.ts` next to `result.ts` | `pnpm test` |
| Integration | The shell: HTTP, database, wiring | `apps/api/test/*.int.test.ts` | `pnpm test:int` |
| Recorded fixture (planned) | Code that calls a model, against recorded answers | Not decided yet | No command yet |

## Unit tests

They do no I/O and need no Docker, so they run in well under a second. Pass plain data in and compare the value that comes out.

## Integration tests

They need Docker running. Each test file starts its own Postgres through Testcontainers with `startPostgres()` in `apps/api/test/postgres.ts`, which uses the image named in `docker-compose.yml` and applies the real migrations. They do not use your local database or your `.env`.

## Recorded-fixture tests

Planned: nothing in the repository calls a model yet. A model's answer is recorded once, and the test replays it.

## Rules

- **Never mock your own code.** A test that replaces our own module checks the replacement. If a function is hard to test without a mock, move the logic into `core/` and test it as a pure function, or test the whole path against a real Postgres. Passing a test configuration is not mocking.
- **No live model calls in CI.** They are slow, cost money, need a secret and change from run to run. CI uses recorded fixtures.

## Running less than everything

    pnpm --filter @trialmatch/api test
    pnpm --filter @trialmatch/api test readiness

The first runs one package, the second only the test files whose path contains `readiness`.

## In CI

`.github/workflows/ci.yml` runs the unit tests in the `static` job, then the integration tests in the `integration` job.
