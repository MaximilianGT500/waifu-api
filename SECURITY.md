# Security

## Supported versions

Security fixes are released for the latest version. Update with `docker compose pull && docker compose up -d` after setting the new `VERSION` in `.env`.

## Report a problem

Please do not open a public issue. Use [private vulnerability reporting](https://github.com/MaximilianGT500/waifu-api/security/advisories/new) or write to support@lunoxia.de with the version, the steps to reproduce the problem and what an attacker gains from it.

## What the repository checks

- Every push: tests, a start of the complete stack, CodeQL for Go, TypeScript and the workflows.
- Every week: known vulnerabilities in the dependencies and in the published images.
- Published images carry a signed statement about their origin and a list of their contents:

```bash
gh attestation verify oci://ghcr.io/maximiliangt500/waifu-api-backend:latest --repo MaximilianGT500/waifu-api
```
