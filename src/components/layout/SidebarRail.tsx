import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { REPO_URL } from '../../data/appLinks';
import { useTranslation } from '../../i18n/LocaleContext';
import {
  ArtworkIcon,
  CampaignIcon,
  CampaignLibraryIcon,
  CardStudioIcon,
  GeneratorIcon,
  GitHubIcon,
  MissionsIcon,
  PrintIcon,
} from './RailIcons';
import type { SidebarPanelId } from './sidebarPanels';

const HOVER_DELAY_MS = 250;

const PANEL_ITEMS: Array<{ id: SidebarPanelId; labelKey: string; icon: () => React.JSX.Element }> = [
  { id: 'campaigns', labelKey: 'rail.campaignLibrary', icon: CampaignLibraryIcon },
  { id: 'campaign', labelKey: 'rail.campaign', icon: CampaignIcon },
  { id: 'missions', labelKey: 'rail.missions', icon: MissionsIcon },
  { id: 'artwork', labelKey: 'rail.artwork', icon: ArtworkIcon },
  { id: 'cards', labelKey: 'rail.cards', icon: CardStudioIcon },
];

interface TooltipState {
  key: string;
  label: string;
  hint?: string;
  left: number;
  top: number;
}

function RailTooltip({ id, tip }: { id: string; tip: TooltipState }) {
  return createPortal(
    <div
      id={id}
      role="tooltip"
      className="rail-tooltip no-print"
      style={{ left: tip.left, top: tip.top }}
    >
      <span className="rail-tooltip-label">{tip.label}</span>
      {tip.hint && <span className="rail-tooltip-hint">{tip.hint}</span>}
    </div>,
    document.body,
  );
}

export function SidebarRail({
  panel,
  collapsed,
  onSelectPanel,
  onOpenGenerator,
  onPrint,
  preparingPrint,
  hidePrint = false,
}: {
  panel: SidebarPanelId;
  collapsed: boolean;
  onSelectPanel: (id: SidebarPanelId) => void;
  onOpenGenerator: () => void;
  onPrint: () => void;
  preparingPrint: boolean;
  hidePrint?: boolean;
}) {
  const { t } = useTranslation();
  const tooltipId = useId();
  const [tip, setTip] = useState<TooltipState | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const railWarmRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const hideTip = useCallback(
    (resetWarm = false) => {
      clearTimer();
      setTip(null);
      if (resetWarm) railWarmRef.current = false;
    },
    [clearTimer],
  );

  const showTip = useCallback(
    (key: string, label: string, hint: string | undefined, el: HTMLElement, immediate: boolean) => {
      clearTimer();
      const apply = () => {
        if (!el.isConnected) return;
        const rect = el.getBoundingClientRect();
        railWarmRef.current = true;
        setTip({
          key,
          label,
          hint,
          left: rect.right + 8,
          top: rect.top + rect.height / 2,
        });
      };
      if (immediate || railWarmRef.current) {
        apply();
      } else {
        hoverTimerRef.current = setTimeout(() => {
          hoverTimerRef.current = null;
          apply();
        }, HOVER_DELAY_MS);
      }
    },
    [clearTimer],
  );

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!tip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideTip(true);
    };
    const onDismiss = () => hideTip(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('blur', onDismiss);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('blur', onDismiss);
    };
  }, [tip, hideTip]);

  function tipHandlers(key: string, label: string, hint?: string) {
    return {
      'aria-describedby': tip?.key === key ? tooltipId : undefined,
      onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType === 'touch') return;
        showTip(key, label, hint, e.currentTarget, false);
      },
      onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType === 'touch') return;
        hideTip(false);
      },
      onFocus: (e: React.FocusEvent<HTMLElement>) => {
        let visible = true;
        try {
          visible = e.currentTarget.matches(':focus-visible');
        } catch {
          // ignore selector errors in non-browser environments
        }
        if (visible) showTip(key, label, hint, e.currentTarget, true);
      },
      onBlur: () => hideTip(true),
    };
  }

  return (
    <nav
      className="sidebar-rail no-print"
      aria-label={t('rail.label')}
      onPointerLeave={() => hideTip(true)}
    >
      {PANEL_ITEMS.map(({ id, labelKey, icon: Icon }) => {
        const isActive = panel === id && !collapsed;
        const label = t(labelKey);
        const hint = hidePrint
          ? undefined
          : collapsed
            ? t('rail.clickToShow')
            : panel === id
              ? t('rail.clickToHide')
              : undefined;
        return (
          <button
            key={id}
            type="button"
            className="rail-btn"
            aria-pressed={isActive}
            aria-controls={`sidebar-panel-${id}`}
            aria-label={label}
            {...tipHandlers(`panel-${id}`, label, hint)}
            onClick={() => {
              hideTip(true);
              onSelectPanel(id);
            }}
          >
            <Icon />
          </button>
        );
      })}

      <div className="rail-divider" role="separator" aria-hidden="true" />

      <button
        type="button"
        className="rail-btn"
        aria-label={t('rail.generator')}
        {...tipHandlers('action-generator', t('generator.button'))}
        onClick={() => {
          hideTip(true);
          onOpenGenerator();
        }}
      >
        <GeneratorIcon />
      </button>
      {!hidePrint && (
        <button
          type="button"
          className="rail-btn"
          aria-label={t('rail.print')}
          disabled={preparingPrint}
          aria-busy={preparingPrint}
          {...tipHandlers(
            'action-print',
            preparingPrint ? t('toolbar.preparingPrint') : t('toolbar.print'),
          )}
          onClick={() => {
            hideTip(true);
            onPrint();
          }}
        >
          <PrintIcon />
        </button>
      )}

      <a
        className="rail-btn rail-repo-link"
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('rail.repo')}
        {...tipHandlers('repo', t('rail.repo'))}
        onClick={() => hideTip(true)}
      >
        <GitHubIcon />
      </a>

      {tip && <RailTooltip id={tooltipId} tip={tip} />}
    </nav>
  );
}
