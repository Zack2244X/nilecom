# Nile Telecom production image: builds the web app, runs the API server that
# also serves the built frontend from a single port. SQLite database lives in
# the mounted /data volume (runbook paths are re-pointed via DATABASE_URL).
FROM node:24-alpine AS build
WORKDIR /app
COPY server/package.json server/package-lock.json server/
COPY web/package.json web/package-lock.json web/
COPY e2e/package.json e2e/package-lock.json e2e/
RUN cd server && npm ci --no-audit --no-fund
RUN cd web && npm ci --no-audit --no-fund
COPY server/ server/
COPY web/ web/
RUN cd server && npm run prisma:generate && npm run build
RUN cd web && npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl
COPY --from=build /app/server server
COPY --from=build /app/web/dist web/dist
RUN cd server && npm ci --no-audit --no-fund && npm run prisma:generate
ENV DATABASE_URL="file:/data/nile.db?connection_limit=1"
ENV WEB_ORIGIN=""
VOLUME ["/data"]
EXPOSE 4000
CMD ["sh", "-c", "cd server && node scripts/boot.mjs && node dist/server.js"]
