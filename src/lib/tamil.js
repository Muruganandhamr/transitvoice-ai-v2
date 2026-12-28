// Tamil script in, romanised words the parser already understands out.
//
// With the mic set to Tamil, the browser writes what it hears in Tamil script:
//   "கிண்டிக்கு அடுத்த பஸ் எப்போ வரும்?"  ->  "kindi kku next bus eppo varum"
// Three steps, all pure functions (no browser APIs, easy to test):
//   1. Whole words we know (question words, "bus", "metro", yes / no, times of day) become the
//      words parser.js already handles, so the rest of the app needs no Tamil rules of its own.
//   2. Every other word is spelt out in Latin letters the way Chennai signboards spell names:
//      long vowels as aa / ee / oo, but long e and o as plain e and o (Velachery, Koyambedu).
//   3. Case endings are split off place names: -க்கு "to", -லிருந்து "from", -ல / -இல் "at",
//      and the -த்து- that -ம் becomes before them (தாம்பரத்துக்கு -> thaambaram kku).
// Place names are then matched by sound (tkey in parser.js), since Tamil script has one letter
// for k/g, t/d, p/b and s/ch: கிண்டி is "kindi" and still finds Guindy.

const TAMIL = /[஀-௿]/;
export const hasTamil = (s = '') => TAMIL.test(s);

const VOWEL = { 'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ee', 'உ': 'u', 'ஊ': 'oo', 'எ': 'e', 'ஏ': 'e', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'o', 'ஔ': 'au' };
const SIGN = { 'ா': 'aa', 'ி': 'i', 'ீ': 'ee', 'ு': 'u', 'ூ': 'oo', 'ெ': 'e', 'ே': 'e', 'ை': 'ai', 'ொ': 'o', 'ோ': 'o', 'ௌ': 'au' };
const CONS = { 'க': 'k', 'ங': 'ng', 'ச': 's', 'ஞ': 'nj', 'ட': 'd', 'ண': 'n', 'த': 'th', 'ந': 'n', 'ப': 'p', 'ம': 'm', 'ய': 'y',
  'ர': 'r', 'ல': 'l', 'வ': 'v', 'ழ': 'zh', 'ள': 'l', 'ற': 'r', 'ன': 'n', 'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h', 'ஶ': 'sh' };
const VIRAMA = '்';
const DIGIT = { '௦': '0', '௧': '1', '௨': '2', '௩': '3', '௪': '4', '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9' };

// One word of Tamil script -> Latin letters.
export function toLatin(word = '') {
  let out = '';
  let prev = ''; // the consonant just written without a vowel (it had ்), if any
  const ch = [...word];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i], next = ch[i + 1];
    if (VOWEL[c]) { out += VOWEL[c]; prev = ''; continue; }
    if (DIGIT[c]) { out += DIGIT[c]; prev = ''; continue; }
    if (c === 'ஃ') { out += 'f'; prev = ''; continue; }
    if (!CONS[c]) { out += c; prev = ''; continue; }
    // Sounds that depend on the letter before: ச்ச / ஞ்ச / ன்ச are "ch" (பச்சை, மஞ்சள்), ற்ற is
    // "tr" (வெற்றி -> vetri), ன்ற is "ndr" (நன்றி -> nandri), ங்க / ன்க "g", ண்ட / ன்ட "d".
    let cons = CONS[c];
    if (c === 'ச' && ['ச', 'ஞ', 'ன', 'ண'].includes(prev)) { if (prev === 'ச') out = out.slice(0, -1) + 'c'; cons = 'ch'; }
    if (c === 'ற' && prev === 'ற') { out = out.slice(0, -1) + 't'; cons = 'r'; }
    if (c === 'ற' && prev === 'ன') cons = 'dr';
    if (c === 'க' && (prev === 'ங' || prev === 'ன')) cons = 'g';
    if (c === 'த' && (prev === 'ந' || prev === 'ன')) cons = 'dh';
    out += cons;
    if (next === VIRAMA) { prev = c; i++; continue; }
    prev = '';
    if (SIGN[next]) { out += SIGN[next]; i++; continue; }
    out += 'a';
  }
  return out;
}

