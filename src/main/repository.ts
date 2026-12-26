/**
 * 数据仓库层：资源 CRUD、筛选排序、分类/标签维护、统计。
 * 所有写操作统一经过 commit()，保证「内存数据 → 持久化 → 重建索引 → 广播」顺序一致。
 */
import { randomUUID } from 'node:crypto';
import type {
  AppSettings,
  BatchAction,
  CredentialMeta,
  Database,
  FilterQuery,
  ID,
  NewResource,
  RevealedSecrets,
  Resource,
  ResourceKind,
  SavedFilter,
  SecretPayload,
  Stats,
  SubscriptionAlert,
  SubscriptionDashboard,
} from '../shared/types';
import { DEFAULT_SETTINGS } from './defaults';
import { FullTextIndex } from './search-index';
import { decrypt, encrypt, maskValue } from './crypto';
import { normalizeUsedBy } from '../shared/usage';

const DB_VERSION = 2;

function now(): number {
  return Date.now();
}

function dayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * 从套餐名中解析月均价格（用于支出汇总）。
 *
 * 只做保守解析：识别「$20/月」「¥88/年」「USD 25」这类常见写法，
 * 解析不出就返回 0（宁可不统计，也不给出错误数字）。
 */
function monthlyFactor(planName: string, cycle?: string): number {
  const s = planName || '';

  // 显式周期优先
  if (cycle === 'yearly') {
    const m = s.match(/([\d.]+)\s*[^\d]*\/\s*年/);
    if (m) return Number(m[1]) / 12;
  }
  if (cycle === 'quarterly') {
    const m = s.match(/([\d.]+)\s*[^\d]*\/\s*季/);
    if (m) return Number(m[1]) / 3;
  }

  // 月付
  const perMonth = s.match(/([\d.]+)\s*[^\d]*\/\s*(?:月|mo\b|month)/i);
  if (perMonth) return Number(perMonth[1]);

  // 年付折算
  const perYear = s.match(/([\d.]+)\s*[^\d]*\/\s*(?:年|yr\b|year)/i);
  if (perYear) return Number(perYear[1]) / 12;

  // 免费 / 一次性
  if (/免费|free|无费用|按量/.test(s)) return 0;

  // 形如 "$20" 且周期未知：只认明确写了 /月 的，避免误判
  return 0;
}

export interface RepoEvents {
  onChanged: () => void;
  getStorageBytes: () => number;
}

/**
 * TOTP 种子规范化：转大写并去掉空格、连字符与 = 填充。
 *
 * 为什么在主进程做：同一份种子若因格式差异（`ABCD EFGH` vs `ABCDEFGH`）
 * 算出不同的验证码，用户会以为是自己输错了。因此入库前统一。
 * 规则与渲染层 lib/totp.ts 的 normalizeSeed 保持一致。
 */
function normalizeTotpSeed(seed: string): string {
  return seed.trim().toUpperCase().replace(/[\s=-]/g, '');
}

/**
 * 统计恢复码个数。
 * 兼容多种分隔写法：换行、逗号、中文逗号、空格。
 * 只用于展示「共 N 个」，不解析码内容。
 */
