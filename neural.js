{
/* Страница «Нейросеть»: заказ инструменталов у ACE-Step 1.5 через локальный мост bridge.py */
const E = window.BeatEngine;
const $ = id => document.getElementById(id);
const el = {};
['desc', 'chips', 'style', 'bpm', 'key', 'mode', 'meter', 'energy', 'dur', 'batch', 'steps', 'fmt', 'inst', 'think', 'seed', 'extra', 'prompt',
 'rebuild', 'fromMidi', 'promptNote', 'go', 'goNote', 'pBridge', 'pAce', 'help', 'feed', 'empty'].forEach(k => el[k] = $(k));

/* Описание эпох и жанров для нейросети: ACE-Step лучше всего понимает английские подписи */
const PROMPTS = {
  ancient: 'primal tribal ritual music, prehistoric, large frame drums, hand drums, wooden sticks, rattles, didgeridoo drone, bone flute melody, kalimba, chanting voices pad, earthy, campfire atmosphere',
  antiquity: 'ancient greek music, lyre and kithara plucked strings, aulos double reed melody, frame drum, finger cymbals, temple atmosphere, mediterranean, antique',
  rome: 'epic roman empire march, war drums, marching field snare, low brass and tuba, horn section fanfare, choir, strings ostinato, triumphant, cinematic orchestra',
  medieval: 'medieval tavern music, lute, hurdy-gurdy drone, recorder and shawm melody, tabor drum, tambourine, folk dance, estampie, rustic',
  renaissance: 'renaissance court dance, lute, viol consort, harp, recorder and cornett melody, sackbut, tabor and tambourine, galliard, elegant early music',
  industrial: 'industrial revolution era, victorian steampunk, steam machinery rhythm, anvil hits, clockwork ticking, military snare, low strings ostinato, piano, celesta music box, brass band',
  modern: 'modern hybrid cinematic, orchestral strings and piano with electronic drums, synth bass, synth arpeggio, taiko toms, contemporary',
  future: 'futuristic space ambient, interplanetary travel, lush analog synth pads, glassy chords, arpeggiated sequencer, deep sub bass, glitch percussion, theremin-like lead, sense of wonder',
  trap: 'dark trap beat, booming 808 bass, crisp hi-hat rolls, snare on three, piano melody, bells',
  drill: 'uk drill beat, sliding 808 bass, triplet hi-hats, dark piano and strings',
  boombap: 'boom bap hip hop instrumental, dusty drums, swing, sampled piano chords, upright bass',
  lofi: 'lo-fi hip hop, mellow rhodes piano chords, vinyl crackle, soft swung drums, warm bass, chill',
  house: 'house music, four on the floor kick, offbeat hi-hats, piano stabs, groovy bassline',
  deephouse: 'deep house, warm sub bass, organ chord stabs, shuffled hi-hats, smooth groove',
  techno: 'techno, driving kick, rolling bassline, hypnotic synth stabs, industrial percussion',
  dnb: 'drum and bass, fast breakbeat, reese bass, atmospheric pads, energetic',
  synthwave: 'synthwave, retro 80s, gated reverb drums, analog arpeggios, octave bass, neon night drive',
  pop: 'pop instrumental, punchy drums, piano, plucky synths, catchy melody, bright',
  cinematic: 'cinematic orchestral score, strings ostinato, taiko drums, low brass, epic build',
  phonk: 'drift phonk, cowbell melody, distorted 808, aggressive, memphis style',
  reggaeton: 'reggaeton instrumental, dembow rhythm, latin percussion, synth bass'
};
const MODE_EN = { dorian: 'dorian mode', phrygian: 'phrygian mode', mixolydian: 'mixolydian mode', lydian: 'lydian mode', hijaz: 'hijaz mode, phrygian dominant, eastern' };
const MINORISH = { minor: 1, dorian: 1, phrygian: 1, hijaz: 1 };
const ENERGY_EN = { low: 'calm, soft, relaxed', mid: '', high: 'energetic, powerful, driving' };

/* ---------- списки ---------- */
{
  const opt = ([k, s]) => `<option value="${k}">${s.name}</option>`, all = Object.entries(E.STYLES);
  el.style.innerHTML = `<optgroup label="Эпохи для игры">${all.filter(x => x[1].era).map(opt).join('')}</optgroup><optgroup label="Современные жанры">${all.filter(x => !x[1].era).map(opt).join('')}</optgroup>`;
  el.key.innerHTML += E.NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
}

/* ---------- запрос ---------- */
let promptEdited = false;
function meterOf() { return el.meter.value !== 'auto' ? el.meter.value : (E.STYLES[el.style.value].meter || '4/4'); }
function buildPrompt() {
  const id = el.style.value, parts = [PROMPTS[id] || E.STYLES[id].name];
  if (MODE_EN[el.mode.value]) parts.push(MODE_EN[el.mode.value]);
  if (ENERGY_EN[el.energy.value]) parts.push(ENERGY_EN[el.energy.value]);
  const m = meterOf(); if (m !== '4/4') parts.push(m + ' time');
  if (el.inst.checked) parts.push('instrumental, no vocals');
  if (el.extra.value.trim()) parts.push(el.extra.value.trim());
  return parts.join(', ');
}
function refreshPrompt() { if (!promptEdited) el.prompt.value = buildPrompt(); }
function keyScale() {
  if (el.key.value === 'auto') return '';
  const mode = el.mode.value === 'auto' ? (E.STYLES[el.style.value].scales ? E.STYLES[el.style.value].scales[0] : 'minor') : el.mode.value;
  return E.NAMES[+el.key.value] + (MINORISH[mode] ? ' Minor' : ' Major');
}
el.prompt.addEventListener('input', () => { promptEdited = true; el.promptNote.textContent = 'Запрос правлен вручную и больше не обновляется сам. «Собрать запрос заново» вернёт автосборку.'; });
el.rebuild.addEventListener('click', () => { promptEdited = false; el.promptNote.textContent = 'Запрос собирается из эпохи, темпа и настроения. Его можно править вручную — тогда он перестанет обновляться сам.'; refreshPrompt(); });
['style', 'mode', 'meter', 'energy', 'inst'].forEach(k => el[k].addEventListener('change', () => { if (k === 'style') el.bpm.value = E.STYLES[el.style.value].bpm[2]; refreshPrompt(); save(); }));
el.extra.addEventListener('input', () => { refreshPrompt(); save(); });

function showChips(d) {
  el.chips.innerHTML = '';
  d.labels.forEach(l => { const c = document.createElement('span'); c.className = 'chip'; c.textContent = l; el.chips.appendChild(c); });
}
function applyDesc() {
  const d = E.parseDescription(el.desc.value);
  if (d.style) { el.style.value = d.style; if (!d.bpm) el.bpm.value = E.STYLES[d.style].bpm[2]; if (!d.mode) el.mode.value = 'auto'; if (!d.meter) el.meter.value = 'auto'; }
  if (d.bpm) el.bpm.value = d.bpm;
  if (d.key != null) el.key.value = d.key;
  if (d.mode) el.mode.value = d.mode;
  if (d.meter) el.meter.value = d.meter;
  if (d.energy) el.energy.value = d.energy;
  showChips(d);
  refreshPrompt();
}
let dt = 0;
el.desc.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(() => { applyDesc(); save(); }, 400); });

