# Auto52 levels

Level data gathered from one site: Yoshio Murase's Auto52 XSokoban
collection, <https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/index.html>
(chosen from `more-levels.md`). The page is headed "52 maps generated
automatically" and credits "(c) Yoshio Murase" (page copyright
1996-2000). Downloaded 2026-12-13 (UTC); byte sizes and sha256 of every
download are listed below, and a fresh re-download was compared
byte-for-byte against these copies (no differences).

## Contents

- `index.html` — the collection page, unmodified (209815 bytes). Each
  level appears as a `sokoNNN.txt` link followed by a grid of 16x16 tile
  images, one row of images per `<BR>`-terminated line.
- `soko001.txt` … `soko052.txt` — the 52 level files linked from the
  page, unmodified. Each is 80 bytes: 8 rows of 8 characters, CRLF line
  endings, already using this repo's board characters.
- `image/` — the tile gifs the page references (`p_block.gif`,
  `p_space.gif`, `p_goal.gif`, `p_bag.gif`, `p_bag_goal.gif`,
  `p_man.gif`, plus `p_man_goal.gif`, a site asset that none of these
  52 boards uses), unmodified. Kept here instead of the site's `../image/`
  so the snapshot is self-contained.
- `transform.js` — Deno CLI converting the source to this repo's `.sok`
  format. See its header for the decoding and validation rules.
- `../level-data/auto52.sok` — the converted collection (52 levels, with excess
  wall depth spaced away; see below), in
  `soko001`…`soko052` order): `# Sokoban`, `## Level N`, a per-level
  `:: Source:` line citing that level's `.txt` URL, and a fenced board.
  No solutions (the source carries none).

## Source format and cell mapping

The `.txt` files and the page's rendering agree cell-for-cell (verified
independently; see below), which fixes the mapping from evidence in the
source itself rather than from assumption:

| source | `.sok` | meaning |
| --- | --- | --- |
| `#` / `p_block.gif` (ALT `■`) | `#` | wall |
| space / `p_space.gif` (ALT U+3000) | space | floor |
| `.` / `p_goal.gif` (ALT `・`) | `.` | goal |
| `$` / `p_bag.gif` (ALT `田`) | `$` | crate |
| `*` / `p_bag_goal.gif` (ALT `回`) | `*` | crate on goal |
| `@` / `p_man.gif` (ALT `大`) | `@` | worker |
| `+` (no occurrence; `p_man_goal.gif` exists on the site) | `+` | worker on goal |

Counts over all 52 source boards agree between the two representations:
2213 walls, 770 floors, 137 goals, 137 crates, 19 crates-on-goals,
52 workers — and every board has exactly 1 worker, 3 crates and
3 goals.

Outside/void handling: the source has no void/outside character at all.
Every source board is a complete 8x8 rectangle whose entire border is
`#` (checked for all 52), and spaces are floor wherever they occur,
including pockets enclosed by walls — the page renders those with the
same `p_space.gif` as interior floor. The transformer nevertheless
pads ragged plain-text rows on the right with spaces to the board's
widest row, because the repo parser/core pads short rows with void;
the shipped boards are already uniform, so padding changes nothing
for them.

Excess walls are spaced away in the output (the downloaded sources
above remain unmodified 8x8): a wall cell that is not orthogonally
adjacent to any non-wall cell is extra depth — the wall layer in
front of it already blocks the worker and crates on every side it
faces — so it becomes a space (outside-the-room, the usual Sokoban
convention), and the board is cropped to the uniform bounding box
(rectangle, all rows the same width) of the cells that remain:
kept walls plus every original non-wall cell. Walls trace
orthogonal paths: where two kept walls met only diagonally, the
filler corner between them is filled back in (to a fixed point), so
no bridgeable diagonal joint remains — the only two left are
pinch points in Levels 38 and 45 where both other corners are
floor, so bridging would require filling floor. 1484 walls remain
of the source's 2213, and every original non-wall cell keeps
exactly the same wall/open neighbours (checked for all 52). Under
`sokoban/core.js`, spaced-away fill connected to the outside is
flooded to void by `expand`/`flood`, which is how outside-the-room
should read; fill sealed between kept walls stays an unreachable
pocket behind those walls. Trimmed sizes are 7x7 to 8x8. Everything
else about placement is preserved.

