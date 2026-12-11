/** Bottom tab bar: Home · Shorts · Search (online packs) · On device · Settings. Outline icons, the current one on a pill. */
export type Tab = 'home' | 'shorts' | 'search' | 'device' | 'settings';

const TABS: { tab: Tab; label: string; icon: React.ReactNode }[] = [
  {
    tab: 'home',
    label: 'Inicio',
    icon: <path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.25v-5.25h-5.5v5.25H5A1.5 1.5 0 0 1 3.5 19z" />,
  },
  {
    tab: 'shorts',
    label: 'Shorts',
    icon: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <path d="M10.2 8.6v6.8l5.4-3.4z" className="fill" />
      </>
    ),
  },
  {
    tab: 'search',
    label: 'Buscar packs en línea',
    icon: (
      <>
        <circle cx="10.75" cy="10.75" r="6.75" />
        <path d="m15.75 15.75 4.75 4.75" />
      </>
    ),
  },
  {
    tab: 'device',
    label: 'En este dispositivo',
    icon: (
      <>
        <rect x="6" y="2.5" width="12" height="19" rx="2.75" />
        <path d="M10.25 18.25h3.5" />
      </>
    ),
  },
  {
    tab: 'settings',
    label: 'Ajustes',
    icon: (
      <>
        <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
        <circle cx="15" cy="7" r="2.25" />
        <circle cx="9" cy="17" r="2.25" />
      </>
    ),
  },
];

export function TabBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="Secciones">
      {TABS.map((t) => (
        <button
          key={t.tab}
          className={t.tab === tab ? 'on' : ''}
          aria-label={t.label}
          title={t.label}
          aria-current={t.tab === tab ? 'page' : undefined}
          onClick={() => onTab(t.tab)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {t.icon}
          </svg>
        </button>
      ))}
    </nav>
  );
}
