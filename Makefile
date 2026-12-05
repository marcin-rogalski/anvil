.PHONY: dev test typecheck verify

dev:
	pnpm exec electron-vite dev

test:
	pnpm exec vitest run

typecheck:
	pnpm exec tsc -b

verify: typecheck test