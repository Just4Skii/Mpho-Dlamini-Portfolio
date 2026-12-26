import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Briefcase,
  Calendar,
  ChevronDown,
  Cloud,
  Compass,
  Database,
  FileText,
  KeyRound,
  Menu,
  MessageSquareText,
  Search,
  Sliders,
  UserCheck,
  X,
} from 'lucide-react';

export type HuntGridNavRoute =
  | 'discover'
  | 'about'
  | 'daily-hunt'
  | 'scavenger'
  | 'tracker'
  | 'vault'
  | 'sources'
  | 'ai-control';

export interface NavItemConfig {
  id: HuntGridNavRoute;
  label: string;
  shortLabel: string;
  icon: typeof Search;
  badge?: string | number;
}

export interface NavigationShellProps {
  activeRoute: HuntGridNavRoute;
  onSelectRoute: (route: HuntGridNavRoute) => void;
  trackedCount: number;
  dailyHuntCount?: number;
  hasLiveAiKey: boolean;
  activeProviderLabel?: string;
  onOpenAiControl: () => void;
  signedInEmail?: string | null;
  onOpenAccountSync?: () => void;
  children: ReactNode;
}

export function NavigationShell({
  activeRoute,
  onSelectRoute,
  trackedCount,
  dailyHuntCount,
  hasLiveAiKey,
  activeProviderLabel,
  onOpenAiControl,
  signedInEmail = null,
  onOpenAccountSync,
  children,
}: NavigationShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);

  const primaryDesktopItems: NavItemConfig[] = [
    { id: 'discover', label: 'Jobs', shortLabel: 'Jobs', icon: Search },
    {
      id: 'daily-hunt',
      label: 'Daily Picks',
      shortLabel: 'Daily',
      icon: Calendar,
      badge: dailyHuntCount && dailyHuntCount > 0 ? dailyHuntCount : undefined,
    },
    {
      id: 'tracker',
      label: 'Saved',
      shortLabel: 'Saved',
      icon: Briefcase,
      badge: trackedCount > 0 ? trackedCount : undefined,
    },
    { id: 'vault', label: 'My CV', shortLabel: 'My CV', icon: FileText },
  ];

  const moreRouteItems: NavItemConfig[] = [
    { id: 'about', label: 'How it works', shortLabel: 'About', icon: Compass },
    { id: 'scavenger', label: 'Assistant', shortLabel: 'Assistant', icon: MessageSquareText },
    { id: 'sources', label: 'Sources', shortLabel: 'Sources', icon: Database },
    { id: 'ai-control', label: 'AI Settings', shortLabel: 'AI', icon: Sliders },
  ];

  const allNavItems: NavItemConfig[] = [
    ...primaryDesktopItems,
    ...moreRouteItems,
  ];

  const primaryMobileItems: NavItemConfig[] = [
    primaryDesktopItems[0],
    primaryDesktopItems[1],
    primaryDesktopItems[2],
    primaryDesktopItems[3],
    moreRouteItems[0],
  ];

  const isMoreRouteActive = moreRouteItems.some((item) => item.id === activeRoute);

  const handleNav = (route: HuntGridNavRoute) => {
    onSelectRoute(route);
    setDrawerOpen(false);
    setMoreOpen(false);
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="topnav">
        <div className="topnav-inner">
          <button
            type="button"
            className="brand-lockup"
            onClick={() => handleNav('discover')}
            aria-label="HuntGrid Home"
          >
            <img
              src="./favicon.svg"
              alt=""
              width={32}
              height={32}
              className="brand-mark-img"
              style={{ display: 'block', borderRadius: '9px', flexShrink: 0 }}
            />
            <span className="brand-wordmark">HuntGrid</span>
          </button>

          <nav className="desktop-nav" aria-label="Primary navigation">
            {primaryDesktopItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`topnav-link ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNav(item.id)}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="topnav-count">({item.badge})</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="topnav-actions">
            <div className="topnav-more-wrapper" ref={moreRef}>
              <button
                type="button"
                className={`utility-btn ${isMoreRouteActive ? 'active-soft' : ''}`}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((open) => !open)}
              >
                <span>
                  {isMoreRouteActive
                    ? `More · ${moreRouteItems.find((m) => m.id === activeRoute)?.label ?? ''}`
                    : 'More'}
                </span>
                <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>

              {moreOpen && (
                <div className="topnav-more-menu" role="menu" aria-label="More tools and settings">
                  {moreRouteItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeRoute === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        className={`topnav-more-item ${isActive ? 'active' : ''}`}
                        onClick={() => handleNav(item.id)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                          <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                      </button>
                    );
                  })}

                  <div className="topnav-more-divider" role="separator" />

                  {onOpenAccountSync && (
                    <button
                      type="button"
                      role="menuitem"
                      className="topnav-more-item"
                      onClick={() => {
                        setMoreOpen(false);
                        onOpenAccountSync();
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                        {signedInEmail ? (
                          <UserCheck size={17} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
                        ) : (
                          <Cloud size={17} strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span>{signedInEmail ? 'Account (Synced)' : 'Account'}</span>
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    className="topnav-more-item"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenAiControl();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                      <KeyRound size={17} strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {hasLiveAiKey
                          ? `API Keys (${activeProviderLabel || 'Active'})`
                          : 'API Keys'}
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {drawerOpen && (
        <div
          className="mobile-nav-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={() => setDrawerOpen(false)}
        >
          <div className="mobile-nav-drawer" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: '10px',
                borderBottom: '1px solid var(--rule)',
              }}
            >
              <span style={{ fontSize: '16px', fontWeight: 700 }}>HuntGrid</span>
              <button
                type="button"
                className="btn-secondary"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {allNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      minHeight: '46px',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius)',
                      background: isActive ? 'var(--bg-selected)' : 'transparent',
                      color: isActive ? 'var(--accent)' : 'var(--ink)',
                      fontWeight: isActive ? 600 : 500,
                      fontSize: '15.5px',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className="tabular" style={{ fontSize: '13.5px' }}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="topnav-more-divider" role="separator" />

              {onOpenAccountSync && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAccountSync();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    minHeight: '46px',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius)',
                    color: 'var(--ink)',
                    fontWeight: 500,
                    fontSize: '15.5px',
                  }}
                >
                  {signedInEmail ? (
                    <UserCheck size={18} strokeWidth={1.75} color="var(--accent)" aria-hidden="true" />
                  ) : (
                    <Cloud size={18} strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{signedInEmail ? 'Account (Synced)' : 'Account'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenAiControl();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  minHeight: '46px',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius)',
                  color: 'var(--ink)',
                  fontWeight: 500,
                  fontSize: '15.5px',
                }}
              >
                <KeyRound size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {hasLiveAiKey
                    ? `API Keys (${activeProviderLabel || 'Active'})`
                    : 'API Keys'}
                </span>
              </button>
            </div>

            <div
              style={{
                marginTop: 'auto',
                paddingTop: '12px',
                borderTop: '1px solid var(--rule)',
                fontSize: '12.5px',
                color: 'var(--ink-muted)',
              }}
            >
              Zero Paywalls · All countries and tools are free.
            </div>
          </div>
        </div>
      )}

      <main id="main-content" style={{ flex: 1 }}>
        {children}
      </main>

      <nav className="mobile-bottom-bar" aria-label="Quick mobile navigation">
        {primaryMobileItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-tab-btn ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => handleNav(item.id)}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
