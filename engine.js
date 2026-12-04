/* Генератор аранжировок: музыкальный движок, MIDI и ZIP. Чистые функции, без DOM. */
(function (root) {
'use strict';
const PPQ = 96, STEP = 24, BEAT = 96, DRUM = 60, BAR44 = 384;
/* длина такта зависит от размера и задаётся в generate() */
let BAR = 384, SPB = 16, PULSE = 96;
const METERS = {
  '4/4': { bar: 384, spb: 16, pulse: 96, ts: [4, 2, 24, 8] },
  '3/4': { bar: 288, spb: 12, pulse: 96, ts: [3, 2, 24, 8] },
  '6/8': { bar: 288, spb: 12, pulse: 144, ts: [6, 3, 36, 8] }
};
const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const SCALES = {
  minor: [0,2,3,5,7,8,10], major: [0,2,4,5,7,9,11], dorian: [0,2,3,5,7,9,10], phrygian: [0,1,3,5,7,8,10],
  mixolydian: [0,2,4,5,7,9,10], lydian: [0,2,4,6,7,9,11], hijaz: [0,1,4,5,7,8,10]
};
const MODE_RU = { minor: 'минор', major: 'мажор', dorian: 'дорийский', phrygian: 'фригийский', mixolydian: 'миксолидийский', lydian: 'лидийский', hijaz: 'хиджаз' };
const MODE_SFX = { minor: 'm', major: '', dorian: ' dorian', phrygian: ' phrygian', mixolydian: ' mixolydian', lydian: ' lydian', hijaz: ' hijaz' };
const MINORISH = { minor: 1, dorian: 1, phrygian: 1, hijaz: 1 };
const scaleOf = m => SCALES[m] || SCALES.minor;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- случайность с зерном ---------- */
function hash() {
  let h = 2166136261 >>> 0;
  for (const x of arguments) { const s = String(x) + '|'; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } }
  return h >>> 0;
}
function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function RNG() {
  const f = mulberry(hash.apply(null, arguments));
  return {
    f, i: (a, b) => a + Math.floor(f() * (b - a + 1)), ch: a => a[Math.floor(f() * a.length)], p: x => f() < x,
    pick(items, ws) { let s = 0; for (const w of ws) s += w; let x = f() * s; for (let k = 0; k < items.length; k++) { x -= ws[k]; if (x <= 0) return items[k]; } return items[items.length - 1]; }
  };
}

/* ---------- стили ---------- */
const FOUR = 'x...x...x...x...';
const STYLES = {
  trap: { name: 'Trap', fam: 'beat', bpm: [130, 160, 140], minor: .9, swing: .5, cb: [1, 2], ext: [0, 0, 7],
    progs: { minor: 'ACGDHJI', major: 'bac' }, tracks: 'kick snare clap hat ohat perc crash riser bass chords pad arp lead',
    kick: ['x.........x.....x......x..x.....', 'x......x..x.......x....x..x.....', 'x.....x...x..x..x.........x.....', 'x..x......x.....x.....x...x..x..'],
    snare: ['........x.......'], clap: ['........x.......'], hat: 'trap', ohat: ['..............x.', '................x.........x.....'],
    perc: ['......x.......x.', '...x.......x....'], bass: '808', glide: .45, chords: 'sustain', arp: 'bells', names: { bass: '808', arp: 'Bells', perc: 'Rim' } },
  drill: { name: 'Drill', fam: 'beat', bpm: [138, 146, 142], minor: 1, swing: .5, cb: [1, 2], ext: [0],
    progs: { minor: 'HJBAD', major: 'b' }, tracks: 'kick snare hat perc crash riser bass chords pad lead',
    kick: ['x..........x......x.......x.....', 'x.........x.....x.........x..x..'], snare: ['........x...............x.....x.'],
    hat: 'drill', perc: ['.......x......x.', '...x......x.....'], bass: '808', glide: .7, chords: 'sustain', names: { bass: '808', perc: 'Rim' } },
  boombap: { name: 'Boom Bap', fam: 'beat', bpm: [84, 96, 90], minor: .7, swing: .6, cb: [1, 2], ext: [7, 7, 0],
    progs: { minor: 'ABEDK', major: 'hcie' }, tracks: 'kick snare hat ohat perc crash riser bass chords lead',
    kick: ['x.......x.x.....', 'x......x.x......x.........x.....', 'x.........x..x..'], snare: ['....x.......x...'], ghost: true,
    hat: 'straight8', ohat: ['..............x.'], perc: ['.......o.......o'], bass: 'boombap', chords: 'sustain', names: { perc: 'Rim' } },
  lofi: { name: 'Lo-Fi', fam: 'beat', bpm: [70, 90, 80], minor: .5, swing: .64, cb: [1], ext: [9, 9, 7],
    progs: { minor: 'BEAK', major: 'hicej' }, tracks: 'kick snare hat perc crash bass chords pad lead',
    kick: ['x......x..x.....', 'x.........x.....', 'x.......x..x....'], snare: ['....x.......x...'], ghost: true,
    hat: 'soft8', perc: ['..o...o...o...o.'], bass: 'boombap', chords: 'strum', names: { chords: 'Keys', perc: 'Shaker', snare: 'Rim/Snare' } },
  house: { name: 'House', fam: 'edm', bpm: [120, 128, 124], minor: .6, swing: .52, cb: [1, 2], ext: [7, 0],
    progs: { minor: 'ABDI', major: 'acfg' }, tracks: 'kick clap hat ohat perc crash riser bass chords pad arp lead',
    kick: [FOUR], clap: ['....x.......x...'], hat: 'sixteenths', ohat: ['..x...x...x...x.'], perc: ['...x..x....x..x.', '..x..x.x..x..x..'],
    bass: 'offbeat', chords: 'stab', stabs: ['..x..x....x..x..', 'x..x..x...x..x..', '..x...x...x.x...'], stabLen: 2, arp: 'up8', names: { perc: 'Shaker' } },
  deephouse: { name: 'Deep House', fam: 'edm', bpm: [118, 124, 121], minor: .7, swing: .55, cb: [1, 2], ext: [9, 7],
    progs: { minor: 'BEAK', major: 'hiec' }, tracks: 'kick clap hat ohat perc crash riser bass chords pad lead',
    kick: [FOUR], clap: ['....x.......x...'], hat: 'sixteenths', ohat: ['..x...x...x...x.'], perc: ['...x..x...x..x..'],
    bass: 'deep', chords: 'stab', stabs: ['x..x..x...x..x..', '..x..x...x..x...', 'x.....x...x.....'], stabLen: 3, names: { chords: 'Organ Stabs', perc: 'Conga' } },
  techno: { name: 'Techno', fam: 'edm', bpm: [126, 140, 132], minor: .95, swing: .5, cb: [2], ext: [0],
    progs: { minor: 'TUGC', major: 'd' }, tracks: 'kick clap hat ohat perc crash riser bass chords pad arp lead',
    kick: [FOUR], clap: ['....x.......x...'], hat: 'sixteenths', ohat: ['..x...x...x...x.'], perc: ['...x..x....x..x.', '.x....x..x....x.'],
    bass: 'rolling', chords: 'stab', stabs: ['...x.....x....x.', '..x.....x.....x.', 'x.....x.........'], stabLen: 1, arp: 'rand16', names: { perc: 'Rim', chords: 'Stabs' } },
  dnb: { name: 'Drum & Bass', fam: 'dnb', bpm: [170, 176, 174], minor: .85, swing: .5, cb: [1, 2], ext: [9, 7, 0],
    progs: { minor: 'ABDEF', major: 'abe' }, tracks: 'kick snare hat ohat perc crash riser bass chords pad arp lead',
    kick: ['x.........x.....x.........x..x..', 'x.........x.....x......x..x.....'], snare: ['....x.......x...'], ghost: true,
    hat: 'dnb', ohat: ['..........x.....'], perc: ['..x...x...x...x.'], bass: 'reese', chords: 'sustain', arp: 'up16', names: { bass: 'Reese', perc: 'Ride' } },
  synthwave: { name: 'Synthwave', fam: 'pop', bpm: [90, 118, 104], minor: .6, swing: .5, cb: [1, 2], ext: [0, 7],
    progs: { minor: 'ACDFI', major: 'abcg' }, tracks: 'kick snare clap hat crash riser bass chords pad arp lead',
    kick: [FOUR, 'x.......x.......'], snare: ['....x.......x...'], clap: ['....x.......x...'], hat: 'straight8',
    bass: 'octave8', chords: 'sustain', arp: 'up16', names: {} },
  pop: { name: 'Pop', fam: 'pop', bpm: [96, 124, 110], minor: .35, swing: .5, cb: [1], ext: [0, 0, 7],
    progs: { minor: 'ADIF', major: 'abcfg' }, tracks: 'kick snare clap hat ohat perc crash riser bass chords pad arp lead',
    kick: ['x......x..x.....', FOUR, 'x.......x.x.....'], snare: ['....x.......x...'], clap: ['....x.......x...'], hat: 'straight8',
    ohat: ['......x.......x.'], perc: ['..x...x...x...x.'], bass: 'pop', chords: 'pulse', arp: 'up8', names: { chords: 'Piano', arp: 'Pluck', perc: 'Tambourine' } },
  cinematic: { name: 'Cinematic', fam: 'cine', bpm: [70, 100, 85], minor: .8, swing: .5, cb: [2], ext: [0],
    progs: { minor: 'AJFE', major: 'acg' }, tracks: 'kick perc crash riser bass chords pad arp lead',
    kick: ['x.......x.......', 'x...........x...'], perc: ['x..x..x.x...x.x.', 'x.....x.x.x.x.x.'],
    bass: 'sustain', chords: 'sustain', arp: 'ostinato', names: { kick: 'Boom', perc: 'Taiko', chords: 'Strings', arp: 'Ostinato', bass: 'Low Strings', lead: 'Theme' } },
  phonk: { name: 'Phonk', fam: 'beat', bpm: [125, 145, 130], minor: 1, swing: .5, cb: [1, 2], ext: [0],
    progs: { minor: 'JHACG', major: 'b' }, tracks: 'kick snare clap hat crash riser bass chords pad arp lead',
    kick: ['x.....x...x.....', 'x.......x.x.....'], snare: ['....x.......x...'], clap: ['....x.......x...'], hat: 'trap',
    bass: '808', glide: .6, chords: 'sustain', arp: 'cowbell', names: { bass: '808', arp: 'Cowbell' } },
  reggaeton: { name: 'Reggaeton', fam: 'beat', bpm: [88, 100, 94], minor: .6, swing: .5, cb: [1], ext: [0, 7],
    progs: { minor: 'ADBI', major: 'abf' }, tracks: 'kick snare hat perc crash riser bass chords pad lead',
    kick: [FOUR], snare: ['...x..x....x..x.'], hat: 'straight8', perc: ['..x...x...x...x.'],
    bass: 'dembow', chords: 'stab', stabs: ['..x...x...x...x.', '...x..x....x..x.'], stabLen: 2, names: { perc: 'Rim', snare: 'Snare (dembow)' } },

  /* ---- исторические эпохи (для игр): своя структура, лады и размеры ---- */
  ancient: { name: 'Древность — первобытная', en: 'Ancient', era: true, fam: 'era', meter: '4/4', bpm: [70, 100, 84], scales: ['dorian', 'phrygian', 'minor'], swing: .5, cb: [2], ext: [0],
    progList: { dorian: [[0,0,6,6], [0,6,0,6], [0,0,0,0], [0,3,0,0]], phrygian: [[0,0,1,1], [0,1,0,6], [0,0,0,0]], minor: [[0,0,6,6], [0,6,5,6], [0,0,0,0]] },
    tracks: 'kick snare clap hat perc crash bass chords pad arp lead',
    kick: ['x.......x.x.....', 'x.....x...x.....x.......x.x..x..'], snare: ['....x..o..o.x...', '..o.x..o..o.x.o.'], clap: ['....x.......x...'],
    hat: 'pat', hatPats: ['x..x..x.x..x..x.', 'x.x..x.x..x.x...'], perc: ['o.o.o.o.o.o.o.o.'],
    bass: 'drone', chords: 'sustain', pad: 'drone', arp: 'ostinato',
    names: { kick: 'Big Drum', snare: 'Hand Drum', clap: 'Stomp / Clap', hat: 'Sticks', perc: 'Rattle', crash: 'Gong', bass: 'Didgeridoo', chords: 'Voices', pad: 'Drone', arp: 'Kalimba', lead: 'Bone Flute' } },
  antiquity: { name: 'Античность — Греция', en: 'Antiquity', era: true, fam: 'era', meter: '4/4', bpm: [66, 96, 78], scales: ['phrygian', 'dorian', 'hijaz'], swing: .5, cb: [1, 2], ext: [0],
    progList: { phrygian: [[0,1,0,1], [0,6,5,1], [0,1,6,0], [0,3,1,0]], dorian: [[0,6,0,6], [0,3,0,6], [0,2,6,0]], hijaz: [[0,1,0,1], [0,1,6,0], [0,3,1,0]] },
    tracks: 'kick snare perc crash bass chords pad arp lead',
    kick: ['x.....x...x.....', 'x.....x.x.......'], snare: ['......x.....x...', '...o..x..o..x...'], perc: ['..x...x...x...x.'],
    bass: 'drone', chords: 'stab', stabs: ['x.......x.......', 'x.....x...x.....'], stabLen: 6, pad: 'drone', arp: 'ostinato',
    names: { kick: 'Tympanon', snare: 'Frame Drum', perc: 'Krotala (Finger Cymbals)', crash: 'Cymbal', bass: 'Low Drone', chords: 'Kithara', pad: 'Drone', arp: 'Lyre', lead: 'Aulos' } },
  rome: { name: 'Рим', en: 'Rome', era: true, fam: 'era', meter: '4/4', bpm: [84, 112, 96], scales: ['minor', 'minor', 'dorian', 'major'], swing: .5, cb: [1, 2], ext: [0],
    progList: { minor: [[0,5,6,0], [0,3,'4M',0], [0,6,5,'4M'], [0,2,6,0], [0,5,2,'4M']], dorian: [[0,6,3,0], [0,3,6,0]], major: [[0,3,4,0], [0,4,5,3], [0,5,3,4]] },
    tracks: 'kick snare perc crash riser bass chords pad arp lead',
    kick: ['x...x...x...x...', 'x...x...x.x.x...'], snare: ['....x..x....x.xx', 'x.x.x...x.x.x.xx'], perc: ['x...............................'],
    bass: 'march', chords: 'sustain', arp: 'ostinato',
    names: { kick: 'War Drum', snare: 'Field Drum', perc: 'Cymbals', crash: 'Gong', bass: 'Tuba / Low Brass', chords: 'Brass', pad: 'Choir', arp: 'Strings Ostinato', lead: 'Cornu (Horn)' } },
  medieval: { name: 'Средневековье', en: 'Medieval', era: true, fam: 'era', meter: '6/8', bpm: [84, 116, 100], scales: ['dorian', 'mixolydian', 'minor'], swing: .5, cb: [1, 2], ext: [0],
    progList: { dorian: [[0,3,0,3], [0,6,0,6], [0,6,3,0], [0,2,6,0], [0,3,6,0]], mixolydian: [[0,6,0,6], [0,6,3,0], [0,3,6,0]], minor: [[0,6,5,6], [0,6,0,6], [0,2,6,0]] },
    tracks: 'kick snare perc crash bass chords pad arp lead',
    kick: ['x.....x.....', 'x.....x..x..'], snare: ['...o.....x..', '.....x.....x'], perc: ['..x..x..x..x'],
    bass: 'sustain', chords: 'stab', stabs: ['x.....x.....', 'x..x..x..x..', 'x.....x..x..'], stabLen: 3, pad: 'drone', arp: 'ostinato',
    names: { kick: 'Tabor', snare: 'Tabor Rim', perc: 'Tambourine', crash: 'Bell', bass: 'Bass Viol', chords: 'Lute', pad: 'Hurdy-Gurdy Drone', arp: 'Psaltery', lead: 'Recorder / Shawm' } },
  renaissance: { name: 'Ренессанс', en: 'Renaissance', era: true, fam: 'era', meter: '3/4', bpm: [80, 112, 96], scales: ['minor', 'major', 'dorian'], swing: .5, cb: [1], ext: [0],
    progList: { minor: [[0,'4M',0,6,2,6,0,'4M'], [0,6,0,'4M',2,6,0,'4M'], [2,6,0,'4M',2,6,0,'4M']], major: [[0,3,0,4,0,3,0,4], [0,4,5,2,3,0,3,4], [0,3,4,0]], dorian: [[0,3,0,6], [0,6,3,0]] },
    tracks: 'kick snare perc crash bass chords pad arp lead',
    kick: ['x...........', 'x.......x...'], snare: ['....o...x...', '........x...'], perc: ['o...o...o...', 'x...o...o...'],
    bass: 'sustain', chords: 'stab', stabs: ['x...x...x...', 'x.......x...', 'x...........'], stabLen: 3, arp: 'ostinato',
    names: { kick: 'Tabor', snare: 'Tabor Rim', perc: 'Tambourine', crash: 'Cymbal', bass: 'Bass Viol (Sackbut)', chords: 'Lute', pad: 'Viol Consort', arp: 'Harp', lead: 'Recorder (Cornett)' } },
  industrial: { name: 'Промышленная эпоха', en: 'Industrial', era: true, fam: 'era', meter: '4/4', bpm: [96, 132, 112], scales: ['minor', 'minor', 'major'], swing: .5, cb: [1, 2], ext: [0, 7],
    progList: { minor: [[0,5,3,'4M'], [0,3,'4M',0], [0,2,5,'4M'], [0,6,5,'4M']], major: [[0,3,4,0], [0,5,3,4], [0,2,3,4]] },
    tracks: 'kick snare hat perc crash riser bass chords pad arp lead',
    kick: ['x..x..x.x..x..x.', 'x.....x.x.....x.'], snare: ['....x.......x...', '....x.......x.xx'], hat: 'sixteenths', perc: ['...x.......x....', '..x...x...x...x.'],
    bass: 'octave8', chords: 'pulse', arp: 'up16',
    names: { kick: 'Steam Hammer (Low Drum)', snare: 'Military Snare', hat: 'Clockwork Ticks', perc: 'Anvil / Metal', crash: 'Cymbal', bass: 'Low Strings', chords: 'Piano', pad: 'Strings', arp: 'Celesta / Music Box', lead: 'Brass (Cornet)' } },
  modern: { name: 'Современность', en: 'Modern', era: true, fam: 'era', meter: '4/4', bpm: [90, 128, 108], minor: .75, swing: .5, cb: [1, 2], ext: [0, 7],
    progs: { minor: 'AFIDB', major: 'abcf' }, tracks: 'kick snare clap hat ohat perc crash riser bass chords pad arp lead',
    kick: ['x.......x.x.....', 'x......x..x.....'], snare: ['....x.......x...'], clap: ['....x.......x...'], hat: 'straight8', ohat: ['..............x.'], perc: ['x..x..x.....x.x.'],
    bass: 'octave8', chords: 'pulse', arp: 'up16',
    names: { kick: 'Kick (Hybrid)', perc: 'Toms / Taiko', bass: 'Synth Bass', chords: 'Piano', pad: 'Strings', arp: 'Synth Arp', lead: 'Lead (Strings / Synth)' } },
  future: { name: 'Будущее — космос', en: 'Future', era: true, fam: 'era', meter: '4/4', bpm: [80, 124, 100], scales: ['lydian', 'dorian', 'minor'], swing: .5, cb: [2, 1], ext: [7, 9],
    progList: { lydian: [[0,1,0,1], [0,1,4,0], [0,4,1,0], [0,1,5,4]], dorian: [[0,3,0,3], [0,6,3,0], [0,2,6,3]], minor: [[0,5,2,6], [0,6,5,6], [0,0,5,5]] },
    tracks: 'kick snare hat perc crash riser bass chords pad arp lead',
    kick: ['x.......x.......', 'x.........x.....'], snare: ['........x.......'], hat: 'sixteenths', perc: ['..x...x..x...x..', '.x...x....x..x..'],
    bass: 'sustain', chords: 'sustain', arp: 'up16',
    names: { kick: 'Sub Kick', snare: 'Glitch Snare', hat: 'Glitch Ticks', perc: 'Blips', crash: 'Impact', bass: 'Sub Bass', chords: 'Glass Chords', pad: 'Atmosphere', arp: 'Sequencer', lead: 'Lead (Theremin-like)' } }
};
/* запасные последовательности для модальных ладов, если у стиля нет своих */
const MODAL = {
  dorian: [[0,3,0,3], [0,6,3,0], [0,2,6,3], [0,6,0,3], [0,4,6,0]],
  phrygian: [[0,1,0,1], [0,1,6,0], [0,6,5,1], [0,3,1,0]],
  mixolydian: [[0,6,3,0], [0,6,0,6], [0,3,6,0], [0,4,6,3]],
  lydian: [[0,1,0,1], [0,1,4,0], [0,4,1,0], [0,1,5,4]],
  hijaz: [[0,1,0,1], [0,1,6,0], [0,6,1,0], [0,3,1,0]]
};

const PROGS = {
  minor: { A: [0,5,2,6], B: [0,3,5,4], C: [0,6,5,6], D: [0,5,3,4], E: [0,3,6,2], F: [5,6,0,0], G: [0,0,5,5], H: [0,3,0,'4M'], I: [0,5,6,4], J: [0,2,5,'4M'], K: [3,0,5,6], T: [0,0,0,0], U: [0,0,6,6] },
  major: { a: [0,4,5,3], b: [5,3,0,4], c: [0,5,3,4], d: [0,3,4,3], e: [3,4,2,5], f: [0,3,5,4], g: [3,0,4,5], h: [1,4,0,0], i: [3,2,1,0], j: [0,2,3,4] }
};

const TRACKS = [
  { id: 'kick', name: 'Kick', grp: 'drum', gm: 36 }, { id: 'snare', name: 'Snare', grp: 'drum', gm: 38 },
  { id: 'clap', name: 'Clap', grp: 'drum', gm: 39 }, { id: 'hat', name: 'Hi-Hat', grp: 'drum', gm: 42 },
  { id: 'ohat', name: 'Open Hat', grp: 'drum', gm: 46 }, { id: 'perc', name: 'Perc', grp: 'drum', gm: 37 },
  { id: 'crash', name: 'Crash', grp: 'fx', gm: 49 }, { id: 'riser', name: 'Riser FX', grp: 'fx' },
  { id: 'bass', name: 'Bass', grp: 'bass' }, { id: 'chords', name: 'Chords', grp: 'harm' },
  { id: 'pad', name: 'Pad', grp: 'harm' }, { id: 'arp', name: 'Arp', grp: 'harm' }, { id: 'lead', name: 'Lead', grp: 'mel' }
];
const CLIMAX = ['hook', 'chorus', 'drop', 'climax'];
const SEC_NAMES = { intro: 'Intro', verse: 'Verse', hook: 'Hook', chorus: 'Chorus', bridge: 'Bridge', outro: 'Outro', pre: 'Pre-Chorus', build: 'Build', drop: 'Drop', break: 'Break', theme: 'Theme', climax: 'Climax' };

const STRUCT = {
  beat: { short: 'intro4 hook8 verse8 hook8 outro4', medium: 'intro4 hook8 verse16 hook8 verse16 hook8 outro4', long: 'intro8 hook8 verse16 hook8 verse16 bridge8 hook8 hook8 outro8' },
  edm: { short: 'intro8 build8 drop16 outro8', medium: 'intro16 build8 drop16 break16 build8 drop16 outro16', long: 'intro16 build8 drop16 break16 build8 drop16 break8 build4 drop16 outro16' },
  dnb: { short: 'intro16 build8 drop32 outro8', medium: 'intro16 build8 drop32 break16 build8 drop32 outro16', long: 'intro32 build8 drop32 break16 build8 drop32 break8 drop16 outro16' },
  pop: { short: 'intro4 verse8 chorus8 verse8 chorus8 outro4', medium: 'intro4 verse8 pre4 chorus8 verse8 pre4 chorus8 bridge8 chorus8 outro4', long: 'intro8 verse8 pre4 chorus8 verse8 pre4 chorus8 bridge8 pre4 chorus8 chorus8 outro8' },
  cine: { short: 'intro8 theme8 climax8 outro4', medium: 'intro8 theme8 build8 climax16 break8 climax8 outro8', long: 'intro8 theme16 build8 climax16 break8 theme8 build8 climax16 outro8' },
  era: { short: 'intro4 theme8 climax8 outro4', medium: 'intro4 theme8 bridge8 climax8 theme8 climax8 outro4', long: 'intro8 theme8 bridge8 climax8 theme8 bridge8 climax16 outro8' }
};

/* уровни партий по типам секций: 0 нет, 1 легко, 2 полностью */
const LV = {
  intro: { pad: 1, chords: 1, lead: 1 },
  verse: { kick: 2, snare: 2, clap: 1, hat: 2, ohat: 1, perc: 1, bass: 2, chords: 2, pad: 1, lead: 1 },
  hook: { kick: 2, snare: 2, clap: 2, hat: 2, ohat: 2, perc: 2, crash: 2, bass: 2, chords: 2, pad: 2, arp: 2, lead: 2 },
  bridge: { snare: 1, hat: 1, perc: 1, bass: 1, chords: 2, pad: 2, arp: 1, lead: 1 },
  outro: { chords: 1, pad: 1, lead: 1 },
  pre: { kick: 1, snare: 1, hat: 1, bass: 1, chords: 2, pad: 2, arp: 1, riser: 2 },
  build: { kick: 1, snare: 2, hat: 1, chords: 1, pad: 2, arp: 2, lead: 1, riser: 2 },
  drop: { kick: 2, snare: 2, clap: 2, hat: 2, ohat: 2, perc: 2, crash: 2, bass: 2, chords: 2, pad: 1, arp: 2, lead: 2 },
  break: { pad: 2, chords: 2, arp: 1, lead: 2, perc: 1 },
  theme: { pad: 2, chords: 1, arp: 1, bass: 1, lead: 2, perc: 1 },
  climax: { kick: 2, perc: 2, crash: 2, bass: 2, chords: 2, pad: 2, arp: 2, lead: 2 }
};
LV.chorus = LV.hook;
const LV_FAM = {
  edm: { intro: { kick: 2, hat: 1, ohat: 1, perc: 1, pad: 1 }, outro: { kick: 2, hat: 2, ohat: 1, perc: 1, bass: 1, pad: 1 } },
  dnb: { intro: { kick: 1, hat: 1, perc: 1, pad: 1, arp: 1 }, outro: { kick: 2, snare: 2, hat: 2, perc: 1, bass: 1, pad: 1 } },
  cine: { intro: { pad: 1, arp: 1 }, outro: { pad: 1, chords: 1, lead: 1 } },
  pop: { intro: { chords: 1, pad: 1, arp: 1, lead: 1 } },
  era: {
    intro: { pad: 1, lead: 1, perc: 1 },
    theme: { kick: 1, snare: 1, perc: 1, hat: 1, bass: 1, chords: 1, pad: 2, arp: 1, lead: 2 },
    bridge: { perc: 1, bass: 1, chords: 2, pad: 2, arp: 2, lead: 1 },
    climax: { kick: 2, snare: 2, clap: 2, hat: 2, ohat: 1, perc: 2, crash: 2, bass: 2, chords: 2, pad: 2, arp: 2, lead: 2 },
    outro: { pad: 1, chords: 1, lead: 1 }
  }
};
function level(fam, type, role) {
  const o = LV_FAM[fam] && LV_FAM[fam][type];
  const t = o || LV[type] || {};
  return t[role] || 0;
}

/* ---------- ноты и мотив ---------- */
function noteName(n, fl) { return NAMES[mod(n, 12)] + (Math.floor(n / 12) - (fl ? 0 : 1)); }
const RU = { 'до': 0, 'ре': 2, 'ми': 4, 'фа': 5, 'соль': 7, 'ля': 9, 'си': 11 };
const EN = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function parsePitch(tok, prev, fl) {
  const m = tok.toLowerCase().match(/^(до|ре|ми|фа|соль|ля|си|[a-g])(#|♯|b|♭|s)?(-?\d)?$/);
  if (!m) return null;
  let pc = (m[1] in RU) ? RU[m[1]] : EN[m[1]];
  if (m[2] === '#' || m[2] === '♯' || m[2] === 's') pc++; else if (m[2] === 'b' || m[2] === '♭') pc--;
  let n;
  if (m[3] !== undefined) n = (parseInt(m[3], 10) + (fl ? 0 : 1)) * 12 + pc;
  else if (prev != null) n = prev + mod(pc - prev + 6, 12) - 6;
  else n = 60 + mod(pc, 12);
  return (n >= 0 && n <= 127) ? n : null;
}
function parseMotif(text, stepTicks, fl) {
  const toks = String(text || '').trim().split(/[\s,;|]+/).filter(Boolean);
  const notes = [], errors = []; let t = 0, last = null, prev = null;
  for (const tok of toks) {
    const m = tok.match(/^(.+?)(?:[:*](\d+))?$/);
    const base = m[1], k = m[2] ? clamp(parseInt(m[2], 10), 1, 64) : 1, dt = k * stepTicks;
    if (base === '-' || base === '.' || base === 'r' || base === 'р' || base === 'п') { last = null; t += dt; continue; }
    if (base === '_' || base === '~') { if (last) last.d += dt; t += dt; continue; }
    const n = parsePitch(base, prev, fl);
    if (n == null) { errors.push(tok); continue; }
    last = { t, d: dt, n, v: 100 }; notes.push(last); prev = n; t += dt;
  }
  return { notes, len: t, errors };
}
function motifToText(notes, stepTicks, fl) {
  const out = []; let t = 0;
  const ns = notes.slice().sort((a, b) => a.t - b.t);
  for (let i = 0; i < ns.length; i++) {
    const nt = ns[i];
    const st = Math.round(nt.t / stepTicks);
    if (st > t) { const g = st - t; out.push(g > 1 ? '-:' + g : '-'); t = st; }
    if (st < t) continue;
    const next = ns[i + 1];
    let d = Math.max(1, Math.round(nt.d / stepTicks));
    if (next) d = Math.max(1, Math.min(d, Math.round(next.t / stepTicks) - st));
    out.push(noteName(nt.n, fl) + (d > 1 ? ':' + d : ''));
    t = st + d;
  }
  return out.join(' ');
}

/* ---------- лад, тональность, аккорды ---------- */
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa && sb ? s / Math.sqrt(sa * sb) : 0;
}
function detectKey(notes, opts) {
  opts = opts || {};
  const w = new Array(12).fill(0);
  notes.forEach((nt, i) => { w[mod(nt.n, 12)] += Math.min(nt.d / STEP, 8) + (i === 0 ? 1 : 0) + (i === notes.length - 1 ? .5 : 0); });
  const tot = w.reduce((a, b) => a + b, 0) || 1;
  let best = null;
  const modes = opts.mode ? [opts.mode] : (opts.modes || ['minor', 'major']);
  const keys = opts.key != null ? [opts.key] : [...Array(12).keys()];
  for (const mode of modes) for (const k of keys) {
    const prof = MINORISH[mode] ? KK_MIN : KK_MAJ;
    const x = prof.map((_, i) => prof[mod(i - k, 12)]);
    const inSc = scaleOf(mode).reduce((a, iv) => a + w[mod(k + iv, 12)], 0) / tot;
    const r = corr(w, x) + (inSc - 1) * 1.2 + (opts.pref === mode ? 0.06 : 0);
    if (!best || r > best.r) best = { key: k, mode, r };
  }
  return best;
}
function chordOf(key, mode, deg, ext) {
  let d = deg, dom = false;
  if (typeof deg === 'string') { d = parseInt(deg, 10); dom = true; }
  const sc = scaleOf(mode);
  const tone = k => { const i = d + k; return sc[mod(i, 7)] + 12 * Math.floor(i / 7); };
  let ints;
  if (dom) { const r = sc[d]; ints = [r, r + 4, r + 7]; if (ext >= 7) ints.push(r + 10); }
  else { ints = [tone(0), tone(2), tone(4)]; if (ext >= 7) ints.push(tone(6)); if (ext >= 9 && tone(8) - tone(0) === 14) ints.push(tone(8)); }
  const r0 = ints[0], rel = ints.map(x => x - r0), root = mod(key + r0, 12);
  return { root, rel, pcs: ints.map(x => mod(key + x, 12)), name: chordName(root, rel), roman: roman(d, rel), deg: d };
}
function chordName(root, rel) {
  const has = x => rel.includes(x);
  const third = has(4) ? 4 : 3, fifth = has(7) ? 7 : (has(6) ? 6 : 8);
  let q;
  if (third === 3 && fifth === 6) q = has(10) ? 'm7b5' : (has(9) ? 'dim7' : 'dim');
  else if (third === 3) q = has(10) ? (has(14) ? 'm9' : 'm7') : (has(11) ? 'mMaj7' : 'm');
  else if (fifth === 8) q = 'aug';
  else q = has(11) ? (has(14) ? 'maj9' : 'maj7') : (has(10) ? (has(14) ? '9' : '7') : '');
  return NAMES[root] + q;
}
function roman(d, rel) {
  const R = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][d];
  if (rel.includes(3) && rel.includes(6)) return R.toLowerCase() + '°';
  return rel.includes(3) ? R.toLowerCase() : R;
}
function voiceChord(pcs, prev, lo, hi) {
  const k = pcs.length, center = (lo + hi) / 2; let best = null, bc = Infinity;
  for (let inv = 0; inv < k; inv++) {
    const ord = pcs.slice(inv).concat(pcs.slice(0, inv));
    for (let base = lo; base <= hi; base++) {
      if (mod(base, 12) !== ord[0]) continue;
      const ns = [base];
      for (let j = 1; j < k; j++) { let n = ns[j - 1] + 1; while (mod(n, 12) !== ord[j]) n++; ns.push(n); }
      if (ns[k - 1] > hi) continue;
      const mean = ns.reduce((a, b) => a + b, 0) / k;
      let c = Math.abs(mean - center) * 0.4 * k;
      if (prev && prev.length === k) for (let j = 0; j < k; j++) c += Math.abs(ns[j] - prev[j]);
      else if (prev) c += Math.abs(mean - prev.reduce((a, b) => a + b, 0) / prev.length) * k;
      if (c < bc) { bc = c; best = ns; }
    }
  }
  return best || pcs.map((p, i) => lo + mod(p - lo, 12) + (i ? 12 : 0));
}

/* ---------- работа с мелодией ---------- */
function toDia(n, key, mode) {
  const sc = scaleOf(mode), rel = n - key, oct = Math.floor(rel / 12), pc = mod(rel, 12);
  let idx = sc.indexOf(pc), frac = 0;
  if (idx < 0) { idx = sc.indexOf(pc - 1); frac = 1; if (idx < 0) { idx = 0; } }
  return { d: oct * 7 + idx, frac };
}
function fromDia(d, key, mode) { const sc = scaleOf(mode); return key + Math.floor(d / 7) * 12 + sc[mod(d, 7)]; }
function shiftDia(notes, k, key, mode) {
  if (!k) return notes.map(n => Object.assign({}, n));
  return notes.map(n => { const q = toDia(n.n, key, mode); return Object.assign({}, n, { n: fromDia(q.d + k, key, mode) }); });
}
function fitScore(notes, chordAtBar) {
  let s = 0, tw = 0;
  for (const nt of notes) {
    const ch = chordAtBar(Math.floor(nt.t / BAR)); if (!ch) continue;
    const strong = nt.t % PULSE === 0 ? 1.6 : 1;
    const w = strong * Math.min(nt.d / STEP, 4); tw += w;
    const pc = mod(nt.n, 12);
    if (ch.pcs.slice(0, 3).includes(pc)) s += w; else if (ch.pcs.includes(pc)) s += .35 * w; else s -= .5 * w;
  }
  return tw ? s / tw : 0;
}
function nearestPc(n, pcs, prefer) {
  let best = n, bd = 99;
  for (let x = n - 7; x <= n + 7; x++) {
    if (!pcs.includes(mod(x, 12))) continue;
    const dd = Math.abs(x - n) - (prefer != null && mod(x, 12) === prefer ? 1.5 : 0);
    if (dd < bd) { bd = dd; best = x; }
  }
  return best;
}

/* ---------- генерация ---------- */
function structureOf(fam, length) {
  return STRUCT[fam][length].split(' ').map(s => { const m = s.match(/^([a-z]+)(\d+)$/); return { type: m[1], bars: +m[2] }; });
}
function progCandidates(st, mode) {
  if (st.progList && st.progList[mode]) return st.progList[mode].map(arr => ({ arr, pref: true }));
  if (PROGS[mode]) {
    const pool = ((st.progs && st.progs[mode]) || '').split('').filter(k => PROGS[mode][k]);
    return Object.keys(PROGS[mode]).map(k => ({ arr: PROGS[mode][k], pref: pool.includes(k) }));
  }
  return (MODAL[mode] || MODAL.dorian).map(arr => ({ arr, pref: true }));
}
function chooseProg(st, mode, motif, cb, key, rng) {
  const scores = progCandidates(st, mode).map(c => {
    let sc = c.pref ? 0.35 : 0;
    if (motif && motif.notes.length) sc += fitScore(motif.notes, b => chordOf(key, mode, c.arr[Math.floor(b / cb) % c.arr.length], 0));
    return { arr: c.arr, sc: sc + rng.f() * 0.25 };
  });
  scores.sort((a, b) => b.sc - a.sc);
  return scores[0].arr;
}
function altProg(st, mode, main, rng) {
  const c = progCandidates(st, mode);
  const opts = c.filter(x => x.arr !== main && String(x.arr[0]) !== String(main[0]) && new Set(x.arr.map(String)).size > 1);
  const pref = opts.filter(x => x.pref);
  const pool = (pref.length ? pref : opts).slice(0, 4);
  if (pool.length) return rng.ch(pool).arr;
  const other = c.filter(x => x.arr !== main);
  return other.length ? rng.ch(other).arr : main;
}

function generate(o) {
  const st = STYLES[o.style] || STYLES.trap;
  const fam = st.fam;
  const seed = o.seed >>> 0;
  const salts = o.salts || {};
  const dens = { low: .6, mid: 1, high: 1.4 }[o.energy || 'mid'] || 1;
  const rH = RNG(seed, 'harm', salts.chords || 0);
  const meter = METERS[o.meter] ? o.meter : (st.meter || '4/4');
  BAR = METERS[meter].bar; SPB = METERS[meter].spb; PULSE = METERS[meter].pulse;
  const stepT = o.step || 48;
  const motif0 = parseMotif(o.motifText || '', stepT, o.fl !== false);
  const hasMotif = motif0.notes.length > 0;

  // тональность и лад
  let key = (o.key === 'auto' || o.key == null) ? null : +o.key;
  let mode = (o.mode === 'auto' || !o.mode || !SCALES[o.mode]) ? null : o.mode;
  const modeList = st.scales ? Array.from(new Set(st.scales)) : ['minor', 'major'];
  const pref = st.scales ? rH.ch(st.scales) : (rH.f() < st.minor ? 'minor' : 'major');
  if (hasMotif && motif0.notes.length >= 2 && (key == null || mode == null)) {
    const d = detectKey(motif0.notes, { key, mode, pref, modes: modeList });
    if (key == null) key = d.key; if (mode == null) mode = d.mode;
  }
  if (mode == null) mode = pref;
  if (key == null) key = rH.ch(MINORISH[mode] ? [9, 0, 2, 4, 5, 7, 11, 1, 6] : [0, 2, 5, 7, 9, 10, 3]);

  const bpm = clamp(Math.round(o.bpm || st.bpm[2]), 50, 220);
  const cb = rH.ch(st.cb);
  const ext = rH.ch(st.ext);

  // мотив: длина в тактах
  let motif = null;
  if (hasMotif) {
    const Lb = motif0.len <= BAR ? 1 : motif0.len <= 2 * BAR ? 2 : 4;
    const lim = Lb * BAR;
    const notes = motif0.notes.filter(n => n.t < lim).map(n => Object.assign({}, n, { d: Math.min(n.d, lim - n.t) }));
    motif = { notes, Lb };
  }
  const mainP = chooseProg(st, mode, motif, cb, key, rH);
  const progs = { A: mainP, B: altProg(st, mode, mainP, rH), P: MINORISH[mode] ? [5, 6, 5, 6] : [3, 4, 3, 4] };

  // структура
  const plan = structureOf(fam, o.length || 'medium');
  const sections = []; let b0 = 0; const cnt = {};
  for (const p of plan) {
    cnt[p.type] = (cnt[p.type] || 0) + 1;
    let prog = 'A';
    if ((fam === 'pop' && p.type === 'verse') || p.type === 'bridge' || (fam === 'cine' && p.type === 'break')) prog = 'B';
    if (p.type === 'pre') prog = 'P';
    sections.push({ type: p.type, bars: p.bars, b0, t0: b0 * BAR, t1: (b0 + p.bars) * BAR, prog, name: SEC_NAMES[p.type] + (plan.filter(q => q.type === p.type).length > 1 ? ' ' + cnt[p.type] : '') });
    b0 += p.bars;
  }
  const totalBars = b0;
  const chords = [];
  for (const s of sections) {
    const arr = progs[s.prog], c = s.prog === 'P' ? 1 : cb;
    for (let i = 0; i < s.bars; i++) chords[s.b0 + i] = chordOf(key, mode, arr[Math.floor(i / c) % arr.length], ext);
  }
  const voicing = []; let pv = null;
  for (let b = 0; b < totalBars; b++) { pv = voiceChord(chords[b].pcs, pv, 55, 79); voicing[b] = pv; }

  // если мотива нет — придумываем
  let motifGenerated = false;
  if (!motif) {
    const rm = RNG(seed, 'motif', salts.lead || 0);
    motif = { notes: inventMotif(rm, fam, key, mode, b => chords[b]), Lb: 2 };
    motifGenerated = true;
  }

  const tracks = {}; TRACKS.forEach(t => tracks[t.id] = []);
  const has = new Set(st.tracks.split(' '));
  const C = {
    st, fam, key, mode, sections, chords, voicing, dens, tracks, seed, salts, motif, progs,
    rng: function () { const a = Array.prototype.slice.call(arguments); return RNG.apply(null, [seed, salts[a[0]] || 0].concat(a)); },
    add(role, t, d, n, v) { tracks[role].push({ t: Math.round(t), d: Math.max(1, Math.round(d)), n: clamp(Math.round(n), 0, 127), v: clamp(Math.round(v), 1, 127) }); }
  };
  const order = ['kick', 'snare', 'clap', 'hat', 'ohat', 'perc', 'bass', 'chords', 'pad', 'arp', 'lead'];
  for (const s of sections) for (const role of order) {
    let lvl = level(fam, s.type, role);
    if (role === 'snare' && s.type === 'build') lvl = 2;
    if (!lvl) continue;
    if (!has.has(role) && !(role === 'snare' && s.type === 'build')) continue;
    GEN[role](C, s, lvl);
  }
  genCrashRiser(C, has);
  transitions(C, has);
  // свинг
  const swingOn = o.swing !== false && st.swing > .5;
  if (swingOn) {
    const sh = Math.round((st.swing - .5) * 2 * STEP);
    for (const id in tracks) if (id !== 'lead' || motifGenerated) for (const n of tracks[id]) if (mod(n.t, 2 * STEP) === STEP) { n.t += sh; if (n.d > STEP) n.d -= sh; }
  }
  for (const id in tracks) tracks[id] = cleanup(tracks[id]);

  const list = TRACKS.filter(t => tracks[t.id].length).map(t => ({
    id: t.id, grp: t.grp, gm: t.gm, name: (st.names && st.names[t.id]) || t.name, notes: tracks[t.id]
  }));
  return {
    style: o.style, styleName: st.name, styleFile: st.en || st.name, era: !!st.era, bpm, key, mode, modeRu: MODE_RU[mode],
    keyName: NAMES[key] + MODE_SFX[mode], keyLong: NAMES[key] + ' ' + mode, meter, bar: BAR, spb: SPB, pulse: PULSE,
    cb, sections, chords, totalBars, ticks: totalBars * BAR,
    prog: { main: progs.A.map(d => chordOf(key, mode, d, ext).name), alt: progs.B.map(d => chordOf(key, mode, d, ext).name), mainRoman: progs.A.map(d => chordOf(key, mode, d, ext).roman) },
    motif: { notes: motif.notes, generated: motifGenerated, text: motifGenerated ? motifToText(motif.notes, STEP, o.fl !== false) : null, errors: motif0.errors },
    tracks: list, fl: o.fl !== false
  };
}

function inventMotif(r, fam, key, mode, chordAt) {
  const R = {
    beat: ['x.x...x.x.x.....', 'x..x..x...x.x...', 'x...x.x.x...x...', '..x.x.x...x..x..'],
    edm: ['x..x..x...x..x..', 'x.x.x...x.x.x...', 'x..x..x.x.x.x...'],
    dnb: ['x..x..x...x..x..', 'x.x.x...x.x.x...'],
    pop: ['x...x...x.x.x...', 'x.......x...x.x.', 'x...x.x.x.......', 'x.x.x...x...x...'],
    cine: ['x.......x...x...', 'x...........x...', 'x.......x.x.x...'],
    era: ['x...x...x.x.x...', 'x.......x...x.x.', 'x.x.x...x.......', 'x..x..x.x.......']
  }[fam];
  const RM = SPB === 12 ? (PULSE === 144 ? ['x.....x.....', 'x..x..x.....', 'x.xx..x..x..', 'x..x.xx.....'] : ['x...x...x...', 'x.x.x...x...', 'x.....x.x...', 'x...x.x.x.x.']) : R;
  const r1 = r.ch(RM), r2 = r.p(.55) ? r1 : r.ch(RM);
  const pos = [];
  [r1, r2].forEach((row, b) => { row = adapt(row); for (let i = 0; i < SPB; i++) if (row[i] === 'x') pos.push(b * BAR + i * STEP); });
  const notes = []; const ch0 = chordAt(0);
  let n = nearestPc(72, ch0.pcs.slice(0, 3), r.ch([ch0.pcs[0], ch0.pcs[1], ch0.pcs[2]]));
  for (let i = 0; i < pos.length; i++) {
    const t = pos[i], nx = pos[i + 1] != null ? pos[i + 1] : 2 * BAR;
    let d = nx - t; if (i === pos.length - 1) d = Math.min(d, 6 * STEP); else d = Math.min(d, 4 * STEP);
    if (i > 0) {
      const step = r.pick([0, 1, -1, 2, -2, 3, -3], [.1, .3, .3, .12, .12, .03, .03]);
      n = fromDia(toDia(n, key, mode).d + step, key, mode);
      const ch = chordAt(Math.floor(t / BAR));
      if (t % PULSE === 0 && ch) { const a = nearestPc(n, ch.pcs.slice(0, 3)); if (Math.abs(a - n) <= 2) n = a; }
      while (n > 81) n -= 12; while (n < 64) n += 12;
    }
    notes.push({ t, d, n, v: 100 });
  }
  const last = notes[notes.length - 1], chL = chordAt(1);
  if (chL) last.n = nearestPc(last.n, chL.pcs.slice(0, 3), chL.root);
  return notes;
}

/* барабаны */
/* паттерн из 16 или 12 шагов приводится к текущему размеру: 4/4 → 16 шагов, 3/4 и 6/8 → 12 */
function adapt(p) {
  if (p.length % SPB === 0) return p;
  const src = p.length % 16 === 0 ? 16 : p.length % 12 === 0 ? 12 : p.length;
  let out = '';
  for (let o = 0; o < p.length; o += src) { const bar = p.slice(o, o + src); out += SPB < src ? bar.slice(0, SPB) : (bar + bar).slice(0, SPB); }
  return out;
}
function patStep(p, bar) { p = adapt(p); const L = p.length / SPB; const off = (bar % L) * SPB; return p.slice(off, off + SPB); }
function velOf(c) { return c === 'X' ? 118 : c === 'x' ? 100 : c === 'o' ? 52 : 0; }
function tilePattern(C, role, p, s, lvl, scale) {
  const r = C.rng(role, 'hum', s.type);
  for (let b = 0; b < s.bars; b++) {
    const row = patStep(p, b);
    for (let i = 0; i < SPB; i++) {
      const c = row[i]; if (c === '.') continue;
      let v = velOf(c) * (lvl === 1 ? .78 : 1) * (scale || 1) + (r.f() - .5) * 10;
      C.add(role, s.t0 + b * BAR + i * STEP, STEP, DRUM, v);
    }
  }
}
const GEN = {
  kick(C, s, lvl) {
    if (s.type === 'build') { const nb = Math.max(1, Math.floor(s.bars * .75)); for (let b = 0; b < nb; b++) for (let q = 0; q * PULSE < BAR; q++) C.add('kick', s.t0 + b * BAR + q * PULSE, STEP, DRUM, 92 + b * 2); return; }
    const r = C.rng('kick', s.type);
    const p = lvl === 1 ? (C.fam === 'edm' || C.fam === 'dnb' ? ('x' + '.'.repeat(SPB / 2 - 1)).repeat(2) : 'x' + '.'.repeat(SPB - 1)) : r.ch(C.st.kick);
    tilePattern(C, 'kick', p, s, lvl);
  },
  snare(C, s, lvl) {
    if (s.type === 'build') {
      const n = s.bars;
      for (let b = 0; b < n; b++) {
        const pr = b / n; const rate = pr < .25 ? BEAT : pr < .5 ? BEAT / 2 : (b === n - 1 ? STEP / 2 : STEP);
        for (let t = 0; t < BAR; t += rate) {
          const abs = s.t0 + b * BAR + t; if (abs >= s.t1 - 2 * STEP) continue;
          C.add('snare', abs, Math.min(rate, STEP), DRUM, 55 + 65 * ((b * BAR + t) / (n * BAR)));
        }
      }
      return;
    }
    if (!C.st.snare) return;
    const r = C.rng('snare', s.type);
    tilePattern(C, 'snare', r.ch(C.st.snare), s, lvl);
    if (C.st.ghost && lvl === 2) {
      for (let b = 0; b < s.bars; b++) {
        const rg = C.rng('snare', 'ghost', s.type, b % 4);
        for (const i of [7, 10, 15].filter(i => i < SPB)) if (rg.p(.28 * C.dens)) C.add('snare', s.t0 + b * BAR + i * STEP, STEP, DRUM, 42 + rg.i(0, 10));
      }
    }
  },
  clap(C, s, lvl) { if (!C.st.clap) return; const r = C.rng('clap', s.type); tilePattern(C, 'clap', r.ch(C.st.clap), s, lvl, lvl === 1 ? .85 : 1); },
  ohat(C, s, lvl) {
    if (!C.st.ohat) return; const r = C.rng('ohat', s.type); const p = r.ch(C.st.ohat);
    for (let b = 0; b < s.bars; b++) { if (lvl === 1 && b % 2) continue; const row = patStep(p, b); for (let i = 0; i < SPB; i++) if (row[i] !== '.') C.add('ohat', s.t0 + b * BAR + i * STEP, 2 * STEP, DRUM, velOf(row[i]) * (lvl === 1 ? .7 : .9)); }
  },
  perc(C, s, lvl) { if (!C.st.perc) return; const r = C.rng('perc', s.type); tilePattern(C, 'perc', r.ch(C.st.perc), s, lvl, .85); },
  hat(C, s, lvl) {
    const kind = C.st.hat; if (!kind) return;
    const r = C.rng('hat', s.type, lvl);
    if (kind === 'pat') { tilePattern(C, 'hat', r.ch(C.st.hatPats), s, lvl, .8); return; }
    const phrase = [];
    for (let b = 0; b < 4; b++) {
      const bar = [];
      const push = (t, v) => bar.push({ t, v });
      if (kind === 'trap' || kind === 'drill') {
        const mask = adapt(kind === 'drill' ? 'x..x..x.x..x..x.' : 'x.x.x.x.x.x.x.x.');
        for (let i = 0; i < SPB; i++) {
          if (mask[i] === 'x') push(i * STEP, i % 4 === 0 ? 96 : 78);
          else if (lvl === 2 && kind === 'trap' && i % 2 && r.p(.2 * C.dens)) push(i * STEP, 62);
        }
        const roll = lvl === 2 && ((b === 3 && r.p(.85 * C.dens)) || (b === 1 && r.p(.45 * C.dens)));
        if (roll) {
          const rate = kind === 'drill' ? r.ch([16, 32]) : r.ch([12, 16, 8, 12]);
          const len = r.p(.5) ? BEAT : BEAT / 2;
          const start = r.ch([BAR - BEAT, BAR - BEAT / 2, BAR - 1.5 * BEAT]);
          const end = Math.min(BAR, start + len);
          for (let k = bar.length - 1; k >= 0; k--) if (bar[k].t >= start && bar[k].t < end) bar.splice(k, 1);
          let j = 0; const N = Math.round((end - start) / rate);
          for (let t = start; t < end - 1; t += rate, j++) push(t, 55 + 55 * (j / Math.max(1, N - 1)));
        }
      } else if (kind === 'straight8' || kind === 'soft8') {
        const soft = kind === 'soft8' ? .72 : 1;
        for (let i = 0; i < SPB; i += lvl === 1 ? 4 : 2) push(i * STEP, (i % 4 === 0 ? 96 : 66) * soft);
        if (lvl === 2) for (let i = 1; i < SPB; i += 2) if (r.p(.12 * C.dens)) push(i * STEP, 40);
      } else if (kind === 'sixteenths') {
        const acc = [88, 46, 66, 46];
        for (let i = 0; i < SPB; i++) { if (lvl === 1 && i % 4 !== 2) continue; push(i * STEP, acc[i % 4] + (r.f() - .5) * 8); }
      } else if (kind === 'dnb') {
        for (let i = 0; i < SPB; i += 2) push(i * STEP, i % 4 === 0 ? 90 : 70);
        if (lvl === 2) for (let i = 1; i < SPB; i += 2) if (r.p(.3 * C.dens)) push(i * STEP, 45);
      }
      bar.sort((a, b2) => a.t - b2.t);
      phrase.push(bar);
    }
    for (let b = 0; b < s.bars; b++) for (const h of phrase[b % 4]) C.add('hat', s.t0 + b * BAR + h.t, Math.min(STEP, 18), DRUM, h.v);
  },
  bass(C, s, lvl) {
    const kind = C.st.bass; const r = C.rng('bass', s.type, lvl);
    const lo = kind === '808' ? 34 : kind === 'reese' || kind === 'sustain' ? 31 : 36;
    const bn = pc => lo + mod(pc - lo, 12);
    if (kind === 'sustain') { for (const sp of spansOf(C, s)) C.add('bass', sp.t, sp.len, bn(C.chords[sp.b].root), lvl === 1 ? 80 : 96); return; }
    if (kind === 'drone') { const r0 = 31 + mod(C.key - 31, 12); for (let b = 0; b < s.bars; b += 2) C.add('bass', s.t0 + b * BAR, Math.min(2, s.bars - b) * BAR, r0, lvl === 1 ? 78 : 92); return; }
    for (let b = 0; b < s.bars; b++) {
      const abs = s.b0 + b, ch = C.chords[abs], nx = C.chords[abs + 1] || ch, t0 = s.t0 + b * BAR;
      const root = bn(ch.root), add = (t, d, n, v) => C.add('bass', t0 + t, d, n, v);
      const kicks = () => {
        let k = C.tracks.kick.filter(n => n.t >= t0 && n.t < t0 + BAR).map(n => n.t - t0);
        if (!k.length) { const row = patStep(C.st.kick[0], b); for (let i = 0; i < SPB; i++) if (row[i] !== '.') k.push(i * STEP); }
        if (!k.includes(0)) k.unshift(0);
        return k.sort((a, c) => a - c);
      };
      if (kind === '808') {
        let pos = lvl === 1 ? [0] : kicks();
        const glide = lvl === 2 && b % 2 === 1 && r.p(C.st.glide * C.dens);
        const g = (SPB - 2) * STEP;
        if (glide) pos = pos.filter(p => p < g);
        pos.forEach((p, i) => {
          let end = i + 1 < pos.length ? pos[i + 1] : BAR;
          if (glide && i === pos.length - 1) end = g + 8;
          add(p, end - p, root, 108);
        });
        if (glide) add(g, 2 * STEP, root + r.ch([12, 12, 7, 10]), 104);
      } else if (kind === 'offbeat') {
        for (let i = 2; i < SPB; i += 4) add(i * STEP, 36, i === SPB - 2 && r.p(.35) ? root + 12 : root, lvl === 1 ? 80 : 100);
      } else if (kind === 'deep') {
        const p = adapt(C.rng('bass', 'deeppat', s.type).ch(['x..x..x...x.x...', 'x.....x.x..x..x.', 'x..x....x.x..x..']));
        for (let i = 0; i < SPB; i++) if (p[i] === 'x') { const iv = i === 0 ? 0 : r.ch([0, 0, 12, ch.rel[2], ch.rel[1] + 12]); add(i * STEP, 2 * STEP, root + iv, 96); }
      } else if (kind === 'rolling') {
        for (let i = 0; i < SPB; i++) { if (i % 4 === 0) continue; if (lvl === 1 && i % 2) continue; add(i * STEP, 18, root + (r.p(.12) ? 12 : 0), i % 4 === 2 ? 104 : 82); }
      } else if (kind === 'reese') {
        if (lvl === 1) add(0, BAR, root, 96);
        else { const sp = Math.round(SPB * .625) * STEP; add(0, sp, root, 104); const nr = bn(nx.root); add(sp, BAR - sp, (abs % 4 === 3 && nr !== root) ? nr : root + r.ch([0, 0, 7, 12]), 98); }
      } else if (kind === 'octave8') {
        for (let i = 0; i < SPB; i += 2) add(i * STEP, 2 * STEP - 6, root + (i % 8 === 6 ? 12 : 0), i % 4 === 0 ? 102 : 86);
      } else if (kind === 'march') {
        for (let q = 0; q * PULSE < BAR; q++) { if (lvl === 1 && q) continue; let n = q % 2 ? root + ch.rel[2] : root; if (n > lo + 14) n -= 12; add(q * PULSE, lvl === 1 ? BAR - 8 : Math.round(PULSE * .6), n, q === 0 ? 104 : 88); }
      } else if (kind === 'pop' || kind === 'boombap') {
        const pos = lvl === 1 ? [0, Math.floor(SPB / 2) * STEP] : Array.from(new Set(kicks().concat(kind === 'pop' ? [6 * STEP] : []))).sort((a, c) => a - c);
        const nr = bn(nx.root);
        pos.forEach((p, i) => {
          const end = i + 1 < pos.length ? pos[i + 1] : BAR;
          let d = Math.min(end - p, (i === 0 ? 6 : 3) * STEP) - 4;
          let n = root; if (i > 0 && r.p(.3)) n = root + r.ch([12, ch.rel[2]]);
          add(p, d, n, i === 0 ? 106 : 92);
        });
        if (lvl === 2 && nr !== root && !pos.includes((SPB - 2) * STEP)) {
          const appr = fromDia(toDia(nr, C.key, C.mode).d + (nr > root ? -1 : 1), C.key, C.mode);
          add((SPB - 2) * STEP, 2 * STEP - 4, appr, 84);
        }
      } else if (kind === 'dembow') {
        for (const i of [0, 3, 6, 8, 11, 14].filter(i => i < SPB)) add(i * STEP, 2 * STEP, (i === 6 || i === 14) ? root + ch.rel[2] : root, i % 8 === 0 ? 104 : 90);
      }
    }
  },
  chords(C, s, lvl) {
    const kind = C.st.chords, r = C.rng('chords', s.type);
    const spans = spansOf(C, s);
    if (kind === 'sustain') { for (const sp of spans) for (const n of sp.v) C.add('chords', sp.t, sp.len, n, lvl === 1 ? 74 : 92); return; }
    for (let b = 0; b < s.bars; b++) {
      const abs = s.b0 + b, v = C.voicing[abs], t0 = s.t0 + b * BAR;
      if (kind === 'strum') {
        const re = C.rng('chords', 'strum', s.type, b % 2).p(.6);
        const sp = Math.round(SPB * .625) * STEP;
        v.forEach((n, j) => { const off = j * 5; C.add('chords', t0 + off, (re ? sp : BAR) - off, n, 78 - j * 3); if (re) C.add('chords', t0 + sp + off, BAR - sp - off, n, 66); });
      } else if (kind === 'pulse') {
        const stp = lvl === 1 ? SPB / 2 : 2;
        for (let i = 0; i < SPB; i += stp) v.forEach(n => C.add('chords', t0 + i * STEP, stp * STEP - 6, n, i % 4 === 0 ? 88 : 72));
      } else if (kind === 'stab') {
        const p = adapt(r.ch(C.st.stabs)), L = (C.st.stabLen || 2) * STEP;
        for (let i = 0; i < SPB; i++) if (p[i] === 'x') v.forEach(n => C.add('chords', t0 + i * STEP, L, n, lvl === 1 ? 72 : 94));
      }
    }
  },
  pad(C, s, lvl) {
    if (C.st.pad === 'drone') {
      const r0 = 43 + mod(C.key - 43, 12);
      for (let b = 0; b < s.bars; b += 4) for (const n of [r0, r0 + 7, r0 + 12]) C.add('pad', s.t0 + b * BAR, Math.min(4, s.bars - b) * BAR, n, lvl === 1 ? 58 : 70);
      return;
    }
    for (const sp of spansOf(C, s)) {
      const ch = C.chords[sp.b], r0 = 48 + mod(ch.root - 48, 12);
      const ns = [r0, r0 + ch.rel[2], r0 + 12 + ch.rel[1]]; if (ch.rel[3] != null) ns.push(r0 + 12 + ch.rel[3]); else ns.push(r0 + 12 + ch.rel[2]);
      for (const n of ns) C.add('pad', sp.t, sp.len, n, lvl === 1 ? 58 : 72);
    }
  },
  arp(C, s, lvl) {
    const kind = C.st.arp; if (!kind) return;
    const r = C.rng('arp', s.type, lvl);
    for (let b = 0; b < s.bars; b++) {
      const abs = s.b0 + b, ch = C.chords[abs], t0 = s.t0 + b * BAR;
      let pool = C.voicing[abs].slice(); while (pool[0] < 67) pool = pool.map(n => n + 12);
      const v0 = lvl === 1 ? 66 : 84;
      if (kind === 'cowbell') {
        const base = 72 + mod(ch.root - 72, 12), seq = [0, ch.rel[2], 12, ch.rel[1] + 12, ch.rel[2], 0];
        let j = 0; const p = adapt('x..x..x.x..x..x.');
        for (let i = 0; i < SPB; i++) if (p[i] === 'x') C.add('arp', t0 + i * STEP, 2 * STEP, base + seq[j++ % seq.length], i % 8 === 0 ? 100 : 84);
        continue;
      }
      const up = pool.concat([pool[0] + 12]);
      let rate = STEP, seq = up, gate = STEP - 4, mask = null;
      if (kind === 'up8') { rate = 2 * STEP; gate = 40; }
      if (kind === 'ostinato') { rate = 2 * STEP; seq = up.concat(up.slice(1, -1).reverse()); gate = 44; }
      if (kind === 'bells') { rate = 2 * STEP; seq = up.map(n => n + 12).concat(up.slice(1, -1).reverse().map(n => n + 12)); gate = 40; mask = C.rng('arp', 'mask', s.type, b % 2).ch(['x.x.xxx.', 'xx.x.x.x', 'x.xx.x.x']); }
      if (kind === 'rand16') { gate = 12; }
      const N = BAR / rate;
      for (let i = 0; i < N; i++) {
        if (mask && mask[i] !== 'x') continue;
        if (lvl === 1 && kind !== 'bells' && i % 2) continue;
        if (kind === 'rand16' && r.p(.25)) continue;
        const n = kind === 'rand16' ? r.ch(up) : seq[i % seq.length];
        C.add('arp', t0 + i * rate, gate, n, v0 + (i % 4 === 0 ? 10 : 0));
      }
    }
  },
  lead(C, s, lvl) {
    const verb = s.prog === 'A';
    const mel = melody(C, s, verb);
    for (const n of mel) {
      const bar = Math.floor(n.t / BAR);
      if (lvl === 1) {
        if (s.type === 'intro' || s.type === 'outro') { if (bar >= 4) continue; }
        else if (bar % 4 >= 2) continue;
      }
      C.add('lead', s.t0 + n.t, n.d, n.n, lvl === 1 ? n.v * .8 : n.v);
    }
  }
};
function spansOf(C, s) {
  const out = [];
  for (let b = 0; b < s.bars;) {
    const ch = C.chords[s.b0 + b]; let len = 1;
    while (b + len < s.bars && len < 4 && C.chords[s.b0 + b + len].name === ch.name) len++;
    out.push({ b: s.b0 + b, t: s.t0 + b * BAR, len: len * BAR, v: C.voicing[s.b0 + b] });
    b += len;
  }
  return out;
}

const melCache = {};
function melody(C, s, verbatim) {
  const k = [s.type, s.bars, s.prog, verbatim, C.seed, C.salts.lead || 0, C.key, C.mode].join(',');
  if (C._mel && C._mel[k]) return C._mel[k];
  const M = C.motif.notes, Lb = C.motif.Lb, U = Lb * BAR;
  const r = C.rng('lead', 'mel', s.type, s.prog);
  const nU = Math.ceil(s.bars / Lb);
  const lo = Math.min.apply(null, M.map(n => n.n)) - 7, hi = Math.max.apply(null, M.map(n => n.n)) + 7;
  const out = [];
  const tonic = chordOf(C.key, C.mode, 0, 0);
  for (let u = 0; u < nU; u++) {
    const ub = s.b0 + u * Lb;
    if (u * Lb >= s.bars) break;
    const chAt = bb => C.chords[ub + bb];
    let notes;
    if (u === 0 && verbatim) notes = M.map(n => Object.assign({}, n));
    else {
      let best = 0, bs = -1e9;
      for (let sh = -4; sh <= 4; sh++) {
        const cand = shiftDia(M, sh, C.key, C.mode);
        let sc = fitScore(cand, chAt) - Math.abs(sh) * .07 + r.f() * .05;
        if (cand.some(n => n.n < lo || n.n > hi)) sc -= 2;
        if (u % 4 === 2 && verbatim && sh === 0) sc += .15;
        if (sc > bs) { bs = sc; best = sh; }
      }
      notes = shiftDia(M, best, C.key, C.mode);
      if (u % 2 === 1 && r.p(.6)) notes = varyRhythm(notes, r, C.key, C.mode, U);
    }
    const last = u === nU - 1 || (u + 1) * Lb >= s.bars;
    const mid = nU >= 4 && u === nU / 2 - 1;
    if ((last || mid) && notes.length) {
      const ln = notes[notes.length - 1];
      const chEnd = chAt(Math.min(Lb - 1, Math.floor(ln.t / BAR))) || tonic;
      ln.n = last ? nearestPc(ln.n, chEnd.pcs.includes(tonic.root) ? [tonic.root] : chEnd.pcs.slice(0, 3), tonic.root) : nearestPc(ln.n, chEnd.pcs.slice(0, 3));
      ln.d = Math.max(ln.d, Math.min(U - ln.t, 2 * BEAT));
    }
    for (const n of notes) { const t = u * U + n.t; if (t < s.bars * BAR) out.push({ t, d: Math.min(n.d, s.bars * BAR - t), n: n.n, v: n.v || 100 }); }
  }
  C._mel = C._mel || {}; C._mel[k] = out;
  return out;
}
function varyRhythm(notes, r, key, mode, U) {
  const ns = notes.map(n => Object.assign({}, n));
  if (r.p(.6)) {
    const c = ns.map((n, i) => i).filter(i => ns[i].d >= 2 * STEP);
    if (c.length) {
      const i = r.ch(c), n = ns[i], h = Math.round(n.d / 2 / STEP) * STEP || STEP;
      const nn = { t: n.t + h, d: n.d - h, n: fromDia(toDia(n.n, key, mode).d + r.ch([1, -1, 2]), key, mode), v: (n.v || 100) - 10 };
      n.d = h; ns.splice(i + 1, 0, nn);
    }
  } else {
    const c = []; for (let i = 0; i < ns.length - 1; i++) if (ns[i].t + ns[i].d === ns[i + 1].t && ns[i + 1].d <= 2 * STEP) c.push(i);
    if (c.length) { const i = r.ch(c); ns[i].d += ns[i + 1].d; ns.splice(i + 1, 1); }
  }
  return ns;
}

function genCrashRiser(C, has) {
  const r = C.rng('crash', 'x');
  C.sections.forEach((s, i) => {
    if (has.has('crash')) {
      const prev = C.sections[i - 1];
      if (CLIMAX.includes(s.type) || (s.type === 'verse' && prev && prev.type !== 'verse' && r.p(.5)) || (C.fam === 'cine' && s.type === 'theme')) C.add('crash', s.t0, BAR, DRUM, 112);
    }
    if (has.has('riser') && (s.type === 'build' || s.type === 'pre')) C.add('riser', s.t0, s.bars * BAR, DRUM, 100);
  });
}
function cutRange(C, roles, a, b) {
  for (const role of roles) {
    const arr = C.tracks[role];
    for (let i = arr.length - 1; i >= 0; i--) {
      const n = arr[i];
      if (n.t >= a && n.t < b) arr.splice(i, 1);
      else if (n.t < a && n.t + n.d > a) n.d = a - n.t;
    }
  }
}
function transitions(C, has) {
  const S = C.sections, drums = ['kick', 'snare', 'clap', 'hat', 'ohat', 'perc'];
  for (let i = 0; i < S.length - 1; i++) {
    const s = S[i], n = S[i + 1], r = C.rng('fill', i);
    if (s.type === 'build' || s.type === 'pre') { cutRange(C, drums.concat(['bass']), s.t1 - 2 * STEP, s.t1); continue; }
    if (!CLIMAX.includes(n.type)) continue;
    if (C.fam === 'beat') {
      const cut = r.p(.5) ? 8 * STEP : 4 * STEP;
      cutRange(C, drums.concat(['bass']), s.t1 - cut, s.t1);
    } else {
      cutRange(C, ['kick', 'snare', 'hat'], s.t1 - BEAT, s.t1);
      const role = has.has('snare') ? 'snare' : has.has('clap') ? 'clap' : has.has('perc') ? 'perc' : null;
      if (role && s.bars >= 4) for (let k = 0; k < 4; k++) C.add(role, s.t1 - BEAT + k * STEP, STEP, DRUM, 78 + k * 12);
    }
    if (has.has('riser')) C.add('riser', s.t1 - BAR, BAR, DRUM, 96);
  }
}
function cleanup(arr) {
  arr.sort((a, b) => a.t - b.t || a.n - b.n);
  const out = [], last = {};
  for (const n of arr) {
    const p = last[n.n];
    if (p) {
      if (p.t === n.t) { p.v = Math.max(p.v, n.v); p.d = Math.max(p.d, n.d); continue; }
      if (p.t + p.d > n.t) p.d = n.t - p.t;
    }
    if (n.d < 1) continue;
    out.push(n); last[n.n] = n;
  }
  return out.filter(n => n.d >= 1);
}

/* ---------- разбор описания ---------- */
const ERA_WORDS = [
  ['rome', /(?<![а-я])рим|roman|(?<![a-z])rome|легион|гладиатор|цезар|империя рим/],
  ['antiquity', /антич|древнегреч|(?<![а-я])греч|эллин|спарт|афин|олимп|greek|greece|antiquity|египет|egypt|месопотам|вавилон/],
  ['medieval', /средневек|средние века|medieval|рыцар|knight|замок|castle|таверн|tavern|феодал|крестов|викинг|viking/],
  ['renaissance', /ренессанс|возрожден|renaissance|барокко|baroque|тюдор|tudor/],
  ['industrial', /промышлен|индустриал|industrial|паров|steam|викториан|victorian|(?<![a-z])xix|19[\s-]*век|фабрик|завод/],
  ['future', /будущ|future|космос|космич|(?<![a-z])space|sci-?fi|фантаст|межпланет|звездол|галакт|киберпанк|cyberpunk/],
  ['ancient', /первобыт|каменн[а-я]* век|пещер|племен|tribal|stone age|primitive|prehistoric|шаман|(?<![а-я])древн(?!егреч)/],
  ['modern', /современн|(?<![a-z])modern|(?<![a-z])xx(i)?[\s-]*век|20[\s-]*век/]
];
const STYLE_WORDS = [
  ['phonk', /фонк|phonk/], ['drill', /дрил|drill/], ['trap', /тр[эеа]п|trap/],
  ['lofi', /ло[уў]?-?фай|lo-?\s?fi|чилхоп|chill\s?hop/], ['deephouse', /(?<![а-яa-z])дип|deep[\s-]?house/],
  ['house', /хаус|house/], ['techno', /техно|techno/],
  ['dnb', /драм(?![а-я]*[- ]?машин)|dnb|d&b|drum\s?(and|n|'n')\s?bass|днб|джангл|jungle|ликвид|liquid|нейрофанк/],
  ['synthwave', /синтв[еэ]йв|synthwave|ретров[еэ]йв|retrowave|outrun|80-?х|восьмидесят/],
  ['reggaeton', /регг?етон|reggaeton|dembow|латин/],
  ['cinematic', /(?<![а-яa-z])кино|cinematic|саундтр|soundtrack|эпич|epic|оркестр|orchestr|эмбиент|ambient|трейлер|trailer/],
  ['boombap', /бум[- ]?б[эе]п|boom\s?bap|олдскул|old\s?school|хип[- ]?хоп|hip[- ]?hop|(?<![а-яa-z])р[эа]п(?![а-я]*тор)|(?<![a-z])rap(?![a-z])/],
  ['pop', /(?<![а-яa-z])поп(?![а-яa-z])|попс|поп-|(?<![a-z])pop(?![a-z])/]
];
function parseDescription(txt) {
  const raw = String(txt || ''), t = ' ' + raw.toLowerCase().replace(/ё/g, 'е') + ' ';
  const res = { labels: [] };
  const first = list => { let best = null; for (const [id, re] of list) { const m = t.match(re); if (m && (!best || m.index < best.i)) best = { id, i: m.index }; } return best; };
  const genre = first(STYLE_WORDS);
  const eras = ERA_WORDS.map(([id, re]) => { const m = t.match(re); return m ? { id, i: m.index } : null; }).filter(Boolean).sort((a, b) => a.i - b.i);
  // конкретная эпоха важнее общего «древний»; «современный трэп» — это жанр, а не эпоха
  let era = eras.find(x => x.id !== 'ancient' && x.id !== 'modern') || eras.find(x => x.id === 'ancient') || eras.find(x => x.id === 'modern');
  if (era && era.id === 'modern' && genre) era = null;
  res.style = era ? era.id : genre ? genre.id : undefined;
  if (res.style) res.labels.push((STYLES[res.style].era ? 'эпоха ' : 'стиль ') + STYLES[res.style].name);
  let m = t.match(/(\d{2,3})\s*(bpm|бпм|bmp|уд)/);
  if (!m) { const all = [...t.matchAll(/(?<![\d.])(\d{2,3})(?![\d]|\s*-?\s*(х|x|s|е|ые|ых|%|мин|сек|такт|bar))/g)].map(q => +q[1]).filter(v => v >= 60 && v <= 200); if (all.length) m = [0, all[0]]; }
  if (m) { res.bpm = clamp(+m[1], 50, 220); res.labels.push(res.bpm + ' BPM'); }
  const RUK = { 'до': 0, 'ре': 2, 'ми': 4, 'фа': 5, 'соль': 7, 'ля': 9, 'си': 11 };
  const MODEW = [['mixolydian', /миксолид|mixolyd/], ['dorian', /дорийск|dorian/], ['phrygian', /фригийск|phrygian/], ['lydian', /(?<!миксо)лидийск|(?<!mixo)lydian/], ['hijaz', /хиджаз|hijaz|восточн|арабск|arab/]];
  const modal = MODEW.find(([, re]) => re.test(t));
  let km = t.match(/(?<![а-я])(до|ре|ми|фа|соль|ля|си)[\s-]*(диез|бемоль)?[\s-]*(минор|мажор|дорийск|фригийск|миксолидийск|лидийск|хиджаз)/);
  if (km) { res.key = mod(RUK[km[1]] + (km[2] === 'диез' ? 1 : km[2] === 'бемоль' ? -1 : 0), 12); res.mode = km[3] === 'минор' ? 'minor' : km[3] === 'мажор' ? 'major' : null; }
  else {
    km = raw.match(/(?<![A-Za-z])([A-G])(#|b|♯|♭)?\s?(minor|major|min|maj|moll|dur|m|dorian|phrygian|mixolydian|lydian)(?![A-Za-z])/);
    if (km) { res.key = mod(EN[km[1].toLowerCase()] + (km[2] === '#' || km[2] === '♯' ? 1 : km[2] ? -1 : 0), 12); res.mode = /^(m|min|minor|moll)$/.test(km[3]) ? 'minor' : /^(maj|major|dur)$/.test(km[3]) ? 'major' : null; }
  }
  if (modal) res.mode = modal[0];
  if (res.key != null) { if (!res.mode) delete res.mode; res.labels.push('тональность ' + NAMES[res.key] + (res.mode ? MODE_SFX[res.mode] : '')); }
  else if (modal) res.labels.push('лад ' + MODE_RU[modal[0]]);
  else {
    if (/минор|minor/.test(t)) res.mode = 'minor'; else if (/мажор|major/.test(t)) res.mode = 'major';
    else if (/грус|мрач|т[её]мн|dark|sad|тоск|меланх|melanch|тревож|агресс|aggress|зл[оа]|ж[её]стк|ночн|night|хоррор|horror|страш|холодн|депресс/.test(t)) res.mode = 'minor';
    else if (/вес[её]л|радост|happy|светл|bright|позитив|солнеч|летн|summer|upbeat|uplift|празднич|беззабот/.test(t)) res.mode = 'major';
    if (res.mode) res.labels.push(res.mode === 'minor' ? 'минор' : 'мажор');
  }
  if (/спокойн|медлен|chill|(?<![а-я])чил|расслаб|мягк|soft|лирич|нежн|мечтат|dreamy|сонн|тих/.test(t)) res.energy = 'low';
  else if (/энерг|агресс|быстр|мощн|ж[её]стк|hard|клуб|club|драйв|drive|бодр|танц|взрыв|качов|кач[её]в/.test(t)) res.energy = 'high';
  if (res.energy) res.labels.push(res.energy === 'low' ? 'спокойно' : 'энергично');
  if (/коротк|short|набросок|демк|сниппет|snippet/.test(t)) res.length = 'short';
  else if (/длинн|полн[ыо]|long|full|расширен|extended/.test(t)) res.length = 'long';
  if (res.length) res.labels.push(res.length === 'short' ? 'коротко' : 'полная длина');
  if (/3\/4|вальс|waltz|менуэт|minuet|гальярд|galliard/.test(t)) res.meter = '3/4';
  else if (/6\/8|жига|(?<![a-z])jig|тарантелл|сицилиан/.test(t)) res.meter = '6/8';
  else if (/4\/4|марш|march/.test(t)) res.meter = '4/4';
  if (res.meter) res.labels.push('размер ' + res.meter);
  return res;
}

/* ---------- чтение MIDI (для загрузки мотива) ---------- */
function parseMidi(buf) {
  const u = new Uint8Array(buf); let p = 0;
  const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u[p + i]); p += n; return s; };
  const u32 = () => { const v = (u[p] << 24 | u[p + 1] << 16 | u[p + 2] << 8 | u[p + 3]) >>> 0; p += 4; return v; };
  const u16 = () => { const v = u[p] << 8 | u[p + 1]; p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = u[p++]; v = (v << 7) | (b & 127); } while (b & 128); return v; };
  if (str(4) !== 'MThd') throw new Error('Это не MIDI-файл');
  const hl = u32(); const fmt = u16(), nt = u16(), div = u16(); p += hl - 6;
  if (div & 0x8000) throw new Error('SMPTE-тайминг не поддерживается');
  const tracks = [];
  for (let k = 0; k < nt && p < u.length; k++) {
    if (str(4) !== 'MTrk') break;
    const len = u32(), end = p + len; let t = 0, rs = 0; const on = {}, notes = []; let name = '';
    while (p < end) {
      t += vlq(); let st = u[p];
      if (st & 0x80) p++; else st = rs;
      if (st === 0xFF) { const ty = u[p++]; const l = vlq(); if (ty === 3) { name = ''; for (let i = 0; i < l; i++) name += String.fromCharCode(u[p + i]); } p += l; continue; }
      if (st === 0xF0 || st === 0xF7) { p += vlq(); continue; }
      rs = st; const hi = st & 0xF0, ch = st & 15;
      if (hi === 0x90 || hi === 0x80) {
        const n = u[p++], v = u[p++], key = ch * 128 + n;
        if (hi === 0x90 && v > 0) { (on[key] = on[key] || []).push({ t, v }); }
        else if (on[key] && on[key].length) { const s = on[key].shift(); notes.push({ t: s.t, d: Math.max(1, t - s.t), n, v: s.v, ch }); }
      } else if (hi === 0xC0 || hi === 0xD0) p += 1; else p += 2;
    }
    p = end;
    const sc = PPQ / div;
    tracks.push({ name, notes: notes.map(n => ({ t: Math.round(n.t * sc), d: Math.max(1, Math.round(n.d * sc)), n: n.n, v: n.v, ch: n.ch })).sort((a, b) => a.t - b.t) });
  }
  return { format: fmt, tracks };
}
function melodyFromMidi(buf, maxBars) {
  const m = parseMidi(buf);
  const cand = m.tracks.filter(tr => tr.notes.some(n => n.ch !== 9)).sort((a, b) => b.notes.length - a.notes.length)[0];
  if (!cand) throw new Error('В файле нет нот');
  let ns = cand.notes.filter(n => n.ch !== 9);
  const shift = Math.floor(ns[0].t / BAR44) * BAR44;
  const q = {};
  for (const n of ns) { const t = Math.round((n.t - shift) / STEP) * STEP; if (t >= maxBars * BAR44) continue; if (!q[t] || n.n > q[t].n) q[t] = { t, d: Math.max(STEP, Math.round(n.d / STEP) * STEP), n: n.n, v: n.v }; }
  return Object.values(q).sort((a, b) => a.t - b.t);
}

