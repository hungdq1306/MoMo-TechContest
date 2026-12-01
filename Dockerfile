# syntax=docker/dockerfile:1

# Stage 1: Build frontend static bundle (production live mode, khong mock)
FROM node:26.13.1-slim AS web-builder
WORKDIR /workspace

RUN npm install -g pnpm@10.34.9

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .node-version ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

COPY apps/web apps/web
ENV VITE_API_BASE_PATH=/api/v1
ENV VITE_API_MODE=live
RUN pnpm --filter @can-mua/web build

# Stage 2: Build Python backend environment tu uv.lock (khong copy .venv may dev)
FROM python:3.11.6-slim-bookworm AS api-builder
COPY --from=ghcr.io/astral-sh/uv:0.11.8 /uv /uvx /bin/
WORKDIR /app/apps/api

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

COPY apps/api/pyproject.toml apps/api/uv.lock apps/api/.python-version ./
RUN uv sync --frozen --no-install-project --no-dev

COPY apps/api/app ./app
RUN uv sync --frozen --no-dev

# Stage 3: Minimal production runtime image (single container, single origin)
FROM python:3.11.6-slim-bookworm AS runtime
WORKDIR /app/apps/api

ENV PATH="/app/apps/api/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    APP_ENV=production \
    STAGE=mvp \
    STATIC_DIR=/app/static \
    PORT=8000

COPY --from=api-builder /app/apps/api/.venv /app/apps/api/.venv
COPY --from=api-builder /app/apps/api/app /app/apps/api/app
COPY --from=web-builder /workspace/apps/web/dist /app/static

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import os, urllib.request; p = os.environ.get('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{p}/api/v1/health', timeout=3)"

# --no-access-log: access log cua uvicorn in ca query string & IP; app da tu ghi log toi thieu (can_mua.access).
# IP client sau proxy hosting: dat TRUST_PROXY_HEADERS=true (app tu doc X-Forwarded-For).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
