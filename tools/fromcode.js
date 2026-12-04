// node fromcode.js 'BEATGEN:{...}' outdir  — собирает тот же архив, что и страница
const E = require('../engine.js');
const fs = require('fs');
const raw = process.argv[2] || '';
const out = process.argv[3] || '.';
const c = JSON.parse(raw.replace(/^\s*BEATGEN:/, ''));
const o = { style: c.style, bpm: +c.bpm, key: c.key, mode: c.mode, meter: c.meter || 'auto', length: c.length, energy: c.energy, motifText: c.motif, step: +c.step, fl: c.fl !== false, seed: +c.seed || 0, salts: c.salts || {}, swing: c.swing !== false };
let song = E.generate(o);
if (song.motif.generated) { o.motifText = song.motif.text; o.step = 24; song = E.generate(o); }
const z = E.buildZip(song, { gm: c.drum === 'gm', motifText: o.motifText.trim() });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/' + z.name, z.data);
console.log(out + '/' + z.name, song.styleName, song.bpm, song.keyName, song.prog.main.join('-'), song.tracks.length + ' tracks');
