// Máy chấm giả lập giống Judge0, chạy trên chính máy này (chỉ dùng để kiểm thử, không đưa lên Vercel).
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const d64 = s => Buffer.from(s || '', 'base64').toString('utf8');
const e64 = s => Buffer.from(s || '', 'utf8').toString('base64');

function run(cmd, args, input, ms, cwd) {
  return new Promise(ok => {
    const t0 = Date.now(), p = spawn(cmd, args, { cwd }); let out = '', err = '', killed = false;
    const timer = setTimeout(() => { killed = true; p.kill('SIGKILL'); }, ms);
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', code => { clearTimeout(timer); ok({ out, err, code, killed, time: (Date.now() - t0) / 1000 }); });
    p.stdin.on('error', () => {}); p.stdin.end(input);
  });
}

async function execute(sub) {
  const dir = mkdtempSync(join(tmpdir(), 'mj-')), code = d64(sub.source_code), stdin = d64(sub.stdin), ms = (sub.cpu_time_limit || 2) * 1000;
  const mk = (status, r = {}, extra = {}) => ({ status: { id: status.id, description: status.d }, stdout: e64(r.out), stderr: e64(r.err), time: String(r.time ?? 0), memory: 1000, ...extra });
  if (sub.language_id === 71) {
    writeFileSync(join(dir, 'a.py'), code);
    const r = await run('python3', ['a.py'], stdin, ms, dir);
    if (r.killed) return mk({ id: 5, d: 'Time Limit Exceeded' }, r);
    return r.code ? mk({ id: 11, d: 'Runtime Error (NZEC)' }, r) : mk({ id: 3, d: 'Accepted' }, r);
  }
  writeFileSync(join(dir, 'a.cpp'), code);
  const c = spawnSync('g++', ['-O2', '-o', join(dir, 'a'), join(dir, 'a.cpp')], { encoding: 'utf8' });
  if (c.status) return mk({ id: 6, d: 'Compilation Error' }, {}, { compile_output: e64(c.stderr) });
  const r = await run(join(dir, 'a'), [], stdin, ms, dir);
  if (r.killed) return mk({ id: 5, d: 'Time Limit Exceeded' }, r);
  return r.code ? mk({ id: 11, d: 'Runtime Error (NZEC)' }, r) : mk({ id: 3, d: 'Accepted' }, r);
}

export function startMock({ flaky = 0, dead = false } = {}) {
  const jobs = new Map(); let hits = 0;
  const server = http.createServer(async (req, res) => {
    hits++;
    const u = new URL(req.url, 'http://x'); let raw = '';
    for await (const c of req) raw += c;
    if (dead || Math.random() < flaky) { res.writeHead(502); return res.end('Bad Gateway'); }
    const send = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'GET' && u.pathname === '/languages') return send([{ id: 54, name: 'C++ (GCC 9.2.0)' }, { id: 71, name: 'Python (3.8.1)' }, { id: 62, name: 'Java (OpenJDK 13.0.1)' }]);
    if (req.method === 'POST' && u.pathname === '/submissions') {
      const r = await execute(JSON.parse(raw)); return send({ token: randomUUID(), ...r });
    }
    if (req.method === 'POST' && u.pathname === '/submissions/batch') {
      const tokens = JSON.parse(raw).submissions.map(s => { const t = randomUUID(); jobs.set(t, execute(s)); return { token: t }; });
      return send(tokens, 201);
    }
    if (req.method === 'GET' && u.pathname === '/submissions/batch') {
      const list = [];
      for (const t of u.searchParams.get('tokens').split(',')) list.push({ token: t, ...(await jobs.get(t)) });
      return send({ submissions: list });
    }
    send({ error: 'not found' }, 404);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + server.address().port, close: () => server.close(), hits: () => hits })));
}
