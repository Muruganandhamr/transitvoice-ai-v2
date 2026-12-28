# Design decisions: prototype to v1.0

A log of what changed and why, for the case study. The "problem" column states design assumptions from reviewing the prototype, not findings from user testing. Test them with riders before calling them insights.

## Positioning

**Decision:** TransitVoice is a voice layer that works with Chennai One. It is not a rival app.
**Why:** Chennai One (CUMTA, 2025) already does tickets, journey planning and live tracking. Competing on data or ticketing makes no sense. The gap is access: typing, scrolling and reading. The "Buy ticket in Chennai One" handoff makes the partnership visible in the product.

## Voice UX

| Change | Problem it solves |
|---|---|
| Start and end tones, plus a short vibration | Without a cue, people may start talking before the mic is on. |
| Live captions while speaking | Without them, users can't tell whether they are being heard. |
| Tap the mic to stop, or tap it to interrupt speech | Users shouldn't have to wait out a reply they already understood. |
| "You said ..." line with a **Fix** button | Mishearing is unavoidable. Correcting it now takes one tap instead of saying the whole question again. |
| Question and choice buttons stay on screen while it listens again | Before, the app asked "Adyar Depot or Adyar Signal?" and then hid the options while listening. |
| Clear error states for a blocked mic, no internet and no voice support, each with a next step | "Something went wrong" leaves low-confidence users stuck. |
| "Type" always in the dock | It's the fallback for loud places and the safety net for the live demo. |

## Fewer questions

| Change | Why |
|---|---|
| Current stop from GPS (asked only when the user taps "Use my location"), or picked once from a list | "Which stop are you at?" was the extra turn in almost every prototype flow. Asking for location on first load, before people know why, gets denied. |
| Recent trips on the home screen | Daily commuters repeat the same few trips. |
| Example questions you can tap | Fixes the empty-mic problem ("what am I allowed to say?") and teaches the phrasing. |

## The answer screen

- **Route board:** the route number is the one bold element on the screen, in the mode's colour on a filled card (Material 3 since v2.5; the first version used an amber LED-style panel). For a suburban train the board shows where the train is going ("Chengalpattu"), not the railway's code ("CGL").
- **Minutes count down live**, so the answer stays right while you wait.
- **Mode colours and icons** (bus amber, train maroon, metro blue) let people who read less tell modes apart at a glance.
- **Metro fare and "Scheduled time, not live"** on every answer. Honest about the data, which is what trust depends on.
- **"Other ways"** shows up to two alternatives below the main answer, because the soonest bus isn't always the one people want.

## Accessibility

- Roboto for English and numbers. Roboto has no Tamil letters, so Noto Sans Tamil draws those.
- Every vehicle has a solid colour badge (bus number, train number, metro line in its own colour) followed by where its route starts and ends.
- Text size setting (Large and Extra large) scales the whole interface.
- Slow speaking speed setting.
- Tamil captions on every answer, and spoken Tamil when the device has a Tamil voice.
- Touch targets of at least 48 px, mic of at least 104 px placed in the thumb zone. Visible focus, reduced-motion support, screen-reader labels.

## For the demo and pilots

- **"How it understood you" panel** (press P): heard, understood, decided. It turns the AI from a black box into something judges, and later transit partners, can inspect.

## Scope cuts, on purpose

- No account or login: nothing to set up for first-time users.
- No live data claims: the schedule model is labelled as such.
- Speech recognition stays en-IN. It copes with romanised Tamil mixed into English better than ta-IN does for this parser. A Tamil-script parser is a later step.
- No service worker. Speech-to-text needs internet anyway, and caching bugs are a risk the week before a live demo.

## Known risks

- Browser speech recognition needs internet and sends audio to the browser vendor. A production version needs an on-device or contracted Indic speech provider.
- The Tamil copy should be checked by native speakers with the target users (seniors, domestic workers) before a pilot.
- Times are scheduled, not live. MTC times were collected from the MTC app in April 2026; the metro feed's calendar ended in 2021, so metro times are a structural guide.

# v2.0: the whole of Chennai

v1 ran on 11 hand-made stops. v2 runs on the real network: every MTC bus route, both metro lines and the suburban and MRTS lines.

## Data

