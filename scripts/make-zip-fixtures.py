"""Zip fixtures for tests/zip.test.ts, made with Python's zipfile (an independent writer).

  study.zip   flat study pack, STORED (what the study skill writes): sample.m4b + both .vtt
  mixed.zip   DEFLATED + STORED, a folder inside, a UTF-8 name, macOS junk to skip, ZIP64 local headers
Run: python scripts/make-zip-fixtures.py   (from the repo root)
"""
import zipfile, os

F = 'tests/fixtures'
with zipfile.ZipFile(f'{F}/study.zip', 'w', zipfile.ZIP_STORED) as z:
    for n in ['sample.m4b', 'sample.chapters.vtt', 'sample.captions.vtt']:
        z.write(f'{F}/{n}', n)

with zipfile.ZipFile(f'{F}/mixed.zip', 'w') as z:
    z.write(f'{F}/sample.mp3', 'Tema 1/Diseño — 1.mp3', compress_type=zipfile.ZIP_DEFLATED)
    z.write(f'{F}/sample.chapters.vtt', 'Tema 1/Diseño — 1.chapters.vtt', compress_type=zipfile.ZIP_DEFLATED)
    with z.open(zipfile.ZipInfo('Tema 1/Diseño — 1.captions.vtt'), 'w', force_zip64=True) as w:
        w.write(open(f'{F}/sample.captions.vtt', 'rb').read())
    z.writestr('__MACOSX/Tema 1/._Diseño — 1.mp3', b'junk')
    z.writestr('Tema 1/.DS_Store', b'junk')
    z.writestr('Tema 1/', b'')
print('ok')
