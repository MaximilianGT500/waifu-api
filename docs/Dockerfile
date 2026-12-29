# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app/docs
COPY docs/package.json docs/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY docs/ ./
COPY openapi/WaifuApi.Web.json /app/openapi/
COPY CHANGELOG.md /app/
ENV DOCS_URL=https://docs.waifu-api.invalid \
    API_BASE_URL=https://api.waifu-api.invalid \
    FRONTEND_URL=https://www.waifu-api.invalid \
    GITHUB_URL=https://git.waifu-api.invalid \
    APP_NAME=__WAIFU_APP_NAME__ \
    APP_TAGLINE=__WAIFU_APP_TAGLINE__
RUN npm run gen-api-docs && npm run build && sed -i 's/\r$//' docker-config.sh nginx.conf

FROM nginx:stable-alpine
ARG REVISION CREATED
RUN for try in 1 2 3; do apk upgrade --no-cache && exit 0; sleep 5; done; exit 1
COPY --from=build /app/docs/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chmod=755 /app/docs/docker-config.sh /docker-entrypoint.d/40-docs-config.sh
COPY --from=build /app/docs/build /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=6 CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1/"]