**Decision:** Use [ChennaiGTFS](https://github.com/ungalsoththu/ChennaiGTFS) (Ungal Soththu, ODbL/PDDL), the community feed that merges MTC, CMRL and Southern Railway suburban timetables.
**Why:** It is the only open, machine-readable source that covers all three. No API key, no scraping by us.

| What | Count |
|---|---|
| Bus route numbers | 683 |
| Stops (same-name stops on both sides of a road merged) | 3,060 |
| Suburban and MRTS stations, with platform numbers | 103 |
| Metro stations | 40 |
| Areas and landmarks people say | 167 |
| Trips per day | 48,435 |

**Decision:** No server. The build script compresses the 55 MB timetable into a 1.7 MB file (about 380 KB gzipped) that the browser loads once.
**Why:** Every trip pattern (same stops, same minutes between stops) is stored once with just its start times. 4,737 patterns cover all 48,435 trips. Answers then come from the phone in tens of milliseconds, the Docker setup stays one container, and the Vercel link keeps working as static files.

## The design problem: people ask by area, the data is by stop

Testing the hero question on real data broke it at once: **there is no stop called "T. Nagar"**. The feed has Pondy Bazaar, Panagal Park, Mambalam station and Thiyagarayanagar Terminus. "Anna Nagar" matches 43 stops. "Adyar Depot" is three stops, one per direction.

| Change | Why |
|---|---|
| An area layer (`data/places.json`): 140 neighbourhoods and 27 landmarks, each tied to real stop names and a radius | People say "T. Nagar", "OMR side", "near Kathipara", not "Thiyagarayanagar Terminus". The answer names the exact stop to board at. |
| Same-name stops within 500 m merged into one stop | One stop on each side of the road is one place to a rider. Direction comes from "Towards ..." on the card. |
| Sound-alike matching (Thiruvanmiyur = Tiruvanmiyur, Nungambakkam = Nungambakam, Velachery = Velacheri) | Chennai names have many spellings, and speech-to-text adds more. |
| Exact match answers; a close match asks "Did you mean Anna Nagar?" | v1 answered "Anna Nagar" with a bus to T. Nagar. A wrong confident answer is worse than a question. |
| A name we don't know gets "I don't know a place called X yet" | v1 said "I didn't catch a stop name", which makes people repeat themselves louder. |
| Same name in two parts of the city: "Gandhi Nagar near Anna Nagar, or Gandhi Nagar near Perungalathur?" | Asking is only useful if the options can be told apart. |
| Stop search in "Where are you now?" | A list of 3,000 stops can't be scrolled. |

## Answers on the real network

| Change | Why |
|---|---|
| Return trips | v1 routes ran one way, so half of all questions failed. |
| A trip planner over every route (RAPTOR, up to two changes, short walks between a bus stop and a station) | With 4,700 routes, the v1 loop could not find connections. Each change costs 8 minutes in the ranking, so it only suggests a change when it saves real time. |
| If you ask for a bus and a train is faster, it says "No direct bus right now" first | v1 switched mode silently. |
| "When is the last bus to ...?" | Late commuters ask this more than "next". |
| At night: "No more buses tonight. The first one tomorrow is bus 47 at 4:52 am" | v1 said "couldn't find a bus" after 11 pm, which reads as broken. Chennai's night buses are in the data and get planned like any other trip. |
| Platform answers use the real platform for that train at that station, and say how far the station is if it isn't close | Platforms are in the suburban feed per stop time. |
| "Alert me" is timed from the scheduled minutes between stops, and always says "about" | It is a schedule, not GPS. |
| Tap the route board to hear it again | One hand is often holding a bag or a child. |
| An off-hours banner on the live link: "Most buses and trains stop around now. Try 8:30 am" | Judges in other time zones would otherwise see only "not running". |

## Still out of scope

- Live positions. Chennai One has live tracking, but there is no public API for it. That stays the first partnership ask.
- Exact bus fares (fare stages are not in the feed, so bus fares are an estimate from distance and say so). Metro fares come from the CMRL fare table, which is dated 2021.
- Exact bus bays. The card says which stop and which direction ("Towards ..."), which is what the data supports.

# v2.3: off-script eval

An eval of 40 questions phrased the way mentors and speech-to-text actually produce them answered 32. The misses, and what changed:

| Miss | Change |
|---|---|
| "tea nagar" (how speech-to-text often writes "T. Nagar") | Common speech-to-text spellings added as aliases |
| "IIT", "OMR", "ECR" | Short forms understood; OMR and ECR are corridors (every stop along the road) |
| "Next train to Beach" gave a bus to Marina Beach | If you ask for a train or metro, a station with that name wins |
| "Thousand Lights" asked about a different stop | Metro stations also match without the word "Metro" |
| "Mylapore ku bus enna" asked "Did you mean?" | Tamil particles (ku, la, poga, irundhu) are never part of a place name |
| "Bus number 21G timing" | Bus numbers understood: next one near you in each direction, or "Bus 21G doesn't stop near you; its closest stop is ..." |
| "How much is the ticket?" | The fare first. Metro from the fare table, train by distance slab, bus as an ordinary-to-deluxe estimate, labelled as one |
| Three-ride plans were too long to follow by ear | Only the first step is spoken, then "2 more steps, shown on screen" |

Result: 40/40 on the original set, and 24/25 on 25 new questions written afterwards (the last one is a fair "Did you mean Poonamallee?"). `npm run eval` reruns it.

**Names:** speech and screen both use the short everyday stop name. When the feed gives a stop a second local name, the screen adds it in brackets: "Concorde (Chellammal College)" instead of the feed's "Concorde Or Chellammal College". (Before v2.7 the screen showed the official names, such as "Thiyagarayanagar Terminus" for T. Nagar Bus Stand, which riders don't recognise.)

