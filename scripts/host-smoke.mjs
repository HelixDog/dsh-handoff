#!/usr/bin/env node
// Host compatibility smoke test for dsh-handoff (DSH 0.4.x install required).
//
// It creates a throwaway DSH_HOME + web profile from the shipped template, links THIS repo as the plugin,
// starts the isolated web instance on a free loopback port with a synthetic handoff library and a separate
// DATA_DIR, then exercises the plugin's own HTTP API: load/auth, read, save, 409, backups, restore, archive,
// restore-archive, index check/rebuild, search, history, long-poll sync, restart persistence.
//
// It never reads or writes the user's real handoff library / real DATA_DIR, never calls a model, and needs
// no API key. UI rendering, native dialogs, the folder picker, tool exposure and the model-driven /handoff
// loop are covered by the manual checklist in docs/DETAIL.md (the repository tests cover registration shapes).
//
// Usage:
//   DSH_NODE_EXECUTABLE=<DSH runtime exe or node> DSH_INSTALL_DIR=<.../@deepseek-ai/dsh> node scripts/host-smoke.mjs
// Options: --keep   keep the temporary directory (its path is printed)
//          --out <file>  write the JSON report to <file>
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const keep = argv.includes('--keep')
const outIdx = argv.indexOf('--out')
const outFile = outIdx >= 0 ? path.resolve(argv[outIdx + 1]) : null
const nodeExe = process.env.DSH_NODE_EXECUTABLE
const installDir = process.env.DSH_INSTALL_DIR
if (!nodeExe || !installDir) {
  console.error('Missing DSH_NODE_EXECUTABLE or DSH_INSTALL_DIR. Run this from a DSH session or set both variables.')
  process.exit(2)
}
const bin = path.join(installDir, 'lib', 'bin.js')
// Do not pre-check `bin` with plain fs.existsSync: under DSH Desktop the CLI lives inside app.asar,
// which only the Electron runtime (DSH_NODE_EXECUTABLE with ELECTRON_RUN_AS_NODE=1) can open.

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const norm = (p) => path.normalize(path.resolve(p)).toLowerCase()
const sha256 = (file) => {
  // tiny synchronous hash without node:crypto import bloat is not worth it; use crypto.
  return import('node:crypto').then(({ createHash }) => createHash('sha256').update(fs.readFileSync(file)).digest('hex'))
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-handoff-smoke-'))
const dshHome = path.join(tmp, 'dsh-home')
const dataDir = path.join(tmp, 'handoff-data')
const libDir = path.join(tmp, 'library')
const profileName = 'handoff-smoke'
const profileDir = path.join(dshHome, 'profiles', profileName)
fs.mkdirSync(path.join(profileDir, 'node_modules'), { recursive: true })
fs.mkdirSync(dataDir, { recursive: true })
fs.mkdirSync(libDir, { recursive: true })

const report = { ok: false, startedAt: new Date().toISOString(), pluginVersion: null, engines: null, dshVersion: null, steps: [], keptDir: keep ? tmp : null, tempRoot: tmp }
function step(name, ok, details) {
  const item = { name, ok: Boolean(ok) }
  if (details !== undefined) item.details = details
  report.steps.push(item)
  console.log((item.ok ? 'PASS ' : 'FAIL ') + name + (details === undefined ? '' : ' :: ' + JSON.stringify(details).slice(0, 500)))
  return item.ok
}
function finish(extra = {}) {
  Object.assign(report, extra)
  report.finishedAt = new Date().toISOString()
  report.ok = report.steps.length > 0 && report.steps.every((s) => s.ok)
  if (outFile) {
    fs.mkdirSync(path.dirname(outFile), { recursive: true })
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n')
    console.log('report: ' + outFile)
  }
  if (!keep) {
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch (error) { console.error('cleanup warning: ' + error.message) }
  } else {
    console.log('kept temp dir: ' + tmp)
  }
  console.log('RESULT ' + (report.ok ? 'PASS' : 'FAIL') + ' (' + report.steps.filter((s) => s.ok).length + '/' + report.steps.length + ' steps)')
  process.exit(report.ok ? 0 : 1)
}

// ---------- synthetic library ----------
const alphaBody = '# 测试话题甲\n\n这是冒烟测试的合成条目 alpha（alpha-token-001）。\n\n- 合成要点一。\n- 合成要点二。\n'
const betaBody = '# 测试话题乙\n\n这是冒烟测试的合成条目 beta（beta-token-002）。\n'
fs.writeFileSync(path.join(libDir, '_index.md'), [
  '# 交接单总目录', '', '> 最后更新：2026-12-31 12:00', '', '## 话题清单',
  '- `alpha.md` | 关键词：测试、甲 | 现状：内容涵盖：合成测试条目甲。 | 待办：无 | 2026-12-31 12:00',
  '- `beta.md` | 关键词：测试、乙 | 现状：内容涵盖：合成测试条目乙。 | 待办：无 | 2026-12-31 12:00', '',
].join('\n'), 'utf8')
fs.writeFileSync(path.join(libDir, 'alpha.md'), alphaBody, 'utf8')
fs.writeFileSync(path.join(libDir, 'beta.md'), betaBody, 'utf8')

// ---------- isolated profile from the shipped web template ----------
const baseEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: dshHome }
try {
  const init = spawnSync(nodeExe, [bin, profileName, '--from-default-profile', 'web', '--dump-config'], { env: baseEnv, cwd: tmp, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', timeout: 120000 })
  if (init.status !== 0 || !fs.existsSync(path.join(profileDir, 'package.json'))) {
    step('init-isolated-profile', false, { status: init.status, stderr: String(init.stderr || '').slice(-400) })
    finish()
  }
  step('init-isolated-profile', true)
  const versionRun = spawnSync(nodeExe, [bin, '--version'], { env: baseEnv, cwd: tmp, encoding: 'utf8', timeout: 30000 })
  if (versionRun.status === 0) report.dshVersion = String(versionRun.stdout || '').trim()
  const manifestFile = path.join(profileDir, 'package.json')
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  manifest.dependencies = { ...(manifest.dependencies || {}), 'dsh-handoff': 'link:' + repoDir.replaceAll('\\', '/') }
  manifest.dsh ||= {}
  manifest.dsh.profile ||= {}
  const bundles = (manifest.dsh.profile.bundles ||= [])
  if (!bundles.includes('dsh-handoff')) bundles.push('dsh-handoff')
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  // The template copy can replace the profile directory; make sure node_modules exists now.
  fs.mkdirSync(path.join(profileDir, 'node_modules'), { recursive: true })
  const linkPath = path.join(profileDir, 'node_modules', 'dsh-handoff')
  fs.symlinkSync(repoDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir')
  const pluginManifest = JSON.parse(fs.readFileSync(path.join(repoDir, 'package.json'), 'utf8'))
  report.pluginVersion = pluginManifest.version
  report.engines = pluginManifest.engines || null
  step('link-repo-into-isolated-profile', true, { pluginVersion: report.pluginVersion, engines: report.engines })

  const freePort = () => new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)) })
  })

  const children = new Set()
  async function startInstance(tag) {
    const port = await freePort()
    const child = spawn(nodeExe, [bin, profileName, '--port', String(port), '--no-open'], {
      env: { ...baseEnv, DSH_HANDOFF_DATA_DIR: dataDir, DSH_HANDOFF_LIBRARY: libDir, DSH_PERMISSION_MODE: 'read-only' },
      cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    })
    children.add(child)
    child.on('exit', () => children.delete(child))
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => { stdout += String(d) })
    child.stderr.on('data', (d) => { stderr += String(d) })
    const started = Date.now()
    let entry = null
    while (Date.now() - started < 90000) {
      const m = stdout.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/)
      if (m) { entry = m[1]; break }
      if (child.exitCode !== null) break
      await sleep(250)
    }
    if (!entry) {
      try { child.kill() } catch {}
      step('start-isolated-instance-' + tag, false, { port, exitCode: child.exitCode, stderr: stderr.slice(-600) })
      return null
    }
    const origin = new URL(entry).origin
    // Wait until the listener answers. A bare GET / without the token gives 401 when authentication is active.
    let reachable = false
    for (let i = 0; i < 40 && Date.now() - started < 100000; i++) {
      try { const r = await fetch(origin + '/', { redirect: 'manual' }); if (r.status > 0) { reachable = true; break } } catch {}
      await sleep(300)
    }
    const loaded = reachable && !/skipping profile bundle "dsh-handoff"|Plugin dsh-handoff@[^\n]*is incompatible/i.test(stderr)
    const okStart = step('start-isolated-instance-' + tag, loaded, { port, reachable, stderrMentionsHandoffRefusal: /dsh-handoff/i.test(stderr) && /incompatib|skipping/i.test(stderr), stderrTail: stderr.slice(-300) })
    if (!okStart) { try { child.kill() } catch {}; return null }
    // Sign in with the one-time entry URL from this isolated instance's own stdout; keep only the cookie.
    const login = await fetch(entry, { redirect: 'manual' })
    let setCookies = login.headers.getSetCookie ? login.headers.getSetCookie() : []
    if (setCookies.length === 0) {
      const loc = login.headers.get('location')
      if (loc) { const r2 = await fetch(new URL(loc, origin), { redirect: 'manual' }); setCookies = r2.headers.getSetCookie ? r2.headers.getSetCookie() : [] }
    }
    const cookie = setCookies.map((c) => c.split(';')[0]).join('; ')
    step('login-isolated-session-' + tag, cookie.length > 0, { loginStatus: login.status, cookieCount: setCookies.length })
    if (!cookie) { try { child.kill() } catch {}; return null }
    return { child, port, origin, cookie, getLogs: () => ({ stdout, stderr }) }
  }

  function stopInstance(inst) {
    if (!inst) return
    try { inst.child.kill() } catch {}
  }

  async function api(inst, method, pathname, payload, headers = {}) {
    const h = { Accept: 'application/json' }
    if (inst.cookie && headers.cookie !== null) h.Cookie = inst.cookie
    if (payload !== undefined) h['Content-Type'] = 'application/json'
    for (const [k, v] of Object.entries(headers)) if (k !== 'cookie') h[k] = v
    const res = await fetch(inst.origin + pathname, { method, headers: h, body: payload === undefined ? undefined : JSON.stringify(payload), redirect: 'manual', signal: AbortSignal.timeout(45000) })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, json, text }
  }

  const inst = await startInstance('first')
  if (!inst) finish()

  // ---- auth & cross-origin ----
  const hNoAuth = await api(inst, 'GET', '/handoff/api/health', undefined, { cookie: null })
  step('health-unauthenticated-401', hNoAuth.status === 401, { status: hNoAuth.status })
  const hAuth = await api(inst, 'GET', '/handoff/api/health')
  step('health-authenticated-200', hAuth.status === 200 && hAuth.json?.ok === true, { status: hAuth.status })
  const xorig = await api(inst, 'GET', '/handoff/api/item?id=alpha.md', undefined, { Origin: 'http://evil.example' })
  step('foreign-origin-refused-403', xorig.status === 403, { status: xorig.status })
  const sameOrigin = await api(inst, 'GET', '/handoff/api/item?id=alpha.md', undefined, { Origin: inst.origin })
  step('same-origin-allowed-200', sameOrigin.status === 200, { status: sameOrigin.status })

  // ---- read ----
  const ov0 = await api(inst, 'GET', '/handoff/api/overview')
  const ids0 = (ov0.json?.items || []).map((i) => i.id).sort()
  step('overview-synthetic-library', ov0.status === 200 && ov0.json?.mode === 'library' && JSON.stringify(ids0) === JSON.stringify(['alpha.md', 'beta.md']) && norm(ov0.json?.library?.directory || '') === norm(libDir), { ids: ids0 })

  const item0 = (await api(inst, 'GET', '/handoff/api/item?id=alpha.md')).json?.item || {}
  const oldRev = item0.revision
  step('read-full-item', item0.title === '测试话题甲' && String(item0.content || '').includes('alpha-token-001') && typeof oldRev === 'string' && oldRev.length > 0, { revisionPrefix: String(oldRev).slice(0, 12) })

  // ---- save / 409 ----
  const newContent = String(item0.content) + '\n- 冒烟保存增量 saved-marker-001\n'
  const newTitle = '测试话题甲（冒烟已保存）'
  const newSummary = '内容涵盖：合成测试条目甲、冒烟保存。'
  const payload = { id: 'alpha.md', title: newTitle, summary: newSummary, content: newContent, keywords: ['测试', '甲', 'M1'], expectedRevision: oldRev }
  const saved = await api(inst, 'POST', '/handoff/api/save', payload)
  const item1 = (await api(inst, 'GET', '/handoff/api/item?id=alpha.md')).json?.item || {}
  const alphaDisk = fs.readFileSync(path.join(libDir, 'alpha.md'), 'utf8')
  const indexDisk = fs.readFileSync(path.join(libDir, '_index.md'), 'utf8')
  step('save-updates-body-index-state', saved.status === 200 && saved.json?.ok === true && item1.revision !== oldRev && item1.title === newTitle && item1.updatedVia === 'panel'
    && String(item1.content).includes('saved-marker-001') && alphaDisk.startsWith('# ' + newTitle) && indexDisk.includes(newSummary) && indexDisk.includes('测试、甲、M1'), { newRevisionPrefix: String(item1.revision).slice(0, 12) })
  const alphaHash = await sha256(path.join(libDir, 'alpha.md'))
  const stale = await api(inst, 'POST', '/handoff/api/save', payload)
  step('stale-revision-409-no-write', stale.status === 409 && (await sha256(path.join(libDir, 'alpha.md'))) === alphaHash, { status: stale.status })

  // ---- backups / diff / restore ----
  const b1 = await api(inst, 'GET', '/handoff/api/backups?id=alpha.md')
  const backups1 = b1.json?.backups || []
  const backupName = backups1[0]?.name
  step('save-created-pre-save-backup', b1.status === 200 && backups1.length >= 1 && backups1[0]?.reason === 'before-save' && typeof backupName === 'string', { count: backups1.length })
  let previewOk = false
  if (backupName) {
    const bk = await api(inst, 'GET', '/handoff/api/backup?id=alpha.md&name=' + encodeURIComponent(backupName))
    const body = bk.json?.backup?.body || ''
    previewOk = bk.status === 200 && body.includes('alpha-token-001') && !body.includes('saved-marker-001')
    step('backup-preview-has-previous-version', previewOk)
    const diff = await api(inst, 'GET', '/handoff/api/backup-diff?id=alpha.md&name=' + encodeURIComponent(backupName))
    step('backup-diff-available', diff.status === 200 && diff.json?.ok === true)
  } else step('backup-preview-has-previous-version', false)
  if (backupName) {
    const restored = await api(inst, 'POST', '/handoff/api/restore', { id: 'alpha.md', backup: backupName, expectedRevision: item1.revision })
    const item2 = (await api(inst, 'GET', '/handoff/api/item?id=alpha.md')).json?.item || {}
    const b2 = (await api(inst, 'GET', '/handoff/api/backups?id=alpha.md')).json?.backups || []
    step('restore-backup', restored.status === 200 && restored.json?.ok === true && !String(item2.content).includes('saved-marker-001') && String(item2.content).includes('alpha-token-001') && item2.title === '测试话题甲', { restoredRevisionPrefix: String(item2.revision).slice(0, 12) })
    step('restore-created-before-restore-backup', b2.length >= 1 && b2.length <= 3 && b2[0]?.reason === 'before-restore', { reasons: b2.map((x) => x.reason) })
  }

  // ---- archive / restore archive ----
  const beta0 = (await api(inst, 'GET', '/handoff/api/item?id=beta.md')).json?.item || {}
  const betaHash = await sha256(path.join(libDir, 'beta.md'))
  const archived = await api(inst, 'POST', '/handoff/api/archive', { id: 'beta.md', expectedRevision: beta0.revision })
  const ov1 = (await api(inst, 'GET', '/handoff/api/overview')).json || {}
  step('archive-moves-index-row-keeps-body', archived.status === 200 && archived.json?.ok === true
    && JSON.stringify((ov1.items || []).map((i) => i.id)) === JSON.stringify(['alpha.md'])
    && (ov1.archivedItems || []).some((i) => i.id === 'beta.md')
    && fs.existsSync(path.join(libDir, 'beta.md')) && (await sha256(path.join(libDir, 'beta.md'))) === betaHash
    && !fs.readFileSync(path.join(libDir, '_index.md'), 'utf8').includes('beta.md'))
  const unarchived = await api(inst, 'POST', '/handoff/api/restore-archive', { id: 'beta.md' })
  const ov2 = (await api(inst, 'GET', '/handoff/api/overview')).json || {}
  step('restore-archive', unarchived.status === 200 && unarchived.json?.ok === true
    && JSON.stringify((ov2.items || []).map((i) => i.id).sort()) === JSON.stringify(['alpha.md', 'beta.md'])
    && (await sha256(path.join(libDir, 'beta.md'))) === betaHash
    && fs.readFileSync(path.join(libDir, '_index.md'), 'utf8').includes('beta.md'))

  // ---- index check / rebuild ----
  const chk1 = (await api(inst, 'GET', '/handoff/api/index/check')).json || {}
  step('index-check-healthy', chk1.ok === true && chk1.healthy === true)
  const rb1 = (await api(inst, 'POST', '/handoff/api/index/rebuild', {})).json || {}
  step('index-rebuild-healthy-noop', rb1.ok === true && rb1.changed === false, { changed: rb1.changed })
  fs.appendFileSync(path.join(libDir, '_index.md'), '- `ghost.md` | 关键词：坏 | 现状：内容涵盖：不存在的条目。 | 待办：无 | 2026-12-31 12:00\n', 'utf8')
  const chk2 = await api(inst, 'GET', '/handoff/api/index/check')
  step('index-check-detects-ghost-row', chk2.status === 200 && JSON.stringify(chk2.json).includes('ghost.md'))
  const rb2 = (await api(inst, 'POST', '/handoff/api/index/rebuild', {})).json || {}
  const idxFixed = fs.readFileSync(path.join(libDir, '_index.md'), 'utf8')
  const chk3 = (await api(inst, 'GET', '/handoff/api/index/check')).json || {}
  const indexBackupDir = path.join(dataDir, 'library-index-backups')
  step('index-rebuild-fixes-and-backs-up', rb2.ok === true && rb2.changed === true && !idxFixed.includes('ghost.md') && idxFixed.includes('alpha.md') && idxFixed.includes('beta.md') && chk3.ok === true && chk3.healthy === true
    && fs.existsSync(indexBackupDir) && fs.readdirSync(indexBackupDir).length >= 1, { removed: rb2.removed })

  // ---- search / history ----
  const s1 = (await api(inst, 'GET', '/handoff/api/search?q=alpha-token-001')).json || {}
  step('search-finds-alpha', s1.ok === true && (s1.total || (s1.hits || []).length) >= 1, { total: s1.total })
  const s0 = (await api(inst, 'GET', '/handoff/api/search?q=zzz-no-such-token-smoke')).json || {}
  step('search-miss-empty', s0.ok === true && (s0.total || (s0.hits || []).length) === 0)
  const hist = (await api(inst, 'GET', '/handoff/api/history?limit=50')).json || {}
  step('history-has-events', hist.ok === true && Array.isArray(hist.events) && hist.events.length > 0, { count: hist.events?.length })

  // ---- watch / external edit sync ----
  const w0 = (await api(inst, 'GET', '/handoff/api/watch')).json || {}
  const pending = api(inst, 'GET', '/handoff/api/watch?since=' + w0.version)
  await sleep(1200)
  fs.appendFileSync(path.join(libDir, 'alpha.md'), '\nsmoke external edit marker\n', 'utf8')
  const w1 = (await pending).json || {}
  step('watch-detects-external-edit', w0.ok === true && w1.ok === true && w1.changed === true && w1.version > w0.version, { from: w0.version, to: w1.version })

  // ---- restart persistence ----
  const alphaHashBeforeRestart = await sha256(path.join(libDir, 'alpha.md'))
  const itemBeforeRestart = (await api(inst, 'GET', '/handoff/api/item?id=alpha.md')).json?.item || {}
  stopInstance(inst)
  await sleep(1200)
  const inst2 = await startInstance('restart')
  if (inst2) {
    const uh2 = await api(inst2, 'GET', '/handoff/api/health', undefined, { cookie: null })
    const ha2 = await api(inst2, 'GET', '/handoff/api/health')
    const ovr = (await api(inst2, 'GET', '/handoff/api/overview')).json || {}
    const itemAfterRestart = (await api(inst2, 'GET', '/handoff/api/item?id=alpha.md')).json?.item || {}
    step('restart-health-401-200', uh2.status === 401 && ha2.status === 200 && ha2.json?.ok === true, { unauth: uh2.status, auth: ha2.status })
    step('restart-persists-state', JSON.stringify((ovr.items || []).map((i) => i.id).sort()) === JSON.stringify(['alpha.md', 'beta.md'])
      && (await sha256(path.join(libDir, 'alpha.md'))) === alphaHashBeforeRestart && itemAfterRestart.revision === itemBeforeRestart.revision, { revisionPrefix: String(itemAfterRestart.revision).slice(0, 12) })
    stopInstance(inst2)
  } else {
    step('restart-health-401-200', false)
    step('restart-persists-state', false)
  }
  for (const child of children) { try { child.kill() } catch {} }
  finish()
} catch (error) {
  step('host-smoke-unexpected-error', false, { message: String(error?.stack || error).slice(0, 900) })
  finish()
}
