import { promises as fs, readFileSync, statSync, watch as fsWatch } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'

/**
 * dsh-handoff — early public preview.
 *
 * This version only proves the integration skeleton:
 *  - a native left-navigation entry and main panel;
 *  - a `/handoff` command that asks the current agent to update an isolated demo item;
 *  - `handoff_read` / `handoff_save` tools with optimistic revision and one previous-version backup.
 *
 * It does NOT read or modify a user's real handoff files yet.
 * All runtime data lives in a per-user data directory, outside any DSH workspace and outside this repo.
 */

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const DATA_DIR = process.env.DSH_HANDOFF_DATA_DIR || path.join(DSH_HOME, 'handoff')
const LOG_FILE = path.join(DATA_DIR, 'logs', 'host-events.jsonl')
const TEST_DIR = path.join(DATA_DIR, 'test-store')
const TEST_ITEM_DIR = path.join(TEST_DIR, 'items')
const TEST_BACKUP_DIR = path.join(TEST_DIR, 'backups')
const TEST_ITEM_ID = 'probe-0001'
const TEST_ITEM_FILE = path.join(TEST_ITEM_DIR, TEST_ITEM_ID + '.json')
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json')
const DEFAULT_LIBRARY_DIR = path.join(DATA_DIR, 'library')
const LIBRARY_STATE_FILE = path.join(DATA_DIR, 'library-state.json')
const LIBRARY_BACKUP_DIR = path.join(DATA_DIR, 'library-backups')
const LIBRARY_BINDINGS_FILE = path.join(DATA_DIR, 'library-bindings.json')
const LIBRARY_ARCHIVE_FILE = path.join(DATA_DIR, 'library-archive.json')
const LIBRARY_INDEX_BACKUP_DIR = path.join(DATA_DIR, 'library-index-backups')
const LIBRARY_SETTINGS_BACKUP_DIR = path.join(DATA_DIR, 'library-settings-backups')
const MAX_LIBRARY_BACKUPS = 3
const MAX_INDEX_BACKUPS = 10
const MAX_SETTINGS_BACKUPS = 5
const ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000
const MAX_LOG_BYTES = 2 * 1024 * 1024

export const inject = ['tools', 'commands', 'systemPrompt']

let activeContext = null

function stamp() {
  return new Date().toISOString().replace(/[-:.TZ]/g, '')
}

function errorInfo(error) {
  return {
    name: error?.name ?? 'Error',
    message: String(error?.message ?? error),
    code: error?.code ?? null,
  }
}

let logWriteQueue = Promise.resolve()

async function rotateLogIfNeeded(maxBytes = MAX_LOG_BYTES) {
  let stats
  try {
    stats = await fs.stat(LOG_FILE)
  } catch {
    return false
  }
  if (stats.size < maxBytes) return false
  const rotated = LOG_FILE + '.1'
  await fs.rm(rotated, { force: true })
  await fs.rename(LOG_FILE, rotated)
  return true
}

async function appendLog(entry) {
  const line = JSON.stringify(entry) + '\n'
  const run = async () => {
    try {
      await fs.mkdir(path.dirname(LOG_FILE), { recursive: true })
      await rotateLogIfNeeded()
      await fs.appendFile(LOG_FILE, line, 'utf8')
    } catch (error) {
      process.stderr.write('[dsh-handoff] log failure: ' + String(error) + '\n')
    }
  }
  const next = logWriteQueue.then(run, run)
  logWriteQueue = next.catch(() => {})
  await next
}

function seedItem() {
  return {
    id: TEST_ITEM_ID,
    seq: 1,
    title: '演示交接单',
    summary: '尚未由 /handoff 更新；这是隔离测试数据，不是真实交接单。',
    revision: 0,
    body: [
      '# 演示交接单',
      '',
      '这是 dsh-handoff 早期预览的隔离测试条目，不是真实交接单。',
      '',
      '- 当前状态：等待在对话中输入 /handoff。',
      '- 测试规则：只允许本插件的 handoff_read / handoff_save 操作它。',
      '- 真实交接单数据尚未接入本预览版。',
      '',
    ].join('\n'),
    updatedAt: new Date().toISOString(),
    updatedVia: 'seed',
    status: 'active',
    archivedAt: null,
    reactivatedAt: null,
  }
}

async function ensureItem() {
  await fs.mkdir(TEST_ITEM_DIR, { recursive: true })
  try {
    await fs.access(TEST_ITEM_FILE)
  } catch {
    await fs.writeFile(TEST_ITEM_FILE, JSON.stringify(seedItem(), null, 2) + '\n', 'utf8')
  }
}

async function readItem(id) {
  if (id !== TEST_ITEM_ID) throw new Error(`未知的演示条目：${id}`)
  await ensureItem()
  return JSON.parse(await fs.readFile(TEST_ITEM_FILE, 'utf8'))
}

async function saveItem(args, exec) {
  const current = await readItem(args.id)
  if (args.expectedRevision !== current.revision) {
    throw new Error(`REVISION_MISMATCH: 当前是 ${current.revision}，请求写入基于 ${args.expectedRevision}`)
  }
  if (!args.title.trim() || !args.summary.trim() || !args.body.trim()) {
    throw new Error('title、summary、body 都不能为空')
  }
  await fs.mkdir(TEST_BACKUP_DIR, { recursive: true })
  const backupName = `${stamp()}-rev${current.revision}.json`
  const backupFile = path.join(TEST_BACKUP_DIR, backupName)
  await fs.writeFile(backupFile, JSON.stringify(current, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })

  const next = {
    ...current,
    title: args.title.trim(),
    summary: args.summary.trim(),
    body: args.body,
    revision: current.revision + 1,
    updatedAt: new Date().toISOString(),
    updatedVia: 'handoff',
    lastSessionId: exec?.agent?.id ?? current.lastSessionId ?? null,
  }
  const tempFile = TEST_ITEM_FILE + '.tmp-' + process.pid + '-' + stamp()
  await fs.writeFile(tempFile, JSON.stringify(next, null, 2) + '\n', 'utf8')
  await fs.rename(tempFile, TEST_ITEM_FILE)

  const result = {
    ok: true,
    id: next.id,
    revision: next.revision,
    updatedAt: next.updatedAt,
    title: next.title,
    summary: next.summary,
    backup: backupName,
  }
  await appendLog({
    type: 'demo-save',
    at: new Date().toISOString(),
    ...result,
    fromRevision: current.revision,
    sessionId: exec?.agent?.id ?? null,
  })
  return result
}

async function readLibraryDirConfig() {
  const fromEnvironment = process.env.DSH_HANDOFF_LIBRARY
  if (typeof fromEnvironment === 'string' && fromEnvironment.trim()) {
    return { libraryDir: path.resolve(fromEnvironment.trim()), source: 'environment', envOverride: true }
  }
  try {
    const settings = JSON.parse((await fs.readFile(SETTINGS_FILE, 'utf8')).replace(/^\uFEFF/, ''))
    if (typeof settings?.libraryDir === 'string' && settings.libraryDir.trim()) {
      const raw = settings.libraryDir.trim()
      return {
        libraryDir: path.isAbsolute(raw) ? raw : path.resolve(DATA_DIR, raw),
        source: 'settings',
        envOverride: false,
      }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      await appendLog({
        type: 'library-settings-read-error',
        at: new Date().toISOString(),
        error: errorInfo(error),
      })
    }
  }
  return { libraryDir: DEFAULT_LIBRARY_DIR, source: 'default', envOverride: false }
}

async function getLibraryDir() {
  return (await readLibraryDirConfig()).libraryDir
}

// The system-prompt section is evaluated synchronously at step assembly, so the
// reading guide resolves the same configuration with synchronous reads.
function readLibraryDirForPrompt() {
  const fromEnvironment = process.env.DSH_HANDOFF_LIBRARY
  if (typeof fromEnvironment === 'string' && fromEnvironment.trim()) {
    return path.resolve(fromEnvironment.trim())
  }
  try {
    const settings = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8').replace(/^\uFEFF/, ''))
    if (typeof settings?.libraryDir === 'string' && settings.libraryDir.trim()) {
      const raw = settings.libraryDir.trim()
      return path.isAbsolute(raw) ? raw : path.resolve(DATA_DIR, raw)
    }
  } catch {
    // An unreadable or absent settings file means there is no configured library.
  }
  return DEFAULT_LIBRARY_DIR
}

function buildLibraryReadingPrompt(libraryDir) {
  if (!libraryDir) return ''
  const indexFile = path.join(libraryDir, '_index.md')
  try {
    if (!statSync(indexFile).isFile()) return ''
  } catch {
    return ''
  }
  return [
    '## 交接单：开头按需阅读（dsh-handoff 插件）',
    `- 用户的第一句话提到已有长期话题，或说「继续」「上次」「交接单」时：先用 read 工具读总目录 \`${indexFile}\`，再按目录只读对应的话题文件，其它话题不读；对不上号就先问用户是哪个话题。`,
    '- 明显是新问题或随口闲聊就不读，不确定是不是旧话题时先读目录确认。',
  ].join('\n')
}

function libraryReadingPromptText() {
  return buildLibraryReadingPrompt(readLibraryDirForPrompt())
}

async function getLibraryConfig() {
  const current = await readLibraryDirConfig()
  let exists = false
  let hasIndex = false
  let activeCount = 0
  let error = null
  try {
    const stat = await fs.stat(current.libraryDir)
    exists = stat.isDirectory()
    if (exists) {
      const index = await readLibraryIndex(current.libraryDir)
      if (index) {
        hasIndex = true
        activeCount = index.entries.length
      }
    }
  } catch (cause) {
    error = cause?.code === 'ENOENT' ? '当前目录不存在' : errorInfo(cause)
  }
  return {
    libraryDir: current.libraryDir,
    source: current.source,
    envOverride: current.envOverride,
    exists,
    hasIndex,
    activeCount,
    error,
    defaultLibraryDir: DEFAULT_LIBRARY_DIR,
    settingsFile: SETTINGS_FILE,
  }
}

async function pruneSettingsBackups() {
  let names
  try {
    names = await fs.readdir(LIBRARY_SETTINGS_BACKUP_DIR)
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }
  const backups = names.filter((name) => name.endsWith('-settings.json')).sort()
  for (const name of backups.slice(0, Math.max(0, backups.length - MAX_SETTINGS_BACKUPS))) {
    await fs.rm(path.join(LIBRARY_SETTINGS_BACKUP_DIR, name), { force: true }).catch(() => {})
  }
}

