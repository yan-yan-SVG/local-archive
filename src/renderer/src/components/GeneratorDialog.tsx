import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Dice5, ShieldCheck, Wand2 } from 'lucide-react';
import { Modal } from './Modal';
import { StrengthDial } from './StrengthDial';
import { useToast } from './Toast';
import {
  LENGTH_RANGE,
  PRESET_META,
  assess,
  generate,
  recommendFor,
  strengthColor,
  type GeneratorPreset,
} from '../lib/generator';

interface Props {
  open: boolean;
  onClose: () => void;
  /** 用户要填入的服务商密钥前缀，用于推荐配置与拼接 */
  keyPrefix?: string;
  /** 点「使用」时回调生成结果 */
  onUse: (value: string) => void;
}

const PRESETS = Object.keys(PRESET_META) as GeneratorPreset[];

/**
 * 密钥生成器。
 *
 * 参考 KeeWeb / Bitwarden 的做法，但针对本项目的 API Key 场景做了调整：
 *  - 按服务商前缀推荐长度与字符集（sk- 开头 48 位、hf_ 开头 base58…）
 *  - 实时强度评估并给出具体改进建议，而非只给一个进度条
 *  - 随机源用 crypto.getRandomValues（CSPRNG），不用 Math.random
 */
export function GeneratorDialog({ open, onClose, keyPrefix, onUse }: Props) {
  const toast = useToast();
  const closeRef = useRef<() => void>(null);
  const [preset, setPreset] = useState<GeneratorPreset>('apikey');
  const [length, setLength] = useState(40);
  const [value, setValue] = useState('');
  const [copied, setCopied] = useState(false);

  // 打开时按服务商推荐配置，并立即生成一个
  useEffect(() => {
    if (!open) return;
    const rec = recommendFor(keyPrefix);
    setPreset(rec.preset ?? 'apikey');
    setLength(rec.length ?? 40);
    setValue(generate(rec));
    setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, keyPrefix]);

  const strength = useMemo(() => assess(value), [value]);

  const regen = (p = preset, l = length) => {
    setValue(generate({ preset: p, length: l, prefix: '' }));
    setCopied(false);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    toast('已复制到剪贴板', 'success');
    setTimeout(() => setCopied(false), 1600);
  };

  if (!open) return null;

  return (
    <Modal
      title="生成密钥"
      icon={<Wand2 size={15} color="var(--accent)" />}
      onClose={onClose}
      closeRef={closeRef}
      footer={
        <>
          <div className="spacer" />
          <button className="btn" onClick={() => closeRef.current?.()}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!value}
            onClick={() => {
              onUse(value);
              closeRef.current?.();
            }}
          >
            使用这个密钥
          </button>
        </>
      }
    >
      <div className="gen">
        {/* 结果区 */}
        <div className={`gen-out${value ? '' : ' empty'}`}>{value || '点击下方按钮生成'}</div>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => regen()} style={{ flex: 1 }}>
            <Dice5 size={14} /> 重新生成
          </button>
          <button className="btn" onClick={copy} disabled={!value}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '已复制' : '复制'}
          </button>
        </div>

        {/* 强度 */}
        <div className="gen-meter">
          {/* 环形仪表与右侧进度条/文字并存：环提供一眼可辨的空间化提示，
              进度条提供精确的档位边界，文字提供可被朗读与复制的结论。 */}
          <StrengthDial score={strength.score} size={54} />
          <div className="gen-meter-body">
            <div className="gen-bar">
              <div
                className="gen-bar-fill"
                style={{
                  transform: `scaleX(${(strength.score + 1) / 5})`,
                  background: strengthColor(strength.score),
                }}
              />
            </div>
            <div className="gen-meter-meta">
              <b style={{ fontSize: 12, color: strengthColor(strength.score), minWidth: 28 }}>
                {strength.label}
              </b>
              <span className="muted" style={{ fontSize: 11 }}>
                熵 ≈ {strength.entropy} bit
              </span>
            </div>
          </div>
        </div>

        {/* 建议 */}
        {strength.advice.length > 0 && (
          <div className="gen-advice">
            {strength.advice.map((a, i) => (
              <div key={i} className={strength.score >= 3 ? 'good' : 'bad'}>
                {strength.score >= 3 ? '✓ ' : '! '}
                {a}
              </div>
            ))}
          </div>
        )}

        {/* 类型选择 */}
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>
            生成类型
            {keyPrefix && (
              <span className="muted"> · 已按 {keyPrefix} 前缀推荐</span>
            )}
          </div>
          <div className="gen-presets">
            {PRESETS.map((p) => (
              <button
                key={p}
                className={`gen-preset${preset === p ? ' on' : ''}`}
                onClick={() => {
                  setPreset(p);
                  regen(p, length);
                }}
                type="button"
              >
                <span className="gp-label">{PRESET_META[p].label}</span>
                <span className="gp-desc">{PRESET_META[p].desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 长度 */}
        <label className="field">
          <span className="lbl">
            长度：<b>{length}</b>
            <span className="muted">
              {' '}
              （API Key 建议 ≥ 32，密码建议 ≥ 16）
            </span>
          </span>
          <input
            type="range"
            min={LENGTH_RANGE.min}
            max={LENGTH_RANGE.max}
            value={length}
            onChange={(e) => {
              const v = Number(e.target.value);
              setLength(v);
              regen(preset, v);
            }}
            className="gen-range"
          />
        </label>

        <div className="card-hint" style={{ marginTop: 0 }}>
          <ShieldCheck size={11} style={{ verticalAlign: -1, marginRight: 3 }} />
          随机源为浏览器密码学安全随机数（<code>crypto.getRandomValues</code>），
          不是 <code>Math.random</code>。生成结果只存在于内存中，点「使用」后写入加密存储。
        </div>
      </div>
    </Modal>
  );
}
