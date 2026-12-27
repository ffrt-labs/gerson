# Agent/CI contract (verify-harness). The app lives in app/; these targets wrap
# its pnpm scripts so the Stop gate, CI and humans run the same commands.
-include .env

APP := app
DEV_PORT ?= 5173

.PHONY: install check dev-safe seed e2e

install:
	cd $(APP) && pnpm install --frozen-lockfile

# Typecheck + lint + unit tests. Offline; needs no model or gitignored fixtures.
# No format check: the repo has no formatter, and adding one would reformat
# every file. The separation smoke test is opt-in (pnpm test:smoke), so it
# never runs here.
check:
	cd $(APP) && pnpm check

# Vite dev server on a fixed port. The app is client-side only and every fetch
# is same-origin (model, wasm, dev stems), so dev mode has no real side effects.
# Bypasses the predev model warning; separation still needs the model (see
# wasm/README.md).
dev-safe:
	cd $(APP) && pnpm exec vite --port $(DEV_PORT) --strictPort

# Nothing to seed: user data lives in the browser (IndexedDB/OPFS).
seed:
	@echo "seed: nothing to do; the Library lives in the browser (IndexedDB/OPFS)."

# Playwright browser tests (Chromium). Boots its own servers on ports 5174
# (dev) and 4174 (preview build); see app/playwright.config.ts. Extra args go
# through E2E_ARGS, e.g. make e2e E2E_ARGS="--trace off e2e/dev/smoke.spec.ts".
e2e:
	cd $(APP) && pnpm e2e $(E2E_ARGS)
