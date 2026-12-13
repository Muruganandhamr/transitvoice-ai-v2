// Off-script eval: 65 questions phrased the way people (and speech-to-text) actually say them.
// The first 25 were written after the fixes, as a held-out check. Run: npm run eval
import { readFileSync } from 'node:fs';
import { loadNetwork } from '../src/lib/network.js';
import { buildPlaceIndex } from '../src/lib/parser.js';
import { respond, initialState } from '../src/lib/dialog.js';
const net = loadNetwork(JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url))));
const index = buildPlaceIndex(net);
// Off-script: how mentors actually talk, incl. speech-to-text errors
const Q = [
 ["p:adyar","bus to Royapettah"],["p:adyar","take me to spencer plaza"],["p:adyar","next bus to Ennore"],["p:adyar","Saidapet ku eppo bus"],["p:adyar","when is the next bus to kodambakam"],["p:adyar","next metro to Vadapalani"],["p:adyar","i want to go to the zoo"],["p:adyar","bus to medavakam"],["p:adyar","next bus to Vandaloor"],["p:adyar","next bus to Kelambakkam please"],["p:t-nagar","next train to Tambaram"],["p:koyambedu","how do i go to Sriperumbudur"],["p:adyar","next bus to Guindy industrial estate"],["p:adyar","when will 5C come"],["p:adyar","bus to chrompet"],["p:adyar","next bus to egmore station"],["p:adyar","how to go to Ripon building"],["p:adyar","last bus to Tambaram"],["p:adyar","next bus to Thiruvottiyur"],["p:adyar","bus to Poonamalle"],["p:anna-nagar","metro to Central"],["p:adyar","next bus to Santhome church"],["p:adyar","bus to Besant nagar"],["p:adyar","entha bus Velachery poghum"],["p:adyar","next bus to ashok nagar"],
];
const OLD = [
 ['p:adyar','bus to egmore'],['p:adyar','I want to go to marina beach'],['p:adyar','how to reach chennai airport'],
 ['p:adyar','next bus to t nagar please'],['p:adyar','tea nagar bus'],['p:adyar','when will the bus to vadapalani come'],
 ['p:adyar','which bus goes to OMR'],['p:adyar','bus to Sholinganallur'],['p:adyar','next bus to Thiruvanmiyur'],
 ['p:adyar','I need to go to Apollo hospital'],['p:adyar','metro to Koyambedu'],['p:adyar','how do I get to Phoenix mall'],
 ['p:adyar','next bus to Velachery in 10 minutes'],['p:adyar','is there a bus to Tambaram now'],['p:adyar','train to Chengalpattu'],
 ['p:adyar','Avadi poganum'],['p:adyar','Mylapore ku bus enna'],['p:adyar','bus to ECR'],['p:adyar','next bus to Besant Nagar beach'],
 ['p:adyar','bus to central railway station'],['p:adyar','next bus to Ashok Pillar'],['p:adyar','next bus to Porur'],
 ['p:adyar','how much is the ticket to Guindy'],['p:adyar','next bus to Nungambakkam'],['p:adyar','next bus to KK Nagar'],
 ['p:adyar','bus number 21G timing'],['p:adyar','next bus to Pallavaram'],['p:adyar','next bus to Mahabalipuram'],
 ['p:adyar','where is the bus stop for T Nagar'],['p:adyar','next bus to Anna University'],['p:t-nagar','next bus to Adyar'],
 ['p:koyambedu','bus to Kilambakkam'],['p:tambaram','next train to Beach'],['p:guindy','metro to airport'],
 ['p:anna-nagar','next bus to Thousand Lights'],['p:velachery','how do I go to Perambur'],['p:avadi','train to Central'],
 ['p:adyar','next bus to Tidel Park'],['p:adyar','I am going to IIT'],['p:adyar','bus to Kathipara'],
];
let good=0, ask=0, bad=[];
for (const [o,q] of [...Q, ...OLD]) {
  const r=respond(initialState(o),{text:q},{net,index,nowMin:9*60,weekday:2}).reply;
  const k=r.card?.kind; const ok=['next','plan','platform','last','night'].includes(k);
  if(ok) good++; else if (r.choices||r.ask) ask++; else bad.push(q+' => '+r.speech);
  console.log((ok?'OK ':'-- ')+q.padEnd(40)+' | '+r.speech.slice(0,110));
}
console.log(`\nanswered ${good}/${Q.length + OLD.length}, asked a question ${ask}, failed ${bad.length}`);
