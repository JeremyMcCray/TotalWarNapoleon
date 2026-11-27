// Static game data: map constants, unit classes, faction rosters.
// Distances are metres, times are seconds, angles are radians.

export const MAP = {
  half: 600,          // playable area is [-600, 600] on x and z
  terrainHalf: 960,   // rendered terrain extends past the playable edge
  deployNear: 250,    // deployment zone: |z| between deployNear and deployFar
  deployFar: 570,
  deployX: 540,
};

// Base classes. Faction units extend these with overrides.
const BASE = {
  line: {
    cls: 'inf', icon: 'inf', men: 120, ranks: 3, sx: 0.95, sz: 1.25,
    walk: 2.0, run: 3.9, turn: 0.5,
    range: 90, acc: 0.13, reload: 15, shootRanks: 2,
    atk: 6, def: 8, charge: 5, morale: 58, canSquare: true,
  },
  light: {
    cls: 'inf', icon: 'light', men: 80, ranks: 2, sx: 1.9, sz: 2.0,
    walk: 2.3, run: 4.4, turn: 0.75,
    range: 105, acc: 0.17, reload: 15, shootRanks: 2, loose: true,
    atk: 4, def: 6, charge: 3, morale: 52, canSquare: false,
  },
  rifles: {
    cls: 'inf', icon: 'light', men: 80, ranks: 2, sx: 1.9, sz: 2.0,
    walk: 2.3, run: 4.4, turn: 0.75,
    range: 150, acc: 0.2, reload: 22, shootRanks: 2, loose: true,
    atk: 4, def: 6, charge: 3, morale: 58, canSquare: false,
  },
  guard: {
    cls: 'inf', icon: 'guard', men: 120, ranks: 3, sx: 0.95, sz: 1.25,
    walk: 2.0, run: 3.9, turn: 0.5,
    range: 90, acc: 0.16, reload: 13, shootRanks: 2,
    atk: 11, def: 12, charge: 9, morale: 82, canSquare: true,
  },
  lcav: {
    cls: 'cav', icon: 'cav', men: 60, ranks: 2, sx: 1.5, sz: 3.0,
    walk: 4.2, run: 9.5, turn: 1.0,
    range: 0, acc: 0, reload: 0, shootRanks: 0,
    atk: 9, def: 8, charge: 22, morale: 60, canSquare: false,
  },
  hcav: {
    cls: 'cav', icon: 'hcav', men: 60, ranks: 2, sx: 1.5, sz: 3.0,
    walk: 3.8, run: 8.4, turn: 0.9,
    range: 0, acc: 0, reload: 0, shootRanks: 0,
    atk: 13, def: 11, charge: 30, morale: 68, canSquare: false,
  },
  art: {
    cls: 'art', icon: 'art', men: 24, ranks: 1, sx: 9, sz: 6, guns: 4, crewPerGun: 6,
    walk: 1.5, run: 2.2, turn: 0.4,
    range: 500, acc: 1, reload: 11, shootRanks: 0, canister: 140,
    atk: 2, def: 3, charge: 0, morale: 50, canSquare: false,
  },
  gen: {
    cls: 'cav', icon: 'gen', men: 16, ranks: 2, sx: 1.6, sz: 3.0,
    walk: 4.2, run: 9.5, turn: 1.3,
    range: 0, acc: 0, reload: 0, shootRanks: 0,
    atk: 12, def: 12, charge: 16, morale: 85, canSquare: false, general: true,
  },
};

function U(base, over) { return Object.assign({ base }, BASE[base], over); }

