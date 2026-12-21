const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('delivery:' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('delivery:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
// (profiles saved or exported by the first build used the UK spelling of these two fields)
const usKeys = p => { for (const [o, n] of [['colours', 'colors'], ['coloursMaybe', 'colorsMaybe']]) if (p && p[o] && !p[n]) { p[n] = p[o]; delete p[o]; } return p; };
let mine = store.get('profiles', []).map(usKeys), files = [], engine = null, queue = Promise.resolve();
const NO_PROFILE = { id: 'none', name: 'No profile (only what looks inconsistent)', note: 'Checks the file against itself: missing or mismatched color tags, HDR metadata, channel labels, languages, lengths.' };
const all = () => [NO_PROFILE, ...mine, ...BUILTIN], cur = () => all().find(p => p.id === $('prof').value) || NO_PROFILE;

const clientOf = p => p.client || 'My profiles', NONE_CLIENT = 'No profile', title = p => p.id === 'none' ? p.name : clientOf(p) + ' · ' + p.name;
// Clients A–Z, the user's and the built-in ones together, Generic last.
const clients = () => [...new Set([...mine, ...BUILTIN].map(clientOf))].sort((a, b) => (a === 'Generic') - (b === 'Generic') || a.localeCompare(b));
const lastOf = store.get('lastOf', {});   // the format last used for each client
function fillProfiles(sel) {
  const p = all().find(x => x.id === sel) || BUILTIN[0], none = p.id === 'none';
  $('client').innerHTML = clients().map(c => `<option>${esc(c)}</option>`).join('') + `<option value="">${NONE_CLIENT}: only what looks inconsistent</option>`;
  $('client').value = none ? '' : clientOf(p);
  fillFormats(p.id);
}
function fillFormats(sel) {
  const c = $('client').value, o = p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`, own = mine.filter(p => clientOf(p) === c), pub = BUILTIN.filter(p => clientOf(p) === c);
  $('prof').innerHTML = !c ? o(NO_PROFILE) : own.length && pub.length ? `<optgroup label="Your profiles">${own.map(o).join('')}</optgroup><optgroup label="From published specs">${pub.map(o).join('')}</optgroup>` : [...own, ...pub].map(o).join('');
  $('fmt').hidden = !c;
  const want = sel || lastOf[c]; if ([...own, ...pub].some(p => p.id === want)) $('prof').value = want;
  profileChanged();
}
function profileChanged() {
  const p = cur(); store.set('last', p.id); if (p.id !== 'none') { lastOf[clientOf(p)] = p.id; store.set('lastOf', lastOf); } $('note').textContent = p.note || ''; $('note').hidden = !p.note;
  $('edit').textContent = p.id === 'none' ? 'New profile' : mine.includes(p) ? 'Edit profile' : 'Edit a copy'; render();
}

/* ---- reading ---- */
const MEDIA = /\.(mov|mp4|m4v|mxf|mkv|mpg|mpeg|m2ts|ts|avi|webm|wav|w64)$/i;
const getEngine = () => engine || (engine = MediaInfo.mediaInfoFactory({ format: 'object', full: true, locateFile: () => 'data:application/wasm;base64,' + WASM_B64 }).catch(e => { engine = null; throw e; }));
const analyse = async f => { const m = await getEngine(); return m.analyzeData(() => f.size, async (n, o) => new Uint8Array(await f.slice(o, o + n).arrayBuffer())); };
function add(list, folder) {
  for (const f of [...list].filter(f => !f.name.startsWith('.') && (!folder || MEDIA.test(f.name))).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    if (files.some(x => x.f.name === f.name && x.f.size === f.size && x.f.lastModified === f.lastModified)) continue;
    const it = { f, open: false, raw: false }; files.push(it);
    queue = queue.then(async () => { if (!files.includes(it)) return; try { it.mi = await analyse(f); if (!it.mi.media || it.mi.media.track.length < 2) throw new Error('not a video or audio file that MediaInfo can read'); } catch (e) { it.mi = null; it.fail = e.message || String(e); } render(); });
  }
  render();
}
async function dropped(dt) {
  const out = [], loose = [], ents = [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const file = e => new Promise((r, j) => e.file(r, j));
  const walk = async e => { if (e.isFile) out.push(await file(e)); else { const rd = e.createReader(); for (;;) { const b = await new Promise((r, j) => rd.readEntries(r, j)); if (!b.length) break; for (const x of b) await walk(x); } } };
  if (!ents.length) return add(dt.files);
  for (const e of ents) { try { if (e.isFile) loose.push(await file(e)); else await walk(e); } catch (x) {} }
  add(loose); add(out, true);
}

/* ---- results ---- */
const counts = r => [r.err && `${r.err} wrong`, r.warn && `${r.warn} to check`].filter(Boolean).join(', ');
const summary = f => [f.codec, f.size.replace('x', ' × '), f.fps && f.fps + ' fps', f.v && [f.v.colour_primaries, f.v.transfer_characteristics, f.v.matrix_coefficients].map(Check.nice).join(' / '), f.audio.length + (f.audio.length === 1 ? ' audio track' : ' audio tracks')].filter(Boolean).join(' · ');
const specHtml = f => '<dl class="spec">' + Check.specs(f).map(([k, lines]) => `<dt>${k}</dt><dd>` + (typeof lines[0] === 'object' ?
  '<div class="trk">' + lines.map(t => `<span>${esc(t.track)}</span><span>${esc(t.kind)}</span><b>${esc(t.labels)}</b><span>${esc(t.lang)}</span><span>${esc(t.tech)}</span>`).join('') + '</div>' : esc(lines[0])) + '</dd>').join('') + '</dl>';
const specText = f => Check.specs(f).flatMap(([k, lines]) => lines.map((l, i) => '  ' + (i ? '' : k).padEnd(7) + (typeof l === 'object' ? [l.track, l.kind, l.labels, l.lang, l.tech].join(' · ') : l))).join('\n') + '\n';
let showSpecs = store.get('specs', true);
const HEAD = '<colgroup><col class="a"><col class="b"><col class="c"><col></colgroup><tr><th>Check</th><th>In the file</th><th>Expected</th><th>Why it matters</th></tr>';
const tr = r => `<tr class="${r.state}"><td>${esc(r.label)}</td><td>${esc(r.found)}</td><td>${esc(r.want)}</td><td class="y">${esc(r.why)}</td></tr>`;
function rawText(mi) { return mi.media.track.map(t => t['@type'] + (t['@typeorder'] ? ' #' + t['@typeorder'] : '') + '\n' + Object.entries(t).filter(([k, v]) => k[0] !== '@' && typeof v !== 'object' && !/_Url$|_List$/.test(k)).map(([k, v]) => '  ' + k.padEnd(42) + v).join('\n')).join('\n\n'); }
function render() {
  const p = cur(); $('bar').hidden = $('ft').hidden = !files.length; $('drop').hidden = !!files.length;
  let bad = 0, amber = 0, ok = 0, wait = 0, fail = 0;
  $('files').innerHTML = files.map((it, i) => {
    if (it.fail) { fail++; return `<div class="file"><div class="fh"><span class="nm">${esc(it.f.name)}</span><span class="st err">Couldn’t read</span><span class="sp">${esc(it.fail)}</span></div></div>`; }
    if (!it.mi) { wait++; return `<div class="file"><div class="fh"><span class="nm">${esc(it.f.name)}</span><span class="st dim">Reading…</span></div></div>`; }
    const r = it.res = Check.run(it.mi, p), flagged = r.rows.filter(x => x.state === 'err' || x.state === 'warn').sort((a, b) => (a.state === 'warn') - (b.state === 'warn'));
    r.err ? bad++ : r.warn ? amber++ : ok++;
    let last = '';
    const body = it.open ? r.rows.map(x => (x.area !== last ? `<tr class="sec"><td colspan="4">${last = x.area}</td></tr>` : '') + tr(x)).join('') : flagged.map(tr).join('');
    return `<div class="file"><div class="fh"><span class="nm">${esc(it.f.name)}</span><span class="st ${r.err ? 'err' : r.warn ? 'warn' : 'ok'}">${counts(r) || (p.id === 'none' ? '✓ Nothing stands out' : '✓ Matches')}</span>${showSpecs ? '' : `<span class="sp">${esc(summary(r.facts))}</span>`}</div>` + (showSpecs ? specHtml(r.facts) : '') +
      (body ? `<table>${HEAD}${body}</table>` : '') +
      `<div class="ff"><button class="text" data-a="open" data-i="${i}">${it.open ? 'Show only what stands out' : `Show all ${r.rows.length} checks`}</button><button class="text" data-a="raw" data-i="${i}">${it.raw ? 'Hide MediaInfo' : 'Full MediaInfo'}</button><button class="text" data-a="prof" data-i="${i}">Make a profile from this file</button></div>` +
      (it.raw ? `<pre>${esc(rawText(it.mi))}</pre>` : '') + '</div>';
  }).join('');
  $('sum').textContent = [wait && `Reading ${wait}…`, bad && `${bad} with errors`, amber && `${amber} to check`, ok && `${ok} OK`, fail && `${fail} unreadable`].filter(Boolean).join(' · ');
}
$('files').onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; const it = files[b.dataset.i]; if (b.dataset.a === 'prof') return openEditor(fromFile(it.mi, it.f.name.replace(/\.[^.]+$/, ''))); it[b.dataset.a] = !it[b.dataset.a]; render(); };
function report() {
  return `Delivery Check · ${title(cur())}\n` + files.map(it => `\n${it.f.name}\n` + (it.fail ? '  Could not be read: ' + it.fail : !it.mi ? '  Not read yet' : (showSpecs ? specText(it.res.facts) : '') + (it.res.rows.filter(r => /err|warn/.test(r.state)).map(r => `  ${r.state === 'err' ? 'ERROR' : 'CHECK'}  ${r.label}: ${r.found}${r.want ? ` (expected: ${r.want})` : ''}`).join('\n') || (cur().id === 'none' ? '  OK, nothing stands out' : '  OK, matches the profile')))).join('\n') + '\n';
}
$('copy').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(report()); } catch (e) { const t = document.body.appendChild(Object.assign(document.createElement('textarea'), { value: report() })); t.select(); ok = document.execCommand('copy'); t.remove(); } $('copy').textContent = ok ? 'Copied' : 'Couldn’t copy'; setTimeout(() => $('copy').textContent = 'Copy report', 1500); };

/* ---- profile editor ---- */
const fromFile = (mi, name) => ({ ...Check.fromFile(mi, name), client: $('client').value });   // (starts under the client in use)
const csv = s => s.split(',').map(x => x.trim()).filter(Boolean);
const FIELDS = [
  ['File and picture'],
  ['containers', 'Container', 'cks', ['MOV', 'MXF', 'MP4']],
  ['codecs', 'Codec', 'cks', ['ProRes 4444 XQ', 'ProRes 4444', 'ProRes 422 HQ', 'ProRes 422', 'H.264', 'HEVC', 'JPEG 2000']],
  ['sizes', 'Picture size', 'cks', ['3840x2160', '4096x2160', '1920x1080', '1280x720', '720x486', '720x480', '720x576']],
  ['fps', 'Frame rate', 'cks', ['23.976', '24', '25', '29.97', '30', '50', '59.94', '60']],
  ['scan', 'Scan', 'cks', ['Progressive', 'Interlaced']],
  ['interlacedFps', 'Interlaced only at', 'cks', ['25', '29.97']],
  ['bits', 'Bit depth', 'cks', ['8', '10', '12'], 'ProRes files usually don’t state it, so MediaInfo can’t confirm it: they will show amber.'],
  ['minMbps', 'Lowest bit rate', 'num', 'Mbps'],
  ['startTC', 'Start timecode', 'text', 'e.g. 00:59:00:00'],
  ['cfr', '', 'one', 'Constant frame rate required'],
  ['Color and HDR'],
  ['colors', 'Allowed', 'cks', Object.keys(COLORS)],
  ['colorsMaybe', 'Show in amber', 'cks', Object.keys(COLORS), 'Not clearly allowed: flagged as worth a look instead of wrong.'],
  ['untagged', 'No color tags', 'tag'],
  ['mastering', 'Mastering display', 'sel'], ['masteringPrimaries', 'Mastering primaries', 'cks', ['Display P3', 'BT.2020', 'BT.709']], ['cll', 'MaxCLL / MaxFALL', 'sel'],
  ['Audio'],
  ['audioTracks', 'Track layout', 'area', 'L R C LFE Ls Rs\nL R', 'One line per track, channels in order. Example: 5.1, then stereo.'],
  ['audioMode', 'The list is', 'mode'],
  ['splitMono', '', 'one', 'Also accept the same channels, in the same order, as separate mono tracks'],
  ['audioFormats', 'Codec', 'cks', ['PCM', 'AAC', 'AC-3', 'E-AC-3']], ['audioRates', 'Sample rate (Hz)', 'cks', ['48000', '96000']], ['audioBits', 'Bit depth', 'cks', ['16', '24']],
  ['languages', 'Languages', 'csv', 'e.g. en, fr'], ['needLang', '', 'one', 'Every audio track must have a language label (otherwise amber)'],
  ['Notes'], ['note', 'Note', 'area', 'Where the spec came from, what to check by hand'],
];
let editing = null;
function openEditor(p) {
  editing = p; const lab = v => COLORS[v] ? COLORS[v].name : Check.nice(v).replace(/^(\d+)x(\d+)$/, '$1 × $2');
  $('edT').textContent = p.id ? 'Edit profile' : 'New profile'; $('del').hidden = !p.id; $('expAll').hidden = mine.length < 2;
  $('edB').innerHTML = `<div class="r"><span>Client / platform</span><div><input type="text" id="e_client" list="e_clients" aria-label="Client / platform" placeholder="My profiles" value="${esc(p.client)}"><datalist id="e_clients">${clients().map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div><div class="r"><span>Format</span><input type="text" id="e_name" aria-label="Format" value="${esc(p.name)}"></div>` + FIELDS.map(([k, label, type, opt, hint]) => {
    if (!label && !type) return `<h3>${k}</h3>`;
    const v = p[k], id = 'e_' + k, al = `aria-label="${esc(label)}"`; let h = '';
    if (type === 'cks') h = `<div class="cks" id="${id}">` + [...new Set([...opt, ...(v || []).map(String)])].map(o => `<label><input type="checkbox" value="${esc(o)}" ${(v || []).map(String).includes(o) ? 'checked' : ''}>${esc(lab(o))}</label>`).join('') + '</div>';
    if (type === 'one') h = `<div class="cks"><label><input type="checkbox" id="${id}" ${v ? 'checked' : ''}>${opt}</label></div>`;
    if (type === 'num') h = `<div><input type="number" min="0" id="${id}" ${al} value="${v || ''}" style="width:100px"> ${opt}</div>`;
    if (type === 'text') h = `<input type="text" id="${id}" ${al} placeholder="${opt}" value="${esc(v)}">`;
    if (type === 'csv') h = `<input type="text" id="${id}" ${al} placeholder="${opt}" value="${esc((v || []).join(', '))}">`;
    if (type === 'area') h = `<textarea id="${id}" ${al} rows="3" placeholder="${opt}">${esc(Array.isArray(v) ? v.join('\n') : v)}</textarea>`;
    if (type === 'sel') h = `<select id="${id}" ${al}>${[['', 'Amber if missing from a PQ file'], ['warn', 'Amber if missing'], ['required', 'Red if missing']].map(([a, b]) => `<option value="${a}" ${(v || '') === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
    if (type === 'tag') h = `<select id="${id}" ${al}>${[['', 'Red if missing'], ['warn', 'Amber if missing (common in older files)']].map(([a, b]) => `<option value="${a}" ${(v || '') === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
    if (type === 'mode') h = `<select id="${id}" ${al}>${[['exact', 'exactly these tracks, in this order'], ['any', 'the layouts allowed for any track']].map(([a, b]) => `<option value="${a}" ${(v || 'exact') === a ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
    return `<div class="r"><span>${label}</span><div>${h}${hint ? `<small>${hint}</small>` : ''}</div></div>`;
  }).join('') + '<p class="dim">Leave everything in a row unticked or empty to skip that check. Profiles are saved in this browser, on this computer only: export them to back them up or share them.</p>';
  $('ed').showModal(); $('e_name').select();
}
function readEditor() {
  const p = { id: editing.id, client: $('e_client').value.trim(), name: $('e_name').value.trim() || 'Untitled profile' };
  for (const [k, label, type] of FIELDS) {
    if (!type) continue; const el = $('e_' + k);
    p[k] = type === 'cks' ? [...el.querySelectorAll(':checked')].map(x => x.value) : type === 'one' ? el.checked : type === 'num' ? +el.value || 0 : type === 'csv' ? csv(el.value) : k === 'audioTracks' ? el.value.split('\n').map(x => x.trim()).filter(Boolean) : el.value.trim();
  }
  return p;
}
const newId = () => 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const saveMine = () => { if (!store.set('profiles', mine)) alert('This browser won’t keep profiles for this page. Use Export to save them.'); };
$('save').onclick = () => { const p = readEditor(); if (p.id) mine = mine.map(x => x.id === p.id ? p : x); else { p.id = newId(); mine.push(p); } saveMine(); $('ed').close(); fillProfiles(p.id); };
$('cancel').onclick = () => $('ed').close();
$('del').onclick = () => { if (!confirm(`Delete “${title(editing)}”?`)) return; mine = mine.filter(x => x.id !== editing.id); saveMine(); $('ed').close(); fillProfiles((all().find(x => x.id !== 'none' && clientOf(x) === clientOf(editing)) || {}).id); };
const exportProfiles = (ps, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: 'delivery-check-profile', v: 1, profiles: ps.map(({ id, ...p }) => p) }, null, 2)], { type: 'application/json' })); a.download = name.replace(/\s*·\s*/g, ' - ').replace(/[\/\\:*?"<>|]+/g, '-') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('exp').onclick = () => { const p = readEditor(); exportProfiles([p], title(p)); };
$('expAll').onclick = () => exportProfiles(mine, 'Delivery Check profiles');
$('imp').onclick = () => $('inJ').click();
// Imported files are data from someone else: keep known fields of the expected type only.
function cleanProfile(x) {
  usKeys(x);
  const p = { id: newId(), client: String(x.client || '').slice(0, 200), name: String(x.name || 'Imported profile').slice(0, 200) };
  for (const [k, label, type] of FIELDS) { if (!type || x[k] == null) continue; const v = x[k];
    if (['cks', 'csv'].includes(type) || k === 'audioTracks') { if (Array.isArray(v)) p[k] = v.map(String); } else p[k] = type === 'one' ? !!v : type === 'num' ? +v || 0 : String(v); }
  return p;
}
$('inJ').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.format !== 'delivery-check-profile' || !Array.isArray(d.profiles) || !d.profiles.length) throw 0; const ps = d.profiles.map(cleanProfile); mine.push(...ps); saveMine(); $('ed').close(); fillProfiles(ps[0].id); } catch (x) { alert('That isn’t a Delivery Check profile.'); } };
$('edit').onclick = () => { const p = cur(); if (mine.includes(p)) return openEditor(p); const c = JSON.parse(JSON.stringify(p)); delete c.id; c.name = p.id === 'none' ? 'New format' : p.name + ' (my copy)'; if (p.id === 'none') c.note = ''; openEditor(c); };
$('more').onclick = () => $('inP').click();
$('inP').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const job = queue.then(() => analyse(f)); queue = job.catch(() => {}); try { openEditor(fromFile(await job, f.name.replace(/\.[^.]+$/, ''))); } catch (x) { alert('Couldn’t read that file.'); } };

$('prof').onchange = profileChanged; $('client').onchange = () => fillFormats(); $('about').onclick = () => $('ab').showModal();
$('pickF').onclick = $('addF').onclick = () => $('inF').click(); $('pickD').onclick = $('addD').onclick = () => $('inD').click();
$('inF').onchange = e => { add(e.target.files); e.target.value = ''; }; $('inD').onchange = e => { add(e.target.files, true); e.target.value = ''; };
$('specs').checked = showSpecs; $('specs').onchange = e => { showSpecs = e.target.checked; store.set('specs', showSpecs); render(); };
$('clear').onclick = () => { files = []; render(); };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); if (!document.querySelector('dialog[open]')) dropped(e.dataTransfer); });
fillProfiles(store.get('last', ''));
