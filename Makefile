.DEFAULT_GOAL := full
.PHONY: test-branding full lint test local

SCAFFOLD ?= scaffold
BRAND_NAME ?= go cinch
HIDE_UI_SUFFIX ?= false
USE_VBEN_LOGIN_ILLUSTRATION ?= false
LOGIN_ANIMATION_DURATION_MS ?= 2000
GITHUB_URL ?=
LOGO_PATH ?=
EMAIL_LOGO_URL ?=
PROJECT ?= pc-admin
OUTPUT_DIR ?= ..
DEMOS_DIR ?= $(CURDIR)/../demos
DEMO ?=
UI ?= $(if $(filter $(DEMO),tail-react art-eleplus-vue3 shadcn-react),$(DEMO),vben-antd-vue3)
HTTP_PORT ?= 3000
AUTH_PROXY_TARGET ?= http://127.0.0.1:8080
VITE_GLOB_API_URL ?=
VITE_GLOB_AUTH_API_URL ?=

ifeq ($(filter $(UI),vben-antd-vue3 vben tail-react tail art-eleplus-vue3 art shadcn-react shadcn),)
$(error UI must be vben-antd-vue3, tail-react, art-eleplus-vue3, or shadcn-react (or a supported alias))
endif

full:
	$(SCAFFOLD) new "$(CURDIR)" --output-dir="$(OUTPUT_DIR)" \
		--run-hooks=always --no-prompt --preset=full \
		"Project=$(PROJECT)" "ui=$(UI)" \
		'http_port=$(subst ','"'"',$(HTTP_PORT))' \
		'hide_ui_suffix=$(subst ','"'"',$(HIDE_UI_SUFFIX))' \
		'use_vben_login_illustration=$(subst ','"'"',$(USE_VBEN_LOGIN_ILLUSTRATION))' \
		'login_animation_duration_ms=$(subst ','"'"',$(LOGIN_ANIMATION_DURATION_MS))' \
		'brand_name=$(subst ','"'"',$(BRAND_NAME))' 'github_url=$(subst ','"'"',$(GITHUB_URL))' \
		'logo_path=$(subst ','"'"',$(LOGO_PATH))' 'email_logo_url=$(subst ','"'"',$(EMAIL_LOGO_URL))' \
		"VITE_GLOB_API_URL=$(VITE_GLOB_API_URL)" \
		"VITE_GLOB_AUTH_API_URL=$(VITE_GLOB_AUTH_API_URL)"

lint:
	$(SCAFFOLD) lint scaffold.yml

test: test-agents test-branding lint
	SCAFFOLD="$(SCAFFOLD)" python3 scripts/test-template.py

