import { useCallback, useState } from 'react';
import { printBooklet } from './printBooklet';

/**
 * Shared print trigger hook for SidebarRail and MobileTopBar.
 * window.print() captures whatever is currently painted - printBooklet() waits
 * for recoloured SVGs, web fonts, and all booklet images before opening the
 * print dialog so just-uploaded or still-decoding images never print blank.
 */
export function usePrintBooklet(): { preparing: boolean; print: () => Promise<void> } {
  const [preparing, setPreparing] = useState(false);

  const print = useCallback(async () => {
    setPreparing(true);
    try {
      await printBooklet();
    } finally {
      setPreparing(false);
    }
  }, []);

  return { preparing, print };
}