## v2.7: Fixes from reviewing the live app

| Change | Problem it solves |
|---|---|
| When the asked-for train or metro needs a change and is much slower (15+ min, and 40% longer than the fastest ride), answer with the faster ride and say why: "The bus is faster here: the train needs a change and takes about 48 minutes longer." | "Velachery train" from Guindy gave a 67-minute trip via Chennai Fort. A local knows the bus takes 10 minutes, so that answer cost trust. |
| Suburban trains are shown by destination ("Chengalpattu", "the Velachery train"), never by code ("CGL", "TBM") | Riders read the destination on the train and the station board. |
| Every change step says where to board, and the platform sits on its own line | The change step said "Change to the train" with no boarding stop, and "· Platform 2" floated on a line of its own. |
| Short stop names on screen, with the second local name in brackets | Feed names like "Concorde Or Chellammal College" and "Thiyagarayanagar Terminus" don't match what riders asked for. |
| In Tamil, stations and bus stands get Tamil names when their area has one ("தாம்பரம் ரயில் நிலையம்") | The Tamil screen showed "Tambaram station" in English. Small bus stops still keep their English signboard names. |
| Tap lists leave out the place already set for the other end of the trip | It offered T. Nagar as the starting point for a trip to T. Nagar. |
| "Where are you now?" and "Where do you want to go?" show place buttons straight away | Buttons only appeared after the mic failed. |
| "Due now" in place of "Due"; still not a bare "Now", which reads as live tracking | "Due" is transit jargon. |
| "Other ways" says when an option gets there later than the main answer ("gets there 20 min later") | Two buses leaving in the same minute made the main pick look random. |
| Times are always worked out in India time, whatever the device's time zone | A phone or laptop set to another zone (a judge abroad, a cloud test browser) got the wrong departures. |
| Hover shading only on devices that really hover | On phones, the last tapped button stayed grey. |

**Known limit:** an area covers stops up to about 1.6 km from its centre, so a bus to "Velachery" can end at Velachery Check Post, at the Guindy end of Velachery. Tightening area radii needs care, because it changes answers across the city.

## v2.5: Minimalist Material 3

**What:** The amber LED route board was replaced with a Material 3 design. The colour tokens are generated from one seed, Chennai Metro blue, and run `npm run theme` to rebuild `src/theme.css` in light and dark. The app uses M3 type and shape scales, a filled answer card, tonal and outlined buttons, a large FAB for the mic, bottom sheets and segmented buttons.

**Mode icons:** Fluent 3D emoji by Microsoft (MIT licence, `public/icons/modes/`): front-view bus, train on tracks, metro in a tunnel, and a walking person.
- Each mode always shows its icon and its name, so the meaning never relies on colour.
- The official MTC, CMRL and Indian Railways logos are trademarks, so they are not used.
- To swap the set, replace the four `.webp` files.

**UI icons:** Material Symbols Rounded (Apache 2.0), inlined as SVG paths (`src/lib/icons.js`), so no icon font is downloaded.

**Kept for accessibility:**
- Roboto fills M3's brand typeface slot.
- The base text size is 20/24px.
- Every touch target is at least 48px.
- Every text colour pair is at least 5:1 contrast in both themes.
- The Metro Blue and Green lines are coloured by line.

# v2.8: two stops in one question

