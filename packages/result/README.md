# @trialmatch/result

A zero-dependency `Result<T, E>` type with pure helpers: `ok`, `err`, `map`, `mapErr`, `andThen`, `fromPromise`.

`const parsed = andThen(ok("42"), (s) => (/^\d+$/.test(s) ? ok(Number(s)) : err("not a number")));`
`map(parsed, (n) => n + 1); // { ok: true, value: 43 }`
