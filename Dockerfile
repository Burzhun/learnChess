FROM node:24-bookworm-slim AS build
WORKDIR /app
ARG API_ORIGIN=http://127.0.0.1:3001
ENV API_ORIGIN=$API_ORIGIN NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm ci && npm run build && mkdir -p apps/api/node_modules

FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

FROM node:24-bookworm-slim AS api
WORKDIR /app/apps/api
ENV NODE_ENV=production PORT=3001 API_HOST=0.0.0.0
COPY --from=build --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/apps/api/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/api/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./dist
RUN mkdir -p data && chown node:node data
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
