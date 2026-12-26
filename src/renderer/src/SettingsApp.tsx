import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Copy,
  Database,
  DownloadCloud,
  HardDrive,
  Keyboard,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  CustomFieldDef,
  CustomFieldType,
  SystemCapabilities,
} from '@shared/types';
import {
  api,
  applyAppearance,
  applyMotion,
  eventToAccelerator,
  fmtBytes,
  fmtDateTime,
  primeSystemAccent,
} from './lib';
import { ToastProvider, useToast } from './components/Toast';
import { Modal } from './components/Modal';
import { BrandMark } from './components/BrandMark';
import { BRAND } from '@shared/brand';

type Tab = 'general' | 'shortcut' | 'fields' | 'security' | 'data';

const TAB_LABEL: Record<Tab, string> = {
  general: '常规',
  shortcut: '快捷键',
  fields: '自定义字段',
  security: '安全与提醒',
  data: '数据管理',
};

const TYPE_LABEL: Record<CustomFieldType, string> = {
  text: '单行文本',
  number: '数字',
  date: '日期',
  url: '链接',
  select: '下拉选项',
  textarea: '多行文本',
  password: '密码（加密存储）',
};

function SettingsInner() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('general');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [backups, setBackups] = useState<{ name: string; path: string; size: number; mtime: number }[]>(
    [],
  );
  const [storage, setStorage] = useState(0);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof api.getStats>> | null>(null);
  const [recording, setRecording] = useState<'quickAddShortcut' | 'toggleWindowShortcut' | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const [caps, setCaps] = useState<SystemCapabilities | null>(null);

  const refreshBackups = async () => {
    setBackups(await api.listBackups());
    const st = await api.getStats();
    setStats(st);
    setStorage(st.storageBytes);
  };

  useEffect(() => {
    void (async () => {
      const s = await api.getSettings();
      setSettings(s);
      // 启动即套用外观与动效，避免深色模式下闪白
      await primeSystemAccent();
      applyAppearance(s);
      applyMotion(s.motionLevel);
      setCaps(await api.getCapabilities());
      setBackups(await api.listBackups());
      const st = await api.getStats();
      setStats(st);
      setStorage(st.storageBytes);
    })();
  }, []);

  const patchSettings = async (patch: Partial<AppSettings>) => {
    const next = await api.setSettings(patch);
    setSettings(next);
    return next;
  };

  const startRecording = (field: 'quickAddShortcut' | 'toggleWindowShortcut') => {
    setRecording(field);
  };

  const onRecordKey = (e: React.KeyboardEvent) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const acc = eventToAccelerator(e.nativeEvent);
    if (!acc) return;
    void patchSettings({ [recording]: acc } as Partial<AppSettings>);
    setRecording(null);
    toast(`快捷键已设置为 ${acc}`, 'success');
  };

  const addField = () => {
    const idx = (settings?.customFields.length ?? 0) + 1;
    const nf: CustomFieldDef = { key: `field_${Date.now().toString(36)}`, label: `字段${idx}`, type: 'text' };
    void patchSettings({ customFields: [...(settings?.customFields ?? []), nf] });
  };

  const updateField = (key: string, p: Partial<CustomFieldDef>) => {
    void patchSettings({
      customFields: (settings?.customFields ?? []).map((f) => (f.key === key ? { ...f, ...p } : f)),
    });
  };

  const removeField = (key: string) => {
    if (!window.confirm('删除字段定义后，已填写的该字段内容仍会保留在数据中。确认删除？')) return;
    void patchSettings({ customFields: (settings?.customFields ?? []).filter((f) => f.key !== key) });
  };

  if (!settings) {
    return (
      <div className="empty" style={{ height: '100vh' }}>
        <div>正在加载设置…</div>
      </div>
    );
  }

  const nav: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'general', label: TAB_LABEL.general, icon: <Settings2 size={14} /> },
    { key: 'shortcut', label: TAB_LABEL.shortcut, icon: <Keyboard size={14} /> },
    { key: 'fields', label: TAB_LABEL.fields, icon: <Plus size={14} /> },
    { key: 'security', label: TAB_LABEL.security, icon: <ShieldCheck size={14} /> },
    { key: 'data', label: TAB_LABEL.data, icon: <Database size={14} /> },
  ];

  return (
    <div className="settings">
      <div className="s-nav">
        <div className="s-brand">
          <BrandMark stacked />
        </div>
        {nav.map((n) => (
          <div
            key={n.key}
            className={`n${tab === n.key ? ' active' : ''}`}
            onClick={() => setTab(n.key)}
          >
            {n.icon}
            {n.label}
          </div>
        ))}
        <div className="spacer" />
        <div className="muted" style={{ fontSize: 10, padding: '8px 10px', lineHeight: 1.5 }}>
          {BRAND.name} v{BRAND.version}
          <br />
          Electron {api.version}
        </div>
      </div>

      <div className="s-main">
        {tab === 'general' && (
          <>
            <h2>常规设置</h2>
            <div className="desc">窗口行为、外观与抓取参数</div>

            <div className="card">
              <h3>
                <Palette size={14} /> 外观
              </h3>
              <div className="kv">
                <span className="k">
                  主题
                  <small>深浅色主题，或跟随系统</small>
                </span>
                <select
                  className="select"
                  style={{ width: 130 }}
                  value={settings.theme}
                  onChange={async (e) => {
                    const theme = e.target.value as AppSettings['theme'];
                      const next = await patchSettings({ theme });
                      applyAppearance(next);
                    await api.setTheme(theme);
                  }}
                >
                  <option value="light">浅色</option>
                  <option value="dark">深色</option>
                  <option value="system">跟随系统</option>
                </select>
              </div>
                <div className="kv">
                  <span className="k">
                    窗口材质
                    <small>
                      {caps?.mica
                        ? '云母材质让窗口透出桌面壁纸（Windows 11）'
                        : '需要 Windows 11 22H2 及以上系统'}
                    </small>
                  </span>
                  <select
                    className="select"
                    style={{ width: 130 }}
                    value={settings.windowMaterial}
                    disabled={!caps?.mica}
                    onChange={async (e) => {
                      const next = await patchSettings({
                        windowMaterial: e.target.value as AppSettings['windowMaterial'],
                      });
                      applyAppearance(next);
                    }}
                  >
                    <option value="none">关闭</option>
                    <option value="mica">云母（Mica）</option>
                  </select>
                </div>
                <div className="kv">
                  <span className="k">
                    OLED 纯黑
                    <small>深色下把背景压到纯黑，OLED 屏更省电、对比更干净</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.oledBlack}
                    onChange={async (e) => {
                      const next = await patchSettings({ oledBlack: e.target.checked });
                      applyAppearance(next);
                      // 窗口底色由主进程持有，不同步的话圆角四角会露出色差
                      await api.setTheme(next.theme);
                    }}
                  />
                </div>
                <div className="kv">
                  <span className="k">
                    强调色跟随系统
                    <small>
                      {caps?.accentColor
                        ? `使用 Windows 强调色 ${caps.accentColor}`
                        : '未取到系统强调色'}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.accentFollowSystem}
                    disabled={!caps?.accentColor}
                    onChange={async (e) => {
                      const next = await patchSettings({ accentFollowSystem: e.target.checked });
                      applyAppearance(next);
                    }}
                  />
                </div>
            </div>

            <div className="card">
              <h3>
                <HardDrive size={14} /> 窗口与托盘
              </h3>
              <div className="kv">
                <span className="k">
                  启动时最小化到托盘
                  <small>开机启动后不直接显示主窗口</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.startMinimized}
                  onChange={(e) => void patchSettings({ startMinimized: e.target.checked })}
                />
              </div>
              <div className="kv">
                <span className="k">
                  关闭窗口时最小化到托盘
                  <small>关闭按钮只隐藏窗口；退出请用托盘菜单或 Alt+F4 后再退出</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.closeToTray}
                  onChange={(e) => void patchSettings({ closeToTray: e.target.checked })}
                />
              </div>
                <div className="kv">
                  <span className="k">
                    开机自启
                    <small>登录后静默启动并驻留托盘，不弹出主窗口</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.launchAtLogin}
                    disabled={!caps?.launchAtLogin}
                    onChange={(e) => void patchSettings({ launchAtLogin: e.target.checked })}
                  />
                </div>
            </div>

            <div className="card">
              <h3>
                <DownloadCloud size={14} /> 链接抓取
              </h3>
              <div className="kv">
                <span className="k">
                  抓取超时时间
                  <small>粘贴链接后自动获取页面标题与描述</small>
                </span>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 76 }}
                    type="number"
                    min={2000}
                    max={30000}
                    step={500}
                    value={settings.fetchTimeout}
                    onChange={(e) =>
                      void patchSettings({ fetchTimeout: Number(e.target.value) || 8000 })
                    }
                  />
                  <span className="muted">毫秒</span>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'shortcut' && (
          <>
            <h2>全局快捷键</h2>
            <div className="desc">
              无论程序是否在前台，按下快捷键即可唤起窗口。点击输入框后直接按下组合键即可录制。
            </div>

            <div className="card">
              <h3>
                <Keyboard size={14} /> 快捷键配置
              </h3>
              <div className="kv">
                <span className="k">
                  唤起快速添加窗口
                  <small>在任何软件中按下即可快速录入一条资源</small>
                </span>
                <ShortcutInput
                  value={settings.quickAddShortcut}
                  recording={recording === 'quickAddShortcut'}
                  onStart={() => startRecording('quickAddShortcut')}
                  onKeyDown={onRecordKey}
                />
              </div>
              <div className="kv">
                <span className="k">
                  显示 / 隐藏主窗口
                  <small>快速在「收集模式」和「整理模式」之间切换</small>
                </span>
                <ShortcutInput
                  value={settings.toggleWindowShortcut}
                  recording={recording === 'toggleWindowShortcut'}
                  onStart={() => startRecording('toggleWindowShortcut')}
                  onKeyDown={onRecordKey}
                />
              </div>
              <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>
                提示：若快捷键注册失败，通常是被其他软件（如 QQ、微信、输入法）占用，请更换组合键。
                常用组合建议避开 Ctrl+Alt+字母。
              </div>
            </div>

            <div className="card">
              <h3>应用内快捷键</h3>
              <div style={{ fontSize: 12, color: 'var(--text-soft)', lineHeight: 2 }}>
                <div>
                  <span className="kbd">Ctrl</span> + <span className="kbd">Shift</span> +{' '}
                  <span className="kbd">V</span> 快速添加
                </div>
                <div>
                  <span className="kbd">Ctrl</span> + <span className="kbd">S</span> 保存当前筛选条件
                </div>
                <div>
                  <span className="kbd">Ctrl</span> + <span className="kbd">Shift</span> +{' '}
                  <span className="kbd">F</span> 聚焦搜索框
                </div>
                <div>
                  <span className="kbd">Ctrl</span> + <span className="kbd">A</span> 全选 ·{' '}
                  <span className="kbd">Del</span> 删除选中
                </div>
                <div>
                  <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> 打开当前资源
                </div>
                <div>
                  <span className="kbd">Esc</span> 取消选择 / 关闭快速添加窗口
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'fields' && (
          <>
            <h2>自定义字段</h2>
            <div className="desc">
              为每条资源附加额外的结构化信息，例如「作者」「重要程度」「计划完成日期」。
              字段定义会出现在主界面右侧详情面板中。
            </div>

            <div className="card">
              <h3>
                <Plus size={14} /> 字段列表
              </h3>
              <div className="cf-row" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                <span>字段名称（显示在界面上）</span>
                <span>类型</span>
                <span>选项（下拉类型时用逗号分隔）</span>
                <span />
              </div>
              {settings.customFields.length === 0 && (
                <div className="muted" style={{ padding: '10px 0' }}>
                  暂无自定义字段，点击下方按钮添加。
                </div>
              )}
              {settings.customFields.map((f) => (
                <div className="cf-row" key={f.key}>
                  <input
                    className="input"
                    value={f.label}
                    placeholder="字段名称"
                    onChange={(e) => updateField(f.key, { label: e.target.value })}
                  />
                  <select
                    className="select"
                    value={f.type}
                    onChange={(e) => updateField(f.key, { type: e.target.value as CustomFieldType })}
                  >
                    {(Object.keys(TYPE_LABEL) as CustomFieldType[]).map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    value={(f.options ?? []).join(',')}
                    placeholder="选项1,选项2,选项3"
                    disabled={f.type !== 'select'}
                    onChange={(e) =>
                      updateField(f.key, {
                        options: e.target.value
                          .split(/[,，]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                  <button className="btn danger icon" onClick={() => removeField(f.key)} title="删除字段">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <button className="btn" style={{ marginTop: 10 }} onClick={addField}>
                <Plus size={14} /> 添加字段
              </button>
            </div>
          </>
        )}

        {tab === 'security' && (
          <>
            <h2>安全与提醒</h2>
            <div className="desc">
              凭证加密方式、到期与余额提醒阈值、剪贴板保护策略
            </div>

            <div className="card">
              <h3>
                <ShieldCheck size={14} /> 凭证加密状态
              </h3>
              <div className="kv">
                <span className="k">
                  加密后端
                  <small>敏感字段（API Key、密码）落盘前的加密方式</small>
                </span>
                <b style={{ color: 'var(--ok)' }}>Windows DPAPI（safeStorage）</b>
              </div>
              <div className="card-hint">
                密钥由 Windows 凭据管理器保管，不写入数据文件。
                即使 vault-data.json 被复制到<b>其他电脑或其他 Windows 账户</b>，
                也无法解密其中的凭证内容。
              </div>
              <div className="kv">
                <span className="k">
                  列表与搜索
                  <small>敏感值是否参与全文检索</small>
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  已禁用（密钥内容不参与索引）
                </span>
              </div>
              <div className="kv">
                <span className="k">
                  界面显示
                  <small>明文展示策略</small>
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  默认掩码，点击眼睛图标才解密
                </span>
              </div>
            </div>

            <div className="card">
              <h3>
                <Copy size={14} /> 剪贴板保护
              </h3>
              <div className="kv">
                <span className="k">
                  复制敏感内容后自动清空
                  <small>
                    仅当剪贴板内容仍是我们写入的那段文字时才清空，
                    不会误删你后来复制的其他内容
                  </small>
                </span>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 66 }}
                    type="number"
                    min={0}
                    max={300}
                    value={settings.clipboardClearSeconds}
                    onChange={(e) =>
                      void patchSettings({ clipboardClearSeconds: Number(e.target.value) || 0 })
                    }
                  />
                  <span className="muted">秒</span>
                </div>
              </div>
              {settings.clipboardClearSeconds === 0 && (
                <div className="card-hint warn">
                  已关闭自动清空。复制 API Key 后它会一直留在剪贴板，
                  可能被其他应用读取——建议保持开启。
                </div>
              )}
            </div>

            <div className="card">
              <h3>
                <CalendarClock size={14} /> 到期与余额提醒
              </h3>
              <div className="kv">
                <span className="k">
                  到期提醒提前天数
                  <small>侧栏「即将到期」与看板提醒的触发阈值</small>
                </span>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 66 }}
                    type="number"
                    min={1}
                    max={365}
                    value={settings.expiryWarnDays}
                    onChange={(e) =>
                      void patchSettings({ expiryWarnDays: Number(e.target.value) || 30 })
                    }
                  />
                  <span className="muted">天</span>
                </div>
              </div>
              <div className="kv">
                <span className="k">
                  低余额阈值
                  <small>账户余额低于该值时提醒（按各自币种比较）</small>
                </span>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 76 }}
                    type="number"
                    min={0}
                    step="0.01"
                    value={settings.lowBalanceThreshold}
                    onChange={(e) =>
                      void patchSettings({ lowBalanceThreshold: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>
                <div className="kv">
                  <span className="k">
                    推送到系统通知
                    <small>
                      {caps?.notifications === false
                        ? '当前系统不支持应用通知'
                        : '每天检查一次，把需要处理的到期项送进 Windows 通知中心'}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.notifyExpiry}
                    disabled={caps?.notifications === false}
                    onChange={(e) => void patchSettings({ notifyExpiry: e.target.checked })}
                  />
                </div>
                <div className="kv">
                  <span className="k">
                    每日检查时间
                    <small>一天只提醒一次，避免常驻应用反复打扰</small>
                  </span>
                  <div className="row">
                    <select
                      className="select"
                      style={{ width: 86 }}
                      value={settings.notifyHour}
                      disabled={!settings.notifyExpiry}
                      onChange={(e) => void patchSettings({ notifyHour: Number(e.target.value) })}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn sm"
                      disabled={!settings.notifyExpiry}
                      onClick={async () => {
                        const r = await api.testNotification();
                        toast(r.message, r.ok ? 'success' : 'info');
                      }}
                    >
                      发送测试通知
                    </button>
                  </div>
                </div>
            </div>

            <div className="card">
              <h3>
                <Sparkles size={14} /> 界面动效
              </h3>
              <div className="kv">
                <span className="k">
                  动效强度
                  <small>列表入场、弹窗缩放、悬停反馈等动画</small>
                </span>
                <div className="row" style={{ gap: 5 }}>
                  {([
                    { v: 0, l: '关闭' },
                    { v: 1, l: '精简' },
                    { v: 2, l: '完整' },
                  ] as const).map((o) => (
                    <button
                      key={o.v}
                      className={`btn sm${settings.motionLevel === o.v ? ' primary' : ''}`}
                      onClick={async () => {
                        applyMotion(o.v);
                        await patchSettings({ motionLevel: o.v });
                      }}
                    >
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="card-hint">
                应用会自动遵循系统的「减少动态效果」偏好；
                关闭动效不影响任何功能。
              </div>
            </div>

            <div className="card">
              <h3>
                <AlertTriangle size={14} /> 使用建议
              </h3>
              <ul className="tips">
                <li>密钥轮换：建议每 3-6 个月更换一次 API Key，更新后用「保存」覆盖旧值。</li>
                <li>区分环境：生产与测试环境的 Key 建议分成两条记录，备注里标明用途。</li>
                <li>不要截图：详情面板显示明文密钥时截图会把密钥带出去。</li>
                <li>备份也要保管：备份文件是加密的，但拿到你账户的人仍能解密，所以备份别放网盘公开目录。</li>
                <li>共享电脑：本应用默认不随系统凭据走，换账户就解不开，反过来说也别指望用本机登录态绕过验证。</li>
              </ul>
            </div>
          </>
        )}

        {tab === 'data' && (
          <>
            <h2>数据管理</h2>
            <div className="desc">导入、导出、备份与恢复。所有数据保存在本机，不上传任何服务器。</div>

            <div className="card">
              <h3>
                <Database size={14} /> 数据概览
              </h3>
              <div className="kv">
                <span className="k">资源总数</span>
                <b>{stats?.total ?? 0} 条</b>
              </div>
              <div className="kv">
                <span className="k">其中收藏</span>
                <b>{stats?.favorite ?? 0} 条</b>
              </div>
              <div className="kv">
                <span className="k">分类 / 标签</span>
                <b>
                  {stats?.categories.length ?? 0} 个分类 · {stats?.tags.length ?? 0} 个标签
                </b>
              </div>
              <div className="kv">
                <span className="k">数据文件体积</span>
                <b>{fmtBytes(storage)}</b>
              </div>
            </div>

            <div className="card">
              <h3>
                <Upload size={14} /> 导入与导出
              </h3>
              <div className="kv">
                <span className="k">
                  批量导入
                  <small>支持 CSV 与 JSON，列名可用中文或英文</small>
                </span>
                <button
                  className="btn"
                  onClick={async () => {
                    const pre = await api.pickAndPreviewImport();
                    if (!pre) return;
                    const res = await api.commitImport(pre, true);
                    await refreshBackups();
                    toast(`导入完成：新增 ${res.inserted} 条，更新 ${res.updated} 条`, 'success');
                  }}
                >
                  <Upload size={14} /> 选择文件导入
                </button>
              </div>
              <div className="kv">
                <span className="k">
                  导出全部数据
                  <small>导出完整 JSON，可用于迁移或归档</small>
                </span>
                <button
                  className="btn"
                  onClick={async () => {
                    const r = await api.exportAll();
                    if (r.path) toast(`已导出到 ${r.path}`, 'success');
                  }}
                >
                  <Save size={14} /> 导出 JSON
                </button>
              </div>
            </div>

            <div className="card">
              <h3>
                <DownloadCloud size={14} /> 备份与恢复
              </h3>
              <div className="kv">
                <span className="k">
                  退出时自动备份
                  <small>每次正常退出程序时自动生成一份快照</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.autoBackup}
                  onChange={(e) => void patchSettings({ autoBackup: e.target.checked })}
                />
              </div>
              <div className="kv">
                <span className="k">
                  保留备份份数
                  <small>超出数量的旧备份会自动删除</small>
                </span>
                <div className="row">
                  <input
                    className="input"
                    style={{ width: 68 }}
                    type="number"
                    min={1}
                    max={100}
                    value={settings.backupKeep}
                    onChange={(e) => void patchSettings({ backupKeep: Number(e.target.value) || 10 })}
                  />
                  <span className="muted">份</span>
                </div>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button
                  className="btn primary"
                  onClick={async () => {
                    const r = await api.backupNow();
                    if (r.path) {
                      toast('备份完成', 'success');
                      await refreshBackups();
                    }
                  }}
                >
                  <DownloadCloud size={14} /> 立即备份
                </button>
                <button className="btn" onClick={() => void refreshBackups()}>
                  <RotateCcw size={14} /> 刷新列表
                </button>
              </div>

              <div className="divider" />
              <div style={{ fontSize: 12, color: 'var(--text-soft)', marginBottom: 8 }}>
                本地备份（{backups.length} 份）
              </div>
              {backups.length === 0 && <div className="muted">暂无备份文件</div>}
              {backups.map((b) => (
                <div className="backup-item" key={b.path}>
                  <div className="bn">
                    <div className="n">{b.name}</div>
                    <div className="m">
                      {fmtDateTime(b.mtime)} · {fmtBytes(b.size)}
                    </div>
                  </div>
                  <button className="btn sm" onClick={() => setConfirmRestore(b.path)}>
                    <RotateCcw size={12} /> 恢复
                  </button>
                  <button
                    className="btn sm icon"
                    title="在文件夹中显示"
                    onClick={() => api.showItem(b.path)}
                  >
                    <HardDrive size={13} />
                  </button>
                </div>
              ))}
              {backups.length > 0 && (
                <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>
                  备份文件位于程序数据目录下的 backups 文件夹。
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {confirmRestore && (
        <Modal
          title="确认恢复数据"
          onClose={() => setConfirmRestore(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmRestore(null)}>
                取消
              </button>
              <button
                className="btn danger"
                onClick={async () => {
                  const res = await api.restoreBackup(confirmRestore);
                  if (res.ok) {
                    toast(res.message, 'success');
                    await refreshBackups();
                  }
                  setConfirmRestore(null);
                }}
              >
                <RotateCcw size={13} /> 确认恢复
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            将用备份文件 <b>{confirmRestore.split(/[\\/]/).pop()}</b> 覆盖当前全部数据。
          </p>
          <p className="muted">
            当前数据会先自动生成一份备份，因此恢复操作本身是可回退的。
          </p>
        </Modal>
      )}
    </div>
  );
}

function ShortcutInput(props: {
  value: string;
  recording: boolean;
  onStart: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
}) {
  return (
    <div
      className={`shortcut-input${props.recording ? ' recording' : ''}`}
      tabIndex={0}
      onClick={props.onStart}
      onKeyDown={props.onKeyDown}
      title="点击后按下新的组合键"
    >
      {props.recording ? <span className="hintrec">请按下组合键…</span> : props.value || '未设置'}
    </div>
  );
}

export default function SettingsApp() {
  return (
    <ToastProvider>
      <SettingsInner />
    </ToastProvider>
  );
}
