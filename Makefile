.PHONY: help install gateway simulator web dev all stop restart test typecheck build

.DEFAULT_GOAL := help

PORTS := 5173 5174 8787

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

stop: ## Kill any running processes on ports 5173, 5174, and 8787
	@for port in $(PORTS); do \
		if command -v lsof >/dev/null 2>&1; then \
			pids=$$(lsof -ti :$$port 2>/dev/null || true); \
			if [ -n "$$pids" ]; then \
				echo "Stopping process(es) on port $$port (PID: $$pids)..."; \
				kill -9 $$pids 2>/dev/null || true; \
			fi; \
		elif command -v fuser >/dev/null 2>&1; then \
			fuser -k $$port/tcp 2>/dev/null || true; \
		fi; \
	done
	@echo "Ports $(PORTS) are clear."

restart: stop dev ## Stop any running processes on 5173/5174/8787 and start all 3 services

test: ## Run all workspace Vitest suites
	npm test

typecheck: ## Run TypeScript typechecking across all workspaces
	npm run typecheck

build: ## Build all packages and apps
	npm run build