## Regenerate

From the repo root:

```sh
deno run --allow-read --allow-write auto52/transform.js
# stdin/stdout (byte-identical):
cat auto52/index.html | deno run --allow-read auto52/transform.js --input - --output - > level-data/auto52.sok
# from the .txt files instead of the page (also byte-identical):
deno run --allow-read --allow-write auto52/transform.js --input ./auto52 --output .work/auto52.sok
```

To refresh the source snapshot first:

```sh
curl -fsSL https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/index.html -o auto52/index.html
for i in $(seq -w 1 52); do curl -fsSL "https://www.ne.jp/asahi/ai/yoshio/sokoban/auto52/soko0${i}.txt" -o "auto52/soko0${i}.txt"; done
```

## Verification performed

Checks were run from scripts in `.work/auto52-check/` (evidence, not
part of the deliverable):

- Independent comparison (`check_independent.py`, written separately
  from the transformer): expected boards derived from the HTML tile
  image filenames and, separately, from the `.txt` files — applying the
  trim rule above independently — then compared cell-for-cell
  (wall/floor/goal/crate/worker sets and exact strings, trimmed shape,
  order, source lines) against `level-data/auto52.sok`, including checks that each board is a
  uniform bounding box, that no remaining wall lacks a non-wall
  neighbour, and that neighbour adjacency is unchanged from the
  source. Result: PASS, no mismatches on
  any of the 52 levels.
- Repo parser/core (`check_repo_core.js`): every level loads through
  `sok/parse.js` + `structureSok`/`levelAt` in `sokoban/core.js`
  (worker present, crates == dests enforced by `verify`), and structured
  wall/goal/crate/worker coordinates match the trimmed source boards exactly;
  exterior spaced-away fill reads as void cells. Result: PASS for all 52.
- Regeneration: file→file, stdin→stdout (HTML on stdin), and
  directory-of-`.txt` inputs all reproduce `level-data/auto52.sok` byte-for-byte
  (sha256 `d7998b65986d5e5770c6398cea55dae0a239296426e63a0edb042fede917c556`).
  Malformed inputs (garbage, unknown tile, crate/goal mismatch, empty)
  each exit 1 with a clear message.
- `deno check auto52/transform.js` passes.

Not verified: solvability/solutions (the source carries none and this
conversion does not attempt them).

## Downloads (2026-12-13, UTC)

