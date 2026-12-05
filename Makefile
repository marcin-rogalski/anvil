.PHONY: dev test typecheck verify

dev:
	pnpm --filter @anvil/desktop dev

test:
	pnpm --filter @anvil/core --filter @anvil/sdk --filter @anvil/ui --filter @anvil/desktop --if-present test

typecheck:
	pnpm exec tsc -b

verify: typecheck test