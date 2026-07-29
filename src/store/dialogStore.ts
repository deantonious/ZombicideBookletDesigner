import { create } from 'zustand';

// Standalone from campaignStore.ts on purpose, same precedent as
// appSettingsStore.ts: this holds a single piece of transient, campaign-
// agnostic UI state (the one pending confirm/alert dialog, if any) that has
// nothing to do with "which campaign is loaded" and must never be touched
// by loadCampaign/resetCampaign.
//
// Exists specifically to replace window.confirm/window.alert, which can't
// be used from Toolbar.tsx/MissionList.tsx's call sites: per CLAUDE.md's
// Modals section, a modal overlay must render as a sibling of .app-shell
// (that placement is what actually blocks clicks to the sidebar behind it),
// but both call sites live *inside* .app-sidebar - the dialog can't be
// rendered where it's triggered, so it has to be driven through global
// store state that a component mounted elsewhere (ConfirmModal, alongside
// AppShell's other modals) reads and renders.
//
// confirm()/alert() are exposed as imperative promises (called via
// useDialogStore.getState(), not as hooks) so ordinary event handlers can
// `await` them inline exactly like window.confirm/window.alert did - no
// prop drilling of an "open dialog" callback down through Toolbar/
// MissionList. This is also why they're Promises and not fire-and-forget:
// Toolbar's handleImportFile already `await`s readCampaignFromFile(file)
// *before* confirming, and only calls loadCampaign() after the user
// accepts - the replacement has to preserve that same await-then-await
// ordering, which a synchronous "open a modal" call can't express.
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

export interface AlertOptions {
  title: string;
  message: string;
}

type PendingDialog =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (result: boolean) => void }
  | { kind: 'alert'; options: AlertOptions; resolve: (result: void) => void };

interface DialogState {
  pending: PendingDialog | null;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: AlertOptions) => Promise<void>;
  respondConfirm: (result: boolean) => void;
  respondAlert: () => void;
}

// Opening a second dialog while one is still pending resolves the stale one
// as cancelled (false / void) rather than leaking its promise forever - only
// one dialog can ever be on screen at a time (ConfirmModal renders at most
// one), so a caller whose promise never settles would hang indefinitely.
function cancelPending(pending: PendingDialog | null) {
  if (!pending) return;
  if (pending.kind === 'confirm') pending.resolve(false);
  else pending.resolve();
}

export const useDialogStore = create<DialogState>()((set, get) => ({
  pending: null,
  confirm: (options) =>
    new Promise<boolean>((resolve) => {
      cancelPending(get().pending);
      set({ pending: { kind: 'confirm', options, resolve } });
    }),
  alert: (options) =>
    new Promise<void>((resolve) => {
      cancelPending(get().pending);
      set({ pending: { kind: 'alert', options, resolve } });
    }),
  respondConfirm: (result) => {
    const { pending } = get();
    if (pending?.kind === 'confirm') pending.resolve(result);
    set({ pending: null });
  },
  respondAlert: () => {
    const { pending } = get();
    if (pending?.kind === 'alert') pending.resolve();
    set({ pending: null });
  },
}));
