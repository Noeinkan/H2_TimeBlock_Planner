.PHONY: dev test build up down logs backup restore

dev:
	npm run dev

test:
	npm test

build:
	npm run build -w apps/web

up:
	docker compose -f deploy/docker-compose.behind-proxy.yml up -d --build

down:
	docker compose -f deploy/docker-compose.behind-proxy.yml down

logs:
	docker compose -f deploy/docker-compose.behind-proxy.yml logs -f

backup:
	bash deploy/backups/backup.sh

restore:
	bash deploy/backups/restore.sh $(FILE)
