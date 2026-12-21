FROM node:24-slim AS build
# better-sqlite3 compiles from source on Linux
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM node:24-slim
WORKDIR /app
# TZ matters: the demo is seeded for "today", and the judges are in India.
ENV NODE_ENV=production MESSMATE_HOSTED=true MCP_MODE=mock DEMO_SIMULATE_ORDER=true TZ=Asia/Kolkata
COPY --from=build /app ./
USER node
EXPOSE 3000
CMD ["sh", "-c", "exec npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
