import type { ReactNode } from 'react';

interface MenuScrollProps {
  children: ReactNode;
  fitSubmenus: () => void;
  dismiss: () => void;
}

/** 只滚动一级菜单，二级菜单仍相对外壳定位。 */
export function MenuScroll({ children, fitSubmenus, dismiss }: MenuScrollProps) {
  return (
    <div className="item-menu-scroll" onScroll={({ currentTarget }) => {
      if (currentTarget.querySelector('.with-submenu:hover')) fitSubmenus();
      else dismiss();
    }}>
      {children}
    </div>
  );
}
