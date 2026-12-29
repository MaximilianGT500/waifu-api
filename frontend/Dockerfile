# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build && sed -i 's/\r$//' docker-entrypoint.sh nginx.conf

FROM nginx:stable-alpine
ARG REVISION CREATED
RUN for try in 1 2 3; do apk upgrade --no-cache && exit 0; sleep 5; done; exit 1
COPY --from=build /app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chmod=755 /app/docker-entrypoint.sh /docker-entrypoint.sh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=6 CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1/config.js"]
ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
