.PHONY: help install gateway simulator web dev all test typecheck build

.DEFAULT_GOAL := help

help: ## Show available targets
	@echo "Fingerboard 3-Service Platform"
	@echo ""
	@echo "Usage: make <target>"
	@echo ""
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install npm workspace dependencies
	npm install

gateway: ## Run @fingerboard/gateway (WebSocket + DSP host on 127.0.0.1:8787)
	npm run dev:gateway

simulator: ## Run @fingerboard/simulator (BLE force simulator on port 5174)
	npm run dev:simulator

web: ## Run @fingerboard/web (Trainer & Analytics UI on port 5173)
	npm run dev:web

dev: ## Run all 3 services concurrently (web + simulator + gateway)
	npm run dev:all

all: dev ## Alias for dev

test: ## Run all workspace Vitest suites
	npm test

typecheck: ## Run TypeScript typechecking across all workspaces
	npm run typecheck

build: ## Build all packages and apps
	npm run build
