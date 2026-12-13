# Frontpage 2018 levels

Level data gathered from one site: Sokoban.dk's "The Frontpage 2018"
page, <https://sokoban.dk/previously-on-the-frontpage-2/the-frontpage-20182/>
(chosen from `more-levels.md`). The page is a 2018 diary of DrFogh
levels ("It's All Greek", Sokobet, seasonal pieces), each entry pairing
a rendered PNG with a downloadable `.txt` level file. Downloaded
2026-12-13 (UTC); byte sizes and sha256 of every download are listed
below, and a fresh re-download of all 118 files was compared
byte-for-byte against these copies (no differences).

## Contents

- `index.html` — the page, unmodified. Its `.txt` links, in page
  order, define the collection's level order.
- `txt/` — the 54 `.txt` files the page links, unmodified, mirroring
  their `wp-content/uploads/` paths. Most hold one board; a few are
  small collections (Sokobet-1 holds 29, ThreeThetas 3, BetaDelta-1 3,
  DeltaFinal / SigmaSmall / Get-Them-All-Inside-First / ETA-Combo2 /
  IAG-Combo 2 each): 91 boards in all.
- `image/` — the 63 PNG renderings the page references, unmodified.
  Kept as the second, visual representation of the same boards (and
  as evidence for what boards are only drawings, below).
- `transform.js` — Deno CLI converting the source to this repo's
  `.sok` format. See its header for the decoding and conversion rules.
- `../level-data/frontpage-2018.sok` — the converted collection (90 levels at
  the repo root, in page order): `# Sokoban`, `## Level N`, a
  per-level `:: Source:` line citing that level's `.txt` URL, and a
  fenced board. No solutions (the source carries none).

## Source format and cell mapping

The `.txt` files are YASC-style boards with metadata lines
(`Level:`/`Title:`/`Author:`/`Comment:`/`Date:`/`Skin:` ...). The
page's PNGs render the same boards cell for cell in per-level skins
(wall, floor, crate, goal, and worker tiles; outside-the-room drawn as
background), which fixes the mapping from evidence in the source
itself rather than from assumption (spot-checked visually against
several PNGs, e.g. Rho and Candle):

| source | `.sok` | meaning |
| --- | --- | --- |
| `#` | `#` (when kept; see below) | wall |
| `-` | space | floor or outside (see below) |
| space | space | floor or outside (only NiceCross pads with spaces) |
| `.` | `.` | goal |
| `$` | `$` | crate |
| `*` | `*` | crate on goal |
| `@` | `@` | worker |
| `+` | `+` | worker on goal |

Counts over all 91 source boards: 6751 walls, 8653 `-` cells,
1779 crates, 1779 goals, 91 workers; every board has exactly 1 worker
and crates == goals.

Outside/void handling: `-` (and space) is one source category that
splits by enclosure. Cells flood-connected to the board edge through
`-`/` ` are outside-the-room and become spaces that core's flood reads
as void; enclosed `-`/` ` cells are floor. Ragged rows are padded on
the right with `-` to the board's widest row before flooding, so a
short row reads as outside, matching the renderings. The four
Sokobet boards with a single enclosed `-` cell disconnected from the
worker (and HappyNewYear2019, sealed by wall bridging) keep it as an
unreachable ` ` fixture — phantom ground that renders as void
(checker audit: exactly 1 phantom fixture in each of Levels 1, 36, 48,
49, 61, tracing to a sealed source cell; play is unaffected).

Excess walls are spaced away ("just a wall, not a bunker"): a wall
cell is kept only if orthogonally adjacent to a walkable cell
(enclosed floor, goal, crate, or worker); deeper fill becomes a
space. Walls trace orthogonal paths: diagonal-only joints are bridged
by filling non-walkable corners, to a fixed point — 104 joints in 45
levels remain as genuine pinch points whose other corners are both
walkable. Every original walkable cell keeps the same wall/open
neighbours (except the outer-wall ring, below).

