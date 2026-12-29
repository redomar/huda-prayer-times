// Run daily. Fetches once, checks, then saves. On any problem it exits with an error and leaves the last good file alone.
import { appendFile, readFile, writeFile, rename } from "node:fs/promises"
import { build } from "./times.mjs"

const SOURCE = process.env.MAWAQIT_URL || "https://mawaqit.net/en/m/huda-birmingham"
const OUT = process.env.OUT || new URL("./docs/prayer-times.json", import.meta.url).pathname

const res = await fetch(SOURCE, { headers: { "user-agent": "prayer-times-sync/1.0", accept: "text/html" }, signal: AbortSignal.timeout(30000) })
if (!res.ok) throw new Error("Mawaqit answered " + res.status)
const { data, odd, corrected, skipped } = build(await res.text())

const old = await readFile(OUT, "utf8").then(JSON.parse).catch(() => null)
const changed = Object.keys(data.days).filter((k) => old?.days?.[k] && String(old.days[k]) !== String(data.days[k]))
const now = new Date().toISOString()
const copy = res.headers.get("last-modified"), sourceUpdated = copy ? new Date(copy).toISOString() : null
const age = copy ? Math.floor((Date.now() - new Date(copy)) / 86400000) : null
const file = { source: SOURCE, checkedAt: now, sourceUpdated, columns: "fajr sunrise dhuhr asr maghrib isha | jamaah: fajr dhuhr asr maghrib isha", ...data }

await writeFile(OUT + ".tmp", JSON.stringify(file, null, 1).replace(/\[\s+([^\]]+?)\s+\]/g, (_, x) => "[" + x.replace(/\s+/g, " ") + "]") + "\n")
await rename(OUT + ".tmp", OUT)

const keys = Object.keys(data.days)
console.log(`Saved ${keys.length} days, ${keys[0]} to ${keys.at(-1)}. Jumu'ah ${data.jumuah.join(" and ")}.`)
if (changed.length) console.log("Changed since last time: " + changed.join(", "))
if (corrected.length) console.log("Clock change corrected: " + corrected.join(", "))

// The report: shown on the run's page, and kept as one GitHub issue by the workflow.
const day = (k) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(k + "T12:00:00Z"))
const today = now.slice(0, 10), soon = new Date(Date.now() + 31 * 86400000).toISOString().slice(0, 10)
const ahead = odd.filter((o) => o.key >= today)
const line = (o) => `- **${day(o.key)}, ${o.name} ${o.value}:** ${o.why}${o.key <= soon ? " ⚠️ within a month" : ""}`
const part = (title, rows) => (rows.length ? [`### ${title}`, "", ...rows, ""] : [])
const stale = age > 7 ? [`- Mawaqit gave a page made on ${day(sourceUpdated.slice(0, 10))}, so recent changes may be missing.`] : []
const report = [
    ...part("Problems reading Mawaqit", [...stale, ...skipped.map((x) => `- Left out ${x}`)]),
    ...part("Probably mistakes", ahead.filter((o) => o.kind === "mistake").map(line)),
    ...part("Big overnight changes to confirm", ahead.filter((o) => o.kind === "change").map(line)),
]
if (report.length) report.unshift("The website shows these times exactly as they are in Mawaqit. Please check them, and fix any mistakes in Mawaqit. This list updates itself every day.", "")
await writeFile(process.env.REPORT || new URL("./report.md", import.meta.url).pathname, report.join("\n"))
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, "## Prayer times to check\n\n" + (report.join("\n") || "Nothing looks wrong.") + "\n")
const urgent = [...stale, ...skipped, ...ahead.filter((o) => o.key <= soon).map((o) => `${o.key}: ${o.name} ${o.value} ${o.why}`)]
urgent.forEach((w) => console.log((process.env.GITHUB_ACTIONS ? "::warning::" : "Check soon: ") + w.replace(/^- /, "")))
console.log(`${ahead.length} times to check in the year ahead`)
