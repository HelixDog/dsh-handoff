import { after, afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

// All tests use synthetic handoff data in a temporary directory. No personal
// handoff file and no user ~/.dsh data is read or written.
const testDir = path.dirname(fileURLToPath(import.meta.url))
const repoDir = path.resolve(testDir, '..')
const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-handoff-test-'))
const dataDir = path.join(root, 'data')
process.env.DSH_HANDOFF_DATA_DIR = dataDir
delete process.env.DSH_HANDOFF_LIBRARY
const mod = await import(pathToFileURL(path.join(repoDir, 'index.js')).href)
const { __test: api } = mod

const row = (file, options = {}) => {
  const keywords = options.keywords ?? '标签'
  const summary = options.summary ?? '内容涵盖：摘要。'
  const todo = options.todo ?? ''
  const timestamp = options.timestamp ?? '2026-12-17 12:00'
  return `- \`${file}\` | 关键词：${keywords} | 现状：${summary} | 待办：${todo} | ${timestamp}`
}

const defaultFiles = {
  'alpha.md': '# Alpha 标题\n\n## 一、Alpha 内容\nalpha 正文 苹果。\n',
  'beta.md': '# Beta 标题\n\n## 二、Beta 内容\nbeta 正文 香蕉。\n',
}

async function makeLibrary(name, options = {}) {
  const dir = path.join(root, 'libraries', name)
  await mkdir(dir, { recursive: true })
  const rows =
    options.rows ??
    [
      row('alpha.md', { keywords: '标签A、标签B', summary: '内容涵盖：Alpha 摘要。' }),
      row('beta.md', { keywords: '标签B、标签C', summary: '内容涵盖：Beta 摘要。', timestamp: '2026-12-17 11:00' }),
    ]
  const indexText =
    options.indexText ??
    ['# 交接单总目录', '', '> 最后更新：2026-12-17 12:00', '', '## 话题清单', '', ...rows, '', '## 说明', '', '测试用索引。', ''].join(
      '\n',
    )
  await writeFile(path.join(dir, '_index.md'), indexText, 'utf8')
  for (const [file, body] of Object.entries({ ...defaultFiles, ...(options.files ?? {}) })) {
    await writeFile(path.join(dir, file), body, 'utf8')
  }
  return dir
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

beforeEach(async () => {
  await rm(dataDir, { recursive: true, force: true })
  await rm(path.join(root, 'libraries'), { recursive: true, force: true })
  await mkdir(dataDir, { recursive: true })
  delete process.env.DSH_HANDOFF_LIBRARY
})

afterEach(() => {
  delete process.env.DSH_HANDOFF_LIBRARY
})

after(async () => {
  await rm(root, { recursive: true, force: true })
})

test('读取索引并过滤不安全文件名', async () => {
  assert.equal(api.isSafeLibraryFileName('话题.md'), true)
  assert.equal(api.isSafeLibraryFileName('a b.md'), true)
  assert.equal(api.isSafeLibraryFileName('../evil.md'), false)
  assert.equal(api.isSafeLibraryFileName('sub/a.md'), false)
  assert.equal(api.isSafeLibraryFileName('_index.md'), false)
  assert.equal(api.isSafeLibraryFileName('a.txt'), false)

  const lib = await makeLibrary('unsafe-index', {
    rows: [
      row('alpha.md', { keywords: '标签A' }),
      row('../evil.md', { keywords: '坏文件' }),
    ],
  })
  const index = await api.readLibraryIndex(lib)
  assert.deepEqual(index.entries.map((entry) => entry.sourceFile), ['alpha.md'])
  const check = await api.analyzeLibraryIndex(lib)
  assert.equal(check.issues.some((issue) => issue.code === 'malformed-row'), true)
  assert.equal(check.healthy, false)
})

test('编辑保存：写前备份、关键词、revision 冲突与差异', async () => {
  const lib = await makeLibrary('edit')
  const original = await api.readLibraryItem(lib, 'alpha.md')
  const beforeBackupNames = await api.listLibraryBackupSummaries('alpha.md')
  assert.equal(beforeBackupNames.length, 0)

  await assert.rejects(
    () =>
      api.saveLibraryItem(lib, {
        id: 'alpha.md',
        title: 'Alpha 新标题',
        summary: '内容涵盖：Alpha 新摘要。',
        content: '新的 alpha 正文。',
        expectedRevision: 'stale-revision',
      }),
    (error) => error.statusCode === 409,
  )

  const saved = await api.saveLibraryItem(lib, {
    id: 'alpha.md',
    title: 'Alpha 新标题',
    summary: '内容涵盖：Alpha 新摘要。',
    content: '新的 alpha 正文。\n第二行。',
    keywords: ['标签A', '新标签', '新标签'],
    expectedRevision: original.revision,
  })
  assert.equal(saved.ok, true)
  assert.equal(saved.title, 'Alpha 新标题')
  const edited = await api.readLibraryItem(lib, 'alpha.md')
  assert.equal(edited.title, 'Alpha 新标题')
  assert.equal(edited.summary, '内容涵盖：Alpha 新摘要。')
  assert.deepEqual(edited.keywords, ['标签A', '新标签'])
  assert.equal(edited.updatedVia, 'panel')
  assert.match(edited.content, /新的 alpha 正文/)
  assert.notEqual(edited.revision, original.revision)

  const backups = await api.listLibraryBackupSummaries('alpha.md')
  assert.equal(backups.length, 1)
  assert.equal(backups[0].reason, 'before-save')
  const diff = await api.getBackupDiff(lib, { id: 'alpha.md', name: backups[0].name })
  assert.equal(diff.title.changed, true)
  assert.equal(diff.summary.changed, true)
  assert.equal(diff.keywords.changed, true)
  assert.ok(diff.body.summary.added > 0)
  assert.ok(diff.body.lines.some((line) => line.op === 'add' && line.text.includes('新的 alpha 正文')))

  const restored = await api.restoreLibraryBackup(lib, {
    id: 'alpha.md',
    backup: backups[0].name,
    expectedRevision: edited.revision,
  })
  assert.equal(restored.ok, true)
  const restoredItem = await api.readLibraryItem(lib, 'alpha.md')
  assert.equal(restoredItem.title, original.title)
  assert.equal(restoredItem.summary, original.summary)
  assert.deepEqual(restoredItem.keywords, original.keywords)
  assert.equal(restoredItem.content.trim(), original.content.trim())
  assert.equal(restoredItem.updatedVia, 'restore')
})

test('归档、恢复归档与自动归档', async () => {
  const lib = await makeLibrary('archive')
  const beta = await api.readLibraryItem(lib, 'beta.md')
  await api.archiveLibraryItem(lib, {
    id: 'beta.md',
    expectedRevision: beta.revision,
    reason: 'manual',
    now: new Date('2026-12-17T05:00:00Z'),
  })
  assert.equal((await api.readLibraryIndex(lib)).entries.some((entry) => entry.sourceFile === 'beta.md'), false)
  let archived = await api.listArchivedLibraryItems()
  assert.equal(archived.length, 1)
  assert.equal(archived[0].id, 'beta.md')
  assert.equal(archived[0].archiveReason, 'manual')

  await api.restoreArchivedLibraryItem(lib, { id: 'beta.md' })
  const restored = await api.readLibraryItem(lib, 'beta.md')
  assert.equal(restored.updatedAt, beta.updatedAt)
  assert.equal(restored.title, beta.title)
  const archiveFile = await readJson(path.join(dataDir, 'library-archive.json'))
  assert.equal(Object.keys(archiveFile.items).length, 0)
  const state = await readJson(path.join(dataDir, 'library-state.json'))
  assert.ok(state.items['beta.md'].reactivatedAt)
  archived = await api.listArchivedLibraryItems()
  assert.equal(archived.length, 0)

  const stale = await makeLibrary('stale', {
    rows: [
      row('old.md', { keywords: '旧', summary: '内容涵盖：旧摘要。', timestamp: '2025-01-01 00:00' }),
      row('new.md', { keywords: '新', summary: '内容涵盖：新摘要。', timestamp: '2026-12-16 00:00' }),
    ],
    files: {
      'old.md': '# Old\n\n旧正文。\n',
      'new.md': '# New\n\n新正文。\n',
    },
  })
  const auto = await api.archiveStaleLibraryItems(stale, { now: new Date('2026-12-17T05:00:00Z') })
  assert.deepEqual(auto.archived, ['old.md'])
  const staleIndex = await api.readLibraryIndex(stale)
  assert.deepEqual(staleIndex.entries.map((entry) => entry.sourceFile), ['new.md'])
})

test('索引校验与重建：补缺行、去重复/归档、健康时 no-op', async () => {
  const healthy = await makeLibrary('healthy-index')
  const noop = await api.rebuildLibraryIndex(healthy)
  assert.equal(noop.changed, false)
  assert.equal((await api.analyzeLibraryIndex(healthy)).healthy, true)

  const lib = await makeLibrary('broken-index', {
    rows: [
      row('alpha.md', { summary: '内容涵盖：Alpha 摘要。' }),
      row('alpha.md', { summary: '内容涵盖：重复摘要。' }),
      row('beta.md', { summary: '内容涵盖：Beta 摘要。' }),
    ],
    files: {
      'gamma.md': '# Gamma\n\nGamma 正文。\n',
    },
  })
  const betaRow = row('beta.md', { summary: '内容涵盖：Beta 摘要。' })
  await writeFile(
    path.join(dataDir, 'library-archive.json'),
    JSON.stringify(
      {
        version: 1,
        items: {
          'beta.md': {
            id: 'beta.md',
            name: 'beta',
            title: 'Beta 标题',
            summary: '内容涵盖：Beta 摘要。',
            keywords: ['标签'],
            timestamp: '2026-12-17 11:00',
            indexLine: betaRow,
            indexLineNumber: 3,
            archivedAt: '2026-12-17T05:00:00.000Z',
            reason: 'manual',
            updatedVia: 'legacy-index',
          },
        },
      },
      null,
      2,
    ),
    'utf8',
  )
  const before = await api.analyzeLibraryIndex(lib)
  assert.equal(before.healthy, false)
  assert.ok(before.issues.some((issue) => issue.code === 'duplicate-row'))
  assert.ok(before.issues.some((issue) => issue.code === 'archived-in-index'))
  assert.ok(before.issues.some((issue) => issue.code === 'missing-index-row'))

  const rebuilt = await api.rebuildLibraryIndex(lib)
  assert.equal(rebuilt.changed, true)
  assert.deepEqual(rebuilt.added, ['gamma.md'])
  assert.deepEqual(rebuilt.removed.sort(), ['beta.md'])
  const after = await api.analyzeLibraryIndex(lib)
  assert.equal(after.healthy, true)
  assert.equal(after.activeCount, 2)
  assert.equal(after.indexEntryCount, 2)
  assert.ok(rebuilt.backup)
  const indexBackups = await readdir(path.join(dataDir, 'library-index-backups'))
  assert.ok(indexBackups.some((name) => name.endsWith('-index.md')))
})

test('全文搜索与操作历史', async () => {
  const lib = await makeLibrary('search-history')
  const alpha = await api.readLibraryItem(lib, 'alpha.md')
  await api.saveLibraryItem(lib, {
    id: 'alpha.md',
    title: alpha.title,
    summary: alpha.summary,
    content: 'alpha 正文 苹果 特殊词蓝莓。',
    keywords: ['标签A', '蓝莓标签'],
    expectedRevision: alpha.revision,
  })
  const beta = await api.readLibraryItem(lib, 'beta.md')
  await api.archiveLibraryItem(lib, {
    id: 'beta.md',
    expectedRevision: beta.revision,
    reason: 'manual',
  })

  const bodySearch = await api.searchLibrary(lib, '蓝莓')
  assert.equal(bodySearch.hits.length, 1)
  assert.equal(bodySearch.hits[0].id, 'alpha.md')
  assert.equal(bodySearch.hits[0].archived, false)

  const andSearch = await api.searchLibrary(lib, '标签A 蓝莓')
  assert.deepEqual(andSearch.hits.map((hit) => hit.id), ['alpha.md'])

  const archivedSearch = await api.searchLibrary(lib, 'Beta 摘要')
  assert.equal(archivedSearch.hits.length, 1)
  assert.equal(archivedSearch.hits[0].id, 'beta.md')
  assert.equal(archivedSearch.hits[0].archived, true)

  const history = await api.listLibraryHistory({ limit: 30 })
  assert.ok(history.events.some((event) => event.kind === 'save' && event.itemId === 'alpha.md'))
  assert.ok(history.events.some((event) => event.kind === 'archive' && event.itemId === 'beta.md'))
  const filtered = await api.listLibraryHistory({ limit: 30, itemId: 'beta.md' })
  assert.ok(filtered.events.length >= 1)
  assert.ok(filtered.events.every((event) => event.itemId === 'beta.md'))
})

test('配置引导：保存、验证、备份与环境变量覆盖', async () => {
  const first = await makeLibrary('config-first')
  const second = await makeLibrary('config-second')
  const initial = await api.getLibraryConfig()
  assert.equal(initial.source, 'default')
  assert.equal(initial.envOverride, false)

  const saved = await api.saveLibraryConfig(first)
  assert.equal(saved.ok, true)
  assert.equal(saved.source, 'settings')
  assert.equal(saved.hasIndex, true)
  assert.equal(saved.activeCount, 2)
  assert.equal(saved.settingsBackup, null)
  assert.equal(await api.getLibraryDir(), scriptedResolved(first))
  const settings = await readJson(path.join(dataDir, 'settings.json'))
  assert.equal(settings.libraryDir, scriptedResolved(first))

  const savedSecond = await api.saveLibraryConfig(second)
  assert.equal(savedSecond.libraryDir, scriptedResolved(second))
  assert.ok(savedSecond.settingsBackup)
  const settingBackups = await readdir(path.join(dataDir, 'library-settings-backups'))
  assert.ok(settingBackups.includes(savedSecond.settingsBackup))

  await assert.rejects(() => api.saveLibraryConfig('relative/path'), (error) => error.statusCode === 400)
  await assert.rejects(
    () => api.saveLibraryConfig(path.join(root, 'missing-directory')),
    (error) => error.statusCode === 400,
  )
  const emptyDir = path.join(root, 'empty-directory')
  await mkdir(emptyDir, { recursive: true })
  await assert.rejects(() => api.saveLibraryConfig(emptyDir), (error) => error.statusCode === 400)
  const badIndexDir = path.join(root, 'bad-index')
  await mkdir(badIndexDir, { recursive: true })
  await writeFile(path.join(badIndexDir, '_index.md'), '# 不是交接单\n\n没有话题清单。\n', 'utf8')
  await assert.rejects(() => api.saveLibraryConfig(badIndexDir), (error) => error.statusCode === 400)

  process.env.DSH_HANDOFF_LIBRARY = first
  await assert.rejects(() => api.saveLibraryConfig(second), (error) => error.statusCode === 409)
  const overridden = await api.getLibraryConfig()
  assert.equal(overridden.envOverride, true)
  assert.equal(overridden.source, 'environment')
  delete process.env.DSH_HANDOFF_LIBRARY

  const history = await api.listLibraryHistory({ limit: 20 })
  assert.ok(history.events.some((event) => event.kind === 'config' && event.libraryDir === scriptedResolved(second)))
})

test('列表、单条读取与归档条目携带来源会话 id，供客户端打开来源对话', async () => {
  const lib = await makeLibrary('session-source-fields')
  const initial = await api.readLibraryItems(lib)
  assert.equal(initial.items.find((item) => item.id === 'alpha.md').lastSessionId, null)

  const alpha = await api.readLibraryItem(lib, 'alpha.md')
  const saved = await api.saveLibraryItem(
    lib,
    {
      id: 'alpha.md',
      title: alpha.title,
      summary: alpha.summary,
      content: alpha.content,
      expectedRevision: alpha.revision,
    },
    { via: 'handoff', lastSessionTitle: 'Alpha 来源对话', lastSessionId: 'session-alpha-001' },
  )
  assert.equal(saved.ok, true)

  const listed = await api.readLibraryItems(lib)
  const listedAlpha = listed.items.find((item) => item.id === 'alpha.md')
  assert.equal(listedAlpha.lastSessionTitle, 'Alpha 来源对话')
  assert.equal(listedAlpha.lastSessionId, 'session-alpha-001')
  assert.equal(listed.items.find((item) => item.id === 'beta.md').lastSessionId, null)

  const single = await api.readLibraryItem(lib, 'alpha.md')
  assert.equal(single.lastSessionTitle, 'Alpha 来源对话')
  assert.equal(single.lastSessionId, 'session-alpha-001')

  const archived = await api.archiveLibraryItem(lib, {
    id: 'alpha.md',
    expectedRevision: saved.revision,
    reason: 'manual',
  })
  assert.equal(archived.archived.lastSessionTitle, 'Alpha 来源对话')
  assert.equal(archived.archived.lastSessionId, 'session-alpha-001')
  const archivedList = await api.listArchivedLibraryItems()
  assert.equal(archivedList.find((item) => item.id === 'alpha.md').lastSessionId, 'session-alpha-001')
})

test('操作日志轮转：超过阈值保留旧文件，历史仍可读取前后两份', async () => {
  const logDir = path.join(dataDir, 'logs')
  await mkdir(logDir, { recursive: true })
  const logFile = path.join(logDir, 'host-events.jsonl')
  const oldEvent = {
    type: 'library-save',
    at: '2027-01-01T00:00:00.000Z',
    itemId: 'alpha.md',
    timestamp: '2027-01-01 08:00',
  }
  await writeFile(logFile, JSON.stringify(oldEvent) + '\n' + 'x'.repeat(80) + '\n', 'utf8')
  assert.equal(await api.rotateLogIfNeeded(40), true)
  assert.ok((await stat(logFile + '.1')).size > 40)
  assert.equal(
    await stat(logFile).then(
      () => true,
      () => false,
    ),
    false,
  )

  const newEvent = {
    type: 'library-save',
    at: '2027-01-01T01:00:00.000Z',
    itemId: 'beta.md',
    timestamp: '2027-01-01 09:00',
  }
  await writeFile(logFile, JSON.stringify(newEvent) + '\n', 'utf8')
  assert.deepEqual((await api.readLogEvents()).map((event) => event.itemId), ['alpha.md', 'beta.md'])
  const history = await api.listLibraryHistory({ limit: 10 })
  assert.deepEqual(history.events.map((event) => event.itemId), ['beta.md', 'alpha.md'])
  assert.equal(await api.rotateLogIfNeeded(1024 * 1024), false)
})

test('安全边界：换行/竖线、备份路径穿越、非法归档记录', async () => {
  const lib = await makeLibrary('security')
  const alpha = await api.readLibraryItem(lib, 'alpha.md')
  const base = {
    id: 'alpha.md',
    title: alpha.title,
    summary: alpha.summary,
    content: alpha.content,
    expectedRevision: alpha.revision,
  }
  await assert.rejects(
    () => api.saveLibraryItem(lib, { ...base, summary: '第一行\n第二行' }),
    (error) => error.statusCode === 400,
  )
  await assert.rejects(
    () => api.saveLibraryItem(lib, { ...base, summary: '左边 | 右边' }),
    (error) => error.statusCode === 400,
  )
  await assert.rejects(
    () => api.saveLibraryItem(lib, { ...base, title: '标题\n换行' }),
    (error) => error.statusCode === 400,
  )
  await assert.rejects(
    () => api.saveLibraryItem(lib, { ...base, keywords: ['好标签', '坏|标签'] }),
    (error) => error.statusCode === 400,
  )
  const unchanged = await api.readLibraryItem(lib, 'alpha.md')
  assert.equal(unchanged.revision, alpha.revision)

  await assert.rejects(
    () => api.readLibraryBackupSnapshot('alpha.md', '../evil.json'),
    (error) => error.statusCode === 400,
  )
  await assert.rejects(
    () => api.readLibraryBackupSnapshot('../evil.md', 'fake.json'),
    (error) => error.statusCode === 400,
  )

  await writeFile(
    path.join(dataDir, 'library-archive.json'),
    JSON.stringify(
      {
        version: 1,
        items: {
          '../evil.md': {
            id: '../evil.md',
            indexLine: row('../evil.md'),
          },
        },
      },
      null,
      2,
    ),
    'utf8',
  )
  const archived = await api.listArchivedLibraryItems()
  assert.equal(archived.length, 0)
  await assert.rejects(
    () => api.restoreArchivedLibraryItem(lib, { id: '../evil.md' }),
    (error) => error.statusCode === 400,
  )
})

test('/handoff 中间层：目标匹配、会话绑定与 UserMessage id/role', async () => {
  const lib = await makeLibrary('command')
  process.env.DSH_HANDOFF_LIBRARY = lib
  const messages = []
  const agent = {
    id: 'session-test',
    session: 'session-test',
    followup: async (message) => {
      messages.push(message)
    },
  }

  const first = await api.commandDefinition.handler({ agent, rawInput: 'alpha 补充一点今天的情况' })
  assert.equal(first.kind, 'success')
  assert.equal(messages.length, 1)
  assert.equal(typeof messages[0].id, 'string')
  assert.ok(messages[0].id.length > 0)
  assert.equal(messages[0].role, 'user')
  assert.equal(messages[0].source.kind, 'handoff')
  assert.match(messages[0].content[0].text, /handoff_library_read/)
  assert.match(messages[0].content[0].text, /alpha\.md/)
  assert.match(messages[0].content[0].text, /补充一点今天的情况/)
  const bindings = await api.loadLibraryBindings()
  assert.equal(bindings.sessions['session-test'], 'alpha.md')

  const second = await api.commandDefinition.handler({ agent, rawInput: '继续补充' })
  assert.equal(second.kind, 'success')
  assert.equal(messages.length, 2)
  assert.equal(typeof messages[1].id, 'string')
  assert.ok(messages[1].id.length > 0)
  assert.notEqual(messages[0].id, messages[1].id)
  assert.equal(messages[1].role, 'user')
  assert.match(messages[1].content[0].text, /alpha\.md/)
  assert.match(messages[1].content[0].text, /继续补充/)

  const unknown = await api.commandDefinition.handler({ agent: { id: 'other-session', followup: async () => {} }, rawInput: '不存在的话题' })
  assert.equal(unknown.kind, 'error')
})

test('/handoff 演示路径的 followup 也带非空 id 与 role', async () => {
  process.env.DSH_HANDOFF_LIBRARY = path.join(root, 'missing-library-for-demo')
  const messages = []
  const agent = {
    id: 'session-demo',
    session: 'session-demo',
    followup: async (message) => {
      messages.push(message)
    },
  }
  const result = await api.commandDefinition.handler({ agent, rawInput: '演示更新' })
  assert.equal(result.kind, 'success')
  assert.equal(messages.length, 1)
  assert.equal(typeof messages[0].id, 'string')
  assert.ok(messages[0].id.length > 0)
  assert.equal(messages[0].role, 'user')
  assert.equal(messages[0].source.kind, 'handoff-demo')
  assert.ok(Array.isArray(messages[0].content))
  assert.equal(messages[0].content[0].type, 'text')
})

test('开头按需阅读规则由插件系统提示提供，并使用当前配置的交接单目录', async () => {
  const lib = await makeLibrary('reading-prompt')
  process.env.DSH_HANDOFF_LIBRARY = lib
  const expectedIndex = path.join(lib, '_index.md')
  const prompt = api.libraryReadingPromptText()
  assert.match(prompt, /dsh-handoff 插件/)
  assert.match(prompt, /第一句话/)
  assert.match(prompt, /「继续」「上次」「交接单」/)
  assert.match(prompt, /先用 read 工具读总目录/)
  assert.match(prompt, /其它话题不读/)
  assert.match(prompt, /对不上号就先问/)
  assert.match(prompt, /明显是新问题或随口闲聊就不读/)
  assert.ok(prompt.includes(expectedIndex))

  delete process.env.DSH_HANDOFF_LIBRARY
  await writeFile(path.join(dataDir, 'settings.json'), JSON.stringify({ libraryDir: lib }), 'utf8')
  assert.ok(api.libraryReadingPromptText().includes(expectedIndex))

  const sections = []
  const disposers = []
  const injected = []
  const fakeSystemPrompt = {
    section(definition) {
      sections.push(definition)
      return () => {}
    },
    getSectionOrder(name) {
      assert.equal(name, 'DELIVERABLE_FILE_REFERENCES')
      return 9000
    },
  }
  const fakeCtx = {
    systemPrompt: fakeSystemPrompt,
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    get(name) {
      return name === 'systemPrompt' ? fakeSystemPrompt : undefined
    },
    inject(deps, callback) {
      injected.push({ deps, callback })
    },
    tools: { register: () => () => {} },
    commands: { register: () => () => {} },
  }
  mod.apply(fakeCtx)
  try {
    assert.equal(sections.length, 1)
    assert.equal(sections[0].name, 'dsh-handoff:library-reading-guide')
    assert.equal(sections[0].order, 8999)
    assert.equal(sections[0].interpolate, false)
    assert.equal(typeof sections[0].retirement, 'string')
    assert.ok(sections[0].text().includes(expectedIndex))
    assert.deepEqual(injected.map(({ deps }) => deps), [['webServer']])
  } finally {
    for (const dispose of disposers) dispose()
  }

  assert.equal(api.buildLibraryReadingPrompt(path.join(root, 'missing-library')), '')
})

test('webServer 晚于插件就绪时，交接单 API 等它可用后再注册并随服务卸载', () => {
  const calls = []
  const routes = []
  const fakeWebServer = {
    register(route) {
      routes.push(route)
      return () => {
        const index = routes.indexOf(route)
        if (index !== -1) routes.splice(index, 1)
      }
    },
  }
  const pluginDisposers = []
  const fakeCtx = {
    systemPrompt: {
      section: () => () => {},
      getSectionOrder: () => 9000,
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') pluginDisposers.push(dispose)
      return dispose
    },
    tools: { register: () => () => {} },
    commands: { register: () => () => {} },
    inject(deps, callback) {
      calls.push({ deps, callback })
    },
    // 模拟 DSH 0.3.0-rc.4：apply 时 webServer 还没有变成 ACTIVE。
    // 旧写法只读一次 ctx.get('webServer') 就会永远错过它。
    get() {
      return undefined
    },
  }
  mod.apply(fakeCtx)
  try {
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].deps, ['webServer'])
    assert.equal(routes.length, 0)

    // Cordis 会等 webServer ACTIVE 后再运行 ctx.inject 的回调。
    const childDisposers = []
    const webCtx = {
      webServer: fakeWebServer,
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') childDisposers.push(dispose)
        return dispose
      },
    }
    calls[0].callback(webCtx)
    assert.equal(routes.length, 1)
    assert.equal(routes[0].kind, 'prefix')
    assert.equal(routes[0].path, '/handoff/api')
    assert.equal(routes[0].auth, 'required')
    assert.equal(typeof routes[0].handler, 'function')

    for (const dispose of childDisposers.splice(0)) dispose()
    assert.equal(routes.length, 0)

    // 服务重启后 Cordis 会再次运行同一个回调；路由能重新挂上，也不留旧路由。
    calls[0].callback(webCtx)
    assert.equal(routes.length, 1)
    while (childDisposers.length) childDisposers.pop()()
    assert.equal(routes.length, 0)
  } finally {
    while (pluginDisposers.length) pluginDisposers.pop()()
  }
})