// Phrases first: two Tamil words that mean one thing.
const PHRASES = [['விமான நிலையம்', 'airport'], ['ஏர்போர்ட்', 'airport'], ['ரயில் நிலையம்', 'railway station'], ['பேருந்து நிலையம்', 'bus stand'],
  ['மெட்ரோ நிலையம்', 'metro station'], ['டிஎல்எஃப்', 'dlf'], ['டி எல் எஃப்', 'dlf'], ['மறுபடியும் சொல்லுங்க', 'repeat'], ['எவ்வளவு நேரம்', 'how long'], ['எவ்ளோ நேரம்', 'how long'], ['எத்தனை ஸ்டாப்', 'stops']];
// English place words people say in Tamil script.
const LOAN = { 'மெரினா': 'marina', 'பீச்': 'beach', 'பீச்சு': 'beach', 'சென்ட்ரல்': 'central', 'சென்ட்ரலு': 'central', 'எக்மோர்': 'egmore', 'ஏர்போர்ட்': 'airport',
  'மால்': 'mall', 'காலேஜ்': 'college', 'ஹாஸ்பிட்டல்': 'hospital', 'டெப்போ': 'depot', 'பார்க்': 'park', 'ஜங்ஷன்': 'junction', 'ரோடு': 'road' };

// Whole words (Tamil script) -> the word parser.js already understands. '' drops the word.
const WORDS = {
  ...LOAN, 'சொன்னேன்': 'said', 'சொன்னது': 'said', 'சொல்றேன்': 'said',
  // when / which / how
  'எப்போ': 'eppo', 'எப்ப': 'eppo', 'எப்போது': 'eppo', 'எப்பொழுது': 'eppo', 'வரும்': 'varum', 'வருமா': 'varum', 'வரும்?': 'varum',
  'வருது': 'varum', 'வரும்போது': 'varum', 'கிளம்பும்': 'leaves', 'புறப்படும்': 'leaves',
  'எந்த': 'entha', 'எது': 'entha', 'எப்படி': 'eppadi', 'எங்கே': 'enga', 'எங்க': 'enga',
  'அடுத்த': 'next', 'அடுத்து': 'next', 'நெக்ஸ்ட்': 'next', 'கடைசி': 'kadaisi', 'லாஸ்ட்': 'last', 'முதல்': 'first', 'முதல்ல': 'first', 'முதலில்': 'first',
  // joining two trips: "கோயம்பேடு போயிட்டு அப்புறம் டிஎல்எஃப்"
  'அப்புறம்': 'appuram', 'அப்பறம்': 'appuram', 'பிறகு': 'appuram', 'பின்னர்': 'appuram', 'அதுக்கு': '', 'அதற்கு': '', 'போயிட்டு': 'poitu', 'போய்ட்டு': 'poitu',
  // "பஸ் போயிடுச்சு, வேற வழி இருக்கா?"
  'மிஸ்': 'missed', 'போயிடுச்சு': 'missed', 'போய்டுச்சு': 'missed', 'போயிருச்சு': 'missed', 'ஆயிடுச்சு': '', 'ஆகிடுச்சு': '', 'வேற': 'vera', 'வேறு': 'vera', 'வழி': 'way', 'ரூட்': 'route', 'லைவ்': 'live',
  // vehicles and places
  'பஸ்': 'bus', 'பஸ்ஸு': 'bus', 'பஸ்ஸ்': 'bus', 'பேருந்து': 'bus', 'பேருந்தை': 'bus', 'பஸ்ல': 'bus', 'வண்டி': 'bus',
  'ரயில்': 'train', 'இரயில்': 'train', 'ட்ரெயின்': 'train', 'டிரெயின்': 'train', 'லோக்கல்': 'local', 'எலக்ட்ரிக்': 'train',
  'மெட்ரோ': 'metro', 'மெட்ரோல': 'metro', 'மெட்ரோவில்': 'metro',
  'ஸ்டேஷன்': 'station', 'நிலையம்': 'station', 'ஸ்டாப்': 'stop', 'ஸ்டாப்பிங்': 'stop', 'நிறுத்தம்': 'stop', 'நிறுத்தங்கள்': 'stops',
  'பிளாட்பார்ம்': 'platform', 'ப்ளாட்பார்ம்': 'platform', 'நடைமேடை': 'platform', 'பிளாட்பாரம்': 'platform',
  // going / from / to
  'போக': 'poga', 'போகணும்': 'poga', 'போகனும்': 'poga', 'போகும்': 'pogum', 'போகுமா': 'pogum', 'போறது': 'poga', 'போவது': 'poga',
  'போறேன்': 'poga', 'போகிறேன்': 'poga', 'போக்கணும்': 'poga', 'செல்ல': 'poga', 'இருந்து': 'irundhu', 'லிருந்து': 'irundhu',
  'வரை': 'kku', 'வரைக்கும்': 'kku', 'டு': 'to', 'ப்ரம்': 'from', 'பிரம்': 'from',
  // fares, reminders, yes / no, thanks
  'கட்டணம்': 'kattanam', 'டிக்கெட்': 'ticket', 'டிக்கட்': 'ticket', 'எவ்வளவு': 'evlo', 'எவ்ளோ': 'evlo', 'எவ்வளோ': 'evlo', 'விலை': 'price',
  'நினைவூட்டு': 'remind', 'நினைவூட்டுங்கள்': 'remind', 'ஞாபகப்படுத்து': 'remind', 'ஞாபகப்படுத்துங்க': 'remind', 'ரிமைண்ட்': 'remind', 'சொல்லுங்க': '',
  'ஆமா': 'aama', 'ஆம்': 'aama', 'ஆமாம்': 'aama', 'சரி': 'sari', 'ஓகே': 'ok', 'இல்லை': 'illai', 'இல்ல': 'illai', 'வேண்டாம்': 'venam', 'வேணாம்': 'venam',
  'நன்றி': 'nandri', 'தேங்க்ஸ்': 'thanks', 'மீண்டும்': 'start over', 'ரீசெட்': 'reset',
  // numbers people say about stops away
  'ஒன்று': 'one', 'ஒரு': 'one', 'இரண்டு': 'two', 'ரெண்டு': 'two', 'மூன்று': 'three', 'மூணு': 'three', 'நான்கு': 'four', 'நாலு': 'four', 'ஐந்து': 'five', 'அஞ்சு': 'five',
  // when
  'காலை': 'morning', 'காலையில்': 'morning', 'காலைல': 'morning', 'மதியம்': 'afternoon', 'மாலை': 'evening', 'சாயங்காலம்': 'evening',
  'இரவு': 'night', 'ராத்திரி': 'night', 'நாளை': 'tomorrow', 'நாளைக்கு': 'tomorrow', 'இப்போ': 'now', 'இப்போது': 'now', 'இன்னைக்கு': 'today', 'இன்று': 'today',
  // cheapest / fastest
  'குறைந்த': 'cheapest', 'கம்மி': 'cheapest', 'மலிவான': 'cheapest', 'சீப்': 'cheap', 'வேகமான': 'fastest', 'சீக்கிரம்': 'fastest', 'சீக்கிரமா': 'fastest',
  // words that carry no place and no intent: dropped, so they can't be mistaken for a stop name
  'நான்': '', 'எனக்கு': '', 'வேண்டும்': '', 'வேணும்': '', 'இருக்கா': '', 'இருக்கு': '', 'இருக்கிறதா': '', 'உள்ளதா': '', 'என்ன': '',
  'இந்த': '', 'அந்த': '', 'போய்': 'poitu', 'சொல்லு': '', 'சொல்லுங்கள்': '', 'தயவுசெய்து': '', 'ப்ளீஸ்': '', 'டைம்': 'time', 'டைமிங்': 'timing',
  'நேரம்': 'time', 'எத்தனை': '', 'மணி': '', 'நிமிடம்': 'minutes', 'நிமிஷம்': 'minutes', 'அங்கே': '', 'இங்கே': '', 'இங்க': '', 'தான்': '', 'கொஞ்சம்': '',
  'பக்கத்துல': 'near', 'பக்கத்தில்': 'near', 'பக்கத்திலே': 'near', 'அருகே': 'near', 'கிட்ட': 'near', 'அருகில்': 'near', 'பக்கம்': 'near', 'ஆ': ''
};
// Letter names after a bus number: "21 ஜி" -> 21G, "எம் 70" -> M70.
const LETTER = { 'ஏ': 'a', 'பி': 'b', 'சி': 'c', 'டி': 'd', 'இ': 'e', 'எஃப்': 'f', 'ஜி': 'g', 'எச்': 'h', 'ஜே': 'j', 'கே': 'k', 'எல்': 'l', 'எம்': 'm',
  'என்': 'n', 'பீ': 'b', 'எஸ்': 's', 'டீ': 't', 'வி': 'v', 'டபிள்யூ': 'w', 'எக்ஸ்': 'x', 'இசட்': 'z' };