Outer wall: every level must have one. Where a walkable cell sits on
the trimmed board's boundary, a one-cell `#` ring is added around the
board — the edge was blocked void before and is blocked wall now, so
play is unchanged (one board here needs it: Level 2, Christmas2018,
the candle drawing whose flame crates sit on the boundary; without
the ring it rendered broken).

Selection: only standard boards are converted. A board with an entity
outside the worker-connected walkable component (crates passable) is
skipped and reported — none of the 91 needed it. PNG-only page
entries (drawings with no `.txt` grid anywhere, e.g. the reinvented
miniatures) are not converted: boards are never invented from
pictures.

Duplicates: the page links `2016/02/BigEuro.txt` and
`2018/09/BigEuro.txt`, which are byte-identical files; the converted
board is included once (first in page order), giving 90 levels.
Near-identical revision boards the author published as distinct
levels (e.g. the Beta/Delta and Epsilon combo boards, differing by
1–8 cells) are retained as published.

## Regenerate

From the repo root:

```sh
deno run --allow-read --allow-write frontpage-2018/transform.js
# stdin/stdout (byte-identical):
cat frontpage-2018/index.html | deno run --allow-read frontpage-2018/transform.js --input - --output - > level-data/frontpage-2018.sok
# from the snapshot directory instead of the page (also byte-identical):
deno run --allow-read --allow-write frontpage-2018/transform.js --input ./frontpage-2018 --output .work/frontpage-2018.sok
```

To refresh the source snapshot first, re-download the page and every
`.txt`/`.png` it links into `txt/` resp. `image/`, mirroring the
`wp-content/uploads/` paths.

## Verification performed

Checks were run from scripts in `.work/frontpage-2018-check/`
(evidence, not part of the deliverable):

- Independent comparison (`check_independent.py`, written separately
  from the transformer): expected boards re-derived from the `.txt`
  files in page order under the documented rules (enclosure flood,
  wall spacing, bridging, outer-wall ring, de-duplication), then
  compared cell-for-cell against `level-data/frontpage-2018.sok` — exact board
  strings, uniform row widths on disk, source lines, order — plus
  per-level neighbour-adjacency preservation and worker-component
  equivalence (every entity in the worker's component; no bridgeable
  diagonal joint left). Result: PASS, no mismatches on any level
  (54 linked files, 91 raw boards, 1 identical duplicate skipped,
  1 outer-wall ring added).
- Repo parser/core (`check_repo_core.js`): every level loads through
  `sok/parse.js` + `structureSok`/`levelAt` in `sokoban/core.js`
  (worker present, crates == dests enforced by `verify`), structured
  wall/goal/crate/worker coordinates match the `.sok` rows exactly;
  maximum size 32x25 (within `main.css` ranges: cols/rows 1–32,
  x/y 0–31); phantom-ground audit finds the 5 sealed single-cell
  fixtures counted above and no floor outside the walls. Result:
  PASS on all 90 levels (6662 walls, 1722 crates).
- Regeneration: file→file, stdin→stdout (page HTML on stdin), and
  snapshot-directory inputs all reproduce `level-data/frontpage-2018.sok`
  byte-for-byte (sha256
  `3c19d8a1c54f5c2bebef514d35f4ad48004bdd9d3c204ae69227c1be31610421`).
  Malformed inputs (garbage, unknown content, crate/goal mismatch)
  each exit 1 with a clear message.
- Re-download: all 118 snapshot files re-downloaded and compared
  byte-for-byte (no differences).
- `deno check frontpage-2018/transform.js` passes; `deno task test`
  passes.

Not verified: solvability/solutions (the source carries none and this
conversion does not attempt them).

## Downloads (2026-12-13, UTC)

