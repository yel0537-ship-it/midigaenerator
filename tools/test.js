const E = require('../engine.js');
const fs = require('fs');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const motifs = ['', 'A5 C6 E6 D6:2 C6 B5:2', 'C5 E5 G5 A5:2 - G5 E5 D5:4 C5:4', 'ля4 до5 ми5 _ ре5', 'F#5 A5 C#6 B5 A5 F#5:2 E5 F#5:4 - A5 B5 C#6:2 B5 A5:4'];
for (const style of Object.keys(E.STYLES)) for (const length of ['short', 'medium', 'long']) for (const m of motifs) {
  const song = E.generate({ style, length, motifText: m, step: 48, seed: 12345, fl: true, energy: 'mid' });
  ok(song.tracks.length >= 6, style + ' tracks ' + song.tracks.length);
  for (const t of song.tracks) for (const n of t.notes) {
    if (!(n.t >= 0 && n.d >= 1 && n.n >= 0 && n.n <= 127 && n.v >= 1 && n.v <= 127 && n.t + n.d <= song.ticks + 384)) { ok(false, style + ' bad note ' + t.id + JSON.stringify(n)); break; }
  }
  // same-pitch overlap check
  for (const t of song.tracks) { const last = {}; for (const n of t.notes) { const p = last[n.n]; if (p && p.t + p.d > n.t) { ok(false, style + ' overlap ' + t.id); break; } last[n.n] = n; } }
  const mid = E.writeMidi(song, {});
  const back = E.parseMidi(mid.buffer);
  const parts = E.exportTracks(song, {});
  ok(back.tracks.length === parts.length + 1, 'track count');
  parts.forEach((p, i) => ok(back.tracks[i + 1].notes.length === p.notes.length, style + ' roundtrip ' + p.name + ' ' + back.tracks[i + 1].notes.length + ' vs ' + p.notes.length));
  const gm = E.writeMidi(song, { gm: true }); E.parseMidi(gm.buffer);
  if (m && m.startsWith('A5') && length === 'medium') {
    const lead = song.tracks.find(t => t.id === 'lead');
    const hook = song.sections.find(s => ['hook', 'chorus', 'drop', 'climax', 'theme'].includes(s.type) && s.prog === 'A');
    const first = lead.notes.filter(n => n.t >= hook.t0 && n.t < hook.t0 + 384).map(n => E.noteName(n.n, true));
    console.log(style.padEnd(10), song.bpm, song.keyName.padEnd(4), song.prog.main.join('-').padEnd(22), 'bars', song.totalBars, 'tracks', song.tracks.map(t => t.name + ':' + t.notes.length).join(' '));
    console.log('           hook lead bar1:', first.join(' '), '| sections', song.sections.map(s => s.name + '/' + s.bars).join(' '));
  }
}
// motif generation determinism & reroll
const a = E.generate({ style: 'trap', seed: 7, motifText: '' }), b = E.generate({ style: 'trap', seed: 7, motifText: '' }), c = E.generate({ style: 'trap', seed: 7, motifText: '', salts: { hat: 1 } });
ok(JSON.stringify(a.tracks) === JSON.stringify(b.tracks), 'determinism');
ok(JSON.stringify(a.tracks.find(t => t.id === 'kick')) === JSON.stringify(c.tracks.find(t => t.id === 'kick')), 'reroll hat keeps kick');
ok(JSON.stringify(a.tracks.find(t => t.id === 'hat')) !== JSON.stringify(c.tracks.find(t => t.id === 'hat')), 'reroll hat changes hat');
console.log('generated motif:', a.motif.text);
// key detection
const pm = E.parseMotif('A4 C5 E5 D5:2 C5 B4:2 A4:4', 48, true);
console.log('detect', JSON.stringify(E.detectKey(pm.notes, { pref: 'minor' })));
// description
for (const d of ['мрачный трэп 140 bpm', 'весёлый поп в до мажоре, коротко', 'дип хаус 122, спокойный', 'грустный лоуфай как в 80-х', 'жёсткий дрилл', 'synthwave 80s night drive in F#m', 'попробую что-то эпичное для трейлера', 'драм энд бейс, ликвид, 174', 'фонк для дрифта', 'олдскул рэп бит 90 бпм']) console.log(d.padEnd(45), JSON.stringify(E.parseDescription(d)));
// zip
const z = E.buildZip(E.generate({ style: 'house', seed: 3, motifText: 'C5 E5 G5' }), { motifText: 'C5 E5 G5' });
fs.writeFileSync(require('path').join(require('os').tmpdir(),'beatgen-test.zip'), z.data);
fs.writeFileSync(require('path').join(require('os').tmpdir(),'beatgen-full.mid'), z.files[0].data);
console.log('zip', z.name, z.data.length, z.files.map(f => f.name).join(', '));
// midi import of our own file as motif
const mel = E.melodyFromMidi(z.files.find(f => f.name.includes('Lead')).data.buffer, 4);
console.log('melodyFromMidi', mel.length, E.motifToText(mel, 24, true).slice(0, 80));
console.log(fails ? fails + ' FAILS' : 'ALL OK');
