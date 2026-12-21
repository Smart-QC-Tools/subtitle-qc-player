import pathlib, re
import subprocess; subprocess.run(["python3","tools_make_player.py"],check=True)
R=pathlib.Path
ref=R('ref/player_v2.5.html').read_text()
css=ref.split('<style>')[1].split('</style>')[0]
css=re.sub(r'\n  body \{.*?\n  \}', '', css, flags=re.S)
css=re.sub(r'\n  h1 \{.*?\n  \}', '', css, flags=re.S)
order=['imsc_bundle.js','native.js','util.js','config.js','detector.js','match.js','tctrack.js','vtt.js','sidecar.js','qc.js','player.js','ui.js', 'markers.js','textdetect.js','delivery.js','analysis.js']
# On-screen text (Video Analysis, web version): the lab's engine plus the model, ONNX Runtime Web and the ProRes decoder
# (about 35 MB) only with TEXT_MODEL=1 (fetch them first: web/labs/fetch_assets.sh). Otherwise TextDetect is null
# (the Mac app's page: its analysis is native).
import os, base64
def textdetect():
    if os.environ.get('TEXT_MODEL') != '1': return 'const TextDetect = null;'
    b64 = lambda p: base64.b64encode(R(p).read_bytes()).decode()
    t = R('src/textdetect.js').read_text()
    for inc in ('lab-video.js', 'text-engine.js', 'blacks-engine.js'): t = t.replace('/*@include %s*/' % inc, R('labs/' + inc).read_text())
    return (t.replace('__PRORES_WASM_B64__', b64('labs/prores/prores.wasm'))
             .replace('__ORT_MJS_B64__', b64('labs/vendor/ort/ort.webgpu.bundle.min.mjs'))
             .replace('__ORT_WASM_B64__', b64('labs/vendor/ort/ort-wasm-simd-threaded.jsep.wasm'))
             .replace('__DET_MODEL_B64__', b64('labs/vendor/models/ch_PP-OCRv4_det_infer.onnx')))
# Delivery Check (web/delivery): built and embedded in the web version (TEXT_MODEL=1, or DELIVERY=1 for a quick local build)
def delivery():
    page = b''
    if '1' in (os.environ.get('TEXT_MODEL'), os.environ.get('DELIVERY')):
        subprocess.run(['python3', 'delivery/build.py'], check=True)
        page = R('delivery/dist/Delivery_Check.html').read_bytes()
    return R('src/delivery.js').read_text().replace('__DELIVERY_B64__', base64.b64encode(page).decode())
src_of = lambda f: textdetect() if f == 'textdetect.js' else delivery() if f == 'delivery.js' else R('src/'+f).read_text()
js='const WAVE_WORKER_SRC = ' + __import__('json').dumps(R('src/wave_worker.js').read_text()) + ';\n' + '\n'.join(src_of(f).replace("if (typeof module !== 'undefined') module.exports = Detector;",'').replace("if (typeof module !== 'undefined') module.exports = Match;",'') for f in order)
s=R('src/template.html').read_text().replace('/*__PLAYER_CSS__*/',css).replace('/*__JS__*/',js)
# the start screen's app icons (src/icons; video-analysis.svg is the source of its picture)
for k, f in (('__ICON_SUBTITLE_QC__', 'subtitle-qc-player-160.png'), ('__ICON_VIDEO_ANALYSIS__', 'video-analysis-160.png'), ('__ICON_DELIVERY__', 'delivery-check-160.png')):
    s = s.replace(k, 'data:image/png;base64,' + base64.b64encode(R('src/icons/' + f).read_bytes()).decode())
R('dist').mkdir(exist_ok=True)
R('dist/Smart_QC_Tools.html').write_text(s)   # (Smart QC Tools: the suite; the stand-alone 1.0.x is Subtitle_QC_Player.html)
print(len(s), 'body{' in css, 'h1 {' in css)
