# SPDX-License-Identifier: AGPL-3.0-or-later
"""Synthetic file tests for the Windows staging helper."""
from pathlib import Path
from tempfile import TemporaryDirectory
import tomllib
import unittest

from unittest.mock import patch

from windows import setup
from package_windows import FFMPEG, RUNTIME, assemble, card_files, copy_checked, license_files


class PackagingTests(unittest.TestCase):
    def test_generator_gets_a_fresh_portable_folder(self):
        def generate(folder):
            folder.mkdir()
            return range(1957)

        with TemporaryDirectory() as directory:
            base = Path(directory)
            libs = base / 'bin'
            libs.mkdir()
            for name in (*FFMPEG, *RUNTIME, 'app.exe'):
                (libs / name).write_bytes(b'fixture')
            (base / 'LICENSE.txt').write_bytes(b'test')
            cards = base / 'cards'
            cards.mkdir()
            image = cards / 'card.jpg'
            image.write_bytes(b'factory')
            dest = base / 'output'
            previews = {'portable/cards/card.jpg': setup.sha256(image)}
            with patch('make_library.build', side_effect=generate), \
                    patch.object(setup, 'reviewed_cards', return_value=previews):
                assemble(libs / 'app.exe', libs, base, dest, cards=cards)
            self.assertEqual((dest / 'portable/cards/card.jpg').read_bytes(), b'factory')
            for name, checksum in setup.CAPTION_FILES.items():
                self.assertEqual(setup.sha256(dest / name), checksum)
            self.assertEqual((dest / 'licenses/title-fonts.txt').read_bytes(),
                             (setup.ROOT / 'mobile/www/title-fonts.txt').read_bytes())
            instructions = (dest / 'README.txt').read_text(encoding='utf-8')
            self.assertIn(f'CoreCut {setup.workspace_version()} | Windows x64', instructions)
            self.assertIn('Unknown publisher', instructions)
            self.assertIn('require a trusted signature', instructions)
            self.assertIn(f'/releases/tag/v{setup.workspace_version()}', instructions)
            if setup.workspace_version() == setup.MANUAL_VERSION:
                self.assertIn('Manual installation only.', instructions)
                self.assertIn(f'{setup.MANUAL_VERSION} installer are unsigned.', instructions)
            self.assertIn('SHA256SUMS.txt', instructions)
            self.assertIn('Replace the earlier version and keep my data', instructions)
            self.assertIn('Keep both and copy my settings', instructions)
            self.assertIn('CoreCut-backup', instructions)

    def test_offline_captions(self):
        from package_windows import caption_files
        pair = caption_files(setup.ROOT / 'studio' / 'captions')
        self.assertEqual({name: setup.sha256(path) for path, name in pair}, setup.CAPTION_FILES)
        with TemporaryDirectory() as folder:
            for path, _ in pair:
                (Path(folder) / path.name).write_bytes(b'incorrect data')
            with self.assertRaises(ValueError):
                caption_files(Path(folder))

    def test_caption_model_matches_the_offline_engine(self):
        engine = setup.ROOT / 'src/crates/corecut-speech/src/transcribe.rs'
        tiny = engine.read_text(encoding='utf-8').split('id: "tiny.en",', 1)[1].split('}', 1)[0]
        name = 'portable/whisper-models/ggml-tiny.en.bin'
        self.assertIn(f'sha256: "{setup.CAPTION_FILES[name]}"', tiny)

    def test_embedded_shaders_use_the_release_line_endings(self):
        # A change to the shader bytes changes its preview filename at runtime.
        packages = setup.ROOT / "src/crates/corecut-effects/packages"
        shaders = list(packages.glob("*/effect.wgsl"))
        self.assertTrue(shaders)
        for shader in shaders:
            self.assertFalse(b"\r" in shader.read_bytes(),
                             f"Use a clean LF checkout before building {shader.parent.name}")

    def test_factory_previews_match_visual_packages(self):
        import effects
        import optics
        import transitions

        packages = setup.ROOT / "src/crates/corecut-effects/packages"
        expected = []
        with TemporaryDirectory() as tmp:
            generated = Path(tmp).resolve() / "effects"
            for module in (effects, transitions, optics):
                module.generate(generated)
            for folder in (packages, generated):
                for path in folder.glob("*/effect.toml"):
                    item = tomllib.loads(path.read_text(encoding="utf-8"))["effect"]
                    if item["kind"] != "audio":
                        expected.append(item["id"])
        packaged = [Path(name).stem.rsplit("-", 1)[0] for name in setup.reviewed_cards()]
        self.assertCountEqual(packaged, expected)

    def test_factory_images_only(self):
        self.assertEqual(len(setup.reviewed_cards()), 276)
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            image = folder / 'card.jpg'
            image.write_bytes(b'factory')
            key = 'portable/cards/card.jpg'
            with patch.object(setup, 'reviewed_cards', return_value={key: setup.sha256(image)}):
                self.assertEqual(card_files(folder), [(image, key)])
                other = folder / 'still.jpg'
                other.write_bytes(b'personal')
                with self.assertRaisesRegex(ValueError, 'Unapproved'):
                    card_files(folder)
                other.unlink()
                image.write_bytes(b'changed')
                with self.assertRaisesRegex(ValueError, 'Unapproved'):
                    card_files(folder)
                image.unlink()
                with self.assertRaisesRegex(ValueError, 'Incomplete'):
                    card_files(folder)

    def test_preserve_used_folder(self):
        with TemporaryDirectory() as directory:
            dest = Path(directory)
            old = dest / 'settings.json'
            old.write_bytes(b'keep')
            with self.assertRaises(ValueError):
                assemble(dest, dest, dest, dest)
            self.assertEqual(old.read_bytes(), b'keep')

    def test_missing_inputs_create_nothing(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            with self.assertRaises(FileNotFoundError):
                assemble(base / 'absent', base, base, base / 'output')
            self.assertFalse((base / 'output').exists())

    def test_flat_license_directory(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / 'FFmpeg.txt').write_bytes(b'notice')
            with self.assertRaises(ValueError):
                license_files(folder)
            (folder / 'README.txt').write_bytes(b'index')
            self.assertEqual([name for _, name in license_files(folder)],
                             ['licenses/FFmpeg.txt', 'licenses/README.txt'])

    def test_reject_unexpected_license_entries(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / 'README.txt').write_bytes(b'index')
            for name, content in [('settings.json', b'{}'), ('empty.txt', b''),
                                  ('binary.txt', b'\x00'), ('nested.txt', None)]:
                with self.subTest(name=name):
                    p = folder / name
                    if content is None:
                        p.mkdir()
                    else:
                        p.write_bytes(content)
                    with self.assertRaises(ValueError):
                        license_files(folder)
                    p.rmdir() if content is None else p.unlink()

    def test_copy_never_overwrites(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            source = base / 'test'
            target = base / 'copy'
            source.write_bytes(b'first')
            copy_checked(source, target)
            source.write_bytes(b'new')
            with self.assertRaises(FileExistsError):
                copy_checked(source, target)
            self.assertEqual(target.read_bytes(), b'first')


if __name__ == '__main__':
    unittest.main()
