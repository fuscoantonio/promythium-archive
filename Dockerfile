FROM node:24-alpine AS build

WORKDIR /src
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --ignore-scripts || npm install --omit=dev --ignore-scripts
COPY . ./
# Baked in at BUILD time: the client bundle has to carry the same value the server compares against.
ARG DEPLOYMENT_ID=dev
ENV NEXT_DEPLOYMENT_ID=$DEPLOYMENT_ID
RUN npm install --include=dev --ignore-scripts && npm run build

FROM node:24-alpine

ENV NODE_ENV=production PORT=3000
WORKDIR /app

COPY --from=build /src/.next/standalone ./
# Twice: `.next/static` seeds the named volume on its first mount, `.next/static-image` is what the
# entrypoint copies INTO that volume on every later start, so the previous builds' chunks stay served
# and a tab open across a deploy still loads.
COPY --from=build --chown=node:node /src/.next/static ./.next/static
COPY --from=build --chown=node:node /src/.next/static ./.next/static-image
COPY --from=build /src/public ./public
COPY --chmod=755 docker/entrypoint.sh /app/entrypoint.sh

# `.next` must be WRITABLE by the runtime user, or Next cannot write its fetch cache and every
# revalidate window buys nothing. Scoped to `.next` so the server code stays root-owned and read-only.
RUN mkdir -p /app/.next/cache && chown -R node:node /app/.next

# Nothing at runtime uses the bundled package managers, and they carried every fixable scanner finding.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-v*

USER node
EXPOSE 3000
CMD ["/app/entrypoint.sh"]
