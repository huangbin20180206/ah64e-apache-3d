# -*- coding: utf-8 -*-
"""shard_gate.py — 多路并发分片门禁总控（2026-12-15 Sprint 1 升级）

核心提速：
  1) 多路独立端口并发：默认 --workers 3，每路 worker 拥有进程内独立 ThreadingHTTPServer
     与独立端口（显式跳过 8651，避免撞上 test_gate_harness 嵌套隔离端口），零 http.server
     子进程残留、零单端口排队竞争；
  2) 单次 Python 解释器解析：锁定 playwright==1.62.0（与 run_tests.ps1 对齐），启动时
     解析一次 uv venv Python 路径并直接复用执行全部测试，省去 118 次 uv 调度开销；
  3) LPT 耗时感知均衡装箱：持久化各测试历史耗时（timings.json），按耗时降序贪心分配到
     总时长最短的分片，最大化压缩长尾耗时；
  4) 断点续跑（--resume）、快速冒烟（--smoke）、指定子集（--only）与失败项串行复验定性。
"""
import argparse
import functools
import http.server
import json
import os
import subprocess
import sys
import threading
import time
import uuid

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.stderr.reconfigure(encoding='utf-8', errors='replace')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, 'tools', 'tests', 'test-manifest.json')
PLAYWRIGHT_PKG = 'playwright==1.62.0'
RESERVED_PORTS = {8651}
OUT_BASE = os.environ.get('APACHE_SHARD_OUT') or os.path.join(
    os.environ.get('TEMP', '/tmp'), 'apache_pw', 'shardgate')
# 非续跑每次使用独立 run 目录，避免 evidence.json / shard 输出污染下一轮。
# --resume 仍可通过 APACHE_SHARD_RUN_ID 指向已有目录，保持断点续跑语义。
OUT_ROOT = OUT_BASE
RESUME_PATH = os.path.join(OUT_ROOT, 'gate_result.json')
TIMINGS_PATH = os.path.join(OUT_ROOT, 'timings.json')
GATE_RUN_ID = ''
SMOKE_TESTS = [
    'test_ci_smoke',
    'test_entry_consistency',
    'test_weapons_air',
    'test_weapons_range',
    'test_mission',
    'test_mobile_mission',
    'test_mobile_drive',
    'test_audio',
    'test_gameplay_integrity',
    'test_hud_recovery',
]


def allocate_ports(base_port, workers):
    """为并发 worker 分配互不冲突的独立端口，显式跳过保留端口（8651）。"""
    ports = []
    p = int(base_port)
    while len(ports) < workers:
        if p not in RESERVED_PORTS:
            ports.append(p)
        p += 1
    return ports


def resolve_output_dir(base, resume=False, requested_run=''):
    """返回门禁运行目录与 run id；普通运行永不覆盖历史批次。"""
    requested_run = (requested_run or '').strip()
    if resume:
        if requested_run:
            return os.path.join(base, requested_run), requested_run
        candidates = [os.path.join(base, n) for n in os.listdir(base)
                      if n.startswith('run-') and os.path.isfile(os.path.join(base, n, 'gate_result.json'))] if os.path.isdir(base) else []
        out = max(candidates, key=os.path.getmtime) if candidates else base
        return out, os.path.basename(out) if out != base else ''
    stamp = time.strftime('%Y%m%d-%H%M%S')
    run_id = requested_run or ('run-' + stamp + '-' + uuid.uuid4().hex[:8])
    return os.path.join(base, run_id), run_id


def pack_shards(todo, workers, timings=None):
    """按历史耗时做 LPT 贪心均衡分片；无历史耗时时退化为轮转交错装箱。"""
    k = max(1, int(workers))
    shards = [[] for _ in range(k)]
    if not todo:
        return shards
    tmap = timings or {}
    if any(n in tmap for n, _ in todo):
        loads = [0.0] * k
        ordered = sorted(todo, key=lambda item: float(tmap.get(item[0], 12.0)), reverse=True)
        for item in ordered:
            idx = min(range(k), key=lambda i: (loads[i], len(shards[i]), i))
            shards[idx].append(item)
            loads[idx] += float(tmap.get(item[0], 12.0))
        return shards
    for i, item in enumerate(todo):
        shards[i % k].append(item)
    return shards


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return


