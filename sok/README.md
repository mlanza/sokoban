# sok

`Sok` is the parser CLI for `.sok` files.

It reads Sok markdown from standard input or `--file`, then prints JSON.

## Use

```sh
cat ./level-data/boxxle.sok | sok
```

Or read from a file:

```sh
sok --file ./level-data/boxxle.sok
```

## Options

- `--file <file>`: read input from a file path instead of stdin
- `--index <index...>`: keep only selected levels
- `--structure`: turn parsed level data into structured Sokoban objects

## What it does

- parses the Sok file shape into a collection with levels
- keeps level text and metadata
- can structure the parsed data for the Sokoban game core

## What it is not

- not the game engine
- not the browser UI
- not the Sokoban CLI

Those live in `libs/sokoban/` (libraries) and `bin/` (executables).

## SOK file format

The format is markdown-shaped and is fixed by headers.

- `#` starts the collection, if present.
- `##` starts a level.
- `::` marks comment lines.
- A comment line may also carry metadata if it has a label and a colon.

Inside those sections, lines are either comment lines or level data.

### Required parts

A valid file must have:

1. at least one level title line
2. level data for each level

A collection title is optional. If omitted, assume the collection title is `Sokoban`.

Everything else is optional.

### Collection section

#### Collection title

The collection title is a markdown H1 line:

```text
# Warehouse Challenges
```

This is optional. If it is not present, use `Sokoban` as the collection title when reading or transforming the data into structure.

#### Collection comments and metadata

Any `::` lines after the collection title and before the first level header belong to the collection.

```text
# Warehouse Challenges
:: Collection notes
:: Author: Jane Doe
:: Date created: 2026-11-26
```

In that example:

- `:: Collection notes` is a comment line
- `:: Author: Jane Doe` is a comment line with metadata
- `:: Date created: 2026-11-26` is a comment line with metadata

If there is no collection title line, then the first `::` lines before the first level header belong to the implicit `Sokoban` collection.

### Level section

#### Level title

The level title is a markdown H2 line:

```text
## First Steps
```

This is required for each level.

#### Level comments and metadata

Any `::` lines after a level title and before the level data belong to that level.

```text
## First Steps
:: Intro level.
:: Source: https://example.com/first-steps
:: License: CC BY 4.0
```

In that example:

- `:: Intro level.` is a comment line
- `:: Source: https://example.com/first-steps` is a comment line with metadata
- `:: License: CC BY 4.0` is a comment line with metadata

#### Level data

Level data follows the level comments.

A fenced plain-text block is the preferred way to hold level data.
Keep the contents raw inside the fence; lines inside the fence do not count as headers.

### Level tokens

Common tokens in level data are:

- `#` = building / wall
- `%` = water
- `.` = destination
- `$` = crate
- `@` = worker
- `*` = crate on destination
- `+` = worker on destination
- space = ground

Treat `%` as a wall-like blocked tile with its own graphic.

```text
## First Steps
:: Intro level.
:: Source: https://example.com/first-steps

#####
#   #
#.$@#
#####
```

Rules:

- do not change board spacing
- do not trim leading or trailing spaces in board lines
- do not wrap a board line
- preserve the original board shape
- keep comments inside the level block, not above it
- once level data starts, treat it as raw data; do not re-scan it for headers
- if you use a fenced block, keep the fence out of the board itself

### File shape

A file may look like this:

```text
# Warehouse Challenges
:: Collection notes
:: Author: Jane Doe

## First Steps
:: Intro level.
:: Source: https://example.com/first-steps

#####
#   #
#.$@#
#####

## Second Challenge
:: Another starter board.
:: Source: https://example.com/second-challenge

#######
#     #
#  .  #
#  $  #
#  @  #
#######
```

Or, with no collection title, like this:

```text
:: Collection notes
:: Author: Jane Doe

## First Steps
:: Intro level.
:: Source: https://example.com/first-steps

#####
#   #
#.$@#
#####
```

In that case, the collection title is assumed to be `Sokoban` when the file is read into structure.

That is the shape: optional collection title, collection comment lines, level title, level comment lines, level data.

### Source citations

I usually choose to cite the source of the level.

So keep `:: Source: ...` lines when present.

### Preservation rules

When reading or writing this format, preserve:

1. the collection title if present
2. the implicit collection title `Sokoban` if the file has none
3. each level title
4. all `::` comment lines
5. any metadata carried on comment lines
6. source citations
7. board text and whitespace

If something is unclear, keep the original text rather than guessing.

### Practical conventions

Recommended, but not required:

- use UTF-8
- use LF line endings
- use `::` for comments
- keep attributes as `:: Label: value` lines
- keep notes inside the section they belong to
- favor one level per section

### Short example

```text
:: Collection notes
:: Author: Jane Doe

## First Steps
:: Intro level.
:: Source: https://example.com/first-steps

#####
#   #
#.$@#
#####
```

The headers define the structure. Comments live under the header they belong to. Level data lives inside the level. If no collection title is written, the collection title is `Sokoban`.
