import { useLayoutEffect, useRef } from 'react';

export default function PageFit({ children }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);

  useLayoutEffect(() => {
    let adjusting = false;
    let frame = 0;

    const calculate = () => {
      if (adjusting) return;
      const outer = outerRef.current;
      const inner = innerRef.current;
      if (!outer || !inner) return;
      adjusting = true;

      inner.style.transform = 'none';
      inner.style.width = '100%';
      const availableWidth = outer.clientWidth;
      const availableHeight = outer.clientHeight;
      const contentWidth = inner.scrollWidth;
      const contentHeight = inner.scrollHeight;
      const rawScale = availableWidth && availableHeight && contentWidth && contentHeight
        ? Math.min(1, availableWidth / contentWidth, availableHeight / contentHeight)
        : 1;
      const nextScale = Math.max(0.8, rawScale);

      inner.style.transform = `scale(${nextScale})`;
      inner.style.width = `${100 / nextScale}%`;
      frame = requestAnimationFrame(() => {
        adjusting = false;
      });
    };

    calculate();
    const observer = new ResizeObserver(calculate);
    observer.observe(outerRef.current);
    observer.observe(innerRef.current);
    window.addEventListener('resize', calculate);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', calculate);
      cancelAnimationFrame(frame);
    };
  }, [children]);

  return (
    <div className="fit-outer" ref={outerRef}>
      <div className="fit-inner" ref={innerRef}>
        {children}
      </div>
    </div>
  );
}
