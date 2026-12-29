// Turns Huda's Mawaqit page into a small, checked file of prayer times. No dependencies.
export const TZ = "Europe/London"
const LNG = -1.8904
const START = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]
const JAMAAH = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
const JAMAAH_START = [0, 2, 3, 4, 5] // which start time each jama'ah belongs to
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3)
const clock = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0")
const iso = (d) => d.toISOString().slice(0, 10)

export function readPage(html) {
    const m = html.match(/confData\s*=\s*(\{.*?\});\s*\n/s)
    if (!m) throw new Error("Prayer times not found in the Mawaqit page. Its layout may have changed.")
    const { calendar, iqamaCalendar, jumua, jumua2, jumua3, timezone } = JSON.parse(m[1])
    if (timezone !== TZ) throw new Error("Unexpected timezone: " + timezone)
    if (calendar?.length !== 12 || iqamaCalendar?.length !== 12) throw new Error("Expected 12 months of times")
    return { calendar, iqamaCalendar, jumuah: [jumua, jumua2, jumua3].filter(Boolean) }
}

/** Minutes the UK clock is ahead of UTC at midday on a date (0 or 60). */
export function ukOffset(date) {
    const h = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date(iso(date) + "T12:00:00Z"))
    return (parseInt(h, 10) - 12) * 60
}

/** Solar midday in UK clock minutes, accurate to about a minute. */
export function solarNoon(date) {
    const day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000
    const b = (2 * Math.PI * (day - 80.2)) / 365.24
    const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
    return 720 - LNG * 4 - equation + ukOffset(date)
}

export function readDay(page, date) {
    const key = iso(date), m = date.getUTCMonth(), d = String(date.getUTCDate())
    const starts = page.calendar[m]?.[d], jam = page.iqamaCalendar[m]?.[d]
    const bad = (why) => { throw new Error(key + ": " + why) }
    if (starts?.length !== 6 || !starts.every((t) => CLOCK.test(t))) bad("start times missing or unreadable")
    if (jam?.length !== 5) bad("jama'ah times missing")
    let s = starts.map(mins)
    let j = jam.map((t, i) => (CLOCK.test(t) ? mins(t) : /^\+\d{1,3}$/.test(t) ? s[JAMAAH_START[i]] + +t.slice(1) : bad(JAMAAH[i] + " jama'ah unreadable: " + t)))

    // The calendar has no year, so its clock changes sit on one year's dates. Dhuhr always follows
    // solar midday, so if it is an hour out, the whole day is an hour out.
    const off = s[2] - solarNoon(date)
    const shift = off > 40 && off < 80 ? -60 : off < -40 && off > -80 ? 60 : 0
    s = s.map((t) => t + shift); j = j.map((t) => t + shift)

    if (Math.abs(s[2] - solarNoon(date)) > 20) bad("Dhuhr is not close to midday: " + clock(s[2]))
    for (const [a, b] of [[0, 2], [2, 3], [3, 4]]) if (s[a] >= s[b]) bad(START[b] + " starts before " + START[a])
    if (s[5] < s[4] - 5) bad("isha starts before maghrib")
    const warnings = []
    if (s[5] < s[4]) warnings.push(key + ": isha starts " + (s[4] - s[5]) + " min before maghrib")
    j.forEach((t, i) => {
        const wait = t - s[JAMAAH_START[i]]
        if (wait < -5) bad(JAMAAH[i] + " jama'ah is before its start time")
        if (wait < 0) warnings.push(key + ": " + JAMAAH[i] + " jama'ah is " + -wait + " min before its start time")
        if (wait > 180) bad(JAMAAH[i] + " jama'ah is over 3 hours after its start time")
    })
    if (s[1] <= s[0] || s[1] >= s[2]) warnings.push(key + ": sunrise looks wrong (" + clock(s[1]) + ")")
    return { key, starts: s, row: [...s, ...j].map(clock), shifted: shift !== 0, warnings }
}

/** Every day from the 1st of this month, for a full year. */
export function build(html, now = new Date(), length = 366) {
    const page = readPage(html)
    if (!page.jumuah.length || !page.jumuah.every((t) => CLOCK.test(t))) throw new Error("Jumu'ah times missing or unreadable")
    const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    const days = {}, warnings = [], corrected = [], skipped = [], list = []
    for (let i = 0; i < length; i++) {
        let day
        try { day = readDay(page, new Date(first + i * 86400000)) } catch (e) { skipped.push(e.message); continue }
        days[day.key] = day.row
        warnings.push(...day.warnings)
        if (day.shifted) corrected.push(day.key)
        list.push(day)
    }
    // One bad day is left out. Several means the source itself is wrong, so nothing is saved.
    if (skipped.length > 3) throw new Error(skipped.length + " days failed the checks, so nothing was saved. First: " + skipped[0])
    // A single value out of line with the day before AND after is usually a typing mistake at the source.
    // Times are passed on as Huda entered them; this only reports them.
    for (let i = 1; i < list.length - 1; i++) {
        const o = (n) => ukOffset(new Date(list[n].key + "T00:00:00Z"))
        list[i].starts.forEach((t, k) => {
            const v = t - o(i), before = v - (list[i - 1].starts[k] - o(i - 1)), after = v - (list[i + 1].starts[k] - o(i + 1))
            const small = Math.min(Math.abs(before), Math.abs(after)), big = Math.max(Math.abs(before), Math.abs(after))
            // big jump on one side only = a deliberate change, such as Isha moving for summer
            if (before > 0 === after > 0 && small >= 2 && big >= 3 && (big <= 10 || small > 10))
                warnings.push(list[i].key + ": " + START[k] + " start " + clock(t) + " does not fit the days around it")
        })
    }
    return { data: { jumuah: page.jumuah, days }, warnings: [...new Set(warnings)], corrected, skipped }
}
