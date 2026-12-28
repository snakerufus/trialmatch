# ADR 001: Query layer

## Status

Accepted, 2026-12-28.

## Context

The API stores its data in Postgres and will use pgvector for vector search. It needs a way to write queries and to change the schema over time.

- The domain is pure functions over plain data, and classes stay at the edge of the app. The query layer should return plain rows, not entities.
- Vector search needs SQL that a query builder may not cover, so raw SQL must be easy to use next to typed queries.
- Dependencies are kept few and small.
- Speed was compared and does not decide: the differences are too small.

## Decision

We use Kysely on the `pg` driver.

- It is a typed query builder, not an ORM: queries read like SQL, are checked by the compiler and return plain data.
- Its `sql` template runs raw queries through the same instance, which we will use for pgvector.
- It includes a migrator, so there is no separate migration tool.
- It has no runtime dependencies of its own and adds almost no time over `pg`.

Alternatives considered:

- **Drizzle**: supports pgvector well and is close in speed. We preferred Kysely because it keeps the SQL visible in the code and because Drizzle 1.0 is still a release candidate: we could face a major upgrade during development.
- **TypeORM or MikroORM**: ORMs built around entity classes, which do not fit a domain of plain data.

## Consequences

- Only `apps/api/src/db`, the repositories and the migrations import `kysely` or `pg`.
- The table types in `apps/api/src/db/schema.ts` are written by hand for now. Nothing checks them against the database, so each migration that changes a table needs a matching edit there.
- The compiler does not check raw SQL: the result type is declared by whoever writes the query. Vector queries need integration tests.
- Migrations are written by hand and only go forward: there is no `down`, and a mistake is fixed with a new migration.
- We write joins and the mapping from rows to domain types ourselves, without the relations an ORM offers.
- Vector distances need raw SQL in Kysely while Drizzle has helper functions like `cosineDistance`. Full-text search needs raw queries in both.
- Kysely is still below 1.0, so a minor release can break us: we pin the exact version. We would reconsider if most of our queries ended up as raw SQL, because the types would no longer protect us. The way back is limited to `apps/api/src/db`, the repositories and the migrations.