el.fromMidi.addEventListener('click', () => {
  let o = null; try { o = JSON.parse(localStorage.getItem('beatgen.v1') || 'null'); } catch (e) {}
  if (!o) { el.goNote.textContent = 'В генераторе MIDI на этом адресе ещё нет сохранённых настроек — откройте его через мост и сгенерируйте заготовку.'; return; }
  ['style', 'bpm', 'key', 'mode', 'meter', 'energy'].forEach(k => { if (o[k] != null) el[k].value = o[k]; });
  if (o.desc) el.desc.value = o.desc;
  promptEdited = false; refreshPrompt(); save();
  el.goNote.textContent = 'Взял эпоху, темп, тональность и размер из генератора MIDI.';
});

/* ---------- сохранение формы ---------- */
const FIELDS = ['desc', 'style', 'bpm', 'key', 'mode', 'meter', 'energy', 'dur', 'batch', 'steps', 'fmt', 'seed', 'extra'];
function save() { try { const o = {}; FIELDS.forEach(k => o[k] = el[k].value); o.inst = el.inst.checked; o.think = el.think.checked; localStorage.setItem('beatgen.neural.v1', JSON.stringify(o)); } catch (e) {} }
function load() {
  try { const o = JSON.parse(localStorage.getItem('beatgen.neural.v1') || 'null'); if (!o) return false; FIELDS.forEach(k => { if (o[k] != null) el[k].value = o[k]; }); el.inst.checked = o.inst !== false; el.think.checked = !!o.think; return true; } catch (e) { return false; }
}
['dur', 'batch', 'steps', 'fmt', 'seed', 'bpm', 'key', 'think'].forEach(k => el[k].addEventListener('change', save));