// Latin-side endings. Order matters: longest first.
function splitEnding(w) {
  const from = w.match(/^(.{3,}?)(ththilirundhu|thilirundhu|ilirundhu|lirundhu|lerndhu|lendhu|irundhu)$/);
  if (from) return [stem(from[1] + (/^th/.test(from[2]) ? 'ththu' : '')), 'irundhu'];
  const to = w.match(/^(.{3,}?)(ukku|kku|varaikkum|varaikum|varai)$/);
  if (to) return [stem(to[1]), 'kku'];
  const at = w.match(/^(.{3,}?)(ththil|ththula|ththla|yila|yil|vil)$/);
  if (at) return [stem(at[1] + (/^th/.test(at[2]) ? 'ththu' : '')), 'la'];
  const la = w.match(/^(.{4,}[^aeiou])(ula|la|le)$/); // மயிலாப்பூர்ல -> mayilaappoor la
  if (la) return [stem(la[1]), 'la'];
  return [w];
}
// தாம்பரத்து- / மயிலாப்பூரு- -> thaambaram / mayilaappoor
function stem(s) {
  if (/aththu?$/.test(s)) return s.replace(/aththu?$/, 'am');
  if (/[^aeiou]u$/.test(s) && s.length > 4 && !/(aaru|aru|ru)$/.test(s)) return s.slice(0, -1); // centralu -> central, keep adaiyaaru
  return s;
}