def start_dist_server(port):
    """在当前进程内启动面向 dist/ 的独立静态 HTTP 服务，退出可直接 shutdown()。"""
    dist_dir = os.path.join(ROOT, 'dist')
    handler = functools.partial(_QuietHandler, directory=dist_dir)

    class _ReusableServer(http.server.ThreadingHTTPServer):
        allow_reuse_address = True
        daemon_threads = True

    srv = _ReusableServer(('127.0.0.1', int(port)), handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


def resolve_runner(offline):
    """仅当 uv 指向可持久复用的独立 venv 时返回 Python 路径；builds-v0 临时目录随子进程销毁，不可缓存复用。"""
    probe = ['uv', 'run', '--with', PLAYWRIGHT_PKG, '--with', 'pillow']
    if offline:
        probe.append('--offline')
    probe += ['python', '-c', 'import sys; print(sys.executable)']
    try:
        r = subprocess.run(probe, cwd=ROOT, capture_output=True, text=True, timeout=60)
        exe = (r.stdout or '').strip().splitlines()[-1].strip() if r.returncode == 0 and r.stdout else ''
        if exe and os.path.exists(exe) and ('builds-v0' not in exe.lower()):
            return exe
    except Exception:
        pass
    return None


def make_test_cmd(name, pillow, py_exe=None):
    script = os.path.join(ROOT, 'tools', 'tests', name + '.py')
    if py_exe:
        return [py_exe, script]
    cmd = ['uv', 'run', '--with', PLAYWRIGHT_PKG]
    if pillow:
        cmd += ['--with', 'pillow']
    cmd += ['python', script]
    return cmd


def run_logged(cmd, log_path, env=None):
    """执行单个测试脚本并把完整 stdout/stderr 写入对应分片日志文件，返回 (exit_code, elapsed_s)。"""
    e = dict(os.environ)
    if env:
        e.update(env)
    t0 = time.monotonic()
    with open(log_path, 'a', encoding='utf-8') as log:
        log.write('\n===== %s =====\n$ %s\n' % (time.strftime('%H:%M:%S'), ' '.join(cmd)))
        log.flush()
        p = subprocess.Popen(
            cmd,
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=e,
            text=True,
            encoding='utf-8',
            errors='replace',
        )
        for line in p.stdout:
            log.write(line)
        p.wait()
        return p.returncode, time.monotonic() - t0


def kill_ports(ports):
    """清理目标端口列表上的孤儿监听进程。"""
    ps_ports = ','.join(str(int(p)) for p in ports)
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-Command',
             "Get-NetTCPConnection -LocalPort %s -State Listen -ErrorAction SilentlyContinue "
             "| Select-Object -ExpandProperty OwningProcess -Unique" % ps_ports],
            capture_output=True, text=True, timeout=20,
        ).stdout
        for pid in out.split():
            if pid.strip().isdigit():
                subprocess.run(['taskkill', '/F', '/T', '/PID', pid.strip()], capture_output=True)
    except Exception:
        pass


