// MediaInfo's track list + a profile → rows { area, label, found, want, state: ok | err | warn | info, why }.
// err (red) = breaks the profile or contradicts itself; warn (amber) = worth a look; info = shown, not checked.
const Check = (() => {
  const NONE = 'not stated';
  const C = typeof COLORS !== 'undefined' ? COLORS : require('./profiles.js').COLORS;
  const nice = v => ({ 'Display P3': 'P3 D65', 'BT.709': 'Rec.709', 'BT.2020': 'Rec.2020', 'BT.2020 non-constant': 'Rec.2020 non-constant', 'BT.601': 'Rec.601', 'BT.601 NTSC': 'Rec.601 NTSC', 'BT.601 PAL': 'Rec.601 PAL' })[v] || v || NONE;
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
  // the labels exactly as the file has them, for showing
  const written = a => { const n = +a.Channels || 0, c = (a.ChannelLayout || '').trim().split(/\s+/).filter(Boolean); while (c.length < n) c.push('?'); return c; };
  const typed = s => s.replace(/[,;]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const norm = c => channels({ ChannelLayout: c.join(' ') });

  // Different names for the same numbers: PAL's matrix is Rec.601's, and Rec.601's transfer curve is Rec.709's.
  const SAME = { m: { 'BT.470 System B/G': 'BT.601' }, t: { 'BT.601': 'BT.709' } };
  const plain = (k, v) => (SAME[k] && SAME[k][v]) || v;
  // Shape on screen: '4:3', '16:9' or the number. SD's 720 columns include a few spare ones, hence the 3%.
  const shape = v => { const d = v.Width * (+v.PixelAspectRatio || 1) / v.Height, n = [['4:3', 4 / 3], ['16:9', 16 / 9]].find(([, x]) => Math.abs(d / x - 1) < 0.03); return n ? n[0] : d.toFixed(2) + ':1'; };

  // The facts a profile can talk about, from MediaInfo's object output.
  function facts(mi) {
    const tr = (mi && mi.media && mi.media.track) || [];
    const g = tr.find(t => t['@type'] === 'General') || {}, vids = tr.filter(t => t['@type'] === 'Video');
    // the same value written twice in the file ("Display P3 / Display P3") is one value; different ones stay as they are
    const once = x => { if (typeof x !== 'string' || !x.includes(' / ')) return x; const a = [...new Set(x.split(' / '))]; return a.length === 1 ? a[0] : x; };
    const v = vids[0] ? Object.fromEntries(Object.entries(vids[0]).map(([k, x]) => [k, once(x)])) : null;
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
      // non-square pixels are normal in SD (and 1440 × 1080): what matters is that the picture ends up 4:3 or 16:9
      const sd = +v.Height <= 576 && [704, 720].includes(+v.Width), odd = Math.abs((+v.PixelAspectRatio || 1) - 1) > 0.001, sh = shape(v);
      if (sd || odd) { const ok = /^(4:3|16:9)$/.test(sh); add('Video', 'Shape on screen', sh + (odd ? ' (pixel shape ' + v.PixelAspectRatio + ')' : ' (square pixels)'), '4:3 or 16:9', ok ? 'ok' : 'warn', ok ? '' : sd && !odd ? 'SD pixels are not square: without the right pixel shape in the file, the picture is shown stretched.' : 'The picture may be shown stretched.'); }
      if (v.ScanType === 'Interlaced' || v.ScanType === 'MBAFF') {
        add('Video', 'Field order', { TFF: 'top field first', BFF: 'bottom field first' }[v.ScanOrder] || v.ScanOrder, 'stated', v.ScanOrder ? 'ok' : 'warn', v.ScanOrder ? '' : 'Without it, motion can judder back and forth.');
        const il = p.interlacedFps || [];
        if (il.length) add('Video', 'Interlaced', 'at ' + f.fps + ' fps', 'only at ' + list(il) + ' fps', il.includes(f.fps) ? 'ok' : 'err', il.includes(f.fps) ? '' : 'Other frame rates have to be progressive.');
        else if (/^(23\.976|24)$/.test(f.fps)) add('Video', 'Interlaced at ' + f.fps + ' fps', 'interlaced', 'progressive', 'warn', '24-frame material should be progressive.');
      }
      if (p.startTC) add('Video', 'Start timecode', f.tc, p.startTC, f.tc ? (f.tc.replace(/;/g, ':') === p.startTC.replace(/;/g, ':') ? 'ok' : 'err') : 'warn', f.tc ? '' : 'The file has no timecode track that could be read.');
      else add('Video', 'Start timecode', f.tc, '', 'info');
      color(f, p, add);
    }
    audio(f, p, add);
    const n = s => rows.filter(r => r.state === s).length;
    return { rows, facts: f, err: n('err'), warn: n('warn') };
  }

  function color(f, p, add) {
    const v = f.v, A = 'Color', got = { p: v.colour_primaries, t: v.transfer_characteristics, m: v.matrix_coefficients };
    const L = { p: 'Color primaries', t: 'Transfer', m: 'Color matrix' };
    const same = c => ['p', 't', 'm'].filter(k => c[k] === plain(k, got[k])).length;
    const close = c => same(c) + (c.lines && c.lines.includes(+v.Height) ? 0.5 : 0);   // (NTSC or PAL by the picture's lines)
    const sets = (p.colors || []).map(k => C[k]).filter(Boolean), maybe = (p.colorsMaybe || []).map(k => C[k]).filter(Boolean);
    const untagged = 'Not tagged: players and ingest systems will guess.';
    if (sets.length) {
      const pass = sets.some(c => same(c) === 3), soft = !pass && maybe.some(c => same(c) === 3);
      // compare with the allowed combination that is closest; on a tie, the profile's first
      const best = sets.reduce((a, b) => close(b) > close(a) ? b : a);
      for (const k of ['p', 't', 'm']) {
        const ok = plain(k, got[k]) === best[k];
        let why = '';
        if (!ok) why = !got[k] ? untagged : soft ? 'The published spec doesn’t clearly rule this out. Ask the platform, or deliver ' + nice(best[k]) + '.' :
          k === 'm' ? 'Primaries, transfer and matrix have to match as a set. Re-export with the right output color space: changing only the tag shifts the colors, unless the picture was really encoded with that matrix.' :
          k === 'p' && best.p === 'BT.2020' && got.p === 'Display P3' ? 'P3 colors are fine inside a Rec.2020 file, but they must be converted into it: a re-export (Rec.2020, gamut limited to P3 D65), not a new tag.' :
          'A re-export with the right output color space, not just a new tag.';
        add(A, L[k], nice(got[k]), nice(best[k]), ok ? 'ok' : soft || (!got[k] && p.untagged === 'warn') ? 'warn' : 'err', why);
      }
    } else {
      for (const k of ['p', 't', 'm']) add(A, L[k], nice(got[k]), '', got[k] ? 'info' : 'warn', got[k] ? '' : untagged);
      if (got.p && got.t && got.m && !Object.values(C).some(c => same(c) === 3))
        add(A, 'Color tags together', [got.p, got.t, got.m].map(nice).join(' / '), 'a usual combination', 'warn', 'These three tags don’t normally go together.');
    }
    // the file's wrapper and the video stream inside it can carry different tags
    for (const [k, key] of [['p', 'colour_primaries'], ['t', 'transfer_characteristics'], ['m', 'matrix_coefficients']]) {
      const o = v[key + '_Original'];
      if (o && o !== got[k]) add(A, L[k] + ' (inside the video)', nice(o), nice(got[k]) + ', as in the file’s header', 'err', 'The file’s header and the video stream disagree, so different tools will read different colors.');
    }
    const hdr = got.t === 'PQ', want = p.mastering || (hdr ? 'warn' : ''), cw = p.cll || (hdr ? 'warn' : '');
    const lum = v.MasteringDisplay_Luminance, mp = v.MasteringDisplay_ColorPrimaries;
    if (lum && got.t && !hdr && got.t !== 'HLG') add(A, 'HDR data in an SDR file', 'mastering display data', 'none', 'warn', 'Left over from an HDR version, or the transfer tag is wrong.');
    else if (want || lum) add(A, 'Mastering display', lum && lum.replace(/cd\/m2/g, 'nits'), want ? 'present' : '', lum ? (want ? 'ok' : 'info') : want === 'required' ? 'err' : 'warn', lum ? '' : 'HDR10 metadata (SMPTE ST 2086) is missing from the file.');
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

    const lay = T.map(channels), raw = T.map(written), show = l => l.every(c => c === '?') ? l.length + (l.length > 1 ? ' channels' : ' channel') + ', no labels' : l.map(c => c === '?' ? 'no label' : c).join(' ');
    // have, want: labels as written. Same labels: ok; same speakers under another name (Lb Rb for Ls Rs) or no labels: a look
    const fits = (h, w) => { if (h.length !== w.length) return 'err'; if (h.join(' ') === w.join(' ')) return 'ok'; const a = norm(h), b = norm(w); return a.every((c, i) => c === b[i] || c === '?') ? 'warn' : 'err'; };
    const why = (s, h) => s !== 'warn' ? '' : h.includes('?') ? 'The channel count fits, but the channels aren’t all labeled: check the order by ear.' : 'The same channels under another name (Lb Rb = rear surrounds). Usually fine in 5.1, but not the labels the profile asks for.';
    const want = (p.audioTracks || []).map(typed).filter(l => l.length);
    const flat = lay.flat(), rf = raw.flat(), allMono = T.length > 1 && lay.every(l => l.length === 1);
    let layoutChecked = false;
    if (want.length && p.audioMode !== 'any') {
      layoutChecked = true;
      if (p.splitMono && allMono) {
        const s = fits(rf, want.flat());
        add(A, 'Channel order (mono tracks)', show(raw.flat()), want.map(w => w.join(' ')).join(' + '), s, why(s, rf));
      } else {
        if (T.length !== want.length) add(A, 'Audio tracks', T.length + ': ' + raw.map(show).join(' + '), want.length + ': ' + want.map(w => w.join(' ')).join(' + '), 'err');
        for (let i = 0; i < Math.min(T.length, want.length); i++) { const s = fits(raw[i], want[i]); add(A, 'Track ' + no(i) + ' layout', show(raw[i]), want[i].join(' '), s, why(s, raw[i])); }
      }
    } else if (want.length) {
      layoutChecked = true;
      const options = list(want.map(w => w.join(' '))), pick = l => { const r = want.map(w => fits(l, w)); return r.includes('ok') ? 'ok' : r.includes('warn') ? 'warn' : 'err'; };
      if (p.splitMono && allMono) { const s = pick(rf); add(A, 'Channel order (mono tracks)', show(raw.flat()), options, s, why(s, rf)); }
      else T.forEach((t, i) => { const s = pick(raw[i]); add(A, 'Track ' + no(i) + ' layout', show(raw[i]), options, s, why(s, raw[i])); });
    }
    if (!layoutChecked) {
      const un = lay.map((l, i) => l.includes('?') ? no(i) : 0).filter(Boolean);
      add(A, 'Audio tracks', T.length + ': ' + raw.map(show).join(' + '), '', 'info');
      if (un.length) add(A, 'Channel labels · ' + runs(un), 'missing', 'L, R, C, LFE …', 'warn', 'The file doesn’t say which channel is which.');
      lay.forEach((l, i) => { if (l.length === 6 && !l.includes('?') && l.join(' ') !== 'L R C LFE Ls Rs') add(A, 'Track ' + no(i) + ' channel order', l.join(' '), 'L R C LFE Ls Rs', 'warn', 'Not the usual 5.1 order.'); });
    }
    if (allMono && T.length > 2 && new Set(flat).size === 1 && flat[0] !== '?') add(A, 'Channel labels', 'every track is “' + flat[0] + '”', 'one label per channel', 'warn', 'Every mono track carries the same label.');

    const langs = T.map(t => t.Language || ''), short = l => l.toLowerCase().split('-')[0];
    const wantL = (p.languages || []).map(s => s.trim().toLowerCase()).filter(Boolean);
    const missing = langs.map((l, i) => l ? 0 : no(i)).filter(Boolean);
    if (missing.length) add(A, 'Language · ' + runs(missing), 'not labeled', wantL.length ? list(wantL) : 'a language label', p.needLang ? 'err' : 'warn');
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

  // The basics, always listed: [heading, lines]. Neutral on purpose: what is wrong with them is in the rows of run().
  function specs(f) {
    const v = f.v || {}, g = f.g, j = a => a.filter(Boolean).join(' · '), hdr = v.transfer_characteristics === 'PQ', out = [];
    const size = +g.FileSize, dur = +(v.Duration || g.Duration), unit = size >= 1e12 ? [1e12, 'TB'] : size >= 1e9 ? [1e9, 'GB'] : [1e6, 'MB'];
    out.push(['File', [j([f.container, dur && secs(dur) + ' long', size && (size / unit[0]).toFixed(size / unit[0] < 100 ? 1 : 0) + ' ' + unit[1], f.tc && 'starts at ' + f.tc])]]);
    if (f.v) {
      out.push(['Video', [j([f.codec, f.size.replace('x', ' × '), (+v.Height <= 576 || Math.abs((+v.PixelAspectRatio || 1) - 1) > 0.001) && shape(v), f.fps && f.fps + ' fps', v.ScanType && v.ScanType + ({ TFF: ' (top field first)', BFF: ' (bottom field first)' }[v.ScanOrder] || ''), v.ChromaSubsampling, v.BitDepth && v.BitDepth + '-bit', v.BitRate && Math.round(v.BitRate / 1e6) + ' Mbps'])]]);
      const tags = [v.colour_primaries, v.transfer_characteristics, v.matrix_coefficients];
      out.push(['Color', [tags.some(Boolean) ? j(['Primaries ' + nice(tags[0]), 'Transfer ' + nice(tags[1]), 'Matrix ' + nice(tags[2])]) : 'no color tags']]);
      const lum = v.MasteringDisplay_Luminance, light = v.MaxCLL != null || v.MaxFALL != null;
      if (hdr || lum || light) out.push(['HDR', [j([
        lum ? 'Mastered on ' + (v.MasteringDisplay_ColorPrimaries ? nice(v.MasteringDisplay_ColorPrimaries) + ', ' : '') + (v.MasteringDisplay_Luminance_Max ? (v.MasteringDisplay_Luminance_Min ?? '?') + '–' + v.MasteringDisplay_Luminance_Max + ' nits' : lum.replace(/cd\/m2/g, 'nits')) : 'no mastering display data',
        light ? 'MaxCLL ' + (v.MaxCLL ?? '–') + ' / MaxFALL ' + (v.MaxFALL ?? '–') : 'no MaxCLL / MaxFALL', /dolby vision/i.test(v.HDR_Format || '') && 'Dolby Vision'])]]);
    }
    // one line per track; mono tracks next to each other with the same language and format share one
    const items = [];
    f.audio.forEach((t, i) => {
      const c = channels(t), w = written(t), tech = j([t.Format, t.SamplingRate && t.SamplingRate / 1000 + ' kHz', t.BitDepth && t.BitDepth + '-bit']), lang = t.Language || '', l = items[items.length - 1];
      if (l && l.mono && c.length === 1 && l.lang === lang && l.tech === tech) { l.n.push(i + 1); l.c.push(c[0]); l.w.push(w[0]); } else items.push({ n: [i + 1], c, w, mono: c.length === 1, lang, tech });
    });
    const kind = x => { if (x.mono) return x.n.length > 1 ? x.n.length + ' × mono' : 'Mono'; const s = x.c.join(' '); return s === 'L R' ? 'Stereo' : s === 'Lt Rt' ? 'Stereo Lt/Rt' : x.c.includes('?') ? x.c.length + ' channels' : x.c.length === 6 && x.c.includes('LFE') ? '5.1' : x.c.length === 8 && x.c.includes('LFE') ? (x.c.includes('Lt') || x.c.filter(k => k === 'L').length > 1 ? '5.1 + stereo' : '7.1') : x.c.length + ' channels'; };
    out.push(['Audio', items.length ? items.map(x => ({ track: runs(x.n), kind: kind(x), labels: x.w.every(k => k === '?') ? 'no channel labels' : x.w.map(k => k === '?' ? 'no label' : k).join(' '), lang: x.lang || 'no language label', tech: x.tech })) : ['no audio tracks']]);
    return out;
  }

  // A profile from a file that is known to be right (one the platform accepted).
  function fromFile(mi, name) {
    const f = facts(mi), v = f.v || {}, uniq = k => [...new Set(f.audio.map(t => t[k]).filter(x => x != null && x !== '').map(String))];
    const key = Object.keys(C).find(k => C[k].p === v.colour_primaries && C[k].t === plain('t', v.transfer_characteristics) && C[k].m === plain('m', v.matrix_coefficients));
    const lay = f.audio.map(written), known = lay.length && !lay.flat().includes('?');
    return { name, note: '', containers: f.container ? [f.container] : [], codecs: f.codec ? [f.codec] : [], sizes: f.size ? [f.size] : [], fps: f.fps ? [f.fps] : [],
      cfr: v.FrameRate_Mode === 'CFR', scan: v.ScanType ? [v.ScanType] : [], bits: v.BitDepth ? [String(v.BitDepth)] : [], colors: key ? [key] : [],
      mastering: v.MasteringDisplay_Luminance ? 'required' : '', masteringPrimaries: v.MasteringDisplay_ColorPrimaries ? [v.MasteringDisplay_ColorPrimaries] : [], cll: v.MaxCLL ? 'required' : '',
      audioMode: 'exact', audioTracks: known ? lay.map(l => l.join(' ')) : [], audioFormats: uniq('Format'), audioRates: uniq('SamplingRate'), audioBits: uniq('BitDepth'),
      languages: uniq('Language'), needLang: f.audio.length > 0 && f.audio.every(t => t.Language), splitMono: false, startTC: f.tc || '' };
  }
  return { run, facts, specs, fromFile, nice };
})();
if (typeof module !== 'undefined') module.exports = Check;
