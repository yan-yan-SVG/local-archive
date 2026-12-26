import { useRef, useState } from 'react';
import { FileText, FolderOpen, Link2, StickyNote, WandSparkles } from 'lucide-react';
import type { QuickAddKind, Resource } from '@shared/types';
import { api } from '../lib';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface Props {
  initialKind: QuickAddKind;
  category?: string | null;
  allCategories: string[];
  onClose: () => void;
  onSaved: (resource: Resource) => void;
}

const KINDS: { value: QuickAddKind; label: string; icon: React.ReactNode }[] = [
  { value: 'link', label: '网页链接', icon: <Link2 size={14} /> },
  { value: 'file', label: '本地文件', icon: <FileText size={14} /> },
  { value: 'note', label: '笔记备忘', icon: <StickyNote size={14} /> },
];

export function ResourceEditor({ initialKind, category, allCategories, onClose, onSaved }: Props) {
  const toast = useToast();
  const [kind, setKind] = useState<QuickAddKind>(initialKind);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [filePath, setFilePath] = useState('');
  const [categoryValue, setCategoryValue] = useState(category ?? '');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  const pickFile = async () => {
    const picked = await api.pickLocalFile();
    if (!picked) return;
    setFilePath(picked);
    if (!title.trim()) setTitle(titleFromFile(picked));
  };

  const fillFromUrl = async () => {
    const normalized = normalizeUrl(url);
    if (!normalized) return;
    setUrl(normalized);
    setFetching(true);
    try {
      const meta = await api.fetchMeta(normalized);
      if (meta.ok) {
        if (!title.trim()) setTitle(meta.title);
        if (!description.trim() && meta.description) setDescription(meta.description.slice(0, 300));
        toast(`已读取：${meta.siteName || meta.title}`, 'success');
      } else {
        toast('未能读取网页标题，可手动填写', 'info');
      }
    } finally {
      setFetching(false);
    }
  };

  const submit = async () => {
    const normalizedUrl = kind === 'link' ? normalizeUrl(url) : '';
    const finalFile = kind === 'file' ? filePath.trim() : '';
    const finalNotes = notes.trim();
    if (kind === 'link' && !normalizedUrl) {
      toast('请填写有效的网页链接', 'error');
      urlRef.current?.focus();
      return;
    }
    if (kind === 'file' && !finalFile) {
      toast('请选择本地文件', 'error');
      return;
    }
    if (kind === 'note' && !title.trim() && !finalNotes) {
      toast('请填写标题或笔记内容', 'error');
      titleRef.current?.focus();
      return;
    }

    const finalTitle =
      title.trim() ||
      (kind === 'link' ? normalizedUrl : kind === 'file' ? titleFromFile(finalFile) : firstLine(finalNotes));
    if (!finalTitle) {
      toast('请填写标题', 'error');
      titleRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const saved = await api.createResource({
        title: finalTitle,
        kind,
        url: normalizedUrl || undefined,
        filePath: finalFile || undefined,
        category: categoryValue.trim() || undefined,
        tags: splitTags(tags),
        description: description.trim() || undefined,
        notes: finalNotes || undefined,
        favorite,
        custom: {},
        source: 'manual',
      });
      toast(`已添加「${saved.title}」`, 'success');
      onSaved(saved);
      onClose();
    } catch (error) {
      toast(`保存失败：${(error as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="新建资源"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={() => void submit()} disabled={saving}>
            {saving ? '保存中…' : '添加'}
          </button>
        </>
      }
    >
      <div className="resource-kind-tabs" role="tablist" aria-label="资源类型">
        {KINDS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={kind === item.value}
            className={`kind-tab${kind === item.value ? ' on' : ''}`}
            onClick={() => setKind(item.value)}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="lbl">标题</span>
        <input
          ref={titleRef}
          className="input"
          autoFocus
          value={title}
          placeholder={kind === 'note' ? '标题（留空时取笔记首行）' : '标题（留空时自动生成）'}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') void submit();
          }}
        />
      </label>

      {kind === 'link' && (
        <label className="field">
          <span className="lbl">网页链接 *</span>
          <div className="row">
            <input
              ref={urlRef}
              className="input"
              value={url}
              placeholder="https://example.com"
              onChange={(e) => setUrl(e.target.value)}
              onBlur={() => {
                const normalized = normalizeUrl(url);
                if (normalized) setUrl(normalized);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') void fillFromUrl();
              }}
            />
            <button
              className="btn"
              type="button"
              onClick={() => void fillFromUrl()}
              disabled={fetching || !normalizeUrl(url)}
              title="读取网页标题和描述"
            >
              <WandSparkles size={13} /> {fetching ? '读取中…' : '读取标题'}
            </button>
          </div>
        </label>
      )}

      {kind === 'file' && (
        <label className="field">
          <span className="lbl">本地文件 *</span>
          <div className="row">
            <input
              className="input"
              value={filePath}
              placeholder="选择文件，或直接粘贴完整路径"
              onChange={(e) => setFilePath(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
            <button className="btn" type="button" onClick={() => void pickFile()}>
              <FolderOpen size={13} /> 选择文件
            </button>
          </div>
        </label>
      )}

      <div className="resource-editor-grid">
        <label className="field">
          <span className="lbl">分类</span>
          <input
            className="input"
            list="resource-editor-categories"
            value={categoryValue}
            placeholder="选择或输入分类"
            onChange={(e) => setCategoryValue(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <datalist id="resource-editor-categories">
            {allCategories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span className="lbl">标签</span>
          <input
            className="input"
            value={tags}
            placeholder="多个用逗号分隔"
            onChange={(e) => setTags(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
      </div>

      {kind !== 'note' && (
        <label className="field">
          <span className="lbl">描述</span>
          <textarea
            className="textarea"
            rows={2}
            value={description}
            placeholder="一句话说明这条资源"
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
      )}

      <label className="field">
        <span className="lbl">{kind === 'note' ? '笔记内容' : '备注'}</span>
        <textarea
          className="textarea"
          rows={kind === 'note' ? 7 : 3}
          value={notes}
          placeholder={kind === 'note' ? '直接写内容，也可以先填写标题' : '用途、来源或后续待办'}
          onChange={(e) => setNotes(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>

      <label className="checkbox">
        <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
        加入收藏
      </label>
    </Modal>
  );
}

function normalizeUrl(value: string): string {
  let text = value.trim();
  if (!text) return '';
  if (!/^[a-z][a-z\d+.-]*:/i.test(text)) text = `https://${text}`;
  try {
    const parsed = new URL(text);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function splitTags(value: string): string[] {
  return [...new Set(value.split(/[,;，；\s]+/).map((item) => item.trim()).filter(Boolean))];
}

function titleFromFile(path: string): string {
  const name = path.split(/[\\/]/).filter(Boolean).pop() ?? '';
  return name.replace(/\.[^.]+$/, '') || name;
}

function firstLine(value: string): string {
  return value.split(/\r?\n/).find((line) => line.trim())?.trim().slice(0, 120) ?? '';
}
