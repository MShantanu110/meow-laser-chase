// Meow Laser Chase - page script. The game itself lives in the round's .wasm file.
const MODE = window.MEOW_MODE || 'server';            // 'server' or 'static' (GitHub Pages test build)
const $ = id => document.getElementById(id);
const cv = $('room'), g = cv.getContext('2d');
const PX = 50, WM = 20, HM = 12;                       // 50 px per metre, 20 m x 12 m room
const X = x => x * PX, Y = y => (HM - y) * PX;
const FURN = ['SOFA', 'TABLE', 'BOOKSHELF', 'BED', 'ARMCHAIR', 'DESK', 'TV STAND', 'PIANO'];
const FCOL = ['#6b4a3a', '#7a5a3c', '#5a3e30', '#6e5560', '#7b4b45', '#5e4a3a', '#4a3f3a', '#3c3238'];

let S, E, info, timeOff = 0, hud = {}, keys = new Set(), paused = false;

// ---- draw callbacks imported by the wasm (module "c") ----
function cat(x, y, h, body, stun, leap) {
  g.save(); g.translate(X(x), Y(y)); g.rotate(-h);
  if (leap) { g.shadowColor = body; g.shadowBlur = 14; }
  g.fillStyle = body;
  g.beginPath(); g.ellipse(-2, 0, 15, 10, 0, 0, Math.PI * 2); g.fill();               // body
  g.beginPath(); g.arc(12, 0, 8, 0, Math.PI * 2); g.fill();                             // head
  g.beginPath(); g.moveTo(10, -6); g.lineTo(18, -11); g.lineTo(17, -3); g.fill();       // ears
  g.beginPath(); g.moveTo(10, 6); g.lineTo(18, 11); g.lineTo(17, 3); g.fill();
  g.strokeStyle = body; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-16, 0); g.quadraticCurveTo(-26, 8, -24, 14); g.stroke();      // tail
  g.fillStyle = '#1b1420'; g.beginPath(); g.arc(15, -3, 1.6, 0, 7); g.arc(15, 3, 1.6, 0, 7); g.fill();
  g.restore();
  if (stun) { g.fillStyle = '#ffd166'; g.font = '14px monospace'; g.fillText('*', X(x) - 4, Y(y) - 16); g.fillText('*', X(x) + 6, Y(y) - 12); }
}
const imports = { c: {
  f0(k, x0, y0, x1, y1) {
    g.fillStyle = FCOL[k % 8]; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(X(x0), Y(y1), (x1 - x0) * PX, (y1 - y0) * PX, 6); g.fill(); g.stroke();
    g.fillStyle = 'rgba(243,233,220,.45)'; g.font = '11px monospace'; g.textAlign = 'center';
    g.fillText(FURN[k % 8], X((x0 + x1) / 2), Y((y0 + y1) / 2) + 4); g.textAlign = 'left';
  },
  f1(k, x, y, r) {
    if (k === 0) {                                   // laser dot
      const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), 18);
      gr.addColorStop(0, 'rgba(255,45,85,1)'); gr.addColorStop(.3, 'rgba(255,45,85,.7)'); gr.addColorStop(1, 'rgba(255,45,85,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(X(x), Y(y), 18, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(X(x), Y(y), 2.5, 0, 7); g.fill();
    } else if (k === 1) {                            // catnip patch
      g.fillStyle = 'rgba(76,209,122,.16)'; g.strokeStyle = 'rgba(76,209,122,.45)'; g.setLineDash([4, 5]);
      g.beginPath(); g.arc(X(x), Y(y), r * PX, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    } else {                                         // dog
      g.fillStyle = r > 0.33 ? '#c9c4d6' : '#8e8a99';
      g.beginPath(); g.arc(X(x), Y(y), r * PX, 0, 7); g.fill();
      g.fillStyle = '#5d596a'; g.beginPath(); g.ellipse(X(x) - 9, Y(y) - 10, 5, 8, -.4, 0, 7); g.ellipse(X(x) + 9, Y(y) - 10, 5, 8, .4, 0, 7); g.fill();
      if (r > 0.33) { g.fillStyle = '#ff6b6b'; g.font = 'bold 12px monospace'; g.fillText('WOOF', X(x) - 15, Y(y) - 22); }
    }
  },
  f2(id, x, y, h, st) { cat(x, y, h, id === 0 ? '#ffffff' : ['#ff9f43', '#f7b267', '#e07a3f'][id - 1], st & 2, st & 1); },
  f3(t, c0, c1, c2, c3) { Object.assign(hud, { t, c0, c1, c2, c3 }); },
  f4(stam, nip, cd, flags) { Object.assign(hud, { stam, nip, cd, flags }); },
} };

