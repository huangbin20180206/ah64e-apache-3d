# -*- coding: utf-8 -*-
"""正式门禁绑定的网页打包、独立解压及真实浏览器验包；不构建、不修补产品代码。"""
import argparse
import functools
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import traceback
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import quote
from urllib.request import ProxyHandler, build_opener
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_NAME = 'PACKAGE-MANIFEST.json'
CERT_PATHS = ['src/', 'build.mjs', 'tools/', 'package.json', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'docs/']


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def sha(body):
    return hashlib.sha256(body).hexdigest()


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def json_body(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT).decode('utf-8').strip()


def source_fingerprint():
    # 与 run_tests.ps1 相同的 git ls-files 顺序及逐文件哈希拼接算法。
    names = subprocess.check_output(['git', 'ls-files', '-z', *CERT_PATHS], cwd=ROOT).decode('utf-8').split('\0')
    names = [name for name in names if name]
    return sha(''.join(sha((ROOT / name).read_bytes()) for name in names).encode('utf-8'))


def fingerprint_shell():
    # Windows 正式门禁使用5.1，仅对子进程清理继承自7的模块路径。
    windows = sys.platform == 'win32'
    candidates = ('powershell', 'pwsh') if windows else ('pwsh', 'powershell')
    shell = next((path for name in candidates if (path := shutil.which(name))), None)
    require(shell, '需要 PowerShell，以复现正式门禁 dist-tree 指纹顺序')
    env = os.environ.copy()
    if windows and Path(shell).stem.lower() == 'powershell':
        for key in list(env):
            if key.lower() == 'psmodulepath':
                del env[key]
    return shell, env


def expected_test_count(explicit=None):
    names = [entry['name'] for entry in load_json(ROOT / 'tools/tests/test-manifest.json')['tests']]
    require(names and len(names) == len(set(names)), '权威清单必须非空且测试名唯一')
    require(explicit is None or explicit == len(names), '--expected-tests 与当前权威清单数量不一致')
    return len(names)


def dist_fingerprint():
    # 正式门禁依赖 PowerShell Get-ChildItem 的实际遍历顺序，禁止改成另一种排序。
    shell, env = fingerprint_shell()
    script = r'''param([string]$Dist)
$ErrorActionPreference = 'Stop'
$b = [Text.StringBuilder]::new()
$files = @(foreach ($f in (Get-ChildItem -LiteralPath $Dist -Recurse -File)) {
  $rel = $f.FullName.Substring($Dist.Length).Replace('\', '/')
  $hash = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLower()
  [void]$b.Append($rel).Append(':').Append($hash).Append(';')
  [ordered]@{path=$rel.TrimStart('/');sha256=$hash}
})
$bytes = [Text.Encoding]::UTF8.GetBytes($b.ToString())
$hash = (Get-FileHash -InputStream ([IO.MemoryStream]::new($bytes)) -Algorithm SHA256).Hash.ToLower()
[ordered]@{sha256=$hash;files=$files} | ConvertTo-Json -Depth 4 -Compress
'''
    with tempfile.TemporaryDirectory(prefix='apache-package-fingerprint-') as tmp:
        path = Path(tmp) / 'fingerprint.ps1'
        path.write_text(script, encoding='utf-8-sig')
        raw = subprocess.check_output([shell, '-NoProfile', '-File', str(path), '-Dist', str(ROOT / 'dist')], env=env)
    return json.loads(raw.decode('utf-8-sig'))


def build_identity(index, bundle):
    text = index.decode('utf-8')
    heads = re.findall(r"__b\.git_sha\s*=\s*['\"]([0-9a-f]{40})['\"]", text)
    bundles = re.findall(r"__b\.bundle_sha256\s*=\s*['\"]([0-9a-f]{64})['\"]", text)
    require(len(heads) == len(bundles) == 1, 'index.html 必须包含唯一构建身份')
    require(index.count(bundle) == 1, 'index.html 未逐字节内联唯一 app-check bundle')
    require(bundles[0] == sha(bundle), 'index.html 的 bundle 身份与实际 JS 不同')
    return {'git_sha': heads[0], 'bundle_sha256': bundles[0]}


