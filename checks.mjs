// Spots times that are probably typing mistakes. It only reports them: the times themselves are never changed.
const START = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"]
const JAMAAH = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]
const JAMAAH_START = [0, 2, 3, 4, 5]
const REACH = 3 // days looked at on each side
const SMALL = 4.5 // minutes: anything less isn't worth raising
const USUAL_CHANGE = 30 // minutes: jama'ah times often move by this much

export const clock = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0") }
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length >> 1; return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2 }

/**
 * What the days before, and separately the days after, say a value should be.
 * A real change (such as Isha moving for summer) agrees with one side. A typing mistake agrees with neither.
 */
function outOfLine(v, i) {
    const before = [], after = [], steps = []
    for (let d = 1; d <= REACH; d++) { if (i - d >= 0) before.push([d, v[i - d]]); if (i + d < v.length) after.push([d, v[i + d]]) }
    if (before.length < 2 || after.length < 2) return null
    for (let n = Math.max(1, i - REACH - 1); n <= Math.min(v.length - 1, i + REACH + 1); n++) if (n !== i && n !== i + 1) steps.push(v[n] - v[n - 1])
    const slope = median(steps)
    const left = median(before.map(([d, x]) => x + d * slope)), right = median(after.map(([d, x]) => x - d * slope))
    const a = v[i] - left, b = v[i] - right
    const near = Math.min(Math.abs(a), Math.abs(b)), back = v[i] - v[i - 1], on = v[i] - v[i + 1]
    const bump = back > 0 === on > 0 && Math.min(Math.abs(back), Math.abs(on)) >= 2 && Math.max(Math.abs(a), Math.abs(b)) <= 10 // goes up then down, or down then up
    if (a > 0 !== b > 0 || near < (bump ? 1 : 1.5) || Math.abs(a + b) / 2 < 2.5) return null
    // The two sides disagreeing means a real change happened here too, so trust the nearer one.
    const expected = Math.abs(left - right) > 10 ? (Math.abs(a) < Math.abs(b) ? left : right) : (left + right) / 2
    return { expected, by: Math.abs(v[i] - expected), score: near }
}

/** days: [{ key, starts: [6 minutes], jamaah: [5 minutes], offset }] in date order. offset = minutes ahead of UTC. */
export function findOdd(days) {
    const found = [], odd = new Set()
    // kind: "mistake" = probably a typo, "change" = a big jump someone should confirm
    const add = (i, kind, name, value, why) => found.push({ key: days[i].key, kind, name, value: clock(value), why })
    const series = (get) => days.map((d) => get(d) - d.offset) // ignore the clock change itself

    START.forEach((name, k) => {
        const v = series((d) => d.starts[k])
        // Worst first, then correct it in this working copy, so one mistake doesn't make its neighbours look wrong.
        for (let n = 0; n < days.length; n++) {
            let worst = null
            for (let i = 0; i < v.length; i++) { const o = outOfLine(v, i); if (o && (!worst || o.score > worst.score)) worst = { ...o, i } }
            if (!worst) break
            const { i, expected, by } = worst, d = days[i]
            v[i] = expected
            if (odd.has(i + ":" + k)) continue
            odd.add(i + ":" + k)
            if (by >= SMALL) add(i, "mistake", name + " start", d.starts[k], (Math.abs(by - 60) <= 4 ? "looks an hour out, " : "") + "probably about " + clock(expected + d.offset))
        }
    })
    JAMAAH.forEach((name, j) => {
        const v = series((d) => d.jamaah[j]), k = JAMAAH_START[j]
        const gap = days.map((d) => d.jamaah[j] - d.starts[k])
        for (let i = 1; i < days.length; i++) {
            const step = v[i] - v[i - 1]
            const next = i + 1 < days.length ? v[i + 1] - v[i] : 0
            const follows = Math.abs(gap[i] - gap[i - 1]) <= 5 // moved because its start time moved
            if (Math.abs(step) >= 5 && Math.abs(next) >= 5 && step > 0 !== next > 0 && Math.abs(v[i + 1] - v[i - 1]) <= 4) {
                if (!(follows && !odd.has(i + ":" + k))) add(i, "mistake", name + " jama'ah", days[i].jamaah[j], "changes for this one day only, usually " + clock(v[i - 1] + days[i].offset) + (j === 1 ? ". May be a leftover Jumu'ah time" : ""))
                i++ // the change back is the same mistake
            } else if (Math.abs(step) > USUAL_CHANGE && !follows) {
                add(i, "change", name + " jama'ah", days[i].jamaah[j], "moves " + Math.abs(step) + " min " + (step > 0 ? "later" : "earlier") + " overnight, from " + clock(v[i - 1] + days[i].offset))
            }
        }
        days.forEach((d, i) => { if (gap[i] < -SMALL && !odd.has(i + ":" + k)) add(i, "mistake", name + " jama'ah", d.jamaah[j], "is before its start time, " + clock(d.starts[k])) })
    })
    days.forEach((d, i) => { if (d.starts[5] < d.starts[4] - SMALL) add(i, "mistake", "Isha start", d.starts[5], "is before Maghrib, " + clock(d.starts[4])) })
    return found.sort((a, b) => a.key.localeCompare(b.key))
}

/** The day Ramadan is expected to start, if it falls in the next `within` days. The moon can move it by a day. */
export function ramadanSoon(from, within) {
    const f = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { timeZone: "UTC", day: "numeric", month: "numeric" })
    for (let i = 0; i <= within; i++) { const d = new Date(+from + i * 86400000); if (f.format(d).startsWith("9/1")  && !/^9\/1\d/.test(f.format(d))) return d.toISOString().slice(0, 10) }
    return null
}
