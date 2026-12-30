# trialmatch

trialmatch is a demonstration project that matches patient profiles against the eligibility criteria of clinical trials, using public trial registry data (such as ClinicalTrials.gov) and synthetic patient records. It is organized as a pnpm workspace of apps, packages and services.

Status: early development. The API starts, connects to Postgres and exposes `/health` and `/ready`; trial matching is not implemented yet.

> A demonstration project. Not a medical device. Uses public or synthetic data only; never put real patient data in this repository.

## Getting started

You need Node 24 or later, pnpm 12 and Docker.

1. Clone the repository and install the dependencies:

   ```
   git clone https://github.com/snakerufus/trialmatch.git
   cd trialmatch
   pnpm install
   ```

2. Create the `.env` file:

   ```
   cp .env.example .env
   ```

   Fill in the five `POSTGRES_*` variables; the others can stay empty. For example:

   ```
   POSTGRES_HOST=localhost
   POSTGRES_PORT=5432
   POSTGRES_USER=trialmatch
   POSTGRES_PASSWORD=choose-one
   POSTGRES_DB=trialmatch
   ```

   Use another port if 5432 is taken, and avoid `$` in the password: Docker Compose expands it. Postgres reads the user, password and database name only when it first creates its volume.

   `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` are optional. The API does not use them: the [first-contact lab](labs/first-contact/README.md) and the `extract:fixtures` script do, and their live calls cost money. [Gateway measurements](docs/gateway-measurements.md) has the results of the script.

3. Start Postgres and create the tables:

   ```
   docker compose up -d --wait
   pnpm --filter @trialmatch/api migrate
   ```

4. Start the API, or use `start:dev` to reload on every change:

   ```
   pnpm --filter @trialmatch/api start
   ```

5. Check it from another terminal. It answers 200 when the database is up, 503 when it is not:

   ```
   curl -i localhost:3000/ready
   ```

Stop the API with Ctrl+C and Postgres with `docker compose stop`, which keeps the data. After pulling changes, run `pnpm install` and `migrate` again.

## Secret scanning

A pre-commit hook runs gitleaks on staged changes; `pnpm install` sets it up.
Install gitleaks before you commit: `brew install gitleaks` (macOS) or see https://github.com/gitleaks/gitleaks#installing.