def validate_gate(evidence_path, expected_tests):
    evidence_path = Path(evidence_path).resolve()
    gate = load_json(evidence_path)
    summary = gate.get('summary', {})
    require(gate.get('certification_valid') is True and gate.get('subset_only') is False,
            '仅接受 certification_valid=true 的权威全量正式门禁')
    require(gate.get('dirty_before') is False and gate.get('dirty_before_snapshot') == ''
            and gate.get('post_consistency_ok') is True, '正式门禁必须干净且运行后一致')
    require(not gate.get('subset_requested'), '不能使用指定子集的测试证据')
    require(gate.get('gate_exit_code') == 0 and summary.get('all_pass') is True
            and summary.get('passed') == summary.get('total') == expected_tests, '门禁未达到完整测试数全绿')
    manifest_path = ROOT / 'tools/tests/test-manifest.json'
    names = [entry['name'] for entry in load_json(manifest_path)['tests']]
    tests = gate.get('tests', [])
    actual = [entry.get('name') for entry in tests]
    require(len(names) == len(set(names)) == len(actual) == len(set(actual)) == expected_tests
            and set(names) == set(actual), '门禁未完整覆盖当前权威清单')
    require(all(t.get('status') == 'PASS' and t.get('exit_code') == 0 for t in tests), '门禁含非PASS测试')
    require(str(gate.get('manifest_count')) == str(expected_tests)
            and gate.get('manifest_sha256') == sha(manifest_path.read_bytes()), '清单摘要或测试数已改变')
    require(Path(gate.get('manifest_used', '')).resolve() == manifest_path.resolve(), '证据并非当前仓库权威清单')
    require(git('rev-parse', '--show-toplevel').replace('\\', '/') == ROOT.as_posix(), '仓库根目录不匹配')
    head = git('rev-parse', 'HEAD')
    require(re.fullmatch('[0-9a-f]{40}', head) and gate.get('head_sha') == gate.get('expected_sha') == head,
            '当前HEAD与正式门禁HEAD不一致')
    dirty = git('status', '--porcelain', '--', *CERT_PATHS, 'dist/', 'assets/', 'CREDITS.md')
    require(not dirty, '源码/工具/产品输入尚未提交，禁止打包：\n' + dirty)
    require(source_fingerprint() == gate.get('src_set_sha256'), '当前源码指纹与受测源码不同')
    fingerprint = dist_fingerprint()
    require(fingerprint['sha256'] == gate.get('dist_tree_sha256'), '当前dist全树与受测构建不同')
    dist = ROOT / 'dist'
    paths = [p for p in dist.rglob('*') if p.is_file()]
    require(all(not p.is_symlink() for p in paths), 'dist不能包含符号链接')
    payload = {p.relative_to(dist).as_posix(): p.read_bytes() for p in paths}
    require({name: sha(body) for name, body in payload.items()} ==
            {f['path']: f['sha256'] for f in fingerprint['files']}, '读取dist时构建文件改变')
    require('index.html' in payload and 'app-check.mjs' in payload, 'dist缺少构建身份源')
    identity = build_identity(payload['index.html'], payload['app-check.mjs'])
    require(identity['git_sha'] == head, '产物标记的HEAD并非当前受测版本')
    return gate, payload, identity, sha(evidence_path.read_bytes())


def safe_member(name):
    path = PurePosixPath(name)
    require(name and '\\' not in name and ':' not in name and not path.is_absolute()
            and all(p not in ('', '.', '..') for p in name.split('/')), '非法ZIP成员路径：' + name)
    return name


