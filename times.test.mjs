import test from "node:test"
import assert from "node:assert/strict"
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
    const { data, warnings, corrected } = build(fake(), at("2026-12-29")), keys = Object.keys(data.days)
    assert.equal(keys.length, 120); assert.equal(keys[0], "2026-12-01"); assert.ok(data.days["2027-01-01"])
    assert.deepEqual(data.jumuah, ["12:30", "13:15"]); assert.deepEqual(warnings, [])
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
test("a likely typing mistake is reported, not changed", () => {
    const { data, warnings } = build(fake((c) => { c.calendar[0][27][3] = "14:09" }), at("2027-01-05"))
    assert.equal(data.days["2027-01-27"][3], "14:09"); assert.ok(warnings.some((w) => /2027-01-27: asr/.test(w)))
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
