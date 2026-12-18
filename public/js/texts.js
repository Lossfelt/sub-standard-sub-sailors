// Norske tekster og små hjelpefunksjoner for å beskrive ting på brettet.
import { CONFIG } from '/shared/config.js';

const T = CONFIG.torpedo;
const G = CONFIG.sonar.grades;
const P = CONFIG.sonar.ping;

// Rutenavn som på et sjøkart: kolonnebokstav og radnummer, f.eks. "F7".
export function cellName(x, y) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

export const COMPASS = { N: 'N', NE: 'NØ', E: 'Ø', SE: 'SØ', S: 'S', SW: 'SV', W: 'V', NW: 'NV' };
// Piler for de åtte skjermretningene på styreknappene.
export const SLOT_ARROW = { N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖' };

export function describeSpeed(vx, vy) {
  const parts = [];
  if (vx) parts.push(`${Math.abs(vx)} ${vx > 0 ? COMPASS.E : COMPASS.W}`);
  if (vy) parts.push(`${Math.abs(vy)} ${vy > 0 ? COMPASS.S : COMPASS.N}`);
  return parts.length ? parts.join(' + ') : 'stille';
}

export const SUNK_CAUSE = {
  direct: 'fikk et direkte treff og sank',
  second: 'ble truffet en gang til og sank',
  flooding: 'rakk ikke å reparere og sank',
  collision: 'kolliderte med skadet skrog og sank',
};

export const RULES_HTML = `
<h3>Mål</h3>
<ul><li>Vær den siste ubåten som flyter. Ingen ser hverandre, alt handler om lyd.</li>
<li>Alle gir ordre samtidig. Når alle har sendt, avgjøres runden.</li></ul>
<h3>Manøver</h3>
<ul><li>Hver runde kan du endre farten ett nivå i én av åtte retninger. En diagonal endrer begge akser. Farten holder seg til du bremser ved å akselerere motsatt vei.</li>
<li>Maks fart er ${CONFIG.maxSpeed} per akse. Brettkant og fjell stopper ubåten helt.</li></ul>
<h3>Sonar</h3>
<ul><li><b>Lytt:</b> du får en <b>peiling</b>, en retning, på hver ubåt du hører, ikke en rute. Signalet er støyen dens minus avstanden i ruter. Ingen terning: signalet avgjør hvor god peilingen blir.</li>
<li>Svakt signal (${G[2].min}–${G[1].min - 1}) gir en bred kile, ±${G[2].half}°, uten avstand. Middels (${G[1].min}–${G[0].min - 1}) gir ±${G[1].half}° og avstand ±${G[1].band} ruter. Sterkt (${G[0].min}+) gir ±${G[0].half}° og ±${G[0].band} rute, altså et lite område, og en fast etikett (kontakt A, B ...) som følger samme ubåt. Hvem det er, får du ikke vite.</li>
<li>En svak peiling er en stiplet strek fra deg i retningen lyden kom fra. Kryss streker fra flere steder for å finne kilden. En peiling med avstand er en ellipse rundt området kontakten trolig er i. Peilingene blekner over ${CONFIG.sonar.memory} runder.</li>
<li>Støy: stille ${CONFIG.noise.idle}, motor ${CONFIG.noise.perSpeed} per fartsnivå, reparasjon ${CONFIG.noise.repair}, torpedoskudd ${CONFIG.noise.torpedo}, torpedo i fart ${CONFIG.noise.torpedoRunning}.</li>
<li>Egen fart gjør deg døvere: signalet du hører, minker med ${CONFIG.sonar.deafness[1]} i fart 1 og ${CONFIG.sonar.deafness[2]} i fart 2.</li>
<li><b>Groper:</b> noen brett har en eller to lange groper i bunnen. Ligger du i en grop, dempes lyden ${CONFIG.pits.damping} begge veier: du høres dårligere, men hører også dårligere selv. Ligger to ubåter i samme grop, går lyden fritt mellom dem. Aktiv sonar og torpedoer virker som vanlig.</li>
<li>Motoren er ikke laget for tomgang. For hver runde i strekk du står stille, hoster den ${CONFIG.noise.idleGrowth} mer, opp til ${CONFIG.noise.idleMax}. Den roer seg straks du kjører igjen.</li>
<li><b>Aktiv sonar:</b> en ping i en sektor (±${P.half}°, ${P.range} ruter) mot ruten du velger. Alle ubåter i sektoren blir funnet nøyaktig. Men alle innen ${P.heard} ruter får en skarp peiling på deg, og de du fant vet at de er funnet. Du lytter ikke etter ubåter den runden, men hører fortsatt skudd, torpedoer og pinger.</li>
<li>Fjell gir sonarskygge: du hører ikke det som ligger bak dem.</li>
<li>I fart overdøver din egen propell alt som ligger rett bak deg, både for lytting og aktiv sonar. Den døve sonen vises som et mørkt felt bak ubåten.</li>
<li>Et torpedoskudd er et kraftig smell: alle som hører det, får en peiling på den som skjøt. Eksplosjoner og senkninger høres av alle, med posisjon.</li></ul>
<h3>Torpedo</h3>
<ul><li>Sikt på en rute minst ${T.minRange} ruter unna. Torpedoen går ${T.speed} ruter per runde og blir liggende ved målet.</li>
<li>Den armeres først når den når den tredje ruten på banen sin. I de to første rutene kan den ikke treffe noen, heller ikke deg. Den varer i ${T.armedRounds} runder.</li>
<li>Andres torpedoer i fart hører du som røde peilinger (T1, T2 ...) som blir skarpere jo nærmere de er. Står peilingen stille mens lyden øker, kommer den rett mot deg. Når en torpedo ligger ved målet og leter, pinger den og vises for alle som en rød, pulserende ring.</li>
<li>Ubåt i samme rute treffes alltid. Ubåt i naborute treffes med ${T.proximityHitChance * 100} % sjanse. Når den er armert bryr den seg ikke om hvem som skjøt, så ikke kjør etter din egen torpedo.</li>
<li>${T.directHitShare * 100} % av treffene er direkte og senker ubåten. Resten gir skade.</li></ul>
<h3>Skade</h3>
<ul><li>En skadet ubåt må reparere ${CONFIG.damage.repairsNeeded} ganger i løpet av ${CONFIG.damage.roundsToRepair} runder, ellers synker den.</li>
<li>Et nytt treff mens du er skadet senker deg.</li>
<li>Ubåter kan passere gjennom hverandre. Ender to i samme rute er det ${CONFIG.collisionChance * 100} % sjanse for kollisjon, som stopper og skader begge.</li></ul>
<h3>Tegn på brettet</h3>
<ul><li><b>Blå ramme:</b> ruten du står i. <b>Gul ramme</b> og gjennomsiktig ubåt: der du havner neste runde.</li>
<li><b>Oransje stiplet strek:</b> svak peiling på en ubåt, bare retning. <b>Oransje ellipse:</b> peiling med avstand, med etikett (A, B ...) når signalet er sterkt. Jo mindre ellipse, jo sikrere. <b>Rød ellipse:</b> en torpedo. <b>Blå ellipse:</b> en som pinget. Eldre peilinger er blekere.</li>
<li><b>Oransje ring med diamant:</b> nøyaktig kontakt, fra aktiv sonar eller en kollisjon. Tallet (-1, -2 ...) er hvor mange runder gammel den er, og den blekner med tiden.</li>
<li><b>Rødt kryss:</b> målet til en av torpedoene dine. <b>Rød, pulserende ring:</b> en torpedo. Sirkler den, ligger den ved målet og leter. Tallet over dine egne er hvor mange runder de har igjen.</li>
<li><b>Hvitt kryss:</b> en eksplosjon alle hørte, vises i to runder.</li>
<li><b>Rødlig felt</b> rundt deg når du velger torpedo: for nært til å sikte på. <b>Lyse ruter</b> viser torpedoens bane.</li>
<li><b>Blått felt:</b> sektoren du pinger, med <b>rødlige</b> ruter der fjell eller egne baffles gir skygge. Etter pingen er sektoren gråblå og skyggen <b>mørk</b>.</li>
<li><b>Mørk, veltet ubåt:</b> et vrak. <b>Mørk renne</b> med steinkant: en grop. <b>Rykende skorsteiner</b> (vulkaner), <b>gamle skipsvrak</b> og <b>søyleruiner</b> virker som fjell. Kasser, tønner og krukker på bunnen er bare pynt. En ubåt som <b>krenger og lekker bobler</b> er skadet. Bokstaver og tall langs kanten gir rutenavn som "F7".</li>
<li>Tang, koraller, sjøstjerner, krystaller, fisk og bobler er bare pynt.</li></ul>
<h3>Styring</h3>
<ul><li>Dra i brettet (eller bruk W, A, S, D) for å flytte utsnittet. Rull, knip eller bruk + og - for å zoome. Q og E snur brettet. Piltastene flytter rutemarkøren, mellomrom velger ruten og Enter sender ordre.</li></ul>`;
