import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Bell, ChevronDown, HelpCircle, Lock, LogOut, Menu, Plus, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { hasRole } from '@/auth/permissions';
import { notificationsApi } from '@/api/notifications';
import { systemApi } from '@/api/system';
import { cx } from '@/components/ui/cx';
import { CREATE_ITEMS, NAV_GROUPS } from './nav';

function initials(name?: string) {
  return (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

/**
 * Sidebar + header + routed content.
 * Sidebar: full (>=1200px), icon rail (901-1199px), off-canvas drawer (<=900px).
 */
export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const createRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    setNavOpen(false);
    if (menuRef.current) menuRef.current.open = false;
    if (createRef.current) createRef.current.open = false;
  }, [location.pathname]);

  // Header menus close on Escape or on a click anywhere else, like ordinary menus.
  useEffect(() => {
    const menus = () => [menuRef.current, createRef.current].filter((m): m is HTMLDetailsElement => !!m);
    const onDown = (e: PointerEvent) => menus().forEach((m) => { if (m.open && !m.contains(e.target as Node)) m.open = false; });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      menus().forEach((m) => { if (m.open) { m.open = false; m.querySelector('summary')?.focus(); } });
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  // Administrators see a banner on every page when part of the system stops working (checked every 5 minutes).
  const isAdmin = hasRole(user, 'admin');
  const health = useQuery({ queryKey: ['system-health'], queryFn: systemApi.health, enabled: isAdmin, refetchInterval: 5 * 60_000, staleTime: 60_000 });
  const broken = isAdmin && health.data?.status === 'error' ? health.data.checks.filter((c) => c.status === 'error') : [];
  // the Overview and System health pages show the problem themselves
  const onSystemPage = /^\/admin(\/(overview|system))?\/?$/.test(location.pathname);

  const notes = useQuery({ queryKey: ['notifications'], queryFn: notificationsApi.list, refetchInterval: 60_000 });
  const unread = (notes.data?.items ?? []).filter((n) => !n.read_at).length;

  const allowed = <T extends { roles?: Parameters<typeof hasRole>[1][] }>(i: T) => !i.roles || hasRole(user, ...i.roles);
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length > 0);
  const creatable = CREATE_ITEMS.filter(allowed);

  const handleLogout = async () => {
    await logout();
    // signed_out stops the login page from signing the person straight back in through AFS.
    navigate('/login?signed_out=1');
  };

  return (
    <div className={cx('shell', navOpen && 'shell--nav-open')}>
      <header className="shell__header">
        <button type="button" className="shell__menu-btn" aria-label={navOpen ? 'Close menu' : 'Open menu'} aria-expanded={navOpen} aria-controls="main-nav" onClick={() => setNavOpen((o) => !o)}>
          {navOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <Link to="/" className="shell__header-brand" aria-label="AfS Rwanda Procurement - home">
          <img src="/logo.png" alt="" />
        </Link>
        <div className="header-actions">
          {creatable.length > 0 && (
            <details className="create-menu" ref={createRef}>
              <summary className="btn btn--primary">
                <Plus size={18} />
                <span className="create-menu__label">New</span>
                <span className="visually-hidden"> document or case</span>
              </summary>
              <div className="create-menu__panel" role="menu">
                <div className="create-menu__heading">Start something new</div>
                {creatable.map((c) => (
                  <Link key={c.to} to={c.to} role="menuitem" className="create-menu__item">
                    <span className="create-menu__icon"><c.icon size={18} /></span>
                    <span><strong>{c.label}</strong><span className="create-menu__hint">{c.hint}</span></span>
                  </Link>
                ))}
              </div>
            </details>
          )}
          <Link to="/help" className="bell" aria-label="Help" title="Help">
            <HelpCircle size={20} />
          </Link>
          <Link to="/notifications" className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Bell size={20} />
            {unread > 0 && <span className="bell__count">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          {/* Shown in the header on phones/tablets; on desktop the same links live in the sidebar footer. */}
          <details className="user-menu" ref={menuRef}>
            <summary>
              <span className="avatar" aria-hidden="true">{initials(user?.full_name)}</span>
              <span className="user-menu__name">{user?.full_name}</span>
              <ChevronDown size={16} />
              <span className="visually-hidden">User menu</span>
            </summary>
            <div className="user-menu__panel">
              <div>
                <strong>{user?.full_name}</strong>
                <div className="muted">{user?.position}</div>
                <div className="muted">{user?.email}</div>
              </div>
              <Link to="/profile" className="user-menu__item"><Lock size={16} /> My account, signature &amp; security</Link>
              <button type="button" className="user-menu__item" onClick={handleLogout}>
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </details>
        </div>
      </header>

      <aside className="shell__sidebar" id="main-nav" aria-label="Main navigation">
        <Link to="/" className="brand" title="Procurement system">
          <span className="brand__logo"><img src="/logo.png" alt="Alliance for Science Rwanda" /></span>
          <span className="brand__mark" aria-hidden="true">AfS</span>
          <span className="brand__name">Procurement system</span>
        </Link>

        <nav className="nav">
          {groups.map((g, n) => (
            <div key={g.heading ?? n} className="nav__group" role="group" aria-label={g.heading}>
              {g.heading && <div className="nav__heading" aria-hidden="true"><span>{g.heading}</span></div>}
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} title={i.label} className={({ isActive }) => cx('nav__link', isActive && 'active')}>
                  <span className="nav__icon"><i.icon size={20} strokeWidth={1.9} /></span>
                  <span className="nav__label">{i.label}</span>
                  {i.code && <span className="nav__code">{i.code}</span>}
                  {i.to === '/notifications' && unread > 0 && <span className="nav__count">{unread}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-user">
          <Link to="/profile" className="sidebar-user__who" title="My account, signature & security">
            <span className="avatar" aria-hidden="true">{initials(user?.full_name)}</span>
            <span className="sidebar-user__text">
              <strong>{user?.full_name}</strong>
              <span>{user?.email}</span>
            </span>
          </Link>
          <button type="button" className="sidebar-user__logout" aria-label="Sign out" title="Sign out" onClick={handleLogout}>
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="shell__backdrop" onClick={() => setNavOpen(false)} />

      <main className="shell__main">
        <div className="shell__content">
          {broken.length > 0 && !onSystemPage && (
            <Link to="/admin/system" className="system-banner" role="alert">
              <AlertTriangle size={18} />
              <span><strong>Not working:</strong> {broken.map((c) => c.label).join(', ')}. People may be affected.</span>
              <span className="system-banner__go">Open system health <ArrowRight size={16} /></span>
            </Link>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}