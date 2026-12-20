// In-browser judge for the static test build (same rules as the server judge, public seeds).
const IN = 112, H = 96, A = 4, OBS = 28, NP = IN * H + H + H * H + H + H * A + A, SIZE = 32 + NP * 4;
function fnv(bytes) { let h = 0xcbf29ce484222325n; for (const x of bytes) { h ^= BigInt(x); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; } return h; }
function parse(buf, round) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  if (u8.length !== SIZE) return { error: 'bad size' };
  if (new TextDecoder('latin1').decode(u8.subarray(0, 8)) !== 'MEOWPOL!') return { error: 'bad magic' };
  if (dv.getUint32(8, true) !== 1) return { error: 'bad version' };
  if (dv.getUint32(16, true) !== NP || dv.getUint32(20, true) !== 0) return { error: 'bad header' };
  if (dv.getUint32(12, true) !== round) return { error: 'round mismatch' };
  const all = new Uint8Array(24 + NP * 4); all.set(u8.subarray(0, 24)); all.set(u8.subarray(32), 24);
  if (fnv(all) !== dv.getBigUint64(24, true)) return { error: 'bad checksum' };
  const W = new Float32Array(NP);
  for (let i = 0; i < NP; i++) { const v = dv.getFloat32(32 + 4 * i, true); if (!Number.isFinite(v) || Math.abs(v) > 32) return { error: 'bad weights' }; W[i] = v; }
  return { W };
}
onmessage = async ({ data }) => {
  const m = parse(data.model, data.round);
  if (m.error) return postMessage({ passed: false, error: m.error });
  const W = m.W, h1 = new Float64Array(H), h2 = new Float64Array(H), z = new Float64Array(A), o2 = IN * H + H, o3 = o2 + H * H + H;
  const act = x => {
    for (let r = 0; r < H; r++) { let s = W[IN * H + r]; for (let c = 0; c < IN; c++) s += W[r * IN + c] * x[c]; h1[r] = Math.tanh(s); }
    for (let r = 0; r < H; r++) { let s = W[o2 + H * H + r]; for (let c = 0; c < H; c++) s += W[o2 + r * H + c] * h1[c]; h2[r] = Math.tanh(s); }
    for (let r = 0; r < A; r++) { let s = W[o3 + A * H + r]; for (let c = 0; c < H; c++) s += W[o3 + r * H + c] * h2[c]; z[r] = s; }
    return [Math.tanh(z[0]), Math.tanh(z[1]), Math.tanh(z[2]), 1 / (1 + Math.exp(-z[3]))];
  };
  const noop = () => {};
  const { instance } = await WebAssembly.instantiate(data.wasm, { c: { f0: noop, f1: noop, f2: noop, f3: noop, f4: noop } });
  const S = instance.exports, E = S.x5(1, 0), hist = new Float32Array(IN);
  let wins = 0;
  for (const seed of data.seeds) {
    S.x7(E, seed, 0);
    const o0 = new Float32Array(S.memory.buffer, S.x9(E), OBS);
    for (let r = 0; r < 4; r++) hist.set(o0, r * OBS);
    while (!S.xb(E)) {
      const a = act(hist); S.x8(E, a[0], a[1], a[2], a[3]);
      hist.copyWithin(0, OBS); hist.set(new Float32Array(S.memory.buffer, S.x9(E), OBS), IN - OBS);
    }
    wins += S.xd(E);
  }
  const passed = wins >= 18;
  postMessage({ passed, wins, games: data.seeds.length, flag: passed ? data.flag : undefined });
};
