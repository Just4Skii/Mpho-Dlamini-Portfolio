import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, FileText, SlidersHorizontal, Sparkles, Upload } from 'lucide-react';
import type { CareerProfile } from '../../types';
import { isCareerProfileConfigured } from '../../utils/profileHelpers';

export interface ProfileSwitcherPopoverProps {
  profiles: CareerProfile[];
  activeProfile: CareerProfile;
  onSelectProfile: (profileId: string) => void;
  onOpenMyCv: () => void;
}

export function ProfileSwitcherPopover({
  profiles,
  activeProfile,
  onSelectProfile,
  onOpenMyCv,
}: ProfileSwitcherPopoverProps) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxId = useId();

  const configuredProfiles = profiles.filter((p) => isCareerProfileConfigured(p));
  const templateProfiles = profiles.filter((p) => !isCareerProfileConfigured(p));
  const orderedProfiles = [...configuredProfiles, ...templateProfiles];
  const activeIsConfigured = isCareerProfileConfigured(activeProfile);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (id: string) => {
    onSelectProfile(id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleListboxKeyDown = (e: React.KeyboardEvent) => {
    if (orderedProfiles.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIndex((idx) => (idx + 1) % orderedProfiles.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIndex((idx) => (idx - 1 + orderedProfiles.length) % orderedProfiles.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setFocusedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setFocusedIndex(orderedProfiles.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = orderedProfiles[focusedIndex];
      if (chosen) handleSelect(chosen.id);
    }
  };

  const renderOption = (profile: CareerProfile, flatIndex: number) => {
    const isSelected = profile.id === activeProfile.id;
    const isFocused = flatIndex === focusedIndex;
    const configured = isCareerProfileConfigured(profile);
    const metaLine = profile.cvFileName
      ? `CV: ${profile.cvFileName}`
      : configured
      ? `${profile.skills.length} skill${profile.skills.length === 1 ? '' : 's'} saved`
      : 'Template · No CV uploaded';

    return (
      <button
        key={profile.id}
        type="button"
        role="option"
        aria-selected={isSelected}
        className={`profile-option ${isSelected ? 'selected' : ''} ${isFocused ? 'focused' : ''}`}
        onMouseEnter={() => setFocusedIndex(flatIndex)}
        onClick={() => handleSelect(profile.id)}
      >
        <div className="profile-option-main">
          <span className="profile-option-label">{profile.label}</span>
          <span className="profile-option-meta">{metaLine}</span>
        </div>
        {isSelected && <Check size={16} className="profile-option-check" aria-hidden="true" />}
      </button>
    );
  };

  return (
    <div className="profile-context-bar" ref={containerRef}>
      <div className="profile-context-summary">
        <FileText size={15} className="profile-context-icon" aria-hidden="true" />
        {activeIsConfigured ? (
          <span>
            Matching with: <strong>{activeProfile.label}</strong>
            {activeProfile.cvFileName ? (
              <span className="profile-status-pill">CV uploaded</span>
            ) : (
              <span className="profile-status-pill">Profile active</span>
            )}
          </span>
        ) : (
          <span>
            <strong>No CV set yet</strong>
            <span className="profile-context-hint"> · Search works without a CV</span>
          </span>
        )}
      </div>

      <div className="profile-context-actions">
        <button
          ref={triggerRef}
          type="button"
          className="profile-trigger-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label="Change active career profile for CV matching"
          onClick={() => {
            setOpen((prev) => {
              if (!prev) {
                const activeIdx = orderedProfiles.findIndex((p) => p.id === activeProfile.id);
                setFocusedIndex(activeIdx >= 0 ? activeIdx : 0);
              }
              return !prev;
            });
          }}
        >
          <span>{activeIsConfigured ? 'Change profile' : 'Choose profile'}</span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            style={{
              transform: open ? 'rotate(180deg)' : 'none',
              transition: 'transform 160ms ease',
            }}
          />
        </button>

        {!activeIsConfigured && (
          <button
            type="button"
            className="btn-ghost"
            onClick={onOpenMyCv}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Upload CV</span>
          </button>
        )}
      </div>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          tabIndex={0}
          aria-label="Career profiles for matching"
          className="profile-popover"
          onKeyDown={handleListboxKeyDown}
        >
          <div className="profile-popover-intro">
            <strong>Career Profile for CV Matching</strong>
            <span>Does not change your job search filters or category.</span>
          </div>

          {configuredProfiles.length > 0 && (
            <div className="profile-group">
              <div className="profile-group-heading">Your Saved Profiles</div>
              {configuredProfiles.map((p, idx) => renderOption(p, idx))}
            </div>
          )}

          {templateProfiles.length > 0 && (
            <div className="profile-group">
              <div className="profile-group-heading">
                <Sparkles size={12} aria-hidden="true" />
                <span>Starter Templates (No CV Uploaded)</span>
              </div>
              {templateProfiles.map((p, idx) =>
                renderOption(p, configuredProfiles.length + idx)
              )}
            </div>
          )}

          <div className="profile-popover-footer">
            <button
              type="button"
              className="profile-manage-btn"
              onClick={() => {
                setOpen(false);
                onOpenMyCv();
              }}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Manage profiles &amp; upload CV in My CV</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
