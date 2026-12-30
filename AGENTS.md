# TRIALMATCH

## WHAT IT IS
A clinical research reviewer describes a patient (synthetic, never real).
Trialmatch finds the open clinical trials on ClinicalTrials.gov the patient may be eligible for, says which criteria the patient meets or fails, cites the criterion text behind every claim, and sends doubtful matches to a human reviewer.
It is a demonstration, not a medical device.

```
trialmatch/
  apps/api            NestJS app: edge and domain modules (ingestion, matching)
  apps/web            minimal interface
  packages/result     tiny Result type shared by every package
  packages/llm-gateway
  packages/evals, evals/   runner and versioned datasets
  packages/retrieval
  packages/agent, MCP server
  services/eligibility    FastAPI, Python
  models/criteria-extractor  LoRA fine-tuning of a small open model (Python, MLX)
  infra/              Terraform
  labs/               throwaway experiments
  docs/               ADRs, testing, runbook, architecture
```

This is the target layout. Folders appear section by section; never create one before a task asks for it.

A package exists only if it is reusable outside `trialmatch`; domain logic stays a module of the app. Public from the first commit under a permissive licence, with secret scanning from day one. Synthetic or public data only: no real patient data in any form. The README states that the project is a demonstration and not a medical device.

## PRINCIPLES
1. **Functional core, imperative shell.** The domain is pure functions over plain data: types, discriminated unions, immutable values, errors returned as values with a small own `Result` type.
OOP is used only in the NestJS wrapper (classes and dependency injection live only at the edge: controllers, modules, adapters to Postgres, Redis, queues and model providers).
Files in core/ folders import nothing that does I/O (database, network, files, NestJS): only sibling core/ files and pure packages.
2. **No superstructure.** Never abstract classes, never use base services to generalize behaviour. Never use unnecessary patterns like builders or factory. No new dependency without a line in the PR saying why. Always ask if a new library is to be added to the project.
3. **Clean Code.** Names say what, comments say why. Functions short and doing one thing, at most three parameters before an options object. Files organised by feature, not by layer. Code is always human readable.
4. **Deep modules.** A small public API over real functionality (Ousterhout). A package exports what a consumer needs and nothing else.
5. **Tests.** The core has pure unit tests. The shell has integration tests on real Postgres and Redis through Testcontainers. Never mock your own code. CI makes no live model calls: it uses saved answers.
A test that starts a container or a server stops it in afterAll, even when the test fails.
Unit tests sit next to the code they test (`result.test.ts` beside `result.ts`); integration tests are `*.int.test.ts`.
6. **How the LLM works.** Plan first; smallest change that satisfies the spec; no abstraction the spec does not name; stop and ask when the spec is ambiguous. Never guess developer and project needs. Act when every detail is clear.

## COMMANDS
1. pnpm test    Unit tests of every package, fast, no Docker required
2. pnpm test:int            Integration tests, Docker required
3. pnpm lint        Lint rules, including the core/ import rule; warnings fail
4. pnpm typecheck       Type check, no emit
5. pnpm build       Build the app and all the packages
6. pnpm --filter @trialmatch/api start      Build and start the API, .env required
7. pnpm --filter @trialmatch/api start:dev      Start the API and reload on change, .env required
8. pnpm --filter @trialmatch/api migrate        Build and apply the migrations, .env and Postgres required
9. pnpm format      Format every file in place, Markdown excluded
10. pnpm format:check       Check the format without writing, as CI does

If a script is missing, say so; do not create it unless the task asks.

## RULES FOR THE AGENT
plan first; smallest change; do not add dependencies, abstractions or files the task does not name; ask when ambiguous; never read or print .env; never run live model calls in tests; run pnpm format before you finish.

## STYLE
1. Stay simple
2. No Emoji
3. Never mention the study plan, tutorials or my prompts in code, comments, docs or commit messages.
4. Do not commit, push, or change GitHub or git settings: I do that.
5. English for code, comments, docs and commit messages
