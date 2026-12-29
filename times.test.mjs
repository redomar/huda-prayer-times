import test from "node:test"
import assert from "node:assert/strict"
import { ramadanSoon } from "./checks.mjs"
import { build as buildYear, readDay, solarNoon, ukOffset } from "./times.mjs"
const build = (html, now) => buildYear(html, now, 120)

// A made-up year with the clock changes baked in on 2026's dates, the way Mawaqit stores Huda's.
const hm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(Math.round(m) % 60).padStart(2, "0")
function fake(edit = () => {}, extra = {}) {
    const calendar = [], iqamaCalendar = []
    for (let t = Date.UTC(2028, 0, 1); t < Date.UTC(2029, 0, 1); t += 86400000) {
        const d = new Date(t), m = d.getUTCMonth(), k = d.getUTCDate()
        const noon = Math.round(solarNoon(d) - ukOffset(d) + ukOffset(new Date(Date.UTC(2026, m, m === 1 && k === 29 ? 28 : k))))
        calendar[m] ??= {}; iqamaCalendar[m] ??= {}
        calendar[m][k] = [-340, -230, 0, 97, 231, 306].map((x) => hm(noon + x))
        iqamaCalendar[m][k] = [hm(noon - 325), hm(noon + 35), hm(noon + 125), "+0", hm(noon + 390)]
    }
    const conf = { calendar, iqamaCalendar, jumua: "12:30", jumua2: "13:15", jumua3: null, timezone: "Europe/London", ...extra }
    edit(conf)
    return `<script>var confData = ${JSON.stringify(conf)};\n</script>`
}
const at = (s) => new Date(s + "T08:00:00Z")