def package_payload(runtime, gate, identity, evidence_sha, name):
    # app-check仅供语法检查；内联JS与受测页面保持原样，不修改诊断桥或身份。
    payload = {key: value for key, value in runtime.items() if key != 'app-check.mjs'}
    payload['CREDITS.md'] = (ROOT / 'CREDITS.md').read_bytes()
    payload['serve.py'] = (ROOT / 'tools/serve_dist.py').read_bytes()
    payload['start-local.cmd'] = b'@echo off\r\ncd /d "%~dp0"\r\npy -3 serve.py --root . --port 8642\r\npause\r\n'
    payload['DEPLOY-README.txt'] = (
        'Apache Web 网页部署包\n\n运行：在本目录执行 py -3 serve.py --root . --port 8642，'
        '再打开 http://localhost:8642/ 。Windows可双击 start-local.cmd。\n'
        '发布：将本目录全部文件部署到静态HTTP服务，保持assets目录路径。不要用file://打开。\n'
        '产品JS与正式门禁受测构建逐字节一致，app-check.mjs仅为语法检查副本，未包含在包中。\n'
        '本版本沿用内置window.__dbg诊断出口；不是关闭诊断功能的发行版。默认入口不会自动解锁关卡。\n'
        'PACKAGE-MANIFEST.json列出其余文件SHA256；ZIP旁的.files.sha256覆盖ZIP全部成员（含清单）。\n'
    ).encode('utf-8')
    for path in sorted((ROOT / 'assets').rglob('*.txt')):
        if re.search('LICENSE|NOTE', path.name, re.IGNORECASE):
            key = path.relative_to(ROOT).as_posix()
            body = path.read_bytes()
            require(key not in payload or payload[key] == body, '许可文件与dist内容不同：' + key)
            payload[key] = body
    manifest = {
        'schema': 1, 'name': name, 'created_at': datetime.now(timezone.utc).isoformat(),
        'head_sha': identity['git_sha'], 'bundle_sha256': identity['bundle_sha256'],
        'src_set_sha256': gate['src_set_sha256'], 'dist_tree_sha256': gate['dist_tree_sha256'],
        'manifest_sha256': gate['manifest_sha256'], 'gate_evidence_sha256': evidence_sha,
        'gate_run_id': gate['run_id'], 'certification_valid': True, 'tests': gate['summary']['total'],
        'debug_bridge': 'existing window.__dbg retained unchanged',
        'runtime_files': sorted(key for key in runtime if key != 'app-check.mjs'),
        'files': [{'path': key, 'bytes': len(body), 'sha256': sha(body)} for key, body in sorted(payload.items())],
        'hash_scope': 'all members except this manifest; external .files.sha256 includes the manifest',
    }
    payload[MANIFEST_NAME] = json_body(manifest)
    return payload


