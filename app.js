{
const E = window.BeatEngine;
const $ = id => document.getElementById(id);
let BAR = E.BAR; const PPQ = E.PPQ;
const COL = { drum: '#ff6b4a', fx: '#9aa7b6', bass: '#a481ff', harm: '#2fc2ad', mel: '#f0d24a' };
const ROW = 26, HEAD = 24;
const S = { song: null, salts: {}, mute: {}, solo: {}, selTrack: 'lead', selSec: 1, cursor: 0, oct: 5, downloads: null };
const el = {};
['desc','chips','gen','motif','step','motifPlay','motifNew','motifErr','kb','octDn','octUp','octLbl','kdur','kRest','kBack','midiIn','motifClr',
 'style','bpm','key','mode','length','energy','swing','flOct','seed','install','facts','play','playIco','pos','time','vol','variant','dl',
 'lab','cvwrap','cvPl','ph','status','prTitle','prTrack','prSec','prog','prwrap','cvPr','ph2','zipInfo','drumHint','sampleNote'].forEach(k => el[k] = $(k));

/* ---------- заполнение списков ---------- */
{
  const opt = ([k, s]) => `<option value="${k}">${s.name}</option>`, all = Object.entries(E.STYLES);
  el.style.innerHTML = `<optgroup label="Эпохи для игры">${all.filter(x => x[1].era).map(opt).join('')}</optgroup><optgroup label="Современные жанры">${all.filter(x => !x[1].era).map(opt).join('')}</optgroup>`;
}
el.key.innerHTML += E.NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
const drumMode = () => (document.querySelector('input[name=drum]:checked') || {}).value || 'split';

/* ---------- сохранение вводных ---------- */
el.meter = $('meter');
const FIELDS = ['desc', 'motif', 'step', 'style', 'bpm', 'key', 'mode', 'meter', 'length', 'energy', 'seed'];
function save() {
  try {
    const o = {}; FIELDS.forEach(k => o[k] = el[k].value);
    o.swing = el.swing.checked; o.fl = el.flOct.checked; o.drum = drumMode();
    localStorage.setItem('beatgen.v1', JSON.stringify(o));
  } catch (e) {}
}
function load() {
  try {
    const o = JSON.parse(localStorage.getItem('beatgen.v1') || 'null'); if (!o) return false;
    FIELDS.forEach(k => { if (o[k] != null) el[k].value = o[k]; });
    el.swing.checked = o.swing !== false; el.flOct.checked = o.fl !== false;
    const r = document.querySelector(`input[name=drum][value="${o.drum}"]`); if (r) r.checked = true;
    return true;
  } catch (e) { return false; }
}

/* ---------- генерация ---------- */
function opts() {
  return { style: el.style.value, bpm: +el.bpm.value, key: el.key.value, mode: el.mode.value, meter: el.meter.value, length: el.length.value, energy: el.energy.value,
    motifText: el.motif.value, step: +el.step.value, fl: el.flOct.checked, seed: +el.seed.value || 0, salts: S.salts, swing: el.swing.checked };
}
function regen() {
  let song = E.generate(opts());
  if (song.motif.generated) { el.motif.value = song.motif.text; el.step.value = '24'; song = E.generate(opts()); }
  S.song = song; BAR = song.bar;
  const errs = song.motif.errors || [];
  el.motifErr.hidden = !errs.length;
  if (errs.length) el.motifErr.textContent = 'Не понял: ' + errs.slice(0, 6).join(', ') + '. Пример записи: A5, C#6, Eb5, ля5.';
  if (!song.tracks.find(t => t.id === S.selTrack)) S.selTrack = song.tracks[song.tracks.length - 1].id;
  if (S.selSec >= song.sections.length) S.selSec = 0;
  if (S.cursor > song.ticks) S.cursor = 0;
  renderFacts(); renderLabels(); fillPrSelects(); drawAll(); save();
  if (P.on) startPlay(curTick());
}
function applyDesc() {
  const d = E.parseDescription(el.desc.value);
  if (d.style) { el.style.value = d.style; if (!d.bpm) el.bpm.value = E.STYLES[d.style].bpm[2]; if (!d.mode) el.mode.value = 'auto'; if (!d.meter) el.meter.value = 'auto'; }
  if (d.meter) el.meter.value = d.meter;
  if (d.bpm) el.bpm.value = d.bpm;
  if (d.key != null) el.key.value = d.key;
  if (d.mode) el.mode.value = d.mode;
  if (d.energy) el.energy.value = d.energy;
  if (d.length) el.length.value = d.length;
  el.chips.innerHTML = '';
  if (!d.labels.length) { const c = document.createElement('span'); c.className = 'chip dim'; c.textContent = el.desc.value.trim() ? 'ключевых слов не нашёл — беру параметры ниже' : 'описание пустое — беру параметры ниже'; el.chips.appendChild(c); }
  d.labels.forEach(l => { const c = document.createElement('span'); c.className = 'chip'; c.textContent = l; el.chips.appendChild(c); });
}
const newSeed = () => { el.seed.value = Math.floor(Math.random() * 999999); };

/* ---------- сводка ---------- */
function fmtTime(sec) { sec = Math.max(0, sec); return Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0'); }
function renderFacts() {
  const s = S.song, dur = s.ticks / PPQ * 60 / s.bpm;
  const f = [[s.era ? 'Эпоха' : 'Стиль', s.styleName], ['Темп', s.bpm + ' BPM'], ['Тональность', E.NAMES[s.key] + ' ' + s.modeRu], ['Размер', s.meter], ['Длина', s.totalBars + ' тактов · ' + fmtTime(dur)], ['Партий', exportCount()]];
  el.facts.innerHTML = '';
  f.forEach(([a, b]) => { const d = document.createElement('span'); d.className = 'fact'; d.append(a + ' '); const x = document.createElement('b'); x.textContent = b; d.append(x); el.facts.appendChild(d); });
  const alt = s.sections.some(x => x.prog === 'B');
  el.prog.innerHTML = '';
  const b = document.createElement('b'); b.textContent = s.prog.main.join(' – ');
  el.prog.append('Аккорды: ', b, ' (' + s.prog.mainRoman.join('–') + ')' + (alt ? ', куплет/бридж: ' + s.prog.alt.join(' – ') : ''));
  el.drumHint.textContent = drumMode() === 'gm'
    ? 'Ударные одной партией по GM: Kick 36, Snare 38, Clap 39, Hat 42, Open Hat 46, Crash 49 — открывайте в FPC.'
    : 'Каждый барабан — отдельный канал на ноте C5: перетащите свой сэмпл прямо на канал. Для 808 с глайдами включите в канале Mono и Porta.';
}
const exportCount = () => String(E.exportTracks(S.song, { gm: drumMode() === 'gm' }).length);

/* ---------- плейлист ---------- */
function renderLabels() {
  el.lab.innerHTML = '';
  for (const t of S.song.tracks) {
    const r = document.createElement('div'); r.className = 'lr' + (t.id === S.selTrack ? ' sel' : ''); r.dataset.id = t.id;
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = COL[t.grp];
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name; nm.title = t.name;
    const m = btn('M', 'm', 'Заглушить ' + t.name, !!S.mute[t.id]), s = btn('S', 's', 'Соло ' + t.name, !!S.solo[t.id]);
    r.append(dot, nm, m, s);
    if (!['pad', 'crash', 'riser'].includes(t.id)) { const g = btn('↻', 'g', (t.id === 'chords' ? 'Другая гармония' : 'Перегенерировать ' + t.name)); r.append(g); }
    el.lab.appendChild(r);
  }
}
function btn(txt, cls, label, pressed) {
  const b = document.createElement('button'); b.className = cls; b.textContent = txt; b.setAttribute('aria-label', label); b.title = label;
  if (pressed != null) b.setAttribute('aria-pressed', pressed ? 'true' : 'false'); return b;
}
el.lab.addEventListener('click', e => {
  const r = e.target.closest('.lr'); if (!r) return; const id = r.dataset.id;
  if (e.target.classList.contains('m')) { S.mute[id] = !S.mute[id]; e.target.setAttribute('aria-pressed', S.mute[id]); drawPl(); return; }
  if (e.target.classList.contains('s')) { S.solo[id] = !S.solo[id]; e.target.setAttribute('aria-pressed', S.solo[id]); drawPl(); return; }
  if (e.target.classList.contains('g')) { S.salts[id] = (S.salts[id] || 0) + 1; S.selTrack = id; regen(); status('Партия «' + r.querySelector('.nm').textContent + '» перегенерирована.'); return; }
  S.selTrack = id; renderLabels(); fillPrSelects(); drawPr();
});
const audible = id => { const anySolo = Object.values(S.solo).some(Boolean); return anySolo ? !!S.solo[id] : !S.mute[id]; };

function fitCanvas(cv, h) {
  const dpr = window.devicePixelRatio || 1, w = cv.parentElement.clientWidth;
  cv.style.height = h + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h };
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function drawPl() {
  const s = S.song, tr = s.tracks, H = HEAD + tr.length * ROW;
  const { g, w } = fitCanvas(el.cvPl, H);
  const bw = w / s.totalBars;
  g.fillStyle = '#111316'; g.fillRect(0, 0, w, H);
  // секции
  s.sections.forEach((sec, i) => {
    const x = sec.b0 * bw, sw = sec.bars * bw;
    g.fillStyle = i === S.selSec ? '#2a2f38' : (i % 2 ? '#171a1f' : '#1c2026'); g.fillRect(x, 0, sw, HEAD - 2);
    g.fillStyle = i % 2 ? '#13161a' : '#111316'; g.fillRect(x, HEAD, sw, H - HEAD);
    g.fillStyle = i === S.selSec ? '#ff5221' : '#3a404a'; g.fillRect(x, 0, 2, HEAD - 2);
    g.font = '500 12px "Golos Text",system-ui'; g.fillStyle = i === S.selSec ? '#fff' : '#b9c0c9';
    const label = g.measureText(sec.name).width + 10 < sw ? sec.name : (g.measureText(sec.name.split(' ')[0][0] + (sec.name.split(' ')[1] || '')).width + 8 < sw ? sec.name.split(' ')[0][0] + (sec.name.split(' ')[1] || '') : '');
    if (label) g.fillText(label, x + 6, 16);
  });
  // такты
  for (let b = 0; b <= s.totalBars; b++) { g.fillStyle = b % 4 ? '#1a1d22' : '#252a31'; if (bw > 5 || b % 4 === 0) g.fillRect(Math.round(b * bw), HEAD, 1, H - HEAD); }
  // клипы
  tr.forEach((t, ri) => {
    const y = HEAD + ri * ROW, c = COL[t.grp], on = audible(t.id);
    g.fillStyle = '#22262d'; g.fillRect(0, y, w, 1);
    if (t.id === S.selTrack) { g.fillStyle = '#ffffff0c'; g.fillRect(0, y, w, ROW); }
    let lo = 127, hi = 0; t.notes.forEach(n => { if (n.n < lo) lo = n.n; if (n.n > hi) hi = n.n; });
    const span = Math.max(1, hi - lo);
    s.sections.forEach(sec => {
      const ns = t.notes.filter(n => n.t >= sec.t0 && n.t < sec.t1); if (!ns.length) return;
      const x = sec.b0 * bw + 1, cw = sec.bars * bw - 2;
      g.globalAlpha = on ? 1 : .35;
      rr(g, x, y + 3, cw, ROW - 5, 3); g.fillStyle = c + '38'; g.fill(); g.strokeStyle = c + 'aa'; g.lineWidth = 1; g.stroke();
      g.fillStyle = c;
      for (const n of ns) {
        const nx = n.t / BAR * bw, nw = Math.max(1, n.d / BAR * bw);
        const ny = t.grp === 'drum' || t.grp === 'fx' ? y + ROW / 2 - 2 : y + ROW - 6 - (n.n - lo) / span * (ROW - 11);
        g.fillRect(nx, ny, nw, t.grp === 'drum' ? 4 : 2);
      }
      g.globalAlpha = 1;
    });
  });
  movePh();
}
function tickAtX(x) { const w = el.cvwrap.clientWidth; return clampN(Math.floor(x / w * S.song.totalBars), 0, S.song.totalBars - 1) * BAR; }
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
el.cvPl.addEventListener('click', e => {
  const r = el.cvPl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const t = tickAtX(x), bar = t / BAR;
  const si = S.song.sections.findIndex(s => bar >= s.b0 && bar < s.b0 + s.bars);
  if (si >= 0) S.selSec = si;
  const ri = Math.floor((y - HEAD) / ROW);
  if (y > HEAD && S.song.tracks[ri]) S.selTrack = S.song.tracks[ri].id;
  if (y > HEAD || P.on) { S.cursor = t; if (P.on) startPlay(t); }
  renderLabels(); fillPrSelects(); drawAll();
});

/* ---------- piano roll ---------- */
function fillPrSelects() {
  el.prTrack.innerHTML = S.song.tracks.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
  el.prTrack.value = S.selTrack;
  el.prSec.innerHTML = S.song.sections.map((s, i) => `<option value="${i}">${s.name} · такты ${s.b0 + 1}–${s.b0 + s.bars}</option>`).join('');
  el.prSec.value = S.selSec;
}
el.prTrack.addEventListener('change', () => { S.selTrack = el.prTrack.value; renderLabels(); drawAll(); });
el.prSec.addEventListener('change', () => { S.selSec = +el.prSec.value; drawAll(); });
function drawPr() {
  const s = S.song, t = s.tracks.find(x => x.id === S.selTrack), sec = s.sections[S.selSec];
  const fl = s.fl;
  el.prTitle.textContent = 'Piano roll';
  const ns = t.notes.filter(n => n.t >= sec.t0 && n.t < sec.t1);
  let lo = 127, hi = 0; (ns.length ? ns : t.notes).forEach(n => { lo = Math.min(lo, n.n); hi = Math.max(hi, n.n); });
  if (lo > hi) { lo = 60; hi = 72; }
  const perc = t.grp === 'drum' || t.grp === 'fx';
  while (hi - lo < (perc ? 4 : 14)) { lo--; hi++; }
  lo -= 1; hi += 1;
  const rows = hi - lo + 1, rh = clampN(Math.floor(300 / rows), 6, 14), CH = 20, H = CH + rows * rh;
  const { g, w } = fitCanvas(el.cvPr, H);
  const KW = 44, bw = (w - KW) / sec.bars, x0 = KW;
  g.fillStyle = '#111316'; g.fillRect(0, 0, w, H);
  for (let p = lo; p <= hi; p++) {
    const y = CH + (hi - p) * rh, black = [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
    g.fillStyle = black ? '#15181c' : '#1b1f25'; g.fillRect(x0, y, w - KW, rh);
    g.fillStyle = black ? '#22262c' : '#d9dce0'; g.fillRect(0, y, KW - 4, rh - 1);
    if (p % 12 === 0 || rh >= 12) { g.fillStyle = black ? '#9aa1ab' : '#30343a'; g.font = '10px "Golos Text",system-ui'; if (rh >= 9 || p % 12 === 0) g.fillText(E.noteName(p, fl), 3, y + rh - 2); }
  }
  for (let b = 0; b < sec.bars; b++) {
    const spb = s.spb, pk = s.pulse / E.STEP;
    for (let k = 0; k < spb; k++) { const x = x0 + b * bw + k * bw / spb; g.fillStyle = k === 0 ? '#3a404a' : k % pk === 0 ? '#262b32' : '#1d2127'; if (k === 0 || k % pk === 0 || bw > 160) g.fillRect(Math.round(x), CH, 1, H - CH); }
    const ch = s.chords[sec.b0 + b]; g.fillStyle = '#c7ccd3'; g.font = '500 11px "Golos Text",system-ui';
    const lbl = (b === 0 || s.chords[sec.b0 + b - 1].name !== ch.name) ? ch.name : '';
    g.fillText((bw > 40 ? (sec.b0 + b + 1) + '  ' : '') + lbl, x0 + b * bw + 4, 14);
  }
  const c = COL[t.grp];
  for (const n of ns) {
    const x = x0 + (n.t - sec.t0) / BAR * bw, nw = Math.max(2, n.d / BAR * bw - 1), y = CH + (hi - n.n) * rh;
    g.globalAlpha = .45 + .55 * n.v / 127; g.fillStyle = c; rr(g, x, y + 1, nw, rh - 2, 2); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = '#0008'; g.stroke();
  }
  if (!ns.length) { g.fillStyle = '#8a919b'; g.font = '14px "Golos Text",system-ui'; g.fillText('В этой секции партия молчит — выберите другую секцию.', x0 + 12, CH + 24); }
  S.prGeo = { x0, bw, sec, w };
  movePh();
}
function drawAll() { drawPl(); drawPr(); }

/* ---------- звук ---------- */
let AC = null, master = null, noiseBuf = null, shaper = null;
function audio() {
  if (AC) return AC;
  const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return null;
  AC = new Ctx();
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .15;
  master = AC.createGain(); master.gain.value = +el.vol.value; master.connect(comp); comp.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  shaper = AC.createWaveShaper(); const cu = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cu[i] = Math.tanh(2.2 * x); } shaper.curve = cu; shaper.connect(master);
  return AC;
}
el.vol.addEventListener('input', () => { if (master) master.gain.value = +el.vol.value; });
const mtof = n => 440 * Math.pow(2, (n - 69) / 12);
function G(v, dest) { const g = AC.createGain(); g.gain.value = 0; g.connect(dest || master); return g; }
function O(type, f, t, end, dest) { const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(end); return o; }
function N(t, end, dest) { const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.connect(dest); s.start(t, Math.random() * .5); s.stop(end); return s; }
function F(type, f, q, dest) { const b = AC.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; b.connect(dest); return b; }
function perc(g, t, v, dec) { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + dec); }
function adsr(g, t, dur, v, a, rel) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, dur) + rel); }
function bell(t, f, v, dec, ratios) { const g = G(); (ratios || [1, 2.01, 3.02]).forEach((k, i) => O('sine', f * k, t, t + dec + .05, g)); perc(g, t, v, dec); }
function voice(tr, n, t, dur) {
  const v = n.v / 127, nm = tr.name, f = mtof(n.n), has = re => re.test(nm);
  switch (tr.id) {
    case 'kick': {
      if (has(/Tabor|Tympanon/)) { const g = G(); const o = O('sine', 170, t, t + .4, g); o.frequency.exponentialRampToValueAtTime(105, t + .12); perc(g, t, v * .8, .32); N(t, t + .03, F('bandpass', 900, 1, g)); break; }
      const big = has(/Boom|Big Drum|War Drum|Steam/); const g = G(); const o = O('sine', big ? 115 : 155, t, t + (big ? 1 : .5), g); o.frequency.exponentialRampToValueAtTime(big ? 38 : 46, t + (big ? .25 : .1)); perc(g, t, v * 1.1, big ? .9 : .45); break;
    }
    case 'snare': {
      if (has(/Hand Drum|Frame Drum/)) { const g = G(); N(t, t + .2, F('bandpass', 750, 1.2, g)); O('sine', 210, t, t + .15, g); perc(g, t, v * .5, .14); break; }
      if (has(/Tabor Rim/)) { const g = G(); O('triangle', 900, t, t + .06, g); N(t, t + .05, F('highpass', 2500, 0, g)); perc(g, t, v * .25, .05); break; }
      const g = G(); N(t, t + .25, F('highpass', 1400, 0, g)); perc(g, t, v * .45, has(/Glitch/) ? .08 : .2); const g2 = G(); O('triangle', 190, t, t + .12, g2); perc(g2, t, v * .35, .1); break;
    }
    case 'clap': { const g = G(); N(t, t + .3, F('bandpass', 1150, .9, g)); g.gain.setValueAtTime(0, t); for (let k = 0; k < 3; k++) { g.gain.setValueAtTime(v * .7, t + k * .011); g.gain.exponentialRampToValueAtTime(.06, t + k * .011 + .009); } g.gain.setValueAtTime(v * .6, t + .034); g.gain.exponentialRampToValueAtTime(.0008, t + .22); break; }
    case 'hat': {
      if (has(/Sticks/)) { const g = G(); O('sine', 1250, t, t + .06, g); O('triangle', 2300, t, t + .04, g); perc(g, t, v * .25, .045); break; }
      const g = G(); N(t, t + .08, F('highpass', 7800, 0, g)); perc(g, t, v * .22, .045); break;
    }
    case 'ohat': { const g = G(); N(t, t + .4, F('highpass', 7000, 0, g)); perc(g, t, v * .2, .32); break; }
    case 'perc': {
      if (has(/Taiko/)) { const g = G(); const o = O('sine', 95, t, t + .7, g); o.frequency.exponentialRampToValueAtTime(62, t + .3); perc(g, t, v * .9, .6); N(t, t + .05, F('lowpass', 900, 0, g)); }
      else if (has(/Conga/)) { const g = G(); const o = O('sine', 240, t, t + .3, g); o.frequency.exponentialRampToValueAtTime(190, t + .08); perc(g, t, v * .45, .22); }
      else if (has(/^Rim$/)) { const g = G(); O('triangle', 1650, t, t + .06, g); O('square', 410, t, t + .04, F('bandpass', 900, 2, g)); perc(g, t, v * .22, .05); }
      else if (has(/Krotala/)) bell(t, 2650, v * .08, .5, [1, 1.47, 2.09]);
      else if (has(/Anvil|Metal/)) bell(t, 1480, v * .1, .55, [1, 1.62, 2.53]);
      else if (has(/Blips/)) { const g = G(); O('sine', 1400 + (n.t % 7) * 180, t, t + .08, g); perc(g, t, v * .14, .07); }
      else if (has(/^Cymbals$/)) { const g = G(); N(t, t + 1.4, F('highpass', 3400, 0, g)); perc(g, t, v * .25, 1.2); }
      else { const g = G(); N(t, t + .12, F('highpass', has(/Ride/) ? 5200 : 6200, 0, g)); perc(g, t, v * (has(/Ride/) ? .12 : .16), has(/Ride/) ? .35 : .08); }
      break;
    }
    case 'crash': {
      if (has(/Gong/)) { const g = G(); O('sine', 82, t, t + 3.2, g); O('sine', 123, t, t + 3.2, g); N(t, t + 3, F('bandpass', 700, 1, g)); perc(g, t, v * .35, 3); break; }
      if (has(/Bell/)) { bell(t, 523, v * .18, 2.4, [1, 2.4, 3.0, 4.2]); break; }
      if (has(/Impact/)) { const g = G(); const o = O('sine', 70, t, t + 1.5, g); o.frequency.exponentialRampToValueAtTime(32, t + 1); N(t, t + .6, F('lowpass', 1800, 0, g)); perc(g, t, v * .7, 1.4); break; }
      const g = G(); N(t, t + 2, F('highpass', 3600, 0, g)); perc(g, t, v * .3, 1.8); break;
    }
    case 'riser': { const g = G(); const b = F('bandpass', 400, 3, g); b.frequency.setValueAtTime(400, t); b.frequency.exponentialRampToValueAtTime(7000, t + dur); N(t, t + dur + .05, b); g.gain.setValueAtTime(.0008, t); g.gain.exponentialRampToValueAtTime(v * .32, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .04); break; }
    case 'bass': {
      if (nm === '808') { const g = G(0, shaper); O('sine', f, t, t + dur + .08, g); O('triangle', f, t, t + dur + .08, F('lowpass', 300, 0, g)); g.gain.setValueAtTime(v * .7, t); g.gain.setTargetAtTime(v * .32, t + .05, .5); g.gain.setValueAtTime(v * .32, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .06); }
      else if (nm === 'Reese') { const g = G(); const lp = F('lowpass', 520, 2, g); O('sawtooth', f * 1.007, t, t + dur + .1, lp); O('sawtooth', f * .993, t, t + dur + .1, lp); adsr(g, t, dur, v * .22, .01, .06); }
      else if (has(/Didgeridoo|Drone/)) { const g = G(); const lp = F('lowpass', 380, 7, g); O('sawtooth', f, t, t + dur + .4, lp); O('sawtooth', f * 1.003, t, t + dur + .4, lp); adsr(g, t, dur, v * .2, .25, .35); }
      else if (has(/Strings|Viol/)) { const g = G(); const lp = F('lowpass', 900, 0, g); O('sawtooth', f, t, t + dur + .5, lp); O('sawtooth', f * 1.004, t, t + dur + .5, lp); adsr(g, t, dur, v * .16, Math.min(.3, dur * .25), .3); }
      else if (has(/Tuba|Brass/)) { const g = G(); O('sawtooth', f, t, t + dur + .15, F('lowpass', 650, 1, g)); adsr(g, t, dur, v * .26, .03, .08); }
      else if (has(/Sub/)) { const g = G(); O('sine', f, t, t + dur + .2, g); adsr(g, t, dur, v * .5, .02, .15); }
      else { const g = G(); const lp = F('lowpass', 1600, 5, g); lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(380, t + .18); O('sawtooth', f, t, t + dur + .08, lp); O('square', f / 2, t, t + dur + .08, F('lowpass', 200, 0, g)); adsr(g, t, dur, v * .3, .005, .05); }
      break;
    }
    case 'chords': {
      if (has(/Strings|Voices/)) { const g = G(); const lp = F('lowpass', has(/Voices/) ? 1300 : 1800, 0, g); O(has(/Voices/) ? 'triangle' : 'sawtooth', f * 1.003, t, t + dur + .5, lp); O('sawtooth', f * .997, t, t + dur + .5, lp); adsr(g, t, dur, v * .05, .25, .4); }
      else if (has(/^Brass$/)) { const g = G(); O('sawtooth', f, t, t + dur + .2, F('lowpass', 1500, 1, g)); adsr(g, t, dur, v * .055, .05, .15); }
      else if (has(/Stabs/)) { const g = G(); O(nm === 'Stabs' ? 'sawtooth' : 'square', f, t, t + dur + .1, F('lowpass', nm === 'Stabs' ? 2400 : 1700, 1, g)); adsr(g, t, dur, v * .07, .004, .08); }
      else if (has(/Glass/)) { const g = G(); O('sine', f, t, t + dur + .6, g); O('sine', f * 3.01, t, t + dur + .6, F('lowpass', 4000, 0, g)); adsr(g, t, dur, v * .06, .08, .5); }
      else if (has(/Lute|Kithara/)) { const g = G(); O('triangle', f, t, t + 1.4, F('lowpass', 2600, 0, g)); O('sawtooth', f, t, t + .5, F('lowpass', 1800, 0, g)); perc(g, t, v * .12, Math.min(1.3, dur + .6)); }
      else { const g = G(); O('triangle', f, t, t + dur + .2, g); O('sine', f * 2, t, t + dur + .2, F('lowpass', 2000, 0, g)); g.gain.setValueAtTime(v * .13, t); g.gain.setTargetAtTime(v * .04, t + .01, nm === 'Keys' ? .9 : .5); g.gain.setValueAtTime(v * .04, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + .12); }
      break;
    }
    case 'pad': { const g = G(); const lp = F('lowpass', has(/Drone/) ? 800 : 1100, has(/Drone/) ? 3 : 0, g); O('sawtooth', f * 1.005, t, t + dur + .7, lp); O('sawtooth', f * .995, t, t + dur + .7, lp); adsr(g, t, dur, v * (has(/Drone/) ? .04 : .045), .35, .5); break; }
    case 'arp': {
      if (has(/Bells|Kalimba|Celesta/)) bell(t, f, v * (has(/Kalimba/) ? .16 : .12), has(/Kalimba/) ? .35 : .6, has(/Kalimba/) ? [1, 3.0] : [1, 2.01]);
      else if (has(/Cowbell/)) { const g = G(); const bp = F('bandpass', f * 2, 3, g); O('square', f, t, t + .3, bp); O('square', f * 1.5, t, t + .3, bp); perc(g, t, v * .26, .25); }
      else if (has(/Lyre|Psaltery|Harp/)) { const g = G(); O('triangle', f, t, t + 1, g); O('sine', f * 2, t, t + .6, g); perc(g, t, v * .14, .8); }
      else { const g = G(); const lp = F('lowpass', 3200, 2, g); lp.frequency.setValueAtTime(3600, t); lp.frequency.exponentialRampToValueAtTime(700, t + .2); O('sawtooth', f, t, t + dur + .1, lp); adsr(g, t, dur, v * .09, .003, .06); }
      break;
    }
    case 'lead': {
      if (has(/Flute|Recorder/)) { const g = G(); O('sine', f, t, t + dur + .15, g); O('triangle', f * 2, t, t + dur + .15, F('lowpass', 2500, 0, g)); N(t, t + dur + .1, F('bandpass', f * 2, 6, g)); adsr(g, t, dur, v * .1, .04, .08); break; }
      if (has(/Aulos|Shawm/)) { const g = G(); const lp = F('lowpass', 1900, 2, g); O('square', f, t, t + dur + .15, lp); O('sawtooth', f * 1.006, t, t + dur + .15, lp); adsr(g, t, dur, v * .08, .03, .08); break; }
      if (has(/Cornu|Cornet|Horn/)) { const g = G(); O('sawtooth', f, t, t + dur + .15, F('lowpass', 1500, 1, g)); adsr(g, t, dur, v * .12, .05, .1); break; }
      if (has(/Theremin/)) { const g = G(); const o = O('sine', f, t, t + dur + .3, g); const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = 5.5; lg.gain.value = f * .012; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + .3); adsr(g, t, dur, v * .16, .08, .2); break; }
      const g = G(); const lp = F('lowpass', nm === 'Theme' ? 2200 : 3400, 1, g);
      O(nm === 'Theme' ? 'sawtooth' : 'square', f, t, t + dur + .15, lp); O('sawtooth', f * 1.004, t, t + dur + .15, lp);
      adsr(g, t, dur, v * .1, nm === 'Theme' ? .06 : .008, .09); break;
    }
  }
}

