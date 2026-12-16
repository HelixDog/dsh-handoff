import { promises as fs } from 'node:fs'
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

export const inject = ['tools', 'commands']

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

async function appendLog(entry) {
  try {
    await fs.mkdir(path.dirname(LOG_FILE), { recursive: true })
    await fs.appendFile(LOG_FILE, JSON.stringify(entry) + '\n', 'utf8')
  } catch (error) {
    process.stderr.write('[dsh-handoff] log failure: ' + String(error) + '\n')
  }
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

async function getLibraryDir() {
  const fromEnvironment = process.env.DSH_HANDOFF_LIBRARY
  if (typeof fromEnvironment === 'string' && fromEnvironment.trim()) {
    return path.resolve(fromEnvironment.trim())
  }
  try {
    const settings = JSON.parse(await fs.readFile(SETTINGS_FILE, 'utf8'))
    if (typeof settings?.libraryDir === 'string' && settings.libraryDir.trim()) {
      const raw = settings.libraryDir.trim()
      return path.isAbsolute(raw) ? raw : path.resolve(DATA_DIR, raw)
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
  return DEFAULT_LIBRARY_DIR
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

function readLegacyIndexRow(line) {
  const rowMatch = /^- `([^`]+)`\s*\|\s*(.*)$/.exec(line.trim())
  if (!rowMatch) return null
  const sourceFile = rowMatch[1]
  const rest = rowMatch[2]
  const parts = rest.split(' | ')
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

async function readLibraryItems(libraryDir) {
  const indexFile = path.join(libraryDir, '_index.md')
  let indexText
  try {
    indexText = await fs.readFile(indexFile, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }

  const items = []
  let inTopics = false
  for (const line of indexText.split(/\r?\n/)) {
    if (/^##\s+/.test(line)) {
      inTopics = line.includes('话题清单')
      continue
    }
    if (!inTopics) continue
    const row = readLegacyIndexRow(line)
    if (!row) continue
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
    const heading = fileBody === null ? null : /^#\s+(.+)$/m.exec(fileBody)?.[1] ?? null
    items.push({
      id: row.sourceFile,
      seq: items.length + 1,
      name: row.name,
      title: cleanLegacyText(heading) || row.name,
      summary: cleanLegacyText(row.summary) || '（索引里没有现状说明）',
      keywords: row.keywords,
      todo: cleanLegacyText(row.todo),
      updatedAt: legacyTimestampToIso(row.timestamp),
      updatedVia: 'legacy-index',
      lastSessionTitle: null,
      revision: null,
      status: 'active',
      sourceFile: row.sourceFile,
      missing,
    })
  }
  return {
    directory: libraryDir,
    indexFile,
    items,
    missingFiles: items.filter((item) => item.missing).map((item) => item.sourceFile),
  }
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

async function handleHandoffApi(req, res) {
  if (!isSameOriginRequest(req)) {
    sendJson(res, 403, { ok: false, error: 'cross-origin request refused' })
    return
  }
  const pathname = new URL(req.url ?? '/', 'http://dsh.internal').pathname.replace(/\/+$/, '')
  if (req.method === 'GET' && pathname === '/handoff/api/overview') {
    try {
      const libraryDir = await getLibraryDir()
      const library = await readLibraryItems(libraryDir)
      if (library) {
        sendJson(res, 200, {
          ok: true,
          preview: true,
          mode: 'library',
          readOnly: true,
          library: {
            directory: library.directory,
            indexFile: library.indexFile,
            itemCount: library.items.length,
            missingFiles: library.missingFiles,
            readOnly: true,
          },
          items: library.items,
        })
        return
      }
      const doc = await readItem(TEST_ITEM_ID)
      sendJson(res, 200, {
        ok: true,
        preview: true,
        mode: 'demo',
        source: 'isolated demo store',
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

const commandDefinition = {
  name: 'handoff',
  description: '早期预览：让当前对话读取演示交接单、重写标题与简述并调用插件工具保存（会发起新一轮模型调用，可能计费）',
  input: { hint: '[本轮补充说明]' },
  async handler({ agent, rawInput }) {
    const extra = String(rawInput ?? '').trim() || '这是 /handoff 的演示：请根据读到的全文和本轮补充更新演示交接单。'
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
    try {
      await agent.followup({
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
        type: 'demo-command-error',
        at: new Date().toISOString(),
        sessionId: agent?.id ?? null,
        error: errorInfo(error),
      })
      return { kind: 'error', text: '无法启动演示：' + String(error?.message ?? error) }
    }
  },
}

export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(readTool))
  ctx.effect(() => ctx.tools.register(saveTool))
  ctx.effect(() => ctx.commands.register(commandDefinition))
  const webServer = ctx.get('webServer')
  if (webServer) {
    ctx.effect(() =>
      webServer.register({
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
  }
}
