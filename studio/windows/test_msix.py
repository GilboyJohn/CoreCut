# SPDX-License-Identifier: AGPL-3.0-or-later
"""Store builds cannot ship a standalone updater, user data or stale binaries."""

import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from . import msix


class StorePackageTests(unittest.TestCase):
    def test_previous_inventory_is_only_valid_for_historical_verification(self):
        cards = msix.setup.reviewed_cards()
        grade = 'portable/cards/corecut.source-grade-d727e7c5fe0d1bc1.jpg'
        self.assertEqual(cards[grade], msix.setup.sha256(
            msix.setup.ROOT / 'src/crates/corecut/cards/corecut.source-grade.jpg'))
        msix.setup.check_cards(cards, current=True)
        del cards[grade]
        with self.assertRaises(ValueError):
            msix.setup.check_cards(cards, current=False)
        party = 'portable/cards/corecut.party-rise-166261b34191e3ac.jpg'
        self.assertEqual(cards.pop(party), msix.setup.sha256(msix.setup.ROOT / 'src/crates/corecut/cards/corecut.party-rise.jpg'))
        msix.setup.check_cards(cards, current=False)
        with self.assertRaises(ValueError):
            msix.setup.check_cards(cards, current=True)
        cards[next(iter(cards))] = '0' * 64
        with self.assertRaises(ValueError):
            msix.setup.check_cards(cards, current=False)

    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_versions_are_ordered_and_leave_revision_to_the_store(self):
        self.assertEqual(msix.package_version('0.2.21'), '1.2.21.0')
        self.assertEqual(msix.package_version('1.0.0'), '2.0.0.0')
        for invalid in ['1.0', '2.3.4.1', '1.0.0-rc', '65535.0.0', '1.65536.1', '1.1.65536']:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                msix.package_version(invalid)

    def test_reserved_identity_round_trip_and_only_full_trust(self):
        path = self.root / 'identity.json'
        product = dict(Name='Example.CoreCut', Publisher='CN=Fictional-Test',
                       DisplayName='CoreCut', PublisherDisplayName='Example & Test')
        path.write_text(json.dumps(product))
        manifest = ET.fromstring(msix.manifest(msix.read_identity(path), '0.2.21'))
        self.assertEqual(manifest.find('{*}Identity').attrib, {
            'Name': product['Name'], 'Publisher': product['Publisher'],
            'ProcessorArchitecture': 'x64', 'Version': '1.2.21.0'})
        self.assertEqual(manifest.find('.//{*}PublisherDisplayName').text, 'Example & Test')
        self.assertEqual(manifest.find('.//{*}Application').get('Executable'), 'CoreCut.exe')
        self.assertEqual(manifest.find('.//{*}PackageDependency').get('Publisher'), msix.MICROSOFT)
        self.assertEqual([c.get('Name') for c in manifest.find('{*}Capabilities')], ['runFullTrust'])
        self.assertNotIn(b'PrivatePreview', ET.tostring(manifest))

    def test_preview_cannot_be_passed_as_reserved_identity(self):
        self.assertEqual(msix.read_identity(None), msix.PREVIEW)
        path = self.root / 'invalid.json'
        for value in [None, {}, msix.PREVIEW, {'Name': 'missing'}, dict(msix.PREVIEW, Secret='test')]:
            path.write_text(json.dumps(value))
            with self.assertRaises(ValueError):
                msix.read_identity(path)

    def test_tool_is_pinned_to_a_trusted_sdk_publisher(self):
        path = self.root / 'MakeAppx.exe'
        with patch.object(msix.setup, 'signer', return_value='CN=Unrelated'):
            with self.assertRaises(ValueError):
                msix.check_sdk(path)
        with patch.object(msix.setup, 'signer', return_value=msix.MICROSOFT):
            msix.check_sdk(path)
            with self.assertRaises(ValueError):
                msix.check_sdk(Path('MakeAppx.exe'))

    def test_store_notices_do_not_point_at_a_different_source_build(self):
        text = (b'https://github.com/GilboyJohn/CoreCut/tree/v0.2.21/src/patches\n'
                b'portable/sound-effects/library.json\nUpstream license')
        self.assertNotIn(b'v0.2.21', msix.source_notice(text, '0.2.21', None))
        result = msix.source_notice(text, '0.2.21', 'a' * 40)
        self.assertIn(b'a' * 40 + b'/src/patches', result)
        self.assertIn(b'factory/sound-effects/library.json\nUpstream license', result)
        with self.assertRaises(ValueError):
            msix.source_notice(text, '0.2.22', None)

    def test_standalone_wrong_architecture_wrong_version_and_modified_engine(self):
        engine = self.root / 'CoreCut.exe'
        pe = b'MZ' + bytes(58) + (64).to_bytes(4, 'little') + b'PE\0\0'
        marker = b'CoreCut.Store.Managed.v1.0.2.21'
        engine.write_bytes(pe + b'\x64\x86' + marker)
        msix.check_engine(engine, msix.setup.sha256(engine), '0.2.21')
        with self.assertRaises(ValueError):
            msix.check_engine(engine, '0' * 64, '0.2.21')
        for suffix in [b'\x64\x86', b'\x4c\x01' + marker, b'\x64\x86' + marker[:-1]]:
            engine.write_bytes(pe + suffix)
            with self.assertRaises(ValueError):
                msix.check_engine(engine, msix.setup.sha256(engine), '0.2.21')

    def test_reviewed_factory_files_replace_portable_and_editor(self):
        payload = self.root / 'payload'
        stage = self.root / 'stage'
        (payload / 'portable').mkdir(parents=True)
        (payload / 'CoreCut.exe').write_bytes(b'standalone')
        (payload / 'portable/card').write_bytes(b'factory')
        (payload / 'portable/personal').write_bytes(b'private')
        (payload / 'README.txt').write_text('Standalone only')
        engine = self.root / 'Store.exe'
        engine.write_bytes(b'store')
        files = {k: msix.setup.sha256(payload / k) for k in ['CoreCut.exe', 'portable/card', 'README.txt']}

        def stub_icons(folder):
            (folder / 'Assets').mkdir()
            for name in msix.ICONS:
                (folder / 'Assets' / (name + '.png')).write_bytes(b'icon')

        with patch.object(msix, 'logos', stub_icons), patch.object(msix, 'check_engine'):
            result = msix.stage_files(stage, payload, files, engine, msix.setup.sha256(engine),
                                      msix.PREVIEW, '0.2.21')
        self.assertEqual((stage / 'CoreCut.exe').read_bytes(), b'store')
        self.assertEqual((payload / 'CoreCut.exe').read_bytes(), b'standalone')
        self.assertFalse((stage / 'portable').exists())
        self.assertFalse((stage / 'factory/personal').exists())
        self.assertNotIn('README.txt', result)
        self.assertEqual(result['factory/card'], files['portable/card'])

    def test_readback_rejects_extra_missing_duplicate_and_mutated_files(self):
        path = self.root / 'test.msix'
        expected = {'file name': hashlib.sha256(b'good').hexdigest()}
        for variant in ('correct', 'extra', 'missing', 'duplicate', 'changed', 'no blockmap'):
            with ZipFile(path, 'w') as archive:
                archive.writestr('[Content_Types].xml', b'xml')
                if variant != 'no blockmap':
                    archive.writestr('AppxBlockMap.xml', b'xml')
                if variant != 'missing':
                    archive.writestr('file%20name', b'bad' if variant == 'changed' else b'good')
                if variant == 'duplicate':
                    archive.writestr('file name', b'good')
                if variant == 'extra':
                    archive.writestr('Setup.exe', b'extra')
            if variant == 'correct':
                msix.audit(path, expected)
            else:
                with self.subTest(variant=variant), self.assertRaises(ValueError):
                    msix.audit(path, expected)
