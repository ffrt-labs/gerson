# Gerson

## Agent skills

### Issue tracker

Issues and PRDs live as GitHub issues in `ffrt-labs/gerson`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Verification

After implementing an issue, a feature or any non-trivial change, run the `verifier` agent (from the `verify-harness` plugin) before reporting the work as done, committing it as finished, or opening a PR. Give it the issue number or the request as written, plus a one-line summary of what changed. It runs the checks, drives the app with the recipe in `.claude/skills/verify/SKILL.md`, audits test changes, and returns PASS, FAIL or PARTIAL with evidence under `.verify/`.

- On FAIL or PARTIAL, fix the findings and run it again. Don't report the work as done in the meantime.
- Include its verdict table in your final report or PR body.
- If you can't start agents (for example, you are a subagent yourself), say so in your report so whoever started you runs the verifier.
- Skip it only for changes with no behaviour: docs, comments, typos.

## Commands

Run from the repo root. The app lives in `app/` (pnpm, Node version in `app/.node-version`).

- Install: `make install` (`pnpm install --frozen-lockfile` in `app/`)
- One test file: `cd app && pnpm exec vitest run src/path/to/file.test.ts`
- All checks: `make check` (typecheck, lint, unit tests; same as `pnpm check` in `app/`). The Stop gate and CI run this. It needs no model and no gitignored fixtures. There is no format check: the repo has no formatter.
- Separation smoke test: `cd app && pnpm test:smoke` (real demucs WASM on the fixture clip, under Node; opt-in via `GERSON_SEPARATION_SMOKE=1`, so `make check` skips it). Needs the model; CI runs it in the e2e job.
- Production-bundle check: `cd app && pnpm build && pnpm check:dist` fails if dev-only code from `src/dev/` reached `dist/`. CI runs it.
- Dev server: `make dev-safe` (Vite on http://localhost:5173, `--strictPort`)
- Browser tests: `make e2e` (Playwright, Chromium; same as `pnpm e2e` in `app/`). Pass flags with `E2E_ARGS`, e.g. `make e2e E2E_ARGS="--trace off"`. Specs go in `app/e2e/dev/` (served by `make dev-safe` on port 5174; dev-only routes like `/dev/playback`) or `app/e2e/preview/` (production build via `vite preview` on port 4174; service worker). A project's server starts only when its directory holds a spec. Needs Chromium: `cd app && pnpm exec playwright install chromium`, or set `PW_CHROMIUM_PATH` to one already installed.
- Seed data: `make seed` (no-op; the Library lives in the browser's IndexedDB/OPFS)

Gotchas:
- The separation model (`app/public/model/`, about 80 MB) and the `/dev/playback` stems (`app/public/dev-stems/`) are gitignored. Without the model, separation fails with a hash mismatch; `pnpm dev` warns about it, `make dev-safe` does not. See `wasm/README.md`.
- No personal data lives in the repo: user audio stays in the browser. `*.wav` and `*.mp3` are gitignored; don't commit audio. The one exception is the small generated fixtures in `app/public/fixtures/`, which `pnpm fixtures` regenerates (a unit test checks they match).
- There is no `.env`. Wrangler secrets would go in `app/.dev.vars`, which agents must not read.
- `.claude/harness.env` and `.claude/settings.json` are protected: the Stop gate flags changes to them.