def main():
    parser = argparse.ArgumentParser(description='AH-64E 多路并发分片浏览器门禁')
    parser.add_argument('--workers', type=int, default=int(os.environ.get('APACHE_SHARD_WORKERS', '3')))
    parser.add_argument('--port', type=int, default=int(os.environ.get('APACHE_SHARD_PORT', '8642')))
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--smoke', action='store_true', help='仅跑 10 项核心冒烟')
    parser.add_argument('--only', type=str, default='', help='逗号分隔测试名子集')
    parser.add_argument('--skip-static', action='store_true', help='跳过构建与静态契约段')
    parser.add_argument('--no-isolated', action='store_true', help='跳过失败项单跑定性')
    args = parser.parse_args()

    global OUT_ROOT, RESUME_PATH, TIMINGS_PATH, GATE_RUN_ID
    requested_run = os.environ.get('APACHE_SHARD_RUN_ID', '').strip()
    OUT_ROOT, GATE_RUN_ID = resolve_output_dir(OUT_BASE, args.resume, requested_run)
    RESUME_PATH = os.path.join(OUT_ROOT, 'gate_result.json')
    TIMINGS_PATH = os.path.join(OUT_ROOT, 'timings.json')

    workers = max(1, min(6, args.workers))
    ports = allocate_ports(args.port, workers)
    os.makedirs(OUT_ROOT, exist_ok=True)
    wall0 = time.monotonic()

    print('===== SHARD GATE (workers=%d) =====' % workers)
    print('out dir  :', OUT_ROOT)
    print('ports    :', ports)
    print('resume   :', args.resume)
    print('started  :', time.strftime('%Y-%m-%d %H:%M:%S'))

    # ---- 1. 构建 + 静态检查 ----
    if not args.skip_static:
        statics = [
            (['node', 'build.mjs'], 'BUILD FAILED'),
            (['node', '--check', 'build.mjs'], 'BUILD SYNTAX CHECK FAILED'),
            (['node', '--check', os.path.join('dist', 'app-check.mjs')], 'APP SYNTAX CHECK FAILED'),
            (['node', 'tools/check_dom_ids.mjs'], 'DOM ID CONTRACT FAILED'),
            (['node', 'tools/check_topology_selftest.mjs'], 'TOPOLOGY CHECKER SELFTEST FAILED'),
        ]
        for cmd, failmsg in statics:
            r = subprocess.run(cmd, cwd=ROOT)
            if r.returncode != 0:
                print('FATAL:', failmsg)
                with open(RESUME_PATH, 'w', encoding='utf-8') as f:
                    json.dump({'status': 'ENV_FAIL', 'reason': failmsg, 'items': []}, f, ensure_ascii=False, indent=1)
                sys.exit(2)

    # ---- 2. 一次性清场 + 离线与单次解释器解析 ----
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'tests'))
    import pw_harness as H
    H.kill_stale_pw_chromium()
    kill_ports(ports)

    offline = False
    if subprocess.run(['uv', 'run', '--with', PLAYWRIGHT_PKG, '--with', 'pillow',
                       '--offline', 'python', '-c', 'pass'],
                      cwd=ROOT, capture_output=True).returncode == 0:
        os.environ['UV_OFFLINE'] = '1'
        offline = True
        print('uv offline cache OK -> tests run in offline mode')

    py_exe = resolve_runner(offline)
    if py_exe:
        print('fast runner resolved ->', py_exe)
    else:
        print('WARN: fast runner fallback -> uv run')

    # ---- 3. 测试清单筛选 + 续跑裁剪 + LPT 分片 ----
    all_tests = [(t['name'], bool(t.get('pillow'))) for t in
                 json.load(open(MANIFEST, encoding='utf-8'))['tests']]
    selected_set = None
    if args.only.strip():
        selected_set = [n.strip() for n in args.only.split(',') if n.strip()]
    elif args.smoke:
        selected_set = list(SMOKE_TESTS)

    if selected_set is not None:
        by_name = dict(all_tests)
        missing = [n for n in selected_set if n not in by_name]
        if missing:
            print('FATAL: unknown tests:', missing)
            sys.exit(2)
        tests = [(n, by_name[n]) for n in selected_set]
    else:
        tests = all_tests

    prior = {}
    if args.resume and os.path.exists(RESUME_PATH):
        try:
            d = json.load(open(RESUME_PATH, encoding='utf-8'))
            prior = {it['name']: it for it in d.get('items', []) if it.get('pass')}
            print('resume: 跳过上轮已 PASS %d 项' % len(prior))
        except Exception as e:
            print('WARN: resume 读取失败，全量重跑：', e)

    timings = {}
    if os.path.exists(TIMINGS_PATH):
        try:
            timings = json.load(open(TIMINGS_PATH, encoding='utf-8'))
        except Exception:
            timings = {}

    todo = [(n, p) for n, p in tests if n not in prior]
    shards = pack_shards(todo, min(workers, max(1, len(todo))), timings)
    for k, s in enumerate(shards):
        if s:
            print('worker %d (port %d): %d 项' % (k, ports[k], len(s)))

    # ---- 4. 启动独立进程内静态服务并清理日志文件 ----
    servers = []
    for k in range(len(shards)):
        log_p = os.path.join(OUT_ROOT, 'shard%d.txt' % k)
        if os.path.exists(log_p):
            os.remove(log_p)
        servers.append(start_dist_server(ports[k]))

    try:
        results = {}
        lock = threading.Lock()
        done_count = [len(prior)]
        total_count = len(tests)

        def persist():
            with lock:
                with open(RESUME_PATH, 'w', encoding='utf-8') as f:
                    json.dump({'status': 'PARTIAL', 'resumed': args.resume,
                               'workers': workers, 'items': list(results.values())},
                              f, ensure_ascii=False, indent=1)

        def worker(k, shard):
            port = ports[k]
            out_dir = os.path.join(OUT_ROOT, 'shard%d_out' % k)
            os.makedirs(out_dir, exist_ok=True)
            env = {
                'APACHE_TEST_PORT': str(port),
                'APACHE_TEST_OUT': out_dir,
                'APACHE_PW_RESULT': os.path.join(OUT_ROOT, 'shard%d_result.json' % k),
                'GATE_RUN_ID': GATE_RUN_ID,
                'PYTHONIOENCODING': 'utf-8',
            }
            log = os.path.join(OUT_ROOT, 'shard%d.txt' % k)
            for n, pil in shard:
                code, elapsed = run_logged(make_test_cmd(n, pil, py_exe), log, env)
                with lock:
                    results[n] = {
                        'name': n,
                        'exit': code,
                        'pass': code == 0,
                        'elapsed_s': round(elapsed, 2),
                        'worker': k,
                        'port': port,
                        'isolated_recheck': False,
                    }
                    timings[n] = round(elapsed, 2)
                    done_count[0] += 1
                    cur_done = done_count[0]
                    print('[w%d %d/%d] %-4s %-28s (%.1fs)' % (
                        k, cur_done, total_count, 'PASS' if code == 0 else 'FAIL', n, elapsed), flush=True)
                persist()

        threads = [threading.Thread(target=worker, args=(k, s)) for k, s in enumerate(shards) if s]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        # ---- 5. FAIL 单跑定性（串行、清场一次、端口0）----
        fails = [r['name'] for r in results.values() if not r['pass']]
        for n, it in prior.items():
            results.setdefault(n, it)
        if fails and not args.no_isolated:
            print('===== 分片失败项单跑定性 (%d 项) =====' % len(fails))
            H.kill_stale_pw_chromium()
            iso_log = os.path.join(OUT_ROOT, 'isolated.txt')
            if os.path.exists(iso_log):
                os.remove(iso_log)
            iso_out = os.path.join(OUT_ROOT, 'isolated_out')
            os.makedirs(iso_out, exist_ok=True)
            env = {
                'APACHE_TEST_PORT': str(ports[0]),
                'APACHE_TEST_OUT': iso_out,
                'APACHE_PW_RESULT': os.path.join(OUT_ROOT, 'isolated_result.json'),
                'GATE_RUN_ID': GATE_RUN_ID + '-isolated',
                'PYTHONIOENCODING': 'utf-8',
            }
            tmap = dict(tests)
            for n in fails:
                code, elapsed = run_logged(make_test_cmd(n, tmap[n], py_exe), iso_log, env)
                r = results[n]
                r['isolated_exit'] = code
                r['isolated_recheck'] = True
                r['isolated_elapsed_s'] = round(elapsed, 2)
                if code == 0:
                    r['isolated_pass'] = True
                persist()
                print('[iso] %-4s %-28s (%.1fs)' % ('PASS' if code == 0 else 'FAIL', n, elapsed), flush=True)

        # ---- 6. 汇总 + 加速比 + 落盘 ----
        items = [results[n] for n, _ in tests if n in results]
        npass = sum(1 for it in items if it['pass'])
        nfail = len(items) - npass
        unqual = [it['name'] for it in items if not it['pass'] and not it.get('isolated_pass')]
        wall_s = time.monotonic() - wall0
        sum_s = sum(float(it.get('elapsed_s', 0)) for it in items)
        speedup = (sum_s / wall_s) if wall_s > 0.1 else 1.0

        print('\n===== SHARD GATE SUMMARY =====')
        for it in items:
            if not it['pass'] or it.get('isolated_recheck'):
                tag = 'PASS' if it['pass'] else ('FAIL(单跑PASS定性)' if it.get('isolated_pass') else 'FAIL')
                print('%-28s %s (exit %d, %.1fs)' % (it['name'], tag, it['exit'], float(it.get('elapsed_s', 0))))
        print('TOTAL: %d/%d PASS（未定性失败 %d）' % (npass, len(items), len(unqual)))
        print('TIMING: wall=%.1fs, sum=%.1fs, speedup=%.2fx (workers=%d)' % (wall_s, sum_s, speedup, workers))
        print('finished :', time.strftime('%Y-%m-%d %H:%M:%S'))

        with open(TIMINGS_PATH, 'w', encoding='utf-8') as f:
            json.dump(timings, f, ensure_ascii=False, indent=1)
        with open(RESUME_PATH, 'w', encoding='utf-8') as f:
            json.dump({
                'status': 'PASS' if not nfail else ('PASS_WITH_WARNINGS' if not unqual else 'FAIL'),
                'resumed': args.resume,
                'workers': workers,
                'ports': ports,
                'wall_s': round(wall_s, 2),
                'sum_s': round(sum_s, 2),
                'speedup': round(speedup, 2),
                'certification_valid': False,
                'items': items,
            }, f, ensure_ascii=False, indent=1)
        sys.exit(0 if not unqual else 1)
    finally:
        for srv in servers:
            try:
                srv.shutdown()
                srv.server_close()
            except Exception:
                pass
        kill_ports(ports)


if __name__ == '__main__':
    main()
