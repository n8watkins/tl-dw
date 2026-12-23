// Fails on any high or critical advisory in the whole dependency tree, build
// tools included, unless osv-scanner.toml accepts it and the date there has not
// passed. npm audit has no way to accept one advisory for a while.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const accepted = new Map()
for (const entry of readFileSync('osv-scanner.toml', 'utf8').split('[[IgnoredVulns]]').slice(1)) {
  const id = entry.match(/^id = "([^"]+)"$/m)?.[1]
  const until = Date.parse(entry.match(/^ignoreUntil = (\S+)$/m)?.[1] ?? '')
  if (!id || Number.isNaN(until)) throw new Error('osv-scanner.toml: every entry needs an id and an ignoreUntil date')
  accepted.set(id, until)
}

const audit = spawnSync('npm', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const report = JSON.parse(audit.stdout)
if (!report.vulnerabilities) throw new Error(`npm audit gave no result: ${report.message ?? audit.stderr}`)

const blocking = new Set()
for (const { via } of Object.values(report.vulnerabilities)) {
  for (const advisory of via) {
    // A string names another package in this list, which has the advisory itself.
    if (typeof advisory === 'string') continue
    const id = advisory.url.split('/').pop()
    const until = accepted.get(id)
    const line = `${advisory.severity}: ${advisory.name} ${id} ${advisory.title}`
    if (until > Date.now()) console.log(`accepted until ${new Date(until).toISOString().slice(0, 10)}, ${line}`)
    else if (['high', 'critical'].includes(advisory.severity)) blocking.add(line)
    else console.log(`reported, ${line}`)
  }
}
for (const line of blocking) console.error(`BLOCKING ${line}`)
process.exit(blocking.size ? 1 : 0)
