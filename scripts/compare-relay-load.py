# SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run only on CI: pinned #294 versus current source, identical diagnostic fixture."""
import os, pathlib, shutil, subprocess, tarfile, io
repo = pathlib.Path.cwd()
out = repo / 'relay-load-evidence'; out.mkdir(exist_ok=True)
old = out / '294'; old.mkdir(exist_ok=True)
archive = subprocess.check_output(['git', 'archive', '0177b12cbe82478deb73425439861c3398653b84'])
with tarfile.open(fileobj=io.BytesIO(archive)) as t: t.extractall(old, filter='data')
(old / 'node_modules').symlink_to(repo / 'node_modules', target_is_directory=True)
for f in (repo / 'lib').glob('*.generated.*'): shutil.copy(f, old / 'lib' / f.name)
shutil.copy(repo / 'scripts/verify-relay-load.mts', old / 'scripts/verify-relay-load.mts')
for version, root, mode in [('294', old, 'broken'), ('296', repo, 'broken'), ('296', repo, 'unique')]:
 for n in range(3):
  work = out / f'{version}-{mode}-{n}'; work.mkdir()
  env = dict(os.environ, NODE_OPTIONS='--conditions=react-server')
  result = subprocess.run([str(repo / 'node_modules/.bin/tsx'), '--tsconfig', str(root / 'tsconfig.json'), str(root / 'scripts/verify-relay-load.mts'), mode, version], cwd=work, env=env, capture_output=True, text=True, timeout=180)
  print(result.stdout, flush=True)
  (work / 'result.log').write_text(result.stdout + result.stderr)
  if result.returncode: raise SystemExit(result.returncode)