/* ---------- запись MIDI ---------- */
function vlqBytes(n) { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; }
function ascii(s) { return String(s).replace(/[^\x20-\x7E]/g, '?'); }
function metaText(type, s) { const b = Array.from(ascii(s)).map(c => c.charCodeAt(0)); return [0xFF, type].concat(vlqBytes(b.length), b); }
function chunk(events) {
  events.sort((a, b) => a.t - b.t || a.o - b.o);
  const data = []; let last = 0;
  for (const e of events) { data.push.apply(data, vlqBytes(e.t - last)); data.push.apply(data, e.b); last = e.t; }
  data.push(0, 0xFF, 0x2F, 0);
  const L = data.length;
  return [0x4D, 0x54, 0x72, 0x6B, (L >>> 24) & 255, (L >>> 16) & 255, (L >>> 8) & 255, L & 255].concat(data);
}
function keySig(key, mode) {
  const off = { major: 0, minor: 3, dorian: -2, phrygian: -4, mixolydian: 5, lydian: 7, hijaz: -4 }[mode] || 0;
  const maj = mod(key + off, 12);
  const sf = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: -6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 }[maj];
  return [0xFF, 0x59, 2, sf & 255, mode === 'minor' ? 1 : 0];
}
function exportTracks(song, opts) {
  opts = opts || {};
  const out = [];
  let ch = 0; const nextCh = () => { if (ch === 9) ch++; const c = ch % 16; ch++; return c; };
  if (opts.gm) {
    const dr = song.tracks.filter(t => t.gm != null && (t.grp === 'drum' || t.id === 'crash'));
    const notes = []; dr.forEach(t => t.notes.forEach(n => notes.push(Object.assign({}, n, { n: t.gm }))));
    if (notes.length) out.push({ id: 'drums', name: 'Drums (FPC)', ch: 9, notes: cleanup(notes) });
    song.tracks.filter(t => !dr.includes(t)).forEach(t => out.push({ id: t.id, name: t.name, ch: nextCh(), notes: t.notes }));
  } else song.tracks.forEach(t => out.push({ id: t.id, name: t.name, ch: nextCh(), notes: t.notes }));
  return out;
}
function writeMidi(song, opts) {
  opts = opts || {};
  const parts = exportTracks(song, opts).filter(t => !opts.only || t.id === opts.only);
  const conductor = [
    { t: 0, o: 0, b: metaText(3, opts.title || ((song.styleFile || song.styleName) + ' ' + song.bpm + ' BPM ' + song.keyName)) },
    { t: 0, o: 0, b: [0xFF, 0x51, 3].concat([16, 8, 0].map(s => (Math.round(60000000 / song.bpm) >> s) & 255)) },
    { t: 0, o: 0, b: [0xFF, 0x58, 4].concat((METERS[song.meter] || METERS['4/4']).ts) },
    { t: 0, o: 0, b: keySig(song.key, song.mode) }
  ];
  if (opts.markers !== false) song.sections.forEach(s => conductor.push({ t: s.t0, o: 1, b: metaText(6, s.name) }));
  const chunks = [chunk(conductor)];
  for (const tr of parts) {
    const ev = [{ t: 0, o: 0, b: metaText(3, tr.name) }];
    for (const n of tr.notes) {
      ev.push({ t: n.t, o: 2, b: [0x90 | tr.ch, n.n, n.v] });
      ev.push({ t: n.t + n.d, o: 1, b: [0x80 | tr.ch, n.n, 0] });
    }
    chunks.push(chunk(ev));
  }
  const n = chunks.length;
  const head = [0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (n >> 8) & 255, n & 255, 0, PPQ];
  const total = head.length + chunks.reduce((a, c) => a + c.length, 0);
  const u = new Uint8Array(total); let p = 0;
  u.set(head, p); p += head.length; for (const c of chunks) { u.set(c, p); p += c.length; }
  return u;
}

