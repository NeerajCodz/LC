"""Optional live recapture, not used by offline tests. Writes full bodies outside repo."""
import argparse
import datetime
import json
import subprocess
import urllib.request
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('raw_dir', type=Path)
args = parser.parse_args()
repo = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip()).resolve()
target = args.raw_dir.resolve()
if target == repo or repo in target.parents:
    raise SystemExit('raw bodies must stay outside the repository')
target.mkdir(parents=True, exist_ok=False)
start = datetime.datetime.now(datetime.timezone.utc).isoformat()
rows, pages, seen = [], [], set()
for page in range(1, 101):
    url = f'https://api.github.com/repos/NeerajCodz/LC/issues?state=all&sort=created&direction=asc&per_page=100&page={page}'
    with urllib.request.urlopen(url, timeout=60) as response:
        data = json.load(response)
        next_link = 'rel="next"' in (response.headers.get('Link') or '')
    if not isinstance(data, list):
        raise SystemExit('unexpected API response')
    numbers = [r['number'] for r in data]
    if seen.intersection(numbers) or len(numbers) != len(set(numbers)):
        raise SystemExit('repeated issue/PR number across pages')
    seen.update(numbers)
    rows.extend(data)
    pages.append({'page': page, 'numbers': numbers, 'next_link': next_link})
    if not next_link:
        break
else:
    raise SystemExit('pagination exhausted without terminal page')
(target / 'issues.json').write_text(json.dumps(rows))
(target / 'pages.json').write_text(json.dumps(pages))
(target / 'capture.json').write_text(json.dumps({'started_utc': start, 'ended_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'page_count': len(pages)}))
print(f'Captured {len(rows)} issues plus PRs across {len(pages)} pages; not an atomic snapshot.')