async function saveLibraryConfig(libraryDir) {
  if (process.env.DSH_HANDOFF_LIBRARY && process.env.DSH_HANDOFF_LIBRARY.trim()) {
    throw Object.assign(
      new Error('当前设置了 DSH_HANDOFF_LIBRARY 环境变量，它会覆盖面板配置；请先移除该环境变量再改'),
      { statusCode: 409 },
    )
  }
  let raw = String(libraryDir ?? '').trim()
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim()
  }
  if (!raw) throw Object.assign(new Error('请填写交接单目录的完整路径'), { statusCode: 400 })
  if (!path.isAbsolute(raw)) {
    throw Object.assign(new Error('请填写完整路径，例如 D:/workzone/交接单 或 /Users/you/交接单'), { statusCode: 400 })
  }
  const resolved = path.resolve(raw)
  let stat
  try {
    stat = await fs.stat(resolved)
  } catch (error) {
    if (error?.code === 'ENOENT') throw Object.assign(new Error(`目录不存在：${resolved}`), { statusCode: 400 })
    throw error
  }
  if (!stat.isDirectory()) throw Object.assign(new Error(`这不是一个文件夹：${resolved}`), { statusCode: 400 })
  let index
  try {
    index = await readLibraryIndex(resolved)
  } catch (error) {
    throw Object.assign(new Error(`读取 _index.md 失败：${errorInfo(error)}`), { statusCode: 400 })
  }
  if (!index) {
    throw Object.assign(new Error(`目录里没有 _index.md：${resolved}`), { statusCode: 400 })
  }
  if (!topicsSectionRange(index.lines)) {
    throw Object.assign(new Error('这个 _index.md 里没有“## 话题清单”分区，看起来不是交接单目录'), { statusCode: 400 })
  }

  let previousSettings = null
  try {
    previousSettings = await fs.readFile(SETTINGS_FILE, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  const previousConfig = await readLibraryDirConfig()
  let settingsBackup = null
  if (previousSettings !== null) {
    await fs.mkdir(LIBRARY_SETTINGS_BACKUP_DIR, { recursive: true })
    settingsBackup =
      formatLibraryTimestamp().replace(/[: ]/g, '-') + '-' + randomUUID().slice(0, 8) + '-settings.json'
    await fs.writeFile(path.join(LIBRARY_SETTINGS_BACKUP_DIR, settingsBackup), previousSettings, 'utf8')
    await pruneSettingsBackups()
  }
  let existingSettings = {}
  if (previousSettings !== null) {
    try {
      const parsed = JSON.parse(previousSettings.replace(/^\uFEFF/, ''))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existingSettings = parsed
    } catch {
      existingSettings = {}
    }
  }
  const nextSettings = { ...existingSettings, libraryDir: resolved.replace(/\\/g, '/') }
  const nextText = JSON.stringify(nextSettings, null, 2) + '\n'
  const tempFile = SETTINGS_FILE + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  await fs.mkdir(DATA_DIR, { recursive: true })
  try {
    await fs.writeFile(tempFile, nextText, 'utf8')
    await fs.rename(tempFile, SETTINGS_FILE)
  } finally {
    await fs.rm(tempFile, { force: true }).catch(() => {})
  }
  await appendLog({
    type: 'library-config-saved',
    at: new Date().toISOString(),
    libraryDir: nextSettings.libraryDir,
    previousLibraryDir: previousConfig.libraryDir,
    settingsBackup,
  })
  const config = await getLibraryConfig()
  return { ok: true, ...config, settingsBackup }
}

function legacyTimestampToIso(value) {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(value ?? '').trim())
  if (!match) return null
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
  )
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function cleanLegacyText(value) {
  return String(value ?? '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .trim()
}

function isSafeLibraryFileName(value) {
  const name = String(value ?? '')
  if (!name || name.length > 240 || name === '.' || name === '..' || name.toLowerCase() === '_index.md') return false
  if (/[\\/\0\r\n]/.test(name)) return false
  if (path.basename(name) !== name) return false
  return name.toLowerCase().endsWith('.md')
}

function assertSafeInlineField(label, value, { rejectPipeSeparator = false } = {}) {
  const text = String(value ?? '').trim()
  if (/[\r\n]/.test(text)) {
    throw Object.assign(new Error(`${label}不能包含换行`), { statusCode: 400 })
  }
  if (rejectPipeSeparator && text.includes(' | ')) {
    throw Object.assign(new Error(`${label}不能包含“ | ”（会破坏索引行分段）`), { statusCode: 400 })
  }
  return text
}

function normalizeLibraryKeywords(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[、,，\r\n]+/)
  const tokens = []
  for (const item of raw) {
    for (const part of String(item ?? '').split(/[、,，\r\n]+/)) {
      const token = part.replace(/\s+/g, ' ').trim()
      if (!token) continue
      if (token.length > 80) {
        throw Object.assign(new Error('单个关键词不能超过 80 个字'), { statusCode: 400 })
      }
      if (token.includes('|')) {
        throw Object.assign(new Error('关键词不能包含竖线“|”'), { statusCode: 400 })
      }
      tokens.push(token)
    }
  }
  const unique = [...new Set(tokens)]
  if (unique.length > 100) {
    throw Object.assign(new Error('关键词最多 100 个'), { statusCode: 400 })
  }
  return unique
}

function readLegacyIndexRow(line) {
  const rowMatch = /^- `([^`]+)`\s*\|\s*(.*)$/.exec(line.trim())
  if (!rowMatch) return null
  const sourceFile = rowMatch[1]
  if (!isSafeLibraryFileName(sourceFile)) return null
  const rest = rowMatch[2]
  const parts = rest.split(' | ')
  // The regex already consumed the separator after the filename, so the
  // remaining keyword/summary/todo/timestamp fields are four parts.
  if (parts.length !== 4) return null
  const timestamp = /^\d{4}-\d{1,2}-\d{1,2}(?:[ T]\d{1,2}:\d{2})?$/.test(parts[parts.length - 1] ?? '')
    ? parts[parts.length - 1].trim()
    : null
  let keywords = []
  let summary = ''
  let todo = ''
  for (const part of parts) {
    if (part.startsWith('关键词：')) {
      keywords = part.slice('关键词：'.length).split(/[、,，]/).map((value) => value.trim()).filter(Boolean)
    } else if (part.startsWith('现状：')) {
      summary = part.slice('现状：'.length).trim()
    } else if (part.startsWith('待办：')) {
      todo = part.slice('待办：'.length).trim()
    }
  }
  return {
    sourceFile,
    name: sourceFile.replace(/\.md$/i, ''),
    keywords,
    summary,
    todo,
    timestamp,
  }
}

function formatLibraryTimestamp(date = new Date()) {
  const two = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function splitTitleFromBody(body) {
  const text = String(body ?? '').replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/)
  let index = 0
  while (index < lines.length && lines[index].trim() === '') index += 1
  const heading = index < lines.length ? /^#\s+(.+?)\s*$/.exec(lines[index]) : null
  if (heading) {
    return {
      title: heading[1].trim(),
      content: lines.slice(index + 1).join('\n').replace(/^\n+/, ''),
    }
  }
  return { title: null, content: text.replace(/^\n+/, '') }
}

function composeLibraryBody(title, content) {
  return `# ${String(title).trim()}\n\n${String(content).replace(/^\r?\n+/, '').trimEnd()}\n`
}

async function readLibraryIndex(libraryDir) {
  const indexFile = path.join(libraryDir, '_index.md')
  let indexText
  try {
    indexText = await fs.readFile(indexFile, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  indexText = indexText.replace(/^\uFEFF/, '')
  const eol = indexText.includes('\r\n') ? '\r\n' : '\n'
  const lines = indexText.split(/\r?\n/)
  const entries = []
  let inTopics = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (/^##\s+/.test(line)) {
      inTopics = line.includes('话题清单')
      continue
    }
    if (!inTopics) continue
    const row = readLegacyIndexRow(line)
    if (!row) continue
    entries.push({ ...row, indexLine: line, indexLineNumber: index })
  }
  return { directory: libraryDir, indexFile, indexText, eol, lines, entries }
}

async function loadLibraryState() {
  try {
    const parsed = JSON.parse((await fs.readFile(LIBRARY_STATE_FILE, 'utf8')).replace(/^\uFEFF/, ''))
    if (parsed && typeof parsed.items === 'object' && parsed.items !== null) {
      return { version: 1, items: parsed.items }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      await appendLog({
        type: 'library-state-read-error',
        at: new Date().toISOString(),
        error: errorInfo(error),
      })
    }
  }
  return { version: 1, items: {} }
}

async function saveLibraryState(state) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  const tempFile = LIBRARY_STATE_FILE + '.tmp-' + process.pid + '-' + randomUUID()
  await fs.writeFile(tempFile, JSON.stringify(state, null, 2) + '\n', 'utf8')
  await fs.rename(tempFile, LIBRARY_STATE_FILE)
}

function libraryBackupDirectory(itemId) {
  return path.join(LIBRARY_BACKUP_DIR, encodeURIComponent(itemId))
}

