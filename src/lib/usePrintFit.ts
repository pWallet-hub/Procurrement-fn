import { useEffect, type RefObject } from 'react';

const A4_HEIGHT_PX = (297 * 96) / 25.4;
const PRINT_SAFE_HEIGHT_PX = A4_HEIGHT_PX - 16;

/** Scale a paper form down before printing only when its content exceeds one A4 page. */
export function usePrintFit(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const fitToPage = () => {
      const element = ref.current;
      if (!element) return;

      element.style.setProperty('--print-zoom', '1');
      const scale = Math.min(1, PRINT_SAFE_HEIGHT_PX / element.scrollHeight);
      element.style.setProperty('--print-zoom', String(scale));
    };

    const reset = () => ref.current?.style.removeProperty('--print-zoom');

    window.addEventListener('beforeprint', fitToPage);
    window.addEventListener('afterprint', reset);
    return () => {
      window.removeEventListener('beforeprint', fitToPage);
      window.removeEventListener('afterprint', reset);
      reset();
    };
  }, [ref]);
}
