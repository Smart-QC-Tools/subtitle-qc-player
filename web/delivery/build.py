#!/usr/bin/env python3
"""Builds dist/Delivery_Check.html: one self-contained page with MediaInfo (mediainfo.js, BSD-2-Clause) inside.
The first build downloads mediainfo.js from the npm registry (checksum pinned) into vendor/ (not committed)."""
import base64, hashlib, html, io, pathlib, tarfile, urllib.request
here = pathlib.Path(__file__).resolve().parent
URL = 'https://registry.npmjs.org/mediainfo.js/-/mediainfo.js-0.3.9.tgz'
SHA = 'f9f77ceed7e0c7c8f5e9e99bc93687a66316dc54e7744c069a47ca06b8b3561a'
tgz = here / 'vendor' / 'mediainfo.js-0.3.9.tgz'
if not tgz.exists():
    tgz.parent.mkdir(exist_ok=True)
    tgz.write_bytes(urllib.request.urlopen(URL).read())
data = tgz.read_bytes()
if hashlib.sha256(data).hexdigest() != SHA: raise SystemExit('mediainfo.js: checksum mismatch')
tar = tarfile.open(fileobj=io.BytesIO(data))
pkg = lambda p: tar.extractfile('package/' + p).read()
src = lambda p: (here / p).read_text(encoding='utf-8')
js = pkg('dist/umd/index.min.js').decode().split('//# sourceMappingURL')[0].replace('</script', '<\\/script')
page = src('page.src.html')
for k, v in {'__ICON__': base64.b64encode((here / 'icon-160.png').read_bytes()).decode(), '__LICENSE__': html.escape(pkg('LICENSE.txt').decode()), '__MEDIAINFO_JS__': js, '__WASM_B64__': base64.b64encode(pkg('dist/MediaInfoModule.wasm')).decode(),
             '/*__PROFILES__*/': src('profiles.js'), '/*__CHECK__*/': src('check.js'), '/*__APP__*/': src('app.js')}.items():
    page = page.replace(k, v)
out = here / 'dist' / 'Delivery_Check.html'
out.parent.mkdir(exist_ok=True)
out.write_text(page, encoding='utf-8')
print(out, round(out.stat().st_size / 1048576, 1), 'MB')