def check_archive(archive, work, runtime, gate, identity, evidence_sha):
    preview = work / 'extracted'
    require(not preview.exists(), '解压目录已存在，禁止覆写：' + str(preview))
    with ZipFile(archive) as bundle:
        names = bundle.namelist()
        require(len(names) == len(set(names)), 'ZIP包含重复成员')
        require(all(safe_member(n) for n in names), 'ZIP路径验证失败')
        require(all((i.external_attr >> 16) & 0o170000 != 0o120000 for i in bundle.infolist()), 'ZIP含符号链接')
        require('app-check.mjs' not in names and MANIFEST_NAME in names, 'ZIP含调试副本或缺少产品清单')
        require(bundle.testzip() is None, 'ZIP CRC错误')
        bodies = {key: bundle.read(key) for key in names}
    manifest = json.loads(bodies[MANIFEST_NAME].decode('utf-8'))
    expected = package_payload(runtime, gate, identity, evidence_sha, manifest['name'])
    # 清单时间戳仅在生成时决定，其余字段必须能由当前正式证据重新推导。
    rebuilt = json.loads(expected[MANIFEST_NAME].decode('utf-8'))
    rebuilt['created_at'] = manifest.get('created_at')
    require(rebuilt == manifest, 'ZIP清单无法由当前HEAD/正式门禁/产品文件重建')
    expected[MANIFEST_NAME] = bodies[MANIFEST_NAME]
    require(set(bodies) == set(expected), 'ZIP成员集合与产品清单不同')
    require(all(bodies[key] == body for key, body in expected.items()), 'ZIP文件内容并非受测产品')
    declared = {safe_member(f['path']): f for f in manifest['files']}
    require(len(declared) == len(manifest['files']) and set(declared) == set(bodies) - {MANIFEST_NAME}, 'SHA清单覆盖不完整')
    for key, entry in declared.items():
        require(sha(bodies[key]) == entry['sha256'] and len(bodies[key]) == entry['bytes'], 'ZIP SHA/大小错误：' + key)
    preview.mkdir()
    for key, body in bodies.items():
        target = preview / key
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
    extracted = {p.relative_to(preview).as_posix(): sha(p.read_bytes()) for p in preview.rglob('*') if p.is_file()}
    hashes = {key: sha(body) for key, body in bodies.items()}
    require(extracted == hashes, '独立解压后的全部文件SHA不一致')
    return manifest, hashes, preview


class PackageHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_response(self, code, message=None):
        if code >= 400:
            self.server.http_errors.append({'code': code, 'path': self.path})
        super().send_response(code, message)

    def end_headers(self):
        self.send_header('X-Apache-Package-Manifest', self.server.manifest_sha)
        super().end_headers()


