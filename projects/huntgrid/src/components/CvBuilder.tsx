import { useState } from 'react';
import { Download } from 'lucide-react';
import { buildCvDocx } from '../services/cvDocx';
import type { CareerProfile } from '../types';
import { Sheet } from './ui/EditorialPrimitives';

export function CvBuilder({ profile }: { profile: CareerProfile }) {
  const [experience, setExperience] = useState('');
  const [education, setEducation] = useState('');
  const [building, setBuilding] = useState(false);

  const handleDownload = async () => {
    setBuilding(true);
    try {
      const bytes = await buildCvDocx(profile, experience, education);
      const url = URL.createObjectURL(
        new Blob([bytes.slice().buffer], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      );
      const a = document.createElement('a');
      a.href = url;
      const safeSlug = (profile.fullName || profile.label || 'cv')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.download = `${safeSlug || 'huntgrid'}-cv.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div style={{ marginTop: '14px' }}>
      <Sheet ariaLabel="Download a simple Word CV">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <div>
            <h3 className="serif-heading" style={{ fontSize: '19px', marginBottom: '4px' }}>
              Build &amp; Download a Simple Word CV
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--ink-secondary)', margin: 0 }}>
              Creates a clean single-column Word (.docx) CV using your saved profile details and skills.
              Download before leaving this page — text typed below is not saved automatically.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={building}
            onClick={() => void handleDownload()}
          >
            <Download size={14} aria-hidden="true" />
            <span>{building ? 'Creating Word CV...' : 'Download Word CV'}</span>
          </button>
        </div>

        <div className="grid-2">
          <div>
            <label htmlFor="cv-builder-experience" className="field-label">
              Work Experience (Optional)
            </label>
            <textarea
              id="cv-builder-experience"
              rows={5}
              className="textarea-control"
              placeholder="e.g. Cashier & Stock Clerk — Shoprite (2024–2025)&#10;Handled till operations, customer queries, and weekly stock counts."
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="cv-builder-education" className="field-label">
              Education &amp; Certificates (Optional)
            </label>
            <textarea
              id="cv-builder-education"
              rows={5}
              className="textarea-control"
              placeholder={
                profile.qualification ||
                'e.g. National Senior Certificate (Matric) — 2024'
              }
              value={education}
              onChange={(e) => setEducation(e.target.value)}
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
}
