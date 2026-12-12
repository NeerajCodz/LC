#!/usr/bin/env python3
"""Frozen V1 HTTP observations, not a browser or a V2 compatibility test."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser

BASELINE = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
BASE = 'http://127.0.0.1:1607'
DEFAULT_TITLE = 'Project LC — Living Colors'
SOURCES = ['package.json', 'pnpm-lock.yaml', 'next.config.ts', 'app/layout.tsx',
           'app/page.tsx', 'app/gallery/page.tsx', 'app/garden/page.tsx',
           'app/flower/[type]/page.tsx', 'app/dev/inspection/page.tsx',
           'lib/flowers/catalog.ts', 'lib/flowers/types.ts', 'lib/flowers/palettes.ts']
ARTIFACTS = ['.next/BUILD_ID', '.next/routes-manifest.json',
             '.next/prerender-manifest.json', '.next/server/app-paths-manifest.json']
CONTROLS = ['/', '/gallery/', '/garden/', '/flower/__unknown__/',
            '/?flower=__unknown__', '/?flower=rose&flower=borage',
            '/?flower=rose&flower=rose', '/?flower=', '/dev/inspection/']


def require(condition, message):
    if not condition:
        raise ValueError(message)


class Markers(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.result = dict(titles=[], refresh=[], digests=[], noindex=False)
        self.title = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'title':
            self.title = []
        if tag == 'template' and 'data-dgst' in attrs:
            self.result['digests'].append(attrs['data-dgst'])
        if tag == 'meta':
            if attrs.get('name', '').lower() == 'robots':
                self.result['noindex'] |= 'noindex' in attrs.get('content', '').lower().split(',')
            if attrs.get('id') == '__next-page-redirect' and attrs.get('http-equiv', '').lower() == 'refresh':
                match = re.fullmatch(r'0;url=(.+)', attrs.get('content', ''))
                require(match is not None, 'unsupported streaming redirect')
                self.result['refresh'].append(match.group(1))

    def handle_data(self, data):
        if self.title is not None:
            self.title.append(data)

    def handle_endtag(self, tag):
        if tag == 'title' and self.title is not None:
            self.result['titles'].append(''.join(self.title))
            self.title = None


def parse_html(body):
    parser = Markers()
    parser.feed(body)
    parser.close()
    return parser.result


def ordinary(hop, path, title=DEFAULT_TITLE, status=200, digests=()):
    require(hop['path'] == path and hop['status'] == status, 'wrong final path/status')
    require(hop['location'] is None and not hop['refresh'], 'unexpected redirect')
    require(hop['titles'] == [title], 'wrong server metadata identity')
    require(hop['content_type'] == 'text/html', 'not an HTML response')
    require(hop['digests'] == list(digests), 'unexpected or missing streamed marker')
    require(hop['noindex'] == (status == 404), 'unexpected robots marker')


def check_row(row, flowers):
    names = {f['type']: f['name'] for f in flowers}
    hops, kind, slug = row['hops'], row['kind'], row['slug']
    require(bool(hops), 'empty chain')
    if kind in ('canonical', 'slash', 'legacy'):
        require(slug in names, 'unknown specimen')
        canonical = f'/flower/{slug}/'
        bare = canonical[:-1]
        require(len(hops) == {'canonical': 1, 'slash': 2, 'legacy': 3}[kind], 'wrong hop count')
        ordinary(hops[-1], canonical, f'{names[slug]} — Project LC')
        if kind != 'canonical':
            redirect = hops[-2]
            require(redirect['path'] == bare and redirect['status'] == 308 and
                    redirect['location'] == canonical, 'wrong trailing-slash redirect')
            require(not redirect['refresh'] and not redirect['digests'] and
                    not redirect['titles'] and not redirect['noindex'], 'unexpected redirect content')
        if kind == 'legacy':
            redirect = hops[0]
            require(redirect['path'] == f'/?flower={slug}' and redirect['status'] == 200 and
                    redirect['location'] is None, 'wrong streamed legacy response')
            require(redirect['refresh'] == [bare] and
                    redirect['digests'] == [f'NEXT_REDIRECT;replace;{bare};308;'], 'missing/wrong legacy markers')
            require(redirect['titles'] == [DEFAULT_TITLE] and not redirect['noindex'] and
                    redirect['content_type'] == 'text/html', 'wrong legacy shell')
    elif kind == 'control':
        require(slug is None and len(hops) == 1, 'control unexpectedly navigated')
        hop = hops[0]
        require(hop['path'] in CONTROLS, 'unknown control')
        if hop['path'] == '/dev/inspection/':
            require(hop['status'] == 200 and hop['location'] is None and not hop['refresh'] and
                    hop['titles'] == [DEFAULT_TITLE] and hop['noindex'] and
                    hop['digests'] == ['NEXT_HTTP_ERROR_FALLBACK;404'] and
                    hop['content_type'] == 'text/html', 'production inspection lacks streamed exclusion')
        else:
            title = {'/gallery/': 'The collection — Project LC', '/garden/': 'The garden — Project LC'}.get(hop['path'], DEFAULT_TITLE)
            bailout = hop['path'] in ('/', '/gallery/') or hop['path'].startswith('/?flower=')
            ordinary(hop, hop['path'], title, 404 if hop['path'] == '/flower/__unknown__/' else 200,
                     ('BAILOUT_TO_CLIENT_SIDE_RENDERING',) if bailout else ())
    else:
        raise ValueError('unknown row kind')


def check_matrix(rows, flowers, controls=True):
    slugs = [f['type'] for f in flowers]
    require(len(slugs) == len(set(slugs)) and bool(slugs), 'duplicate/empty catalog')
    expected = {(k, s) for s in slugs for k in ('canonical', 'slash', 'legacy')}
    if controls:
        expected |= {('control', p) for p in CONTROLS}
    observed = []
    for row in rows:
        check_row(row, flowers)
        observed.append((row['kind'], row['hops'][0]['path'] if row['kind'] == 'control' else row['slug']))
    require(len(observed) == len(set(observed)) and set(observed) == expected,
            'missing/duplicate/extra matrix case')


def checked_local_path(path):
    require(isinstance(path, str) and path.startswith('/') and not path.startswith('//') and
            not any(c in path for c in ('\\', '\r', '\n', '#')), 'non-local redirect target')
    return path


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args):
        return None


def observe(path):
    hops = []
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    for _ in range(4):
        checked_local_path(path)
        request = urllib.request.Request(BASE + path, headers={'Accept': 'text/html', 'User-Agent': 'LC-frozen-http-baseline/1'})
        try:
            response = opener.open(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            body = response.read(2_000_001)
            require(len(body) <= 2_000_000, 'response too large')
            content_type = response.headers.get_content_type()
            markers = parse_html(body.decode('utf-8')) if content_type == 'text/html' else dict(titles=[], refresh=[], digests=[], noindex=False)
            hop = dict(path=path, status=response.status, location=response.headers.get('Location'), content_type=content_type, **markers)
        hops.append(hop)
        if hop['location'] is not None and hop['status'] in (301, 302, 303, 307, 308):
            path = checked_local_path(hop['location'])
        elif hop['refresh']:
            require(len(hop['refresh']) == 1, 'multiple redirects')
            path = checked_local_path(hop['refresh'][0])
        else:
            return hops
    raise ValueError('redirect hop limit')


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def command(args, cwd):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


def capture(source, pnpm):
    source, pnpm = Path(source).resolve(), Path(pnpm).resolve()
    require(command(['git', 'rev-parse', 'HEAD'], source) == BASELINE, 'wrong source commit')
    require(command(['git', 'status', '--porcelain', '--untracked-files=no'], source) == '', 'modified source')
    versions = {'node': command(['node', '--version'], source),
                'pnpm': command(['node', str(pnpm), '--version'], source),
                'next': command(['node', '-p', 'require("next/package.json").version'], source)}
    require(versions == {'node': 'v24.22.3', 'pnpm': '10.28.2', 'next': '16.3.4'}, 'unexpected toolchain')
    expr = 'import("./lib/flowers/catalog.ts").then(m => console.log(JSON.stringify(m.FLOWERS.map(f => ({type:f.type,name:f.name})).sort((a,b)=>a.type.localeCompare(b.type)))));'
    flowers = json.loads(command(['node', '--import', 'tsx', '-e', expr], source))
    require(len(flowers) == 87 and all(re.fullmatch('[a-z]+(?:-[a-z]+)*', f['type']) for f in flowers), 'unexpected frozen inventory')
    require(sha(source / 'pnpm-lock.yaml') == sha(source / 'node_modules/.pnpm/lock.yaml'), 'installed lock differs')
    source_hashes = {p: sha(source / p) for p in SOURCES}
    artifact_hashes = {p: sha(source / p) for p in ARTIFACTS}
    with socket.socket() as port:
        port.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # Permit prior owned TIME_WAIT, not another listening server.
        port.bind(('127.0.0.1', 1607))  # Fail rather than interact with an unrelated server.
    with tempfile.TemporaryFile(mode='w+t') as log:
        proc = subprocess.Popen(['node', str(pnpm), 'run', 'start', '--hostname', '127.0.0.1'], cwd=source,
                                stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            ready = False
            for _ in range(150):
                log.seek(0)
                text = log.read()
                require(proc.poll() is None, 'owned server exited before ready: ' + text[-1000:])
                if 'Ready in' in text:
                    ready = True
                    break
                time.sleep(0.1)
            require(ready, 'owned server startup timeout')
            rows = []
            for flower in flowers:
                slug = flower['type']
                for kind, path in [('canonical', f'/flower/{slug}/'), ('slash', f'/flower/{slug}'), ('legacy', f'/?flower={slug}')]:
                    rows.append(dict(kind=kind, slug=slug, hops=observe(path)))
            rows += [dict(kind='control', slug=None, hops=observe(p)) for p in CONTROLS]
            check_matrix(rows, flowers)
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGTERM)
                try:
                    proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
                    proc.wait()
    require(command(['git', 'status', '--porcelain', '--untracked-files=no'], source) == '', 'source changed during capture')
    require(artifact_hashes == {p: sha(source / p) for p in ARTIFACTS}, 'build changed during capture')
    return dict(schema=1, source=BASELINE, base=BASE, mode='production', versions=versions,
                source_sha256=source_hashes, artifact_sha256=artifact_hashes, pnpm_binary_sha256=sha(pnpm),
                observation='GET text/html; manually follow HTTP Location and Next refresh; no JS execution',
                catalog=flowers, rows=rows, summary=dict(specimens=len(flowers), matrix_cases=len(rows),
                    http_responses=sum(len(r['hops']) for r in rows), visual='not-run', v2='not-implemented'))


def verify(receipt):
    require(receipt['schema'] == 1 and receipt['source'] == BASELINE and receipt['base'] == BASE and receipt['mode'] == 'production', 'wrong provenance')
    require(len(receipt['catalog']) == 87, 'wrong frozen catalog count')
    require(receipt['versions'] == {'node': 'v24.22.3', 'pnpm': '10.28.2', 'next': '16.3.4'}, 'wrong toolchain')
    require(re.fullmatch('[0-9a-f]{64}', receipt['pnpm_binary_sha256']) is not None, 'invalid pnpm fingerprint')
    for field, paths in [('source_sha256', SOURCES), ('artifact_sha256', ARTIFACTS)]:
        require(set(receipt[field]) == set(paths) and all(re.fullmatch('[0-9a-f]{64}', v) for v in receipt[field].values()), 'missing/malformed fingerprint')
    check_matrix(receipt['rows'], receipt['catalog'])
    require(receipt['summary'] == dict(specimens=87, matrix_cases=270, http_responses=531,
                                     visual='not-run', v2='not-implemented'), 'incorrect coverage claim')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source')
    parser.add_argument('--pnpm')
    parser.add_argument('--out')
    parser.add_argument('--verify')
    args = parser.parse_args()
    if args.verify:
        verify(json.loads(Path(args.verify).read_text()))
        print('Frozen HTTP receipt validated (offline checks, not a fresh server run).')
    else:
        require(all([args.source, args.pnpm, args.out]), 'capture requires --source --pnpm --out')
        receipt = capture(args.source, args.pnpm)
        verify(receipt)
        Path(args.out).write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + '\n')
        print(json.dumps(receipt['summary']))
