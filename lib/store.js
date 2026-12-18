// Lưu trữ: Upstash Redis (REST). Khi chạy thử trên máy (MEMORY_DB=1) dùng bộ nhớ.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const mem = new Map();

function local([c, k, a, b, ...rest]) {
  const h = () => mem.get(k) || mem.set(k, new Map()).get(k);
  switch (c) {
    case 'GET': return mem.get(k) ?? null;
    case 'MGET': return [k, a, b, ...rest].filter(x => x !== undefined).map(x => mem.get(x) ?? null);
    case 'SET': mem.set(k, a); return 'OK';
    case 'DEL': [k, a, b, ...rest].forEach(x => mem.delete(x)); return 1;
    case 'HSET': h().set(a, b); return 1;
    case 'HSETNX': if (h().has(a)) return 0; h().set(a, b); return 1;
    case 'HGET': return h().get(a) ?? null;
    case 'HLEN': return h().size;
    case 'HDEL': return h().delete(a) ? 1 : 0;
    case 'HGETALL': return [...h()].flat();
    case 'HINCRBY': { const v = Number(h().get(a) || 0) + Number(b); h().set(a, String(v)); return v; }
    case 'INCR': { const v = Number(mem.get(k) || 0) + 1; mem.set(k, String(v)); return v; }
    case 'EXPIRE': return 1;
    default: throw new Error('Lệnh chưa hỗ trợ ' + c);
  }
}

export async function redis(...cmd) {
  cmd = cmd.map(String);
  if (process.env.MEMORY_DB === '1') return local(cmd);
  if (!URL_ || !TOKEN) throw new Error('Chưa kết nối cơ sở dữ liệu Upstash Redis trên Vercel.');
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
// Gửi nhiều lệnh trong một lần gọi: bớt các lượt đi về tới cơ sở dữ liệu
export async function pipe(cmds) {
  cmds = cmds.map(c => c.map(String));
  if (process.env.MEMORY_DB === '1') return cmds.map(local);
  if (!URL_ || !TOKEN) throw new Error('Chưa kết nối cơ sở dữ liệu Upstash Redis trên Vercel.');
  const r = await fetch(URL_ + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmds) });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(j.error || 'Lỗi cơ sở dữ liệu');
  return j.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
export const getH = async (k, f) => JSON.parse(await redis('HGET', k, f) || 'null');
export const setH = (k, f, v) => redis('HSET', k, f, JSON.stringify(v));
export async function allH(k) {
  const a = await redis('HGETALL', k) || [], o = {};
  for (let i = 0; i < a.length; i += 2) o[a[i]] = JSON.parse(a[i + 1]);
  return o;
}
