import type { ReactNode } from 'react';

interface ContextMenuSectionLabelProps {
  children: ReactNode;
  className?: string;
}

export function ContextMenuSectionLabel({ children, className = '' }: ContextMenuSectionLabelProps) {
  return <div className={`context-menu-section-label ${className}`.trim()}>{children}</div>;
}