function floor() {
  g.fillStyle = '#2b2230'; g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 1;
  for (let x = 0; x <= WM; x++) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), cv.height); g.stroke(); }
  for (let y = 0; y <= HM; y++) { g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(cv.width, Y(y)); g.stroke(); }
}
const pad = n => String(n).padStart(2, '0');
function render() {
  floor(); S.xf(E);
  $('s-me').textContent = pad(hud.c0);
  $('s-riv').textContent = [hud.c1, hud.c2, hud.c3].map(pad).join(' ');
  $('s-stam').textContent = Math.round(hud.stam) + '%';
  $('s-nip').textContent = hud.nip > 0.6 ? 'HIGH' : hud.nip > 0.05 ? 'MED' : 'LOW';
  const left = Math.max(0, 2400 - hud.t) / 20;
  $('s-time').textContent = `${Math.floor(left / 60)}:${pad(Math.floor(left % 60))}`;
  const ov = $('overlay');
  if (hud.flags & 2) { ov.hidden = false; ov.textContent = hud.flags & 4 ? 'YOU WIN  -  press R' : 'THE RIVALS WIN  -  press R'; }
  else if (paused) { ov.hidden = false; ov.textContent = 'CLICK TO PLAY'; }
  else ov.hidden = true;
}

function step() {
  if (!S || paused || S.xb(E)) return;
  const k = c => keys.has(c) ? 1 : 0;
  S.x8(E, k('KeyW') - k('KeyS'), k('KeyA') - k('KeyD'), k('ArrowLeft') - k('ArrowRight'), k('Space'));
  render();
}

addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyR') { S.x7(E, (Math.random() * 2 ** 31) | 0, 0); render(); }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); paused = true; render(); });
document.querySelector('.stage').addEventListener('click', () => { paused = false; render(); });   // the overlay sits on top of the canvas

async function loadRound() {
  info = await (await fetch('api/round', { cache: 'no-store' })).json();
  timeOff = info.server_time - Date.now() / 1000;
  const { instance } = await WebAssembly.instantiate(await (await fetch(info.artifact)).arrayBuffer(), imports);
  S = instance.exports;
  E = S.x5((Math.random() * 2 ** 31) | 0, 0);
  $('round').textContent = info.label;
  render();
}
function tickClock() {
  if (!info) return;
  if (!info.deadline) { $('clock').textContent = 'TEST'; return; }
  const left = Math.max(0, Math.round(info.deadline - (Date.now() / 1000 + timeOff)));
  $('clock').textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
  if (left === 0) { info = null; setTimeout(loadRound, 1500); }
}

// ---- upload ----
$('upload').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('result'), btn = e.submitter, file = $('file').files[0], token = $('token').value.trim();
  out.className = ''; out.textContent = '';
  if (!file) { out.textContent = 'choose a .bin file'; return; }
  btn.disabled = true; out.textContent = 'judging...';
  try {
    const body = await file.arrayBuffer();
    let r;
    if (MODE === 'static') r = await judgeInBrowser(body);
    else r = await (await fetch('api/judge', { method: 'POST', headers: { 'X-CTFd-Token': token, 'Content-Type': 'application/octet-stream' }, body })).json();
    if (r.error) { out.className = 'bad'; out.textContent = r.error; return; }
    out.textContent = `${r.wins} / ${r.games} wins`;
    if (!r.passed) { out.className = 'bad'; out.textContent += ' - not enough, the rivals keep the dot'; return; }
    out.className = 'ok';
    const flag = MODE === 'static' ? r.flag : (await (await fetch('api/flag', { headers: { 'X-CTFd-Token': token } })).json()).flag;
    out.textContent += `\n${flag}`;
  } catch (err) { out.className = 'bad'; out.textContent = 'upload failed'; }
  finally { btn.disabled = false; }
});
function judgeInBrowser(model) {
  return new Promise(async resolve => {
    const wasm = await (await fetch(info.artifact)).arrayBuffer();
    const w = new Worker('judge-browser.js', { type: 'module' });
    w.onmessage = m => { resolve(m.data); w.terminate(); };
    w.postMessage({ wasm, model, round: info.round_id, seeds: info.test_seeds, flag: window.MEOW_TEST_FLAG }, [wasm, model]);
  });
}

$('mode').textContent = MODE === 'static'
  ? 'TEST BUILD - the judge runs in your browser on 24 fixed test games.'
  : 'Rounds rotate; a model must carry the live round id.';
if (MODE === 'static') $('token').closest('label').hidden = true;   // no CTFd in the test build
paused = true;
loadRound().then(() => { setInterval(step, 50); setInterval(tickClock, 250); });
