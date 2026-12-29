# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY backend/ ./
RUN mkdir -p /out/tmp /out/etc/ssl/certs \
 && chmod 1777 /out/tmp \
 && cp /etc/ssl/certs/ca-certificates.crt /out/etc/ssl/certs/
ARG TARGETOS TARGETARCH
ARG VERSION=dev
ARG REVISION=
ARG CREATED=
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -tags timetzdata \
      -ldflags="-s -w \
        -X github.com/waifu-im/waifu-api/backend/internal/buildinfo.version=$VERSION \
        -X github.com/waifu-im/waifu-api/backend/internal/buildinfo.commit=$REVISION \
        -X github.com/waifu-im/waifu-api/backend/internal/buildinfo.date=$CREATED" \
      -o /out/app/server ./cmd/server

FROM scratch
WORKDIR /app
COPY --from=build /out/ /
COPY openapi/WaifuApi.Web.json /app/openapi.json
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 CMD ["/app/server", "healthcheck"]
ENTRYPOINT ["/app/server"]
