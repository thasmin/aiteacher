# use the official Bun image
# see all versions at https://hub.docker.com/r/oven/bun/tags
FROM oven/bun:latest AS base
WORKDIR /usr/src/app

# install dependencies into temp directory
# this will cache them and speed up future builds
FROM base AS install
RUN mkdir -p /temp/dev
COPY package.json bun.lock /temp/dev/
RUN cd /temp/dev && bun install --frozen-lockfile

# install with --production (exclude devDependencies)
RUN mkdir -p /temp/prod
COPY package.json bun.lock /temp/prod/
RUN cd /temp/prod && bun install --frozen-lockfile --production

# copy node_modules from temp directory
# then copy all (non-ignored) project files into the image
FROM base AS prerelease
COPY --from=install /temp/dev/node_modules node_modules
COPY . .

# [optional] tests & build
ENV NODE_ENV=production
ARG BUGSNAG_API_KEY
ENV BUGSNAG_API_KEY=$BUGSNAG_API_KEY
RUN bun run --bun build

# not sure why vite generates wrong css filename in root route only when building on Render
# RUN export CSS_FILENAME=$(grep 'global-' .output/public/.vite/manifest.json | head -1 | tr -d ' ' | tr -d '"') && \
#   echo "css filename $CSS_FILENAME" && \
#   sed -i "s#/assets/global-.\+\.css#${CSS_FILENAME}#" .output/server/chunks/_/ssr.mjs

# copy production dependencies and source code into final image
FROM base AS release
COPY --from=install /temp/prod/node_modules node_modules
COPY --from=prerelease /usr/src/app/.output .

# run the app
USER bun
EXPOSE 3000/tcp
ENTRYPOINT [ "bun", "run", "--bun", "server/index.mjs" ]