test("covers 120 days from the 1st, across the new year", () => {
    const { data, corrected } = build(fake(), at("2026-12-29")), keys = Object.keys(data.days)
    assert.equal(keys.length, 120); assert.equal(keys[0], "2026-12-01"); assert.ok(data.days["2027-01-01"])
    assert.deepEqual(data.jumuah, ["12:30", "13:15"]);
    assert.deepEqual(corrected, ["2027-03-28"])
})
test("2027 clock changes are moved to the right days", () => {
    const { corrected } = build(fake(), at("2027-10-05"))
    assert.deepEqual(corrected, ["2027-10-25", "2027-10-26", "2027-10-27", "2027-10-28", "2027-10-29", "2027-10-30"])
    assert.deepEqual(build(fake(), at("2026-10-05")).corrected, [])
})
test("covers a full year by default, with both clock changes right", () => {
    const { data, corrected } = buildYear(fake(), at("2027-01-05")), keys = Object.keys(data.days)
    assert.equal(keys.length, 366); assert.equal(keys.at(-1), "2028-01-01"); assert.equal(corrected.length, 7)
    const hour = (d) => +data.days[d][2].slice(0, 2) * 60 + +data.days[d][2].slice(3)
    assert.ok(hour("2027-03-28") - hour("2027-03-27") > 55); assert.ok(hour("2027-10-30") - hour("2027-10-31") > 55)
})
test("+0 becomes the start time", () => {
    const row = build(fake(), at("2027-01-05")).data.days["2027-01-12"]
    assert.equal(row[9], row[4])
})
test("29 February only in leap years", () => {
    assert.ok(!build(fake(), at("2027-02-05")).data.days["2027-02-29"]); assert.ok(build(fake(), at("2028-02-05")).data.days["2028-02-29"])
})
const oddOnes = (edit, now = at("2027-01-05")) => buildYear(fake(edit), now).odd.map((o) => `${o.kind} ${o.key} ${o.name} ${o.value}`)
test("a clean year has nothing to report", () => assert.deepEqual(oddOnes(), []))
test("a typing mistake is reported with a suggestion, not changed", () => {
    const { data, odd } = buildYear(fake((c) => { c.calendar[5][9][3] = "14:09" }), at("2027-01-05"))
    assert.equal(data.days["2027-06-09"][3], "14:09"); assert.equal(odd.length, 1)
    assert.equal(odd[0].key + odd[0].name + odd[0].kind, "2027-06-09Asr startmistake")
    const right = buildYear(fake(), at("2027-01-05")).data.days["2027-06-09"][3], guess = odd[0].why.match(/about (\d\d):(\d\d)/)
    assert.ok(Math.abs(+guess[1] * 60 + +guess[2] - (+right.slice(0, 2) * 60 + +right.slice(3))) <= 1)
})
test("every single wrong start time is caught, for every prayer and month", () => {
    const missed = [], extra = []
    for (let m = 0; m < 12; m += 3) for (let k = 0; k < 6; k++) for (const by of [-60, -10, 5, 10, 60]) {
        if (k === 2 && Math.abs(by) === 60) continue // an hour on Dhuhr moves the whole day, which is the clock correction
        const got = oddOnes((c) => { const t = c.calendar[m][14][k]; c.calendar[m][14][k] = hm(+t.slice(0, 2) * 60 + +t.slice(3) + by); c.iqamaCalendar[m][14] = c.iqamaCalendar[m][14].map((x, i) => (i === [0, -1, 1, 2, 3, 4][k] ? "+20" : x)) })
        const hit = got.filter((x) => x.includes(`-${String(m + 1).padStart(2, "0")}-14 ${["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"][k]} start`))
        if (!hit.length) missed.push([m + 1, k, by]); if (got.some((x) => !/-14 /.test(x))) extra.push([m + 1, k, by, got])
    }
    assert.deepEqual(missed, []); assert.deepEqual(extra, [])
})
test("jama'ah: one odd day is a mistake, a lasting jump is a change to confirm", () => {
    assert.deepEqual(oddOnes((c) => { for (let k = 1; k <= 31; k++) c.iqamaCalendar[6][k][1] = k === 11 ? "13:30" : "13:45"; for (const m of [5, 7]) for (const k in c.iqamaCalendar[m]) c.iqamaCalendar[m][k][1] = "13:45" }).filter((x) => /2027-07/.test(x)), ["mistake 2027-07-11 Dhuhr jama'ah 13:30"])
    assert.deepEqual(oddOnes((c) => { for (let k = 1; k <= 31; k++) c.iqamaCalendar[0][k][0] = k < 15 ? "07:35" : "07:00" }).filter((x) => /2027-01/.test(x)), ["change 2027-01-15 Fajr jama'ah 07:00"])
})
test("small slips and usual changes are ignored", () => {
    assert.deepEqual(oddOnes((c) => { const t = c.calendar[0][27][3]; c.calendar[0][27][3] = hm(+t.slice(0, 2) * 60 + +t.slice(3) + 3) }), [])
    assert.deepEqual(oddOnes((c) => { for (let k = 1; k <= 31; k++) c.iqamaCalendar[0][k][0] = k < 15 ? "07:35" : "07:05" }).filter((x) => /2027-01-(?!01)/.test(x)), [])
})
test("Ramadan is raised once it is within a month", () => {
    assert.equal(ramadanSoon(at("2027-01-05"), 31), null); assert.equal(ramadanSoon(at("2027-01-10"), 31), "2027-02-08"); assert.equal(ramadanSoon(at("2027-02-09"), 31), null)
})
test("Isha moving for summer is not called a mistake", () => {
    const got = oddOnes((c) => { for (const k in c.calendar[5]) { c.calendar[5][k][5] = c.calendar[5][k][4]; c.iqamaCalendar[5][k][4] = "+0" } })
    assert.deepEqual(got.filter((x) => /start/.test(x)), [])
})
test("one unreadable day is left out, the rest are kept", () => {
    const { data, skipped } = build(fake((c) => { c.iqamaCalendar[0][9][0] = "soon" }), at("2027-01-05"))
    assert.equal(skipped.length, 1); assert.ok(!data.days["2027-01-09"]); assert.ok(data.days["2027-01-10"])
})
test("nothing is saved when the source is broken", () => {
    const now = at("2027-01-05")
    assert.throws(() => build("<html>Just a moment...</html>", now), /not found/)
    assert.throws(() => build(fake((c) => { c.calendar[0] = {} }), now), /days failed/)
    assert.throws(() => build(fake((c) => { c.calendar.pop() }), now), /12 months/)
    assert.throws(() => build(fake(() => {}, { jumua: "", jumua2: null }), now), /Jumu'ah/)
    assert.throws(() => build(fake(() => {}, { timezone: "Asia/Dubai" }), now), /timezone/)
})
test("jama'ah well before its start is refused", () => {
    const page = JSON.parse(fake((c) => { c.iqamaCalendar[0][3][2] = "12:40" }).match(/= (.*);/)[1])
    assert.throws(() => readDay(page, new Date("2027-01-03T00:00:00Z")), /asr jama'ah is before/)
})