async function listLibraryBackups(itemId) {
  const dir = libraryBackupDirectory(itemId)
  let names
  try {
    names = await fs.readdir(dir)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
  return names.filter((name) => name.endsWith('.json')).sort()
}

async function pruneLibraryBackups(itemId) {
  const names = await listLibraryBackups(itemId)
  const extra = names.slice(0, Math.max(0, names.length - MAX_LIBRARY_BACKUPS))
  for (const name of extra) {
    await fs.unlink(path.join(libraryBackupDirectory(itemId), name))
  }
  return extra.length
}

async function createLibraryBackup(itemId, snapshot) {
  const dir = libraryBackupDirectory(itemId)
  await fs.mkdir(dir, { recursive: true })
  const name = `${stamp()}-${randomUUID().slice(0, 8)}.json`
  await fs.writeFile(path.join(dir, name), JSON.stringify(snapshot, null, 2) + '\n', {
    encoding: 'utf8',
    flag: 'wx',
  })
  let pruned = 0
  try {
    pruned = await pruneLibraryBackups(itemId)
  } catch (error) {
    await appendLog({
      type: 'library-backup-prune-error',
      at: new Date().toISOString(),
      itemId,
      error: errorInfo(error),
    })
  }
  return { name, pruned }
}

async function listLibraryBackupSummaries(itemId) {
  const names = await listLibraryBackups(itemId)
  const rows = []
  for (const name of [...names].reverse()) {
    const file = path.join(libraryBackupDirectory(itemId), name)
    try {
      const stat = await fs.stat(file)
      const snapshot = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
      rows.push({
        name,
        capturedAt: snapshot.capturedAt ?? null,
        reason: snapshot.reason ?? null,
        title: snapshot.title ?? null,
        summary: cleanLegacyText(snapshot.summaryRaw ?? ''),
        timestamp: snapshot.timestamp ?? null,
        size: stat.size,
      })
    } catch (error) {
      rows.push({ name, error: errorInfo(error) })
    }
  }
  return rows
}

async function readLibraryBackupSnapshot(itemId, name) {
  if (!isSafeLibraryFileName(itemId)) {
    throw Object.assign(new Error('交接单文件名不合法'), { statusCode: 400 })
  }
  const safeName = String(name ?? '')
  if (!safeName || path.basename(safeName) !== safeName || !safeName.endsWith('.json')) {
    throw Object.assign(new Error('备份文件名不合法'), { statusCode: 400 })
  }
  const snapshot = JSON.parse(
    (await fs.readFile(path.join(libraryBackupDirectory(itemId), safeName), 'utf8')).replace(/^\uFEFF/, ''),
  )
  if (!snapshot || typeof snapshot.body !== 'string') {
    throw Object.assign(new Error('备份内容不完整'), { statusCode: 400 })
  }
  return snapshot
}

async function restoreLibraryBackup(libraryDir, args) {
  const id = String(args?.id ?? '').trim()
  const backupName = String(args?.backup ?? '').trim()
  const expectedRevision = String(args?.expectedRevision ?? '')
  if (!id) throw Object.assign(new Error('缺少交接单 id'), { statusCode: 400 })
  if (!backupName) throw Object.assign(new Error('缺少要恢复的备份'), { statusCode: 400 })
  const current = await readLibraryItem(libraryDir, id)
  if (!expectedRevision || expectedRevision !== current.revision) {
    throw Object.assign(new Error('REVISION_MISMATCH: 交接单已被修改，请刷新备份列表后重试'), {
      statusCode: 409,
    })
  }
  const snapshot = await readLibraryBackupSnapshot(current.sourceFile, backupName)
  const parts = splitTitleFromBody(snapshot.body)
  const title = cleanLegacyText(parts.title) || cleanLegacyText(snapshot.title) || current.name
  const summary = cleanLegacyText(snapshot.summaryRaw ?? snapshot.summary ?? '')
  if (!summary) {
    throw Object.assign(new Error('该备份没有可恢复的内容简述'), { statusCode: 400 })
  }
  const result = await saveLibraryItem(
    libraryDir,
    {
      id: current.sourceFile,
      title,
      summary,
      content: parts.content,
      expectedRevision: current.revision,
      ...(Array.isArray(snapshot.keywords) ? { keywords: snapshot.keywords } : {}),
    },
    { via: 'restore', reason: 'before-restore', lastSessionTitle: null, lastSessionId: null },
  )
  return { ...result, restoredFrom: backupName }
}

async function loadLibraryArchiveFile() {
  try {
    const parsed = JSON.parse((await fs.readFile(LIBRARY_ARCHIVE_FILE, 'utf8')).replace(/^\uFEFF/, ''))
    if (parsed && typeof parsed.items === 'object' && parsed.items !== null) {
      return { version: 1, items: parsed.items }
    }
    return { version: 1, items: {} }
  } catch (error) {
    if (error?.code === 'ENOENT') return { version: 1, items: {} }
    throw error
  }
}

async function readLibraryArchiveText() {
  try {
    return await fs.readFile(LIBRARY_ARCHIVE_FILE, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function commitLibraryIndexAndArchive(indexFile, oldIndexText, oldArchiveText, newIndexText, newArchiveText) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  const indexTemp = indexFile + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  const archiveTemp = LIBRARY_ARCHIVE_FILE + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  await fs.writeFile(indexTemp, newIndexText, 'utf8')
  await fs.writeFile(archiveTemp, newArchiveText, 'utf8')
  try {
    await fs.rename(archiveTemp, LIBRARY_ARCHIVE_FILE)
    try {
      await fs.rename(indexTemp, indexFile)
    } catch (error) {
      try {
        if (oldArchiveText === null) {
          await fs.rm(LIBRARY_ARCHIVE_FILE, { force: true })
        } else {
          await fs.writeFile(LIBRARY_ARCHIVE_FILE, oldArchiveText, 'utf8')
        }
      } catch (rollbackError) {
        await appendLog({
          type: 'library-archive-rollback-error',
          at: new Date().toISOString(),
          error: errorInfo(rollbackError),
        })
      }
      throw error
    }
  } finally {
    await fs.rm(indexTemp, { force: true }).catch(() => {})
    await fs.rm(archiveTemp, { force: true }).catch(() => {})
  }
}

function topicsSectionRange(lines) {
  const start = lines.findIndex((line) => /^##\s+/.test(line) && line.includes('话题清单'))
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) {
      end = i
      break
    }
  }
  return { start, end }
}

function archivedSummaryFromRecord(record) {
  return {
    id: record.id,
    name: record.name ?? String(record.id ?? '').replace(/\.md$/i, ''),
    title: record.title ?? record.name ?? '',
    summary: record.summary ?? '',
    keywords: Array.isArray(record.keywords) ? record.keywords : [],
    todo: record.todo ?? '',
    updatedAt: legacyTimestampToIso(record.timestamp) ?? record.updatedAt ?? null,
    archivedAt: record.archivedAt ?? null,
    archiveReason: record.reason === 'auto' ? 'auto' : 'manual',
    updatedVia: record.updatedVia ?? 'legacy-index',
    lastSessionTitle: record.lastSessionTitle ?? null,
    lastSessionId: record.lastSessionId ?? null,
  }
}

async function listArchivedLibraryItems() {
  const archive = await loadLibraryArchiveFile()
  return Object.entries(archive.items)
    .filter(([id, record]) => isSafeLibraryFileName(id) && record && record.id === id)
    .map(([, record]) => record)
    .map(archivedSummaryFromRecord)
    .sort((left, right) => String(right.archivedAt ?? '').localeCompare(String(left.archivedAt ?? '')))
}

async function archiveLibraryItem(libraryDir, args) {
  const id = String(args?.id ?? '').trim()
  const reason = args?.reason === 'auto' ? 'auto' : 'manual'
  const now = args?.now instanceof Date ? args.now : new Date(args?.now ?? Date.now())
  const expectedRevision = args?.expectedRevision
  if (!id) throw Object.assign(new Error('缺少交接单 id'), { statusCode: 400 })
  if (reason === 'manual' && !expectedRevision) {
    throw Object.assign(new Error('缺少 expectedRevision'), { statusCode: 400 })
  }
  const index = await readLibraryIndex(libraryDir)
  if (!index) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  const entry = index.entries.find((item) => item.sourceFile === id || item.name === id)
  if (!entry) throw Object.assign(new Error(`未找到活跃交接单：${id}`), { statusCode: 404 })
  const topicFile = path.join(libraryDir, entry.sourceFile)
  let body
  try {
    body = await fs.readFile(topicFile, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw Object.assign(new Error(`正文文件不存在：${entry.sourceFile}`), { statusCode: 404 })
    throw error
  }
  const currentRevision = libraryRevision(entry.indexLine, body)
  if (reason === 'manual' && expectedRevision !== currentRevision) {
    throw Object.assign(new Error('REVISION_MISMATCH: 交接单已被修改，请刷新后重试'), { statusCode: 409 })
  }
  const archive = await loadLibraryArchiveFile()
  const oldArchiveText = await readLibraryArchiveText()
  if (archive.items[entry.sourceFile]) {
    throw Object.assign(new Error('这份交接单已经在归档区里'), { statusCode: 409 })
  }
  const state = await loadLibraryState()
  const meta = libraryMetaForItem(state, entry)
  const parsed = splitTitleFromBody(body)
  const record = {
    id: entry.sourceFile,
    name: entry.name,
    title: cleanLegacyText(parsed.title) || entry.name,
    summary: cleanLegacyText(entry.summary),
    keywords: entry.keywords,
    todo: cleanLegacyText(entry.todo),
    timestamp: entry.timestamp,
    indexLine: entry.indexLine,
    indexLineNumber: entry.indexLineNumber,
    archivedAt: now.toISOString(),
    reason,
    updatedVia: meta.updatedVia,
    lastSessionTitle: meta.lastSessionTitle,
    lastSessionId: meta.lastSessionId,
  }
  archive.items[entry.sourceFile] = record
  const timestamp = formatLibraryTimestamp(now)
  const newLines = index.lines.filter((_, lineIndex) => lineIndex !== entry.indexLineNumber)
  for (let i = 0; i < newLines.length; i += 1) {
    if (newLines[i].startsWith('> 最后更新：')) {
      newLines[i] = '> 最后更新：' + timestamp
      break
    }
  }
  await commitLibraryIndexAndArchive(
    index.indexFile,
    index.indexText,
    oldArchiveText,
    newLines.join(index.eol),
    JSON.stringify(archive, null, 2) + '\n',
  )
  await appendLog({
    type: 'library-archive',
    at: new Date().toISOString(),
    itemId: entry.sourceFile,
    reason,
    originalUpdatedAt: entry.timestamp,
  })
  return { ok: true, archived: archivedSummaryFromRecord(record) }
}

async function restoreArchivedLibraryItem(libraryDir, args) {
  const id = String(args?.id ?? '').trim()
  if (!id) throw Object.assign(new Error('缺少交接单 id'), { statusCode: 400 })
  if (!isSafeLibraryFileName(id)) throw Object.assign(new Error('归档条目的文件名不合法'), { statusCode: 400 })
  const archive = await loadLibraryArchiveFile()
  const record = archive.items[id]
  if (!record) throw Object.assign(new Error(`归档区里没有这份交接单：${id}`), { statusCode: 404 })
  if (record.id !== id) throw Object.assign(new Error('归档记录的 id 不一致，拒绝恢复'), { statusCode: 400 })
  const archivedRow = readLegacyIndexRow(String(record.indexLine ?? ''))
  if (!archivedRow || archivedRow.sourceFile !== id) {
    throw Object.assign(new Error('归档记录里的索引行不合法，拒绝恢复'), { statusCode: 400 })
  }
  const oldArchiveText = await readLibraryArchiveText()
  const index = await readLibraryIndex(libraryDir)
  if (!index) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  if (index.entries.some((item) => item.sourceFile === record.id)) {
    throw Object.assign(new Error('活跃列表里已经有同名交接单，不能重复恢复'), { statusCode: 409 })
  }
  const range = topicsSectionRange(index.lines)
  if (!range) throw Object.assign(new Error('_index.md 里找不到“话题清单”分区'), { statusCode: 400 })
  const newLines = [...index.lines]
  const wanted = Number.isInteger(record.indexLineNumber) ? record.indexLineNumber : range.end
  const insertAt = Math.min(Math.max(wanted, range.start + 1), range.end)
  newLines.splice(insertAt, 0, record.indexLine)
  const now = new Date()
  const timestamp = formatLibraryTimestamp(now)
  for (let i = 0; i < newLines.length; i += 1) {
    if (newLines[i].startsWith('> 最后更新：')) {
      newLines[i] = '> 最后更新：' + timestamp
      break
    }
  }
  delete archive.items[id]
  await commitLibraryIndexAndArchive(
    index.indexFile,
    index.indexText,
    oldArchiveText,
    newLines.join(index.eol),
    JSON.stringify(archive, null, 2) + '\n',
  )
  const row = readLegacyIndexRow(record.indexLine)
  const state = await loadLibraryState()
  state.items[record.id] = {
    stamp: row?.timestamp ?? null,
    updatedAt: now.toISOString(),
    updatedVia: record.updatedVia ?? 'legacy-index',
    lastSessionTitle: record.lastSessionTitle ?? null,
    lastSessionId: record.lastSessionId ?? null,
    reactivatedAt: now.toISOString(),
  }
  await saveLibraryState(state)
  await appendLog({
    type: 'library-archive-restore',
    at: now.toISOString(),
    itemId: record.id,
    reactivatedAt: now.toISOString(),
    originalUpdatedAt: row?.timestamp ?? record.timestamp ?? null,
  })
  return { ok: true, id: record.id, reactivatedAt: now.toISOString(), updatedAt: row?.timestamp ?? record.timestamp ?? null }
}

async function archiveStaleLibraryItems(libraryDir, args = {}) {
  const now = args?.now instanceof Date ? args.now : new Date(args?.now ?? Date.now())
  const index = await readLibraryIndex(libraryDir)
  if (!index) return { checked: 0, archived: [] }
  const state = await loadLibraryState()
  const stale = []
  for (const entry of index.entries) {
    const contentUpdated = legacyTimestampToIso(entry.timestamp)
    if (!contentUpdated) continue
    let lastActivity = new Date(contentUpdated).getTime()
    const reactivatedAt = state.items?.[entry.sourceFile]?.reactivatedAt
    if (reactivatedAt) {
      const reactivatedTime = new Date(reactivatedAt).getTime()
      if (Number.isFinite(reactivatedTime)) lastActivity = Math.max(lastActivity, reactivatedTime)
    }
    if (now.getTime() - lastActivity >= ARCHIVE_AFTER_MS) stale.push(entry)
  }
  const archived = []
  for (const entry of stale) {
    try {
      await archiveLibraryItem(libraryDir, { id: entry.sourceFile, reason: 'auto', now })
      archived.push(entry.sourceFile)
    } catch (error) {
      await appendLog({
        type: 'library-auto-archive-error',
        at: new Date().toISOString(),
        itemId: entry.sourceFile,
        error: errorInfo(error),
      })
    }
  }
  return { checked: index.entries.length, archived }
}

let autoArchiveSweepPromise = null

function runAutoArchiveSweep() {
  if (autoArchiveSweepPromise) return autoArchiveSweepPromise
  autoArchiveSweepPromise = (async () => {
    try {
      const libraryDir = await getLibraryDir()
      const result = await archiveStaleLibraryItems(libraryDir)
      if (result.archived.length > 0) {
        await appendLog({
          type: 'library-auto-archive-sweep',
          at: new Date().toISOString(),
          archived: result.archived,
        })
      }
      return result
    } catch (error) {
      await appendLog({
        type: 'library-auto-archive-sweep-error',
        at: new Date().toISOString(),
        error: errorInfo(error),
      })
      return { checked: 0, archived: [] }
    } finally {
      autoArchiveSweepPromise = null
    }
  })()
  return autoArchiveSweepPromise
}

function libraryMetaForItem(state, row) {
  const meta = state.items?.[row.sourceFile]
  if (meta && meta.stamp === row.timestamp) {
    return {
      updatedVia: meta.updatedVia ?? 'panel',
      lastSessionTitle: meta.lastSessionTitle ?? null,
      lastSessionId: meta.lastSessionId ?? null,
    }
  }
  return { updatedVia: 'legacy-index', lastSessionTitle: null, lastSessionId: null }
}

function libraryRevision(indexLine, body) {
  return sha256Hex(indexLine + '\0' + body)
}

async function readLibraryItem(libraryDir, id) {
  const index = await readLibraryIndex(libraryDir)
  if (!index) {
    const error = new Error('交接单库不存在或缺少 _index.md')
    error.statusCode = 404
    throw error
  }
  const entry = index.entries.find((item) => item.sourceFile === id || item.name === id)
  if (!entry) {
    const error = new Error(`未找到交接单：${id}`)
    error.statusCode = 404
    throw error
  }
  const topicFile = path.join(libraryDir, entry.sourceFile)
  let body
  try {
    body = await fs.readFile(topicFile, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const missing = new Error(`索引列了 ${entry.sourceFile}，但文件不存在`)
      missing.statusCode = 404
      throw missing
    }
    throw error
  }
  const state = await loadLibraryState()
  const meta = libraryMetaForItem(state, entry)
  const parts = splitTitleFromBody(body)
  return {
    id: entry.sourceFile,
    seq: index.entries.indexOf(entry) + 1,
    name: entry.name,
    title: cleanLegacyText(parts.title) || entry.name,
    summary: cleanLegacyText(entry.summary),
    keywords: entry.keywords,
    todo: cleanLegacyText(entry.todo),
    content: parts.content,
    updatedAt: legacyTimestampToIso(entry.timestamp),
    updatedVia: meta.updatedVia,
    lastSessionTitle: meta.lastSessionTitle,
    lastSessionId: meta.lastSessionId ?? null,
    revision: libraryRevision(entry.indexLine, body),
    indexLine: entry.indexLine,
    sourceFile: entry.sourceFile,
  }
}

async function saveLibraryItem(libraryDir, args, meta = {}) {
  const id = String(args?.id ?? '').trim()
  const title = assertSafeInlineField('标题', args?.title)
  const summary = assertSafeInlineField('内容简述', args?.summary, { rejectPipeSeparator: true })
  const content = String(args?.content ?? '').replace(/^\r?\n+/, '').trimEnd()
  const expectedRevision = String(args?.expectedRevision ?? '')
  let keywordsUpdate = null
  if (args && Object.prototype.hasOwnProperty.call(args, 'keywords')) {
    keywordsUpdate = normalizeLibraryKeywords(args.keywords)
  }
  if (!id) throw Object.assign(new Error('缺少交接单 id'), { statusCode: 400 })
  if (!title) throw Object.assign(new Error('标题不能为空'), { statusCode: 400 })
  if (!summary) throw Object.assign(new Error('内容简述不能为空'), { statusCode: 400 })
  if (!content.trim()) throw Object.assign(new Error('正文不能为空'), { statusCode: 400 })
  if (title.length > 200) throw Object.assign(new Error('标题不能超过 200 个字'), { statusCode: 400 })
  if (summary.length > 2000) throw Object.assign(new Error('内容简述不能超过 2000 个字'), { statusCode: 400 })

  const index = await readLibraryIndex(libraryDir)
  if (!index) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  const entry = index.entries.find((item) => item.sourceFile === id || item.name === id)
  if (!entry) throw Object.assign(new Error(`未找到交接单：${id}`), { statusCode: 404 })
  const topicFile = path.join(libraryDir, entry.sourceFile)
  let oldBody
  try {
    oldBody = await fs.readFile(topicFile, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw Object.assign(new Error(`正文文件不存在：${entry.sourceFile}`), { statusCode: 404 })
    throw error
  }
  const currentRevision = libraryRevision(entry.indexLine, oldBody)
  if (!expectedRevision || expectedRevision !== currentRevision) {
    const error = new Error('REVISION_MISMATCH: 文件或索引已被修改，请刷新后重试')
    error.statusCode = 409
    throw error
  }

  const timestamp = formatLibraryTimestamp()
  const newBody = composeLibraryBody(title, content)
  const oldParts = entry.indexLine.split(' | ')
  if (oldParts.length !== 5) {
    throw Object.assign(new Error('索引行格式不是 5 段，暂不自动改写'), { statusCode: 400 })
  }
  if (keywordsUpdate !== null) oldParts[1] = '关键词：' + keywordsUpdate.join('、')
  oldParts[2] = '现状：' + summary
  oldParts[4] = timestamp
  const newLine = oldParts.join(' | ')
  const newLines = [...index.lines]
  newLines[entry.indexLineNumber] = newLine
  for (let i = 0; i < newLines.length; i += 1) {
    if (newLines[i].startsWith('> 最后更新：')) {
      newLines[i] = '> 最后更新：' + timestamp
      break
    }
  }
  const newIndexText = newLines.join(index.eol)
  const oldPartsTitle = splitTitleFromBody(oldBody)
  const stateBefore = await loadLibraryState()
  const metaBefore = libraryMetaForItem(stateBefore, entry)
  const backup = await createLibraryBackup(entry.sourceFile, {
    version: 1,
    itemId: entry.sourceFile,
    capturedAt: new Date().toISOString(),
    reason: meta.reason ?? 'before-save',
    title: cleanLegacyText(oldPartsTitle.title) || entry.name,
    summaryRaw: entry.summary,
    keywords: entry.keywords,
    todo: entry.todo,
    body: oldBody,
    indexLine: entry.indexLine,
    timestamp: entry.timestamp,
    updatedVia: metaBefore.updatedVia,
    lastSessionTitle: metaBefore.lastSessionTitle,
    lastSessionId: metaBefore.lastSessionId,
  })

  const bodyTemp = topicFile + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  const indexTemp = index.indexFile + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  try {
    await fs.writeFile(bodyTemp, newBody, 'utf8')
    await fs.writeFile(indexTemp, newIndexText, 'utf8')
    await fs.rename(bodyTemp, topicFile)
    try {
      await fs.rename(indexTemp, index.indexFile)
    } catch (error) {
      try {
        await fs.writeFile(topicFile, oldBody, 'utf8')
      } catch (rollbackError) {
        await appendLog({
          type: 'library-save-rollback-error',
          at: new Date().toISOString(),
          itemId: entry.sourceFile,
          error: errorInfo(rollbackError),
        })
      }
      throw error
    }
  } finally {
    await fs.rm(bodyTemp, { force: true }).catch(() => {})
    await fs.rm(indexTemp, { force: true }).catch(() => {})
  }

  const newRevision = libraryRevision(newLine, newBody)
  const state = await loadLibraryState()
  state.items[entry.sourceFile] = {
    stamp: timestamp,
    updatedAt: new Date().toISOString(),
    updatedVia: meta.via ?? 'panel',
    lastSessionTitle: meta.lastSessionTitle ?? null,
    lastSessionId: meta.lastSessionId ?? null,
  }
  await saveLibraryState(state)
  await appendLog({
    type: 'library-save',
    at: new Date().toISOString(),
    itemId: entry.sourceFile,
    fromRevision: currentRevision,
    toRevision: newRevision,
    timestamp,
    source: meta.via ?? 'panel',
    backup: backup.name,
    lastSessionTitle: meta.lastSessionTitle ?? null,
    sessionId: meta.lastSessionId ?? null,
  })
  return {
    ok: true,
    id: entry.sourceFile,
    revision: newRevision,
    updatedAt: new Date().toISOString(),
    title,
    summary,
    keywords: keywordsUpdate ?? entry.keywords,
    backup: backup.name,
    backupsPruned: backup.pruned,
  }
}

async function loadLibraryBindings() {
  try {
    const parsed = JSON.parse((await fs.readFile(LIBRARY_BINDINGS_FILE, 'utf8')).replace(/^\uFEFF/, ''))
    if (parsed && typeof parsed.sessions === 'object' && parsed.sessions !== null) {
      return { version: 1, sessions: parsed.sessions }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      await appendLog({
        type: 'library-bindings-read-error',
        at: new Date().toISOString(),
        error: errorInfo(error),
      })
    }
  }
  return { version: 1, sessions: {} }
}

async function saveLibraryBindings(bindings) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  const tempFile = LIBRARY_BINDINGS_FILE + '.tmp-' + process.pid + '-' + randomUUID()
  await fs.writeFile(tempFile, JSON.stringify(bindings, null, 2) + '\n', 'utf8')
  await fs.rename(tempFile, LIBRARY_BINDINGS_FILE)
}

async function setLibraryBinding(sessionId, itemId) {
  if (!sessionId) return
  const bindings = await loadLibraryBindings()
  if (bindings.sessions[sessionId] === itemId) return
  bindings.sessions[sessionId] = itemId
  await saveLibraryBindings(bindings)
}

function findExplicitLibraryTarget(rawText, entries) {
  const text = String(rawText ?? '').trim()
  if (!text) return null
  const candidates = []
  for (const entry of entries) {
    for (const token of [entry.sourceFile, entry.name]) {
      if (!token || !text.startsWith(token)) continue
      const next = text.charAt(token.length)
      if (next !== '' && !/[\s,，.。:：;；]/.test(next)) continue
      candidates.push({
        entry,
        token,
        extra: text.slice(token.length).replace(/^[\s,，.。:：;；-]+/, '').trim(),
      })
    }
  }
  candidates.sort((left, right) => right.token.length - left.token.length)
  return candidates[0] ?? null
}

function sessionTitleOf(ctx, agent) {
  try {
    return ctx.get('sessionTitle')?.get?.(agent?.session)?.title ?? null
  } catch {
    return null
  }
}

function buildLibraryHandoffPrompt(entry, extra) {
  const id = JSON.stringify(entry.sourceFile)
  return [
    '【交接单更新任务】',
    `目标：本机真实交接单《${entry.name}》（文件 ${entry.sourceFile}）。`,
    '请只操作这一份交接单，不要改其他交接单或索引。',
    '步骤：',
    `1. 调用 handoff_library_read，id=${id}，读取完整 title、summary、content、revision。不要用普通 read 工具代替。`,
    '2. 根据读到的整份内容和下面的“本轮补充”，重写 title、summary、content。保留原有重要经验、踩坑、关键路径和已确认结论，不要整份丢弃，也不要只写本轮。',
    `3. 调用 handoff_library_save，id=${id}，expectedRevision 用第 1 步读到的 revision，提交 title、summary、content；content 不包含一级标题。`,
    '4. 完成后只汇报 handoff_library_save 返回的实际 revision、标题、简述。',
    '本轮补充：' + (extra || '请根据本对话目前的进展总结并更新这份交接单。'),
  ].join('\n')
}

async function readLibraryItems(libraryDir) {
  const index = await readLibraryIndex(libraryDir)
  if (!index) return null
  const state = await loadLibraryState()
  const items = []
  for (const row of index.entries) {
    const topicFile = path.join(libraryDir, row.sourceFile)
    let fileBody = null
    let missing = false
    try {
      fileBody = await fs.readFile(topicFile, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') {
        missing = true
      } else {
        throw error
      }
    }
    const parsed = fileBody === null ? { title: null } : splitTitleFromBody(fileBody)
    const meta = libraryMetaForItem(state, row)
    items.push({
      id: row.sourceFile,
      seq: items.length + 1,
      name: row.name,
      title: cleanLegacyText(parsed.title) || row.name,
      summary: cleanLegacyText(row.summary) || '（索引里没有现状说明）',
      keywords: row.keywords,
      todo: cleanLegacyText(row.todo),
      updatedAt: legacyTimestampToIso(row.timestamp),
      updatedVia: meta.updatedVia,
      lastSessionTitle: meta.lastSessionTitle,
      lastSessionId: meta.lastSessionId ?? null,
      revision: null,
      status: 'active',
      sourceFile: row.sourceFile,
      missing,
    })
  }
  return {
    directory: libraryDir,
    indexFile: index.indexFile,
    items,
    missingFiles: items.filter((item) => item.missing).map((item) => item.sourceFile),
  }
}

function splitDiffLines(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  return normalized === '' ? [] : normalized.split('\n')
}

function computeLineDiff(oldText, newText) {
  const before = splitDiffLines(oldText)
  const after = splitDiffLines(newText)
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1
  let endBefore = before.length - 1
  let endAfter = after.length - 1
  while (endBefore >= start && endAfter >= start && before[endBefore] === after[endAfter]) {
    endBefore -= 1
    endAfter -= 1
  }
  const lines = []
  for (let i = 0; i < start; i += 1) lines.push({ op: 'same', text: before[i] })
  const middleBefore = before.slice(start, endBefore + 1)
  const middleAfter = after.slice(start, endAfter + 1)
  if (middleBefore.length === 0) {
    for (const text of middleAfter) lines.push({ op: 'add', text })
  } else if (middleAfter.length === 0) {
    for (const text of middleBefore) lines.push({ op: 'remove', text })
  } else if (middleBefore.length * middleAfter.length > 4_000_000) {
    for (const text of middleBefore) lines.push({ op: 'remove', text })
    for (const text of middleAfter) lines.push({ op: 'add', text })
  } else {
    const rows = middleBefore.length
    const columns = middleAfter.length
    const table = Array.from({ length: rows + 1 }, () => new Uint16Array(columns + 1))
    for (let i = rows - 1; i >= 0; i -= 1) {
      for (let j = columns - 1; j >= 0; j -= 1) {
        table[i][j] =
          middleBefore[i] === middleAfter[j]
            ? table[i + 1][j + 1] + 1
            : Math.max(table[i + 1][j], table[i][j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < rows && j < columns) {
      if (middleBefore[i] === middleAfter[j]) {
        lines.push({ op: 'same', text: middleBefore[i] })
        i += 1
        j += 1
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        lines.push({ op: 'remove', text: middleBefore[i] })
        i += 1
      } else {
        lines.push({ op: 'add', text: middleAfter[j] })
        j += 1
      }
    }
    while (i < rows) lines.push({ op: 'remove', text: middleBefore[i++] })
    while (j < columns) lines.push({ op: 'add', text: middleAfter[j++] })
  }
  for (let i = endBefore + 1; i < before.length; i += 1) lines.push({ op: 'same', text: before[i] })
  return {
    lines,
    summary: {
      added: lines.filter((line) => line.op === 'add').length,
      removed: lines.filter((line) => line.op === 'remove').length,
      unchanged: lines.filter((line) => line.op === 'same').length,
    },
  }
}

async function getBackupDiff(libraryDir, args) {
  const id = String(args?.id ?? '').trim()
  const backupName = String(args?.name ?? '').trim()
  if (!id || !backupName) throw Object.assign(new Error('缺少 id 或备份名'), { statusCode: 400 })
  const current = await readLibraryItem(libraryDir, id)
  const snapshot = await readLibraryBackupSnapshot(current.sourceFile, backupName)
  const currentBody = await fs.readFile(path.join(libraryDir, current.sourceFile), 'utf8')
  const snapshotTitle = cleanLegacyText(snapshot.title) || cleanLegacyText(splitTitleFromBody(snapshot.body).title) || current.name
  const snapshotSummary = cleanLegacyText(snapshot.summaryRaw ?? snapshot.summary ?? '')
  const snapshotKeywords = Array.isArray(snapshot.keywords) ? snapshot.keywords.map(String) : []
  const currentKeywords = Array.isArray(current.keywords) ? current.keywords : []
  const body = computeLineDiff(snapshot.body, currentBody)
  return {
    ok: true,
    id: current.sourceFile,
    name: current.name,
    backupName,
    capturedAt: snapshot.capturedAt ?? null,
    currentRevision: current.revision,
    title: { before: snapshotTitle, after: current.title, changed: snapshotTitle !== current.title },
    summary: { before: snapshotSummary, after: current.summary, changed: snapshotSummary !== current.summary },
    keywords: {
      before: snapshotKeywords,
      after: currentKeywords,
      changed: snapshotKeywords.join('\u0000') !== currentKeywords.join('\u0000'),
    },
    body,
  }
}

async function listLibraryTopicFiles(libraryDir) {
  const entries = await fs.readdir(libraryDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && isSafeLibraryFileName(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right, 'zh-CN'))
}

function deriveSummaryFromBody(body) {
  const { content } = splitTitleFromBody(body)
  const line = content
    .split(/\r?\n/)
    .map((value) => value.trim())
    .find((value) => value && !value.startsWith('>') && !value.startsWith('#') && !value.startsWith('---'))
  const cleaned = cleanLegacyText(line ?? '')
  const safe = cleaned.replace(/\|/g, '｜')
  return safe.length > 90 ? safe.slice(0, 88) + '…' : safe || '（新交接单：还没有简述）'
}

async function analyzeLibraryIndex(libraryDir) {
  const index = await readLibraryIndex(libraryDir)
  if (!index) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  let archive = { version: 1, items: {} }
  try {
    archive = await loadLibraryArchiveFile()
  } catch (error) {
    await appendLog({
      type: 'library-index-archive-read-error',
      at: new Date().toISOString(),
      error: errorInfo(error),
    })
  }
  const archivedIds = new Set(
    Object.entries(archive.items)
      .filter(([id, record]) => isSafeLibraryFileName(id) && record && record.id === id)
      .map(([id]) => id),
  )
  const files = await listLibraryTopicFiles(libraryDir)
  const fileSet = new Set(files)
  const activeFiles = files.filter((file) => !archivedIds.has(file))
  const activeSet = new Set(activeFiles)
  const issues = []
  const seen = new Map()
  for (const entry of index.entries) {
    if (seen.has(entry.sourceFile)) {
      issues.push({
        code: 'duplicate-row',
        severity: 'error',
        itemId: entry.sourceFile,
        message: `索引里重复出现：${entry.sourceFile}`,
      })
    } else {
      seen.set(entry.sourceFile, entry.indexLineNumber)
    }
    if (archivedIds.has(entry.sourceFile)) {
      issues.push({
        code: 'archived-in-index',
        severity: 'error',
        itemId: entry.sourceFile,
        message: `已归档条目仍在活跃索引里：${entry.sourceFile}`,
      })
    } else if (!fileSet.has(entry.sourceFile)) {
      issues.push({
        code: 'missing-file',
        severity: 'error',
        itemId: entry.sourceFile,
        message: `索引列了文件，但文件不存在：${entry.sourceFile}`,
      })
    }
  }
  const range = topicsSectionRange(index.lines)
  if (range) {
    for (let i = range.start + 1; i < range.end; i += 1) {
      const line = index.lines[i]
      if (line.trim().startsWith('- ') && !readLegacyIndexRow(line)) {
        issues.push({
          code: 'malformed-row',
          severity: 'error',
          lineNumber: i + 1,
          message: `话题清单第 ${i + 1} 行不是合法的 5 段索引行`,
        })
      }
    }
  }
  for (const file of activeFiles) {
    if (!seen.has(file)) {
      issues.push({
        code: 'missing-index-row',
        severity: 'error',
        itemId: file,
        message: `活跃文件还没有索引行：${file}`,
      })
    }
  }
  for (const id of archivedIds) {
    if (!fileSet.has(id)) {
      issues.push({
        code: 'archived-file-missing',
        severity: 'warning',
        itemId: id,
        message: `归档记录指向的正文文件不存在：${id}`,
      })
    }
  }
  return {
    ok: true,
    healthy: !issues.some((issue) => issue.severity === 'error'),
    issues,
    errorCount: issues.filter((issue) => issue.severity === 'error').length,
    warningCount: issues.filter((issue) => issue.severity === 'warning').length,
    activeCount: activeFiles.length,
    archivedCount: archivedIds.size,
    indexEntryCount: index.entries.length,
    activeFiles,
    indexFile: index.indexFile,
  }
}

async function backupLibraryIndex(indexText) {
  await fs.mkdir(LIBRARY_INDEX_BACKUP_DIR, { recursive: true })
  const name = `${stamp()}-index.md`
  await fs.writeFile(path.join(LIBRARY_INDEX_BACKUP_DIR, name), indexText, 'utf8')
  let names = []
  try {
    names = (await fs.readdir(LIBRARY_INDEX_BACKUP_DIR)).filter((value) => value.endsWith('.md')).sort()
  } catch {
    names = []
  }
  for (const oldName of names.slice(0, Math.max(0, names.length - MAX_INDEX_BACKUPS))) {
    await fs.unlink(path.join(LIBRARY_INDEX_BACKUP_DIR, oldName)).catch(() => {})
  }
  return name
}

async function rebuildLibraryIndex(libraryDir) {
  const index = await readLibraryIndex(libraryDir)
  if (!index) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  let archive = { version: 1, items: {} }
  try {
    archive = await loadLibraryArchiveFile()
  } catch (error) {
    await appendLog({
      type: 'library-index-archive-read-error',
      at: new Date().toISOString(),
      error: errorInfo(error),
    })
  }
  const archivedIds = new Set(
    Object.entries(archive.items)
      .filter(([id, record]) => isSafeLibraryFileName(id) && record && record.id === id)
      .map(([id]) => id),
  )
  const files = await listLibraryTopicFiles(libraryDir)
  const activeFiles = files.filter((file) => !archivedIds.has(file))
  const activeSet = new Set(activeFiles)
  const entryByFile = new Map()
  for (const entry of index.entries) {
    if (!entryByFile.has(entry.sourceFile)) entryByFile.set(entry.sourceFile, entry)
  }
  const keptOrder = [...new Set(index.entries.map((entry) => entry.sourceFile).filter((file) => activeSet.has(file)))]
  const newFiles = activeFiles.filter((file) => !entryByFile.has(file)).sort((left, right) => left.localeCompare(right, 'zh-CN'))
  const ordered = [...keptOrder, ...newFiles]
  const rows = []
  const added = []
  const removed = []
  for (const entry of index.entries) {
    if (!activeSet.has(entry.sourceFile) && !removed.includes(entry.sourceFile)) removed.push(entry.sourceFile)
  }
  for (const file of ordered) {
    const existing = entryByFile.get(file)
    if (existing) {
      rows.push(existing.indexLine)
      continue
    }
    try {
      const stat = await fs.stat(path.join(libraryDir, file))
      const body = await fs.readFile(path.join(libraryDir, file), 'utf8')
      const parsed = splitTitleFromBody(body)
      const summary = deriveSummaryFromBody(body)
      const timestamp = formatLibraryTimestamp(new Date(stat.mtimeMs))
      rows.push(`- \`${file}\` | 关键词： | 现状：${summary} | 待办： | ${timestamp}`)
      added.push(file)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  const range = topicsSectionRange(index.lines)
  if (!range) throw Object.assign(new Error('_index.md 里找不到“话题清单”分区'), { statusCode: 400 })
  const sectionLines = index.lines.slice(range.start + 1, range.end)
  let leadingBlanks = 0
  while (leadingBlanks < sectionLines.length && sectionLines[leadingBlanks].trim() === '') leadingBlanks += 1
  let trailingStart = sectionLines.length
  while (trailingStart > leadingBlanks && sectionLines[trailingStart - 1].trim() === '') trailingStart -= 1
  const newLines = [
    ...index.lines.slice(0, range.start + 1),
    ...sectionLines.slice(0, leadingBlanks),
    ...rows,
    ...sectionLines.slice(trailingStart),
    ...index.lines.slice(range.end),
  ]
  if (newLines.join(index.eol) === index.indexText) {
    return { ok: true, changed: false, added: [], removed: [], activeCount: activeFiles.length, message: '索引已经和活跃文件一致' }
  }
  const now = formatLibraryTimestamp()
  for (let i = 0; i < newLines.length; i += 1) {
    if (newLines[i].startsWith('> 最后更新：')) {
      newLines[i] = '> 最后更新：' + now
      break
    }
  }
  const newIndexText = newLines.join(index.eol)
  const backupName = await backupLibraryIndex(index.indexText)
  const tempFile = index.indexFile + '.handoff-tmp-' + process.pid + '-' + randomUUID()
  try {
    await fs.writeFile(tempFile, newIndexText, 'utf8')
    await fs.rename(tempFile, index.indexFile)
  } finally {
    await fs.rm(tempFile, { force: true }).catch(() => {})
  }
  await appendLog({
    type: 'library-index-rebuild',
    at: new Date().toISOString(),
    added,
    removed,
    activeCount: activeFiles.length,
    backup: backupName,
  })
  return {
    ok: true,
    changed: true,
    added,
    removed,
    activeCount: activeFiles.length,
    backup: backupName,
  }
}

async function readLogFile(file) {
  try {
    const raw = await fs.readFile(file, 'utf8')
    return raw
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

async function readLogEvents() {
  const older = await readLogFile(LOG_FILE + '.1')
  const current = await readLogFile(LOG_FILE)
  return [...older, ...current]
}

function historyEntryFromLog(event) {
  if (!event || typeof event.type !== 'string') return null
  const at = event.at ?? null
  if (event.type === 'library-save') {
    const action =
      event.source === 'handoff' ? '/handoff 保存' : event.source === 'restore' ? '从备份恢复' : '面板编辑保存'
    return {
      at,
      kind: 'save',
      action,
      itemId: event.itemId ?? null,
      source: event.source ?? null,
      backup: event.backup ?? null,
      fromRevision: event.fromRevision ?? null,
      toRevision: event.toRevision ?? null,
      timestamp: event.timestamp ?? null,
      lastSessionTitle: event.lastSessionTitle ?? null,
    }
  }
  if (event.type === 'library-archive') {
    return {
      at,
      kind: 'archive',
      action: event.reason === 'auto' ? '自动归档' : '手动归档',
      itemId: event.itemId ?? null,
      reason: event.reason ?? null,
      originalUpdatedAt: event.originalUpdatedAt ?? null,
    }
  }
  if (event.type === 'library-archive-restore') {
    return {
      at,
      kind: 'restore-archive',
      action: '恢复归档',
      itemId: event.itemId ?? null,
      reactivatedAt: event.reactivatedAt ?? null,
      originalUpdatedAt: event.originalUpdatedAt ?? null,
    }
  }
  if (event.type === 'library-index-rebuild') {
    return {
      at,
      kind: 'index-rebuild',
      action: '重建索引',
      itemId: null,
      added: event.added ?? [],
      removed: event.removed ?? [],
      backup: event.backup ?? null,
    }
  }
  if (event.type === 'library-command-followup') {
    return {
      at,
      kind: 'handoff-command',
      action: '发起 /handoff 更新',
      itemId: event.target ?? null,
      lastSessionTitle: event.sessionTitle ?? null,
    }
  }
  if (event.type === 'library-config-saved') {
    return {
      at,
      kind: 'config',
      action: '切换交接单目录',
      itemId: null,
      libraryDir: event.libraryDir ?? null,
      previousLibraryDir: event.previousLibraryDir ?? null,
    }
  }
  return null
}

async function listLibraryHistory(options = {}) {
  const parsedLimit = Number.parseInt(String(options.limit ?? '50'), 10)
  const limit = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 50, 1), 200)
  const itemId = String(options.itemId ?? '').trim()
  const events = []
  for (const event of await readLogEvents()) {
    if (itemId && event.itemId !== itemId && event.target !== itemId) continue
    const entry = historyEntryFromLog(event)
    if (entry) events.push(entry)
  }
  events.sort((left, right) => String(right.at ?? '').localeCompare(String(left.at ?? '')))
  return { ok: true, total: events.length, limit, events: events.slice(0, limit) }
}

function searchSnippet(bodyText, tokens) {
  const text = String(bodyText ?? '').replace(/\s+/g, ' ').trim()
  const lower = text.toLowerCase()
  let found = -1
  for (const token of tokens) {
    const index = lower.indexOf(token)
    if (index >= 0 && (found < 0 || index < found)) found = index
  }
  if (found < 0) return ''
  const start = Math.max(0, found - 36)
  const end = Math.min(text.length, found + 110)
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}

async function searchLibrary(libraryDir, query) {
  const originalQuery = String(query ?? '').trim()
  const tokens = originalQuery.toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { ok: true, query: originalQuery, total: 0, hits: [] }
  const library = await readLibraryItems(libraryDir)
  if (!library) throw Object.assign(new Error('交接单库不存在或缺少 _index.md'), { statusCode: 404 })
  let archived = []
  try {
    archived = await listArchivedLibraryItems()
  } catch {
    archived = []
  }
  const hits = []
  for (const item of library.items) {
    let body = ''
    try {
      body = await fs.readFile(path.join(libraryDir, item.sourceFile), 'utf8')
    } catch {
      body = ''
    }
    const fields = {
      title: item.title,
      summary: item.summary,
      keywords: (item.keywords ?? []).join('、'),
      todo: item.todo,
      body,
    }
    const haystack = Object.values(fields).join('\n').toLowerCase()
    if (!tokens.every((token) => haystack.includes(token))) continue
    const matchedFields = Object.entries(fields)
      .filter(([, value]) => tokens.some((token) => String(value).toLowerCase().includes(token)))
      .map(([key]) => key)
    hits.push({
      id: item.id,
      name: item.name,
      title: item.title,
      archived: false,
      fields: matchedFields,
      snippet: searchSnippet(fields.body || fields.summary, tokens),
    })
  }
  for (const item of archived) {
    const fields = {
      title: item.title,
      summary: item.summary,
      keywords: (item.keywords ?? []).join('、'),
      todo: item.todo,
    }
    const haystack = Object.values(fields).join('\n').toLowerCase()
    if (!tokens.every((token) => haystack.includes(token))) continue
    const matchedFields = Object.entries(fields)
      .filter(([, value]) => tokens.some((token) => String(value).toLowerCase().includes(token)))
      .map(([key]) => key)
    hits.push({
      id: item.id,
      name: item.name,
      title: item.title,
      archived: true,
      fields: matchedFields,
      snippet: searchSnippet(fields.summary || fields.title, tokens),
    })
  }
  return { ok: true, query: originalQuery, total: hits.length, hits }
}

// 跨窗口/外部编辑同步：监听当前交接单目录和插件数据目录，通过 /handoff/api/watch 长轮询唤醒面板。
// 用普通的 JSON 长轮询而不是 WebSocket/SSE：复用现有的登录态、同源校验和 HTTP 处理。
let libraryChangeHub = null

function createLibraryChangeHub() {
  let version = 0
  let watchers = []
  let desiredDirs = []
  let pendingTimer = null
  let waiters = new Set()
  let closed = false

  function publish() {
    if (closed) return
    version += 1
    const pending = [...waiters]
    waiters.clear()
    for (const wake of pending) wake({ changed: true, version })
  }

  function schedulePublish() {
    if (closed || pendingTimer) return
    pendingTimer = setTimeout(() => {
      pendingTimer = null
      publish()
    }, 150)
    if (typeof pendingTimer.unref === 'function') pendingTimer.unref()
  }

  function closeWatchers() {
    for (const watcher of watchers) {
      try {
        watcher.close()
      } catch {}
    }
    watchers = []
  }

  function ensureWatched(directories) {
    if (closed) return
    const wanted = []
    for (const raw of directories) {
      if (typeof raw !== 'string' || !raw.trim()) continue
      const dir = path.resolve(raw)
      if (!wanted.includes(dir)) wanted.push(dir)
    }
    if (wanted.length === desiredDirs.length && wanted.every((dir, index) => dir === desiredDirs[index])) return
    closeWatchers()
    desiredDirs = wanted
    let incomplete = false
    for (const dir of wanted) {
      const isDataDir = dir === path.resolve(DATA_DIR)
      try {
        const watcher = fsWatch(dir, { persistent: false }, (_eventType, filename) => {
          if (closed) return
          if (filename !== null && filename !== undefined) {
            const name = String(filename)
            if (isDataDir) {
              if (!['settings.json', 'library-archive.json', 'library-state.json'].includes(name)) return
            } else if (!name.toLowerCase().endsWith('.md')) {
              return
            }
          }
          schedulePublish()
        })
        watcher.on('error', () => {
          const index = watchers.indexOf(watcher)
          if (index >= 0) watchers.splice(index, 1)
          try {
            watcher.close()
          } catch {}
          // 下次 /watch 请求会重新尝试挂监听。
          desiredDirs = []
          schedulePublish()
        })
        watchers.push(watcher)
      } catch {
        // 目录缺失或没有权限：不影响面板使用；下一次 /watch 请求会再次尝试挂监听。
        incomplete = true
      }
    }
    if (incomplete) desiredDirs = []
  }

  function waitForChange(since, options = {}) {
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 25000
    const signal = options.signal
    if (version !== since) return Promise.resolve({ changed: true, version })
    return new Promise((resolve) => {
      let timer = null
      const finish = (result) => {
        if (timer) clearTimeout(timer)
        waiters.delete(onChange)
        if (signal) signal.removeEventListener('abort', onAbort)
        resolve(result)
      }
      const onChange = (result) => finish(result)
      const onAbort = () => finish({ changed: false, version })
      waiters.add(onChange)
      if (signal) {
        if (signal.aborted) {
          onAbort()
          return
        }
        signal.addEventListener('abort', onAbort, { once: true })
      }
      timer = setTimeout(() => finish({ changed: false, version }), timeoutMs)
      if (typeof timer.unref === 'function') timer.unref()
    })
  }

  return {
    ensureWatched,
    waitForChange,
    get version() {
      return version
    },
    close() {
      closed = true
      if (pendingTimer) clearTimeout(pendingTimer)
      pendingTimer = null
      closeWatchers()
      desiredDirs = []
      for (const wake of [...waiters]) wake({ changed: false, version })
      waiters.clear()
    },
  }
}

function getLibraryChangeHub() {
  if (!libraryChangeHub) libraryChangeHub = createLibraryChangeHub()
  return libraryChangeHub
}

function resetLibraryChangeHub() {
  if (libraryChangeHub) libraryChangeHub.close()
  libraryChangeHub = null
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function isSameOriginRequest(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

async function readJsonRequest(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > maxBytes) {
      throw Object.assign(new Error('请求体过大'), { statusCode: 413 })
    }
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) throw Object.assign(new Error('请求体为空'), { statusCode: 400 })
  try {
    return JSON.parse(text)
  } catch {
    throw Object.assign(new Error('请求体不是合法的 JSON'), { statusCode: 400 })
  }
}

async function handleHandoffApi(req, res) {
  if (!isSameOriginRequest(req)) {
    sendJson(res, 403, { ok: false, error: 'cross-origin request refused' })
    return
  }
  const requestUrl = new URL(req.url ?? '/', 'http://dsh.internal')
  const pathname = requestUrl.pathname.replace(/\/+$/, '')
  if (req.method === 'GET' && pathname === '/handoff/api/overview') {
    try {
      const libraryDir = await getLibraryDir()
      const library = await readLibraryItems(libraryDir)
      if (library) {
        let archivedItems = []
        try {
          archivedItems = await listArchivedLibraryItems()
        } catch (error) {
          await appendLog({
            type: 'library-archive-read-error',
            at: new Date().toISOString(),
            error: errorInfo(error),
          })
        }
        sendJson(res, 200, {
          ok: true,
          preview: true,
          mode: 'library',
          readOnly: false,
          library: {
            directory: library.directory,
            indexFile: library.indexFile,
            itemCount: library.items.length,
            archivedCount: archivedItems.length,
            missingFiles: library.missingFiles,
            readOnly: false,
          },
          items: library.items,
          archivedItems,
        })
        return
      }
      const doc = await readItem(TEST_ITEM_ID)
      sendJson(res, 200, {
        ok: true,
        preview: true,
        mode: 'demo',
        source: 'isolated demo store',
        archivedItems: [],
        items: [
          {
            id: doc.id,
            seq: doc.seq,
            name: doc.title,
            title: doc.title,
            summary: doc.summary,
            updatedAt: doc.updatedAt,
            updatedVia: doc.updatedVia,
            revision: doc.revision,
            status: doc.status,
          },
        ],
      })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/health') {
    sendJson(res, 200, { ok: true, preview: true })
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/watch') {
    const hub = getLibraryChangeHub()
    const abort = new AbortController()
    const onClose = () => abort.abort()
    res.once('close', onClose)
    try {
      let libraryDir = null
      try {
        libraryDir = await getLibraryDir()
      } catch {}
      hub.ensureWatched([libraryDir, DATA_DIR].filter(Boolean))
      const sinceText = requestUrl.searchParams.get('since')
      const since = sinceText === null ? null : Number(sinceText)
      if (since === null || !Number.isFinite(since)) {
        sendJson(res, 200, { ok: true, version: hub.version, changed: false })
      } else {
        const result = await hub.waitForChange(since, { timeoutMs: 25000, signal: abort.signal })
        if (!res.writableEnded && !abort.signal.aborted) {
          sendJson(res, 200, { ok: true, version: result.version, changed: result.changed })
        }
      }
    } catch (error) {
      if (!res.writableEnded) sendJson(res, 500, { ok: false, error: errorInfo(error) })
    } finally {
      res.off('close', onClose)
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/config') {
    try {
      const config = await getLibraryConfig()
      sendJson(res, 200, { ok: true, config })
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/config') {
    try {
      const payload = await readJsonRequest(req)
      const result = await saveLibraryConfig(payload?.libraryDir)
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/item') {
    try {
      const id = requestUrl.searchParams.get('id')
      if (!id) throw Object.assign(new Error('缺少 id 参数'), { statusCode: 400 })
      const libraryDir = await getLibraryDir()
      const item = await readLibraryItem(libraryDir, id)
      sendJson(res, 200, { ok: true, item })
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/save') {
    try {
      const payload = await readJsonRequest(req)
      const libraryDir = await getLibraryDir()
      const result = await saveLibraryItem(libraryDir, payload, {
        via: 'panel',
        lastSessionTitle: null,
        lastSessionId: null,
      })
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/backups') {
    try {
      const id = requestUrl.searchParams.get('id')
      if (!id) throw Object.assign(new Error('缺少 id 参数'), { statusCode: 400 })
      const libraryDir = await getLibraryDir()
      const item = await readLibraryItem(libraryDir, id)
      const backups = await listLibraryBackupSummaries(item.sourceFile)
      sendJson(res, 200, {
        ok: true,
        id: item.sourceFile,
        name: item.name,
        revision: item.revision,
        backups,
      })
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/backup') {
    try {
      const id = requestUrl.searchParams.get('id')
      const name = requestUrl.searchParams.get('name')
      if (!id || !name) throw Object.assign(new Error('缺少 id 或 name 参数'), { statusCode: 400 })
      const libraryDir = await getLibraryDir()
      const item = await readLibraryItem(libraryDir, id)
      const backup = await readLibraryBackupSnapshot(item.sourceFile, name)
      sendJson(res, 200, { ok: true, id: item.sourceFile, name, backup })
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/restore') {
    try {
      const payload = await readJsonRequest(req)
      const libraryDir = await getLibraryDir()
      const result = await restoreLibraryBackup(libraryDir, payload)
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/archive') {
    try {
      const payload = await readJsonRequest(req)
      const libraryDir = await getLibraryDir()
      const result = await archiveLibraryItem(libraryDir, {
        id: payload?.id,
        expectedRevision: payload?.expectedRevision,
        reason: 'manual',
      })
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/restore-archive') {
    try {
      const payload = await readJsonRequest(req)
      const libraryDir = await getLibraryDir()
      const result = await restoreArchivedLibraryItem(libraryDir, payload)
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/backup-diff') {
    try {
      const id = requestUrl.searchParams.get('id')
      const name = requestUrl.searchParams.get('name')
      if (!id || !name) throw Object.assign(new Error('缺少 id 或 name 参数'), { statusCode: 400 })
      const libraryDir = await getLibraryDir()
      const result = await getBackupDiff(libraryDir, { id, name })
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/index/check') {
    try {
      const libraryDir = await getLibraryDir()
      sendJson(res, 200, await analyzeLibraryIndex(libraryDir))
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'POST' && pathname === '/handoff/api/index/rebuild') {
    try {
      const libraryDir = await getLibraryDir()
      const result = await rebuildLibraryIndex(libraryDir)
      sendJson(res, 200, result)
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/search') {
    try {
      const query = requestUrl.searchParams.get('q') ?? ''
      const libraryDir = await getLibraryDir()
      sendJson(res, 200, await searchLibrary(libraryDir, query))
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  if (req.method === 'GET' && pathname === '/handoff/api/history') {
    try {
      const limit = requestUrl.searchParams.get('limit') ?? '50'
      const itemId = requestUrl.searchParams.get('id') ?? ''
      sendJson(res, 200, await listLibraryHistory({ limit, itemId }))
    } catch (error) {
      sendJson(res, Number(error?.statusCode) || 500, { ok: false, error: errorInfo(error) })
    }
    return
  }
  sendJson(res, 404, { ok: false, error: 'unknown handoff API route' })
}

function jsonTool({ name, description, properties = {}, required = [], execute, ...extra }) {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties,
      required,
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      const result = await execute(args ?? {}, exec)
      return JSON.stringify(result, null, 2)
    },
    ...extra,
  }
}

const readTool = jsonTool({
  name: 'handoff_read',
  description: '读取隔离演示交接单 probe-0001 的完整内容（标题、简述、正文、修订号）。这是早期预览，不会读取真实交接单。',
  properties: {
    id: { type: 'string', description: '演示条目 id，目前唯一值为 probe-0001' },
  },
  required: ['id'],
  async execute(args, exec) {
    const doc = await readItem(args.id)
    await appendLog({
      type: 'demo-read',
      at: new Date().toISOString(),
      id: doc.id,
      revision: doc.revision,
      sessionId: exec?.agent?.id ?? null,
    })
    return doc
  },
})

const saveTool = jsonTool({
  name: 'handoff_save',
  description: '保存隔离演示交接单 probe-0001。必须基于刚读到的 revision 提交；成功后返回实际保存的新 revision。只操作演示数据，不碰真实交接单。',
  properties: {
    id: { type: 'string', description: '演示条目 id，目前唯一值为 probe-0001' },
    title: { type: 'string', description: '根据更新后的全文重写的新标题' },
    summary: { type: 'string', description: '根据更新后的全文重写的新简述' },
    body: { type: 'string', description: '更新后的完整正文' },
    expectedRevision: { type: 'integer', description: '读取时拿到的 revision；与当前不一致会拒绝写入' },
  },
  required: ['id', 'title', 'summary', 'body', 'expectedRevision'],
  async execute(args, exec) {
    return saveItem(args, exec)
  },
})

const libraryReadTool = jsonTool({
  name: 'handoff_library_read',
  description: '读取一份真实交接单的完整内容（标题、内容简述、正文、修订号）。id 可以是文件名（如 酒馆.md）或名称（如 酒馆）。只读，不修改文件。',
  properties: {
    id: { type: 'string', description: '要读取的真实交接单文件名或名称，例如 酒馆.md 或 酒馆' },
  },
  required: ['id'],
  async execute(args) {
    return readLibraryItem(await getLibraryDir(), args.id)
  },
})

const librarySaveTool = jsonTool({
  name: 'handoff_library_save',
  description: '保存对真实交接单的修改。必须基于刚读到的 revision；写入前备份当前版本、更新对应索引行；索引或文件被别人改过时拒绝覆盖。只操作这一份交接单。',
  properties: {
    id: { type: 'string', description: '真实交接单文件名（索引里的文件名）' },
    title: { type: 'string', description: '根据更新后的全文重写的新标题（写入正文第一行 H1）' },
    summary: { type: 'string', description: '根据更新后的全文重写的新内容简述（写入索引的现状字段）' },
    content: { type: 'string', description: '不含一级标题的完整 Markdown 正文' },
    expectedRevision: { type: 'string', description: '读取时拿到的 revision 字符串；与当前不一致会拒绝写入' },
  },
  required: ['id', 'title', 'summary', 'content', 'expectedRevision'],
  async execute(args, exec) {
    const lastSessionTitle = sessionTitleOf(activeContext, exec?.agent)
    const lastSessionId = exec?.agent?.id ?? null
    return saveLibraryItem(await getLibraryDir(), args, {
      via: 'handoff',
      lastSessionTitle,
      lastSessionId,
    })
  },
})

const commandDefinition = {
  name: 'handoff',
  description: '总结并更新当前对话绑定的真实交接单；首次用 /handoff <话题名>，同一对话后续可省略，会发起新一轮模型调用并照常计费',
  input: { hint: '[话题名] [本轮补充说明]' },
  async handler({ agent, rawInput }) {
    const raw = String(rawInput ?? '').trim()
    try {
      const libraryDir = await getLibraryDir()
      const index = await readLibraryIndex(libraryDir)
      if (index && index.entries.length > 0) {
        const bindings = await loadLibraryBindings()
        const explicit = findExplicitLibraryTarget(raw, index.entries)
        const boundId = agent?.id ? bindings.sessions?.[agent.id] : undefined
        const entry = explicit?.entry ?? index.entries.find((item) => item.sourceFile === boundId)
        if (!entry) {
          const names = index.entries.map((item) => item.name).join('、')
          return {
            kind: 'error',
            text: `请指定要更新的交接单，例如：/handoff 酒馆。可用：${names}。指定一次后，本对话后续可直接输入 /handoff。`,
          }
        }
        if (explicit) await setLibraryBinding(agent?.id, entry.sourceFile)
        const extra = explicit ? explicit.extra : raw
        const prompt = buildLibraryHandoffPrompt(entry, extra)
        // UserMessage requires a non-empty id and role: 'user'; omitting either breaks later model requests or reload checks.
        await agent.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: prompt }],
          source: { kind: 'handoff' },
        })
        await appendLog({
          type: 'library-command-followup',
          at: new Date().toISOString(),
          sessionId: agent?.id ?? null,
          target: entry.sourceFile,
          rawInput: extra,
          sessionTitle: sessionTitleOf(activeContext, agent),
        })
        return {
          kind: 'success',
          text: `已把《${entry.name}》的更新任务排入当前对话。是否成功以插件实际记录的 revision 为准。`,
        }
      }

      // No real library configured: keep the isolated demonstration path.
      const extra = raw || '这是 /handoff 的演示：请根据读到的全文和本轮补充更新演示交接单。'
      const prompt = [
        '【交接单插件 · 早期预览演示】',
        '这是一次隔离演示。只操作演示条目 probe-0001，不要碰真实交接单，也不要调用 handoff_read / handoff_save 之外的任何工具。',
        '步骤：',
        '1. 调用 handoff_read，id="probe-0001"，读取完整 title、summary、body、revision。',
        '2. 根据读到的完整内容加上“用户补充”，更新完整正文；保留原有重要信息，并根据更新后的全文重写 title 和 summary。',
        '3. 调用 handoff_save，id="probe-0001"，expectedRevision 用第 1 步读到的 revision，提交 title、summary、body。',
        '4. 不再调用其它工具。最终只汇报 handoff_save 返回的实际 revision、title、summary。',
        '用户补充：' + extra,
      ].join('\n')
      // UserMessage requires a non-empty id and role: 'user'; see the real-item followup above.
      await agent.followup({
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: prompt }],
        source: { kind: 'handoff-demo' },
      })
      await appendLog({
        type: 'demo-command-followup',
        at: new Date().toISOString(),
        sessionId: agent?.id ?? null,
        rawInput: extra,
      })
      return {
        kind: 'success',
        text: '已把演示任务排入当前对话。是否成功以插件实际记录的 revision 为准，不以模型口头回复为准。',
      }
    } catch (error) {
      await appendLog({
        type: 'handoff-command-error',
        at: new Date().toISOString(),
        sessionId: agent?.id ?? null,
        rawInput: raw,
        error: errorInfo(error),
      })
      return { kind: 'error', text: '无法启动交接单更新：' + String(error?.message ?? error) }
    }
  },
}

export function apply(ctx) {
  activeContext = ctx
  ctx.effect(() => () => {
    resetLibraryChangeHub()
  })
  ctx.effect(() => ctx.tools.register(readTool))
  ctx.effect(() => ctx.tools.register(saveTool))
  ctx.effect(() => ctx.tools.register(libraryReadTool))
  ctx.effect(() => ctx.tools.register(librarySaveTool))
  ctx.effect(() => ctx.commands.register(commandDefinition))
  ctx.effect(() =>
    ctx.systemPrompt.section({
      name: 'dsh-handoff:library-reading-guide',
      order: ctx.systemPrompt.getSectionOrder('DELIVERABLE_FILE_REFERENCES') - 1,
      interpolate: false,
      text: libraryReadingPromptText,
      retirement: '交接单插件已停用；此前由它提供的交接单开头按需阅读规则不再适用。',
    }),
  )
  ctx.effect(() => {
    const initial = setTimeout(() => void runAutoArchiveSweep(), 1500)
    const timer = setInterval(() => void runAutoArchiveSweep(), 60 * 60 * 1000)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
    }
  })
  // webServer 是可选服务，而且可能在本插件 apply 之后才变成 ACTIVE。
  // 不能只同步读一次 ctx.get('webServer')：DSH 0.3.0-rc.4 启动时这里读到
  // undefined，/handoff/api 就没有注册（面板显示“读取失败：HTTP 404”）。
  // ctx.inject 会等 webServer 就绪后再执行回调；它创建的子 fiber 在服务重启
  // 时自动卸载/重挂，所以路由会跟着重新注册，父插件卸载时也会一起撤下。
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() =>
      webCtx.webServer.register({
        kind: 'prefix',
        path: '/handoff/api',
        auth: 'required',
        handler: async (req, res) => {
          try {
            await handleHandoffApi(req, res)
          } catch (error) {
            sendJson(res, 500, { ok: false, error: errorInfo(error) })
          }
        },
      }),
    )
  })
}

// Internal surface for the repository test suite. DSH never calls this export.
export const __test = {
  archiveLibraryItem,
  archiveStaleLibraryItems,
  buildLibraryReadingPrompt,
  buildLibraryHandoffPrompt,
  commandDefinition,
  composeLibraryBody,
  createLibraryChangeHub,
  findExplicitLibraryTarget,
  getBackupDiff,
  getLibraryConfig,
  getLibraryDir,
  getLibraryChangeHub,
  handleHandoffApi,
  isSafeLibraryFileName,
  libraryRevision,
  listArchivedLibraryItems,
  listLibraryBackupSummaries,
  listLibraryHistory,
  libraryReadingPromptText,
  loadLibraryBindings,
  normalizeLibraryKeywords,
  readLibraryBackupSnapshot,
  readLibraryDirConfig,
  readLibraryIndex,
  readLibraryItem,
  readLibraryItems,
  readLogEvents,
  resetLibraryChangeHub,
  rebuildLibraryIndex,
  restoreArchivedLibraryItem,
  restoreLibraryBackup,
  rotateLogIfNeeded,
  saveLibraryConfig,
  saveLibraryItem,
  searchLibrary,
  splitTitleFromBody,
  analyzeLibraryIndex,
}
