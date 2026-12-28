// Tamil eval: questions as the browser writes them with the mic set to Tamil (ta-IN).
// Run: npm run eval:ta
import { readFileSync } from 'node:fs';
import { loadNetwork } from '../src/lib/network.js';
import { buildPlaceIndex } from '../src/lib/parser.js';
import { respond, initialState } from '../src/lib/dialog.js';
import { fromTamil } from '../src/lib/tamil.js';
const net = loadNetwork(JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url))));
const index = buildPlaceIndex(net);
// [where you are, what you say, where it should take you]
export const TA = [
  ['p:adyar', 'கிண்டிக்கு அடுத்த பஸ் எப்போ வரும்?', 'Guindy'],
  ['p:adyar', 'தி. நகர் பஸ் எப்போ வரும்', 'T. Nagar'],
  ['p:adyar', 'தாம்பரத்துக்கு எப்படி போகணும்', 'Tambaram'],
  ['p:adyar', 'வேளச்சேரிக்கு பஸ்', 'Velachery'],
  ['p:adyar', 'கோயம்பேடு போக எந்த பஸ்', 'Koyambedu'],
  ['p:adyar', 'மயிலாப்பூர் பஸ் எப்போ', 'Mylapore'],
  ['p:adyar', 'சைதாப்பேட்டைக்கு பஸ்', 'Saidapet'],
  ['p:adyar', 'திருவான்மியூருக்கு அடுத்த பஸ்', 'Thiruvanmiyur'],
  ['p:adyar', 'பெசன்ட் நகர் போக', 'Besant Nagar'],
  ['p:adyar', 'எழும்பூருக்கு பஸ்', 'Egmore'],
  ['p:adyar', 'சென்ட்ரலுக்கு எப்படி போகணும்', 'Central'],
  ['p:adyar', 'அண்ணா நகருக்கு பஸ்', 'Anna Nagar'],
  ['p:adyar', 'வடபழனி போக எந்த பஸ்', 'Vadapalani'],
  ['p:adyar', 'போரூருக்கு பஸ் எப்போ வரும்', 'Porur'],
  ['p:adyar', 'நுங்கம்பாக்கம் பஸ்', 'Nungambakkam'],
  ['p:adyar', 'கோடம்பாக்கத்துக்கு பஸ்', 'Kodambakkam'],
  ['p:adyar', 'பெரம்பூருக்கு எப்படி போகணும்', 'Perambur'],
  ['p:adyar', 'ஆவடிக்கு எப்படி போகணும்', 'Avadi'],
  ['p:adyar', 'விமான நிலையம் போக', 'Airport'],
  ['p:adyar', 'சோழிங்கநல்லூர் பஸ்', 'Sholinganallur'],
  ['p:adyar', 'பூந்தமல்லிக்கு எப்படி போகணும்', 'Poonamallee'],
  ['p:adyar', 'மெரினா பீச் போக பஸ்', 'Marina'],
  ['p:adyar', 'குரோம்பேட்டை பஸ் எப்போ வரும்', 'Chromepet'],
  ['p:adyar', 'பல்லாவரத்துக்கு பஸ்', 'Pallavaram'],
  ['p:adyar', 'அசோக் நகர் பஸ்', 'Ashok Nagar'],
  ['p:tambaram', 'பீச்சுக்கு அடுத்த ட்ரெயின்', 'Beach'],
  ['p:t-nagar', 'தாம்பரத்துக்கு அடுத்த ரயில் எப்போ', 'Tambaram'],
  ['p:guindy', 'விமான நிலையத்துக்கு மெட்ரோ', 'Airport'],
  ['p:anna-nagar', 'சென்ட்ரலுக்கு மெட்ரோ', 'Central'],
  ['p:porur', 'வடபழனிக்கு மெட்ரோ', 'Vadapalani'],
  ['p:adyar', '21ஜி எப்போ வரும்', '21G'],
  ['p:adyar', 'தி. நகருக்கு கடைசி பஸ் எப்போ', 'T. Nagar'],
  ['p:adyar', 'அடையாறுலிருந்து கிண்டிக்கு பஸ்', 'Guindy'],
  ['p:adyar', 'கிண்டிக்கு மெட்ரோ கட்டணம் எவ்வளவு', 'Guindy'],
  ['p:adyar', 'நாளைக்கு காலையில் தாம்பரம் பஸ்', 'Tambaram'],
];
let ok = 0;
const fails = [];
for (const [o, q, want] of TA) {
  const r = respond(initialState(o), { text: q }, { net, index, nowMin: 9 * 60, weekday: 2 }).reply;
  const card = r.card;
  const said = `${r.speech} ${card?.to ?? ''} ${card?.id ?? ''}`;
  const good = card && ['next', 'plan', 'platform', 'last', 'night', 'fare'].includes(card.kind) && said.toLowerCase().includes(want.toLowerCase().replace('marina', 'marina'));
  const asked = !card && (r.choices || r.confirm || /did you mean/i.test(r.speech));
  // A fare question needs a fare, not just the right place.
  const right = good && (!/கட்டணம்/.test(q) || card.fare > 0);
  if (right) ok++; else fails.push(q);
  console.log((right ? 'OK ' : asked ? '?? ' : '-- ') + q.padEnd(36) + ' | ' + fromTamil(q).padEnd(36) + ' | ' + r.speech.slice(0, 90));
}
console.log(`\nTamil: answered ${ok}/${TA.length} with the right place, and a fare where one was asked`);
