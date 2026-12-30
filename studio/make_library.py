"""Rebuild both portable folders in a NEW destination without touching a user's files."""
import argparse
from pathlib import Path
import json
import tomllib
import hashlib
from collections import Counter
import effects
import optics
import sounds
import transitions


def validate(shelf):
    items=[]
    for entry in sorted((shelf/'effects').iterdir()):
        if entry.is_symlink() or not entry.is_dir():
            raise ValueError(entry)
        path=entry/'effect.toml'
        manifest=tomllib.loads(path.read_text(encoding='utf-8'))
        item=manifest['effect']
        source=(entry/'effect.wgsl').read_bytes()
        probes=tomllib.loads((entry/'fixtures.toml').read_text(encoding='utf-8'))['probe']
        controls=manifest['param']
        kind=item['kind']
        backend='transition' if kind=='transition' else 'wgsl'
        if (manifest['format']!=2 or item['id']!=entry.name
            or manifest[backend]['entry']!='effect.wgsl'
            or not source or len(probes)!=(5 if kind=='transition' else 3)
            or len({p['key'] for p in controls})!=len(controls)
            or any(not p['min'] <= p['default'] <= p['max'] for p in controls)):
            raise ValueError(f'Invalid package {path}')
        items.append(dict(kind=kind,id=item['id'],name=item['name'],category=item['category'],
                          controls=' / '.join(p['label'] for p in controls),description=item['description'],
                          sha256=hashlib.sha256(source).hexdigest(),probes=len(probes)))
    bank=shelf/'sound-effects'
    index=json.loads((bank/'library.json').read_text(encoding='utf-8'))
    for sound in index['sounds']:
        name=sound['file']
        if Path(name).name!=name or any(c in name for c in '/\\:') or not name.endswith('.wav'):
            raise ValueError('Invalid sound file name')
        path=bank/name
        if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest()!=sound['sha256']:
            raise ValueError(f'Invalid clip {name}')
        items.append(dict(kind='sound',id=sound['id'],name=sound['name'],category=sound['category'],
                          controls='',description=' '.join(sound['tags']),sha256=sound['sha256'],probes=0,
                          duration=round(sound['duration'],4)))
    if Counter(x['kind'] for x in items)!=Counter(transition=70,effect=70,sound=1817):
        raise ValueError("Unexpected collection size")
    for key in ('id','sha256'):
        if len(set(x[key] for x in items))!=len(items):
            raise ValueError(f'Duplicate {key}')
    return items


def build(path):
    if path.exists() or path.is_symlink():
        raise FileExistsError('Choose a new output folder')
    effects.ensure_folder(path.parent)
    path.mkdir()
    folder=path/'effects'
    effects.generate(folder)
    transitions.generate(folder)
    optics.generate(folder)
    sounds.render(path/'sound-effects')
    return validate(path)


if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('output', type=Path, help='A NEW absolute path for the two portable subfolders')
    args.add_argument('--verify',action='store_true',help='Read and verify an existing generated folder')
    config=args.parse_args()
    entries=(validate if config.verify else build)(config.output)
    print(Counter(item['kind'] for item in entries))
    print(sum(item['probes'] for item in entries),'GPU probe definitions')
