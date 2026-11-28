/**
 * Neaktivan primer astronomskih podataka. Glavna aplikacija po?inje praznom scenom.
 */
// NASA/JPL SSD Approximate Positions: J2000 ecliptic elements, valid 1800–2050.
// These are approximate heliocentric positions, NOT Horizons precision ephemerides.
export const AU_KM = 149597870.7;
const ORBITS = [
  [
    "Merkur",
    0.38709927,
    0.20563593,
    7.00497902,
    252.2503235,
    77.45779628,
    48.33076593,
    0.00000037,
    0.00001906,
    -0.00594749,
    149472.67411175,
    0.16047689,
    -0.12534081,
  ],
  [
    "Venera",
    0.72333566,
    0.00677672,
    3.39467605,
    181.9790995,
    131.60246718,
    76.67984255,
    0.0000039,
    -0.00004107,
    -0.0007889,
    58517.81538729,
    0.00268329,
    -0.27769418,
  ],
  [
    "Zemlja",
    1.00000261,
    0.01671123,
    -0.00001531,
    100.46457166,
    102.93768193,
    0,
    0.00000562,
    -0.00004392,
    -0.01294668,
    35999.37244981,
    0.32327364,
    0,
  ],
  [
    "Mars",
    1.52371034,
    0.0933941,
    1.84969142,
    -4.55343205,
    -23.94362959,
    49.55953891,
    0.00001847,
    0.00007882,
    -0.00813131,
    19140.30268499,
    0.44441088,
    -0.29257343,
  ],
  [
    "Jupiter",
    5.202887,
    0.04838624,
    1.30439695,
    34.39644051,
    14.72847983,
    100.47390909,
    -0.00011607,
    -0.00013253,
    -0.00183714,
    3034.74612775,
    0.21252668,
    0.20469106,
  ],
  [
    "Saturn",
    9.53667594,
    0.05386179,
    2.48599187,
    49.95424423,
    92.59887831,
    113.66242448,
    -0.0012506,
    -0.00050991,
    0.00193609,
    1222.49362201,
    -0.41897216,
    -0.28867794,
  ],
  [
    "Uran",
    19.18916464,
    0.04725744,
    0.77263783,
    313.23810451,
    170.9542763,
    74.01692503,
    -0.00196176,
    -0.00004397,
    -0.00242939,
    428.48202785,
    0.40805281,
    0.04240589,
  ],
  [
    "Neptun",
    30.06992276,
    0.00859048,
    1.77004347,
    -55.12002969,
    44.96476227,
    131.78422574,
    0.00026291,
    0.00005105,
    0.00035372,
    218.45945325,
    -0.32241464,
    -0.00508664,
  ],
];
const RAD = Math.PI / 180;
// Pretvara gregorijanski datum u julijanski dan, pogodan za astronomske prora?une.
export function jdFromUTC(y, m, d, h = 12) {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100),
    B = 2 - A + Math.floor(A / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    d +
    B -
    1524.5 +
    h / 24
  );
}
// Primer koristi fiksni datum 22. 11. 2026, ne dana?nji datum. Keplerovu jedna?inu re?ava Njutnovom iteracijom.
export function planetPositions() {
  const T = (jdFromUTC(2026, 11, 22, 12) - 2451545) / 36525;
  const positions = {};
  for (const data of ORBITS) {
    const [name, a0, e0, i0, l0, p0, o0, ad, ed, id, ld, pd, od] = data;
    const a = (a0 + ad * T) * AU_KM,
      e = e0 + ed * T,
      I = (i0 + id * T) * RAD,
      L = (l0 + ld * T) * RAD,
      p = (p0 + pd * T) * RAD,
      Om = (o0 + od * T) * RAD;
    let M = (L - p) % (2 * Math.PI);
    if (M > Math.PI) M -= 2 * Math.PI;
    if (M < -Math.PI) M += 2 * Math.PI;
    let E = M;
    for (let j = 0; j < 12; j++) {
      const delta = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= delta;
      if (Math.abs(delta) < 1e-13) break;
    }
    const xp = a * (Math.cos(E) - e),
      yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const w = p - Om,
      cw = Math.cos(w),
      sw = Math.sin(w),
      co = Math.cos(Om),
      so = Math.sin(Om),
      ci = Math.cos(I),
      si = Math.sin(I);
    positions[name] = [
      (cw * co - sw * so * ci) * xp + (-sw * co - cw * so * ci) * yp,
      (cw * so + sw * co * ci) * xp + (-sw * so + cw * co * ci) * yp,
      sw * si * xp + cw * si * yp,
    ];
  }
  return positions;
}
// Mean reference physical values in km, m/s² and kg (NASA/JPL physical tables).
const BODIES = [
  ["Sunce", "star", 1392700, 274, 1.98847e30, "#ffc66e"],
  ["Merkur", "planet", 4879.0, 3.7, 0.330103e24, "#a6aebc"],
  ["Venera", "planet", 12103.6, 8.87, 4.86731e24, "#d9b88c"],
  ["Zemlja", "planet", 12742.0, 9.8, 5.97217e24, "#4f9de4"],
  ["Mars", "planet", 6779.0, 3.71, 0.641691e24, "#d67d59"],
  ["Jupiter", "planet", 139822, 24.79, 1898.125e24, "#c9b497"],
  ["Saturn", "planet", 116464, 10.44, 568.317e24, "#d2b87e"],
  ["Uran", "planet", 50724, 8.87, 86.8099e24, "#86dce0"],
  ["Neptun", "planet", 49244, 11.15, 102.4092e24, "#5e7be6"],
];
// Priprema referentne objekte za testove i primere. Aplikacija ih ne dodaje automatski u scenu.
export function initialSolarSystem() {
  const pos = planetPositions();
  return BODIES.map((v, i) => ({
    id: `solar-${i}`,
    name: v[0],
    kind: v[1],
    diameter: v[2],
    gravityG: v[3] / 9.80665,
    mass: v[4],
    color: v[5],
    specular: 0.46,
    pos: i === 0 ? [0, 0, 0] : pos[v[0]].slice(),
    source: "NASA/JPL",
  }));
}
