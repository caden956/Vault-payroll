#!/usr/bin/env node
// Publishes reports to the Briefs app. No dependencies. Needs BRIEFS_CODE in the environment. See PUBLISH.md.
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { b64, keyFrom, open, seal, unb64 } from '../crypto.js';
import { bias } from '../render.js';

const BRANCH = 'briefs-data', KEEP = 90, REPO = join(dirname(fileURLToPath(import.meta.url)), '../..');
const [cmd, ...rest] = process.argv.slice(2), dry = rest.includes('--dry-run'), arg = rest.find(a => !a.startsWith('--'));
const code = process.env.BRIEFS_CODE;
if (!code) fail('BRIEFS_CODE is not set.');
const key = await keyFrom(code);
function fail(m) { console.error('Error: ' + m); process.exit(1); }
const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { fail(`cannot read ${f}: ${e.message}`); } };

/* Data branch: check out, change, push. If another run pushed first, start again from its version. */
async function change(message, fn) {
  try { return await attempt(message, fn); } catch (e) { fail(String(e.stderr || e.message).trim()); }
}
async function attempt(message, fn) {
  for (let n = 0; n < 5; n++) {
    const dir = mkdtempSync(join(tmpdir(), 'briefs-'));
    try {
      const has = git(REPO, 'ls-remote', 'origin', 'refs/heads/' + BRANCH);
      if (has) { git(REPO, 'fetch', '--depth=1', 'origin', BRANCH); git(REPO, 'worktree', 'add', '--detach', dir, 'FETCH_HEAD'); }
      else { git(REPO, 'worktree', 'add', '--detach', dir); git(dir, 'checkout', '--orphan', 'briefs-new-' + process.pid + n); git(dir, 'rm', '-rfq', '.'); }
      const load = async f => existsSync(join(dir, f)) ? open(key, readFileSync(join(dir, f), 'utf8')).catch(() => { throw new Error('BRIEFS_CODE does not match the data'); }) : null;
      const save = async (f, o) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), await seal(key, o)); };
      const out = await fn({ dir, load, save });
      git(dir, 'add', '-A');
      if (!git(dir, 'status', '--porcelain')) return out;
      git(dir, 'commit', '-qm', message);
      if (dry) { console.log('Dry run: nothing pushed. Commit ' + git(dir, 'rev-parse', 'HEAD')); return out; }
      try { git(dir, 'push', 'origin', 'HEAD:refs/heads/' + BRANCH); return out; }
      catch (e) { if (n === 4 || !/rejected|fetch first|non-fast-forward|cannot lock/.test(e.stderr || '')) throw new Error('push failed: ' + (e.stderr || e.message)); }
    } finally { try { git(REPO, 'worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); } try { git(REPO, 'branch', '-D', 'briefs-new-' + process.pid + n); } catch {} }
  }
}
const blank = () => ({ v: 1, updated: '', vapid: '', tasks: [], items: [] });

function syncTasks(x, tasks) {
  if (!tasks) return;
  if (!Array.isArray(tasks) || !tasks.every(t => t.id && t.name && typeof t.enabled === 'boolean')) throw new Error('each task needs id, name and enabled');
  const seen = new Set(tasks.map(t => t.id)), short = new Map(x.tasks.map(t => [t.id, t.short]));
  x.tasks = [
    ...tasks.map(({ id, name, short: s, schedule, enabled }) => ({ id, name, short: s || short.get(id) || name, schedule: schedule || '', enabled })),
    // A deleted task keeps its tab only while it still has reports.
    ...x.tasks.filter(t => !seen.has(t.id) && x.items.some(i => i.task === t.id)).map(t => ({ ...t, enabled: false, schedule: 'Deleted' }))
  ];
}

/* Web Push (RFC 8291 and 8292), sent with curl so it follows the machine's proxy settings. */
const hmac = (k, d) => createHmac('sha256', k).update(d).digest();
const hkdf = (salt, ikm, info, len) => hmac(hmac(salt, ikm), Buffer.concat([Buffer.from(info), Buffer.from([1])])).subarray(0, len);
function encrypt(sub, text) {
  const ua = Buffer.from(sub.keys.p256dh, 'base64url'), dh = createECDH('prime256v1'), pub = dh.generateKeys(), salt = randomBytes(16);
  const ikm = hkdf(Buffer.from(sub.keys.auth, 'base64url'), dh.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, pub]), 32);
  const c = createCipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const ct = Buffer.concat([c.update(text), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, 65]), pub, ct]);
}
function vapidHeader(endpoint, v) {
  const p = Buffer.from(v.public, 'base64url'), part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const k = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: v.private, x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') } });
  const body = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: v.contact });
  return `vapid t=${body}.${sign('sha256', Buffer.from(body), { key: k, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${v.public}`;
}
function push(cfg, msg) {
  if (!cfg?.subs?.length) { console.log('Notification: no phone linked yet, skipped.'); return []; }
  const gone = [];
  for (const s of cfg.subs) {
    const text = Buffer.from(JSON.stringify({ ...msg, title: msg.title.slice(0, 120), body: msg.body.slice(0, 600) }));
    try {
      const r = execFileSync('curl', ['-sS', '-m', '20', '-w', '\n%{http_code}', '-X', 'POST', s.endpoint, '-H', 'Authorization: ' + vapidHeader(s.endpoint, cfg.vapid), '-H', 'Content-Encoding: aes128gcm', '-H', 'Content-Type: application/octet-stream', '-H', 'TTL: 14400', '-H', 'Urgency: high', '--data-binary', '@-'], { input: encrypt(s, text), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
      const st = +r.split('\n').pop();
      console.log(st >= 200 && st < 300 ? 'Notification: accepted.' : `Notification FAILED: HTTP ${r.replace('\n', ' ')}`);
      if (st === 404 || st === 410) gone.push(s.endpoint);
    } catch (e) { console.log('Notification FAILED: ' + String(e.stderr || e.message).trim()); }
  }
  return gone;
}

if (cmd === 'publish') {
  const r = arg ? json(arg) : fail('usage: publish.mjs publish report.json');
  if (!r.task || !r.title || !r.headline || !r.tabs?.length) fail('report needs task, title, headline and tabs');
  const base = dirname(arg);
  const tabs = r.tabs.map(t => ({ name: t.name, md: t.md ?? readFileSync(join(base, t.file), 'utf8') }));
  if (tabs.some(t => !t.md.trim())) fail('a tab is empty');
  const at = new Date(r.at || Date.now()).toISOString(), id = at.replace(/\D/g, '').slice(0, 14) + '-' + randomBytes(3).toString('hex');
  const meta = { id, task: r.task, at, title: r.title, headline: r.headline, bias: !!bias(tabs[0].md) };
  const cfg = await change('Update reports', async ({ dir, load, save }) => {
    const x = await load('index.enc') || blank();
    syncTasks(x, r.tasks);
    if (!x.tasks.some(t => t.id === r.task)) throw new Error(`task ${r.task} is not in the task list; pass "tasks"`);
    x.items = [meta, ...x.items].sort((a, b) => a.at < b.at ? 1 : -1).slice(0, KEEP);
    x.updated = new Date().toISOString();
    await save(`items/${id}.enc`, { ...meta, tabs });
    for (const f of readdirSync(join(dir, 'items'))) if (!x.items.some(i => i.id + '.enc' === f)) rmSync(join(dir, 'items', f));
    await save('index.enc', x);
    return load('push.enc');
  });
  console.log(`Published ${id}.`);
  if (r.notify !== false && !dry) {
    const gone = push(cfg, { id, title: r.title, body: r.headline });
    if (gone.length) await change('Update devices', async ({ load, save }) => { const p = await load('push.enc'); p.subs = p.subs.filter(s => !gone.includes(s.endpoint)); await save('push.enc', p); });
  }
} else if (cmd === 'tasks') {
  const t = json(arg);
  await change('Update tasks', async ({ load, save }) => { const x = await load('index.enc') || blank(); syncTasks(x, t); x.updated = new Date().toISOString(); await save('index.enc', x); });
  console.log('Task list updated.');
} else if (cmd === 'init') {
  await change('Set up', async ({ load, save }) => {
    const x = await load('index.enc') || blank(); if (x.vapid) return;
    const d = createECDH('prime256v1'); d.generateKeys();
    x.vapid = d.getPublicKey('base64url'); x.updated = new Date().toISOString();
    await save('index.enc', x);
    await save('push.enc', { vapid: { public: x.vapid, private: d.getPrivateKey('base64url'), contact: 'https://caden956.github.io/Vault-payroll/briefs/' }, subs: [] });
  });
  console.log('Ready.');
} else if (cmd === 'link') {
  let s; try { s = await open(key, arg.replace(/^briefs-link:/, '')); } catch { fail('that link code does not match this app code'); }
  if (!/^https:\/\/[a-z0-9.-]+\.push\.apple\.com\//.test(s.endpoint) && !rest.includes('--any-host')) fail('not an Apple push address');
  const cfg = await change('Update devices', async ({ load, save }) => { const p = await load('push.enc'); p.subs = [...p.subs.filter(o => o.endpoint !== s.endpoint), s]; await save('push.enc', p); return p; });
  if (!dry) push({ ...cfg, subs: [s] }, { id: '', title: 'Briefs is linked', body: 'Reports will arrive here from now on.' });
} else if (cmd === 'list') {
  await change('', async ({ load }) => console.log(JSON.stringify(await load('index.enc'), null, 1)));
} else fail('commands: init, publish <report.json>, tasks <tasks.json>, link <code>, list');