test('apply 向宿主注册 4 个工具、1 个命令、提示段与 webServer 路由，并全部可注销', () => {
  const tools = []
  const commands = []
  const sections = []
  const routes = []
  const injected = []
  const pluginDisposers = []
  const fakeCtx = {
    systemPrompt: {
      section(definition) {
        sections.push(definition)
        return () => {
          const index = sections.indexOf(definition)
          if (index !== -1) sections.splice(index, 1)
        }
      },
      getSectionOrder(name) {
        assert.equal(name, 'DELIVERABLE_FILE_REFERENCES')
        return 9000
      },
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') pluginDisposers.push(dispose)
      return dispose
    },
    tools: {
      register(tool) {
        tools.push(tool)
        return () => {
          const index = tools.indexOf(tool)
          if (index !== -1) tools.splice(index, 1)
        }
      },
    },
    commands: {
      register(definition) {
        commands.push(definition)
        return () => {
          const index = commands.indexOf(definition)
          if (index !== -1) commands.splice(index, 1)
        }
      },
    },
    inject(deps, callback) {
      injected.push({ deps, callback })
    },
    get() {
      return undefined
    },
  }
  mod.apply(fakeCtx)
  try {
    assert.deepEqual(tools.map((tool) => tool.name), [
      'handoff_read',
      'handoff_save',
      'handoff_library_read',
      'handoff_library_save',
    ])
    for (const tool of tools) {
      assert.equal(typeof tool.description, 'string')
      assert.equal(tool.parameters.type, 'object')
      assert.equal(typeof tool.execute, 'function')
      assert.equal(typeof tool.output.render, 'function')
      assert.deepEqual(tool.output.schema, { type: 'string' })
    }
    assert.deepEqual(commands.map((command) => command.name), ['handoff'])
    assert.equal(typeof commands[0].input.hint, 'string')
    assert.equal(typeof commands[0].handler, 'function')
    assert.deepEqual(sections.map((section) => section.name), ['dsh-handoff:library-reading-guide'])
    assert.equal(sections[0].order, 8999)
    assert.equal(typeof sections[0].text, 'function')
    assert.deepEqual(injected.map(({ deps }) => deps), [['webServer']])

    const childDisposers = []
    const webCtx = {
      webServer: {
        register(route) {
          routes.push(route)
          return () => {
            const index = routes.indexOf(route)
            if (index !== -1) routes.splice(index, 1)
          }
        },
      },
      effect(fn) {
        const dispose = fn()
        if (typeof dispose === 'function') childDisposers.push(dispose)
        return dispose
      },
    }
    injected[0].callback(webCtx)
    assert.equal(routes.length, 1)
    assert.equal(routes[0].path, '/handoff/api')
    assert.equal(routes[0].auth, 'required')
    while (childDisposers.length) childDisposers.pop()()
    while (pluginDisposers.length) pluginDisposers.pop()()
    assert.equal(tools.length, 0)
    assert.equal(commands.length, 0)
    assert.equal(sections.length, 0)
    assert.equal(routes.length, 0)
  } finally {
    while (pluginDisposers.length) pluginDisposers.pop()()
  }
})

