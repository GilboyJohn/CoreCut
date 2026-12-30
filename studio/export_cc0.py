"""Build an importable WAV archive from the CC0 portion of a generated shelf."""
# SPDX-License-Identifier: AGPL-3.0-or-later
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile


def safe_part(name):
    # All current bank names use ASCII. Reject separators, reserved filenames,
    # missing suffixes and spreadsheet formula prefixes instead of renaming.
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 -]{0,75}', name) or name.endswith(' '):
        raise ValueError('Invalid catalog label')
    if re.fullmatch(r'CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]', name, re.IGNORECASE):
        raise ValueError('Reserved filename')
    return name


def export(shelf, destination):
    index = json.loads((shelf/'library.json').read_bytes())
    rows = [item for item in index['sounds'] if item.get('license') == 'CC0-1.0']
    if (len(rows) != 1664 or len({r['sha256'] for r in rows}) != len(rows)
            or len({r['id'] for r in rows}) != len(rows)
            or sum(r['kind'] == 'music' for r in rows) != 192
            or sum(r['kind'] == 'sfx' for r in rows) != 1472):
        raise ValueError('Incomplete or duplicate sound bank')
    csvfile = io.StringIO(newline='')
    writer = csv.writer(csvfile)
    writer.writerow(['Path', 'Category', 'Seconds', 'BPM', 'Keywords', 'ID', 'License', 'SHA256'])
    names = set()
    with ZipFile(destination, 'x', ZIP_DEFLATED, compresslevel=3) as archive:
        for r in rows:
            music = r['kind'] == 'music'
            prefix = 'studio-loop-' if music else 'studio-fx-'
            if not re.fullmatch(prefix + '[a-z0-9-]+', r['id']):
                raise ValueError('Unexpected sound ID')
            if not re.fullmatch(r['id'] + r'-[a-f0-9]{12}\.wav', r['file']):
                raise ValueError('Invalid source filename')
            source = shelf / r['file']
            if source.is_symlink() or not source.is_file():
                raise ValueError('Missing or linked source file')
            content = source.read_bytes()
            if hashlib.sha256(content).hexdigest() != r['sha256']:
                raise ValueError('Changed sound')
            category = safe_part(r['category'])
            name = safe_part(r['name'].replace(' · ', ' - '))
            tags = r['tags']
            bpm = int(tags[tags.index('bpm')-1]) if music else ''
            folder = 'Music' if music else 'SFX'
            basename = f'{name} - {bpm} BPM' if music else name
            path = f'{folder}/{category}/{basename}.wav'
            if path.lower() in names or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9 -]*', ' '.join(tags)):
                raise ValueError('Invalid audio metadata')
            names.add(path.lower())
            archive.writestr(path, content)
            writer.writerow([path, category, round(r['duration'], 4), bpm, ' '.join(tags),
                             r['id'], 'CC0-1.0', r['sha256']])
        archive.writestr('catalog.csv', csvfile.getvalue().encode('utf-8'))
        archive.write(Path(__file__).with_name('AUDIO-LICENSE.md'), 'AUDIO-LICENSE.md')
    return len(names)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shelf', type=Path, help='Generated sound-effects directory')
    parser.add_argument('archive', type=Path, help='New .zip file')
    args = parser.parse_args()
    print(export(args.shelf, args.archive), 'CC0 WAVs')
