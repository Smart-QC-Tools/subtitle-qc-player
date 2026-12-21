// MediaInfo's track list + a profile → rows { area, label, found, want, state: ok | err | warn | info, why }.
// err (red) = breaks the profile or contradicts itself; warn (amber) = worth a look; info = shown, not checked.
const Check = (() => {
  const NONE = 'not stated';
  const C = typeof COLOURS !== 'undefined' ? COLOURS : require('./profiles.js').COLOURS;
  const nice = v => ({ 'Display P3': 'P3 D65', 'BT.709': 'Rec.709', 'BT.2020': 'Rec.2020', 'BT.2020 non-constant': 'Rec.2020 non-constant' })[v] || v || NONE;
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1];
  const runs = a => { // [1,2,3,5] → "1–3, 5"
    const out = []; a.forEach(n => { const l = out[out.length - 1]; if (l && l[1] === n - 1) l[1] = n; else out.push([n, n]); });
    return (a.length > 1 ? 'Tracks ' : 'Track ') + out.map(([x, y]) => x === y ? x : y === x + 1 ? x + ', ' + y : x + '–' + y).join(', '); };
  const secs = s => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return (h ? h + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String((s % 60).toFixed(2)).padStart(5, '0'); };

  // Channel names in one spelling. Rear surrounds in a 5.1 track (Lb Rb) are the same thing as Ls Rs.
  function channels(a) {
    const n = +a.Channels || 0, raw = (a.ChannelLayout || '').trim();
    if (!raw) return Array(n).fill('?');
    let c = raw.split(/\s+/).map(x => x === 'M' || x === 'Mono' ? 'M' : x);
    if (c.includes('Lb') && !c.includes('Ls') && !c.includes('Lss')) c = c.map(x => x === 'Lb' ? 'Ls' : x === 'Rb' ? 'Rs' : x);
    while (c.length < n) c.push('?');
    return c;
  }
  const normLayout = s => channels({ ChannelLayout: s.replace(/[,;]+/g, ' ') });

  // The facts a profile can talk about, from MediaInfo's object output.
  function facts(mi) {
    const tr = (mi && mi.media && mi.media.track) || [];
    const g = tr.find(t => t['@type'] === 'General') || {}, vids = tr.filter(t => t['@type'] === 'Video'), v = vids[0] || null;
    const audio = tr.filter(t => t['@type'] === 'Audio');
    const isMov = g.Format === 'MPEG-4';
    const container = isMov ? (/quicktime/i.test(g.Format_Profile || '') || /^qt/.test(g.CodecID || '') ? 'MOV' : 'MP4') : g.Format || '';
    const tc = tr.find(t => t['@type'] === 'Other' && t.TimeCode_FirstFrame);
    let codec = '';
    if (v) codec = v.Format === 'ProRes' ? 'ProRes ' + (v.Format_Profile || '') : v.Format === 'AVC' ? 'H.264' : v.Format === 'VC-3' ? (v.Format_Commercial_IfAny || v.Format_Commercial || 'VC-3') : v.Format || '';
    return { g, v, vids, audio, container, codec: codec.trim(), size: v ? (v.Width + 'x' + v.Height) : '',
      fps: v && v.FrameRate ? String(+(+v.FrameRate).toFixed(3)) : '', tc: tc ? tc.TimeCode_FirstFrame : '' };
  }

  function run(mi, prof) {
    const f = facts(mi), v = f.v, p = prof || {}, rows = [];
    const add = (area, label, found, want, state, why) => rows.push({ area, label, found: found || NONE, want: want || '', state, why: why || '' });
    // one of a list; an empty list = the profile doesn't say
    const oneOf = (area, label, found, allowed, why, show = x => x) => {
      if (!allowed || !allowed.length) return add(area, label, found && show(found), '', 'info');
      const ok = allowed.some(x => String(x).toLowerCase() === String(found).toLowerCase());
      add(area, label, found && show(found), list(allowed.map(show)), ok ? 'ok' : found ? 'err' : 'warn', ok ? '' : found ? why : 'The file doesn’t say, so it can’t be confirmed.');
    };
    const X = s => String(s).replace('x', ' × ');

    oneOf('File', 'Container', f.container, p.containers);
    if (!v) add('Video', 'Video track', 'none', 'one video track', 'err');
    else {
      if (f.vids.length > 1) add('Video', 'Video tracks', String(f.vids.length), '1', 'warn', 'Only the first one is checked below.');
      oneOf('Video', 'Codec', f.codec, p.codecs);
      oneOf('Video', 'Picture size', f.size, p.sizes, '', X);
      oneOf('Video', 'Frame rate', f.fps, p.fps, '', x => x + ' fps');
      if (v.FrameRate_Mode === 'VFR') add('Video', 'Frame rate mode', 'variable', 'constant', p.cfr ? 'err' : 'warn', 'Masters should have a constant frame rate.');
      else add('Video', 'Frame rate mode', v.FrameRate_Mode === 'CFR' ? 'constant' : '', p.cfr ? 'constant' : '', p.cfr && v.FrameRate_Mode ? 'ok' : 'info');
      oneOf('Video', 'Scan', v.ScanType, p.scan);
      const bits = v.BitDepth ? String(v.BitDepth) : '';
      if (p.bits && p.bits.length) oneOf('Video', 'Bit depth', bits, p.bits, '', x => x + '-bit');
      else add('Video', 'Bit depth', bits && bits + '-bit', '', 'info');
      add('Video', 'Chroma', v.ChromaSubsampling, '', 'info');
      const mbps = v.BitRate ? v.BitRate / 1e6 : 0;
      if (p.minMbps) add('Video', 'Bit rate', mbps ? Math.round(mbps) + ' Mbps' : '', 'at least ' + p.minMbps + ' Mbps', !mbps ? 'warn' : mbps >= p.minMbps ? 'ok' : 'err');
      else add('Video', 'Bit rate', mbps ? Math.round(mbps) + ' Mbps' : '', '', 'info');
      if (v.PixelAspectRatio && Math.abs(v.PixelAspectRatio - 1) > 0.001) add('Video', 'Pixel shape', String(v.PixelAspectRatio), '1 (square)', 'warn', 'The picture will be stretched on playback.');
      if (p.startTC) add('Video', 'Start timecode', f.tc, p.startTC, f.tc ? (f.tc.replace(/;/g, ':') === p.startTC.replace(/;/g, ':') ? 'ok' : 'err') : 'warn', f.tc ? '' : 'The file has no timecode track that could be read.');
      else add('Video', 'Start timecode', f.tc, '', 'info');
      colour(f, p, add);
    }
    audio(f, p, add);
    const n = s => rows.filter(r => r.state === s).length;
    return { rows, facts: f, err: n('err'), warn: n('warn') };
  }

  function colour(f, p, add) {
    const v = f.v, A = 'Colour', got = { p: v.colour_primaries, t: v.transfer_characteristics, m: v.matrix_coefficients };
    const L = { p: 'Colour primaries', t: 'Transfer', m: 'Colour matrix' };
    const same = c => ['p', 't', 'm'].filter(k => c[k] === got[k]).length;
    const sets = (p.colours || []).map(k => C[k]).filter(Boolean), maybe = (p.coloursMaybe || []).map(k => C[k]).filter(Boolean);
    const untagged = 'Not tagged: players and ingest systems will guess.';
    if (sets.length) {
      const pass = sets.some(c => same(c) === 3), soft = !pass && maybe.some(c => same(c) === 3);
      // compare with the allowed combination that is closest; on a tie, the profile's first
      const best = sets.reduce((a, b) => same(b) > same(a) ? b : a);
      for (const k of ['p', 't', 'm']) {
        const ok = got[k] === best[k];
        let why = '';
        if (!ok) why = !got[k] ? untagged : soft ? 'The published spec doesn’t clearly rule this out. Ask the platform, or deliver ' + nice(best[k]) + '.' :
          k === 'm' ? 'Primaries, transfer and matrix have to match as a set. Re-export with the right output colour space: changing only the tag shifts the colours, unless the picture was really encoded with that matrix.' :
          k === 'p' && best.p === 'BT.2020' && got.p === 'Display P3' ? 'P3 colours are fine inside a Rec.2020 file, but they must be converted into it: a re-export (Rec.2020, gamut limited to P3 D65), not a new tag.' :
          'A re-export with the right output colour space, not just a new tag.';
        add(A, L[k], nice(got[k]), nice(best[k]), ok ? 'ok' : soft ? 'warn' : 'err', why);
      }
    } else {
      for (const k of ['p', 't', 'm']) add(A, L[k], nice(got[k]), '', got[k] ? 'info' : 'warn', got[k] ? '' : untagged);
      if (got.p && got.t && got.m && !Object.values(C).some(c => same(c) === 3))
        add(A, 'Colour tags together', [got.p, got.t, got.m].map(nice).join(' / '), 'a usual combination', 'warn', 'These three tags don’t normally go together.');
    }
    // the file's wrapper and the video stream inside it can carry different tags
    for (const [k, key] of [['p', 'colour_primaries'], ['t', 'transfer_characteristics'], ['m', 'matrix_coefficients']]) {
      const o = v[key + '_Original'];
      if (o && o !== got[k]) add(A, L[k] + ' (inside the video)', nice(o), nice(got[k]) + ', as in the file’s header', 'err', 'The file’s header and the video stream disagree, so different tools will read different colours.');
    }
    const hdr = got.t === 'PQ', want = p.mastering || (hdr ? 'warn' : ''), cw = p.cll || (hdr ? 'warn' : '');
    const lum = v.MasteringDisplay_Luminance, mp = v.MasteringDisplay_ColorPrimaries;
    if (want || lum) add(A, 'Mastering display', lum && lum.replace(/cd\/m2/g, 'nits'), want ? 'present' : '', lum ? (want ? 'ok' : 'info') : want === 'required' ? 'err' : 'warn', lum ? '' : 'HDR10 metadata (SMPTE ST 2086) is missing from the file.');
    if (mp || (lum && p.masteringPrimaries && p.masteringPrimaries.length)) {
      const al = p.masteringPrimaries || [], ok = !al.length || al.includes(mp);
      add(A, 'Mastering primaries', nice(mp), al.length ? list(al.map(nice)) : '', al.length ? (ok ? 'ok' : 'err') : 'info');
    }
    const cll = v.MaxCLL, fall = v.MaxFALL, has = cll != null || fall != null;
    if (cw || has) add(A, 'MaxCLL / MaxFALL', has ? (cll ?? '–') + ' / ' + (fall ?? '–') + ' nits' : '', cw ? 'present, not zero' : '', +cll > 0 && +fall > 0 ? (cw ? 'ok' : 'info') : cw === 'required' ? 'err' : 'warn', +cll > 0 && +fall > 0 ? '' : 'Often required for HDR10. It may be delivered separately (Dolby Vision XML or package metadata).');
    if (+fall > +cll) add(A, 'MaxFALL above MaxCLL', fall + ' > ' + cll, 'MaxFALL lower than MaxCLL', 'err', 'The average can’t be brighter than the peak: the values may be swapped.');
    const peak = +v.MasteringDisplay_Luminance_Max;
    if (peak && +cll > peak) add(A, 'MaxCLL above the mastering display', cll + ' nits', 'up to ' + peak + ' nits', 'warn', 'The brightest pixel is brighter than the monitor it was graded on.');
  }

  function audio(f, p, add) {
    const A = 'Audio', T = f.audio, no = i => i + 1;
    if (!T.length) return add(A, 'Audio tracks', 'none', p.audioTracks && p.audioTracks.length ? p.audioTracks.length + ' tracks' : '', p.audioTracks && p.audioTracks.length ? 'err' : 'warn', '');
    // same property on every track, reported once per distinct value
    const each = (label, get, allowed, show = x => x) => {
      const by = new Map(); T.forEach((t, i) => { const k = get(t) || ''; (by.get(k) || by.set(k, []).get(k)).push(no(i)); });
      if (allowed && allowed.length) for (const [k, ns] of by) {
        const ok = allowed.map(String).includes(k);
        add(A, by.size > 1 || !ok ? label + ' · ' + runs(ns) : label, k && show(k), list(allowed.map(show)), ok ? 'ok' : k ? 'err' : 'warn');
      } else if (by.size > 1) add(A, label, [...by].map(([k, ns]) => (k ? show(k) : NONE) + ' (' + runs(ns).toLowerCase() + ')').join('; '), 'the same on every track', 'warn');
      else add(A, label, [...by.keys()][0] && show([...by.keys()][0]), '', 'info');
    };
    each('Audio codec', t => t.Format, p.audioFormats);
    each('Sample rate', t => t.SamplingRate && String(t.SamplingRate), p.audioRates, x => x / 1000 + ' kHz');
    each('Audio bit depth', t => t.BitDepth && String(t.BitDepth), p.audioBits, x => x + '-bit');

    const lay = T.map(channels), show = l => l.every(c => c === '?') ? l.length + (l.length > 1 ? ' channels' : ' channel') + ', no labels' : l.map(c => c === '?' ? 'no label' : c).join(' ');
    const fits = (have, want) => have.length !== want.length ? 'err' : have.every((c, i) => c === want[i]) ? 'ok' : have.every((c, i) => c === want[i] || c === '?') ? 'warn' : 'err';
    const worst = a => a.includes('err') ? 'err' : a.includes('warn') ? 'warn' : 'ok';
    const why = { ok: '', warn: 'The channel count fits, but the channels aren’t labelled: check the order by ear.', err: '' };
    const want = (p.audioTracks || []).map(normLayout).filter(l => l.length);
    const flat = lay.flat(), allMono = T.length > 1 && lay.every(l => l.length === 1);
    let layoutChecked = false;
    if (want.length && p.audioMode !== 'any') {
      layoutChecked = true;
      if (p.splitMono && allMono) {
        const s = fits(flat, want.flat());
        add(A, 'Channel order (mono tracks)', show(flat), want.map(w => w.join(' ')).join(' + '), s, why[s]);
      } else {
        if (T.length !== want.length) add(A, 'Audio tracks', T.length + ': ' + lay.map(show).join(' + '), want.length + ': ' + want.map(w => w.join(' ')).join(' + '), 'err');
        for (let i = 0; i < Math.min(T.length, want.length); i++) { const s = fits(lay[i], want[i]); add(A, 'Track ' + no(i) + ' layout', show(lay[i]), want[i].join(' '), s, why[s]); }
      }
    } else if (want.length) {
      layoutChecked = true;
      const options = list(want.map(w => w.join(' '))), pick = l => { const r = want.map(w => fits(l, w)); return r.includes('ok') ? 'ok' : r.includes('warn') ? 'warn' : 'err'; };
      if (p.splitMono && allMono) { const s = pick(flat); add(A, 'Channel order (mono tracks)', show(flat), options, s, why[s]); }
      else T.forEach((t, i) => { const s = pick(lay[i]); add(A, 'Track ' + no(i) + ' layout', show(lay[i]), options, s, why[s]); });
    }
    if (!layoutChecked) {
      const un = lay.map((l, i) => l.includes('?') ? no(i) : 0).filter(Boolean);
      add(A, 'Audio tracks', T.length + ': ' + lay.map(show).join(' + '), '', 'info');
      if (un.length) add(A, 'Channel labels · ' + runs(un), 'missing', 'L, R, C, LFE …', 'warn', 'The file doesn’t say which channel is which.');
      lay.forEach((l, i) => { if (l.length === 6 && !l.includes('?') && l.join(' ') !== 'L R C LFE Ls Rs') add(A, 'Track ' + no(i) + ' channel order', l.join(' '), 'L R C LFE Ls Rs', 'warn', 'Not the usual 5.1 order.'); });
    }
    if (allMono && T.length > 2 && new Set(flat).size === 1 && flat[0] !== '?') add(A, 'Channel labels', 'every track is “' + flat[0] + '”', 'one label per channel', 'warn', 'Every mono track carries the same label.');

    const langs = T.map(t => t.Language || ''), short = l => l.toLowerCase().split('-')[0];
    const wantL = (p.languages || []).map(s => s.trim().toLowerCase()).filter(Boolean);
    const missing = langs.map((l, i) => l ? 0 : no(i)).filter(Boolean);
    if (missing.length) add(A, 'Language · ' + runs(missing), 'not labelled', wantL.length ? list(wantL) : 'a language label', p.needLang ? 'err' : 'warn');
    const bad = langs.map((l, i) => l && wantL.length && !wantL.includes(l.toLowerCase()) && !wantL.includes(short(l)) ? no(i) : 0).filter(Boolean);
    if (bad.length) add(A, 'Language · ' + runs(bad), [...new Set(bad.map(n => langs[n - 1]))].join(', '), list(wantL), 'err');
    if (missing.length < T.length && !bad.length) add(A, 'Language', [...new Set(langs.filter(Boolean))].join(', '), wantL.length ? list(wantL) : '', wantL.length ? 'ok' : 'info');
    const vd = f.v && +f.v.Duration;
    if (vd) {
      const off = T.map((t, i) => t.Duration && Math.abs(t.Duration - vd) > 0.1 ? no(i) : 0).filter(Boolean);
      if (off.length) add(A, 'Length · ' + runs(off), secs(+T[off[0] - 1].Duration), secs(vd) + ', as the video', 'warn', 'The audio and the video don’t end together.');
      else add(A, 'Length', secs(vd), 'same as the video', 'ok');
    }
  }

  // A profile from a file that is known to be right (one the platform accepted).
  function fromFile(mi, name) {
    const f = facts(mi), v = f.v || {}, uniq = k => [...new Set(f.audio.map(t => t[k]).filter(x => x != null && x !== '').map(String))];
    const key = Object.keys(C).find(k => C[k].p === v.colour_primaries && C[k].t === v.transfer_characteristics && C[k].m === v.matrix_coefficients);
    const lay = f.audio.map(channels), known = lay.length && !lay.flat().includes('?');
    return { name, note: '', containers: f.container ? [f.container] : [], codecs: f.codec ? [f.codec] : [], sizes: f.size ? [f.size] : [], fps: f.fps ? [f.fps] : [],
      cfr: v.FrameRate_Mode === 'CFR', scan: v.ScanType ? [v.ScanType] : [], bits: v.BitDepth ? [String(v.BitDepth)] : [], colours: key ? [key] : [],
      mastering: v.MasteringDisplay_Luminance ? 'required' : '', masteringPrimaries: v.MasteringDisplay_ColorPrimaries ? [v.MasteringDisplay_ColorPrimaries] : [], cll: v.MaxCLL ? 'required' : '',
      audioMode: 'exact', audioTracks: known ? lay.map(l => l.join(' ')) : [], audioFormats: uniq('Format'), audioRates: uniq('SamplingRate'), audioBits: uniq('BitDepth'),
      languages: uniq('Language'), needLang: f.audio.length > 0 && f.audio.every(t => t.Language), splitMono: false, startTC: f.tc || '' };
  }
  return { run, facts, fromFile, nice };
})();
if (typeof module !== 'undefined') module.exports = Check;