| file | bytes | sha256 |
| --- | --- | --- |
| `auto52/index.html` | 209815 | `26e5d67896baa9af73eaf599849eeb3b4b03757465ce34826d818d8e0a19dd43` |
| `auto52/soko001.txt` | 80 | `38e846505e0227327af598790e1afe9476053098c35a03c8aedd5b2784cf5a50` |
| `auto52/soko002.txt` | 80 | `7d0b3b4b5132bd76f751d75dd92a9006570609d195ba4dc7f5894c94bf6648cb` |
| `auto52/soko003.txt` | 80 | `d256feb71468b5919179b9de566e461b01a29379d4aaa86cca21f17e50d7c737` |
| `auto52/soko004.txt` | 80 | `942af240dbff025453d280aa1fd1c1d17ffcc9a4f0cc8a8b5c1b04c789b4fe76` |
| `auto52/soko005.txt` | 80 | `3ec33c17f162777909043a7a8ee3b33834ae1a1ab0711acd8b66dc3df6ee47b0` |
| `auto52/soko006.txt` | 80 | `801fa652fb54524390a5a93803fb61dcf03d21975e53a98b20c72857799596d7` |
| `auto52/soko007.txt` | 80 | `63c3c347f66b66e854d6fcf50db6c030684ca44ee8dd19c569d0cee18a1f898f` |
| `auto52/soko008.txt` | 80 | `2954aab27243f2461909fa13872ded9700801a40acbeb0a9f1a1ac4b68b5c220` |
| `auto52/soko009.txt` | 80 | `421f2d86ee7e8a5ac446638e07f5d3e47aab7ef430d588925b6b9fe21ee18d7e` |
| `auto52/soko010.txt` | 80 | `44e628d7c0e99486697bd2e6b4326db2786591501314eb51584d4d6b444f1bd0` |
| `auto52/soko011.txt` | 80 | `1395efd51bb754ea0a96c79ce12a6418818a4a81c9499c48e8a505c31c99de08` |
| `auto52/soko012.txt` | 80 | `a222596d129e89e916c42c48843cc6ab17d66c663dc092b5fdffc22da3cc6976` |
| `auto52/soko013.txt` | 80 | `99bf63c86677e91415e46e4637500790e38a5529834a339c0201d0ba1fc1a86d` |
| `auto52/soko014.txt` | 80 | `c444b98b9d119d556072aac484bdfa1e409754565f177608a681a7ca3e19c0ab` |
| `auto52/soko015.txt` | 80 | `48d075fdf1597e08261167928daff835e4d9965dba20730a9ea8299b2a6bea7b` |
| `auto52/soko016.txt` | 80 | `22a2e946e444cce34f6346eef1a73579aad7e6c8ff2b3307b3463a3579e2087c` |
| `auto52/soko017.txt` | 80 | `5de532f779b9cbe0d28028c112083c229c4dd1939772a17bfe5f92bf19612dd9` |
| `auto52/soko018.txt` | 80 | `48a02e32105cdcc2dea32768dfa9ab7bac0b47e7d69746f75f8194d492d4710a` |
| `auto52/soko019.txt` | 80 | `aa82297e21ce3f052451e75675550e252ea746548062e68906ae0fe2a3697a7e` |
| `auto52/soko020.txt` | 80 | `ca9317c8a5d3433a3f34ee5381adf6f52443a90fb96ddf44c32441a4296dfd5c` |
| `auto52/soko021.txt` | 80 | `2fa07213015d830d8dcfc386c1e5e3b2ed3416c076734b3a07bc113cddbf822f` |
| `auto52/soko022.txt` | 80 | `ea4652bdfc04565b6afbfdc2260fc4031c3ea222ea1daaf5cddbd43f50a3b8a9` |
| `auto52/soko023.txt` | 80 | `b5d7dd29c0fd7cb4dca3fa2c39a948cef9f2f3d3ab0afb46ef23e727052c0557` |
| `auto52/soko024.txt` | 80 | `adf7e4523ca9aefd8e55e1c057cec43a7dd60a948565f902e28021ba709e02fb` |
| `auto52/soko025.txt` | 80 | `87b7ea00856bc14f886c4b43bfd9823364c17643678a5a478a75a51c56caf88e` |
| `auto52/soko026.txt` | 80 | `8753c40085b3f02c254fe49ba96e3bf5dfb827b4102c6ae84d2e7ca6dbf0ec4f` |
| `auto52/soko027.txt` | 80 | `9dacb10c0c85d33040db32a4fe52f4e8f808f838eb1986e80015fb57db25d671` |
| `auto52/soko028.txt` | 80 | `24a351d1abe59619653182ab990d659873819210a34ffc7ca17e8532e0300099` |
| `auto52/soko029.txt` | 80 | `4a6359cd9cf8b9824ae15d484288355d218bd92fb5c10d032cc58328dc52fced` |
| `auto52/soko030.txt` | 80 | `23d0a55647c57642581b54847ceeb4fefe4e140b7309dd2c901fe0d33216d501` |
| `auto52/soko031.txt` | 80 | `c8ab4473f088cab63fbd7407938a3adbb39940e0617a651ead7b944eeafc49aa` |
| `auto52/soko032.txt` | 80 | `bcd699ccc4501d714f80c4fc8d42e06b844180554fd32338d445c14e7cd53623` |
| `auto52/soko033.txt` | 80 | `3f7347393c2532a0c10af6dced0a86da4a4f8e5250cd2b537d2a8e30e9eaa98a` |
| `auto52/soko034.txt` | 80 | `3991eb648946e76e6fb3eb3fe9be7386829b13361904b68e4b66e27ccb1c2416` |
| `auto52/soko035.txt` | 80 | `ec543805d5aa9a4a7ba99be6073728e379b90db39b9d595ab5315c1c3a748667` |
| `auto52/soko036.txt` | 80 | `5614fb2b1fcbd1c0b84f15639dbec60a150f93c4b9f12dd983522343a3bc8364` |
| `auto52/soko037.txt` | 80 | `c84f6456ca5601fea2b2805f1ee05240e07ee6306ff24ac680b9608a5ce8d281` |
| `auto52/soko038.txt` | 80 | `83cafede103deb8509d480c52bcd106fcc214ede0648a3758526f368f0fb1d87` |
| `auto52/soko039.txt` | 80 | `14b5d80514faff07f2c70672efa6c4783d5b9c6b078edc3702752734a9df13f0` |
| `auto52/soko040.txt` | 80 | `33cc1c67c8382a98c702b9319cead46db07d1dc9c0347547b1e227a307b18e8b` |
| `auto52/soko041.txt` | 80 | `ed23d4c5d05e37666cbb043dc512c325881696107ab1ae13c051e7f22bd3daa5` |
| `auto52/soko042.txt` | 80 | `7078973165a04718e312f2902bf2796811dd48435d03ea16651b2b7f6f05b84d` |
| `auto52/soko043.txt` | 80 | `914229769edd4add2190dfff246c15565f0644af3dfe96100b262b0e31bb1918` |
| `auto52/soko044.txt` | 80 | `351fd8ac6820cc85e7badce49da19d16cb6abd68563ab0b25711c4378947457d` |
| `auto52/soko045.txt` | 80 | `6ca47dc7be0e7cf81b1b2628bd086484507c3378ef6f8cf61547057d5405f78b` |
| `auto52/soko046.txt` | 80 | `f3753a691e3540fdbd7c0ea8c04022b25afc56ab8faef706079f078dba30486c` |
| `auto52/soko047.txt` | 80 | `214eae58bd6ec35ac5f8594442627f9be62450beac91b49b81f6d286a2af5fde` |
| `auto52/soko048.txt` | 80 | `6949453a8cc1860725fcd507cec4aea9e9aef30cee8740f00551f3bcd676a646` |
| `auto52/soko049.txt` | 80 | `4591615d424109595fb7ef9285754491cfb89900dfee533c722349a8fd61209b` |
| `auto52/soko050.txt` | 80 | `1930a02779372cf26501ad4fecbe49c9ead456040d0342ec7398646a9399e6df` |
| `auto52/soko051.txt` | 80 | `b3665aa8b31bd6c9bb92864498b614a627bb90015d1360a877ba07a22cd0880d` |
| `auto52/soko052.txt` | 80 | `e84f4d99d0a989cd6c04dd222f8c79c8fe0bc8312c518c005c74083b53de868e` |
| `auto52/image/p_bag.gif` | 1642 | `0fa25036408941edd243aa1b3fa8781acfa05fc1c0cd6859a328365cecda7434` |
| `auto52/image/p_bag_goal.gif` | 1652 | `422d2b2e452eb20984eb50be70994e0e48037b5bca9ffdf5c9a7f93cfd0cc0db` |
| `auto52/image/p_block.gif` | 1649 | `27dc4b03b66e1f2a386e6e54fbba6ebd360f8e7c41d7eb4f85875fb8e763b82a` |
| `auto52/image/p_goal.gif` | 1612 | `e89825a2a4377b4d2439289c479bebd9f08b48f6cf6a1b63bd5e1c87d08e72b8` |
| `auto52/image/p_man.gif` | 1669 | `1e6a10727a50d4093f667a9ed556c35c34de2bd77eb26d0176b22651d83c40f1` |
| `auto52/image/p_man_goal.gif` | 1675 | `4bd68ee4951cc49a1c8612ad3bb0f42e589e966618a27a47eefa568298f83494` |
| `auto52/image/p_space.gif` | 1600 | `071931020c46244e7c72eeec68c594da6f20cfb87cb237a42f3c6de6906788da` |
