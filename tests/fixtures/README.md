# Test Fixtures

`journal.sok` preserves the former `level-data/levels.sok` from commit `028c90c`'s parent. Journal, actuate, move-counter, and undo-boundary tests use its specific movement sequences independently of the application's default collection. It is test data, not an available daemon collection.

Run the checked-in suite from the repository root with `deno task test`.
