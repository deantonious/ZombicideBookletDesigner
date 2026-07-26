import { useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { downloadCampaignJson, readCampaignFromFile, CampaignImportError } from '../../store/importExport';
import { createExampleCampaign } from '../../data/exampleCampaign';
import { waitForImages } from '../../pdf/waitForRender';
import { useTranslation } from '../../i18n/LocaleContext';

export function Toolbar() {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const resetCampaign = useCampaignStore((s) => s.resetCampaign);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);

  async function handleImportFile(file: File) {
    try {
      const imported = await readCampaignFromFile(file);
      if (!confirm(t('toolbar.confirmImport'))) return;
      loadCampaign(imported);
    } catch (err) {
      const message = err instanceof CampaignImportError ? err.message : t('toolbar.importFailed');
      alert(message);
    }
  }

  function handleLoadExample() {
    if (!confirm(t('toolbar.confirmLoadExample'))) return;
    loadCampaign(createExampleCampaign());
  }

  function handleReset() {
    if (!confirm(t('toolbar.confirmReset'))) return;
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
        {preparingPrint ? t('toolbar.preparingPrint') : t('toolbar.print')}
      </button>
      <div className="btn-row">
        <button type="button" className="btn" onClick={handleLoadExample}>
          {t('toolbar.loadExample')}
        </button>
        <button type="button" className="btn btn-danger" onClick={handleReset}>
          {t('toolbar.resetCampaign')}
        </button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => downloadCampaignJson(campaign)}>
          {t('toolbar.exportJson')}
        </button>
        <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
          {t('toolbar.importJson')}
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
