import { useEffect, useRef } from 'react';
import type {
  AiControlCenterState,
  CareerProfile,
  CurrencyCode,
  Opportunity,
  TrackedApplication,
} from '../types';
import { OpportunityDossierBody } from './OpportunityDossierBody';

export interface OpportunityModalProps {
  opportunity: Opportunity;
  profile: CareerProfile;
  targetCurrency: CurrencyCode;
  aiState: AiControlCenterState;
  onUpdateAiState: (next: AiControlCenterState) => void;
  trackedEntry?: TrackedApplication;
  onUpsertTracked: (entry: TrackedApplication) => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function OpportunityModal(props: OpportunityModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const { onClose } = props;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    if (panel) {
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && panel) {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !panel.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !panel.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Opportunity Intelligence for ${props.opportunity.title}`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <OpportunityDossierBody {...props} />
      </div>
    </div>
  );
}
