/**
 * 启动骨架屏。
 *
 * 目的：应用启动时数据要从磁盘读取 + 建索引，
 * 这段时间如果只显示"加载中"文字会显得很平；
 * 用与真实布局同构的骨架能让首屏观感稳定、切换自然。
 */
import { BrandMark } from './BrandMark';

export function BootSkeleton({ ready }: { ready: boolean }) {
  return (
    <div className={`app boot${ready ? ' fade' : ''}`}>
      <header className="titlebar">
        <div className="brand">
          <BrandMark />
        </div>
      </header>
      <div className="body">
        <aside className="sidebar">
          <div className="side-scroll">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="sk sk-row"
                style={{ width: `${52 + ((i * 37) % 40)}%`, animationDelay: `${i * 45}ms` }}
              />
            ))}
          </div>
        </aside>
        <main className="main">
          <div className="toolbar">
            <div className="sk" style={{ width: 240, height: 30 }} />
            <div className="sk" style={{ width: 90, height: 30 }} />
            <div className="sk" style={{ width: 72, height: 30 }} />
          </div>
          <div className="list-wrap">
            {Array.from({ length: 9 }).map((_, i) => (
              <div className="sk-row-boot" key={i}>
                <div className="sk" style={{ width: '4%' }} />
                <div className="sk" style={{ width: `${28 + ((i * 23) % 34)}%` }} />
                <div className="sk" style={{ width: '12%' }} />
                <div className="sk" style={{ width: `${16 + ((i * 17) % 20)}%` }} />
                <div className="sk" style={{ width: '20%' }} />
              </div>
            ))}
          </div>
        </main>
        <aside className="detail">
          <div className="d-scroll">
            <div className="sk" style={{ width: '70%', height: 20, marginBottom: 14 }} />
            <div className="sk" style={{ width: '100%', height: 30, marginBottom: 10 }} />
            <div className="sk" style={{ width: '100%', height: 30, marginBottom: 10 }} />
            <div className="sk" style={{ width: '100%', height: 64 }} />
          </div>
        </aside>
      </div>
    </div>
  );
}
