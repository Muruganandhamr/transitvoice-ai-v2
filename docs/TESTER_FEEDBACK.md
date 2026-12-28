# Tester feedback, December 2026

Ten daily commuters used the app while travelling, during their office commute. They raised 15 points. This is what they reported and what changed.

| # | They said | What changed | Version |
|---|---|---|---|
| 1 | Anna Nagar to Thirumayilai should show every option, including metro to Central and the train from Park | Added the missing walk to Park Town; other ways are listed | 3.1 |
| 2 | "Teynampet" isn't recognised in English | More spellings; the speech engine's other guesses are tried | 3.1 |
| 3 | Compare routes by time and fare | Up to three other ways, fastest and cheapest marked | 3.1 |
| 4 | Fare questions get a route, not a fare | The fare comes first; bus fares are labelled estimates | 3.1 |
| 5 | It should answer travel questions, not only plan routes | Hours, route stops, free travel; says so when it has no facts | 3.1 |
| 6 | Thambi Chetty stop isn't recognised | Found as Thambu Chetty Street | 3.1 |
| 7 | Suggests a metro to Kasimedu, which has none | Says there is no metro station and names the nearest | 3.1 |
| 8 | Not all stops are covered | About 99% of the stops in the data are found by name. Stops missing from the data still are | 3.1 |
| 9 | Full routes, stops and train details are missing | All stops with times, train numbers, route ends | 3.1 |
| 10 | 290 minutes to DLF at 11:45 pm | No trips with a long wait between rides; tomorrow's first ride instead. No live traffic | 3.1 |
| 11 | Provide audio on and off | An audio on/off icon on the route card and the guided trip card; off is immediate and remembered | 3.2 |
| 12 | The English and Tamil switch is confusing | EN and தமிழ் side by side, the one in use filled in | 3.2 |
| 13 | Header: app name on the left, language (EN / தமிழ்) and a new settings icon on the right | Done, with the voice wave mark beside the name. The name is now TransitVoice | 3.2 |
| 14 | The words "Audio on / off" aren't needed; an icon on the route details card is enough | One icon that shows on or off | 3.2 |
| 15 | A global audio switch isn't needed; put it in the route details card | Moved from the top bar to the route card and the guided trip card | 3.2 |

## Still open

- Live traffic and live tracking (point 10): MTC has no official feed for other apps. An unofficial, volunteer-run GTFS-Realtime feed exists ([reclaim.city](https://api.reclaim.city/docs/)). It can lag by minutes and stop without notice, and it isn't connected or tested yet, so times are from the timetable.
- Bus fares (point 4) are an ordinary-to-deluxe range worked out from distance, because the timetable data has no fare stages. AC buses are left out.
- Stops missing from the source timetable (point 8) are still missing.
- "Teynampet" in English (point 2) still needs a check with a real microphone.
- None of the 15 points mentions trip guidance. All ten testers were daily commuters; older riders, daily-wage workers and first-time smartphone users each need their own test.
