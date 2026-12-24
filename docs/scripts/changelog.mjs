import { readFileSync, writeFileSync } from 'node:fs'

const source = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')
const body = source.replace(/\r\n/g, '\n').replace(/^# .*\n+/, '')

const frontMatter = `---
id: changelog
title: Changelog
sidebar_label: Changelog
toc_max_heading_level: 2
mdx:
  format: md
---

`

writeFileSync(new URL('../docs/changelog.md', import.meta.url), frontMatter + body)
