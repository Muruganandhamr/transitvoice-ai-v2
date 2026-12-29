# TransitVoice

A voice-first helper for Chennai's buses, trains and metro, across the whole city.
Say **"When is the next bus to T. Nagar?"** and hear **"Bus 19 to T. Nagar leaves Madhya Kailash in 2 minutes."**
No menus, no typing, no timetable to read.

Built for the Scaler x Wispr **India Runs on Voice** hackathon. Theme: **Everyday access for all.**

## Run it (one command)

```bash
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and tap the microphone.
No API keys and no `.env` file are needed. Microphone and location work on `localhost` and on HTTPS.

Without Docker:

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # 114 tests on the real Chennai network
npm run eval     # 65 off-script questions; prints how many it answers
npm run eval:ta  # 35 questions in Tamil script
```

Demo link with a fixed morning time, a set stop, fast reminders and the AI panel:
`http://localhost:3000/?time=08:30&day=wed&near=adyar-depot&demo=1&present=1`

## Fixed in v3.2.1

- **The right stop for an area.** "Anna Nagar" ended at V.O.C Nagar, the first stop inside the area's edge, 1.5 km from the middle, when the
  same bus went closer 2 minutes later. In 858 test trips, 374 (44%) ended early like this; now 17 do, mostly at stops named after the place.
- **"Cheapest is bus 47"** was said even when the answer cost the same. It is now said only when another way costs less.

## What's new in v3.2

- **Audio icon** on the route card and the guided trip card. Off stops the voice and beeps at once and is remembered; on reads the card aloud.
- **EN | தமிழ்** side by side, with the one in use filled in. It was one button that said தமிழ் whichever language was on.
- All 15 points of tester feedback from 10 daily commuters and what changed: [docs/TESTER_FEEDBACK.md](docs/TESTER_FEEDBACK.md)

## What's new in v3.1: tester feedback

- **Compare ways to go.** Every trip shows up to three other ways with total time, arrival and fare, and marks the fastest and the
  cheapest. Tap one to make it the answer. "Anna Nagar to Thirumayilai" now offers metro to Central, a walk to Park Town, and the train:
  the data had no walking link between those two stations, so that change could never be found.
