import { useEffect, useRef, type ReactNode } from 'react';

/**
 * 單行溢位偵測與滑鼠移入無限循環跑馬燈元件
 * 需搭配外層 `.occ-mimic-block` 與 `src/index.css` 的 `.occ-marquee*` 樣式使用。
 */
export function MarqueeLabel({
  measureKey,
  children,
}: {
  measureKey: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    const measureEl = measureRef.current;
    if (!el || !measureEl) return;

    const updateOverflow = () => {
      const contentWidth = Math.ceil(measureEl.getBoundingClientRect().width);
      const boxWidth = Math.floor(el.clientWidth);
      const isTruncated = contentWidth - boxWidth > 1;
      el.classList.toggle('is-truncated', isTruncated);
      if (isTruncated) {
        // 含 36px 間隔之完整單圈距離，維持穩定可讀速度（約 44px/s，最短 3.2s）
        const durationSec = Math.max(3.2, (contentWidth + 36) / 44);
        el.style.setProperty('--marquee-duration', `${durationSec.toFixed(2)}s`);
      } else {
        el.style.removeProperty('--marquee-duration');
      }
    };

    updateOverflow();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(el);
    observer.observe(measureEl);
    return () => observer.disconnect();
  }, [measureKey]);

  return (
    <span ref={containerRef} className="occ-marquee">
      <span className="occ-marquee-track">
        <span className="occ-marquee-item">
          <span ref={measureRef}>{children}</span>
        </span>
        <span className="occ-marquee-item occ-marquee-dup" aria-hidden="true">
          {children}
        </span>
      </span>
    </span>
  );
}
