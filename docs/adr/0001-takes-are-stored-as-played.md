# Takes are stored as played

A Take can be recorded at any Tempo and has to stay in sync when the Song's Tempo changes. We store the
audio exactly as it was played, together with its Tempo, start position and delay correction, and
stretch it only during playback and mix export. The alternative, converting each Take to the Song's 1x
Tempo when it is saved, would let it play exactly like a Stem, but it would permanently bake stretching
artefacts into the user's only copy.

## Considered Options

- **Convert to 1x when saving**: simpler playback, but lossy, and a Take recorded at 0.5x would be
  stretched twice to be heard at 0.5x again.
- **Play a Take only at its own Tempo**: best sound, but slow practice could never be heard at full
  speed.

## Consequences

- A Take plays at the Song's Tempo divided by its own, so its playback rate differs from the Stems'. A
  Take recorded at 0.5x and heard at 2x needs a rate of 4, outside the stretcher's clean 0.5x to 2x range.
- Speeding a Take up also shrinks its timing errors: 40 ms late at 0.5x is heard as 20 ms late at 1x. The
  Take shows its original Tempo so the user can go back to what they really played.