export const FACTIONS = {
  france: {
    name: 'France', adj: 'French', color: '#2f55c8', color2: '#e8e8f0', color3: '#d43a3a',
    units: {
      gen: U('gen', {
        label: "Maréchal's Staff", names: ["État-Major du Maréchal"],
        style: { coat: 0x24387a, legs: 0xe9e6dc, hat: 'bicorne', hatCol: 0x15151a, plume: 0xffffff, horse: 0xd9d6cf },
      }),
      line: U('line', {
        label: 'Fusiliers de Ligne', morale: 62, charge: 8, reload: 14.5,
        names: ['8e de Ligne', '21e de Ligne', '45e de Ligne', '54e de Ligne', '84e de Ligne', '105e de Ligne', '28e de Ligne', '55e de Ligne'],
        style: { coat: 0x27408f, legs: 0xe9e6dc, hat: 'shako', hatCol: 0x17171c, plume: 0xc8302c, belts: 0xf2f0e8, facing: 0xc8302c },
      }),
      light: U('light', {
        label: 'Voltigeurs',
        names: ['Voltigeurs du 13e Léger', 'Voltigeurs du 1er Léger', 'Voltigeurs du 9e Léger'],
        style: { coat: 0x27408f, legs: 0x27408f, hat: 'shako', hatCol: 0x17171c, plume: 0xd8c63a, belts: 0xf2f0e8, facing: 0xd8c63a },
      }),
      guard: U('guard', {
        label: 'Old Guard Grenadiers', morale: 90,
        names: ['1er Grenadiers de la Garde', '2e Grenadiers de la Garde'],
        style: { coat: 0x1f3378, legs: 0xf1eee4, hat: 'bearskin', hatCol: 0x1a1512, plume: 0xc8302c, belts: 0xf2f0e8, facing: 0xc8302c },
      }),
      lcav: U('lcav', {
        label: 'Hussards',
        names: ['7e Hussards', '4e Hussards', '1er Hussards'],
        style: { coat: 0x3f7f5a, legs: 0x9c2f2f, hat: 'busby', hatCol: 0x2a1d14, plume: 0xffffff, horse: 0x6a4428 },
      }),
      hcav: U('hcav', {
        label: 'Cuirassiers', def: 14,
        names: ['1er Cuirassiers', '4e Cuirassiers', '12e Cuirassiers'],
        style: { coat: 0xb9bec8, legs: 0xe9e6dc, hat: 'helmet', hatCol: 0xb9bec8, plume: 0x15151a, horse: 0x2e2118, arms: 0x27408f },
      }),
      art: U('art', {
        label: '12-pdr Foot Artillery', range: 520, shotKill: 1.3,
        names: ['6e Artillerie à Pied', '2e Artillerie à Pied', '8e Artillerie à Pied'],
        style: { coat: 0x1f2f6a, legs: 0x1f2f6a, hat: 'shako', hatCol: 0x17171c, plume: 0xc8302c, belts: 0xf2f0e8, carriage: 0x5f6b3a },
      }),
    },
    armies: {
      small: ['gen', 'line', 'line', 'line', 'line', 'light', 'lcav', 'hcav', 'art'],
      medium: ['gen', 'line', 'line', 'line', 'line', 'line', 'line', 'light', 'light', 'guard', 'lcav', 'lcav', 'hcav', 'art', 'art'],
      large: ['gen', 'line', 'line', 'line', 'line', 'line', 'line', 'line', 'line', 'light', 'light', 'guard', 'guard', 'lcav', 'lcav', 'hcav', 'hcav', 'art', 'art', 'art'],
    },
  },
  britain: {
    name: 'Great Britain', adj: 'British', color: '#c22a33', color2: '#f0f0f0', color3: '#1e3a8a',
    units: {
      gen: U('gen', {
        label: "General's Staff", names: ["Duke's Staff"],
        style: { coat: 0xb3202a, legs: 0xe9e6dc, hat: 'bicorne', hatCol: 0x15151a, plume: 0xffffff, horse: 0x5a3a22 },
      }),
      line: U('line', {
        label: 'Regiment of Foot', reload: 13, acc: 0.135,
        names: ['27th (Inniskilling) Foot', '28th Foot', '32nd Foot', '33rd Foot', '44th Foot', '69th Foot', '73rd Foot', '30th Foot'],
        style: { coat: 0xb3202a, legs: 0x8c9099, hat: 'shako', hatCol: 0x17171c, plume: 0xf2f2f2, belts: 0xf2f0e8, facing: 0xe0c040 },
      }),
      light: U('light', {
        label: 'Light Infantry',
        names: ['52nd Light Infantry', '71st Highland Light Infantry'],
        style: { coat: 0xb3202a, legs: 0x8c9099, hat: 'shako', hatCol: 0x17171c, plume: 0x3d8b46, belts: 0xf2f0e8, facing: 0xd8d0b0 },
      }),
      rifles: U('rifles', {
        label: '95th Rifles',
        names: ['95th Rifles, 1st Battalion', '95th Rifles, 2nd Battalion'],
        style: { coat: 0x1f4a2c, legs: 0x1f4a2c, hat: 'shako', hatCol: 0x17171c, plume: 0x1f4a2c, belts: 0x15151a, facing: 0x15151a },
      }),
      guard: U('guard', {
        label: 'Foot Guards', reload: 12,
        names: ['1st Foot Guards', 'Coldstream Guards'],
        style: { coat: 0xb3202a, legs: 0xf1eee4, hat: 'shako', hatCol: 0x17171c, plume: 0xf2f2f2, belts: 0xf2f0e8, facing: 0x1e3a8a },
      }),
      highland: U('line', {
        label: 'Highlanders', atk: 9, charge: 10, morale: 66, icon: 'guard',
        names: ['42nd Royal Highlanders', '92nd Gordon Highlanders'],
        style: { coat: 0xb3202a, legs: 0x1d3b2f, hat: 'bearskin', hatCol: 0x15151a, plume: 0xf2f2f2, belts: 0xf2f0e8, facing: 0x1e3a8a, kilt: true },
      }),
      lcav: U('lcav', {
        label: 'Light Dragoons',
        names: ['12th Light Dragoons', '16th Light Dragoons', '11th Light Dragoons'],
        style: { coat: 0x2b3f7a, legs: 0x8c9099, hat: 'shako', hatCol: 0x17171c, plume: 0xf2f2f2, horse: 0x5d3c22 },
      }),
      hcav: U('hcav', {
        label: 'Heavy Dragoons', charge: 33, def: 10,
        names: ['Royal Scots Greys', '1st Life Guards', 'Inniskilling Dragoons'],
        style: { coat: 0xb3202a, legs: 0x8c9099, hat: 'bearskin', hatCol: 0x15151a, plume: 0xf2f2f2, horse: 0xcfcdc6 },
      }),
      art: U('art', {
        label: '9-pdr Foot Artillery', reload: 10,
        names: ['Royal Foot Artillery, A Bty', 'Royal Foot Artillery, B Bty', 'Royal Foot Artillery, C Bty'],
        style: { coat: 0x24356e, legs: 0x8c9099, hat: 'shako', hatCol: 0x17171c, plume: 0xf2f2f2, belts: 0xf2f0e8, carriage: 0x6b7480 },
      }),
    },
    armies: {
      small: ['gen', 'line', 'line', 'line', 'rifles', 'highland', 'lcav', 'hcav', 'art'],
      medium: ['gen', 'line', 'line', 'line', 'line', 'line', 'light', 'rifles', 'guard', 'highland', 'lcav', 'lcav', 'hcav', 'art', 'art'],
      large: ['gen', 'line', 'line', 'line', 'line', 'line', 'line', 'light', 'rifles', 'rifles', 'guard', 'guard', 'highland', 'lcav', 'lcav', 'hcav', 'hcav', 'art', 'art', 'art'],
    },
  },
};

export const MORALE_LABELS = [
  [80, 'Eager'], [60, 'Confident'], [40, 'Steady'], [20, 'Shaken'], [0.001, 'Wavering'], [-1e9, 'Broken'],
];
export function moraleLabel(m) { for (const [t, l] of MORALE_LABELS) if (m >= t) return l; return 'Broken'; }
export function fatigueLabel(f) { return f < 25 ? 'Fresh' : f < 50 ? 'Winded' : f < 75 ? 'Tired' : 'Exhausted'; }

// Deterministic PRNG (mulberry32) so host and guest build identical maps.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function angDiff(a, b) { // shortest signed difference a-b in [-pi, pi]
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