test('Client 文件夹选择器在点击时才解析 uiWorkspace，服务晚到仍可用', async () => {
  const source = await readFile(path.join(repoDir, 'client.js'), 'utf8')
  let definition
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(value) {
          definition = value
        },
      },
    },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.equal(definition.id, 'dsh-handoff')
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
  }
  const plugin = definition.factory((name) => {
    assert.equal(name, 'react')
    return React
  })
  assert.deepEqual([...plugin.inject], ['slots'])

  let uiWorkspace
  let lookups = 0
  let mainComponent = null
  const ctx = {
    get(name) {
      assert.equal(name, 'uiWorkspace')
      lookups += 1
      return uiWorkspace
    },
    slots: {
      inject(name, callback) {
        assert.ok(['main', 'sidebar.panellist'].includes(name))
        callback()
      },
      register(meta, component) {
        if (meta.name === 'main') mainComponent = component
      },
    },
  }
  plugin.apply(ctx)
  assert.equal(lookups, 0, 'apply() 不应同步读取尚未就绪的 uiWorkspace')
  assert.ok(mainComponent, '主面板 slot 应已注册')

  const element = mainComponent({ marker: 'prop' })
  assert.equal(element.props.marker, 'prop')
  assert.equal(typeof element.props.pickDirectory, 'function')

  await assert.rejects(() => element.props.pickDirectory(), /没有提供文件夹选择器/)
  assert.equal(lookups, 1)

  let calls = 0
  uiWorkspace = {
    pickDirectory() {
      calls += 1
      return Promise.resolve('D:/synthetic/target')
    },
  }
  assert.equal(await element.props.pickDirectory(), 'D:/synthetic/target')
  assert.equal(calls, 1)
  assert.equal(lookups, 2, '每次点击都应重新解析服务')
})

