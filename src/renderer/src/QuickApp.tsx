import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, FileText, FileUp, FolderOpen, Link2, Loader2, StickyNote, X } from 'lucide-react';
import type { QuickAddKind, Resource, Stats } from '@shared/types';
import { api, applyAppearance, applyMotion } from './lib';
import { ToastProvider, useToast } from './components/Toast';
import { BrandMark } from './components/BrandMark';

/** 从一段文本里抽取第一个像链接的片段 */
function extractUrl(text: string): string {
  const m = text.match(/(?:https?:\/\/|www\.)[^\s，。；、"'<>）)]+/i);
  if (m) return m[0].replace(/[.,;)]+$/, '');
  // 裸域名
  const m2 = text.match(/\b[\w-]+(\.[\w-]+)+\/\S*/);
  return m2 ? `https://${m2[0]}` : '';
}

function QuickInner() {
  const toast = useToast();
  const [kind, setKind] = useState<QuickAddKind>('link');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [filePath, setFilePath] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState('');
  const [cats, setCats] = useState<string[]>([]);
  const [suggest, setSuggest] = useState<Resource[]>([]);
  const [saving, setSaving] = useState(false);

  const urlRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const lastUrlRef = useRef('');
  const dirtyRef = useRef(false);

  const loadCats = useCallback(async () => {
    const st: Stats = await api.getStats();
    setCats(st.categories.map((c) => c.name));
    if (st.categories[0]?.name) setCategory((prev) => prev || '');
  }, []);

  const reset = useCallback((nextKind: QuickAddKind = 'link') => {
    setKind(nextKind);
    setUrl('');
    setTitle('');
    setCategory('');
    setTags('');
    setDescription('');
    setNotes('');
    setFavorite(false);
    setFilePath('');
    setFetchMsg('');
    setSuggest([]);
    dirtyRef.current = false;
    lastUrlRef.current = '';
    window.setTimeout(() => (nextKind === 'link' ? urlRef : titleRef).current?.focus(), 30);
  }, []);

  // 主进程通知：全局快捷键唤起时清空并聚焦
  useEffect(() => {
    return api.onQuickAdd((nextKind) => {
      reset(nextKind ?? 'link');
      void loadCats();
    });
  }, [reset, loadCats]);

  useEffect(() => {
    // 先套用主题与动效，避免深色模式下窗口闪白
    void api.getSettings().then((s) => {
        applyAppearance(s);
      applyMotion(s.motionLevel);
    });
    void loadCats();
    window.setTimeout(() => urlRef.current?.focus(), 60);
  }, [loadCats]);

  // 自动抓取标题：URL 停止输入 500ms 后触发
  useEffect(() => {
    const u = url.trim();
    if (kind !== 'link' || !/^https?:\/\//i.test(u) || u === lastUrlRef.current) return;
    const timer = window.setTimeout(async () => {
      lastUrlRef.current = u;
      setFetching(true);
      setFetchMsg('正在抓取页面标题…');
      try {
        const meta = await api.fetchMeta(u);
        if (meta.ok) {
          if (!dirtyRef.current && !title.trim()) setTitle(meta.title);
          if (!dirtyRef.current && !description.trim() && meta.description) {
            setDescription(meta.description.slice(0, 300));
          }
          setFetchMsg(`已抓取：${meta.siteName || u}`);
        } else {
          setFetchMsg(`自动抓取失败（${meta.error}），可手动填写标题`);
        }
      } catch {
        setFetchMsg('自动抓取失败，可手动填写标题');
      } finally {
        setFetching(false);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [url, title, description, kind]);

  // 重复检测
  useEffect(() => {
    const u = url.trim();
    if (kind !== 'link' || !/^https?:\/\//i.test(u)) {
      setSuggest([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const all = await api.listResources({ text: u.slice(0, 60), limit: 5 });
      const hit = all.filter((r) => r.url && urlLooksSame(r.url, u)).slice(0, 4);
      setSuggest(hit);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [url, kind]);

  // 键盘快捷：Ctrl+Enter 保存并关闭，Esc 关闭，Ctrl+Shift+Enter 保存并继续
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.close();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void submit(e.shiftKey);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'l' && kind === 'link') {
        e.preventDefault();
        urlRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const submit = async (keepOpen = false): Promise<boolean> => {
    const finalUrl = kind === 'link' ? url.trim() : '';
    const finalFile = kind === 'file' ? filePath.trim() : '';
    const finalTitle = title.trim();
    const finalNotes = notes.trim();
    if (kind === 'link' && !finalUrl) {
      toast('请填写网页链接', 'error');
      urlRef.current?.focus();
      return false;
    }
    if (kind === 'file' && !finalFile) {
      toast('请选择本地文件', 'error');
      return false;
    }
    if (kind === 'note' && !finalTitle && !finalNotes) {
      toast('请填写标题或笔记内容', 'error');
      titleRef.current?.focus();
      return false;
    }
    const savedTitle =
      finalTitle ||
      (kind === 'link' ? finalUrl : kind === 'file' ? titleFromFile(finalFile) : firstLine(finalNotes));
    if (!savedTitle) {
      toast('请填写标题', 'error');
      titleRef.current?.focus();
      return false;
    }
    setSaving(true);
    try {
      await api.createResource({
        title: savedTitle,
        kind,
        url: finalUrl || undefined,
        filePath: finalFile || undefined,
        category: category.trim() || undefined,
        tags: tags
          .split(/[,;，；\s]+/)
          .map((t) => t.trim())
          .filter(Boolean),
        description: description.trim() || undefined,
        notes: finalNotes || undefined,
        favorite,
        custom: {},
        source: 'quick',
      });
      toast(keepOpen ? '已保存，继续录入下一条' : '已保存', 'success');
      if (keepOpen) reset(kind);
      else window.close();
      return true;
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const pasteText = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast('剪贴板为空', 'info');
        return;
      }
      const firstLine = text.split(/\r?\n/)[0].trim();
      const found = extractUrl(firstLine);
      if (kind === 'link' && found) {
        setUrl(found);
        if (!title.trim()) setTitle(firstLine.replace(found, '').trim().slice(0, 120));
        toast('已从剪贴板识别链接', 'success');
      } else if (kind === 'file') {
        setFilePath(firstLine);
        if (!title.trim()) setTitle(titleFromFile(firstLine));
        toast('已把剪贴板首行填入文件路径', 'success');
      } else {
        setNotes((prev) => (prev ? `${prev}\n${text}` : text));
        toast('剪贴板内容已写入备注', 'success');
      }
    } catch {
      toast('无法读取剪贴板，请手动粘贴（Ctrl+V）', 'error');
    }
  };

  const pickFile = async () => {
    const picked = await api.pickLocalFile();
    if (!picked) return;
    setFilePath(picked);
    if (!title.trim()) setTitle(titleFromFile(picked));
  };

  return (
    <div className="quick">
      <div className="q-head">
        <BrandMark />
        <span style={{ flex: 1 }}>快速添加资源</span>
        <button className="btn ghost sm" onClick={pasteText} title="从剪贴板识别">
          <FileUp size={12} /> 粘贴识别
        </button>
        <button className="btn ghost icon sm" onClick={() => window.close()} title="关闭 (Esc)">
          <X size={13} />
        </button>
      </div>

      <div className="q-body">
        <div className="quick-type-tabs" role="tablist" aria-label="资源类型">
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'link'}
            className={kind === 'link' ? 'on' : ''}
            onClick={() => setKind('link')}
          >
            <Link2 size={13} /> 网页链接
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'file'}
            className={kind === 'file' ? 'on' : ''}
            onClick={() => setKind('file')}
          >
            <FileText size={13} /> 本地文件
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={kind === 'note'}
            className={kind === 'note' ? 'on' : ''}
            onClick={() => setKind('note')}
          >
            <StickyNote size={13} /> 笔记备忘
          </button>
        </div>

        {kind === 'link' && (
          <div>
            <input
              ref={urlRef}
              className="input"
              placeholder="粘贴网页链接，停止输入后自动读取标题"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                dirtyRef.current = false;
              }}
              onPaste={async (e) => {
                const text = e.clipboardData.getData('text');
                if (!text.trim()) return;
                const found = extractUrl(text);
                if (found && !/^https?:\/\//i.test(text.trim())) {
                  e.preventDefault();
                  setUrl(found);
                  const rest = text.replace(found, '').trim();
                  if (rest && !titleRef.current?.value.trim()) setTitle(rest.slice(0, 120));
                }
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  titleRef.current?.focus();
                }
              }}
            />
            <div className="fetch-tip">
              {fetching ? (
                <>
                  <Loader2 size={12} className="spin" /> {fetchMsg}
                </>
              ) : (
                fetchMsg
              )}
            </div>
          </div>
        )}

        {kind === 'link' && suggest.length > 0 && (
          <div
            style={{
              background: 'var(--warn)',
              color: '#fff',
              borderRadius: 5,
              padding: '5px 9px',
              fontSize: 11,
            }}
          >
            库中已存在相似链接：
            {suggest.map((s) => s.title).join('、')}
          </div>
        )}

        <div>
          <input
            ref={titleRef}
            className="input"
            placeholder={kind === 'note' ? '标题（留空时取笔记首行）' : '标题（留空时自动生成）'}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              dirtyRef.current = true;
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') void submit(false);
            }}
          />
        </div>

        {kind === 'file' && (
          <div className="row">
            <input
              className="input"
              placeholder="选择本地文件，或直接粘贴完整路径"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <button className="btn" type="button" onClick={() => void pickFile()}>
              <FolderOpen size={13} /> 选择
            </button>
          </div>
        )}

        <div className="row">
          <input
            className="input"
            placeholder="分类（可选）"
            list="quick-cats"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <datalist id="quick-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <input
          className="input"
          placeholder="标签，多个用逗号分隔"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />

        {kind !== 'note' && (
          <textarea
            className="textarea"
            rows={2}
            placeholder="描述（可选）"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        )}

        <textarea
          className="textarea"
          rows={kind === 'note' ? 5 : 2}
          placeholder={kind === 'note' ? '笔记内容（标题留空时取首行）' : '备注（可选）'}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />

        <label className="checkbox">
          <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
          加入收藏
        </label>
      </div>

      <div className="q-foot">
        <button className="btn primary" onClick={() => void submit(false)} disabled={saving}>
          <Check size={13} /> 保存
        </button>
        <button className="btn" onClick={() => void submit(true)} disabled={saving} title="保存后不清空，继续录入">
          保存并继续
        </button>
        <div className="spacer" />
        <span className="hint">
          <span className="kbd">Ctrl</span>+<span className="kbd">Enter</span> 保存 ·{' '}
          <span className="kbd">Esc</span> 关闭
        </span>
      </div>
    </div>
  );
}

function urlLooksSame(a: string, b: string): boolean {
  const norm = (u: string) => u.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
  return norm(a) === norm(b);
}

function titleFromFile(path: string): string {
  const name = path.split(/[\\/]/).filter(Boolean).pop() ?? '';
  return name.replace(/\.[^.]+$/, '') || name;
}

function firstLine(value: string): string {
  return value.split(/\r?\n/).find((line) => line.trim())?.trim().slice(0, 120) ?? '';
}

export default function QuickApp() {
  return (
    <ToastProvider>
      <QuickInner />
    </ToastProvider>
  );
}
