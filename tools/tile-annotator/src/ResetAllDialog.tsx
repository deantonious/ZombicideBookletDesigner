import { useEffect, useState } from 'react';
import { deleteAllReviews, fetchReviews, type ReviewKind } from './api';

export interface ResetAllResult {
  /** Review files removed from the repo. */
  disk: number;
  clearedPrefs: boolean;
}

/**
 * "Reset all to defaults": a danger dialog that says exactly what goes (review files on disk + local unsaved work) and asks
 * for the word RESET before it deletes anything. The disk delete happens here; the parent clears its store in `onDone`.
 */
export function ResetAllDialog({ kind, noun, folder, localCount, onDone, onClose }: {
  kind: ReviewKind;
  /** `faces` / `missions`. */
  noun: string;
  folder: string;
  /** Items with local work (edited, comments, saved marker) in this browser. */
  localCount: number;
  onDone(r: ResetAllResult): void;
  onClose(): void;
}) {
  const [disk, setDisk] = useState<number | null | 'n/a'>(null);
  const [typed, setTyped] = useState('');
  const [prefs, setPrefs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetchReviews<unknown>(kind).then((r) => setDisk(Object.keys(r).length)).catch(() => setDisk('n/a'));
  }, [kind]);

  const ok = typed.trim().toUpperCase() === 'RESET' && disk !== null && !busy;
  const go = async () => {
    setBusy(true);
    try {
      const n = disk === 'n/a' ? 0 : await deleteAllReviews(kind);
      onDone({ disk: n, clearedPrefs: prefs });
    } catch (e) {
      setErr(String(e));
      setBusy(false);
    }
  };

  return (
    <div className="help" onClick={onClose}>
      <div className="dialog" role="dialog" aria-label="Reset all to defaults" onClick={(e) => e.stopPropagation()}>
        <h3 className="danger-text">Reset all {noun} to defaults</h3>
        <p>This permanently deletes:</p>
        <ul>
          <li>
            <b>{disk === null ? '...' : disk === 'n/a' ? 'an unknown number of' : disk}</b> saved review file(s) in <code>{folder}</code>
            {disk === 'n/a' ? ' (review API not available: nothing on disk will be touched)' : ''}
            {' '}(only the <code>*.json</code> files; <code>.gitkeep</code> stays)
          </li>
          <li>
            the local work of <b>{localCount}</b> {noun} in this browser (autosave: edits, comments, accepted items, undo history)
          </li>
        </ul>
        <p>Every {noun === 'faces' ? 'face' : 'mission'} then shows the agent&apos;s proposal again. This cannot be undone.</p>
        <label className="chk"><input type="checkbox" checked={prefs} onChange={() => setPrefs(!prefs)} />also forget my UI preferences (overview filters)</label>
        <label className="lbl">Type <b>RESET</b> to confirm</label>
        <input
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && ok) void go();
            if (e.key === 'Escape') onClose();
          }}
          placeholder="RESET"
        />
        {err && <p className="danger-text">{err}</p>}
        <div className="row">
          <button onClick={onClose}>Cancel</button>
          <button className="danger" disabled={!ok} onClick={() => void go()}>{busy ? 'Deleting...' : 'Delete everything and reset'}</button>
        </div>
      </div>
    </div>
  );
}
