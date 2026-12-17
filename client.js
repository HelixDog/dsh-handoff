window.__ModuleLoader__.load({
  id: 'dsh-handoff',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useState } = React

    function HandoffIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('rect', { x: 5, y: 3, width: 10, height: 15, rx: 1.5 }),
        h('path', { d: 'M8 7h4M8 10h3M13 16h7m0 0-2.5-2.5M20 16l-2.5 2.5' }),
        h('rect', { x: 11, y: 15, width: 10, height: 6, rx: 1.5, fill: 'var(--dsw-alias-bg-base)' }),
        h('path', { d: 'M13 18h5m0 0-1.5-1.5M18 18l-1.5 1.5' }),
      )
    }

    function formatTime(value) {
      if (!value) return '未知'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      return date.toLocaleString('zh-CN', { hour12: false })
    }

    function updateSourceLabel(via) {
      if (via === 'handoff') return '通过 /handoff 的对话更新'
      if (via === 'seed') return '示例数据（无对话）'
      return '面板编辑（无对话）'
    }

    function librarySourceLabel(item) {
      if (item.lastSessionTitle) return item.lastSessionTitle
      if (item.updatedVia === 'legacy-index') return '未记录（旧数据）'
      if (item.updatedVia === 'handoff') return '通过 /handoff 的对话更新'
      if (item.updatedVia === 'restore') return '从备份恢复（无对话）'
      if (item.updatedVia === 'panel') return '面板编辑（无对话）'
      return item.lastSessionTitle || '未记录（旧数据）'
    }

    const styles = {
      page: {
        boxSizing: 'border-box',
        height: '100%',
        overflow: 'auto',
        padding: '28px 32px 48px',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit',
      },
      inner: { maxWidth: 880, margin: '0 auto' },
      headerRow: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
      title: { margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 650 },
      badge: {
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 999,
        padding: '2px 9px',
        fontSize: 12,
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      lead: {
        margin: '10px 0 20px',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 14,
        lineHeight: '22px',
        maxWidth: 760,
      },
      notice: {
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        borderRadius: 12,
        padding: '12px 16px',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 13,
        lineHeight: '21px',
        marginBottom: 18,
      },
      sectionHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        margin: '0 0 10px',
      },
      sectionTitle: { margin: 0, fontSize: 15, lineHeight: '24px', fontWeight: 600 },
      button: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 8,
        padding: '5px 12px',
        font: 'inherit',
        fontSize: 13,
        cursor: 'pointer',
      },
      primaryButton: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-brand-primary)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-brand-primary)',
        borderRadius: 8,
        padding: '6px 14px',
        font: 'inherit',
        fontSize: 13,
        fontWeight: 600,
        cursor: 'pointer',
      },
      field: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 },
      fieldLabel: { color: 'var(--dsw-alias-label-primary)', fontSize: 13, fontWeight: 600 },
      fieldHint: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', fontWeight: 400 },
      input: {
        boxSizing: 'border-box',
        width: '100%',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 8,
        padding: '10px 12px',
        font: 'inherit',
        fontSize: 14,
        lineHeight: '22px',
      },
      textarea: {
        boxSizing: 'border-box',
        width: '100%',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 8,
        padding: '10px 12px',
        font: 'inherit',
        fontSize: 14,
        lineHeight: '22px',
        resize: 'vertical',
      },
      actions: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, flexWrap: 'wrap' },
      card: {
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        borderRadius: 12,
        padding: '16px 18px',
      },
      row: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
      index: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        fontVariantNumeric: 'tabular-nums',
      },
      itemTitle: { fontSize: 17, lineHeight: '26px', fontWeight: 600, margin: 0 },
      summary: {
        margin: '8px 0 14px',
        fontSize: 14,
        lineHeight: '22px',
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 3,
        overflow: 'hidden',
      },
      meta: {
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: '6px 14px',
        fontSize: 13,
        lineHeight: '20px',
      },
      metaLabel: { color: 'var(--dsw-alias-label-secondary)' },
      error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 13, lineHeight: '20px' },
      footer: {
        marginTop: 22,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        lineHeight: '20px',
      },
    }

    function HandoffPanel() {
      const [state, setState] = useState({ status: 'loading', items: [], archivedItems: [], mode: 'demo', library: null, error: null })
      const [refreshing, setRefreshing] = useState(false)
      const [editor, setEditor] = useState(null)
      const [backupView, setBackupView] = useState(null)
      const [flash, setFlash] = useState(null)
      const pageRef = React.useRef(null)

      const load = useCallback(async () => {
        try {
          const response = await fetch('/handoff/api/overview', {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setState({
            status: 'ready',
            items: Array.isArray(payload.items) ? payload.items : [],
            archivedItems: Array.isArray(payload.archivedItems) ? payload.archivedItems : [],
            mode: payload.mode === 'library' ? 'library' : 'demo',
            library: payload.library ?? null,
            error: null,
          })
        } catch (error) {
          setState((current) => ({
            ...current,
            status: 'error',
            error: String(error?.message ?? error),
          }))
        }
      }, [])

      useEffect(() => {
        void load()
        const timer = setInterval(() => void load(), 10000)
        return () => clearInterval(timer)
      }, [load])

      useEffect(() => {
        if ((editor || backupView) && pageRef.current) pageRef.current.scrollTo({ top: 0, behavior: 'smooth' })
      }, [editor?.id, backupView?.id])

      useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(() => setFlash(null), 8000)
        return () => clearTimeout(timer)
      }, [flash])

      const onRefresh = async () => {
        setRefreshing(true)
        await load()
        setRefreshing(false)
      }

      const openEditor = async (item) => {
        setBackupView(null)
        setFlash(null)
        setEditor({ status: 'loading', id: item.id, name: item.name || item.title, error: null })
        try {
          const response = await fetch('/handoff/api/item?id=' + encodeURIComponent(item.id), {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          const doc = payload.item
          setEditor({
            status: 'ready',
            id: doc.id,
            name: doc.name || doc.title,
            title: doc.title || '',
            summary: doc.summary || '',
            content: doc.content || '',
            expectedRevision: doc.revision,
            error: null,
          })
        } catch (error) {
          setEditor({
            status: 'error',
            id: item.id,
            name: item.name || item.title,
            error: String(error?.message ?? error),
          })
        }
      }

      const closeEditor = () => setEditor(null)

      const saveEditor = async () => {
        if (!editor || editor.status === 'saving') return
        setEditor((current) => ({ ...current, status: 'saving', error: null }))
        try {
          const response = await fetch('/handoff/api/save', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              id: editor.id,
              title: editor.title,
              summary: editor.summary,
              content: editor.content,
              expectedRevision: editor.expectedRevision,
            }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setFlash('已保存《' + (editor.name || editor.title) + '》。')
          await load()
          setEditor(null)
        } catch (error) {
          setEditor((current) => ({ ...current, status: 'ready', error: String(error?.message ?? error) }))
        }
      }

      const openBackups = async (item) => {
        setEditor(null)
        setFlash(null)
        setBackupView({
          status: 'loading',
          id: item.id,
          name: item.name || item.title,
          revision: null,
          list: [],
          preview: null,
          restoring: null,
          error: null,
        })
        try {
          const response = await fetch('/handoff/api/backups?id=' + encodeURIComponent(item.id), {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setBackupView({
            status: 'ready',
            id: payload.id,
            name: payload.name,
            revision: payload.revision,
            list: Array.isArray(payload.backups) ? payload.backups : [],
            preview: null,
            restoring: null,
            error: null,
          })
        } catch (error) {
          setBackupView({
            status: 'error',
            id: item.id,
            name: item.name || item.title,
            revision: null,
            list: [],
            preview: null,
            restoring: null,
            error: String(error?.message ?? error),
          })
        }
      }

      const closeBackups = () => setBackupView(null)

      const viewBackup = async (name) => {
        if (!backupView) return
        try {
          const response = await fetch(
            '/handoff/api/backup?id=' + encodeURIComponent(backupView.id) + '&name=' + encodeURIComponent(name),
            { method: 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } },
          )
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setBackupView((current) => (current ? { ...current, preview: payload.backup, error: null } : current))
        } catch (error) {
          setBackupView((current) => (current ? { ...current, error: String(error?.message ?? error) } : current))
        }
      }

      const restoreBackup = async (name) => {
        if (!backupView || backupView.restoring) return
        if (!window.confirm('用这份备份覆盖当前交接单吗？当前版本会先自动备份，之后仍可恢复。')) return
        const targetId = backupView.id
        const targetName = backupView.name
        setBackupView((current) => (current ? { ...current, restoring: name, error: null } : current))
        try {
          const response = await fetch('/handoff/api/restore', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              id: targetId,
              backup: name,
              expectedRevision: backupView.revision,
            }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          await load()
          await openBackups({ id: targetId, name: targetName })
          setFlash('已从备份恢复《' + targetName + '》，恢复前的版本也已自动备份。')
        } catch (error) {
          setBackupView((current) =>
            current ? { ...current, status: 'ready', restoring: null, error: String(error?.message ?? error) } : current,
          )
        }
      }

      const archiveItem = async (item) => {
        if (!window.confirm('把《' + (item.name || item.title) + '》归档吗？正文不会删除，可以在下方“已归档交接单”里恢复。')) return
        try {
          const itemResponse = await fetch('/handoff/api/item?id=' + encodeURIComponent(item.id), {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const itemPayload = await itemResponse.json().catch(() => null)
          if (!itemResponse.ok || itemPayload?.ok !== true) {
            throw new Error(itemPayload?.error?.message ?? itemPayload?.error ?? `HTTP ${itemResponse.status}`)
          }
          const response = await fetch('/handoff/api/archive', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ id: item.id, expectedRevision: itemPayload.item.revision }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          await load()
          setFlash('已归档《' + (item.name || item.title) + '》。正文没有删除，可在“已归档交接单”里恢复。')
        } catch (error) {
          window.alert('归档失败：' + String(error?.message ?? error))
        }
      }

      const restoreArchive = async (item) => {
        if (!window.confirm('把《' + (item.name || item.title) + '》恢复回活跃列表吗？原来的最后更新时间会保留。')) return
        try {
          const response = await fetch('/handoff/api/restore-archive', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ id: item.id }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          await load()
          setFlash('已把《' + (item.name || item.title) + '》恢复回活跃列表。')
        } catch (error) {
          window.alert('恢复归档失败：' + String(error?.message ?? error))
        }
      }

      const isLibrary = state.mode === 'library'
      const leadText = isLibrary
        ? '本机交接单库：显示序号、名称、内容简述、最后更新时间等。点“编辑”修改内容，点“备份”查看/恢复旧版本，点“归档”移到下方归档区。'
        : '当前没有配置真实交接单库，所以这里显示隔离的演示条目。配置 libraryDir 后，真实列表、编辑和备份恢复才会出现。'
      const noticeText = isLibrary
        ? '保存会改对应交接单和 _index.md，并在写入前备份当前版本（每个条目最多留 3 份）。恢复旧版本前也会先备份当前版。超过 30 天未更新的交接单会在插件自动检查时归档；归档不会删除正文。不会改 AGENTS.md。也可以输入 /handoff 话题名 让当前模型更新。'
        : '演示条目只用于预览；配置真实交接单目录后，真实列表、编辑和备份恢复才会出现。'

      const updateEditorField = (field) => (event) => {
        const value = event.target.value
        setEditor((current) => (current ? { ...current, [field]: value } : current))
      }

      const editorView = editor
        ? h(
            'div',
            { style: { ...styles.card, marginBottom: 18 }, 'data-handoff-editor': true },
            h(
              'div',
              { style: styles.sectionHead },
              h(
                'h2',
                { style: styles.sectionTitle },
                editor.status === 'loading'
                  ? '正在读取…'
                  : editor.status === 'error'
                    ? '无法编辑'
                    : (editor.status === 'saving' ? '保存中…' : '编辑：' + (editor.name || '')),
              ),
              h(
                'button',
                {
                  type: 'button',
                  style: styles.button,
                  disabled: editor.status === 'saving',
                  onClick: closeEditor,
                },
                '返回列表',
              ),
            ),
            editor.status === 'loading'
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在读取完整内容…')
              : null,
            editor.status === 'error'
              ? h('div', { style: styles.error, role: 'alert' }, '读取失败：' + (editor.error ?? '未知错误'))
              : null,
            editor.status === 'ready' || editor.status === 'saving'
              ? h(
                  React.Fragment,
                  null,
                  editor.error
                    ? h('div', { style: { ...styles.error, marginBottom: 12 }, role: 'alert' }, '保存失败：' + editor.error)
                    : null,
                  h(
                    'label',
                    { style: styles.field },
                    h('span', { style: styles.fieldLabel }, '标题'),
                    h('span', { style: styles.fieldHint }, '写入正文第一行的 # 标题。'),
                    h('input', {
                      type: 'text',
                      style: styles.input,
                      maxLength: 200,
                      value: editor.title,
                      disabled: editor.status === 'saving',
                      onChange: updateEditorField('title'),
                    }),
                  ),
                  h(
                    'label',
                    { style: styles.field },
                    h('span', { style: styles.fieldLabel }, '内容简述'),
                    h('span', { style: styles.fieldHint }, '写入 _index.md 对应行的“现状”字段。'),
                    h('textarea', {
                      style: styles.textarea,
                      rows: 3,
                      value: editor.summary,
                      disabled: editor.status === 'saving',
                      onChange: updateEditorField('summary'),
                    }),
                  ),
                  h(
                    'label',
                    { style: styles.field },
                    h('span', { style: styles.fieldLabel }, '正文（Markdown，不含一级标题）'),
                    h('span', { style: styles.fieldHint }, '保存时会把上面的标题与这里的内容重新拼成完整话题文件。'),
                    h('textarea', {
                      style: { ...styles.textarea, minHeight: 320 },
                      rows: 14,
                      value: editor.content,
                      disabled: editor.status === 'saving',
                      onChange: updateEditorField('content'),
                    }),
                  ),
                  h(
                    'div',
                    { style: styles.actions },
                    h(
                      'button',
                      {
                        type: 'button',
                        style: styles.primaryButton,
                        disabled: editor.status === 'saving',
                        onClick: () => void saveEditor(),
                      },
                      editor.status === 'saving' ? '保存中…' : '保存修改',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: styles.button,
                        disabled: editor.status === 'saving',
                        onClick: closeEditor,
                      },
                      '取消',
                    ),
                    h(
                      'span',
                      { style: styles.fieldHint },
                      '保存前会先给当前版本留备份；索引或文件被别处改过时会拒绝覆盖。',
                    ),
                  ),
                )
              : null,
          )
        : null

      const backupViewNode = backupView
        ? h(
            'div',
            { style: { ...styles.card, marginBottom: 18 }, 'data-handoff-backups': true },
            h(
              'div',
              { style: styles.sectionHead },
              h('h2', { style: styles.sectionTitle }, '备份：' + (backupView.name || '')),
              h(
                'button',
                {
                  type: 'button',
                  style: styles.button,
                  disabled: Boolean(backupView.restoring),
                  onClick: closeBackups,
                },
                '返回列表',
              ),
            ),
            backupView.error
              ? h('div', { style: { ...styles.error, marginBottom: 10 }, role: 'alert' }, backupView.error)
              : null,
            backupView.status === 'loading'
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在读取备份列表…')
              : null,
            backupView.status === 'error'
              ? h('div', { style: styles.error, role: 'alert' }, '读取备份失败：' + (backupView.error ?? '未知错误'))
              : null,
            backupView.status === 'ready'
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'p',
                    { style: { ...styles.fieldHint, marginTop: 0, marginBottom: 10 } },
                    '每份交接单最多保留 3 份备份。恢复前会先备份当前版本，所以恢复本身也能撤回。',
                  ),
                  backupView.list.length === 0
                    ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '还没有备份。每次保存前会自动创建一份。')
                    : h(
                        'div',
                        { style: { ...styles.actions, marginBottom: 8 } },
                        h(
                          'button',
                          {
                            type: 'button',
                            style: styles.button,
                            disabled: Boolean(backupView.restoring),
                            onClick: () => void restoreBackup(backupView.list[0].name),
                          },
                          '撤销上一步（恢复最新备份）',
                        ),
                      ),
                  ...backupView.list.map((backup) =>
                    h(
                      'div',
                      {
                        key: backup.name,
                        style: {
                          borderTop: '1px solid var(--dsw-alias-border-l1)',
                          padding: '12px 0',
                        },
                      },
                      h(
                        'div',
                        { style: { ...styles.row, marginBottom: 4 } },
                        h('strong', { style: { fontSize: 14 } }, backup.title || '（无标题）'),
                        h('span', { style: styles.fieldHint }, formatTime(backup.capturedAt)),
                      ),
                      h(
                        'div',
                        { style: { ...styles.fieldHint, marginBottom: 8 } },
                        (backup.reason === 'before-restore' ? '恢复前备份' : backup.reason === 'before-archive' ? '归档前备份' : '保存前备份') +
                          ' · ' +
                          Math.round(Number(backup.size || 0) / 1024) +
                          ' KB',
                      ),
                      backup.error
                        ? h('div', { style: styles.error }, '备份损坏：' + (backup.error.message ?? '无法读取'))
                        : h(
                            'div',
                            { style: { ...styles.actions, marginTop: 0 } },
                            h(
                              'button',
                              {
                                type: 'button',
                                style: styles.button,
                                disabled: Boolean(backupView.restoring),
                                onClick: () => void viewBackup(backup.name),
                              },
                              '查看',
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                style: styles.primaryButton,
                                disabled: Boolean(backupView.restoring),
                                onClick: () => void restoreBackup(backup.name),
                              },
                              backupView.restoring === backup.name ? '恢复中…' : '用此备份恢复',
                            ),
                          ),
                    ),
                  ),
                  backupView.preview
                    ? h(
                        'div',
                        {
                          style: {
                            marginTop: 14,
                            border: '1px solid var(--dsw-alias-border-l2)',
                            borderRadius: 10,
                            padding: '12px 14px',
                            background: 'var(--dsw-alias-bg-base)',
                          },
                        },
                        h(
                          'div',
                          { style: { ...styles.fieldLabel, marginBottom: 6 } },
                          '备份内容预览：' + (backupView.preview.title || ''),
                        ),
                        h(
                          'div',
                          { style: { ...styles.fieldHint, marginBottom: 8 } },
                          '简述：' + (backupView.preview.summaryRaw || '（无）'),
                        ),
                        h(
                          'pre',
                          {
                            style: {
                              margin: 0,
                              maxHeight: 360,
                              overflow: 'auto',
                              whiteSpace: 'pre-wrap',
                              fontFamily: 'inherit',
                              fontSize: 13,
                              lineHeight: '21px',
                            },
                          },
                          backupView.preview.body || '',
                        ),
                      )
                    : null,
                )
              : null,
          )
        : null

      return h(
        'div',
        { style: styles.page, 'data-handoff-panel': true, ref: pageRef },
        h(
          'div',
          { style: styles.inner },
          h(
            'div',
            { style: styles.headerRow },
            h('h1', { style: styles.title }, '交接单'),
            h('span', { style: styles.badge }, isLibrary ? '真实交接单 · 可编辑' : '早期预览'),
          ),
          h(
            'p',
            { style: styles.lead },
            leadText,
          ),
          h(
            'div',
            { style: styles.notice },
            noticeText,
          ),
          flash
            ? h(
                'div',
                {
                  style: {
                    ...styles.notice,
                    borderColor: 'var(--dsw-alias-state-success-primary)',
                    color: 'var(--dsw-alias-state-success-primary)',
                  },
                },
                flash,
              )
            : null,
          editorView,
          backupViewNode,
          h(
            'div',
            { style: styles.sectionHead },
            h('h2', { style: styles.sectionTitle }, isLibrary ? '本机交接单' : '隔离测试条目'),
            h(
              'button',
              {
                type: 'button',
                style: styles.button,
                disabled: refreshing,
                onClick: () => void onRefresh(),
              },
              refreshing ? '刷新中…' : '刷新',
            ),
          ),
          state.status === 'loading'
            ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在读取…')
            : null,
          state.status === 'error'
            ? h('div', { style: styles.error, role: 'alert' }, '读取失败：' + (state.error ?? '未知错误'))
            : null,
          state.status === 'ready' && state.items.length === 0
            ? h(
                'div',
                { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } },
                isLibrary ? '索引里还没有活跃交接单。' : '测试库为空。',
              )
            : null,
          state.status === 'ready'
            ? state.items.map((item) =>
                h(
                  'article',
                  { key: item.id, style: styles.card },
                  h(
                    'div',
                    { style: styles.row },
                    h('span', { style: styles.index }, `#${item.seq}`),
                    h(
                      'h3',
                      { style: styles.itemTitle, title: item.title || item.name || '' },
                      item.name || item.title || '（未命名）',
                    ),
                    isLibrary
                      ? h(
                          'div',
                          { style: { marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' } },
                          h(
                            'button',
                            {
                              type: 'button',
                              style: styles.button,
                              onClick: () => void openEditor(item),
                            },
                            '编辑',
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              style: styles.button,
                              onClick: () => void openBackups(item),
                            },
                            '备份',
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              style: styles.button,
                              onClick: () => void archiveItem(item),
                            },
                            '归档',
                          ),
                        )
                      : null,
                  ),
                  h('p', { style: styles.summary, title: item.summary || '' }, item.summary || '（无简述）'),
                  isLibrary && Array.isArray(item.keywords) && item.keywords.length > 0
                    ? h(
                        'div',
                        {
                          style: {
                            color: 'var(--dsw-alias-label-secondary)',
                            fontSize: 12,
                            lineHeight: '18px',
                            margin: '-6px 0 12px',
                          },
                        },
                        '关键词：' + item.keywords.join('、'),
                      )
                    : null,
                  h(
                    'div',
                    { style: styles.meta },
                    h('span', { style: styles.metaLabel }, '最后更新时间'),
                    h('span', null, formatTime(item.updatedAt)),
                    h('span', { style: styles.metaLabel }, '最后更新对话'),
                    h(
                      'span',
                      null,
                      isLibrary
                        ? librarySourceLabel(item)
                        : updateSourceLabel(item.updatedVia),
                    ),
                    ...(item.revision != null
                      ? [
                          h('span', { key: 'rev-label', style: styles.metaLabel }, '修订号'),
                          h('span', { key: 'rev-value' }, String(item.revision)),
                        ]
                      : []),
                  ),
                ),
              )
            : null,
          isLibrary
            ? h(
                React.Fragment,
                null,
                h(
                  'div',
                  { style: { ...styles.sectionHead, marginTop: 22 } },
                  h('h2', { style: styles.sectionTitle }, '已归档交接单（' + state.archivedItems.length + '）'),
                ),
                state.archivedItems.length === 0
                  ? h(
                      'div',
                      { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13, marginBottom: 14 } },
                      '还没有归档的交接单。超过 30 天没更新的会出现在这里；也可以点上面的“归档”手动归档。',
                    )
                  : state.archivedItems.map((item) =>
                      h(
                        'article',
                        { key: 'archived-' + item.id, style: { ...styles.card, opacity: 0.94 } },
                        h(
                          'div',
                          { style: styles.row },
                          h(
                            'h3',
                            { style: styles.itemTitle, title: item.title || item.name || '' },
                            (item.name || item.title || '（未命名）') + ' · 已归档',
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              style: { ...styles.button, marginLeft: 'auto' },
                              onClick: () => void restoreArchive(item),
                            },
                            '恢复归档',
                          ),
                        ),
                        h('p', { style: styles.summary }, item.summary || '（无简述）'),
                        h(
                          'div',
                          { style: styles.meta },
                          h('span', { style: styles.metaLabel }, '归档时间'),
                          h('span', null, formatTime(item.archivedAt)),
                          h('span', { style: styles.metaLabel }, '归档方式'),
                          h('span', null, item.archiveReason === 'auto' ? '超过 30 天未更新（自动）' : '手动归档'),
                          h('span', { style: styles.metaLabel }, '原最后更新时间'),
                          h('span', null, formatTime(item.updatedAt)),
                          h('span', { style: styles.metaLabel }, '最后更新对话'),
                          h('span', null, librarySourceLabel(item)),
                        ),
                        h(
                          'div',
                          { style: { ...styles.fieldHint, marginTop: 8 } },
                          '正文文件仍保留；恢复回活跃列表会保留原来的最后更新时间，并从恢复时重新计算 30 天。',
                        ),
                      ),
                    ),
              )
            : null,
          h(
            'div',
            { style: styles.footer },
            isLibrary
              ? '数据目录：' + (state.library?.directory || '未配置') + '（保存自动备份，最多保留 3 份）'
              : '演示数据目录：~/.dsh/handoff/test-store（可用 DSH_HANDOFF_DATA_DIR 覆盖）。真实交接单尚未接入。',
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'handoff' }, HandoffPanel),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: 'handoff',
              order: 30,
              label: '交接单',
            },
            HandoffIcon,
          ),
        )
      },
    }
  },
})
