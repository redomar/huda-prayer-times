// Run daily. Fetches once, checks, then saves. On any problem it exits with an error and leaves the last good file alone.
import { readFile, writeFile, rename } from "node:fs/promises"
import { build } from "./times.mjs"

const SOURCE = process.env.MAWAQIT_URL || "https://mawaqit.net/en/m/huda-birmingham"
const OUT = process.env.OUT || new URL("./docs/prayer-times.json", import.meta.url).pathname

const res = await fetch(SOURCE, { headers: { "user-agent": "prayer-times-sync/1.0", accept: "text/html" }, signal: AbortSignal.timeout(30000) })
if (!res.ok) throw new Error("Mawaqit answered " + res.status)
const { data, warnings, corrected, skipped } = build(await res.text())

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
if (age > 7) warnings.unshift(`Mawaqit gave a copy that is ${age} days old, so recent changes may be missing`)
if (changed.length) console.log("Changed since last time: " + changed.join(", "))
if (corrected.length) console.log("Clock change corrected: " + corrected.join(", "))
;[...skipped.map((x) => "Left out " + x), ...warnings].forEach((w) => console.log((process.env.GITHUB_ACTIONS ? "::warning::" : "Check: ") + w))
