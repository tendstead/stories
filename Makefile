.PHONY: deps update-deps fmt fmt-check check-local check app-check build up down
deps:
	npm ci --no-fund --no-audit
update-deps:
	npm update --save-exact
fmt:
	node_modules/.bin/prettier --plugin prettier-plugin-svelte --write '*.js' 'src/*'
fmt-check:
	node_modules/.bin/prettier --plugin prettier-plugin-svelte --check '*.js' 'src/*'
check-local: fmt-check
	npm test
check:
	docker build --target checks --progress plain .
app-check: check build
	bash postgres-check.sh
build:
	docker build -t stories:local .
up:
	docker compose up -d
down:
	docker compose down
