"""Check the actual npm archives after `mise run prepare`, without publishing."""

import json
import subprocess
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory


def check_archive(path: Path, version: str) -> str:
    with tarfile.open(path) as archive:
        source = archive.extractfile('package/package.json')
        if source is None:
            raise ValueError(f'Invalid package.json in {path.name}')
        with source:
            manifest = json.load(source)
        name = manifest['name']
        if manifest['version'] != version:
            raise ValueError(f'{name} has version {manifest["version"]}, expected {version}')
        for field in ('main', 'module', 'types'):
            if field in manifest:
                archive.getmember(f'package/{manifest[field].removeprefix("./")}')

        # pnpm replaces workspace:* with the exact sibling version when packing.
        for group in ('dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'):
            for dependency, spec in manifest.get(group, {}).items():
                if dependency.startswith('@darajs/') and spec != version:
                    raise ValueError(f'{name} depends on {dependency}@{spec}, expected {version}')
        return name


def main() -> None:
    version = json.loads(Path('packages/dara-core/package.json').read_text())['version']
    expected = set()
    for path in Path('packages').glob('*/package.json'):
        package = json.loads(path.read_text())
        if not package.get('private'):
            expected.add(package['name'])
    with TemporaryDirectory() as directory:
        subprocess.run(
            ['pnpm', '--filter', '@darajs/*', 'pack', '--pack-destination', directory],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        packed = {check_archive(path, version) for path in Path(directory).glob('*.tgz')}
        if packed != expected:
            raise ValueError(f'Missing packages {expected - packed}, unexpected packages {packed - expected}')
        print(f'Checked {len(packed)} npm packages at {version}')


if __name__ == '__main__':
    main()