// A whole utterance. Latin words (English the engine kept in Latin, bus numbers) pass through.
export function fromTamil(text = '') {
  if (!hasTamil(text)) return text;
  let s = text.replace(/[?!.,“”"'।]/g, ' ');
  // "மீண்டும் சொல்லு" is "say it again"; "மீண்டும்" alone means start over.
  s = s.replace(/(மீண்டும்|மறுபடியும்|மறுபடி|திரும்ப)\s*சொல்\S*/g, ' say again ');
  // "21 ஜி" / "21ஜி" -> "21g"
  s = s.replace(/(\d{1,3})\s*([஀-௿]+)(?=\s|$)/g, (m, n, l) => (LETTER[l] ? `${n}${LETTER[l]}` : m));
  s = s.replace(/(^|\s)([஀-௿]+)\s*(\d{1,3})(?=\s|$)/g, (m, sp, l, n) => (LETTER[l] ? `${sp}${LETTER[l]}${n}` : m));
  // "8 மணிக்கு" -> "at 8"
  s = s.replace(/(\d{1,2})\s*மணிக்கு/g, 'at $1');
  for (const [ta, en] of PHRASES) {
    // "விமான நிலையத்துக்கு": a phrase ending in -ம் takes -த்து- before its ending.
    if (ta.endsWith('ம்')) {
      const base = ta.slice(0, -2);
      s = s.replace(new RegExp(`${base}(?:த்துக்கு|த்திற்கு|த்திலிருந்து|த்துலிருந்து|த்துல|த்தில்)(?=\\s|$)`, 'g'), m =>
        ` ${en} ${/லிருந்து$/.test(m) ? 'irundhu' : /(க்கு|ற்கு)$/.test(m) ? 'kku' : 'la'} `);
    }
    s = s.split(ta).join(` ${en} `);
  }
  // A loan word with a Tamil ending: "பீச்சுக்கு" -> "beach kku", "சென்ட்ரலுக்கு" -> "central kku"
  for (const [ta, en] of Object.entries(LOAN)) {
    s = s.replace(new RegExp(`${ta}(?:ு|ுக்கு|க்கு|ுல|ல|லிருந்து|ுலிருந்து)(?=\\s|$)`, 'g'), m =>
      ` ${en} ${/லிருந்து$/.test(m) ? 'irundhu' : /க்கு$/.test(m) ? 'kku' : /ல$/.test(m) ? 'la' : ''} `);
  }
  const out = [];
  for (const raw of s.split(/\s+/).filter(Boolean)) {
    if (!hasTamil(raw)) { out.push(raw); continue; }
    if (raw in WORDS) { if (WORDS[raw]) out.push(WORDS[raw]); continue; }
    // Known word with an ending glued on: "பஸ்ஸுக்கு", "மெட்ரோவுக்கு"
    const glued = Object.keys(WORDS).find(k => k.length > 1 && WORDS[k] && raw.startsWith(k) && raw.length - k.length <= 4 && /^(ல|ஸ்|க்கு|வுக்கு|வில்|ல்)$/.test(raw.slice(k.length)));
    if (glued) { out.push(WORDS[glued]); continue; }
    out.push(...splitEnding(toLatin(raw)));
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
