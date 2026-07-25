import { useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { downloadCampaignJson, readCampaignFromFile, CampaignImportError } from '../../store/importExport';
import { createExampleCampaign } from '../../data/exampleCampaign';

export function Toolbar() {
  const campaign = useCampaignStore((s) => s.campaign);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);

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

  async function handleExportPdf() {
    setExporting(true);
    try {
      const { exportBookletPdf } = await import('../../pdf/exportPdf');
      const filename = `${(campaign.title || 'campaign').trim().replace(/[^a-z0-9\-_]+/gi, '_')}.pdf`;
      await exportBookletPdf(campaign.pageSize, filename);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to export PDF.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="sidebar-actions">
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
      <div className="btn-row">
        <button type="button" className="btn" onClick={handleExportPdf} disabled={exporting}>
          {exporting ? 'Exporting PDF…' : 'Export PDF'}
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <button type="button" className="btn" onClick={handleLoadExample}>
        Load Example Campaign
      </button>
      <span className="autosave-status">Changes are autosaved in this browser</span>
    </div>
  );
}
