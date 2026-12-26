/**
 * 密码强度环形仪表（Canvas 2D，零依赖）。
 *
 * 为什么用 Canvas 而不是 SVG 圆环：
 *  - SVG 需要按 score 重建路径节点，而这里每秒可能因输入变化重绘；
 *  - Canvas 一次 drawImage/arc 就够，且能顺手画分段刻度。
 *
 * 关键性能约定（这是刻意的设计，不是省事）：
 *  **只在 value 变化时重绘一次，绝不进入 requestAnimationFrame 循环。**
 * 仪表是静态终值展示，不需要连续动画；进rAF 循环会让这个组件
 *  在一个可能有几百条记录的列表里持续占用 CPU/GPU。
 *
 * 无障碍：Canvas 内容对屏幕阅读器不可见，因此外层组件同时渲染
 *  aria-label 与可读的文本说明（见 StrengthMeter.tsx 的 sr-only 文本）。
 */
import { useEffect, useRef } from 'react';

export interface StrengthDialProps {
  /** 0-4 档位 */
  score: number;
  /** 环内显示的文字，默认显示档位名 */
  label?: string;
  /** 圆环直径（px） */
  size?: number;
  /** 环线粗细（px） */
  stroke?: number;
}

const TAU = Math.PI * 2;
/** 起始角：12 点方向，顺时针。-90° 是因为 canvas 的 0° 在 3 点方向 */
const START = -Math.PI / 2;

/** 与 lib/generator.ts 的 strengthColor 保持同色，但这里要真实颜色值（Canvas 不认 CSS 变量） */
const COLORS = ['#d94b4b', '#d94b4b', '#d98207', '#17914f', '#17914f'];

export function StrengthDial({ score, label, size = 64, stroke = 5 }: StrengthDialProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size * dpr;
    cv.height = size * dpr;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = (size - stroke) / 2;

    // 底槽
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.strokeStyle = getVar('--border', '#e2e6ed');
    ctx.lineWidth = stroke;
    ctx.stroke();

    // 进度弧：score 0 时不画任何弧（0 强度不该显示"一截红环"）
    const clamped = Math.max(0, Math.min(4, score));
    if (clamped > 0) {
      const frac = clamped / 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, START, START + TAU * frac);
      ctx.strokeStyle = COLORS[clamped];
      ctx.lineWidth = stroke;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 环内文字
    ctx.fillStyle = getVar('--text', '#1c2330');
    ctx.font = `600 ${Math.round(size * 0.26)}px 'Microsoft YaHei UI', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = label ?? String(clamped);
    ctx.fillText(text, cx, cy);
  }, [score, label, size, stroke]);

  return (
    <canvas
      ref={ref}
      className="strength-dial"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`密码强度：${label ?? String(score)}`}
    />
  );
}

/** 从计算样式读 CSS 变量的真实值。Canvas 的 strokeStyle 不认 var(--x)。 */
function getVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}