// Built-in delivery profiles. Only what a published spec says; anything it leaves open is left unset (= not checked).
// colours: combinations that pass. coloursMaybe: not clearly allowed by the spec → amber.
// audioTracks: one string per track, channels in order. audioMode: 'exact' (this track list) | 'any' (each track is one of these).
const COLOURS = {
  sdr709:   { name: 'SDR · Rec.709',                       p: 'BT.709',     t: 'BT.709', m: 'BT.709' },
  pq2020:   { name: 'HDR PQ · Rec.2020',                   p: 'BT.2020',    t: 'PQ',     m: 'BT.2020 non-constant' },
  pqP3_709: { name: 'HDR PQ · P3 D65, Rec.709 matrix',     p: 'Display P3', t: 'PQ',     m: 'BT.709' },
  pqP3_2020:{ name: 'HDR PQ · P3 D65, Rec.2020 matrix',    p: 'Display P3', t: 'PQ',     m: 'BT.2020 non-constant' },
  hlg2020:  { name: 'HDR HLG · Rec.2020',                  p: 'BT.2020',    t: 'HLG',    m: 'BT.2020 non-constant' },
};
const AMAZON_AUDIO = { audioMode: 'any', audioTracks: ['L R', 'L R C LFE Ls Rs', 'L R C LFE Ls Rs L R'], audioRates: ['48000'], audioFormats: ['PCM'], audioBits: ['16', '24'], splitMono: true };
const BUILTIN = [
  { id: 'b-amz-dv', name: 'Amazon Prime Video · HDR / Dolby Vision (ProRes 4444)',
    note: 'From search excerpts (December 2026) of Prime Video’s Video Central pages: confirm against the live spec. They list both “Rec. 2020” and “P3 D65” primaries and never state a matrix, so P3 files are amber: Rec.2020 throughout, with P3 D65 mastering, is the safe reading. They also ask for full range and 12-bit, non-zero MaxCLL / MaxFALL in the Dolby Vision XML, and a matching SDR file: check those separately.',
    containers: ['MOV'], codecs: ['ProRes 4444 XQ', 'ProRes 4444'], sizes: ['3840x2160'], cfr: true, scan: ['Progressive'],
    minMbps: 250, colours: ['pq2020'], coloursMaybe: ['pqP3_709', 'pqP3_2020'], mastering: 'required', masteringPrimaries: ['Display P3'], cll: 'warn', ...AMAZON_AUDIO },
  { id: 'b-amz-hdr10', name: 'Amazon Prime Video · 4K HDR10 (ProRes 422 HQ)',
    note: 'From search excerpts (December 2026) of Prime Video’s general video requirements, to confirm against the live spec: ProRes 422 HQ, MOV, 10-bit, legal range. No matrix is stated, so P3 files are amber.',
    containers: ['MOV'], codecs: ['ProRes 422 HQ'], sizes: ['3840x2160'], cfr: true, scan: ['Progressive'],
    colours: ['pq2020'], coloursMaybe: ['pqP3_709', 'pqP3_2020'], mastering: 'warn', masteringPrimaries: ['Display P3'], cll: 'warn', ...AMAZON_AUDIO },
  { id: 'b-apple', name: 'Apple TV / iTunes · HDR (ProRes 4444)',
    note: 'From search excerpts of Apple’s Video and Audio Asset Guide, to confirm against the live spec: PQ, with Rec.2020 primaries and Rec.2020 matrix, or P3 D65 primaries and Rec.709 matrix. Audio is not in this profile yet: add your track layout.',
    containers: ['MOV'], codecs: ['ProRes 4444 XQ', 'ProRes 4444'], cfr: true, scan: ['Progressive'], colours: ['pq2020', 'pqP3_709'], mastering: 'warn', cll: 'warn' },
  { id: 'b-google', name: 'Google TV / Movies · UHD HDR (ProRes 4444)',
    note: 'From search excerpts of Google’s Movies & TV partner help (an older page), to confirm against the live spec: Rec.2020 primaries, PQ, Rec.2020 non-constant matrix. Audio is not in this profile yet: add your track layout.',
    containers: ['MOV'], codecs: ['ProRes 4444 XQ', 'ProRes 4444'], sizes: ['3840x2160'], cfr: true, scan: ['Progressive'], colours: ['pq2020'], mastering: 'warn', cll: 'warn' },
  { id: 'b-sdr', name: 'SDR · ProRes 422 HQ, Rec.709',
    note: 'A generic starting point, not one platform’s spec. Duplicate it and add the audio layout your client asks for.',
    containers: ['MOV'], codecs: ['ProRes 422 HQ'], sizes: ['1920x1080', '3840x2160'], cfr: true, colours: ['sdr709'], audioRates: ['48000'], audioFormats: ['PCM'] },
];
if (typeof module !== 'undefined') module.exports = { COLOURS, BUILTIN };
