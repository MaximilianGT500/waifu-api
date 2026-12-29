# syntax=docker/dockerfile:1
FROM nginx:stable-alpine
ARG REVISION CREATED
RUN for try in 1 2 3; do apk upgrade --no-cache && exit 0; sleep 5; done; exit 1
COPY --chmod=644 default.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 entrypoint.sh /etc/nginx/gateway/entrypoint.sh
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=6 CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:8080/__gateway/health"]
ENTRYPOINT ["/etc/nginx/gateway/entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