/* ---------- транспорт ---------- */
const P = { on: false, timer: 0, raf: 0, ev: [], idx: 0, start: 0, from: 0 };
const spt = () => 60 / (S.song.bpm * PPQ);
function curTick() { return P.on ? P.from + (AC.currentTime - P.start) / spt() : S.cursor; }
function startPlay(from) {
  if (!audio()) { status('Браузер не поддерживает Web Audio — прослушивание недоступно, экспорт работает.'); return; }
  stopPlay(true);
  AC.resume && AC.resume();
  P.ev = []; S.song.tracks.forEach(tr => tr.notes.forEach(n => { if (n.t >= from) P.ev.push({ tr, n }); }));
  P.ev.sort((a, b) => a.n.t - b.n.t);
  P.idx = 0; P.from = from; P.start = AC.currentTime + .08; P.on = true;
  setPlayIcon(true);
  P.timer = setInterval(sched, 25); sched();
  const loop = () => { if (!P.on) return; movePh(); P.raf = requestAnimationFrame(loop); }; loop();
}
function sched() {
  const k = spt(), hor = AC.currentTime + .2;
  while (P.idx < P.ev.length) {
    const e = P.ev[P.idx], t = P.start + (e.n.t - P.from) * k;
    if (t > hor) break;
    if (audible(e.tr.id) && t >= AC.currentTime - .01) voice(e.tr, e.n, t, e.n.d * k);
    P.idx++;
  }
  if (curTick() >= S.song.ticks) { stopPlay(); S.cursor = 0; movePh(); }
}
function stopPlay(keep) {
  if (P.on && !keep) S.cursor = Math.min(curTick(), S.song.ticks);
  P.on = false; clearInterval(P.timer); cancelAnimationFrame(P.raf);
  if (master && !keep) { const v = master.gain.value; master.gain.setValueAtTime(v, AC.currentTime); master.gain.linearRampToValueAtTime(0, AC.currentTime + .05); setTimeout(() => { if (!P.on) master.gain.value = +el.vol.value; }, 120); }
  setPlayIcon(false);
}
function setPlayIcon(on) {
  el.playIco.innerHTML = on ? '<rect x="4" y="3" width="4.5" height="14" fill="currentColor"/><rect x="11.5" y="3" width="4.5" height="14" fill="currentColor"/>' : '<path d="M5 3l12 7-12 7z" fill="currentColor"/>';
  el.play.setAttribute('aria-label', on ? 'Пауза' : 'Играть');
}
el.play.addEventListener('click', () => { if (P.on) stopPlay(); else startPlay(S.cursor >= S.song.ticks ? 0 : S.cursor); });
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) return;
  e.preventDefault(); el.play.click();
});
function movePh() {
  if (!S.song) return;
  const t = curTick(), w = el.cvwrap.clientWidth;
  el.ph.style.transform = `translateX(${t / S.song.ticks * w}px)`;
  const bar = Math.floor(t / BAR), beat = Math.floor((t % BAR) / PPQ);
  el.pos.firstChild.nodeValue = (bar + 1) + '.' + (beat + 1);
  el.time.textContent = fmtTime(t * spt()) + ' / ' + fmtTime(S.song.ticks * spt());
  const g = S.prGeo;
  if (g && t >= g.sec.t0 && t < g.sec.t1) { el.ph2.style.display = 'block'; el.ph2.style.transform = `translateX(${g.x0 + (t - g.sec.t0) / BAR * g.bw}px)`; }
  else el.ph2.style.display = 'none';
}
function status(msg) { el.status.textContent = msg; }

