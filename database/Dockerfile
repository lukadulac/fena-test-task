# One-shot image used by the "migrate" service in docker-compose.yml:
# applies pending Prisma migrations, then seeds missing data, then exits.
# The same `prisma migrate deploy` step would run in CI/CD before a production deploy.
FROM node:22-slim

# Prisma's schema engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.34.9

WORKDIR /app

# Install only the database workspace (and what it depends on).
# Other workspaces' package.json files are copied only so the lockfile matches.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY shared/package.json ./shared/
COPY database ./database
RUN pnpm install --frozen-lockfile --filter @fena/database

WORKDIR /app/database
CMD ["sh", "-c", "pnpm db:deploy && pnpm db:seed"]