def smoke_child(base, work, identity):
    # 在子进程运行统一护具，硬超时只关闭自身浏览器，绝不清场其它任务。
    os.environ['APACHE_TEST_OUT'] = str(work)
    os.environ['APACHE_PW_RESULT'] = str(work / 'smoke-result.json')
    sys.path.insert(0, str(ROOT / 'tools/tests'))
    import pw_harness as H

    def run(pg):
        network = []
        pg.on('requestfailed', lambda r: network.append(r.url + ' ' + str(r.failure)))
        pg.on('response', lambda r: network.append(str(r.status) + ' ' + r.url) if r.status >= 400 else None)
        # 只取消浏览器自动化标识对应的legacy入口，访问完全无参数的真实默认URL。
        pg.add_init_script("Object.defineProperty(navigator,'webdriver',{get:()=>false})")
        pg.goto(base + '/', wait_until='domcontentloaded')
        pg.wait_for_function("() => !!(window.__dbg&&__dbg.apache&&__dbg.rig&&__dbg.HOST.sortie)&&document.getElementById('loading').classList.contains('done')",timeout=90000)
        require(pg.evaluate('window.__BUILD_ID') == identity, '实际HTTP页面构建身份不一致')
        require(pg.evaluate("__dbg.S.app==='menu'"), '无参数默认入口没有进入主菜单')
        unlocked = pg.evaluate('__dbg.HOST.levels.ready().filter(L=>__dbg.progress.isUnlocked(L.id)).map(L=>L.id)')
        require(unlocked == ['1-1'], '默认入口自动解锁了未完成关卡：' + str(unlocked))
        pg.screenshot(path=str(work / 'package-menu.png'))
        pg.locator('#ln-play').click()
        require(pg.locator('#levelmap button.lm-lv[data-level="2-1"]').get_attribute('aria-disabled') == 'true', '地图未锁住后续关卡')
        # 仅准备四个训练关的完成存档；实战开局、起飞、扳机和巡航仍用真实页面输入。
        pg.evaluate("() => {__dbg.audio.enabled=false;__dbg.S._guide=0;for(const id of ['1-1','1-2','1-3','1-4'])__dbg.progress.record(id,'B',0,{},'standard');__dbg.HOST.appMode.showLevelMap()}")
        require(pg.evaluate("__dbg.progress.isUnlocked('2-1')"), '训练存档准备后2-1仍未解锁')
        require(pg.locator('#levelmap button.lm-lv[data-level="2-1"]').get_attribute('aria-disabled') != 'true', '重绘地图后2-1仍被禁用')
        pg.locator('#levelmap button.lm-lv[data-level="2-1"]').click()
        # 首次键位卡的capture监听会消费其他按钮点击，须先由真实阅读按钮关闭。
        pg.locator('#keycard').wait_for(state='visible')
        pg.screenshot(path=str(work / 'package-keycard.png'))
        pg.locator('#keycard .kc-dismiss').click()
        pg.locator('#keycard').wait_for(state='detached')
        require(pg.evaluate('!__dbg.HOST.keycardOpen()'), '真实阅读按钮未关闭首次键位卡')
        # 导览自然结束后仍有任务确认弹窗；等待并点击开始，不能把它当成已就位。
        pg.locator('#btn-tour-start').wait_for(state='visible', timeout=90000)
        pg.screenshot(path=str(work / 'package-briefing.png'))
        pg.locator('#btn-tour-start').click()
        pg.locator('#briefing-modal').wait_for(state='hidden')
        require(pg.evaluate('!__dbg.HOST.cutsceneState.isOn()'), '真实开始任务按钮未结束任务导览')
        first_run_guidance = {'keycard_seen': True, 'keycard_dismissed': True,
                              'briefing_prompt_seen': True, 'mission_started': True}
        H.step(pg,.25)
        require(pg.evaluate("__dbg.FLY.state==='ground'&&__dbg.mission.phase==='briefing'&&Math.hypot(__dbg.FLY.x,__dbg.FLY.z)<.1"), '确认任务后未在友军坪地面待命')
        require(pg.evaluate('!__dbg.S.running'), '启动旋翼前发动机已运行，按钮将反向关停')
        # 过场收起控制面板后，先从玩家可见的菜单按钮展开，再操作发动机。
        if pg.locator('#panel').evaluate("el => el.classList.contains('hide')"):
            pg.locator('#btn-panel').click()
        pg.locator('#btn-start').click()
        require(pg.evaluate('__dbg.S.running'), '真实启动旋翼按钮未接通发动机')
        if not pg.locator('#panel').evaluate("el => el.classList.contains('hide')"):
            pg.locator('#btn-panel').click()
        H.step_until(pg,'() => __dbg.S.spin>=__dbg.FLY.MIN_SPIN',15,label='真实启动发动机')
        pg.evaluate('document.activeElement.blur()')
        pg.keyboard.press('t')
        H.step_until(pg,"() => __dbg.FLY.state==='hover'&&__dbg.mission.phase==='active'",25,label='真实T起飞')
        ammo = pg.evaluate('__dbg.rig.gunAmmo')
        pg.keyboard.down('g')
        try:
            H.step(pg,.4)
        finally:
            pg.keyboard.up('g')
        require(pg.evaluate('__dbg.rig.gunAmmo') < ammo and pg.evaluate('!__dbg.rig.gunOn'), '真实机炮发射/释放失败')
        H.step(pg,.25)
        pg.locator('#sortie-cruise').click()
        require(pg.evaluate('__dbg.HOST.sortie.state().on'), '真实巡航按钮没有接通')
        before = pg.evaluate('[__dbg.FLY.x,__dbg.FLY.z]')
        H.step(pg,2)
        after = pg.evaluate('[__dbg.FLY.x,__dbg.FLY.z]')
        distance = ((after[0]-before[0])**2+(after[1]-before[1])**2)**.5
        require(.1 < distance < 75 and pg.evaluate('__dbg.HOST.sortie.state().on'), '巡航未逐帧积分')
        pg.screenshot(path=str(work / 'package-main.png'))
        require(pg.evaluate('window.__BUILD_ID') == identity, '交互后页面身份改变')
        require(not network, '浏览器资源错误：' + repr(network))
        (work / 'smoke-observed.json').write_bytes(json_body({
            'identity': identity, 'default_unlocked': unlocked, 'debug_bridge_exposed': True,
            'first_run_guidance': first_run_guidance,
            'real_takeoff': True, 'real_gun': True, 'real_cruise': True, 'cruise_distance': distance,
            'network_errors': network, 'screenshots': ['package-menu.png','package-keycard.png',
                                                      'package-briefing.png','package-main.png']}))

    # about:blank避免默认页面在安装网络监听前加载；护具的音频等待会跳过空白页。
    H.guarded_main(run,base_url='about:blank',hard_timeout=200)


