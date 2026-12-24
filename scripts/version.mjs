import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/
const V = '\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?'

const places = [
  ['.env.example', new RegExp(`(^VERSION=)(${V})`, 'm')],
  ['docker-compose.yml', new RegExp(`(\\$\\{VERSION:-)(${V})`, 'g')],
  ['frontend/package.json', new RegExp(`(^  "version": ")(${V})`, 'm')],
  ['frontend/package-lock.json', new RegExp(`(^  "version": ")(${V})`, 'm')],
  ['frontend/package-lock.json', new RegExp(`(^    "": \\{\\r?\\n      "name": "[^"]+",\\r?\\n      "version": ")(${V})`, 'm')],
  ['openapi/WaifuApi.Web.json', new RegExp(`(^    "version": ")(${V})`, 'm')],
]

const read = (file) => readFileSync(new URL(file, root), 'utf8')
const current = () => read('VERSION').trim()

const matches = (text, pattern) =>
  [...text.matchAll(new RegExp(pattern.source, [...new Set(`${pattern.flags}g`)].join('')))].map((match) => match[2])

const section = (version) => {
  const lines = read('CHANGELOG.md').replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => line.startsWith('## ') && line.slice(3).split(/\s/)[0] === version)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => line.startsWith('## '))
  const body = rest.slice(0, end < 0 ? undefined : end).join('\n').trim()
  return { heading: lines[start].slice(3), body }
}

const fail = (message) => {
  console.error(message)
  process.exitCode = 1
}

const check = () => {
  const version = current()
  if (!SEMVER.test(version)) fail(`VERSION: "${version}" is not a valid version`)
  for (const [file, pattern] of places) {
    const found = matches(read(file), pattern)
    if (found.length === 0) fail(`${file}: no version found`)
    for (const value of new Set(found)) if (value !== version) fail(`${file}: ${value} instead of ${version}`)
  }
  if (!section(version)?.body) fail(`CHANGELOG.md: no notes for ${version}`)
  if (!process.exitCode) console.log(`${version} everywhere`)
}

const set = (version) => {
  if (!SEMVER.test(version ?? '')) return fail('Usage: node scripts/version.mjs set <x.y.z>')
  writeFileSync(new URL('VERSION', root), `${version}\n`)
  for (const [file, pattern] of places) {
    writeFileSync(new URL(file, root), read(file).replace(pattern, (_all, before) => `${before}${version}`))
  }
  if (!section(version)) {
    const today = new Date().toISOString().slice(0, 10)
    writeFileSync(
      new URL('CHANGELOG.md', root),
      read('CHANGELOG.md').replace(/^(# .*\r?\n\r?\n)/, `$1## ${version} · ${today}\n\n`),
    )
    console.log(`CHANGELOG.md: add the notes for ${version}`)
  }
  console.log(`${version} set`)
}

const notes = (version = current()) => {
  const found = section(version)
  if (!found?.body) return fail(`CHANGELOG.md: no notes for ${version}`)
  console.log(found.body)
}

const title = (version = current()) => {
  const name = section(version)?.heading.match(/—\s*(.*?)(?:\s*·\s*\d{4}-\d\d-\d\d)?$/)?.[1]
  console.log(name ? `Waifu API ${version} — ${name}` : `Waifu API ${version}`)
}

const output = () => {
  const version = current()
  const [major, minor] = version.split('.')
  const lines = [
    `version=${version}`,
    `major=${major}`,
    `minor=${major}.${minor}`,
    `prerelease=${version.includes('-')}`,
  ]
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
}

const commands = { check, set, notes, title, output, get: () => console.log(current()) }
const [command = 'get', argument] = process.argv.slice(2)
if (Object.hasOwn(commands, command)) commands[command](argument)
else fail(`Usage: node ${fileURLToPath(import.meta.url)} [get|set|check|notes|title|output]`)
