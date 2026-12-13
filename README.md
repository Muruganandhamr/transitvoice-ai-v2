# TransitVoice AI

The voice layer for Chennai's buses, trains and metro, across the whole city.
Say **"When is the next bus to T. Nagar?"** and hear **"Bus 19 to T. Nagar leaves Madhya Kailash in 2 minutes."**
No menus, no typing, no timetable to read. Tickets hand off to the city's **Chennai One** app.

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
npm test         # 36 tests on the real Chennai network
npm run eval     # 65 off-script questions; prints how many it answers
```

Demo link with a fixed morning time, a set stop, fast reminders and the AI panel:
`http://localhost:3000/?time=08:30&day=wed&near=adyar-depot&demo=1&present=1`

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
- Route-board answer with a live countdown, fare estimate and other options
- Chennai Metro (Blue and Green lines), and "next metro to ..." picks the metro
- "Alert me" reminder with sound and vibration
- Tamil captions on every answer, and spoken Tamil when the device has a Tamil voice
- Settings for text size and speaking speed; Atkinson Hyperlegible type
- "How it understood you" panel (press **P**) showing heard, understood and decided
- "Buy ticket in Chennai One" handoff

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
| "Metro ticket price to Airport" | Metro fare from the CMRL fare table; for buses it says it has no fares yet |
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
| `reply.js` | Builds short spoken replies (max two sentences) and the big on-screen card |
| `dialog.js` | Pure conversation engine: slots, confirmation, disambiguation, corrections, night answers |
| `store.js` | Saves settings and recent trips on the device |
| `components/` | Route board, settings and searchable stop sheet, the "How it understood you" panel |
| `public/data/network.json` | The whole network, built from GTFS by `scripts/build-network.mjs` |
| `data/places.json` | Areas and landmarks people say, with Tamil names and spellings. Edit and rebuild. |

## Updating the timetable data

```bash
npm run data:fetch   # downloads ChennaiGTFS into .gtfs/ (needs curl and unzip)
npm run data:build   # writes public/data/network.json and lists any area it couldn't place
```

The built file is committed, so `docker compose up` and the Vercel deploy need neither step.

## Safety design

- Confidence below 0.6: the app repeats what it thinks it heard and asks yes or no. It never guesses.
- Every answer says "Scheduled time, not live".
- A close-but-not-exact place name is confirmed, and an unknown one is named back, never swapped for a guess.
- Silence twice: large tap buttons for popular stops.
- Browser without speech support: clear message plus tap buttons.
- Nothing running: says when the last one left and when the first one comes.

## Limits (honest)

- Times are **scheduled, not live**. MTC times were collected from the MTC app (April 2026) by the
  ChennaiGTFS project. The metro feed's calendar ended in 2021, so treat metro times as a guide.
  Bus fares are not in the data; metro fares come from CMRL's 2021 fare table.
- Live positions need access to Chennai One / CUMTA's live feed, which has no public API.
- Speech recognition uses the browser's built-in engine. It works best in Chrome/Edge and its
  accuracy on Tamil-English mixes varies. `speech.js` is the only file to change to use another provider.
- English (en-IN) speech with common Tamil words; not full Tamil.

## Data credit

Timetables: [ChennaiGTFS](https://github.com/ungalsoththu/ChennaiGTFS) by Ungal Soththu, licensed ODbL / PDDL.
Source data © MTC, CMRL and Southern Railway. `public/data/network.json` is a derived database under the same licence.

## Configuration

`.env.example` lists one optional placeholder. The app starts without any `.env`.