test('Client 检索增强：打开来源对话，继续话题只预填草稿、不自动发送', async () => {
  const { plugin } = await loadClientPluginForTest()
  let workspace
  let lookups = 0
  let mainComponent = null
  const ctx = {
    get(name) {
      assert.equal(name, 'uiWorkspace')
      lookups += 1
      return workspace
    },
    slots: {
      inject(name, callback) {
        assert.ok(['main', 'sidebar.panellist'].includes(name))
        callback()
      },
      register(meta, component) {
        if (meta.name === 'main') mainComponent = component
      },
    },
  }
  plugin.apply(ctx)
  assert.equal(lookups, 0)
  const element = mainComponent({})
  assert.equal(typeof element.props.openSourceConversation, 'function')
  assert.equal(typeof element.props.continueTopic, 'function')

  assert.throws(() => element.props.openSourceConversation('session-1'), /不支持打开来源对话/)
  assert.throws(() => element.props.continueTopic({ id: 'alpha.md', title: 'Alpha' }), /不支持从面板新建对话/)

  const opened = []
  const started = []
  workspace = {
    openSession(sessionId) {
      opened.push(sessionId)
    },
    startSession(...args) {
      started.push(args)
    },
  }
  element.props.openSourceConversation('session-123')
  assert.deepEqual(opened, ['session-123'])
  assert.throws(() => element.props.openSourceConversation('   '), /没有记录来源对话/)

  element.props.continueTopic({ id: 'alpha.md', title: 'Alpha 标题', name: 'Alpha' })
  assert.equal(started.length, 1)
  assert.equal(started[0].length, 2)
  assert.equal(started[0][0], undefined)
  const options = started[0][1]
  assert.deepEqual(Object.keys(options).sort(), ['prompt', 'whenDraftExists'])
  assert.equal(options.whenDraftExists, 'append')
  assert.match(options.prompt, /《Alpha 标题》/)
  assert.match(options.prompt, /alpha\.md/)
  assert.match(options.prompt, /_index\.md/)
  assert.match(options.prompt, /不要修改交接单/)
  assert.match(options.prompt, /不要读其他话题/)

  element.props.continueTopic({ id: 'beta.md' })
  assert.match(started[1][1].prompt, /《beta\.md》/)
})

