import { forwardRef, type MouseEvent, type ReactNode } from 'react';
import type { PageSize } from '../../data/types';

interface PageProps {
  size: PageSize;
  children: ReactNode;
  className?: string;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
}

export const Page = forwardRef<HTMLDivElement, PageProps>(function Page(
  { size, children, className, onClick },
  ref,
) {
  return (
    <div
      ref={ref}
      className={className ? `page ${className}` : 'page'}
      data-page-size={size}
      onClick={onClick}
    >
      {children}
    </div>
  );
});
