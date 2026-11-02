import { forwardRef, type MouseEvent, type ReactNode } from 'react';
import type { PageSize } from '../../data/types';

interface PageProps {
  size: PageSize;
  children: ReactNode;
  className?: string;
  /** Alternating ribbon: this page carries its ribbon (and wide margin) on the left. */
  ribbonLeft?: boolean;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
}

export const Page = forwardRef<HTMLDivElement, PageProps>(function Page(
  { size, children, className, ribbonLeft, onClick },
  ref,
) {
  return (
    <div
      ref={ref}
      className={['page', className, ribbonLeft ? 'ribbon-left' : ''].filter(Boolean).join(' ')}
      data-page-size={size}
      onClick={onClick}
    >
      {children}
    </div>
  );
});