async function loadClientPluginForTest() {
  const source = await readFile(path.join(repoDir, 'client.js'), 'utf8')
  let definition
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(value) {
          definition = value
        },
      },
    },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.equal(definition.id, 'dsh-handoff')
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
  }
  const plugin = definition.factory((name) => {
    assert.equal(name, 'react')
    return React
  })
  assert.deepEqual([...plugin.inject], ['slots'])
  return { plugin }
}

test('跨窗口同步：文件监听中心在内容变化时唤醒等待者', async () => {
  const hub = api.createLibraryChangeHub()
  const lib = await makeLibrary('watch-hub')
  try {
    hub.ensureWatched([lib])
    const since = hub.version
    const pending = hub.waitForChange(since, { timeoutMs: 4000 })
    await new Promise((resolve) => setTimeout(resolve, 250))
    await writeFile(path.join(lib, 'alpha.md'), '# Alpha 标题\n\n被外部改了一下。\n', 'utf8')
    const result = await pending
    assert.equal(result.changed, true)
    assert.ok(result.version > since)
    const stale = await hub.waitForChange(since, { timeoutMs: 100 })
    assert.equal(stale.changed, true)
    const timedOut = await hub.waitForChange(hub.version, { timeoutMs: 120 })
    assert.equal(timedOut.changed, false)
  } finally {
    hub.close()
  }
})

