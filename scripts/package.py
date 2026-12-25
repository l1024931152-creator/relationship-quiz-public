"""Build the two distribution archives with stable paths and timestamps."""
import io
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = 'skills/relationship-quiz/SKILL.md'
SKILL_ZIP = 'relationship-quiz-skill-v1.7.0-preview.1.zip'
RELEASE_ZIP = 'relationship-quiz-v1.7.0-preview.1.zip'
FILES = ('README.md', 'DEVELOPMENT.md', 'index.html', 'skills/relationship-quiz/SKILL.md', '關係自測-GPT提示詞.txt', '關係自測-AI-v1.7.0-preview.1.txt', 'scripts/build.cjs', 'scripts/package.py', 'tests/quiz.test.cjs', 'tests/browser-smoke.cjs', 'tests/conversations.md', 'tests/baseline-invariants.json', 'tests/interaction-guard.test.cjs', 'tests/anchor.test.cjs', 'tests/fixtures/anchor-contract.cjs', 'tests/preview-invariants.json')


def make_zip(entries):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as archive:
        for path, content in sorted(entries.items()):
            info = zipfile.ZipInfo('relationship-quiz/' + path, (2026, 12, 25, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content)
    with zipfile.ZipFile(buf) as archive:
        actual = {p: archive.read(p) for p in archive.namelist()}
        expected = {'relationship-quiz/' + k: v for k, v in entries.items()}
        if actual != expected or archive.testzip() is not None:
            raise ValueError('Archive failed verification')
    return buf.getvalue()


if __name__ == '__main__':
    subprocess.run(['node', 'scripts/build.cjs', '--check'], cwd=ROOT, check=True)
    subprocess.run(['node', '--test', 'tests/quiz.test.cjs', 'tests/interaction-guard.test.cjs', 'tests/anchor.test.cjs'], cwd=ROOT, check=True)
    files = {p: (ROOT / p).read_bytes() for p in FILES}
    files[SKILL_ZIP] = make_zip({'SKILL.md': files[SKILL]})
    release = make_zip(files)
    (ROOT / SKILL_ZIP).write_bytes(files[SKILL_ZIP])
    (ROOT / RELEASE_ZIP).write_bytes(release)
    print('Verified', SKILL_ZIP, RELEASE_ZIP)