/* ---------- подключение ---------- */
let aceOk = false;
async function checkStatus() {
  let st = null;
  try { const r = await fetch('/bridge/status', { cache: 'no-store' }); if (r.ok) st = await r.json(); } catch (e) {}
  el.pBridge.className = 'pill ' + (st ? 'ok' : 'bad');
  aceOk = !!(st && st.ace);
  el.pAce.className = 'pill ' + (aceOk ? 'ok' : 'bad');
  el.pAce.title = st ? (aceOk ? 'ACE-Step отвечает: ' + st.ace_url : 'ACE-Step не отвечает по адресу ' + st.ace_url) : '';
  el.help.hidden = aceOk;
  el.go.disabled = !aceOk;
  if (!st) el.goNote.textContent = 'Страница открыта без моста. Запустите neural\\start_studio.bat — он откроет её по адресу http://127.0.0.1:8765.';
  else if (!aceOk) el.goNote.textContent = 'Мост работает, но ACE-Step не отвечает. Запустите start_api_server.bat в папке ACE-Step.';
  else if (/без моста|не отвечает/.test(el.goNote.textContent)) el.goNote.textContent = '';
}

/* ---------- заказы ---------- */
let jobs = [];
try { jobs = JSON.parse(localStorage.getItem('beatgen.neural.jobs') || '[]'); } catch (e) { jobs = []; }
const saveJobs = () => { try { localStorage.setItem('beatgen.neural.jobs', JSON.stringify(jobs.slice(0, 30))); } catch (e) {} };
const fileBase = j => [j.styleFile, j.bpm + 'bpm', (j.keyScale || 'auto').replace(/\s+/g, '').replace('#', 's')].join('_');

