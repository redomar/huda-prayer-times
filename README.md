# Huda Masjid prayer times

Once a day, a script reads Huda Masjid's prayer and jama'ah times from its [Mawaqit page](https://mawaqit.net/en/m/huda-birmingham), checks them, and saves a year of times to `docs/prayer-times.json`. The prayer times box on [hudacentre.com](https://hudacentre.com) reads that file.

- **Run it by hand:** Actions → Update prayer times → Run workflow, or `node update.mjs` on a computer with Node 22.
- **If a run fails:** nothing is overwritten, and the website keeps using the last good file.
- **Clock changes:** Mawaqit's calendar has no year, so days near a clock change can be an hour out. The script corrects them.
- **Warnings:** each run lists times that look like typing mistakes. They are passed on unchanged, so fix them in Mawaqit.
- **Freshness:** `sourceUpdated` in the file shows when Mawaqit made the page the script read. If it is over 7 days old, the run shows a warning, as recent changes may be missing.

Each day is a list: Fajr, sunrise, Dhuhr, Asr, Maghrib and Isha start times, then Fajr, Dhuhr, Asr, Maghrib and Isha jama'ah times.