**Problem:** "I want to go to Koyambedu first, then I have to go to DLF" dropped Koyambedu and answered a trip from the saved starting point (Tambaram) to DLF. The parser had room for one destination, so the last place replaced the first. "Koyambedu, then DLF" was worse: it treated DLF as the starting point.

- **One trip at a time.** It answers the first trip, shows Tambaram → Koyambedu → DLF at the top, and offers "Done at Koyambedu? Next: DLF". Saying "next stop" does the same. It gives no time for the second trip up front, because nobody knows how long the person will stay at the first place.
- **The starting point is spoken** on these trips ("First, Tambaram to Koyambedu"), so a wrong one is caught by ear.
- **Changing "From" answers again.** Before, the old answer stayed on screen under the new starting point.
- **No silent drops.** If the second place isn't recognised, it says so, and "then DLF" adds it.
- **Each stop keeps its own mode and time.** "Metro to Koyambedu, then bus to DLF at 6 pm" doesn't put 6 pm or the metro on the wrong trip. Any number of stops works, in the order said; it doesn't reorder them to save time.
- **Built for mishearing.** "Than" counts as "then", "next top" counts as "next stop", and "DLS" finds DLF. If the first place is garbled it asks for it; if the phone stops listening after "Koyambedu first", "then DLF" completes the trip.
- **Tradeoff:** two-stop replies are up to four short sentences, against the usual limit of two.

# v2.9: reliability pass against the Improvement Blueprint

- **Follow-ups need no destination.** "Missed it", "any other way?" and "what about the metro?" all failed before, though they are what people say next. They now read against the trip on screen.
- **Clock time beside the countdown.** A countdown alone looks like live tracking. Once the time passes, the board says "Likely left" instead of "Due now" for ever.
- **Three-minute rule.** "I'm in Adyar" is an area, not a stop, so rides leaving in under 3 minutes are skipped. From an exact stop they still show.
- **The build checks the timetable.** Random-trip testing found a planner crash (about 1 trip in 650) and a stop placed 10 km off 25 trip patterns. Both are now tests.
- **Not built, on purpose:** a separate "simple mode" (the main screen should be the simple one), a language model (rules can be checked and can't invent a bus), and asking "scheduled or live?" (every answer already says it is the timetable, so the question would only add a step).

The first decision in this file (a layer on Chennai One) was replaced in Dec 2026: TransitVoice is a standalone app.

## v3.0: guided trips (Dec 2026)

**Job (an assumption, not yet a finding):** "When I'm on a bus I don't know, tell me where I am and when to get down, so I don't have to keep asking or watching the road."

| Decision | Why | Tradeoff |
|---|---|---|
| Follow the rider's phone, not the bus | No published live bus feed was found. The phone's own GPS answers "when do I get down?" today, with no key or server | "When does it come?" is still the timetable |
| No map. One instruction, one number, one button | Assumes the riders this is for struggle with maps. Street-by-street walking opens Google Maps | Leaves the app for that part; the trip is saved in case the phone drops the tab |
| Every automatic step has a button, and "Back one step" | GPS fails underground, indoors and when refused, and taps go wrong on a moving bus | One more button on screen |
| An estimate never says "your stop is here" | A wrong "get down" can leave someone in an unfamiliar place at night | Without GPS the rider must check the stop name |
| "Get down when it stops", never "get down now" | People may act on the words while the bus is moving | Slightly longer line |
| List the other buses that go there | At a real stop, people take whichever comes | More to read while waiting |
| New routes are offered, not applied by themselves | A plan that changes by itself is confusing | One extra tap |
| Off-route needs 90 seconds, not one bad fix | A false "wrong bus" alarm costs trust | A truly wrong bus is noticed about 90 seconds later |

**How it was checked:** 1,482 simulated trips with noisy GPS, signal dropouts and bent roads. All reached the end. In 6 of them it first
gave a false "passed your stop", then corrected itself. Simulation is not evidence from riders.

**Still to do with people:** ride real routes with it, check the Tamil lines with native speakers, measure battery use on a low-end phone.

### After the first try on a phone (Murugan, 24 Dec 2026)

| What happened | Change |
|---|---|
| The practice link fixed the clock at 8:30 am and moved by itself, and nothing on screen said so | A banner says it is practice, or not the time now, with a way back. Practice uses the time now unless the link sets one |
| "Done" after arriving went back to the old answer | It goes to the first screen, with "From" set to the place just reached, for that visit only |
| "Try 8:30 am" could start a real trip on the wrong clock | A trip can't start until the rider taps "Use time now" |
