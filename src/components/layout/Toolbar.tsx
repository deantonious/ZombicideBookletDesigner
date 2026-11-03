import { useRef, useState } from 'react';
import { CollapsibleSection } from './CollapsibleSection';
import { useCampaignStore } from '../../store/campaignStore';
import { downloadCampaignJson, readCampaignFromFile, CampaignImportError } from '../../store/importExport';
import { createExampleCampaign } from '../../data/exampleCampaign';
import { waitForImages } from '../../pdf/waitForRender';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

export function Toolbar({ onOpenGenerator, onOpenLibrary }: { onOpenGenerator: () => void; onOpenLibrary: () => void }) {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const resetCampaign = useCampaignStore((s) => s.resetCampaign);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);

  async function handleImportFile(file: File) {
    try {
      // readCampaignFromFile is awaited *before* confirming, same ordering
      // window.confirm had - the file is parsed/validated first so a bad
      // file fails fast with the error alert below, without ever bothering
      // the user with a confirm dialog for a file that wouldn't import
      // anyway. dialogStore.confirm() is awaitable for exactly this reason.
      const imported = await readCampaignFromFile(file);
      const confirmed = await useDialogStore.getState().confirm({
        title: t('toolbar.confirmImportTitle'),
        message: t('toolbar.confirmImport'),
        confirmLabel: t('common.confirm'),
      });
      if (!confirmed) return;
      loadCampaign(imported);
    } catch (err) {
      const message = err instanceof CampaignImportError ? err.message : t('toolbar.importFailed');
      await useDialogStore.getState().alert({ title: t('toolbar.importFailedTitle'), message });
    }
  }

  async function handleLoadExample() {
    const confirmed = await useDialogStore.getState().confirm({
      title: t('toolbar.confirmLoadExampleTitle'),
      message: t('toolbar.confirmLoadExample'),
      confirmLabel: t('common.confirm'),
    });
    if (!confirmed) return;
    loadCampaign(createExampleCampaign());
  }

  async function handleReset() {
    const confirmed = await useDialogStore.getState().confirm({
      title: t('toolbar.confirmResetTitle'),
      message: t('toolbar.confirmReset'),
      confirmLabel: t('common.reset'),
      danger: true,
    });
    if (!confirmed) return;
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
    <CollapsibleSection id="actions" title={t('sidebar.actionsTitle')}>
    <div className="sidebar-actions">
      <button type="button" className="btn" onClick={onOpenGenerator}>
        {t('generator.button')}
      </button>
      <button type="button" className="btn" onClick={onOpenLibrary}>
        {t('library.button')}
      </button>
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
    </CollapsibleSection>
  );
}