function countRecoveryCodes(input: string): number {
  return input
    .split(/[\s,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

export class Repository {
  private db: Database;
  private index = new FullTextIndex();

  constructor(
    initial: Database,
    private persist: (db: Database, immediate?: boolean) => void,
    private events: RepoEvents,
  ) {
    this.db = this.migrate(initial);
    this.rebuildIndex();
  }

  /** 数据迁移与字段补全（兼容旧版本文件 / 手工编辑过的文件） */
  private migrate(input: Database): Database {
    const src = (input ?? {}) as Partial<Database>;
    const base: Database = {
      version: DB_VERSION,
      resources: [],
      savedFilters: [],
      settings: { ...DEFAULT_SETTINGS },
      categories: [],
      tags: [],
      createdAt: now(),
      updatedAt: now(),
    };
    base.settings = { ...DEFAULT_SETTINGS, ...(src.settings || {}) };
    base.settings.customFields = Array.isArray(base.settings.customFields)
      ? base.settings.customFields
      : [];
    base.resources = (Array.isArray(src.resources) ? src.resources : []).map((r) =>
      this.normalizeResource(r),
    );
    base.savedFilters = Array.isArray(src.savedFilters) ? src.savedFilters : [];
    base.categories = Array.isArray(src.categories) ? src.categories : [];
    base.tags = Array.isArray(src.tags) ? src.tags : [];
    base.createdAt = typeof src.createdAt === 'number' ? src.createdAt : base.createdAt;
    base.updatedAt = typeof src.updatedAt === 'number' ? src.updatedAt : base.updatedAt;
    base.version = DB_VERSION;

    // 分类/标签表与资源实际值对齐
    for (const r of base.resources) {
      if (r.category && !base.categories.includes(r.category)) base.categories.push(r.category);
      for (const t of r.tags) if (t && !base.tags.includes(t)) base.tags.push(t);
    }
    return base;
  }

  private normalizeResource(r: Partial<Resource>): Resource {
    const ts = now();
    const custom: Record<string, string> = {};
    if (r.custom && typeof r.custom === 'object') {
      for (const [k, v] of Object.entries(r.custom)) {
        if (v !== undefined && v !== null) custom[k] = String(v);
      }
    }

    // 类型判定：显式指定优先，其次按内容推断
    let kind: ResourceKind = 'link';
    if (r.kind === 'file' || r.kind === 'note' || r.kind === 'secret') {
      kind = r.kind;
    } else if (r.filePath && !r.url) {
      kind = 'file';
    } else if (!r.filePath && !r.url && !r.notes && !r.description) {
      kind = 'note';
    }

    const out: Resource = {
      id: r.id || randomUUID(),
      title: (r.title || '').trim() || '未命名资源',
      kind,
      url: r.url,
      filePath: r.filePath,
      category: r.category || undefined,
      tags: Array.isArray(r.tags)
        ? [...new Set(r.tags.map((t) => String(t).trim()).filter(Boolean))]
        : [],
      description: r.description,
      notes: r.notes,
      favorite: Boolean(r.favorite),
      custom,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : ts,
      updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : ts,
      source: r.source,
      siteName: r.siteName,
    };

    if (r.credential && kind === 'secret') {
      out.credential = this.normalizeCredential(r.credential);
    }
    if (r.secret && kind === 'secret') {
      out.secret = this.normalizeSecret(r.secret);
    }
    return out;
  }

  /** 凭证订阅信息归一化 */
  private normalizeCredential(c: Partial<CredentialMeta>): CredentialMeta {
    const out: CredentialMeta = {};
    if (c.provider) out.provider = String(c.provider).trim() || undefined;
    if (c.username) out.username = String(c.username).trim() || undefined;
    if (typeof c.balance === 'number' && Number.isFinite(c.balance)) {
      out.balance = Math.round(c.balance * 100) / 100;
    }
    if (c.currency) out.currency = String(c.currency).trim().toUpperCase() || undefined;
    if (c.planName) out.planName = String(c.planName).trim() || undefined;
    if (typeof c.expiresAt === 'number' && c.expiresAt > 0) out.expiresAt = c.expiresAt;
    if (c.billingCycle) out.billingCycle = c.billingCycle;
    out.autoRenew = Boolean(c.autoRenew);
    if (c.renewUrl) out.renewUrl = String(c.renewUrl).trim() || undefined;
    if (c.quota) out.quota = String(c.quota).trim() || undefined;
    const usedBy = normalizeUsedBy(c.usedBy);
    if (usedBy.length) out.usedBy = usedBy;
    return out;
  }

  /**
   * 敏感字段归一化。
   *
   * 关键安全约定：
   *  - 入参若含明文（secretValue / password），此处加密为 cipher* 存盘
   *  - 出参**永远不含明文**，只含 cipher* 与 mask
   *  - 明文仅通过 revealSecret() 显式调用时短暂返回
   */
  private normalizeSecret(s: Partial<SecretPayload>): SecretPayload {
    const out: SecretPayload = {};
    const secretValue = s.secretValue?.trim();
    const password = s.password?.trim();
    // TOTP 种子统一转大写去分隔，避免同一份种子因格式差异算出不同码
    const totpSecret = s.totpSecret ? normalizeTotpSeed(s.totpSecret) : undefined;
    const recoveryCodes = s.recoveryCodes?.trim();

    if (secretValue) {
      out.cipherValue = encrypt(secretValue);
      out.mask = maskValue(secretValue);
    } else if (s.cipherValue) {
      out.cipherValue = s.cipherValue;
      out.mask = s.mask || '';
    }

    if (password) {
      out.cipherPassword = encrypt(password);
    } else if (s.cipherPassword) {
      out.cipherPassword = s.cipherPassword;
    }

    if (totpSecret) {
      out.cipherTotp = encrypt(totpSecret);
      // 种子掩码只显示首尾各 3 位，中间打码——足够核对是哪一份，又不泄露
      out.maskTotp = maskValue(totpSecret);
    } else if (s.cipherTotp) {
      out.cipherTotp = s.cipherTotp;
      out.maskTotp = s.maskTotp || '';
    }

    if (recoveryCodes) {
      out.cipherRecovery = encrypt(recoveryCodes);
      // 恢复码只显示个数，不显示内容
      out.maskRecovery = `${countRecoveryCodes(recoveryCodes)} 个`;
    } else if (s.cipherRecovery) {
      out.cipherRecovery = s.cipherRecovery;
      out.maskRecovery = s.maskRecovery || '';
    }

    return out;
  }

  private rebuildIndex(): void {
    this.index.clear();
    for (const r of this.db.resources) this.indexDoc(r);
  }

  private indexDoc(r: Resource): void {
    // 凭证类资源额外索引服务商、账号、套餐、额度等信息，
    // 便于「搜 openai」「搜 Pro」这类以服务名或套餐名检索的场景。
    // 注意：密文与掩码不参与索引，密钥内容不会被全文检索命中。
    this.index.upsert({
      id: r.id,
      fields: [
        r.title,
        r.description,
        r.notes,
        r.url,
        r.filePath,
        r.category,
        r.tags.join(' '),
        r.siteName,
        Object.values(r.custom).join(' '),
        r.credential?.provider,
        r.credential?.username,
        r.credential?.planName,
        r.credential?.quota,
        r.credential?.currency,
        r.credential?.usedBy?.join(' '),
      ],
    });
  }

  /** 统一提交入口 */
  private commit(immediate = false): void {
    this.db.updatedAt = now();
    this.persist(this.db, immediate);
    this.events.onChanged();
  }

  // ---------------- 资源查询 ----------------

  list(query: FilterQuery = {}): Resource[] {
    const {
      text,
      categories,
      tags,
      tagMode = 'any',
      favorite,
      kind,
      kinds,
      from,
      to,
      dateField = 'createdAt',
      sortBy = 'updatedAt',
      sortOrder = 'desc',
      limit,
      expiringWithinDays,
      balanceBelow,
      missingSecret,
    } = query;

    let candidates: Resource[] = this.db.resources;

    if (favorite !== undefined) candidates = candidates.filter((r) => r.favorite === favorite);
    if (kind) candidates = candidates.filter((r) => r.kind === kind);
    if (kinds && kinds.length) {
      const set = new Set(kinds);
      candidates = candidates.filter((r) => set.has(r.kind));
    }
    if (categories && categories.length) {
      const set = new Set(categories);
      candidates = candidates.filter((r) => !!r.category && set.has(r.category));
    }
    if (tags && tags.length) {
      if (tagMode === 'all') {
        candidates = candidates.filter((r) => tags.every((t) => r.tags.includes(t)));
      } else {
        const set = new Set(tags);
        candidates = candidates.filter((r) => r.tags.some((t) => set.has(t)));
      }
    }
    if (from !== undefined) {
      candidates = candidates.filter((r) => this.dateOf(r, dateField) >= from);
    }
    if (to !== undefined) {
      candidates = candidates.filter((r) => this.dateOf(r, dateField) <= to);
    }

    // ---- 凭证专属筛选 ----
    if (expiringWithinDays !== undefined) {
      const limitTs = now() + expiringWithinDays * 86400000;
      candidates = candidates.filter((r) => {
        const e = r.credential?.expiresAt;
        // 已过期（到期早于今天零点）与 N 天内到期都算
        return !!e && e <= limitTs;
      });
    }
    if (balanceBelow !== undefined) {
      candidates = candidates.filter((r) => {
        const b = r.credential?.balance;
        return typeof b === 'number' && b <= balanceBelow;
      });
    }
    if (missingSecret) {
      // 只对凭证类生效：非凭证资源本来就没有密钥，不应被算作「缺密钥」
      candidates = candidates.filter(
        (r) => r.kind === 'secret' && !r.secret?.cipherValue && !r.secret?.cipherPassword,
      );
    }

    if (text && text.trim()) {
      const idSet = new Set(this.index.search(text.trim(), null));
      const alive = new Set(this.db.resources.map((r) => r.id));
      candidates = candidates.filter((r) => idSet.has(r.id) && alive.has(r.id));
    }

    const dir = sortOrder === 'asc' ? 1 : -1;
    const sorted = [...candidates].sort((a, b) => {
      let v = 0;
      switch (sortBy) {
        case 'title':
          v = a.title.localeCompare(b.title, 'zh-Hans-CN');
          break;
        case 'category':
          v = (a.category || '').localeCompare(b.category || '', 'zh-Hans-CN');
          break;
        case 'createdAt':
          v = a.createdAt - b.createdAt;
          break;
        case 'updatedAt':
          v = a.updatedAt - b.updatedAt;
          break;
        case 'expiresAt': {
          // 未填到期时间的排在最后（无论升降序）
          const ea = a.credential?.expiresAt ?? Number.MAX_SAFE_INTEGER;
          const eb = b.credential?.expiresAt ?? Number.MAX_SAFE_INTEGER;
          v = ea - eb;
          break;
        }
        case 'balance': {
          const ba = a.credential?.balance ?? -1;
          const bb = b.credential?.balance ?? -1;
          v = ba - bb;
          break;
        }
        default:
          v = a.updatedAt - b.updatedAt;
          break;
      }
      if (v === 0) v = b.updatedAt - a.updatedAt;
      return v * dir;
    });

    return limit && limit > 0 ? sorted.slice(0, limit) : sorted;
  }

  /** 取资源的指定日期字段（expiresAt 走 credential） */
  private dateOf(r: Resource, field: 'createdAt' | 'updatedAt' | 'expiresAt'): number {
    if (field === 'expiresAt') return r.credential?.expiresAt ?? 0;
    return r[field];
  }

  /**
   * 解密并返回明文密钥 / 密码 / TOTP 种子 / 恢复码。
   * 仅在用户显式点击「显示」或「生成验证码」时调用；
   * 调用方需确保结果不落盘、不打日志。
   */
  revealSecret(id: ID): RevealedSecrets {
    const r = this.get(id);
    if (!r?.secret) return { available: false, failedFields: [] };
    const secretValue = decrypt(r.secret.cipherValue);
    const password = decrypt(r.secret.cipherPassword);
    const totpSecret = decrypt(r.secret.cipherTotp);
    const recoveryCodes = decrypt(r.secret.cipherRecovery);
    const failedFields: RevealedSecrets['failedFields'] = [];
    if (r.secret.cipherValue && secretValue === undefined) failedFields.push('secretValue');
    if (r.secret.cipherPassword && password === undefined) failedFields.push('password');
    if (r.secret.cipherTotp && totpSecret === undefined) failedFields.push('totpSecret');
    if (r.secret.cipherRecovery && recoveryCodes === undefined) failedFields.push('recoveryCodes');
    return {
      secretValue,
      password,
      totpSecret,
      recoveryCodes,
      available: Boolean(secretValue || password || totpSecret || recoveryCodes),
      failedFields,
    };
  }

  /**
   * 订阅与余额看板：回答「还剩多少钱」「什么时候到期」「哪些要补录」。
   */
  dashboard(): SubscriptionDashboard {
    const settings = this.getSettings();
    const warnDays = settings.expiryWarnDays || 30;
    const lowThreshold = settings.lowBalanceThreshold || 10;
    const secrets = this.db.resources.filter((r) => r.kind === 'secret');

    const expired: SubscriptionAlert[] = [];
    const critical: SubscriptionAlert[] = [];
    const warning: SubscriptionAlert[] = [];
    const lowBalance: SubscriptionAlert[] = [];
    const timeline: SubscriptionAlert[] = [];
    const balanceByCurrency = new Map<string, number>();
    let monthlySpend = 0;
    let yearlySpend = 0;
    let withSecret = 0;

    for (const r of secrets) {
      if (r.secret?.cipherValue || r.secret?.cipherPassword) withSecret++;

      const c = r.credential;
      if (!c) continue;

      // 余额汇总（按币种分开，不做汇率换算——汇率会过期，误导性大于便利性）
      if (typeof c.balance === 'number') {
        const cur = (c.currency || 'CNY').toUpperCase();
        balanceByCurrency.set(cur, (balanceByCurrency.get(cur) || 0) + c.balance);
        if (c.balance <= lowThreshold) {
          lowBalance.push({
            id: r.id,
            title: r.title,
            provider: c.provider,
            level: c.balance <= 0 ? 'expired' : 'warning',
            balance: c.balance,
            currency: cur,
            autoRenew: c.autoRenew,
            renewUrl: c.renewUrl,
          });
        }
      }

      // 支出年化估算：月付 ×12，季付 ×4，年付 ×1
      if (c.planName && c.expiresAt) {
        const per = monthlyFactor(c.planName, c.billingCycle);
        if (per > 0) {
          monthlySpend += per;
          yearlySpend += per * 12;
        }
      }

      // 到期分级
      if (c.expiresAt) {
        const daysLeft = Math.ceil((c.expiresAt - now()) / 86400000);
        const base = {
          id: r.id,
          title: r.title,
          provider: c.provider,
          daysLeft,
          expiresAt: c.expiresAt,
          autoRenew: c.autoRenew,
          renewUrl: c.renewUrl,
        };
        // 时间轴收录全部带到期日的订阅（含窗口外的），供SVG 时间轴渲染
        timeline.push({
          ...base,
          level: daysLeft < 0 ? 'expired' : daysLeft <= 7 ? 'critical' : daysLeft <= warnDays ? 'warning' : 'ok',
        });
        if (daysLeft < 0) {
          expired.push({ ...base, level: 'expired' });
        } else if (daysLeft <= 7) {
          critical.push({ ...base, level: 'critical' });
        } else if (daysLeft <= warnDays) {
          warning.push({ ...base, level: 'warning' });
        }
      }
    }

    const bySoonest = (a: SubscriptionAlert, b: SubscriptionAlert) =>
      (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999);

    return {
      total: secrets.length,
      withSecret,
      missingSecret: secrets.length - withSecret,
      expired: expired.sort(bySoonest),
      critical: critical.sort(bySoonest),
      warning: warning.sort(bySoonest),
      lowBalance: lowBalance.sort((a, b) => (a.balance ?? 0) - (b.balance ?? 0)),
      totalBalance: [...balanceByCurrency.entries()].map(([currency, amount]) => ({
        currency,
        amount: Math.round(amount * 100) / 100,
      })),
      monthlySpend: Math.round(monthlySpend * 100) / 100,
      yearlySpend: Math.round(yearlySpend * 100) / 100,
      currency: 'CNY',
      timeline: timeline.sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0)),
    };
  }

  get(id: ID): Resource | null {
    return this.db.resources.find((r) => r.id === id) ?? null;
  }

  all(): Resource[] {
    return this.db.resources;
  }

  // ---------------- 资源写入 ----------------

  create(data: NewResource): Resource {
    const ts = now();
    const resource = this.normalizeResource({
      ...data,
      id: data.id || randomUUID(),
      createdAt: data.createdAt ?? ts,
      updatedAt: ts,
    } as Partial<Resource>);
    this.db.resources.push(resource);
    this.syncTaxonomy(resource);
    this.indexDoc(resource);
    this.commit();
    return resource;
  }

  createMany(list: NewResource[]): { inserted: number; skipped: number } {
    let inserted = 0;
    let skipped = 0;
    const ts = now();
    for (const item of list) {
      const key = (item.url || item.filePath || '').trim();
      if (key && this.db.resources.some((r) => (r.url || r.filePath) === key)) {
        skipped++;
        continue;
      }
      const resource = this.normalizeResource({
        ...item,
        id: item.id || randomUUID(),
        createdAt: item.createdAt ?? ts,
        updatedAt: item.updatedAt ?? ts,
      } as Partial<Resource>);
      this.db.resources.push(resource);
      this.syncTaxonomy(resource);
      this.indexDoc(resource);
      inserted++;
    }
    this.commit(true);
    return { inserted, skipped };
  }

  update(id: ID, patch: Partial<Resource>): Resource | null {
    const idx = this.db.resources.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    const merged = this.normalizeResource({
      ...this.db.resources[idx],
      ...patch,
      id,
      createdAt: this.db.resources[idx].createdAt,
      updatedAt: now(),
    } as Partial<Resource>);
    this.db.resources[idx] = merged;
    this.syncTaxonomy(merged);
    this.indexDoc(merged);
    this.pruneTaxonomy();
    this.commit();
    return merged;
  }

  /**
   * 更新凭证的敏感字段与订阅信息。
   *
   * 明文在 repository 内部立即加密，返回给调用方的对象只含掩码。
   * 传空字符串表示「清空该字段」；传 undefined 表示「不改动」。
   */
  updateSecret(
    id: ID,
    patch: { secretValue?: string; password?: string; credential?: CredentialMeta },
  ): Resource | null {
    const idx = this.db.resources.findIndex((r) => r.id === id);
    if (idx < 0) return null;
    const prev = this.db.resources[idx];
    if (prev.kind !== 'secret') return this.update(id, patch as Partial<Resource>);

    const secret: SecretPayload = { ...(prev.secret || {}) };
    if (patch.secretValue !== undefined) {
      const v = patch.secretValue.trim();
      if (v) {
        secret.cipherValue = encrypt(v);
        secret.mask = maskValue(v);
      } else {
        delete secret.cipherValue;
        delete secret.mask;
      }
    }
    if (patch.password !== undefined) {
      const v = patch.password.trim();
      if (v) secret.cipherPassword = encrypt(v);
      else delete secret.cipherPassword;
    }

    const merged = this.normalizeResource({
      ...prev,
      secret,
      credential: patch.credential ? this.normalizeCredential({ ...prev.credential, ...patch.credential }) : prev.credential,
      updatedAt: now(),
    } as Partial<Resource>);

    this.db.resources[idx] = merged;
    this.syncTaxonomy(merged);
    this.indexDoc(merged);
    this.commit(true);
    return merged;
  }

  remove(ids: ID[]): number {
    const set = new Set(ids);
    const before = this.db.resources.length;
    this.db.resources = this.db.resources.filter((r) => !set.has(r.id));
    const removed = before - this.db.resources.length;
    for (const id of ids) this.index.remove(id);
    this.pruneTaxonomy();
    this.commit(true);
    return removed;
  }

  batch(ids: ID[], action: BatchAction): number {
    const set = new Set(ids);
    let affected = 0;
    switch (action.type) {
      case 'delete':
        return this.remove(ids);
      case 'favorite': {
        for (const r of this.db.resources) {
          if (set.has(r.id) && r.favorite !== action.value) {
            r.favorite = action.value;
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'addTags': {
        const tags = action.tags.filter(Boolean);
        for (const r of this.db.resources) {
          if (!set.has(r.id)) continue;
          let changed = false;
          for (const t of tags) {
            if (!r.tags.includes(t)) {
              r.tags.push(t);
              changed = true;
            }
          }
          if (changed) {
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'removeTags': {
        const tags = new Set(action.tags);
        for (const r of this.db.resources) {
          if (!set.has(r.id)) continue;
          const before = r.tags.length;
          r.tags = r.tags.filter((t) => !tags.has(t));
          if (r.tags.length !== before) {
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'setCategory': {
        for (const r of this.db.resources) {
          if (set.has(r.id) && r.category !== action.category) {
            r.category = action.category;
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'clearCategory': {
        for (const r of this.db.resources) {
          if (set.has(r.id) && r.category) {
            r.category = undefined;
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'setKind': {
        for (const r of this.db.resources) {
          if (set.has(r.id) && r.kind !== action.kind) {
            r.kind = action.kind;
            // 转为非凭证类型时，清掉凭证专属字段，避免残留脏数据
            if (action.kind !== 'secret') {
              r.credential = undefined;
              r.secret = undefined;
            }
            r.updatedAt = now();
            this.indexDoc(r);
            affected++;
          }
        }
        break;
      }
      case 'extendExpiry': {
        for (const r of this.db.resources) {
          if (!set.has(r.id) || r.kind !== 'secret') continue;
          const base = r.credential?.expiresAt;
          // 已过期的从今天起算，未过期的在原到期日上顺延
          const from = base && base > now() ? base : now();
          r.credential = {
            ...(r.credential || {}),
            expiresAt: from + action.days * 86400000,
          };
          r.updatedAt = now();
          this.indexDoc(r);
          affected++;
        }
        break;
      }
    }
    this.syncTaxonomyAll();
    this.pruneTaxonomy();
    if (affected) this.commit(true);
    return affected;
  }

  // ---------------- 分类与标签 ----------------

  private syncTaxonomy(r: Resource): void {
    if (r.category && !this.db.categories.includes(r.category)) {
      this.db.categories.push(r.category);
      this.db.categories.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
    }
    for (const t of r.tags) {
      if (t && !this.db.tags.includes(t)) {
        this.db.tags.push(t);
        this.db.tags.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
      }
    }
  }

  private syncTaxonomyAll(): void {
    for (const r of this.db.resources) this.syncTaxonomy(r);
  }

  /** 清理不再被任何资源使用的分类/标签 */
  private pruneTaxonomy(): void {
    const usedCats = new Set(this.db.resources.map((r) => r.category).filter(Boolean) as string[]);
    const usedTags = new Set(this.db.resources.flatMap((r) => r.tags));
    this.db.categories = this.db.categories.filter((c) => usedCats.has(c));
    this.db.tags = this.db.tags.filter((t) => usedTags.has(t));
  }

  renameCategory(from: string, to: string): number {
    const target = to.trim();
    if (!target || target === from) return 0;
    let n = 0;
    for (const r of this.db.resources) {
      if (r.category === from) {
        r.category = target;
        r.updatedAt = now();
        this.indexDoc(r);
        n++;
      }
    }
    if (this.db.categories.includes(target)) {
      this.db.categories = this.db.categories.filter((c) => c !== from);
    } else {
      this.db.categories = this.db.categories.map((c) => (c === from ? target : c));
    }
    this.syncTaxonomyAll();
    if (n) this.commit(true);
    return n;
  }

  deleteCategory(name: string): number {
    let n = 0;
    for (const r of this.db.resources) {
      if (r.category === name) {
        r.category = undefined;
        r.updatedAt = now();
        this.indexDoc(r);
        n++;
      }
    }
    this.db.categories = this.db.categories.filter((c) => c !== name);
    this.pruneTaxonomy();
    if (n) this.commit(true);
    return n;
  }

  renameTag(from: string, to: string): number {
    const target = to.trim();
    if (!target || target === from) return 0;
    let n = 0;
    for (const r of this.db.resources) {
      if (r.tags.includes(from)) {
        r.tags = [...new Set(r.tags.map((t) => (t === from ? target : t)))];
        r.updatedAt = now();
        this.indexDoc(r);
        n++;
      }
    }
    this.pruneTaxonomy();
    if (n) this.commit(true);
    return n;
  }

  deleteTag(name: string): number {
    let n = 0;
    for (const r of this.db.resources) {
      if (r.tags.includes(name)) {
        r.tags = r.tags.filter((t) => t !== name);
        r.updatedAt = now();
        this.indexDoc(r);
        n++;
      }
    }
    this.db.tags = this.db.tags.filter((t) => t !== name);
    this.pruneTaxonomy();
    if (n) this.commit(true);
    return n;
  }

  categories(): string[] {
    return [...this.db.categories];
  }

  tags(): string[] {
    return [...this.db.tags];
  }

  // ---------------- 保存的筛选条件 ----------------

  listFilters(): SavedFilter[] {
    return [...this.db.savedFilters].sort((a, b) => b.createdAt - a.createdAt);
  }

  saveFilter(name: string, query: FilterQuery): SavedFilter {
    const exist = this.db.savedFilters.find((f) => f.name === name);
    if (exist) {
      exist.query = query;
      this.commit();
      return exist;
    }
    const item: SavedFilter = { id: randomUUID(), name, query, createdAt: now() };
    this.db.savedFilters.push(item);
    this.commit();
    return item;
  }

  deleteFilter(id: ID): boolean {
    const item = this.db.savedFilters.find((f) => f.id === id);
    if (!item || item.builtin) return false;
    this.db.savedFilters = this.db.savedFilters.filter((f) => f.id !== id);
    this.commit();
    return true;
  }

  // ---------------- 设置 ----------------

  getSettings(): AppSettings {
    return { ...this.db.settings, customFields: [...this.db.settings.customFields] };
  }

  setSettings(patch: Partial<AppSettings>): AppSettings {
    this.db.settings = { ...this.db.settings, ...patch };
    this.commit();
    return this.getSettings();
  }

  // ---------------- 统计 ----------------

  stats(): Stats {
    const rs = this.db.resources;
    const today = dayStart(now());
    const week = today - 6 * 24 * 3600 * 1000;
    const catMap = new Map<string, number>();
    const tagMap = new Map<string, number>();
    for (const r of rs) {
      if (r.category) catMap.set(r.category, (catMap.get(r.category) || 0) + 1);
      for (const t of r.tags) tagMap.set(t, (tagMap.get(t) || 0) + 1);
    }
    const cmp = (a: { name: string; count: number }, b: { name: string; count: number }) =>
      b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN');

    const warnDays = this.getSettings().expiryWarnDays || 30;
    const lowThreshold = this.getSettings().lowBalanceThreshold || 10;
    const soon = now() + warnDays * 86400000;

    return {
      total: rs.length,
      favorite: rs.filter((r) => r.favorite).length,
      links: rs.filter((r) => r.kind === 'link').length,
      files: rs.filter((r) => r.kind === 'file').length,
      notes: rs.filter((r) => r.kind === 'note').length,
      secrets: rs.filter((r) => r.kind === 'secret').length,
      categories: [...catMap.entries()].map(([name, count]) => ({ name, count })).sort(cmp),
      tags: [...tagMap.entries()].map(([name, count]) => ({ name, count })).sort(cmp),
      addedToday: rs.filter((r) => r.createdAt >= today).length,
      addedLast7Days: rs.filter((r) => r.createdAt >= week).length,
      storageBytes: this.events.getStorageBytes(),
      expiringSoon: rs.filter((r) => {
        const e = r.credential?.expiresAt;
        return !!e && e <= soon;
      }).length,
      lowBalance: rs.filter((r) => {
        const b = r.credential?.balance;
        return typeof b === 'number' && b <= lowThreshold;
      }).length,
    };
  }

  /** 导出用：返回所有资源 */
  exportAll(): Database {
    return JSON.parse(JSON.stringify(this.db)) as Database;
  }

  /** 恢复用：整体替换 */
  replaceAll(db: Database): void {
    this.db = this.migrate(db);
    this.rebuildIndex();
    this.commit(true);
  }

  get raw(): Database {
    return this.db;
  }
}