test('跨窗口同步：/handoff/api/watch 长轮询在文件改动后返回 changed', async () => {
  const lib = await makeLibrary('watch-route')
  process.env.DSH_HANDOFF_LIBRARY = lib
  const { createServer } = await import('node:http')
  const server = createServer((req, res) => {
    void api.handleHandoffApi(req, res)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  const abort = new AbortController()
  try {
    const initial = await fetch(base + '/handoff/api/watch').then((response) => response.json())
    assert.equal(initial.ok, true)
    assert.equal(initial.changed, false)
    assert.equal(typeof initial.version, 'number')

    const pending = fetch(base + '/handoff/api/watch?since=' + initial.version, {
      signal: abort.signal,
    }).then((response) => response.json())
    await new Promise((resolve) => setTimeout(resolve, 400))
    await writeFile(path.join(lib, 'alpha.md'), '# Alpha 标题\n\n从另一个窗口改的。\n', 'utf8')
    const result = await pending
    assert.equal(result.ok, true)
    assert.equal(result.changed, true)
    assert.ok(result.version > initial.version)
  } finally {
    abort.abort()
    api.resetLibraryChangeHub()
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
})

function scriptedResolved(value) {
  // saveLibraryConfig stores the normalized path with forward slashes.
  return path.resolve(value).replace(/\\/g, '/')
}
