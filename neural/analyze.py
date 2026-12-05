#!/usr/bin/env python3
"""
Анализ референсов: темп, тональность, громкость, тональный баланс, стерео и динамика.

Зачем: собрать «профиль» треков, на которые вы ориентируетесь (ваших или тех, на которые есть права),
и использовать его как цель для сведения и мастеринга, а темп и тональность — как подсказки генератору.

Нужно: Python 3.9+ и numpy. WAV читается сам; MP3/FLAC/OGG и др. — через ffmpeg, если он установлен.
scipy (если есть) даёт точный замер громкости LUFS по стандарту ITU-R BS.1770; без него LUFS берётся из ffmpeg.
matplotlib (если есть) рисует график тонального баланса.

Примеры:
  python neural/analyze.py track.wav
  python neural/analyze.py refs/medieval --out output/profiles/medieval.json
  python neural/analyze.py mytrack.wav --compare output/profiles/medieval.json
"""
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

AUDIO_EXT = {'.wav', '.mp3', '.flac', '.ogg', '.m4a', '.aac', '.aif', '.aiff', '.opus', '.wma'}
THIRD_OCT = [31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600,
             2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000]
BANDS = [('Саб', 20, 60), ('Бас', 60, 250), ('Нижняя середина', 250, 500), ('Середина', 500, 2000),
         ('Верхняя середина', 2000, 6000), ('Верх', 6000, 20000)]
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
KK_MAJ = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KK_MIN = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
FFMPEG = shutil.which('ffmpeg')


# ---------------------------------------------------------------- чтение
def read_wav(path):
    with wave.open(str(path), 'rb') as w:
        ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    if sw == 2:
        x = np.frombuffer(raw, '<i2').astype(np.float32) / 32768.0
    elif sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        v = np.where(v & 0x800000, v - 0x1000000, v)
        x = v.astype(np.float32) / 8388608.0
    elif sw == 4:
        x = np.frombuffer(raw, '<i4').astype(np.float32) / 2147483648.0
    elif sw == 1:
        x = (np.frombuffer(raw, np.uint8).astype(np.float32) - 128) / 128.0
    else:
        raise ValueError('неподдерживаемая разрядность WAV')
    return sr, x.reshape(-1, ch)


