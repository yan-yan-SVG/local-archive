/**
 * 密码强度仪表（组合 StrengthDial + 可读文本）。
 *
 * 无障碍要点：Canvas 里的文字屏幕阅读器读不到，所以必须同时提供
 * 一份视觉隐藏的文本，内容包含「档位 + 具体缺什么」——
 * WCAG 1.1.1 非文本内容需要等价文本，只说"强度：中"是不够的，
 * 用户真正需要知道的是"缺大写字母和符号"。
 */
import { StrengthDial } from './StrengthDial';
import type { StrengthResult } from '../lib/generator';

interface Props {
  result: StrengthResult;
  size?: number;
}

export function StrengthMeter({ result, size = 64 }: Props) {
  const { score, label, advice } = result;

  // 屏幕阅读器与 aria-label 共用的完整描述
  const spoken = advice.length > 0 ? `${label}。${advice.join('；')}` : label;

  return (
    <div className="strength-meter">
      <StrengthDial score={score} size={size} />
      <div className="sm-text">
        <div className={`sm-label lv${score}`}>{label}</div>
        <ul className="sm-advice">
          {advice.length === 0 ? (
            <li className="sm-ok">各项检查通过</li>
          ) : (
            advice.map((a) => <li key={a}>{a}</li>)
          )}
        </ul>
      </div>
      {/* 视觉隐藏但可被读屏读取的完整描述 */}
      <span className="sr-only" aria-live="polite">
        密码强度：{spoken}
      </span>
    </div>
  );
}