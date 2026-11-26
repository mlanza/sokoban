# SOK File Format — Refined Markdown Spec

**Purpose:** Define the markdown-based SOK format I want to use for
collections and levels.

The structure is fixed by headers:

- `#` starts the collection, if present.
- `##` starts a level.
- `::` marks comment lines.
- A comment line may also carry metadata if it has a label and a colon.

Inside those sections, lines are either comment lines or level data.

## 1. Required parts

A valid file must have:

1. at least one level title line
2. level data for each level

A collection title is optional. If omitted, assume the collection title
is `Sokoban`.

Everything else is optional.

## 2. Collection section

### Collection title

The collection title is a markdown H1 line:

``` text
# Warehouse Challenges
```

This is optional. If it is not present, use `Sokoban` as the collection
title when reading or transforming the data into structure.

### Collection comments and metadata

Any `::` lines after the collection title and before the first level
header belong to the collection.

``` text
# Warehouse Challenges
:: Collection notes
:: Author: Jane Doe
:: Date created: 2026-11-26
```

In that example:

- `:: Collection notes` is a comment line
- `:: Author: Jane Doe` is a comment line with metadata
- `:: Date created: 2026-11-26` is a comment line with metadata

If there is no collection title line, then the first `::` lines before
the first level header belong to the implicit `Sokoban` collection.

## 3. Level section

### Level title

The level title is a markdown H2 line:

``` text
## First Steps
```

This is required for each level.

### Level comments and metadata

Any `::` lines after a level title and before the level data belong to
that level.

``` text
## First Steps
:: Intro level.
:: Source: https://example.com/first-steps
:: License: CC BY 4.0
```

In that example:

- `:: Intro level.` is a comment line
- `:: Source: https://example.com/first-steps` is a comment line with metadata
- `:: License: CC BY 4.0` is a comment line with metadata

### Level data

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

``` text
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

## 4. File shape

A file may look like this:

``` text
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

``` text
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

In that case, the collection title is assumed to be `Sokoban` when the
file is read into structure.

That is the shape: optional collection title, collection comment lines,
level title, level comment lines, level data.

## 5. Source citations

I usually choose to cite the source of the level.

So keep `:: Source: ...` lines when present.

## 6. Preservation rules

When reading or writing this format, preserve:

1. the collection title if present
2. the implicit collection title `Sokoban` if the file has none
3. each level title
4. all `::` comment lines
5. any metadata carried on comment lines
6. source citations
7. board text and whitespace

If something is unclear, keep the original text rather than guessing.

## 7. Practical conventions

Recommended, but not required:

- use UTF-8
- use LF line endings
- use `::` for comments
- keep attributes as `:: Label: value` lines
- keep notes inside the section they belong to
- favor one level per section

## 8. Short example

``` text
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

The headers define the structure. Comments live under the header they
belong to. Level data lives inside the level. If no collection title is
written, the collection title is `Sokoban`.