def read_ffmpeg(path, sr=44100):
    if not FFMPEG:
        raise RuntimeError('для этого формата нужен ffmpeg (https://ffmpeg.org) или сохраните трек в WAV')
    cmd = [FFMPEG, '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(sr), '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return sr, np.frombuffer(raw, '<f4').reshape(-1, 2).copy()


def load(path):
    if path.suffix.lower() == '.wav':
        try:
            return read_wav(path)
        except (wave.Error, ValueError, EOFError):
            pass  # например, 32-битный float WAV — читаем через ffmpeg
    return read_ffmpeg(path)


# ---------------------------------------------------------------- громкость
def _biquads(fs):
    """K-фильтр BS.1770 для любой частоты дискретизации."""
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = math.tan(math.pi * f0 / fs)
    Vh, Vb = 10 ** (G / 20), 10 ** (G / 20) ** 0.4996667741545416
    a0 = 1 + K / Q + K * K
    shelf = ([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0],
             [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    f0, Q = 38.13547087602444, 0.5003270373238773
    K = math.tan(math.pi * f0 / fs)
    a0 = 1 + K / Q + K * K
    hp = ([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    return shelf, hp


def lufs(x, sr):
    try:
        from scipy.signal import lfilter
    except ImportError:
        return None
    (b1, a1), (b2, a2) = _biquads(sr)
    y = lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0)
    blk, hop = int(0.4 * sr), int(0.1 * sr)
    if len(y) < blk:
        return None
    ms = np.array([np.mean(y[i:i + blk] ** 2, axis=0).sum() for i in range(0, len(y) - blk + 1, hop)])
    ld = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[ld > -70]
    if not len(g):
        return None
    rel = -0.691 + 10 * np.log10(g.mean()) - 10
    g = ms[(ld > -70) & (ld > rel)]
    return float(-0.691 + 10 * np.log10(g.mean())) if len(g) else None


def lufs_ffmpeg(path):
    if not FFMPEG:
        return None, None
    r = subprocess.run([FFMPEG, '-nostats', '-i', str(path), '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True, errors='ignore')
    tail = r.stderr[r.stderr.rfind('Summary'):]
    i = re.search(r'I:\s+(-?[\d.]+) LUFS', tail)
    p = re.search(r'Peak:\s+(-?[\d.]+) dBFS', tail)
    return (float(i.group(1)) if i else None), (float(p.group(1)) if p else None)


# ---------------------------------------------------------------- спектр, темп, тональность
def avg_power_spectrum(mono, sr, n=8192, max_sec=240):
    mono = mono[: int(max_sec * sr)]
    win = np.hanning(n).astype(np.float32)
    acc, cnt, hop = np.zeros(n // 2 + 1), 0, n // 2
    for start in range(0, max(1, len(mono) - n), hop * 64):
        idx = np.arange(start, min(len(mono) - n, start + hop * 64), hop)
        if not len(idx):
            break
        frames = np.stack([mono[i:i + n] for i in idx]) * win
        acc += (np.abs(np.fft.rfft(frames, axis=1)) ** 2).sum(axis=0)
        cnt += len(idx)
    freqs = np.fft.rfftfreq(n, 1 / sr)
    return freqs, acc / max(cnt, 1)


def tonal_balance(freqs, P):
    total = P[(freqs >= 20) & (freqs <= 20000)].sum() + 1e-20
    bands = {name: round(100 * P[(freqs >= lo) & (freqs < hi)].sum() / total, 1) for name, lo, hi in BANDS}
    curve = []
    for fc in THIRD_OCT:
        m = (freqs >= fc / 2 ** (1 / 6)) & (freqs < fc * 2 ** (1 / 6))
        curve.append(10 * math.log10(P[m].sum() + 1e-20) if m.any() else -200.0)
    curve = np.array(curve)
    ref = curve[(np.array(THIRD_OCT) >= 100) & (np.array(THIRD_OCT) <= 10000)].mean()
    return bands, [round(float(v - ref), 2) for v in curve]


def estimate_key(freqs, P):
    m = (freqs >= 55) & (freqs <= 2000)
    f, p = freqs[m], np.sqrt(P[m])
    pc = np.mod(np.round(12 * np.log2(f / 440.0)) + 9, 12).astype(int)
    chroma = np.bincount(pc, weights=p, minlength=12)
    best = []
    for mode, prof in (('major', KK_MAJ), ('minor', KK_MIN)):
        for k in range(12):
            best.append((float(np.corrcoef(chroma, np.roll(prof, k))[0, 1]), k, mode))
    best.sort(reverse=True)
    (r1, k, mode), r2 = best[0], best[1][0]
    return {'key': NAMES[k] + ('m' if mode == 'minor' else ''), 'tonic': NAMES[k], 'mode': mode,
            'confidence': round(max(0.0, r1 - r2) * 10, 2)}


def estimate_bpm(mono, sr, max_sec=120):
    x = mono[: int(max_sec * sr)]
    n, hop = 2048, 512
    if len(x) < n * 4:
        return None
    win = np.hanning(n).astype(np.float32)
    prev, env = None, []
    for start in range(0, len(x) - n, hop * 256):
        idx = np.arange(start, min(len(x) - n, start + hop * 256), hop)
        if not len(idx):
            break
        mag = np.log1p(np.abs(np.fft.rfft(np.stack([x[i:i + n] for i in idx]) * win, axis=1)))
        if prev is not None:
            mag = np.vstack([prev, mag])
        d = np.maximum(0, np.diff(mag, axis=0)).sum(axis=1)
        env.extend(d.tolist())
        prev = mag[-1:]
    env = np.array(env)
    env = env - env.mean()
    fps = sr / hop
    ac = np.fft.irfft(np.abs(np.fft.rfft(env, 2 * len(env))) ** 2)[: len(env)]
    lags = np.arange(len(ac))
    bpm = 60 * fps / np.maximum(lags, 1)
    m = (bpm >= 60) & (bpm <= 200)
    if not m.any():
        return None
    weight = np.exp(-0.5 * (np.log2(bpm[m] / 120) / 0.9) ** 2)
    score = ac[m] * weight
    lag = lags[m][int(np.argmax(score))]
    # уточнение по параболе вокруг максимума
    if 1 <= lag < len(ac) - 1:
        a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
        den = a - 2 * b + c
        lag = lag + (0.5 * (a - c) / den if den else 0)
    return round(60 * fps / lag, 1)


# ---------------------------------------------------------------- анализ одного файла
def analyze(path):
    sr, x = load(path)
    if len(x) < sr:
        raise ValueError('файл короче секунды')
    mono = x.mean(axis=1)
    peak = float(np.max(np.abs(x)))
    rms = float(np.sqrt(np.mean(x ** 2)))
    L = lufs(x if x.shape[1] <= 2 else x[:, :2], sr)
    tp = None
    if L is None:
        L, tp = lufs_ffmpeg(path)
    win = 3 * sr
    st = [10 * math.log10(np.mean(mono[i:i + win] ** 2) + 1e-12) for i in range(0, max(1, len(mono) - win), sr)]
    freqs, P = avg_power_spectrum(mono, sr)
    bands, curve = tonal_balance(freqs, P)
    res = {
        'file': str(path), 'duration_sec': round(len(x) / sr, 1), 'sample_rate': sr, 'channels': int(x.shape[1]),
        'bpm': estimate_bpm(mono, sr), **estimate_key(freqs, P),
        'lufs_integrated': round(L, 1) if L is not None else None,
        'peak_dbfs': round(20 * math.log10(peak + 1e-12), 2), 'true_peak_dbtp': tp,
        'rms_dbfs': round(20 * math.log10(rms + 1e-12), 2),
        'crest_db': round(20 * math.log10((peak + 1e-12) / (rms + 1e-12)), 1),
        'dynamics_db': round(float(np.percentile(st, 95) - np.percentile(st, 10)), 1) if len(st) > 3 else None,
        'bands_percent': bands, 'tonal_curve_db': curve,
    }
    if x.shape[1] >= 2:
        l, r = x[:, 0], x[:, 1]
        res['stereo_correlation'] = round(float(np.sum(l * r) / (math.sqrt(np.sum(l * l) * np.sum(r * r)) + 1e-12)), 2)
        mid, side = (l + r) / 2, (l - r) / 2
        res['side_to_mid_db'] = round(10 * math.log10((np.mean(side ** 2) + 1e-12) / (np.mean(mid ** 2) + 1e-12)), 1)
        seg = slice(0, min(len(l), 60 * sr))
        S = np.abs(np.fft.rfft(side[seg])) ** 2
        M = np.abs(np.fft.rfft(mid[seg])) ** 2
        f = np.fft.rfftfreq(len(side[seg]), 1 / sr)
        lo = f < 150
        res['low_side_to_mid_db'] = round(10 * math.log10((S[lo].sum() + 1e-12) / (M[lo].sum() + 1e-12)), 1)
    return res


def advice(r):
    out = []
    L = r.get('lufs_integrated')
    if L is not None:
        out.append('Громкость %.1f LUFS: %s' % (L, 'очень громко, мало динамики' if L > -8 else 'уровень клубных и громких релизов' if L > -11 else
                   'уровень стримингов' if L > -16 else 'тихо — удобно для игры и фоновой музыки'))
    if r['peak_dbfs'] > -0.3:
        out.append('Пики почти в нуле (%.2f dBFS) — для мастера оставьте запас около −1 dBTP.' % r['peak_dbfs'])
    if r.get('low_side_to_mid_db') is not None and r['low_side_to_mid_db'] > -12:
        out.append('Низ ниже 150 Гц заметно в стерео — для клубной системы и телефонов его лучше собрать в моно.')
    if r.get('stereo_correlation') is not None and r['stereo_correlation'] < 0.2:
        out.append('Корреляция каналов %.2f — возможны проблемы в моно, проверьте фазу и широкие эффекты.' % r['stereo_correlation'])
    b = r['bands_percent']
    if b['Саб'] + b['Бас'] > 75:
        out.append('Низа много (%.0f%% энергии ниже 250 Гц) — проверьте бас и кик на гул.' % (b['Саб'] + b['Бас']))
    if b['Верх'] < 1:
        out.append('Верха мало — трек может звучать глухо.')
    return out


# ---------------------------------------------------------------- профиль и сравнение
def profile(results, name):
    curves = np.array([r['tonal_curve_db'] for r in results])
    num = lambda k: [r[k] for r in results if r.get(k) is not None]
    keys = {}
    for r in results:
        keys[r['key']] = keys.get(r['key'], 0) + 1
    p = {
        'name': name, 'tracks': len(results), 'third_octave_hz': THIRD_OCT,
        'tonal_curve_db': [round(float(v), 2) for v in curves.mean(axis=0)],
        'tonal_spread_db': [round(float(v), 2) for v in curves.std(axis=0)],
        'bands_percent': {k: round(float(np.mean([r['bands_percent'][k] for r in results])), 1) for k, _, _ in BANDS},
        'bpm': {'values': num('bpm'), 'median': float(np.median(num('bpm'))) if num('bpm') else None},
        'keys': dict(sorted(keys.items(), key=lambda kv: -kv[1])),
        'lufs_median': float(np.median(num('lufs_integrated'))) if num('lufs_integrated') else None,
        'dynamics_median_db': float(np.median(num('dynamics_db'))) if num('dynamics_db') else None,
    }
    return p


def compare(track, prof):
    diff = np.array(track['tonal_curve_db']) - np.array(prof['tonal_curve_db'])
    spread = np.maximum(1.5, np.array(prof.get('tonal_spread_db') or [0] * len(diff)))
    tips = []
    for fc, d, s in zip(THIRD_OCT, diff, spread):
        if abs(d) > max(2.0, s):
            tips.append((fc, d))
    lines = []
    for fc, d in tips:
        hz = ('%g кГц' % (fc / 1000)) if fc >= 1000 else ('%g Гц' % fc)
        lines.append('%s: %+.1f дБ относительно профиля → %s' % (hz, d, 'подрезать' if d > 0 else 'добавить'))
    if track.get('lufs_integrated') is not None and prof.get('lufs_median') is not None:
        d = track['lufs_integrated'] - prof['lufs_median']
        lines.append('Громкость: %+.1f LU к медиане профиля (%.1f LUFS).' % (d, prof['lufs_median']))
    return lines


def plot(curves, labels, out_png, title):
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
    except ImportError:
        return None
    fig, ax = plt.subplots(figsize=(10, 4.2), dpi=120)
    for c, lab in zip(curves, labels):
        ax.semilogx(THIRD_OCT, c, lw=1.0 if lab != 'Среднее' else 2.6, alpha=.45 if lab != 'Среднее' else 1, label=lab if len(labels) <= 8 or lab == 'Среднее' else None,
                    color='#ff5221' if lab == 'Среднее' else None)
    ax.set_xticks([31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000])
    ax.set_xticklabels(['31', '63', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'])
    ax.set_xlabel('Частота, Гц')
    ax.set_ylabel('дБ относительно 100 Гц–10 кГц')
    ax.set_title(title)
    ax.grid(alpha=.3, which='both')
    ax.legend(fontsize=8, loc='lower left')
    fig.tight_layout()
    fig.savefig(out_png)
    plt.close(fig)
    return out_png


# ---------------------------------------------------------------- вывод
def print_track(r):
    print('\n' + Path(r['file']).name)
    print('  длительность %.0f с · темп ≈ %s BPM · тональность ≈ %s (уверенность %.1f)' % (r['duration_sec'], r['bpm'], r['key'], r['confidence']))
    print('  громкость %s LUFS · пик %.2f dBFS · динамика %s дБ' % (r['lufs_integrated'], r['peak_dbfs'], r['dynamics_db']))
    if 'stereo_correlation' in r:
        print('  стерео: корреляция %.2f, side/mid %.1f дБ, низ в стерео %.1f дБ' % (r['stereo_correlation'], r['side_to_mid_db'], r['low_side_to_mid_db']))
    print('  баланс: ' + ', '.join('%s %.1f%%' % kv for kv in r['bands_percent'].items()))
    for a in advice(r):
        print('  • ' + a)


def main():
    ap = argparse.ArgumentParser(description='Анализ референсов: темп, тональность, громкость, тональный баланс')
    ap.add_argument('path', help='аудиофайл или папка с треками')
    ap.add_argument('--out', help='куда сохранить JSON (для папки — профиль)')
    ap.add_argument('--compare', help='профиль JSON, с которым сравнить трек')
    ap.add_argument('--name', help='название профиля (по умолчанию — имя папки)')
    a = ap.parse_args()
    p = Path(a.path)
    files = sorted(f for f in p.rglob('*') if f.suffix.lower() in AUDIO_EXT) if p.is_dir() else [p]
    if not files:
        sys.exit('Аудиофайлы не найдены: ' + str(p))
    results = []
    for f in files:
        try:
            r = analyze(f)
            results.append(r)
            print_track(r)
        except Exception as e:  # noqa: BLE001 — продолжаем с остальными файлами
            print('\n%s: пропущен — %s' % (f.name, e))
    if not results:
        sys.exit(1)
    if a.compare:
        prof = json.loads(Path(a.compare).read_text(encoding='utf-8'))
        for r in results:
            print('\nСравнение %s с профилем «%s»:' % (Path(r['file']).name, prof.get('name')))
            lines = compare(r, prof)
            print('\n'.join('  • ' + x for x in lines) if lines else '  • баланс в пределах разброса профиля')
    out = Path(a.out) if a.out else None
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
    if p.is_dir():
        prof = profile(results, a.name or p.name)
        print('\nПрофиль «%s» по %d трекам: темп (медиана) %s BPM, громкость (медиана) %s LUFS, частые тональности: %s' % (
            prof['name'], prof['tracks'], prof['bpm']['median'], prof['lufs_median'], ', '.join(list(prof['keys'])[:4])))
        data = {'profile': prof, 'tracks': results}
        png = plot([r['tonal_curve_db'] for r in results] + [prof['tonal_curve_db']],
                   [Path(r['file']).stem for r in results] + ['Среднее'],
                   str((out or Path(prof['name'] + '_profile.json')).with_suffix('.png')), 'Тональный баланс: ' + prof['name'])
        if png:
            print('График: ' + png)
        payload = prof if a.out else data
    else:
        payload = results[0]
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
        print('Сохранено: ' + str(out))


if __name__ == '__main__':
    main()
