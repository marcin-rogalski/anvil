.PHONY: dev build verify test lint typecheck format format-check e2e clean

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

clean:
	node .scripts/clean.mjs