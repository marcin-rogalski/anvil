.PHONY: dev build verify test lint typecheck format format-check e2e awaiting-backend knip contrast check-agents clean smoke install-local release canvas

dev:
	node .scripts/dev.mjs

build:
	node .scripts/build.mjs

verify:
	node .scripts/verify.mjs

test:
	node .scripts/test.mjs

lint:
	node .scripts/lint.mjs

typecheck:
	node .scripts/typecheck.mjs

format:
	node .scripts/format.mjs

format-check:
	node .scripts/format-check.mjs

e2e:
	node .scripts/e2e.mjs

awaiting-backend:
	node .scripts/check-awaiting-backend.mjs

knip:
	node .scripts/knip.mjs

contrast:
	node .scripts/check-contrast.mjs

check-agents:
	node .scripts/check-agents.mjs

clean:
	node .scripts/clean.mjs

smoke:
	node .scripts/smoke-release.mjs

install-local:
	node .scripts/install-local.mjs

release:
	node .scripts/release.mjs

canvas:
	node .scripts/build-canvas.mjs
