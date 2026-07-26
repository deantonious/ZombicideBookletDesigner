import { useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { downloadCampaignJson, readCampaignFromFile, CampaignImportError } from '../../store/importExport';
import { createExampleCampaign } from '../../data/exampleCampaign';
import { waitForImages } from '../../pdf/waitForRender';

export function Toolbar() {
  const campaign = useCampaignStore((s) => s.campaign);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const resetCampaign = useCampaignStore((s) => s.resetCampaign);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);

  async function handleImportFile(file: File) {
    try {
      const imported = await readCampaignFromFile(file);
      if (!confirm('Importing will replace the currently loaded campaign. Continue?')) return;
      loadCampaign(imported);
    } catch (err) {
      const message = err instanceof CampaignImportError ? err.message : 'Failed to import campaign file.';
      alert(message);
    }
  }

  function handleLoadExample() {
    if (!confirm('Loading the example campaign will replace the currently loaded campaign. Continue?')) return;
    loadCampaign(createExampleCampaign());
  }

  function handleReset() {
    if (!confirm('This will remove everything and reset the campaign to a blank default. Continue?')) return;
    resetCampaign();
  }

  // window.print() captures whatever is currently painted - without this
  // wait, a just-uploaded (or still-decoding) cover illustration can print
  // as blank even though it displays fine on-screen a moment later.
  async function handlePrint() {
    setPreparingPrint(true);
    try {
      const bookletEl = document.querySelector('.booklet-pages');
      if (bookletEl) {
        await Promise.all([document.fonts.ready, waitForImages(bookletEl)]);
      }
      window.print();
    } finally {
      setPreparingPrint(false);
    }
  }

  return (
    <div className="sidebar-actions">
      <button type="button" className="btn" onClick={handlePrint} disabled={preparingPrint}>
        {preparingPrint ? 'Preparing…' : 'Print'}
      </button>
      <div className="btn-row">
        <button type="button" className="btn" onClick={handleLoadExample}>
          Load Example
        </button>
        <button type="button" className="btn btn-danger" onClick={handleReset}>
          Reset Campaign
        </button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => downloadCampaignJson(campaign)}>
          Export JSON
        </button>
        <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
          Import JSON
        </button>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportFile(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
