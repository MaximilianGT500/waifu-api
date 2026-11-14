# syntax=docker/dockerfile:1
FROM golang:1.27-alpine AS build
WORKDIR /src

COPY go.mod ./
COPY . .
# go.sum is resolved (and verified against sum.golang.org) at build time. The module and build caches survive
# between builds, so a rebuild does not download every module again.
# -tags timetzdata embeds the time zone database, so the runtime image needs no tzdata package.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go mod tidy && \
    go mod verify && \
    CGO_ENABLED=0 GOOS=linux go build -mod=mod -trimpath -tags timetzdata -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.24
# No package downloads in this stage: the Alpine base image already contains the CA bundle
# (/etc/ssl/certs/ca-certificates.crt) and the server embeds its time zone data. A failing connection to the
# Alpine package mirror can therefore no longer break the build.
RUN addgroup -S app && adduser -S -G app -H -s /sbin/nologin app
WORKDIR /app
COPY --from=build /out/server /app/server
USER app:app
EXPOSE 8080
ENTRYPOINT ["/app/server"]