/* ---------- ZIP (без сжатия) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function utf8(s) { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s); return Uint8Array.from(Buffer.from(s, 'utf8')); }
function zip(files, date) {
  const d = date || new Date();
  const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
  const dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  const parts = [], central = []; let off = 0;
  const w16 = (a, v) => a.push(v & 255, (v >> 8) & 255), w32 = (a, v) => a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255);
  for (const f of files) {
    const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
    const h = []; w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, dt); w16(h, dd); w32(h, crc); w32(h, data.length); w32(h, data.length); w16(h, name.length); w16(h, 0);
    parts.push(Uint8Array.from(h), name, data);
    const c = []; w32(c, 0x02014b50); w16(c, 20); w16(c, 20); w16(c, 0x0800); w16(c, 0); w16(c, dt); w16(c, dd); w32(c, crc); w32(c, data.length); w32(c, data.length); w16(c, name.length); w16(c, 0); w16(c, 0); w16(c, 0); w16(c, 0); w32(c, 0); w32(c, off);
    central.push(Uint8Array.from(c), name);
    off += h.length + name.length + data.length;
  }
  const cs = central.reduce((a, c) => a + c.length, 0);
  const e = []; w32(e, 0x06054b50); w16(e, 0); w16(e, 0); w16(e, files.length); w16(e, files.length); w32(e, cs); w32(e, off); w16(e, 0);
  const all = parts.concat(central, [Uint8Array.from(e)]);
  const u = new Uint8Array(all.reduce((a, c) => a + c.length, 0)); let p = 0;
  for (const c of all) { u.set(c, p); p += c.length; }
  return u;
}

function infoText(song, opts) {
  const L = [];
  const bars = b => 'такты ' + (b.b0 + 1) + '–' + (b.b0 + b.bars);
  const sec = song.ticks / (song.bpm / 60 * PPQ);
  L.push('ЗАГОТОВКА ДЛЯ FL STUDIO');
  L.push('Стиль: ' + song.styleName + '   Темп: ' + song.bpm + ' BPM   Тональность: ' + song.keyLong + ' (' + (MODE_RU[song.mode] || song.mode) + ')   Размер: ' + (song.meter || '4/4'));
  L.push('Длина: ' + song.totalBars + ' тактов, около ' + Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0'));
  L.push('Основная гармония: ' + song.prog.main.join(' – ') + '  (' + song.prog.mainRoman.join(' – ') + ')');
  if (song.sections.some(s => s.prog === 'B')) L.push('Вторая гармония (куплет/бридж): ' + song.prog.alt.join(' – '));
  L.push('Мотив: ' + (song.motif.generated ? 'придуман генератором' : 'ваш') + (opts.motifText ? '  [' + opts.motifText + ']' : ''));
  L.push('');
  L.push('СТРУКТУРА');
  song.sections.forEach(s => {
    const seen = []; for (let b = s.b0; b < s.b0 + s.bars; b++) { const n = song.chords[b].name; if (seen[seen.length - 1] !== n) seen.push(n); if (seen.length >= 8) break; }
    L.push('  ' + s.name.padEnd(14) + bars(s).padEnd(16) + seen.slice(0, 4).join(' '));
  });
  L.push('');
  L.push('ПАРТИИ (каналы)');
  const pl = n => { const a = n % 10, b = n % 100; return n + (a === 1 && b !== 11 ? ' нота' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? ' ноты' : ' нот'); };
  exportTracks(song, opts).forEach((t, i) => L.push('  ' + String(i + 1).padStart(2) + '. ' + t.name.padEnd(14) + pl(t.notes.length)));
  L.push('');
  L.push('КАК ОТКРЫТЬ');
  L.push('1. FL Studio: File > Import > MIDI file > выберите *_FULL.mid. В окне импорта оставьте "Start new project".');
  if (song.meter && song.meter !== '4/4') L.push('   Размер ' + song.meter + ': в окне импорта включите импорт размера (time signature) или задайте его в проекте вручную.');
  L.push('2. Каждая партия станет отдельным каналом в Channel Rack, паттерн уже стоит в Playlist, маркеры секций — на таймлайне.');
  L.push('3. Замена звука: правый клик по каналу > Replace > нужный VST. Ноты в piano roll сохранятся.');
  if (opts.gm) L.push('4. Ударные лежат одной партией по раскладке GM — подходят для FPC (Kick 36, Snare 38, Clap 39, Hat 42, Open Hat 46, Crash 49).');
  else L.push('4. Каждый барабан — своя партия на ноте C5. Перетащите сэмпл из браузера прямо на канал — ноты останутся.');
  L.push('5. 808 с глайдами: в канале включите Mono и Porta (или Slide в своём плагине) — перекрывающиеся ноты дадут подтяжку.');
  L.push('6. В папке parts — те же партии по отдельности: их можно перетащить на каналы своего шаблона с готовыми VST.');
  L.push('7. Сохраните проект как .flp — это и есть заготовка.');
  return '﻿' + L.join('\r\n');
}
function buildZip(song, opts) {
  opts = opts || {};
  const base = ((song.styleFile || song.styleName).replace(/[^A-Za-z0-9]+/g, '') + '_' + song.bpm + 'bpm_' + song.keyName.replace('#', 's').replace(/\s+/g, '_'));
  const files = [{ name: base + '_FULL.mid', data: writeMidi(song, opts) }];
  exportTracks(song, opts).forEach((t, i) => files.push({ name: 'parts/' + String(i + 1).padStart(2, '0') + '_' + t.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') + '.mid', data: writeMidi(song, Object.assign({}, opts, { only: t.id, markers: false, title: t.name })) }));
  files.push({ name: base + '_info.txt', data: infoText(song, opts) });
  return { name: base + '.zip', base, data: zip(files), files };
}

const API = { PPQ, STEP, BEAT, BAR: BAR44, NAMES, STYLES, SCALES, METERS, MODE_RU, TRACKS, generate, parseMotif, motifToText, parsePitch, noteName, detectKey, parseDescription, parseMidi, melodyFromMidi, writeMidi, buildZip, exportTracks, crc32, zip, infoText, chordOf };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.BeatEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);
