# Tasks

Support-work helpers: scripts that repair or maintain repo data, run by hand through Deno tasks. They are not product code and not tests — deterministic validation belongs in `tests/` (run by `deno task check`), and anything here that changes files says so and defaults to a dry run.

## Contents

- `fix-joints.js` — fill void corners of bridgeable diagonal wall joints in `level-data/*.sok` to a fixed point (`level-data/conversion-rules.md` §6). The matching guard rail is `tests/check-level-data.js`, which fails if a bridgeable joint reappears

## Common commands

```sh
deno task fix-joints            # dry run over all level data
deno task fix-joints --write    # rewrite files in place
deno task check-level-data      # verify no bridgeable joint remains
```
