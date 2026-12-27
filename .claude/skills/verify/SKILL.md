---
name: verify
description: Run Gerson and check a change in a real browser, saving screenshots and console output as evidence under .verify/. Use before committing a UI or audio change, before saying a change works, or when asked to verify, smoke-test or screenshot the app.
---
# Verify a change in the running app

Evidence goes in `.verify/<YYYYMMDD-HHMM>/` (gitignored). Never use real credentials; the app is client-side only, so `make dev-safe` has no outside side effects.

## 1. Checks first
- `make check` must pass. If the change touches a flow covered by e2e (Library import, `/dev/playback`, separation, PWA), also run `make e2e E2E_ARGS="--trace off"`.
- `make e2e` needs Chromium (`cd app && pnpm exec playwright install chromium`). If it is missing, say so and continue with step 2 only if a browser is available.

## 2. Boot the app
pnpm can't open its store lock inside the Claude Code sandbox, so `make dev-safe` fails there until pnpm's store directory is on the sandbox write allowlist; run this step outside the sandbox. In one shell command (a background server isn't reachable from a later command), start `make dev-safe` in the background, wait until `http://localhost:5173/` answers, run step 3, then stop the server.

```bash
mkdir -p .verify
make dev-safe > .verify/dev.log 2>&1 &
pid=$!; trap 'kill $pid' EXIT
until curl -sf http://localhost:5173/ >/dev/null; do sleep 0.5; done
node .claude/skills/verify/shoot.mjs / '/dev/playback?stems=fixtures'
```

## 3. Drive and capture
`shoot.mjs <path>...` opens each path in Chromium (autoplay allowed), waits for the network to settle, and writes `<slug>.png` plus `console.txt` (errors and warnings, per page) to `.verify/<timestamp>/`. It exits non-zero if any page logs a console error or fails to load. Set `VERIFY_BASE` to use another origin.

Pick the paths the change affects:
- `/`: the Library.
- `/player/<id>`: needs a song in the Library; import one first via the UI (the e2e spec `app/e2e/dev/library-persistence.spec.ts` shows how).
- `/dev/playback?stems=fixtures`: dev-only transport harness on the committed fixture stems. It opens on a "Load fixture stems" button, so the screenshot alone only proves the page renders. `globalThis.__gersonPlaybackHarness` has `snapshot()` (playing, position, context state) and `rms()` (output loudness; above 0 means not silent).

For an interaction the script doesn't cover (clicking Play, setting a loop), write a short Playwright script under `$TMPDIR`, or add an e2e spec if the behaviour should stay covered.

Look at every screenshot before reporting. Separation needs the model in `app/public/model/`; without it, report separation as UNVERIFIED rather than skipping silently.

## 4. Report
Per acceptance criterion: PASS, FAIL or UNVERIFIED, with the command, its exit code, and the screenshot path under `.verify/`.