/* ---------- мотив ---------- */
function playMotif() {
  if (!audio()) return; AC.resume && AC.resume();
  const m = E.parseMotif(el.motif.value, +el.step.value, el.flOct.checked);
  const k = 60 / ((+el.bpm.value || 120) * PPQ), t0 = AC.currentTime + .05, tr = { id: 'lead', name: 'Lead' };
  m.notes.forEach(n => voice(tr, n, t0 + n.t * k, n.d * k));
}
function renderKb() {
  const wn = [0, 2, 4, 5, 7, 9, 11], bl = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 }, fl = el.flOct.checked;
  const base = (S.oct + (fl ? 0 : 1)) * 12; el.kb.innerHTML = '';
  const W = 100 / 14;
  for (let o = 0; o < 2; o++) {
    wn.forEach((pc, i) => { const b = document.createElement('button'); b.className = 'w'; b.style.left = (o * 7 + i) * W + '%'; b.style.width = W + '%'; b.dataset.n = base + o * 12 + pc; b.textContent = pc === 0 ? E.noteName(base + o * 12, fl) : ''; b.setAttribute('aria-label', E.noteName(base + o * 12 + pc, fl)); el.kb.appendChild(b); });
    Object.entries(bl).forEach(([pc, after]) => { const b = document.createElement('button'); b.className = 'b'; b.style.left = ((o * 7 + after + 1) * W - W * .3) + '%'; b.style.width = W * .6 + '%'; b.dataset.n = base + o * 12 + +pc; b.setAttribute('aria-label', E.noteName(base + o * 12 + +pc, fl)); el.kb.appendChild(b); });
  }
  el.octLbl.textContent = E.noteName(base, fl) + '–' + E.noteName(base + 23, fl);
}
function appendTok(tok) { const v = el.motif.value.trim(); el.motif.value = (v ? v + ' ' : '') + tok; motifChanged(); }
el.kb.addEventListener('pointerdown', e => {
  const b = e.target.closest('button'); if (!b) return; e.preventDefault();
  const n = +b.dataset.n, k = +el.kdur.value;
  if (audio()) { AC.resume && AC.resume(); voice({ id: 'lead', name: 'Lead' }, { n, v: 100 }, AC.currentTime + .01, .25 * k); }
  b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 150);
  appendTok(E.noteName(n, el.flOct.checked) + (k > 1 ? ':' + k : ''));
});
el.octDn.addEventListener('click', () => { S.oct = Math.max(1, S.oct - 1); renderKb(); });
el.octUp.addEventListener('click', () => { S.oct = Math.min(8, S.oct + 1); renderKb(); });
el.kRest.addEventListener('click', () => appendTok('-' + (+el.kdur.value > 1 ? ':' + el.kdur.value : '')));
el.kBack.addEventListener('click', () => { const a = el.motif.value.trim().split(/\s+/); a.pop(); el.motif.value = a.join(' '); motifChanged(); });
el.motifClr.addEventListener('click', () => { el.motif.value = ''; el.motifErr.hidden = true; save(); });
el.motifPlay.addEventListener('click', playMotif);
el.motifNew.addEventListener('click', () => { el.motif.value = ''; S.salts.lead = (S.salts.lead || 0) + 1; regen(); status('Новый мотив придуман и записан в поле — его можно править.'); });
let mt = 0;
function motifChanged() { clearTimeout(mt); mt = setTimeout(() => { if (el.motif.value.trim()) regen(); }, 700); }
el.motif.addEventListener('input', motifChanged);
el.motif.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(mt); regen(); } });
el.step.addEventListener('change', () => { if (el.motif.value.trim()) regen(); else save(); });
el.midiIn.addEventListener('change', async () => {
  const f = el.midiIn.files[0]; if (!f) return;
  try {
    const mel = E.melodyFromMidi(await f.arrayBuffer(), 4);
    if (!mel.length) throw new Error('пусто');
    el.step.value = '24'; el.motif.value = E.motifToText(mel, 24, el.flOct.checked); regen();
    status('Мотив взят из «' + f.name + '»: ' + mel.length + ' нот.');
  } catch (err) { status('Не удалось прочитать MIDI: ' + err.message); }
  el.midiIn.value = '';
});
el.flOct.addEventListener('change', () => {
  const was = !el.flOct.checked, m = E.parseMotif(el.motif.value, +el.step.value, was);
  if (m.notes.length) el.motif.value = E.motifToText(m.notes, +el.step.value, el.flOct.checked);
  renderKb(); regen();
});

