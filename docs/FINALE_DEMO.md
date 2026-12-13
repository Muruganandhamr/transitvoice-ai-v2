# Finale live demo: TransitVoice AI v2.0

Audience: Wispr leadership, AI founders, investors. Target 3:00. Live, in person.

## Setup (do this 30 minutes before)

- Laptop, Chrome, plugged in, notifications off, volume at 70%.
- Open: `http://localhost:3000/?time=08:30&day=wed&near=adyar-depot&demo=1&present=1`
  - `time=08:30` and `day=wed` freeze a weekday morning peak, so the numbers are the ones you rehearsed.
  - `near=adyar-depot` stands in for GPS.
  - `demo=1` makes the "Alert me" reminder fire in seconds instead of minutes.
  - `present=1` opens the "How it understood you" panel. Press **P** to toggle it.
- Allow the microphone once, and say one test question so Chrome remembers.
- Voice recognition in Chrome needs internet. Use your phone hotspot, not venue Wi-Fi.
- Mirror the screen (not extended) so you see what they see.
- Use a clip mic or speak 20 cm from the laptop. Rehearse the exact sentences below.

## Script

| Time | Do | Say |
|---|---|---|
| 0:00 | Home screen visible | "Chennai already has a great transport app. Chennai One, launched by CUMTA in 2025, covers buses, metro and suburban trains. But to use it, you still have to type, scroll and read. Many of the seniors, domestic workers and first-time phone users who ride MTC buses every day can't." |
| 0:20 | Point at the screen | "TransitVoice is the voice layer on top. One question, one spoken answer, for every MTC bus, metro and suburban train in the city." |
| 0:30 | Tap mic: **"When is the next bus to T. Nagar?"** | Let it answer. Then: "It knew I'm at Adyar Depot from location, so it didn't need to ask. Big route number, minutes, nothing to read." |
| 0:55 | Point at the right panel | "This is what the AI did: heard me at this confidence, understood the destination, picked the soonest of these routes. Answered on the device in a few milliseconds." |
| 1:10 | Tap mic: **"T. Nagar bus eppo varum?"** | "That's how people actually talk here. Tamil and English in one sentence. It picked out 'eppo', when, and 'varum', will come." |
| 1:30 | Tap **Alert me** | "Seniors told us the scary part is missing the bus while waiting. One tap, and it tells you when the bus is two stops away." Wait for the yellow alert and the sound. |
| 1:50 | Tap mic: **"Next bus to Gandhi Nagar"** | "Chennai has more than one Gandhi Nagar. It never guesses. It asks which one, by area." Tap one. "Speak or tap, whichever is easier." |
| 2:10 | Tap **Buy ticket in Chennai One** | "We don't rebuild ticketing. We hand off to Chennai One. We're a partner to the city's app, not a competitor." |
| 2:25 | Close | "Next: plug into live CUMTA bus and train data, pilot with 300 riders at two depots, then license the voice layer to other city transport apps. Voice is how India already asks for directions. We just made the app listen." |

## If something breaks on stage

| Problem | What you do and say |
|---|---|
| Mic doesn't start, or it's very noisy | Tap **Type** or tap an example question. Say: "In a loud hall, just like at a bus stop, it falls back to taps. That's by design." |
| It mishears | Tap **Fix** next to "You said". Say: "Mishearing is normal. Correcting it is one tap." |
| No internet | Use the example buttons. Everything except speech-to-text runs offline on the device. |
| Speech doesn't play | Point at the screen: every answer is shown as well as spoken. |

## Hard questions to expect

- **"Isn't this just a feature Chennai One could add?"** Yes, and that's the business. Cities are good at ticketing and data, not at conversational voice in mixed languages. We sell the voice layer to transit apps: Chennai One first, then other cities' apps.
- **"Is the data live?"** Not yet. Today it's a schedule model and the app says so on every answer. Chennai One already shows real-time bus and train tracking, so the data exists. Getting access to it is the first partnership ask.
- **"How big is this?"** Chennai's buses carry roughly 30 lakh trips a day. If one rider in ten struggles with apps, that's about 3 lakh people in one city. First goal: 50,000 regular users. Only quote numbers you can source.
- **"What does it cost to run?"** Today, close to nothing: browser speech plus on-device logic. At scale, speech-to-text is the main cost. The speech code sits in one file so we can switch providers, including an Indic model, without touching the rest.
- **"Why will people trust it?"** It repeats back what it heard when unsure, says when data isn't live, and never shows a guess as a fact.
