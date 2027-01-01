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

    const TOKEN_NOTICE_KEY = 'dsh-handoff:token-notice-dismissed'

    function tokenNoticeDismissed() {
      try {
        return typeof window !== 'undefined' && window.localStorage.getItem(TOKEN_NOTICE_KEY) === '1'
      } catch {
        return false
      }
    }

    const FILTER_STORAGE_KEY = 'dsh-handoff:filters:v1'

    function loadSavedFilters() {
      try {
        if (typeof window === 'undefined') return { searchText: '', activeTag: null }
        const raw = window.localStorage.getItem(FILTER_STORAGE_KEY)
        if (!raw) return { searchText: '', activeTag: null }
        const parsed = JSON.parse(raw)
        return {
          searchText: typeof parsed?.searchText === 'string' ? parsed.searchText.slice(0, 500) : '',
          activeTag: typeof parsed?.activeTag === 'string' && parsed.activeTag ? parsed.activeTag.slice(0, 80) : null,
        }
      } catch {
        return { searchText: '', activeTag: null }
      }
    }

    function persistFilters(searchText, activeTag) {
      try {
        if (typeof window === 'undefined') return
        if (!searchText && !activeTag) {
          window.localStorage.removeItem(FILTER_STORAGE_KEY)
          return
        }
        window.localStorage.setItem(
          FILTER_STORAGE_KEY,
          JSON.stringify({ searchText: String(searchText ?? '').slice(0, 500), activeTag: activeTag || null }),
        )
      } catch {
        // localStorage unavailable: filters remain session-only.
      }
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
      linkButton: {
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        padding: 0,
        margin: 0,
        font: 'inherit',
        textAlign: 'left',
        textDecoration: 'underline',
        textUnderlineOffset: 2,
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
      toolbar: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 },
      toolInput: {
        boxSizing: 'border-box',
        flex: '1 1 260px',
        minWidth: 200,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-base)',
        color: 'var(--dsw-alias-label-primary)',
        borderRadius: 8,
        padding: '7px 12px',
        font: 'inherit',
        fontSize: 13,
      },
      tagRow: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, minWidth: 0 },
      tagTrack: {
        display: 'flex',
        flexWrap: 'nowrap',
        gap: 6,
        overflow: 'hidden',
        flex: '1 1 0',
        minWidth: 0,
        maxHeight: 30,
        alignItems: 'center',
      },
      tagTrackOpen: { flexWrap: 'wrap', maxHeight: 'none' },
      tagChip: {
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-secondary)',
        borderRadius: 999,
        padding: '3px 10px',
        font: 'inherit',
        fontSize: 12,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      },
      tagChipActive: {
        borderColor: 'var(--dsw-alias-brand-primary)',
        color: 'var(--dsw-alias-brand-primary)',
        fontWeight: 600,
      },
      diffBox: {
        marginTop: 12,
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 10,
        padding: '12px 14px',
        background: 'var(--dsw-alias-bg-base)',
      },
      diffLine: {
        whiteSpace: 'pre-wrap',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 12,
        lineHeight: '20px',
        padding: '1px 4px',
        borderRadius: 4,
      },
      diffAdd: { background: 'rgba(46, 160, 67, 0.16)' },
      diffRemove: { background: 'rgba(248, 81, 73, 0.16)' },
      diffSame: { color: 'var(--dsw-alias-label-secondary)' },
      footer: {
        marginTop: 22,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 12,
        lineHeight: '20px',
      },
    }

    function HandoffPanel({ pickDirectory, openSourceConversation, continueTopic } = {}) {
      const [state, setState] = useState({ status: 'loading', items: [], archivedItems: [], mode: 'demo', library: null, error: null })
      const [refreshing, setRefreshing] = useState(false)
      const [editor, setEditor] = useState(null)
      const [backupView, setBackupView] = useState(null)
      const [flash, setFlash] = useState(null)
      const [initialFilters] = useState(loadSavedFilters)
      const [searchText, setSearchText] = useState(initialFilters.searchText)
      const [searchResult, setSearchResult] = useState(null)
      const [searching, setSearching] = useState(false)
      const [activeTag, setActiveTag] = useState(initialFilters.activeTag)
      const [tagsExpanded, setTagsExpanded] = useState(false)
      const [expandedCardTags, setExpandedCardTags] = useState({})
      const [indexView, setIndexView] = useState(null)
      const [historyView, setHistoryView] = useState(null)
      const [configView, setConfigView] = useState(null)
      const [configEditing, setConfigEditing] = useState(false)
      const [showTokenNotice, setShowTokenNotice] = useState(() => !tokenNoticeDismissed())
      const [tokenNoticeDontShow, setTokenNoticeDontShow] = useState(false)
      const [syncMode, setSyncMode] = useState('polling')
      const [editorCheckTick, setEditorCheckTick] = useState(0)
      const [restoreSearchPending, setRestoreSearchPending] = useState(() => Boolean(initialFilters.searchText.trim()))
      const pageRef = React.useRef(null)
      const editorRef = React.useRef(null)
      editorRef.current = editor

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
        persistFilters(searchText, activeTag)
      }, [searchText, activeTag])

      // 实时同步：Host 监听文件变化，这里用长轮询等待“变了”的通知。
      useEffect(() => {
        let stopped = false
        let controller = null
        let retryTimer = null
        let since = null
        const sleep = (ms) =>
          new Promise((resolve) => {
            retryTimer = setTimeout(resolve, ms)
          })
        const loop = async () => {
          while (!stopped) {
            controller = new AbortController()
            try {
              const url =
                since === null
                  ? '/handoff/api/watch'
                  : '/handoff/api/watch?since=' + encodeURIComponent(String(since))
              const response = await fetch(url, {
                method: 'GET',
                credentials: 'same-origin',
                headers: { accept: 'application/json' },
                signal: controller.signal,
              })
              if (stopped) return
              if (response.status === 404 || response.status === 405) {
                // 旧版 Host 没有 /watch：继续沿用 10 秒轮询。
                setSyncMode('polling')
                return
              }
              const payload = await response.json().catch(() => null)
              if (stopped) return
              if (!response.ok || payload?.ok !== true) throw new Error('HTTP ' + response.status)
              setSyncMode('live')
              if (typeof payload.version === 'number') {
                if (payload.changed === true && since !== null) {
                  await load()
                  if (stopped) return
                  setEditorCheckTick((value) => value + 1)
                }
                since = payload.version
              }
            } catch {
              if (stopped) return
              await sleep(2000)
              if (stopped) return
            }
          }
        }
        void loop()
        return () => {
          stopped = true
          if (retryTimer) clearTimeout(retryTimer)
          if (controller) controller.abort()
        }
      }, [load])

      // 从别的窗口切回来 / 窗口重获焦点时，立即重读一次并检查正在编辑的版本。
      useEffect(() => {
        const refresh = () => {
          void load()
          setEditorCheckTick((value) => value + 1)
        }
        window.addEventListener('focus', refresh)
        const onVisibility = () => {
          if (document.visibilityState === 'visible') refresh()
        }
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          window.removeEventListener('focus', refresh)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [load])

      // 正在编辑的这份被其他窗口或外部程序改过时只提示，绝不悄悄用旧版本保存覆盖。
      useEffect(() => {
        if (editorCheckTick === 0) return undefined
        const current = editorRef.current
        if (!current || current.status !== 'ready' || !current.expectedRevision) return undefined
        let cancelled = false
        void (async () => {
          try {
            const response = await fetch('/handoff/api/item?id=' + encodeURIComponent(current.id), {
              method: 'GET',
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
            const payload = await response.json().catch(() => null)
            if (cancelled || !response.ok || payload?.ok !== true) return
            const latest = payload.item
            if (!latest || latest.revision === current.expectedRevision) return
            setEditor((value) => {
              if (!value || value.id !== latest.id || value.expectedRevision !== current.expectedRevision) return value
              if (value.externalChange?.revision === latest.revision) return value
              return {
                ...value,
                externalChange: {
                  revision: latest.revision,
                  title: latest.title || '',
                  summary: latest.summary || '',
                  content: latest.content || '',
                  keywords: Array.isArray(latest.keywords) ? latest.keywords.join('、') : '',
                },
              }
            })
          } catch {
            // 网络短暂不可用时静默忽略；下一次文件变化/刷新会再检查。
          }
        })()
        return () => {
          cancelled = true
        }
      }, [editorCheckTick])

      useEffect(() => {
        if ((editor || backupView || indexView || historyView || configView) && pageRef.current) {
          pageRef.current.scrollTo({ top: 0, behavior: 'smooth' })
        }
      }, [editor?.id, backupView?.id, indexView?.openedAt, historyView?.openedAt, configView?.openedAt])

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
        setIndexView(null)
        setHistoryView(null)
        setConfigView(null)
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
            keywords: Array.isArray(doc.keywords) ? doc.keywords.join('、') : '',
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

      const loadExternalEditor = () => {
        if (!editor || !editor.externalChange) return
        if (!window.confirm('载入最新版本会丢掉你在这边还没保存的修改。确定要载入吗？')) return
        const external = editor.externalChange
        setEditor((current) =>
          current &&
          current.id === editor.id &&
          current.externalChange &&
          current.externalChange.revision === external.revision
            ? {
                ...current,
                title: external.title,
                summary: external.summary,
                content: external.content,
                keywords: external.keywords,
                expectedRevision: external.revision,
                externalChange: null,
                error: null,
              }
            : current,
        )
        setFlash('已载入其他窗口保存的最新版本。')
      }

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
              keywords: String(editor.keywords || '')
                .split(/[、,，]/)
                .map((value) => value.trim())
                .filter(Boolean),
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
        setIndexView(null)
        setHistoryView(null)
        setConfigView(null)
        setFlash(null)
        setBackupView({
          status: 'loading',
          id: item.id,
          name: item.name || item.title,
          revision: null,
          list: [],
          preview: null,
          diff: null,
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
            diff: null,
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
            diff: null,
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
          setBackupView((current) => (current ? { ...current, preview: payload.backup, diff: null, error: null } : current))
        } catch (error) {
          setBackupView((current) => (current ? { ...current, error: String(error?.message ?? error) } : current))
        }
      }

      const viewBackupDiff = async (name) => {
        if (!backupView) return
        setBackupView((current) =>
          current
            ? { ...current, diff: { status: 'loading', name, data: null, error: null }, preview: null, error: null }
            : current,
        )
        try {
          const response = await fetch(
            '/handoff/api/backup-diff?id=' + encodeURIComponent(backupView.id) + '&name=' + encodeURIComponent(name),
            { method: 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } },
          )
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setBackupView((current) =>
            current ? { ...current, diff: { status: 'ready', name, data: payload, error: null }, error: null } : current,
          )
        } catch (error) {
          setBackupView((current) =>
            current
              ? { ...current, diff: { status: 'error', name, data: null, error: String(error?.message ?? error) } }
              : current,
          )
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

      const runSearch = async () => {
        const query = searchText.trim()
        if (!query) {
          setSearchResult(null)
          return
        }
        setSearching(true)
        try {
          const response = await fetch('/handoff/api/search?q=' + encodeURIComponent(query), {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setSearchResult(payload)
        } catch (error) {
          setSearchResult({ query, total: 0, hits: [], error: String(error?.message ?? error) })
        } finally {
          setSearching(false)
        }
      }

      const clearFilters = () => {
        setSearchText('')
        setSearchResult(null)
        setActiveTag(null)
      }

      useEffect(() => {
        if (!restoreSearchPending) return
        if (state.status !== 'ready' || state.mode !== 'library') return
        setRestoreSearchPending(false)
        if (searchText.trim()) void runSearch()
      }, [restoreSearchPending, state.status, state.mode, searchText])

      const openSource = (item) => {
        if (!item?.lastSessionId) return
        try {
          if (typeof openSourceConversation !== 'function') {
            throw new Error('当前 DSH 版本不支持打开来源对话，请手动在左侧找到该对话。')
          }
          openSourceConversation(item.lastSessionId)
        } catch (error) {
          window.alert('打开来源对话失败：' + String(error?.message ?? error))
        }
      }

      const startContinueTopic = (item) => {
        if (!item || item.missing) return
        try {
          if (typeof continueTopic !== 'function') {
            throw new Error('当前 DSH 版本不支持从面板继续话题，请点击左侧“新会话”后手动说明要接续的话题。')
          }
          continueTopic(item)
        } catch (error) {
          window.alert('继续这个话题失败：' + String(error?.message ?? error))
        }
      }

      const loadIndexCheck = async () => {
        const response = await fetch('/handoff/api/index/check', {
          method: 'GET',
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok || payload?.ok !== true) {
          throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
        }
        return payload
      }

      const openIndexView = async () => {
        setEditor(null)
        setBackupView(null)
        setHistoryView(null)
        setConfigView(null)
        setIndexView({ status: 'loading', openedAt: Date.now(), check: null, busy: false, error: null })
        try {
          const check = await loadIndexCheck()
          setIndexView({ status: 'ready', openedAt: Date.now(), check, busy: false, error: null })
        } catch (error) {
          setIndexView({ status: 'error', openedAt: Date.now(), check: null, busy: false, error: String(error?.message ?? error) })
        }
      }

      const closeIndexView = () => setIndexView(null)

      const rebuildIndex = async () => {
        if (!window.confirm('重新生成索引会根据当前活跃文件重写 _index.md，并先备份旧索引。继续吗？')) return
        setIndexView((current) => (current ? { ...current, busy: true, error: null } : current))
        try {
          const response = await fetch('/handoff/api/index/rebuild', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          await load()
          const check = await loadIndexCheck()
          setIndexView((current) => (current ? { ...current, status: 'ready', busy: false, check, error: null } : current))
          setFlash(
            payload.changed
              ? `已重新生成索引（新增 ${(payload.added ?? []).length} 行，移除 ${(payload.removed ?? []).length} 行），旧索引已备份。`
              : '索引已经是健康的，没有改动。',
          )
        } catch (error) {
          setIndexView((current) => (current ? { ...current, busy: false, error: String(error?.message ?? error) } : current))
        }
      }

      const openHistory = async () => {
        setEditor(null)
        setBackupView(null)
        setIndexView(null)
        setConfigView(null)
        setHistoryView({ status: 'loading', openedAt: Date.now(), events: [], total: 0, error: null })
        try {
          const response = await fetch('/handoff/api/history?limit=60', {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          setHistoryView({
            status: 'ready',
            openedAt: Date.now(),
            events: Array.isArray(payload.events) ? payload.events : [],
            total: payload.total ?? 0,
            error: null,
          })
        } catch (error) {
          setHistoryView({ status: 'error', openedAt: Date.now(), events: [], total: 0, error: String(error?.message ?? error) })
        }
      }

      const closeHistory = () => setHistoryView(null)

      const openConfig = async () => {
        setEditor(null)
        setBackupView(null)
        setIndexView(null)
        setHistoryView(null)
        setFlash(null)
        setConfigEditing(false)
        setConfigView({ status: 'loading', openedAt: Date.now(), config: null, libraryDir: '', busy: false, error: null })
        try {
          const response = await fetch('/handoff/api/config', {
            method: 'GET',
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          const config = payload.config
          const initialDir =
            config?.source === 'settings' || config?.source === 'environment' ? config.libraryDir ?? '' : ''
          setConfigView({
            status: 'ready',
            openedAt: Date.now(),
            config,
            libraryDir: initialDir,
            busy: false,
            error: null,
          })
          setConfigEditing(!config?.hasIndex)
        } catch (error) {
          setConfigEditing(false)
          setConfigView({
            status: 'error',
            openedAt: Date.now(),
            config: null,
            libraryDir: '',
            busy: false,
            error: String(error?.message ?? error),
          })
        }
      }

      const closeConfig = () => {
        setConfigEditing(false)
        setConfigView(null)
      }

      const saveConfig = async () => {
        if (!configView) return
        const libraryDir = String(configView.libraryDir ?? '').trim()
        if (!libraryDir) {
          setConfigView((current) => (current ? { ...current, error: '请先填写交接单文件夹的完整路径' } : current))
          return
        }
        setConfigView((current) => (current ? { ...current, busy: true, error: null } : current))
        try {
          const response = await fetch('/handoff/api/config', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ libraryDir }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            throw new Error(payload?.error?.message ?? payload?.error ?? `HTTP ${response.status}`)
          }
          await load()
          setConfigView(null)
          setFlash(`已保存交接单目录，当前活跃 ${payload.activeCount ?? 0} 条。`)
        } catch (error) {
          setConfigView((current) =>
            current ? { ...current, busy: false, error: String(error?.message ?? error) } : current,
          )
        }
      }

      const beginConfigEditing = async () => {
        if (!configView || configView.config?.envOverride) return
        const currentDir = configView.config?.hasIndex ? configView.config.libraryDir ?? '' : ''
        setConfigView((current) => (current ? { ...current, libraryDir: currentDir, error: null } : current))
        setConfigEditing(true)
        if (typeof pickDirectory === 'function') await pickLibraryDirectory()
      }

      const cancelConfigEditing = () => {
        setConfigView((current) =>
          current ? { ...current, busy: false, error: null, libraryDir: current.config?.libraryDir ?? '' } : current,
        )
        setConfigEditing(false)
      }

      const pickLibraryDirectory = async () => {
        if (!configView) return
        if (typeof pickDirectory !== 'function') {
          setConfigView((current) =>
            current ? { ...current, error: '当前 DSH 版本不支持文件夹选择器，请直接填写完整路径。' } : current,
          )
          return
        }
        setConfigView((current) => (current ? { ...current, busy: true, error: null } : current))
        try {
          const picked = await pickDirectory()
          setConfigView((current) =>
            current
              ? { ...current, busy: false, ...(picked ? { libraryDir: picked, error: null } : {}) }
              : current,
          )
        } catch (error) {
          setConfigView((current) =>
            current
              ? { ...current, busy: false, error: '打开文件夹选择器失败：' + String(error?.message ?? error) }
              : current,
          )
        }
      }

      const closeTokenNotice = () => {
        if (tokenNoticeDontShow) {
          try {
            window.localStorage.setItem(TOKEN_NOTICE_KEY, '1')
          } catch {
            // localStorage unavailable: remember only for this session.
          }
        }
        setShowTokenNotice(false)
      }

      const reopenTokenNotice = () => {
        try {
          window.localStorage.removeItem(TOKEN_NOTICE_KEY)
        } catch {
          // ignore storage failures
        }
        setTokenNoticeDontShow(false)
        setShowTokenNotice(true)
      }

      const isLibrary = state.mode === 'library'
      const leadText = isLibrary
        ? '本机交接单库：显示序号、名称、内容简述、最后更新时间等。点“继续这个话题”会在新对话输入框预填阅读提示（不会自动发送）；点“最后更新对话”里的标题可打开来源对话；点“编辑”修改内容，点“备份”查看/恢复旧版本，点“归档”移到下方归档区。'
        : '当前还没有配置真实交接单库，所以这里显示隔离的演示条目。点右上角“配置目录”，填写已有交接单文件夹的完整路径，就会切换到真实列表。'
      const noticeText = isLibrary
        ? '保存会改对应交接单和 _index.md，并在写入前备份当前版本（每个条目最多留 3 份）。恢复旧版本前也会先备份当前版。超过 30 天未更新的交接单会在插件自动检查时归档；归档不会删除正文。不会改 AGENTS.md。也可以输入 /handoff 话题名 让当前模型更新。其他窗口或外部程序改了文件，面板会自动同步；正在编辑的那份被别人改过时会提示先载入最新版本。'
        : '演示条目只用于预览。配置前先确认文件夹里有 _index.md（含“## 话题清单”）和话题 .md 文件；配置只写插件设置，不会搬动或修改你的交接单。'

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
                  editor.externalChange
                    ? h(
                        'div',
                        {
                          style: { ...styles.notice, marginBottom: 12, borderColor: 'var(--dsw-alias-brand-primary)' },
                          role: 'status',
                          'data-handoff-external-change': true,
                        },
                        h(
                          'div',
                          { style: { fontWeight: 600, marginBottom: 4 } },
                          '这份交接单在你编辑期间被其他窗口或外部程序改过了。',
                        ),
                        h(
                          'div',
                          null,
                          '你这里看到的是旧版本；直接保存会被拒绝，不会覆盖对方的内容。要使用最新版本，点下面的按钮（会丢掉你这边还没保存的修改）。想保留自己的修改，请先复制到别处。',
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
                              onClick: loadExternalEditor,
                            },
                            '载入最新版本',
                          ),
                        ),
                      )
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
                    h('span', { style: styles.fieldLabel }, '关键词 / 标签'),
                    h('span', { style: styles.fieldHint }, '用顿号或逗号分隔；写入 _index.md 的关键词字段，也会显示为列表里的标签筛选。'),
                    h('input', {
                      type: 'text',
                      style: styles.input,
                      value: editor.keywords || '',
                      disabled: editor.status === 'saving',
                      onChange: updateEditorField('keywords'),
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
                                style: styles.button,
                                disabled: Boolean(backupView.restoring),
                                onClick: () => void viewBackupDiff(backup.name),
                              },
                              '对比当前',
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
                  backupView.diff
                    ? h(
                        'div',
                        { style: styles.diffBox },
                        h(
                          'div',
                          { style: { ...styles.fieldLabel, marginBottom: 6 } },
                          '差异：备份 → 当前',
                        ),
                        backupView.diff.status === 'loading'
                          ? h('div', { style: styles.fieldHint }, '正在对比…')
                          : null,
                        backupView.diff.status === 'error'
                          ? h('div', { style: styles.error }, '对比失败：' + (backupView.diff.error ?? '未知错误'))
                          : null,
                        backupView.diff.status === 'ready' && backupView.diff.data
                          ? h(
                              React.Fragment,
                              null,
                              h(
                                'div',
                                { style: { ...styles.fieldHint, marginBottom: 8 } },
                                '正文：+' +
                                  backupView.diff.data.body.summary.added +
                                  ' 行，-' +
                                  backupView.diff.data.body.summary.removed +
                                  ' 行，未变 ' +
                                  backupView.diff.data.body.summary.unchanged +
                                  ' 行。备份时间：' +
                                  formatTime(backupView.diff.data.capturedAt),
                              ),
                              backupView.diff.data.title.changed
                                ? h(
                                    'div',
                                    { style: { marginBottom: 5, fontSize: 13, whiteSpace: 'pre-wrap' } },
                                    h('strong', null, '标题：'),
                                    ' ' + backupView.diff.data.title.before + ' → ' + backupView.diff.data.title.after,
                                  )
                                : null,
                              backupView.diff.data.summary.changed
                                ? h(
                                    'div',
                                    { style: { marginBottom: 5, fontSize: 13, whiteSpace: 'pre-wrap' } },
                                    h('strong', null, '简述：'),
                                    ' ' + (backupView.diff.data.summary.before || '（无）') + ' → ' + backupView.diff.data.summary.after,
                                  )
                                : null,
                              backupView.diff.data.keywords.changed
                                ? h(
                                    'div',
                                    { style: { marginBottom: 5, fontSize: 13, whiteSpace: 'pre-wrap' } },
                                    h('strong', null, '关键词：'),
                                    ' ' +
                                      (backupView.diff.data.keywords.before.join('、') || '（无）') +
                                      ' → ' +
                                      (backupView.diff.data.keywords.after.join('、') || '（无）'),
                                  )
                                : null,
                              !backupView.diff.data.title.changed &&
                              !backupView.diff.data.summary.changed &&
                              !backupView.diff.data.keywords.changed
                                ? h('div', { style: styles.fieldHint }, '标题、简述、关键词没有变化。')
                                : null,
                              backupView.diff.data.body.summary.added === 0 && backupView.diff.data.body.summary.removed === 0
                                ? h('div', { style: { ...styles.fieldHint, marginTop: 6 } }, '正文没有变化。')
                                : h(
                                    'div',
                                    {
                                      style: {
                                        marginTop: 8,
                                        paddingTop: 8,
                                        borderTop: '1px solid var(--dsw-alias-border-l1)',
                                        maxHeight: 440,
                                        overflow: 'auto',
                                      },
                                    },
                                    backupView.diff.data.body.lines.map((line, index) =>
                                      h(
                                        'div',
                                        {
                                          key: index,
                                          style: {
                                            ...styles.diffLine,
                                            ...(line.op === 'add'
                                              ? styles.diffAdd
                                              : line.op === 'remove'
                                                ? styles.diffRemove
                                                : styles.diffSame),
                                          },
                                        },
                                        (line.op === 'add' ? '+ ' : line.op === 'remove' ? '- ' : '  ') + (line.text || ' '),
                                      ),
                                    ),
                                  ),
                            )
                          : null,
                      )
                    : null,
                )
              : null,
          )
        : null

      const searchActive = Boolean(searchResult?.query)
      const searchIds = searchActive ? new Set((searchResult.hits ?? []).map((hit) => hit.id)) : null
      const searchSnippets = searchActive ? new Map((searchResult.hits ?? []).map((hit) => [hit.id, hit.snippet])) : null
      const allTags = [...new Set([...state.items, ...state.archivedItems].flatMap((item) => item.keywords ?? []))].sort(
        (left, right) => left.localeCompare(right, 'zh-CN'),
      )
      const matchesFilters = (item) =>
        (!searchIds || searchIds.has(item.id)) && (!activeTag || (item.keywords ?? []).includes(activeTag))
      const visibleItems = state.items.filter(matchesFilters)
      const visibleArchived = state.archivedItems.filter(matchesFilters)
      const visibleTotal = visibleItems.length + visibleArchived.length
      const filterActive = searchActive || Boolean(activeTag)
      const knownItems = new Map(
        [...state.items, ...state.archivedItems].map((item) => [item.id, item.name || item.title || item.id]),
      )
      const renderSourceConversation = (item) => {
        if (isLibrary && item.lastSessionId) {
          return h(
            'button',
            {
              type: 'button',
              style: styles.linkButton,
              title: '打开最后更新这份交接单的对话',
              onClick: () => openSource(item),
            },
            (item.lastSessionTitle || '未命名对话') + ' ↗',
          )
        }
        return h('span', null, isLibrary ? librarySourceLabel(item) : updateSourceLabel(item.updatedVia))
      }

      const toolbarView = isLibrary
        ? h(
            React.Fragment,
            null,
            h(
              'div',
              { style: styles.toolbar },
              h('input', {
                type: 'search',
                style: styles.toolInput,
                placeholder: '搜索名称、简述、关键词、标签或正文…',
                value: searchText,
                onChange: (event) => {
                  const value = event.target.value
                  setSearchText(value)
                  if (!value.trim()) setSearchResult(null)
                },
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void runSearch()
                  }
                },
              }),
              h(
                'button',
                { type: 'button', style: styles.button, disabled: searching, onClick: () => void runSearch() },
                searching ? '搜索中…' : '搜索',
              ),
              filterActive || searchText
                ? h('button', { type: 'button', style: styles.button, onClick: clearFilters }, '清除筛选')
                : null,
              h('button', { type: 'button', style: styles.button, onClick: () => void openIndexView() }, '索引校验'),
              h('button', { type: 'button', style: styles.button, onClick: () => void openHistory() }, '操作历史'),
            ),
            searchActive && searchResult?.error
              ? h('div', { style: { ...styles.error, marginBottom: 8 } }, '搜索失败：' + searchResult.error)
              : null,
            searchActive && !searchResult?.error
              ? h(
                  'div',
                  { style: { ...styles.fieldHint, marginBottom: 8 } },
                  '搜索“' +
                    searchResult.query +
                    '”：' +
                    searchResult.total +
                    ' 条匹配' +
                    (activeTag ? '（标签“' + activeTag + '”筛选后 ' + visibleTotal + ' 条）' : '') +
                    '。匹配正文时会在条目下方显示摘录。',
                )
              : null,
            activeTag
              ? h(
                  'div',
                  { style: { ...styles.fieldHint, marginBottom: 8 } },
                  '标签“' + activeTag + '”筛选，当前显示 ' + visibleTotal + ' 条；再点一次标签可取消。',
                )
              : null,
            allTags.length > 0
              ? h(
                  'div',
                  { style: styles.tagRow },
                  h('span', { style: { ...styles.fieldHint, flexShrink: 0 } }, '标签：'),
                  h(
                    'div',
                    { style: { ...styles.tagTrack, ...(tagsExpanded ? styles.tagTrackOpen : {}) } },
                    ...allTags.map((tag) =>
                      h(
                        'button',
                        {
                          key: tag,
                          type: 'button',
                          style: { ...styles.tagChip, ...(activeTag === tag ? styles.tagChipActive : {}) },
                          onClick: () => setActiveTag((current) => (current === tag ? null : tag)),
                        },
                        tag,
                      ),
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      style: { ...styles.button, padding: '3px 10px', fontSize: 12, flexShrink: 0 },
                      onClick: () => setTagsExpanded((current) => !current),
                    },
                    tagsExpanded ? '收起' : '展开全部',
                  ),
                )
              : null,
          )
        : null

      const configLocked = Boolean(configView?.config?.envOverride)
      const configSourceLabel = (source) =>
        source === 'environment'
          ? '环境变量 DSH_HANDOFF_LIBRARY（会覆盖面板设置）'
          : source === 'settings'
            ? '插件设置 settings.json'
            : '默认路径'
      const configViewNode = configView
        ? h(
            'div',
            { style: { ...styles.card, marginBottom: 18 }, 'data-handoff-config': true },
            h(
              'div',
              { style: styles.sectionHead },
              h('h2', { style: styles.sectionTitle }, '配置交接单目录'),
              h(
                'button',
                { type: 'button', style: styles.button, disabled: configView.busy, onClick: closeConfig },
                '关闭',
              ),
            ),
            h(
              'div',
              { style: { ...styles.fieldHint, marginBottom: 10 } },
              '填写本机已有交接单文件夹的完整路径，例如 D:/workzone for dsh/personal/交接单。文件夹里需要有 _index.md（里面包含“## 话题清单”分区）和话题 .md 文件。保存只会写插件设置，不会搬动、新建或修改你的交接单。',
            ),
            configView.error
              ? h('div', { style: { ...styles.error, marginBottom: 8 }, role: 'alert' }, '配置失败：' + configView.error)
              : null,
            configView.status === 'loading'
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在读取当前配置…')
              : null,
            configView.status === 'ready' && configView.config
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { style: { ...styles.notice, marginBottom: 10 } },
                    h('div', null, '当前读取的是：' + configSourceLabel(configView.config.source)),
                    h('div', null, '当前路径：' + (configView.config.libraryDir || '未设置')),
                    h(
                      'div',
                      null,
                      configView.config.exists
                        ? configView.config.hasIndex
                          ? '目录存在，检测到 ' + configView.config.activeCount + ' 条活跃交接单。'
                          : '目录存在，但里面没有可读的 _index.md。'
                        : '当前路径不存在；可以在下面填写新路径。',
                    ),
                    configView.config.error ? h('div', null, '提示：' + configView.config.error) : null,
                  ),
                  configLocked
                    ? h(
                        'div',
                        { style: { ...styles.error, marginBottom: 8 } },
                        '当前设置了 DSH_HANDOFF_LIBRARY 环境变量，它会覆盖面板配置；要使用面板配置，请先移除该环境变量并重启 DSH。',
                      )
                    : null,
                  configEditing
                    ? h(
                        React.Fragment,
                        null,
                        h('label', { style: { ...styles.fieldHint, display: 'block', marginBottom: 4 } }, '新的交接单文件夹完整路径'),
                  h(
                    'div',
                    { style: { display: 'flex', gap: 8, alignItems: 'stretch', flexWrap: 'wrap', marginBottom: 10 } },
                    h('input', {
                      type: 'text',
                      value: configView.libraryDir,
                      disabled: configView.busy || configLocked,
                      placeholder: '例如 D:/workzone for dsh/personal/交接单',
                      spellCheck: false,
                      style: { ...styles.toolInput, flex: '1 1 340px', minWidth: 0, boxSizing: 'border-box' },
                      onChange: (event) =>
                        setConfigView((current) =>
                          current ? { ...current, libraryDir: event.target.value, error: null } : current,
                        ),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void saveConfig()
                        }
                      },
                    }),
                    h(
                      'button',
                      {
                        type: 'button',
                        style: { ...styles.button, whiteSpace: 'nowrap' },
                        disabled: configView.busy || configLocked || typeof pickDirectory !== 'function',
                        title:
                          typeof pickDirectory === 'function'
                            ? '打开系统文件夹选择器，选中后点“保存并检查”'
                            : '当前 DSH 版本不支持文件夹选择器，请直接填写路径',
                        onClick: () => void pickLibraryDirectory(),
                      },
                      '选择文件夹…',
                    ),
                  ),
                  typeof pickDirectory !== 'function'
                    ? h(
                        'div',
                        { style: { ...styles.fieldHint, marginBottom: 8 } },
                        '当前 DSH 版本没有提供文件夹选择器，请直接填写或粘贴完整路径。',
                      )
                    : null,
                  h(
                    'div',
                    { style: { ...styles.actions, marginBottom: 0 } },
                    h(
                      'button',
                      {
                        type: 'button',
                        style: styles.primaryButton,
                        disabled: configView.busy || configLocked,
                        onClick: () => void saveConfig(),
                      },
                      configView.busy ? '检查中…' : '保存并检查',
                    ),
                    h(
                      'button',
                      { type: 'button', style: styles.button, disabled: configView.busy, onClick: cancelConfigEditing },
                      '取消更改',
                    ),
                  ),
                  h(
                    'div',
                    { style: { ...styles.fieldHint, marginTop: 8 } },
                    '保存前会验证路径存在、是文件夹、能读到 _index.md 和“话题清单”；验证不通过不会写入设置。切换前会把旧 settings.json 备份到 ~/.dsh/handoff/library-settings-backups/（最多 5 份）。',
                  ),
                      )
                    : h(
                        'div',
                        { style: { ...styles.actions, marginBottom: 8 } },
                        h(
                          'button',
                          {
                            type: 'button',
                            style: styles.primaryButton,
                            disabled: configView.busy || configLocked,
                            onClick: () => void beginConfigEditing(),
                          },
                          '更改目录',
                        ),
                        h(
                          'div',
                          { style: { ...styles.fieldHint } },
                          configLocked
                            ? '当前由环境变量 DSH_HANDOFF_LIBRARY 指定，暂时不能在面板里更改。'
                            : '选择或填写另一个交接单文件夹，验证通过后才会切换。',
                        ),
                      ),
                )
              : null,
          )
        : null

      const indexViewNode = indexView
        ? h(
            'div',
            { style: { ...styles.card, marginBottom: 18 }, 'data-handoff-index-check': true },
            h(
              'div',
              { style: styles.sectionHead },
              h('h2', { style: styles.sectionTitle }, '索引校验'),
              h(
                'button',
                { type: 'button', style: styles.button, disabled: indexView.busy, onClick: closeIndexView },
                '关闭',
              ),
            ),
            indexView.error
              ? h('div', { style: { ...styles.error, marginBottom: 8 }, role: 'alert' }, indexView.error)
              : null,
            indexView.status === 'loading'
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在检查 _index.md 与活跃文件…')
              : null,
            indexView.status === 'ready' && indexView.check
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { style: { ...styles.fieldHint, marginBottom: 8 } },
                    '活跃文件 ' +
                      indexView.check.activeCount +
                      ' 个，索引行 ' +
                      indexView.check.indexEntryCount +
                      ' 条，归档 ' +
                      indexView.check.archivedCount +
                      ' 份。',
                  ),
                  indexView.check.healthy
                    ? h(
                        'div',
                        { style: { ...styles.fieldHint, marginBottom: 8 } },
                        indexView.check.issues.length === 0
                          ? '索引与活跃文件一致，没有问题。'
                          : '没有错误；另有 ' + indexView.check.warningCount + ' 条提醒。',
                      )
                    : h(
                        'div',
                        { style: { ...styles.error, marginBottom: 8 } },
                        '发现 ' + indexView.check.errorCount + ' 个错误。可以查看下面的问题，再点“重新生成索引”。',
                      ),
                  indexView.check.issues.length > 0
                    ? h(
                        'ul',
                        { style: { margin: '0 0 10px', paddingLeft: 20, fontSize: 13, lineHeight: '22px' } },
                        ...indexView.check.issues.map((issue, index) =>
                          h(
                            'li',
                            {
                              key: index,
                              style:
                                issue.severity === 'error'
                                  ? { color: 'var(--dsw-alias-state-error-primary)' }
                                  : { color: 'var(--dsw-alias-label-secondary)' },
                            },
                            '[' + issue.code + '] ' + issue.message,
                          ),
                        ),
                      )
                    : null,
                  h(
                    'div',
                    { style: { ...styles.actions, marginBottom: 0 } },
                    h(
                      'button',
                      {
                        type: 'button',
                        style: styles.primaryButton,
                        disabled: indexView.busy,
                        onClick: () => void rebuildIndex(),
                      },
                      indexView.busy ? '正在重建…' : '重新生成索引',
                    ),
                  ),
                  h(
                    'div',
                    { style: { ...styles.fieldHint, marginTop: 8 } },
                    '重新生成会以当前活跃文件为准：保留合法的已有行，补上缺失行，移除不存在/已归档/重复行。旧索引会备份到 ' +
                      '~/.dsh/handoff/library-index-backups/（最多留 10 份）。',
                  ),
                )
              : null,
          )
        : null

      const historyViewNode = historyView
        ? h(
            'div',
            { style: { ...styles.card, marginBottom: 18 }, 'data-handoff-history': true },
            h(
              'div',
              { style: styles.sectionHead },
              h(
                'h2',
                { style: styles.sectionTitle },
                '操作历史' + (historyView.status === 'ready' ? '（' + historyView.total + '）' : ''),
              ),
              h('button', { type: 'button', style: styles.button, onClick: closeHistory }, '关闭'),
            ),
            historyView.error
              ? h('div', { style: { ...styles.error, marginBottom: 8 }, role: 'alert' }, historyView.error)
              : null,
            historyView.status === 'loading'
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '正在读取操作历史…')
              : null,
            historyView.status === 'ready' && historyView.events.length === 0
              ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, '还没有操作记录。')
              : null,
            historyView.status === 'ready'
              ? historyView.events.map((event, index) => {
                  const itemName = event.itemId
                    ? knownItems.get(event.itemId) || String(event.itemId).replace(/\.md$/i, '')
                    : '全库'
                  const details = []
                  if ((event.kind === 'handoff-command' || event.kind === 'save') && event.lastSessionTitle) {
                    details.push('对话：' + event.lastSessionTitle)
                  }
                  if (event.kind === 'archive' || event.kind === 'restore-archive') {
                    if (event.originalUpdatedAt) details.push('原更新时间：' + event.originalUpdatedAt)
                  }
                  if (event.kind === 'index-rebuild') {
                    details.push('新增 ' + (event.added ?? []).length + ' 行，移除 ' + (event.removed ?? []).length + ' 行')
                  }
                  if (event.kind === 'config' && event.libraryDir) details.push('目录：' + event.libraryDir)
                  if (event.backup && event.kind === 'save') details.push('备份：' + event.backup)
                  return h(
                    'div',
                    { key: event.at + '-' + index, style: { borderTop: '1px solid var(--dsw-alias-border-l1)', padding: '9px 0' } },
                    h(
                      'div',
                      { style: { display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' } },
                      h('strong', { style: { fontSize: 14 } }, event.action),
                      h('span', { style: { fontSize: 13 } }, '《' + itemName + '》'),
                      h('span', { style: { ...styles.fieldHint, marginLeft: 'auto' } }, formatTime(event.at)),
                    ),
                    details.length > 0
                      ? h('div', { style: { ...styles.fieldHint, marginTop: 3 } }, details.join(' · '))
                      : null,
                  )
                })
              : null,
          )
        : null

      const renderCardTags = (item) => {
        const tags = Array.isArray(item.keywords) ? item.keywords : []
        if (!isLibrary || tags.length === 0) return null
        const expanded = Boolean(expandedCardTags[item.id])
        return h(
          'div',
          { style: { ...styles.tagRow, margin: '-6px 0 12px' } },
          h('span', { style: { ...styles.fieldHint, flexShrink: 0 } }, '标签：'),
          h(
            'div',
            { style: { ...styles.tagTrack, ...(expanded ? styles.tagTrackOpen : {}) } },
            ...tags.map((tag) =>
              h(
                'button',
                {
                  key: tag,
                  type: 'button',
                  style: { ...styles.tagChip, ...(activeTag === tag ? styles.tagChipActive : {}) },
                  onClick: () => setActiveTag((current) => (current === tag ? null : tag)),
                },
                tag,
              ),
            ),
          ),
          h(
            'button',
            {
              type: 'button',
              style: { ...styles.button, padding: '3px 10px', fontSize: 12, flexShrink: 0 },
              onClick: () =>
                setExpandedCardTags((current) => ({ ...current, [item.id]: !current[item.id] })),
            },
            expanded ? '收起' : '展开全部',
          ),
        )
      }

      const tokenNoticeNode = showTokenNotice
        ? h(
            'div',
            {
              style: {
                position: 'fixed',
                inset: 0,
                zIndex: 2000,
                background: 'rgba(0, 0, 0, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 24,
              },
              'data-handoff-token-notice': true,
            },
            h(
              'div',
              {
                role: 'dialog',
                'aria-modal': true,
                'aria-labelledby': 'dsh-handoff-token-title',
                style: {
                  ...styles.card,
                  width: 'min(560px, 100%)',
                  maxHeight: '88vh',
                  overflow: 'auto',
                  borderColor: 'var(--dsw-alias-border-l2)',
                  background: 'var(--dsw-alias-bg-base)',
                  boxShadow: '0 18px 50px rgba(0, 0, 0, 0.3)',
                  padding: '20px 22px',
                },
              },
              h(
                'h2',
                { id: 'dsh-handoff-token-title', style: { ...styles.sectionTitle, marginBottom: 10, fontSize: 17 } },
                '费用提醒：/handoff 会消耗 token',
              ),
              h(
                'p',
                { style: { margin: '0 0 10px', fontSize: 14, lineHeight: '23px' } },
                '在对话里输入 /handoff 会让当前模型多跑一轮：读取目标交接单全文、重写并保存。这一轮会消耗 token，是否收费取决于你使用的模型提供方。',
              ),
              h(
                'p',
                { style: { margin: '0 0 10px', ...styles.fieldHint } },
                '面板里的查看、编辑、保存、备份、恢复、归档、搜索、索引校验和配置目录都是本机操作，不会主动调用模型。',
              ),
              h(
                'p',
                { style: { margin: '0 0 14px', ...styles.fieldHint } },
                '使用 /handoff 时，目标交接单的全文也会交给当前模型；请确认其中没有不想发送给模型提供方的敏感信息。',
              ),
              h(
                'label',
                {
                  style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, marginBottom: 14 },
                },
                h('input', {
                  type: 'checkbox',
                  checked: tokenNoticeDontShow,
                  onChange: (event) => setTokenNoticeDontShow(event.target.checked),
                }),
                '此后不再显示',
              ),
              h(
                'div',
                { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
                h(
                  'button',
                  { type: 'button', style: styles.primaryButton, onClick: closeTokenNotice },
                  '我知道了',
                ),
              ),
            ),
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
            h('span', { style: styles.badge }, isLibrary ? '真实交接单 · 可编辑' : '演示模式 · 未配置'),
            h(
              'button',
              {
                type: 'button',
                style: { ...styles.button, marginLeft: 'auto' },
                onClick: () => void openConfig(),
              },
              '配置目录',
            ),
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
          toolbarView,
          configViewNode,
          indexViewNode,
          historyViewNode,
          editorView,
          backupViewNode,
          h(
            'div',
            { style: styles.sectionHead },
            h('h2', { style: styles.sectionTitle }, isLibrary ? '本机交接单' : '隔离测试条目'),
            h(
              'span',
              {
                style: { ...styles.fieldHint, marginLeft: 'auto' },
                'data-handoff-sync': syncMode,
              },
              syncMode === 'live' ? '实时同步中' : '每 10 秒自动刷新',
            ),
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
          state.status === 'ready' && visibleItems.length === 0
            ? h(
                'div',
                { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } },
                isLibrary
                  ? filterActive
                    ? '没有符合当前搜索/标签筛选的活跃交接单。'
                    : '索引里还没有活跃交接单。'
                  : '测试库为空。',
              )
            : null,
          state.status === 'ready'
            ? visibleItems.map((item) =>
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
                              disabled: item.missing === true,
                              title:
                                item.missing === true
                                  ? '正文文件缺失，无法继续这个话题'
                                  : '打开新对话，把这份交接单的阅读提示放进输入框；不会自动发送或调用模型',
                              onClick: () => startContinueTopic(item),
                            },
                            '继续这个话题',
                          ),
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
                  searchSnippets?.get(item.id)
                    ? h(
                        'div',
                        { style: { ...styles.fieldHint, margin: '-6px 0 10px' } },
                        '匹配：' + searchSnippets.get(item.id),
                      )
                    : null,
                  renderCardTags(item),
                  h(
                    'div',
                    { style: styles.meta },
                    h('span', { style: styles.metaLabel }, '最后更新时间'),
                    h('span', null, formatTime(item.updatedAt)),
                    h('span', { style: styles.metaLabel }, '最后更新对话'),
                    renderSourceConversation(item),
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
                  h(
                    'h2',
                    { style: styles.sectionTitle },
                    '已归档交接单（' +
                      visibleArchived.length +
                      (filterActive && visibleArchived.length !== state.archivedItems.length
                        ? ' / ' + state.archivedItems.length
                        : '') +
                      '）',
                  ),
                ),
                state.archivedItems.length === 0
                  ? h(
                      'div',
                      { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13, marginBottom: 14 } },
                      '还没有归档的交接单。超过 30 天没更新的会出现在这里；也可以点上面的“归档”手动归档。',
                    )
                  : filterActive && visibleArchived.length === 0
                    ? h(
                        'div',
                        { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 13, marginBottom: 14 } },
                        '没有符合当前搜索/标签筛选的已归档交接单。',
                      )
                    : visibleArchived.map((item) =>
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
                        searchSnippets?.get(item.id)
                          ? h(
                              'div',
                              { style: { ...styles.fieldHint, margin: '-6px 0 10px' } },
                              '匹配：' + searchSnippets.get(item.id),
                            )
                          : null,
                        renderCardTags(item),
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
                          renderSourceConversation(item),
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
            h(
              'div',
              null,
              isLibrary
                ? '数据目录：' + (state.library?.directory || '未配置') + '（保存自动备份，最多保留 3 份）'
                : '演示数据目录：~/.dsh/handoff/test-store（可用 DSH_HANDOFF_DATA_DIR 覆盖）。真实交接单尚未接入。',
            ),
            h(
              'button',
              {
                type: 'button',
                style: { ...styles.button, padding: '2px 8px', fontSize: 11, marginTop: 6 },
                onClick: reopenTokenNotice,
              },
              '重新显示费用提醒',
            ),
          ),
        ),
        tokenNoticeNode,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // Resolve the optional service at click time, not once during apply():
        // on DSH 0.4 the client plugin can load before uiWorkspace is active.
        // HandoffPanel still accepts manual paths if the service is unavailable.
        const pickDirectory = async () => {
          const uiWorkspace = ctx.get('uiWorkspace')
          if (!uiWorkspace || typeof uiWorkspace.pickDirectory !== 'function') {
            throw new Error('当前 DSH 版本没有提供文件夹选择器，请直接填写或粘贴完整路径。')
          }
          return uiWorkspace.pickDirectory()
        }
        const openSourceConversation = (sessionId) => {
          const id = String(sessionId ?? '').trim()
          if (!id) throw new Error('这份交接单没有记录来源对话。')
          const uiWorkspace = ctx.get('uiWorkspace')
          if (!uiWorkspace || typeof uiWorkspace.openSession !== 'function') {
            throw new Error('当前 DSH 版本不支持打开来源对话，请手动在左侧找到该对话。')
          }
          uiWorkspace.openSession(id)
        }
        const buildContinuePrompt = (item) => {
          const title = String(item?.title || item?.name || item?.id || '未命名话题').replace(/\s+/g, ' ').trim() || '未命名话题'
          const id = String(item?.id ?? '').trim()
          return [
            '请先读交接单《' + title + '》' + (id ? '（文件 ' + id + '）' : '') + '：先看交接单总目录 _index.md 里这一行，再读对应话题全文。',
            '读完后先用两三句话确认你理解的现状、待办和下一步；在我明确说“更新交接单”之前，不要修改交接单。',
            id ? '读取时只读这份话题，不要读其他话题。' : '',
          ].filter(Boolean).join('\n')
        }
        const continueTopic = (item) => {
          const uiWorkspace = ctx.get('uiWorkspace')
          if (!uiWorkspace || typeof uiWorkspace.startSession !== 'function') {
            throw new Error('当前 DSH 版本不支持从面板新建对话，请点击左侧“新会话”后手动说明要接续的话题。')
          }
          uiWorkspace.startSession(undefined, { prompt: buildContinuePrompt(item), whenDraftExists: 'append' })
        }
        const PanelWithDirectoryPicker = (props) =>
          h(HandoffPanel, {
            ...props,
            pickDirectory,
            openSourceConversation,
            continueTopic,
          })
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'handoff' }, PanelWithDirectoryPicker),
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