/* ---------- параметры ---------- */
el.style.addEventListener('change', () => {
  const was = S.song && E.STYLES[S.song.style], now = E.STYLES[el.style.value];
  el.bpm.value = now.bpm[2]; el.meter.value = 'auto';
  if (!was || !!was.era !== !!now.era) el.mode.value = 'auto';
  S.salts = {}; regen();
});
['key', 'mode', 'meter', 'length', 'energy', 'swing'].forEach(k => el[k].addEventListener('change', regen));
el.bpm.addEventListener('change', () => { el.bpm.value = clampN(Math.round(+el.bpm.value || 120), 50, 220); regen(); });
el.seed.addEventListener('change', regen);
document.querySelectorAll('input[name=drum]').forEach(r => r.addEventListener('change', () => { renderFacts(); save(); }));
el.gen.addEventListener('click', () => { applyDesc(); newSeed(); S.salts = {}; regen(); el.sampleNote.hidden = true; status('Готово: ' + S.song.styleName + ', ' + S.song.bpm + ' BPM, ' + S.song.keyName + '. Нажмите ▶ или пробел, чтобы послушать.'); });
el.desc.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) el.gen.click(); });
el.variant.addEventListener('click', () => { newSeed(); S.salts = {}; regen(); status('Другой вариант: зерно ' + el.seed.value + '.'); });