| file | bytes | sha256 |
| --- | --- | --- |
| `frontpage-2018/index.html` | 144601 | `77c6b5903f91ae51bb291e906933d3a7f98aa42e4432921ffa4fb1b56cc64323` |
| `frontpage-2018/txt/2016/02/2018-03-17-BigPhiProbablyFinalVersion.txt` | 795 | `f81d795b0038afe3c26604c59529e86b8fba2e93ed6cb21eb91453cc8864b3fe` |
| `frontpage-2018/txt/2016/02/2018-04-01-Easter2018.txt` | 719 | `b555c358f26f8b7e34e757e2a443c88b21b3dc65b900b98d547033f71a40262e` |
| `frontpage-2018/txt/2016/02/2018-07-29-EpsilonRev.txt` | 701 | `adb9a06d588c3943865980a0c9223c68c677a37c5f485a939825da268d1f8c01` |
| `frontpage-2018/txt/2016/02/2018-12-02-BigTheta.txt` | 722 | `0f32db027f6b4f8758a12ada4b9778c8d031bcd3b0484459dda4709700edb280` |
| `frontpage-2018/txt/2016/02/2018-12-08-ThreeThetas.txt` | 1721 | `14b60547d9f91bf4d0a43b0ab34165a66bf65dfc4553e7bd54f8c7e8a79dce32` |
| `frontpage-2018/txt/2016/02/2018-12-16-Rho.txt` | 538 | `2773203520c08c373462f9043965a3306d4621c62fc713256a1ac3fffc4887cc` |
| `frontpage-2018/txt/2016/02/BetaJordi.txt` | 672 | `ffc35d6db5b88abd23149cf051e1232455e9b828229b3a093063118d8ac6e8be` |
| `frontpage-2018/txt/2016/02/BigEuro.txt` | 1006 | `7936126b6efc4e1243494638bb6abe47a6e664d9083a0fda0bfc4b09ee2c2211` |
| `frontpage-2018/txt/2016/02/Delta.txt` | 697 | `ce5abc4d4ae5b2c7538806297ce90047c30cfe1a2e8dbacc0ea971b40a962d02` |
| `frontpage-2018/txt/2016/02/DeltaFinal.txt` | 922 | `7246e3832dca68add79e52b874b00150a00347b9dbc777df3bcec1c58ccaf83c` |
| `frontpage-2018/txt/2016/02/DrFogh-Sokobet-1.txt` | 7841 | `785644e1f7637151e7eaa50fb55b4e608783bb215bb9a132233cb5521f440c96` |
| `frontpage-2018/txt/2016/02/It-Is-All-Greek-Xi.txt` | 675 | `017e689bbb0794e9715bd40a77f1b06c332f12f691d599d140102271b1af5424` |
| `frontpage-2018/txt/2016/02/Peta.txt` | 654 | `cf0fb7002b9cfb1f225af9638ba4568a87144cfcbf932d11b045ee62ea6e84ff` |
| `frontpage-2018/txt/2016/02/Phi.txt` | 610 | `b739fb5495816c13b88a22dfd5075768f8e65cbcac3297cc02e7482866856f8a` |
| `frontpage-2018/txt/2016/02/betarev.txt` | 746 | `ce270617f5ca09143894559740e6f4a4c3f684e7c7c3d1f1b9a1d17e89efdae2` |
| `frontpage-2018/txt/2018/01/2018-01-18-Omicron.txt` | 939 | `9ff86ce8b226a47cca1a9db3e5d2c457931d90efd2cca79472561a2705511657` |
| `frontpage-2018/txt/2018/01/2018-01-28-NiceCross.txt` | 623 | `a4e884e21015027d3597aeac4f43071936225bb0ea734d26c4ec6bca0a3840f3` |
| `frontpage-2018/txt/2018/02/2018-02-01-OmicronHard.txt` | 802 | `fb2b95bc261c8d2b6df3a99782a84574cee32ad5eadc33a9e0b0aaa9c04cebfb` |
| `frontpage-2018/txt/2018/02/2018-02-08-XiHard.txt` | 662 | `29851ff5f8fee631b45f3e0615bd2cdf44b42d9cc072e7c17e645b82ee4649d6` |
| `frontpage-2018/txt/2018/02/2018-02-14-Merry-go-round.txt` | 577 | `f4730092b73bf08472289ceaec93dcaef8626da171f94389e0e9deade41de0ed` |
| `frontpage-2018/txt/2018/02/2018-02-14-Tau.txt` | 558 | `ed4b30ccc54b62ba064430cc481173e31ec8d236c475c02eef2c455b05358dfb` |
| `frontpage-2018/txt/2018/02/20180226Ufo.txt` | 816 | `ff21118617bc020d5dcc408943b002cb8cb2c1525dba88579d4ce776da38aa18` |
| `frontpage-2018/txt/2018/03/2018-03-04-BigPhi.txt` | 902 | `666886e422a519ef6dd96aa4816ff887f55a6af62a3fbf97af310d218dc4961f` |
| `frontpage-2018/txt/2018/03/2018-03-06-BigPhiNew.txt` | 788 | `bdf1e009ea9286783122de7d285471188e3a6adde2d9a9223d32fb010a732835` |
| `frontpage-2018/txt/2018/03/2018-03-23-Blockhead.txt` | 663 | `5b8dfef4da442016eb283b3593749ec5c56f9920b01ba0f4b6c1ad413a2a65f2` |
| `frontpage-2018/txt/2018/03/2018-03-24-Chi.txt` | 804 | `89fe60f1836e91f6c4a9ba76f5737ebeb7d578ea02574186d60cbd408f4eeb80` |
| `frontpage-2018/txt/2018/03/2018-03-29-ChiRemade.txt` | 786 | `527747e32efcbc97d4f4b8c199f7b868b2b7fd84b1d03cb5f9db0e3f11cc3a71` |
| `frontpage-2018/txt/2018/03/2018-12-24-Christmas2018.txt` | 730 | `17442a6fe170327c0a974d6a577d1f8c5840ce906dd323f050b6de7b107e3fa7` |
| `frontpage-2018/txt/2018/04/2018-04-08-SigmaSmall.txt` | 772 | `336aeb23fb143c9ce6a497411596d3ee319c4d5a7803d42eae9672e54fb15962` |
| `frontpage-2018/txt/2018/04/2018-04-15-SigmaBig.txt` | 744 | `decfd81692468df5c3105e6bf14cd64be92a57928c137e92499986578bcfb902` |
| `frontpage-2018/txt/2018/04/2018-04-27-Tenerife.txt` | 553 | `a2017eda288053e1a4650f36fc448fefc185e24da53b906b9acb2eb55b318089` |
| `frontpage-2018/txt/2018/05/2018-05-05-BigLambda.txt` | 709 | `6c4d36143e9d66ecec61ed97dbfe7c80b6edf207d7a861654da9272fdc76a637` |
| `frontpage-2018/txt/2018/05/2018-05-11-Zeta.txt` | 607 | `4f26af364ec0aabca7a8753d28145316bb7fe033fcc2f3ed6c1425ccfe2a360d` |
| `frontpage-2018/txt/2018/05/2018-05-19-Psi.txt` | 675 | `553346190fe49861eba854d48aaae5bd37d27d4bdfe85124ee3629b96323e3f2` |
| `frontpage-2018/txt/2018/05/2018-05-27-Lambda.txt` | 747 | `f75cf530b69b6eb58fd69adaacd9faf95cc13f9497a99fa2cab9ef272aa049f4` |
| `frontpage-2018/txt/2018/05/2018-05-27-Pi.txt` | 772 | `11e226e1992ebe31d1c31ea3338345fb98df6259575d88b47755599c6ac45f21` |
| `frontpage-2018/txt/2018/06/2018-06-02-Study56-L.txt` | 442 | `fe5def6e50e12d30b27332321b5623465ea9c107aa2ecc39283688e57710a1c9` |
| `frontpage-2018/txt/2018/06/2018-06-10-New-Pi-1.txt` | 1183 | `fb48d8fea2bed123d3d7c9a8b9261b5ae0fbc0f52f7d5cd774e62576d4766f7b` |
| `frontpage-2018/txt/2018/06/2018-06-16-Big-Gamma.txt` | 587 | `28c3e4401fe0c1f82f5848a5a4463bbbd377918054e2ad615964db76ede7d611` |
| `frontpage-2018/txt/2018/06/2018-06-23-Big-Upsilon.txt` | 627 | `e8ed3d8c9d9f12725475cfb310a04338afcde94aaca87ee440aa3888f8aa35fa` |
| `frontpage-2018/txt/2018/06/2018-06-30-Omega.txt` | 686 | `a75fb24f350f049eab184c1f8de44e5dbb54f1f925c65a3dfff9f6448c5e59e9` |
| `frontpage-2018/txt/2018/06/2018-07-21-Get-Them-All-Inside-First.txt` | 1166 | `0f336f4e41dd27a1edfff4ab871d404512e0d6e541def62200dc40b8a15458a7` |
| `frontpage-2018/txt/2018/06/2018-07-28-Epsilon.txt` | 678 | `67f72aaca238aee99121e835d6fb9259fee5b7ccc5ccb61ad2719866750c100b` |
| `frontpage-2018/txt/2018/06/3018-07-07-Gamma.txt` | 675 | `a623aaed5bc34b59c4a135a24b93d75f4afed985c59b5237b92a7133a157a1f3` |
| `frontpage-2018/txt/2018/08/BigPi.txt` | 560 | `af9f8d52b5c38af50f5ce5ff45fb819ca8851b2013c80cb2f6b30f72ce1e01e5` |
| `frontpage-2018/txt/2018/08/ETA-Combo2.txt` | 907 | `cd8abd0c93913fd5dbdeb050de9b6f7af8c4d4f8b1c2ea7fc90e0ef3184d6d7f` |
| `frontpage-2018/txt/2018/08/IAG-Combo.txt` | 969 | `a01670b0f4792c77c15f8dabf806e511340f993e0a6b86c983af39d8942f5545` |
| `frontpage-2018/txt/2018/08/Kapparev.txt` | 731 | `f022cd89c6355366b88bbcc5ada7cfdf24b13c14e9df61b512cf76dca52d7caa` |
| `frontpage-2018/txt/2018/08/NewEuro.txt` | 816 | `752b0761e20cfc980223ced84516296e0399d74865b1bea537ce3ce741b1754f` |
| `frontpage-2018/txt/2018/08/NewEuro2.txt` | 870 | `6e4f3d828525a2abb1cc35308de037d94d7cc70ca3b0e3e958eb741bfcbe5189` |
| `frontpage-2018/txt/2018/09/BigEuro.txt` | 1006 | `7936126b6efc4e1243494638bb6abe47a6e664d9083a0fda0bfc4b09ee2c2211` |
| `frontpage-2018/txt/2018/10/beta.txt` | 563 | `0efa4e83eb213c1c0c81336f5a5f83259ea42594992ee73d01b269ba6308584d` |
| `frontpage-2018/txt/2018/11/BetaDelta-1.txt` | 1238 | `e363ce89cf0a3a28d5f5a09da6d9b87d5b7dc33faae66d48e026a7c789af117d` |
| `frontpage-2018/txt/2018/12/HappyNewYear2019.txt` | 889 | `f41292523ceba15399f3af5820dbd8e4f6a779a219b2427c4982fe37b828cd1d` |
| `frontpage-2018/image/2016/02/2018-07-29-EpsilonRev.png` | 34062 | `04c868092ce004d2a1f61f14a3409b15efb3e3f41fd78e144f87ecc31ea1b96a` |
| `frontpage-2018/image/2016/02/2018-08-11-Kappa.png` | 46227 | `a8851f1f171868ceea039177bfdc595e804e0516bd95795106476c0006d4e7f9` |
| `frontpage-2018/image/2016/02/2018-12-08-Theta.png` | 35676 | `441dd08da9189fc93c89a5aaa9bd80b9f77918cfecb0946bdc56b44527576d44` |
| `frontpage-2018/image/2016/02/2018-12-16-Rho.png` | 36808 | `ee3fefcf49f1eff57657c953c893960d995bff7ccde4dd69c978eeabbd584564` |
| `frontpage-2018/image/2016/02/BetaJordi.png` | 14680 | `3ca0b826a5a880835feb41685a2584eed38a670512886bb8b208cdb05b5366a1` |
| `frontpage-2018/image/2016/02/BigPsi2.png` | 98438 | `20c5483637363757bf4f0daaa2608c8feff402d012694338bc25319cde9d68f7` |
| `frontpage-2018/image/2016/02/BigTheta.png` | 26828 | `699d99131084a003e85ce9092df7d4dd46ed7217392da113e57515a2f46d31b7` |
| `frontpage-2018/image/2016/02/Christmas-Tyge-Fogh-2017-YASC.png` | 8858 | `cd0d8ecfb9cbff7658337685c6dfa6a86d51444592ba0cb9b41017bbebadb39b` |
| `frontpage-2018/image/2016/02/Cross2.png` | 10995 | `4053d2abf8db890704f21ea1ded3df2a3335719432dd5e478c628f2525d9441d` |
| `frontpage-2018/image/2016/02/Delta.png` | 516557 | `7d885298c251c5e63abeb0a8a2c945666fc2a39ed9a5aeacf297b39ba7279233` |
| `frontpage-2018/image/2016/02/FromBetaToP.png` | 19538 | `081f6a4f4431a536a727ed3c96cea3578a0c1414703b119821a9c1c12f03a145` |
| `frontpage-2018/image/2016/02/NewEuro.png` | 85920 | `5681cb3a5b44ffd2e64f54242f1cb734a191d793c8736f608ed7b1cea03d0378` |
| `frontpage-2018/image/2016/02/Phi.png` | 103359 | `84d615312854927254d6329d56ea46b606fb7bcf50d494636b58db7a123edfef` |
| `frontpage-2018/image/2016/02/Upsilon.png` | 15886 | `119beca83930e69177362d1e6d606f22f12b1bb7b7b7acb0471cd9a3174e7fea` |
| `frontpage-2018/image/2016/02/betarev.png` | 21304 | `f2cca48517939d848922dc5b6ab15c8d1fc36b8499b3de5a3c2d9dade3ec8c01` |
| `frontpage-2018/image/2016/02/bigeuro2.png` | 319824 | `5f2dd5aadc91b4a11acedd465eba8cffc278b4a2221807e89c15bba594af90b2` |
| `frontpage-2018/image/2016/02/deltarev3.png` | 516352 | `0c4263c4b60b6c3623cdfaf01884a429f6b4eb8c571b6cd93d9e4f59a90a496f` |
| `frontpage-2018/image/2018/01/Xi.png` | 185720 | `bab51c6283e66f4b4122d9ddb9ecd39887044600c802c562552ef99240d2ad50` |
| `frontpage-2018/image/2018/02/BigPsi.png` | 70286 | `59ccf35fee17c165e94a00a168174819351d7b2b8c86b0028aed3c411d216fe5` |
| `frontpage-2018/image/2018/02/Nebula02.png` | 142209 | `a96dbc65fa2401d7210d1a71887bcd2eafcfc7d47a6c45fd8c58e5c62f572704` |
| `frontpage-2018/image/2018/02/OmicronRev2.png` | 87979 | `cec280a69d69a4cebd6fb01cba1984558c800640ab0c8ba01282ca3c795a32b5` |
| `frontpage-2018/image/2018/02/Reinvent1.png` | 98077 | `a6fd7da47a1c570881518d5c1d7935b58351588526879596745d47d93dbcff80` |
| `frontpage-2018/image/2018/02/Tau.png` | 10836 | `2b2e78426c59db616f6a9faa64c6a18f3b47b339ed9acf1677eda3114c826e8b` |
| `frontpage-2018/image/2018/02/XiHard.png` | 23556 | `e121882210c2ae4a7181af5d3b6c6aceba1678229ced7b52386bfd94760df0a5` |
| `frontpage-2018/image/2018/02/merry-go-round.png` | 6574 | `df3c189fa6c6b659482dae038a989f85bca9e78be462677b8f351f9de5305b45` |
| `frontpage-2018/image/2018/02/reinvent3.png` | 31497 | `05d3beac6d2cee8d69b7e23a185d53f99aec14a7061a0447ba3d1517e61e9b99` |
| `frontpage-2018/image/2018/02/reinvent4.png` | 3195 | `b610918276089167ad5c30217f7f90029561f02109f966608dab9a099a33ad01` |
| `frontpage-2018/image/2018/02/ufo.png` | 25518 | `277b35157e5ee0335efac5a12588c4393a1b7f6e4bf887c8f2c412f1056dc3c9` |
| `frontpage-2018/image/2018/03/BigCrippledPsi.png` | 69538 | `60e6d720d5fe65c52d7be8efe6acc7b8d208e175499d6505bb42b324a9ac902b` |
| `frontpage-2018/image/2018/03/BigPsiNew.png` | 75070 | `3e02b6a18036ac9b3de2d2ee2197212549beee31d5ce269b88b2f8c3f62b2c2c` |
| `frontpage-2018/image/2018/03/Blockhead.png` | 22135 | `81a4a917d83d41e0f558e90d5dfddf5445162e4b3cd5fb58105a8d09c1ff554d` |
| `frontpage-2018/image/2018/03/Candle.png` | 36536 | `cf9389d5427543e7bbebcc492a65aa07009b1560e1e929b645410749f0492796` |
| `frontpage-2018/image/2018/03/ChiNoFlaw.png` | 32701 | `f17ba66130b5a0277ab98a3838c5b073c40a0c56e5dcc717de952e08f93760a5` |
| `frontpage-2018/image/2018/03/Easter2018.png` | 283279 | `6d18ee1fff8ec247790190d6bfbd1c13fe60b517bfc3bbfe2268f351b5e97dbb` |
| `frontpage-2018/image/2018/03/chi.png` | 26990 | `e439c47e49c3cd0a8b8cc134655535ce81c66c689b24432ac211c80f2d64bd96` |
| `frontpage-2018/image/2018/04/BigLambda.png` | 215293 | `f499a88a11535a084af4346bdb8858abe469ab74085af4fd521cf5d4bb6cdc4b` |
| `frontpage-2018/image/2018/04/SigmaBig.png` | 41145 | `033c15f6209bb3bfdc3ed0d39127dba92d54d9d319352efca0014d3f4e736dd0` |
| `frontpage-2018/image/2018/04/Tenerife.png` | 195363 | `c7e28f2145a710887b2f0b9d29d360acdd3e5009f179973028e3d3cf2d68cfbb` |
| `frontpage-2018/image/2018/05/2018-05-27-Lambda.png` | 192327 | `20a2e6d331e9890ee3557501053818dfa2a67a3cc72aa1fca5ffb690d434f4c6` |
| `frontpage-2018/image/2018/05/2018-05-27-Pi.png` | 29692 | `ed166386afd658bf22a36c5b901b5d0492e2bdbd8810d3c90f44158e6e2dfe14` |
| `frontpage-2018/image/2018/05/Psi.png` | 408960 | `cf9aeb2e33d6e5bd3c215a2a7d24e986dcea587db7cc22417ce1ad876a27f317` |
| `frontpage-2018/image/2018/05/zeta.png` | 638897 | `1513e0529c7c6d4b3c5e41b61a696bec9ef3cd8ecbb4437cd0d35f95f2e28c3e` |
| `frontpage-2018/image/2018/06/2018-06-16-Big-Gamma.png` | 16678 | `3a3820c5d8ccec7aeb5b01911eb16df253786beac0a10bc6f03fd34739d0a5c3` |
| `frontpage-2018/image/2018/06/2018-06-23-Big-Upsilon.png` | 26157 | `59492bc0b2ab2d0d4249b0c5c782f409ca237fd1665db79a299ece5b68fbce79` |
| `frontpage-2018/image/2018/06/2018-06-30.png` | 27226 | `0ebdccb50df2b15f4a45fbc2760b983a54ebb5e5c7a7103311a938a3d8f4060a` |
| `frontpage-2018/image/2018/06/2018-07-07.png` | 119202 | `e3de37d76abca3deb87caccb21fc65860f921ed3d55bb9fd0d21ad9575f66a84` |
| `frontpage-2018/image/2018/06/2018-07-21-AllIn01.png` | 37113 | `330ac0ad24d064588ca21671a7f315f05b706f819f0db8610c92f64c7481762f` |
| `frontpage-2018/image/2018/06/2018-07-21-AllIn02.png` | 67536 | `8154521ffaaf922deeb79e09778c6e724af6095faa0e29ad30ed17a184278ce5` |
| `frontpage-2018/image/2018/06/2018-08-04-Eta.png` | 16496 | `72b46173735a3a066f6d5792b30baeeb1a96d985d9e0c0d06baa3195de166fd2` |
| `frontpage-2018/image/2018/06/PiSecondVersion.png` | 26130 | `ee4831a5f941f6fe6d3006f5aafcd0f30f3ee18e78e2e991d2ec9913f37ed429` |
| `frontpage-2018/image/2018/06/PiSecondVersionCrossed.png` | 119503 | `1aed549f4c7eda871886bc86305e42a87ca2750c6c7b086b598f971169c7cafe` |
| `frontpage-2018/image/2018/06/Study56-L.png` | 7886 | `fb71c7657370aa9f52218655fd77531255f7689837bad9d576c08a225e918216` |
| `frontpage-2018/image/2018/07/2018-07-28-Epsilon.png` | 72669 | `6cc2584ce5ccc40a716656ab6596a61f907f85c9f944a986d895c8443c1d175f` |
| `frontpage-2018/image/2018/07/IAG-Eta.png` | 17494 | `136d7ea7aed794de7cb1b1603414bbca845766c6639cb52fc5aaca31fba62f11` |
| `frontpage-2018/image/2018/08/2018-08-03-EpsilonRevV2.png` | 60184 | `731911f295463bb9ea5a4c9dbb7d25b26194000036b97db04816e1a7884aa9d5` |
| `frontpage-2018/image/2018/08/BigPi.png` | 13416 | `d21000d5600f0b09d91ec757fe10e6dac192ef54015ea8080192e283f2a4366a` |
| `frontpage-2018/image/2018/08/KappaRev.png` | 30205 | `bf09f8409ae12240a8c0ed9084be78da38a70f9e1e1b1ed3d1b8bd7692a6ac5e` |
| `frontpage-2018/image/2018/08/NewEuro2.png` | 61192 | `824dd6af4e151864504caf46ae595b640c6b978ea0cc6148d21e9fc50989911b` |
| `frontpage-2018/image/2018/08/Qqwref.png` | 16911 | `3c757f63333b50eed0c458761476730682b9999374b941627d3dc97897fe3be9` |
| `frontpage-2018/image/2018/09/BigEuro.png` | 326774 | `793288c3baead30059b05f7ae042b2f66ec2e42d227784344498e892c79df44d` |
| `frontpage-2018/image/2018/10/beta.png` | 15457 | `7823e63dc05f70863d0d758aeded249f8dc0875638d969f815402174511269a6` |
| `frontpage-2018/image/2018/11/BetaRev.png` | 19882 | `68131c00ed7b8aceebdfb4be019f6970fc7d3dd020ab6989d3ee8b2152330668` |
| `frontpage-2018/image/2018/11/DeltaRev.png` | 575364 | `b0220e9f84ec11f37a3f2e46911fce5418f874614f64ef54437b708f5056df5b` |