el.go.addEventListener('click', async () => {
  if (!aceOk) return;
  if (!el.prompt.value.trim()) refreshPrompt();
  const st = E.STYLES[el.style.value];
  const body = {
    prompt: el.prompt.value.trim(),
    lyrics: el.inst.checked ? '[Instrumental]' : '',
    audio_duration: +el.dur.value,
    bpm: Math.max(30, Math.min(300, +el.bpm.value || st.bpm[2])),
    key_scale: keyScale(),
    time_signature: { '4/4': '4', '3/4': '3', '6/8': '6' }[meterOf()],
    audio_format: el.fmt.value,
    batch_size: +el.batch.value,
    inference_steps: +el.steps.value,
    task_type: 'text2music',
    thinking: el.think.checked
  };
  if (el.seed.value !== '') { body.use_random_seed = false; body.seed = +el.seed.value; }
  el.go.disabled = true; el.goNote.textContent = 'Отправляю заказ…';
  try {
    const r = await fetch('/ace/release_task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    const id = j && j.data && j.data.task_id;
    if (!r.ok || !id) throw new Error((j && (j.error || j.detail)) || ('код ' + r.status));
    jobs.unshift({ id, created: Date.now(), status: 0, queue: j.data.queue_position, style: el.style.value, styleName: st.name, styleFile: st.en || st.name.replace(/[^A-Za-z0-9]+/g, ''),
      bpm: body.bpm, keyScale: body.key_scale, meter: meterOf(), dur: body.audio_duration, fmt: body.audio_format, prompt: body.prompt, body, items: [] });
    saveJobs(); render(); poll();
    el.goNote.textContent = 'Заказ принят. Пока он считается, можно отправить следующий — они встанут в очередь.';
  } catch (err) {
    el.goNote.textContent = 'ACE-Step не принял заказ: ' + err.message;
  }
  el.go.disabled = !aceOk;
});

let pollT = 0;
async function poll() {
  clearTimeout(pollT);
  const pending = jobs.filter(j => j.status === 0);
  if (!pending.length) return;
  try {
    const r = await fetch('/ace/query_result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task_id_list: pending.map(j => j.id) }) });
    const res = await r.json();
    for (const it of (res && res.data) || []) {
      const job = jobs.find(j => j.id === it.task_id); if (!job) continue;
      if (it.status === 1 || it.status === 2) {
        job.status = it.status; job.done = Date.now();
        let list = it.result; if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
        job.items = (Array.isArray(list) ? list : []).filter(x => x && x.file).map(x => ({ file: x.file, seed: x.seed_value != null ? x.seed_value : x.seed }));
        if (it.status === 2) job.error = (Array.isArray(list) && list[0] && (list[0].error || list[0].message)) || 'нейросеть вернула ошибку';
      } else if (it.queue_position != null) job.queue = it.queue_position;
    }
    saveJobs();
  } catch (e) { /* мост или ACE временно недоступны — попробуем позже */ }
  render();
  if (jobs.some(j => j.status === 0)) pollT = setTimeout(poll, 2000);
}

function fmtSec(ms) { const s = Math.round(ms / 1000); return s < 60 ? s + ' с' : Math.floor(s / 60) + ' мин ' + String(s % 60).padStart(2, '0') + ' с'; }
function render() {
  el.empty.hidden = jobs.length > 0;
  el.feed.querySelectorAll('.job').forEach(n => n.remove());
  for (const j of jobs) {
    const card = document.createElement('article'); card.className = 'job';
    const head = document.createElement('header');
    const h = document.createElement('h3'); h.textContent = j.styleName + ' · ' + j.bpm + ' BPM' + (j.keyScale ? ' · ' + j.keyScale : '') + ' · ' + j.meter;
    const s = document.createElement('span');
    if (j.status === 0) { s.className = 'st run'; s.textContent = (j.queue > 1 ? 'в очереди, место ' + j.queue : 'генерируется') + ' · ' + fmtSec(Date.now() - j.created); }
    else if (j.status === 1) { s.className = 'st ok'; s.textContent = 'готово за ' + fmtSec((j.done || j.created) - j.created); }
    else { s.className = 'st err'; s.textContent = 'ошибка'; }
    head.append(h, s); card.appendChild(head);
    const meta = document.createElement('p'); meta.className = 'meta';
    meta.textContent = new Date(j.created).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' + j.dur + ' с · ' + j.fmt.toUpperCase();
    card.appendChild(meta);
    if (j.status === 0) { const b = document.createElement('div'); b.className = 'bar'; b.innerHTML = '<span></span>'; card.appendChild(b); }
    if (j.status === 2) { const p = document.createElement('p'); p.className = 'meta'; p.textContent = j.error; card.appendChild(p); }
    j.items.forEach((it, i) => {
      const v = document.createElement('div'); v.className = 'var';
      const src = '/ace' + it.file;
      const au = document.createElement('audio'); au.controls = true; au.preload = 'none'; au.src = src;
      const row = document.createElement('div'); row.className = 'row';
      const name = fileBase(j) + '_v' + (i + 1) + (it.seed != null ? '_s' + it.seed : '') + '.' + j.fmt;
      const a = document.createElement('a'); a.className = 'sbtn'; a.href = src; a.download = name; a.textContent = 'Скачать вариант ' + (i + 1);
      const sv = document.createElement('button'); sv.className = 'sbtn'; sv.textContent = it.saved ? 'Сохранено в проект' : 'Сохранить в папку проекта'; sv.disabled = !!it.saved;
      sv.onclick = async () => {
        sv.disabled = true; sv.textContent = 'Сохраняю…';
        try {
          const r = await fetch('/bridge/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: it.file, folder: j.style, name: name.replace(/\.[a-z0-9]+$/, ''), meta: { prompt: j.prompt, request: j.body, seed: it.seed } }) });
          const res = await r.json(); if (!r.ok) throw new Error(res.error || r.status);
          it.saved = res.saved; saveJobs(); sv.textContent = 'Сохранено: output/' + j.style + '/';
          sv.title = res.saved;
        } catch (err) { sv.disabled = false; sv.textContent = 'Не сохранилось — ещё раз'; sv.title = String(err.message || err); }
      };
      const again = document.createElement('button'); again.className = 'sbtn'; again.textContent = 'Повторить с этим зерном';
      again.onclick = () => { if (it.seed != null) el.seed.value = it.seed; el.prompt.value = j.prompt; promptEdited = true; window.scrollTo({ top: 0, behavior: 'smooth' }); el.goNote.textContent = 'Зерно и запрос подставлены — поменяйте что нужно и нажмите «Сгенерировать».'; };
      row.append(a, sv, again);
      v.append(au, row); card.appendChild(v);
    });
    const d = document.createElement('details'); const sm = document.createElement('summary'); sm.textContent = 'Запрос';
    const p = document.createElement('p'); p.textContent = j.prompt; d.append(sm, p); card.appendChild(d);
    el.feed.appendChild(card);
  }
}
setInterval(() => { if (jobs.some(j => j.status === 0)) render(); }, 1000);

/* ---------- старт ---------- */
if (!load()) { el.desc.value = 'средневековая таверна, весело'; applyDesc(); }
else showChips(E.parseDescription(el.desc.value));
refreshPrompt();
render();
checkStatus(); setInterval(checkStatus, 8000);
poll();
}