/* ---------- экспорт ---------- */
['dlhelp', 'dlHelpBtn', 'copyCode', 'codeBox'].forEach(k => el[k] = $(k));
function presetCode() {
  const o = opts();
  return 'BEATGEN:' + JSON.stringify({ v: 1, style: o.style, bpm: o.bpm, key: o.key, mode: o.mode, meter: o.meter, length: o.length, energy: o.energy, motif: o.motifText, step: o.step, fl: o.fl, seed: o.seed, salts: o.salts, swing: o.swing, drum: drumMode() });
}
function showHelp(msg) {
  el.codeBox.value = presetCode();
  const ot = $('openTab'); if (ot) ot.hidden = window.top === window;
  el.dlhelp.hidden = false;
  if (msg) status(msg);
}
el.dlHelpBtn.addEventListener('click', () => { if (el.dlhelp.hidden) showHelp(); else el.dlhelp.hidden = true; });
el.copyCode.addEventListener('click', async () => {
  el.codeBox.value = presetCode();
  try { await navigator.clipboard.writeText(el.codeBox.value); status('Код скопирован — вставьте его в чат.'); }
  catch (e) { el.codeBox.focus(); el.codeBox.select(); status('Скопировать автоматически не вышло: код выделен, нажмите Ctrl+C.'); }
});
async function getDownloads() {
  if (S.downloads) return S.downloads;
  try { if (window.claude && typeof window.claude.use === 'function') S.downloads = await window.claude.use('downloads'); } catch (e) { S.downloads = null; }
  return S.downloads;
}
el.dl.addEventListener('click', async () => {
  const gm = drumMode() === 'gm';
  const z = E.buildZip(S.song, { gm, motifText: el.motif.value.trim() });
  const blob = new Blob([z.data], { type: 'application/zip' });
  status('Готовлю ' + z.name + '…');
  const d = await getDownloads();
  if (d) {
    try {
      const r = await d.save({ filename: z.name, data: blob });
      el.dlhelp.hidden = true;
      status(r.status === 'saved' ? 'Сохранено: ' + z.name + '. Распакуйте и импортируйте *_FULL.mid в FL.' : 'Файл передан.');
    } catch (err) {
      const c = err && err.code;
      if (c === 'declined') status('Сохранение отменено.');
      else if (c === 'rate_limited') status('Окно сохранения уже открыто — подтвердите его или попробуйте через пару секунд.');
      else showHelp(c === 'host_unavailable' ? 'Это окно Claude не умеет сохранять файлы.' : 'Сохранить не получилось (' + (c || 'ошибка') + ').');
    }
    return;
  }
  if (window.top === window) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = z.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); status('Скачивание: ' + z.name);
    return;
  }
  showHelp('В этом окне скачивание файлов недоступно.');
});

