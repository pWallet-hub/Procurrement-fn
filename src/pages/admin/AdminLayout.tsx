import { NavLink, Outlet } from 'react-router-dom';
import { PageHeader } from '@/components/ui/PageHeader';
import { cx } from '@/components/ui/cx';

const LINKS = [
  ['overview', 'Overview'],
  ['system', 'System health'],
  ['users', 'Users'],
  ['departments', 'Departments'],
  ['budget-lines', 'Budget lines'],
  ['suppliers', 'Suppliers'],
  ['programs', 'Programs'],
  ['travellers', 'Travellers'],
  ['templates', 'Templates'],
];

export function AdminLayout() {
  return (
    <div className="stack">
      <PageHeader title="Administration" subtitle="Keep the system healthy, follow up on stuck work, and manage people and lists." />
      <nav className="tabs" aria-label="Admin sections">
        {LINKS.map(([to, label]) => (
          <NavLink key={to} to={to} className={({ isActive }) => cx('tabs__tab', isActive && 'is-active')} style={({ isActive }) => ({ borderBottomColor: isActive ? 'var(--color-primary)' : undefined, color: isActive ? 'var(--color-text)' : undefined, textDecoration: 'none' })}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
