# Dev playback fixtures

Not checked in — `*.wav` is gitignored, and these are ~40 MB each.

The `/dev/playback` dev route (issue #23) uses four files here when they
exist: `vocals.wav`, `drums.wav`, `bass.wav`, `other.wav` — the same fixture
stems used by the `prototype/playback-harness` research prototype. Copy them
from there, or from any four same-length stems of your own:

```sh
cp ../../prototype/playback-harness/public/stems/*.wav .
```

Without them the harness falls back to the small committed stems in
`public/fixtures/stems/` (#100). Force either with `/dev/playback?stems=full`
or `/dev/playback?stems=fixtures`.
