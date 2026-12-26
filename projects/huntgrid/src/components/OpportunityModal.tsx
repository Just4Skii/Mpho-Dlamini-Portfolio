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

export function OpportunityModal(props: OpportunityModalProps) {
  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Opportunity Intelligence for ${props.opportunity.title}`}
      onClick={props.onClose}
    >
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <OpportunityDossierBody {...props} />
      </div>
    </div>
  );
}