local:
	@set -eu; \
	project='$(DEMO)'; \
	case "$$project" in \
		''|.|..|*/*) \
			printf 'Usage: make local DEMO=<demos-subdirectory> [UI=<preset>] [HTTP_PORT=<port>]\n' >&2; \
			exit 2; \
			;; \
	esac; \
	target_dir="$(DEMOS_DIR)/$$project"; \
	selected_ui='$(UI)'; \
	case "$$selected_ui" in vben) selected_ui='vben-antd-vue3' ;; tail) selected_ui='tail-react' ;; art) selected_ui='art-eleplus-vue3' ;; shadcn) selected_ui='shadcn-react' ;; esac; \
	local_env_file="$$target_dir/.env.development.local"; \
	if [ "$$selected_ui" = 'vben-antd-vue3' ]; then \
		env_file="$$target_dir/apps/web-antd/.env"; \
		local_env_file="$$target_dir/apps/web-antd/.env.development.local"; \
	fi; \
	read_secure_key() { \
		awk ' \
			index($$0, "VITE_APP_STORE_SECURE_KEY=") == 1 { \
				print substr($$0, index($$0, "=") + 1); \
				matches++; \
			} \
			END { if (matches != 1) exit 1 } \
		' "$$1"; \
	}; \
	work_dir=$$(mktemp -d "$${TMPDIR:-/tmp}/pc-admin-fe-layout.XXXXXX"); \
	staging_dir="$$work_dir/generated"; \
	env_backup="$$work_dir/web-antd.env"; \
	mkdir -p "$$staging_dir"; \
	secure_key=''; \
	restore_state() { \
		status=$$?; \
		trap - EXIT INT TERM; \
		if [ -f "$$env_backup" ]; then \
			if ! cmp -s "$$env_backup" "$$env_file"; then cp -p "$$env_backup" "$$env_file"; fi; \
			restored_secure_key=$$(read_secure_key "$$env_file"); \
			if [ "$$restored_secure_key" != "$$secure_key" ]; then \
				printf 'failed to restore VITE_APP_STORE_SECURE_KEY in %s\n' "$$env_file" >&2; \
				status=1; \
			fi; \
		fi; \
		rm -rf "$$work_dir"; \
		exit "$$status"; \
	}; \
	trap restore_state EXIT; \
	trap 'exit 130' INT; \
	trap 'exit 143' TERM; \
	if [ -e "$$target_dir" ] && [ "$$selected_ui" = 'vben-antd-vue3' ]; then \
		test -d "$$target_dir"; \
		test -f "$$env_file"; \
		secure_key=$$(read_secure_key "$$env_file"); \
		if [ -z "$$secure_key" ]; then \
			printf 'VITE_APP_STORE_SECURE_KEY is empty in %s\n' "$$env_file" >&2; \
			exit 1; \
		fi; \
		cp -p "$$env_file" "$$env_backup"; \
	fi; \
	$(SCAFFOLD) new "$(CURDIR)" --output-dir="$$staging_dir" \
		--run-hooks=always --no-prompt --preset="$(UI)" \
		"Project=$$project" "ui=$(UI)" \
		'http_port=$(subst ','"'"',$(HTTP_PORT))' \
		'hide_ui_suffix=$(subst ','"'"',$(HIDE_UI_SUFFIX))' \
		'use_vben_login_illustration=$(subst ','"'"',$(USE_VBEN_LOGIN_ILLUSTRATION))' \
		'login_animation_duration_ms=$(subst ','"'"',$(LOGIN_ANIMATION_DURATION_MS))' \
		'brand_name=$(subst ','"'"',$(BRAND_NAME))' 'github_url=$(subst ','"'"',$(GITHUB_URL))' \
		'logo_path=$(subst ','"'"',$(LOGO_PATH))' 'email_logo_url=$(subst ','"'"',$(EMAIL_LOGO_URL))' \
		"VITE_GLOB_API_URL=$(VITE_GLOB_API_URL)" \
		"VITE_GLOB_AUTH_API_URL=$(VITE_GLOB_AUTH_API_URL)"; \
	if [ -f "$$env_backup" ]; then \
		cp -p "$$env_backup" "$$staging_dir/$$project/apps/web-antd/.env"; \
	fi; \
	rsync -a --checksum --delete \
		--exclude='.git/' \
		--exclude='.DS_Store' \
		--exclude='node_modules/' \
		--exclude='.pnpm-store/' \
		--exclude='dist/' \
		--exclude='.next/' \
		--exclude='.turbo/' \
		--exclude='.cache/' \
		--exclude='*.local' \
		"$$staging_dir/$$project/" \
		"$$target_dir/"; \
	if [ ! -e "$$local_env_file" ]; then \
		local_port='$(subst ','"'"',$(strip $(HTTP_PORT)))'; \
		if [ "$$selected_ui" = 'shadcn-react' ]; then \
			printf 'AUTH_PROXY_TARGET=%s\nPORT=%s\nNEXT_PUBLIC_APP_URL=http://localhost:%s\n' '$(subst ','"'"',$(AUTH_PROXY_TARGET))' "$$local_port" "$$local_port" > "$$local_env_file"; \
		else \
			printf 'AUTH_PROXY_TARGET=%s\nVITE_PORT=%s\n__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=preview-local.go-cinch.top\n' '$(subst ','"'"',$(AUTH_PROXY_TARGET))' "$$local_port" > "$$local_env_file"; \
		fi; \
	fi; \
	test ! -e "$$target_dir/$$selected_ui"; \
	if [ "$$selected_ui" = 'shadcn-react' ]; then \
		rm -rf "$$target_dir/.next/dev"; \
	fi

# Exercise real rendering with custom brands without touching local demos.
test-branding:
	SCAFFOLD="$(SCAFFOLD)" python3 scripts/test-branding.py

.PHONY: sync-agents test-agents
sync-agents:
	python3 scripts/sync-agents.py --demos-dir "$(DEMOS_DIR)"

test-agents:
	SCAFFOLD="$(SCAFFOLD)" python3 scripts/test-agents.py
