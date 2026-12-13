# Finale live demo: TransitVoice AI v2.5

Audience: Wispr leadership, AI founders, investors. Target 3:00. Live, in person.

Every answer below was checked against the demo settings (a Wednesday at 8:30 am, starting at Adyar Depot), so the numbers on stage match this script. The countdown runs in real time, so minutes may be one lower than written if you pause.

## Setup (30 minutes before)

- Laptop, Chrome, plugged in, notifications off, volume at 70%.
- Open: `https://transitvoice-ai-v2.vercel.app/?time=08:30&day=wed&near=adyar-depot&demo=1&present=1`
  - If v2.5 isn't merged yet, use `http://localhost:3000/` with the same `?…` part.
  - `time=08:30&day=wed` freezes a weekday morning peak.
  - `near=adyar-depot` stands in for GPS.
  - `demo=1` makes a reminder fire in seconds instead of minutes.
  - `present=1` opens the "How it understood you" panel on the right. Press **P** to toggle it. It needs a wide window, so keep Chrome maximised.
- Allow the microphone once, and ask one throwaway question so Chrome remembers. Then reload the URL above to start clean.
- Chrome's speech recognition needs internet. Use your phone hotspot, not the venue Wi-Fi.
- Mirror the screen (not extended), and speak 20 cm from the laptop or use a clip mic.
- Light or dark mode: pick whichever the projector shows best. Both are tested.

## Script

| Time | Do | Say |
|---|---|---|
| 0:00 | Home screen visible | "Chennai already has a good transport app. Chennai One covers buses, metro and suburban trains. But you still have to type, scroll and read. Many of the seniors, domestic workers and first-time phone users who ride MTC buses every day can't." |
| 0:20 | Point at the big mic button | "TransitVoice is the voice layer. One question, one spoken answer, for every MTC bus, metro and suburban train in the city." |
| 0:30 | Tap mic: **"When is the next bus to Koyambedu?"** | Let it speak (*"Bus 78 to Koyambedu arrives in about 12 minutes, by the timetable"*). Then point at the line above the card: "First it shows what it understood: Adyar Depot to Koyambedu, by bus. If it heard wrong, you see it before you walk anywhere. Tap it to fix it." |
| 0:55 | Point at the right panel | "This is what the AI did: heard me at this confidence, understood the destination, picked the soonest route. It answered on the device in milliseconds." |
| 1:05 | Tap mic: **"Koyambedu bus eppo varum?"** | "That's how people actually talk here: Tamil and English in one sentence. 'Eppo varum' means 'when will it come'. Same answer." |
| 1:20 | Tap **Remind me** | "Riders told us the scary part is missing the bus while waiting. One tap: it alerts when the bus is two stops away." Keep talking: the alert fires about 20 seconds later with a sound. |
| 1:25 | Point at "Timetable, not live" on the card | "And it's honest. These are timetable times, not live tracking, and it says so on screen and out loud. Trust comes from never showing a guess as a fact." |
| 1:40 | (Alert fires) | "There's the alert." |
| 1:45 | Tap mic: **"Next bus to Gandhi Nagar"** | "Chennai has several Gandhi Nagars. It never guesses. It asks which one, by the nearest area." Tap **Gandhi Nagar near Anna Nagar**. "Speak or tap, whichever is easier." |
| 2:05 | Tap mic: **"Metro from Chennai Central to Guindy"** | "Say metro, you get metro. The Blue Line, the platform and the fare. Bus, train or metro, it answers the way you asked." |
| 2:20 | Tap mic: **"Bus to Bangalore"** | "And it knows its limits: it covers Chennai only, and says so instead of making something up." |
| 2:30 | Tap **Buy ticket** (opens Chennai One in a new tab, then come back) | "We don't rebuild ticketing. We hand off to Chennai One. We're a partner to the city's app, not a competitor." |
| 2:40 | Close | "Next: plug into live CUMTA bus and train data, pilot with 300 riders at two depots, then license the voice layer to other cities' transport apps. Voice is how India already asks for directions. We made the app listen." |

## What the audience will see (so nothing surprises you)

| Question | Line above the card | Card |
|---|---|---|
| Next bus to Koyambedu | Adyar Depot → **Koyambedu** · Bus | 3D bus, **78**, **12 min**, Get on at Adyar Depot, Timetable, not live |
| Koyambedu bus eppo varum | same | same |
| Remind me | (unchanged) | Dark bar: "I'll beep when **78** is about 2 stops away, in about 5 min. Keep this page open" |
| Next bus to Gandhi Nagar | Adyar Depot → **Gandhi Nagar?** · Bus | Three buttons: near Anna Nagar / near Madambakkam / near Kodungaiyur |
| Gandhi Nagar near Anna Nagar | Adyar Depot → **Gandhi Nagar** · Bus | **47A**, **3 min** |
| Metro from Chennai Central to Guindy | Chennai Central → **Guindy Metro** · Metro | 3D metro, **Blue** (in blue), **3 min**, Platform 2, About ₹30 |
| Bus to Bangalore | (none) | "I only cover Chennai. For Bangalore, use an intercity bus or train app." |

Keep this order. The metro question changes the starting point to Chennai Central (it's shown in the **From** button at the top), so any bus question asked after it would start from there.

## If something breaks on stage

| Problem | What you do and say |
|---|---|
| Mic doesn't start, or the hall is very noisy | Tap **Type**, or tap an example question. Say: "At a loud bus stop, it falls back to taps. That's by design." If the mic button turns grey, the browser blocked it: tapping it opens Type. |
| It mishears a place | Tap the line above the card (it has **Edit**), and fix the words. Say: "Mishearing is normal. Correcting it is one tap, and you saw the mistake before acting on it." |
| The reminder doesn't fire | Move on. Say: "On the street, it alerts two stops before." |
| No internet | Use the example buttons and Type. Everything except speech-to-text runs on the device. |
| Speech doesn't play | Point at the screen: every answer is shown as well as spoken. |
| Wrong numbers | Check the URL still has `time=08:30&day=wed`. If not, reload the setup URL. |

## Hard questions to expect

- **"Isn't this just a feature Chennai One could add?"** Yes, and that's the business. Cities are good at ticketing and data, not at conversational voice in mixed languages. We sell the voice layer to transit apps: Chennai One first, then other cities.
- **"Is the data live?"** Not yet. It's the city's open timetable, and every answer says so. Chennai One already shows live tracking, so the data exists; access to it is the first partnership ask.
- **"What happens when it mishears?"** It never acts silently. It shows what it understood on one line above the answer, asks "Did you mean…?" when it isn't sure, and asks "which one?" for places that share a name.
- **"How do you handle bad data?"** For example, the open timetable has no Sunday metro trips, but the metro runs on Sundays. The app uses Saturday's times for Sunday and labels them as estimated. It's honest rather than empty.
- **"How big is this?"** Chennai's buses carry roughly 30 lakh trips a day. If one rider in ten struggles with apps, that's about 3 lakh people in one city. First goal: 50,000 regular users. Only quote numbers you can source.
- **"What does it cost to run?"** Today, close to nothing: browser speech plus on-device logic. At scale, speech-to-text is the main cost. The speech code sits in one file, so we can switch providers, including an Indic model, without touching the rest.
- **"Why does it look like this?"** It uses Google's Material 3 design system, light and dark, with large text and 48px touch targets for older eyes and shaky hands. The bus, train and metro icons are 3D, and each one always comes with its name, so the meaning never depends on colour.