- **Fares for buses and trains,** and for trips with changes. Bus fares are **estimates**: MTC charges by stage and stages are not in the
  open data, so the app counts one stage per 2 km against [MTC's fare table](https://mtcbus.tn.gov.in/Home/fares) and shows ordinary to deluxe.
- **Late at night** a trip with a wait of over 45 minutes between rides is never offered ("290 minutes to DLF" was four hours at a bus
  stop). It gives tomorrow's first ride instead.
- **Questions that aren't routes:** first and last times by day, which stops a route serves, who travels free. For lifts, crowding, AC buses and
  passes it says it has no facts.
- **All stops** of every ride, with times and your part marked, and the train's number.
- **No metro there?** "Metro to Kasimedu" says Kasimedu has no metro station and names the nearest one, with the distance.
- **Names:** Teynampet as English speech engines write it, Thambi Chetty for Thambu Chetty Street, stops named with initials. If the
  first guess from the speech engine has no known place, the other guesses are tried.

## Fixed in v3.0.1

- **Metro fares away from the metro.** "Metro ticket price to Airport" asked in Adyar offered a bus and no fare. It now gives the
  fare from the nearest metro station and names that station.
- **"Pakkam" as "near".** "Amma hospital poganum, Egmore pakkam" was read as the village Pakkam. After another place it now means
  "near"; "bus to Pakkam" still goes to the village. "The hospital near Egmore" is also read as where you are going.
- The Tamil question set now checks that a fare question gets a fare, not only the right place.

## What's new in v3.0: guided trips

Tap **Start trip** under an answer, or say **"start"** / **"polaam"**. The app then guides you one step at a time: walk to the
stop, wait for the right bus, count the stops, get ready, get down, change, arrive.

- **It follows your phone, not the bus.** GPS is matched to the route's stops. MTC shows live buses on its own website, but we
  found no official feed for other apps, so the waiting time is still the timetable.
- **No GPS?** Underground or with location off, it counts by the timetable and says so. It never says "your stop is here" from an estimate.
  Every step also has a button, so a whole trip works by tapping.
- **Any bus that goes there.** At the stop it lists other bus numbers that also go to your stop. Tap the one you got on.
- **When it goes wrong:** late bus, wrong way, passed your stop, too far from the stop. Each has a spoken line and "Find the way from here".
- **Ask on the way:** "where do I get down?", "how many stops?", "bus varala", "I got down", "end trip". Tamil and Tanglish too.
- **A reload keeps the trip.** Location is only compared with the timetable on the phone; it is not sent anywhere.
- **Walking map** opens Google Maps for the street-by-street part. No key.

Try it at a desk: `?near=adyar&sim=20` walks and rides a pretend rider 20 times faster than real life, from the time now. Add
`&time=08:30&day=wed` at night, when few buses run. A banner says when it is practice or not the real time.

**Limits:** keep the screen open. A web page can't follow GPS or speak once the phone is locked. Stop positions come from the community
feed and mark a stop, not which side of the road. It has been tested with simulated trips, not yet on real buses.

## What's new in v2.9: reliability pass

- **Two stops in one question:** "Koyambedu first, then DLF". Each stop keeps its own mode and time; "next stop" moves on.
- **Follow-up questions:** "I missed it", "any other way?", "what about the metro?", "tomorrow morning?", "from Tambaram", "go back", "how long?", "why this bus?", "is it live?", "say again". Works in Tanglish and Tamil script too.
- **Scheduled time on every answer** ("Scheduled 8:32 · arrives 8:55 am"), and "Likely left" with the next ride once that time has passed.
- **Timetable checks** (`npm run data:check`). The build refuses to write impossible data. It now leaves out 503 calls at a stop the feed places 10 km off the route, and areas no longer include bus stops more than 1.8 km away.
- **Read answers aloud** can be turned off. A mic problem gives a Try again button.

### Where the times come from

| Data | Source | Updated |
|---|---|---|
| Buses, suburban trains | [ChennaiGTFS](https://github.com/ungalsoththu/ChennaiGTFS), a community feed | Feed files dated 4 Oct 2026 |
| Metro | CMRL first and last train timings | From 24 Nov 2026 |

To refresh: `npm run data:fetch && npm run data:build && npm test`. The app warns riders when the feed is six months old.

### Known limits

- Times are scheduled, not live. The bus feed is community-made and has not been checked route by route against MTC.
- Speech-to-text is the browser's own. It needs internet, sends audio to the browser maker, and works best in Chrome and Edge. Typing works everywhere, and offline once the page has loaded.
- Public holidays use the normal weekday timetable.

### Browser tests

`npm run build && npm run preview`, then in another terminal `cd e2e && npm install && npm test`. It drives the real screens with a scripted mic and runs an accessibility scan at four screen sizes, in both languages and text sizes.

## What's new in v2.6: Tamil voice and the November 2026 metro

- **Tamil, all the way.** Tap **தமிழ்** at the top and the whole app is Tamil: the screen, the answer
  board, area names (தி. நகர், கிண்டி), the spoken reply and the mic (`ta-IN`). The voice always speaks
  the screen's language; on a phone with no Tamil voice it stays quiet rather than speaking English.
  Screen text lives in `src/lib/i18n.jsx`. Stop names stay in English, as on MTC and CMRL signboards. "கிண்டிக்கு அடுத்த பஸ் எப்போ வரும்?"
  works the same as "Next bus to Guindy". `src/lib/tamil.js` turns Tamil script into the words the parser
  already knows and splits endings off place names (-க்கு "to", -லிருந்து "from", -ல "at"); place names are
  matched by sound, because Tamil writes k/g, t/d, p/b and s/ch with one letter (கிண்டி finds Guindy).
  `npm run eval:ta` runs 35 Tamil questions.
- **Metro from CMRL's current timings** (first and last trains, frequencies; w.e.f. 24 Nov 2026), typed into
  `data/metro.json`: weekday, Saturday and Sunday/holiday service, the Central ↔ Airport inter-corridor,
  the weekday-peak Washermenpet ↔ Alandur short loops (every 3 min), Wimco Nagar Depot and Thiruvottriyur
  Theradi stations, and the new **Yellow Line** (Poonamallee Bypass ↔ Vadapalani, 7 am to 9 pm).
  Sunday metro times are real now, not borrowed from Saturday.
- Areas no longer pick up a metro station whose name only contains theirs (Avadi was matching
  Kumananchavadi metro); Palavakkam and Chitlapakkam, which had no stops, now resolve.

## What's new in v2.0: all of Chennai

- Every MTC bus route (683 route numbers, 3,060 stops), both metro lines and all suburban and MRTS lines, from the open [ChennaiGTFS](https://github.com/ungalsoththu/ChennaiGTFS) feed
- 140 areas and 27 landmarks people actually say ("T. Nagar", "Kathipara", "Saravana Stores"), mapped to the real stops
- Sound-alike place names (Thiruvanmiyur / Tiruvanmiyur), "Did you mean ...?" for close matches, "I don't know a place called ..." for real misses
- Return trips, a trip planner with up to two changes, "last bus to ...", night answers with the first ride tomorrow
- Real suburban platform numbers; "Towards ..." on every bus answer
- Stop search, tap the route board to replay, an off-hours "Try 8:30 am" banner
- No server: the whole network is a 380 KB (gzipped) file the phone loads once

See `docs/DESIGN_DECISIONS.md` (v2.0 section) for the reasoning.

## v1.0

- Current stop from GPS or a one-time pick, so it rarely has to ask "Which stop are you at?"
- Live captions while you speak, start and end tones, and tap to interrupt
- "You said ..." with one-tap **Fix**, plus **Type** for loud places
- Route-board answer with a live countdown, metro fare and other options
- Chennai Metro (Blue and Green lines), and "next metro to ..." picks the metro
- "Alert me" reminder with sound and vibration
- Tamil captions on every answer, and spoken Tamil when the device has a Tamil voice
- Settings for text size and speaking speed; Roboto type, with Noto Sans Tamil for Tamil letters
- "How it understood you" panel (press **P**) showing heard, understood and decided

See `docs/DESIGN_DECISIONS.md` for the reasoning and `docs/FINALE_DEMO.md` for the live demo script.

## Try these

| Say | What happens |
|---|---|
| "When is the next bus to T. Nagar?" | Answers straight away if you've set where you are, otherwise asks "Where are you now?" |
| "Adyar" | "Bus 19 to T. Nagar leaves Madhya Kailash in 2 minutes. The next one is in 7 minutes." |
| "Remind me when it's two stops away" | Spoken + on-screen alert, timed from the schedule |
| "Which platform for the train to Tambaram?" | Nearest station with that train, and its platform |
| "How do I go to Velachery?" | Spoken plan with up to two changes |
| "When is the last bus to T. Nagar?" | The last direct ride today, or when it left |
| "Guindy poga entha bus?" / "T. Nagar bus eppo varum?" | Tamil-English mix works |
| "Next metro to Airport" | Prefers the metro; says so if another mode is faster |
| "Next bus to Anna Nagr" | "Did you mean Anna Nagar?" |
| "Next bus to Gandhi Nagar" | "Do you mean Gandhi Nagar near Anna Nagar, or Gandhi Nagar near Perungalathur?" |
| "Next bus to Xyzapuram" | "I don't know a place called Xyzapuram yet." |
| "No, I said Guindy" | Throws away the last answer and re-runs |
| "21G eppo varum?" / "Bus 19 to T. Nagar" | Next 21G near you, each direction; or that bus to that place |
| "Metro ticket price to Airport" | Metro fare from the CMRL fare table; for buses and trains, an estimate from their fare rules |
| "tea nagar bus" / "IIT" / "OMR" / "ECR" | Speech-to-text spellings, short forms and corridors are understood |

Demo helpers (URL parameters): `?time=08:30` pretends it is 8:30 am; `?day=wed` uses Wednesday's
timetable; `?near=adyar` or `?near=adyar-depot` sets where you are (an area or a stop); `?demo=1`
shortens reminder waits so they fire in seconds; `?present=1` opens the "How it understood you" panel.

## How it works

Each part can be tested alone (`src/lib/`):

| File | Job |
|---|---|
| `speech.js` | Browser Web Speech API: listen (en-IN) with live captions, speak (en-IN or ta-IN), earcons, silence timer |
| `network.js` | Loads the network; next departures, last departure, trip planner (RAPTOR), platforms |
| `parser.js` | Intent detection, sound-alike place matching over areas, landmarks and stops, Tamil words |
| `tamil.js` | Tamil script to romanised words, endings split off place names |
| `reply.js` | Builds short spoken replies (max two sentences) and the big on-screen card |
| `dialog.js` | Pure conversation engine: slots, confirmation, disambiguation, corrections, night answers |
| `journey.js` | The trip guide: steps, matching GPS to the route, alerts, replanning (pure, tested without a browser) |
| `navtext.js` | What the guide shows and says, English and Tamil |
| `location.js`, `useJourney.js` | GPS, keeping the screen on, the pretend rider, saving the trip |
| `store.js` | Saves settings, recent trips and the trip in progress on the device |
| `components/` | Route board, settings and searchable stop sheet, the "How it understood you" panel |
| `public/data/network.json` | The whole network, built from GTFS by `scripts/build-network.mjs` |
| `data/places.json` | Areas and landmarks people say, with Tamil names and spellings. Edit and rebuild. |
| `data/metro.json` | Chennai Metro lines, first and last trains and frequencies from CMRL's sheet. Edit and rebuild. |

## Updating the timetable data

```bash
npm run data:fetch   # downloads ChennaiGTFS into .gtfs/ (needs curl and unzip)
npm run data:build   # writes public/data/network.json and lists any area it couldn't place
```

The built file is committed, so `docker compose up` and the Vercel deploy need neither step.

## Safety design

- Confidence below 0.6: the app repeats what it thinks it heard and asks yes or no. It never guesses.
- Every answer says "Timetable time, not live tracking" on the board and "by the timetable" when spoken; times count down to "Due", never "Now".
- A close-but-not-exact place name is confirmed, and an unknown one is named back, never swapped for a guess.
- Silence twice: large tap buttons for popular stops.
- Browser without speech support: clear message plus tap buttons.
- Nothing running: says when the last one left and when the first one comes.

## What changed in v2.4 (usability review fixes)

- **Mode words are obeyed.** "metro to X" or "train to X" answers with that mode only, alternatives included. A metro or train trip with one change is preferred over switching to a bus. A place with no station of that mode gets the nearest stations within walking distance.
- **Sunday metro.** The source timetable has no Sunday metro trips, but the metro runs. Saturday's timetable is used for the missing day, and the board says the times are estimated.
- **"Cheapest"** changes the pick, by fare. Metro fares come from CMRL's table, train fares from distance slabs, bus fares are estimated from distance.
- **Time words.** "Evening", "at 7 pm" and "tomorrow morning" search from that time, and the answer gives clock times.
- **Scope replies.** A city outside Chennai ("bus to Bangalore") and off-topic questions ("weather") get a clear reply, not "I don't know a place called…". "Chennai" on its own is never treated as a stop.
- **Readback line.** "Looking for: Metro · Chennai Central → Guindy · this evening · cheapest" sits above every answer. The From pill fills in from the conversation, but only stops picked in the From sheet are remembered for the next visit.
- **Accessibility.**
  - The answer board is plain content, so screen readers read the route and time.
  - "Hear the answer again" is a real button.
  - Focus moves to each new answer.
  - The countdown no longer re-announces.
  - The mic's label and hint follow its state: listening, speaking, or blocked.
  - Tamil text is marked `lang="ta"`.
- **Reminders** say "keep this page open" and ask for notification permission when you tap Remind me.

## Look (v2.5)

The UI is minimalist Material 3: generated light and dark colour tokens (`npm run theme`), Fluent 3D mode icons (MIT) and Material Symbols (Apache 2.0). See `docs/DESIGN_DECISIONS.md`.

## Limits (honest)

- Times are **scheduled, not live**. MTC times were collected from the MTC app (April 2026) by the
  ChennaiGTFS project. Metro service follows CMRL's timings sheet of 24 Nov 2026: CMRL publishes how often
  trains run, not each train, so exact minutes can differ by a train or two. Minutes between stations come
  from the older feed; on the Yellow Line they are estimated from distance. Public holidays are not known,
  so the Sunday/holiday timetable is used on Sundays only. Update `data/metro.json` when CMRL publishes a new sheet.
- Bus fares are estimates from distance (2 km a stage, 2018 fare table) and leave out AC buses. Metro fares come from CMRL's 2021 fare table, and new stations
  (Yellow Line, Wimco Nagar Depot, Theradi) have no fare yet.
- Tamil speech uses the browser's Tamil recogniser (best in Chrome). It has been checked on typed Tamil
  sentences; accuracy with real voices, accents and street noise still needs testing with people.
- No live positions: MTC and CMRL publish no official live feed for other apps. An unofficial MTC feed exists (reclaim.city) but isn't connected or tested yet. It says "Timetable, not live" on every answer.
- Speech recognition uses the browser's built-in engine. It works best in Chrome/Edge and its
  accuracy on Tamil-English mixes varies. `speech.js` is the only file to change to use another provider.

## Data credit

Timetables: [ChennaiGTFS](https://github.com/ungalsoththu/ChennaiGTFS) by Ungal Soththu, licensed ODbL / PDDL.
Source data © MTC, CMRL and Southern Railway. `public/data/network.json` is a derived database under the same licence.

## Configuration

`.env.example` lists one optional placeholder. The app starts without any `.env`.