def verify_http_browser(preview, hashes, work, identity, port, gate_port):
    require(port != gate_port, '验包HTTP必须使用不同于正式门禁的端口')
    handler = functools.partial(PackageHandler, directory=str(preview))
    with ThreadingHTTPServer(('127.0.0.1', port), handler) as server:
        server.daemon_threads = True
        actual_port = server.server_address[1]
        require(actual_port != gate_port, '自动分配端口与门禁端口冲突')
        server.http_errors = []
        server.manifest_sha = hashes[MANIFEST_NAME]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = 'http://127.0.0.1:' + str(actual_port)
        try:
            opener = build_opener(ProxyHandler({}))
            # 全部文件经独立HTTP读回，比仅检查index更能发现服务了错误目录。
            for name, digest in hashes.items():
                with opener.open(base + '/' + quote(name,safe='/'),timeout=20) as response:
                    require(response.status == 200 and sha(response.read()) == digest
                            and response.headers.get('X-Apache-Package-Manifest') == hashes[MANIFEST_NAME],
                            '独立HTTP文件/包身份不一致：' + name)
            with (work / 'smoke.log').open('w',encoding='utf-8') as log:
                env = {**os.environ, 'PYTHONIOENCODING':'utf-8'}
                result = subprocess.run([sys.executable,str(Path(__file__).resolve()),'_smoke',
                                         '--base',base,'--work-dir',str(work),'--identity',json.dumps(identity)],
                                        cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=230)
            require(result.returncode == 0, '独立浏览器验包失败，见 ' + str(work / 'smoke.log'))
            smoke = load_json(work / 'smoke-result.json')
            require(smoke.get('status') == 'PASS', '浏览器护具未记录PASS')
            require(not server.http_errors, 'HTTP存在404/其它错误：' + repr(server.http_errors))
            return {'base_url':base,'http_files_verified':len(hashes),'http_errors':server.http_errors,
                    'browser':load_json(work / 'smoke-observed.json')}
        finally:
            server.shutdown()
            thread.join(timeout=5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='command',required=True)
    for mode in ('create','verify'):
        p = modes.add_parser(mode,help='生成交付包并独立验包' if mode=='create' else '重新独立验证已有交付包')
        p.add_argument('--evidence',type=Path,required=True,help='正式门禁 evidence-*.json')
        p.add_argument('--expected-tests',type=int,default=None,help='显式校验权威清单测试数；默认读取当前清单')
        p.add_argument('--port',type=int,default=0,help='独立HTTP端口，0自动选择')
        p.add_argument('--gate-port',type=int,default=int(os.environ.get('APACHE_TEST_PORT','8642')))
        p.add_argument('--work-dir',type=Path,help='全新验包目录，不允许覆盖')
        if mode=='create':
            p.add_argument('--name',required=True,help='输出包名，不含.zip')
            p.add_argument('--output-dir',type=Path,default=ROOT/'releases')
        else:
            p.add_argument('--archive',type=Path,required=True)
    child = modes.add_parser('_smoke',help=argparse.SUPPRESS)
    child.add_argument('--base',required=True)
    child.add_argument('--work-dir',type=Path,required=True)
    child.add_argument('--identity',required=True)
    args = parser.parse_args()
    if args.command == '_smoke':
        smoke_child(args.base,args.work_dir,json.loads(args.identity))
        return 0
    require(0 <= args.port <= 65535 and 0 < args.gate_port <= 65535, '端口不合法')
    expected_tests = expected_test_count(args.expected_tests)
    gate, runtime, identity, evidence_sha = validate_gate(args.evidence,expected_tests)
    if args.command == 'create':
        reserved = {'CON','PRN','AUX','NUL',*[f'COM{i}' for i in range(1,10)],*[f'LPT{i}' for i in range(1,10)]}
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,100}',args.name)
                and args.name.upper().split('.')[0] not in reserved, '输出名不合法')
        archive = args.output_dir.resolve() / (args.name + '.zip')
    else:
        archive = args.archive.resolve()
        require(archive.is_file(), 'ZIP不存在：' + str(archive))
    work = (args.work_dir or archive.with_name(archive.stem+'-verification')).resolve()
    require(not work.exists(), '验包目录已存在，禁止覆写：' + str(work))
    if args.command == 'create':
        require(not archive.exists() and not archive.with_suffix('.zip.sha256').exists()
                and not archive.with_suffix('.files.sha256').exists(), '输出文件已存在，禁止覆写')
    work.mkdir(parents=True)
    report = {'status':'FAIL','archive':str(archive),'gate_run_id':gate['run_id']}
    try:
        if args.command == 'create':
            archive.parent.mkdir(parents=True,exist_ok=True)
            payload = package_payload(runtime,gate,identity,evidence_sha,args.name)
            with ZipFile(archive,'x',ZIP_DEFLATED,compresslevel=6) as bundle:
                for name, body in sorted(payload.items()):
                    bundle.writestr(safe_member(name),body)
        manifest, hashes, preview = check_archive(archive,work,runtime,gate,identity,evidence_sha)
        served = verify_http_browser(preview,hashes,work,identity,args.port,args.gate_port)
        # 验包期间任何源/产物/门禁证据改变均撤销交付PASS。
        gate_after,runtime_after,identity_after,evidence_after = validate_gate(args.evidence,expected_tests)
        require(gate_after==gate and runtime_after==runtime and identity_after==identity and evidence_after==evidence_sha,
                '验包期间源码、构建或门禁证据发生改变')
        archive_sha = sha(archive.read_bytes())
        with ZipFile(archive) as bundle:
            require(bundle.testzip() is None and len(bundle.namelist())==len(hashes)
                    and {n:sha(bundle.read(n)) for n in bundle.namelist()}==hashes, '验包期间ZIP发生改变')
        report.update(status='PASS',certification_valid=True,head_sha=identity['git_sha'],
                      bundle_sha256=identity['bundle_sha256'],archive_sha256=archive_sha,
                      archive_bytes=archive.stat().st_size,files=len(hashes),all_file_sha256=hashes,
                      crc_ok=True,extract_hashes_ok=True,source_and_dist_match_gate=True,
                      gate_evidence_sha256=evidence_sha,tests=manifest['tests'],http_smoke=served,
                      debug_bridge=manifest['debug_bridge'])
        if args.command == 'create':
            archive.with_suffix('.zip.sha256').write_text(archive_sha+'  '+archive.name+'\n',encoding='utf-8')
            archive.with_suffix('.files.sha256').write_text(
                ''.join(digest+'  '+name+'\n' for name,digest in sorted(hashes.items())),encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False,indent=2))
        return 0
    except Exception as error:
        report['error'] = str(error)
        raise
    finally:
        (work/'package-verification.json').write_bytes(json_body(report))


if __name__ == '__main__':
    for stream in (sys.stdout,sys.stderr):
        if hasattr(stream,'reconfigure'):
            stream.reconfigure(encoding='utf-8')
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc()
        sys.exit(1)
