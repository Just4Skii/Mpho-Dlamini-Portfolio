import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export interface SheetProps {
  children: ReactNode;
  className?: string;
  subtle?: boolean;
  as?: 'section' | 'article' | 'div' | 'aside';
  ariaLabel?: string;
}

export function Sheet({
  children,
  className = '',
  subtle = false,
  as: Tag = 'section',
  ariaLabel,
}: SheetProps) {
  return (
    <Tag
      className={`${subtle ? 'sheet-subtle' : 'sheet'} ${className}`.trim()}
      aria-label={ariaLabel}
    >
      {children}
    </Tag>
  );
}

export interface SectionHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function SectionHeader({
  kicker,
  title,
  subtitle,
  actions,
}: SectionHeaderProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        marginBottom: '16px',
      }}
    >
      <div style={{ minWidth: 0 }}>
        {kicker && <div className="editorial-kicker">{kicker}</div>}
        <h1 className="page-title-serif" style={{ fontSize: 'clamp(22px, 2.2vw, 28px)' }}>
          {title}
        </h1>
        {subtitle && (
          <p
            style={{
              fontSize: '14px',
              color: 'var(--ink-secondary)',
              marginTop: '4px',
              maxWidth: '68ch',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {actions}
        </div>
      )}
    </div>
  );
}

export type EvidenceTierValue =
  | 'confirmed-vacancy'
  | 'confirmed-employer'
  | 'reported-inferred'
  | 'unknown';

const EVIDENCE_META: Record<
  EvidenceTierValue,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  'confirmed-vacancy': {
    label: 'Confirmed for vacancy',
    className: 'badge badge-emerald',
    icon: ShieldCheck,
  },
  'confirmed-employer': {
    label: 'Confirmed for employer',
    className: 'badge badge-info',
    icon: CheckCircle2,
  },
  'reported-inferred': {
    label: 'Reported / Inferred',
    className: 'badge badge-amber',
    icon: Info,
  },
  unknown: {
    label: 'Unknown',
    className: 'badge',
    icon: HelpCircle,
  },
};

export function EvidenceBadge({
  tier,
  compact = false,
}: {
  tier: EvidenceTierValue;
  compact?: boolean;
}) {
  const meta = EVIDENCE_META[tier] ?? EVIDENCE_META.unknown;
  const Icon = meta.icon;
  return (
    <span className={`${meta.className} badge-mono`} title={`Evidence tier: ${meta.label}`}>
      <Icon size={12} strokeWidth={1.75} aria-hidden="true" />
      <span>{compact ? meta.label.replace('Confirmed for ', 'Conf: ') : meta.label}</span>
    </span>
  );
}

export function LifecycleBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  let cls = 'badge';
  let Icon = Clock;
  if (normalized === 'new' || normalized === 'active') {
    cls = 'badge badge-emerald';
    Icon = CheckCircle2;
  } else if (normalized === 'closing-soon') {
    cls = 'badge badge-terracotta';
    Icon = Clock;
  } else if (normalized === 'unverified' || normalized === 'stale') {
    cls = 'badge badge-amber';
    Icon = AlertTriangle;
  } else if (
    normalized === 'expired' ||
    normalized === 'removed' ||
    normalized === 'access-unavailable'
  ) {
    cls = 'badge badge-danger';
    Icon = ShieldAlert;
  }

  return (
    <span className={`${cls} badge-mono`}>
      <Icon size={11} strokeWidth={1.75} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="sheet"
      style={{
        textAlign: 'center',
        padding: '36px 20px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      {icon && (
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 'var(--radius)',
            background: 'var(--bg-subtle)',
            color: 'var(--accent)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {icon}
        </div>
      )}
      <h3 style={{ fontSize: '18px', fontWeight: 600 }}>{title}</h3>
      <p
        style={{
          fontSize: '14px',
          color: 'var(--ink-secondary)',
          maxWidth: '52ch',
        }}
      >
        {description}
      </p>
      {action && <div style={{ marginTop: '6px' }}>{action}</div>}
    </div>
  );
}
