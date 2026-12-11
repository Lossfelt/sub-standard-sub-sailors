// Alle regelkonstanter samlet ett sted, slik at balansen kan justeres uten å lete i koden.
export const CONFIG = {
  minPlayers: 2,
  maxPlayers: 8,
  // Brettstørrelse = boardBase + boardPerPlayer * antall spillere (låst ved spillstart).
  boardBase: 6,
  boardPerPlayer: 2,
  mountainShare: 0.08,
  minSpawnDistance: 4,

  maxSpeed: 2,
  // Ubåter kan passere gjennom hverandre, men ender to i samme rute er dette sjansen for at de kolliderer.
  collisionChance: 0.5,

  torpedo: {
    speed: 4, // ruter per runde
    armedRounds: 5, // runder torpedoen leter, medregnet runden den skytes ut
    minRange: 3, // nærmeste rute man kan sikte på, og ruten på banen der torpedoen armeres
    proximityHitChance: 0.5, // ubåt i naborute
    directHitShare: 0.3, // andel treff som senker umiddelbart
  },

  // Oppdagelsessjanse i prosentpoeng, før avstand i ruter trekkes fra.
  noise: {
    idle: 10,
    // Motoren tåler ikke tomgang: hver runde i strekk man står stille, blir den mer ustabil og
    // bråkete, opp til et tak. Den roer seg straks man kjører igjen.
    idleGrowth: 5,
    idleMax: 40,
    perSpeed: 20,
    torpedo: 50, // utskytingen: et kort, kraftig smell
    torpedoRunning: 35, // en torpedo i fart
    repair: 20,
  },

  // Lange groper i bunnen: sjeldne, og lyd inn og ut av en grop dempes så mange prosentpoeng.
  pits: {
    countChances: [0.55, 0.3, 0.15], // sjansen for 0, 1 og 2 groper på et brett
    damping: 30,
    minLength: 6,
    crossChance: 0.4, // andel groper som går fra kant til kant
    bendChance: 0.25, // sjansen per rute for å skyve seg en rute til siden
    turnChance: 0.07, // sjansen per rute for å svinge
  },

  sonar: {
    baffleCos: 0.8, // baffles: døv sone bak ubåten i fart, cos 0.8 er omtrent 37 grader til hver side
    // Egen fart overdøver det man hører: trekkes fra signalet ved fart 0, 1 og 2.
    deafness: [0, 5, 12],
    // Passiv sonar gir peilinger, ikke ruter. Signalet (støy minus avstand, gropdemping og egen
    // døvhet) avgjør hvor smal kilen er (half: grader til hver side) og om man får et
    // avstandsbånd (band: ruter til hver side). Sterkest først.
    grades: [
      { name: 'strong', min: 30, half: 10, band: 1 },
      { name: 'medium', min: 15, half: 18, band: 3 },
      { name: 'weak', min: 5, half: 30, band: null },
    ],
    error: 0.5, // peilefeil, som andel av halve kilen og båndet. Under 1 gir alltid målet inni.
    // Aktiv sonar (ping): finner alt i en sektor nøyaktig, men alle innen heard ruter får en
    // skarp peiling på den som pinget.
    ping: { range: 9, half: 22, heard: 16, counter: { name: 'ping', half: 6, band: 2 } },
    memory: 3, // runder en peiling på en ubåt vises. Torpedopeilinger vises bare én runde.
  },

  damage: {
    repairsNeeded: 2,
    roundsToRepair: 3,
  },

  defaultTimer: 60, // sekunder per runde, 0 = ingen klokke
  contactMemory: 6, // runder en kontakt vises på klientens kart
};

// Farten kan endres i åtte retninger. En diagonal endrer begge akser ett nivå.
export const DIRS = {
  N: { dx: 0, dy: -1 },
  NE: { dx: 1, dy: -1 },
  E: { dx: 1, dy: 0 },
  SE: { dx: 1, dy: 1 },
  S: { dx: 0, dy: 1 },
  SW: { dx: -1, dy: 1 },
  W: { dx: -1, dy: 0 },
  NW: { dx: -1, dy: -1 },
};

export const PLAYER_COLORS = [
  '#f2c230', '#e8553d', '#4fc3f7', '#7bd66b',
  '#c77dff', '#ff9e58', '#f78fb3', '#e6e6e6',
];

export function boardSizeFor(playerCount) {
  return CONFIG.boardBase + CONFIG.boardPerPlayer * playerCount;
}
