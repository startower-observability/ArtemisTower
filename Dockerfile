# ArtemisTower Dockerfile
# Multi-stage build for optimized production images
# Uses Bun runtime for performance

# ============================================
# Stage 1: Base image with Bun
# ============================================
FROM oven/bun:1.1.38-alpine AS base

WORKDIR /app

# Install common dependencies
RUN apk add --no-cache \
    git \
    curl \
    ca-certificates \
    && rm -rf /var/cache/apk/*

# ============================================
# Stage 2: Install dependencies
# ============================================
FROM base AS deps

# Copy package files for dependency installation
COPY package.json bun.lockb* ./
COPY packages/*/package.json ./packages/
COPY services/*/package.json ./services/
COPY bridges/*/package.json ./bridges/
COPY cli/package.json ./cli/

# Create package directory structure
RUN mkdir -p packages/bus packages/config packages/core packages/logging packages/memory packages/vault \
    services/agent services/gateway services/orchestrator \
    bridges/discord bridges/telegram bridges/whatsapp \
    cli

# Move package.json files to correct locations
RUN for pkg in packages/*/package.json; do \
      dir=$(dirname $pkg); \
      name=$(basename $dir); \
      mv packages/$name.json $dir/package.json 2>/dev/null || true; \
    done

# Install all dependencies
RUN bun install --frozen-lockfile

# ============================================
# Stage 3: Build the application
# ============================================
FROM deps AS builder

# Copy source code
COPY . .

# Build all packages
RUN bun run build || echo "No build script, continuing..."

# ============================================
# Stage 4: Production runtime - Orchestrator
# ============================================
FROM base AS orchestrator

WORKDIR /app

# Copy built artifacts and dependencies
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/orchestrator ./services/orchestrator
COPY --from=builder /app/services/gateway ./services/gateway
COPY --from=builder /app/services/agent ./services/agent
COPY --from=builder /app/package.json ./

# Create non-root user for security
RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

# Create data directories
RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

# Environment
ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/health || exit 1

EXPOSE 3000

CMD ["bun", "run", "services/orchestrator/src/index.ts"]

# ============================================
# Stage 5: Production runtime - Gateway
# ============================================
FROM base AS gateway

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/gateway ./services/gateway
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3001/health || exit 1

EXPOSE 3001

CMD ["bun", "run", "services/gateway/src/index.ts"]

# ============================================
# Stage 6: Production runtime - Agent
# ============================================
FROM base AS agent

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/agent ./services/agent
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3002/health || exit 1

EXPOSE 3002

CMD ["bun", "run", "services/agent/src/index.ts"]

# ============================================
# Stage 7: Production runtime - Telegram Bridge
# ============================================
FROM base AS bridge-telegram

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/bridges/telegram ./bridges/telegram
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

CMD ["bun", "run", "bridges/telegram/src/index.ts"]

# ============================================
# Stage 8: Production runtime - Discord Bridge
# ============================================
FROM base AS bridge-discord

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/bridges/discord ./bridges/discord
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

CMD ["bun", "run", "bridges/discord/src/index.ts"]

# ============================================
# Stage 9: Production runtime - WhatsApp Bridge
# ============================================
FROM base AS bridge-whatsapp

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/bridges/whatsapp ./bridges/whatsapp
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

CMD ["bun", "run", "bridges/whatsapp/src/index.ts"]

# ============================================
# Stage 10: CLI
# ============================================
FROM base AS cli

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/cli ./cli
COPY --from=builder /app/package.json ./

RUN addgroup -g 1001 -S artemis && \
    adduser -S artemis -u 1001 -G artemis

RUN mkdir -p /app/data /app/logs && \
    chown -R artemis:artemis /app

USER artemis

ENV NODE_ENV=production
ENV ARTEMIS_DATA_DIR=/app/data
ENV ARTEMIS_LOG_DIR=/app/logs

ENTRYPOINT ["bun", "run", "cli/src/index.ts"]