/* ---------- ссылка на нейросеть, если страница открыта через локальный мост ---------- */
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
  const p = document.querySelector('.top p'), link = document.createElement('a');
  link.href = 'neural.html'; link.textContent = 'Нейросеть: треки целиком →'; link.style.cssText = 'display:inline-block;margin-top:6px;color:var(--ink);font-weight:600';
  if (p) p.after(link);
}

/* ---------- старт ---------- */
if (!load()) {
  el.desc.value = 'мрачный трэп 140 bpm, ля минор, жёстко';
  el.motif.value = 'A5 C6 E6 D6:2 C6 B5:2';
  el.step.value = '48'; el.seed.value = '4217';
  applyDesc();
} else { el.sampleNote.hidden = true; if (!el.seed.value) newSeed(); applyDesc(); }
renderKb();
regen();
status('Нажмите ▶ или пробел, чтобы послушать. Клик по плейлисту — выбрать секцию и партию.');
const ro = new ResizeObserver(() => { if (S.song) drawAll(); }); ro.observe(el.cvwrap);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => S.song && drawAll());

setTimeout(() => { getDownloads(); }, 0);
if (window.claude && window.claude.use) {
  window.claude.use('desktop').then(async d => {
    if (!d || !d.install) return;
    const stt = await d.install.state();
    if (stt === 'available') { el.install.hidden = false; el.install.onclick = () => d.install.request(); }
  }).catch(() => {});
}
}
