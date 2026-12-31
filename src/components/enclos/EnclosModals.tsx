import React, { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useI18n } from '../../i18n';

export const EnclosNotifModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { inIframe, notifPerm } = useEnclosTimers();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, panelRef, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-lg border border-white/15 bg-[#13151a] p-5 shadow-2xl space-y-3 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-amber-400" />
            <h3 id="notif-modal-title" className="text-sm font-bold text-zinc-100">
              {isEn ? 'Notification status' : 'Statut des notifications'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Fermer'}
            className="rounded-md border border-white/10 bg-[#1a1d24] p-1 text-zinc-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {inIframe ? (
          <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
            <p className="font-semibold text-zinc-100">
              {isEn
                ? 'Why are system notifications blocked here?'
                : 'Pourquoi les notifications système sont bloquées ici ?'}
            </p>
            <p>
              {isEn ? (
                <>
                  This page runs inside an embedded frame (iframe). For security reasons, the browser blocks the <code className="font-mono">Notification</code> API here.
                </>
              ) : (
                <>
                  Cette page tourne dans un cadre intégré (iframe). Par sécurité, le navigateur y bloque l&apos;API <code className="font-mono">Notification</code>.
                </>
              )}
            </p>
            <p className="rounded border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-emerald-200">
              {isEn
                ? 'The Web Audio alarm sound, in-page visual alert, and blinking tab title remain fully active even while Alt-Tabbed.'
                : "L'alarme sonore Web Audio, l'alerte visuelle dans la page et le clignotement du titre d'onglet restent pleinement actifs même en Alt-Tab."}
            </p>
          </div>
        ) : (
          <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
            <p>
              {isEn ? 'Current status: ' : 'Statut actuel : '}
              <strong className="font-mono text-zinc-100">{notifPerm}</strong>
            </p>
            <p>
              {isEn
                ? 'If blocked, allow notifications in your browser site settings and reload the page. The Web Audio alarm stays active after your first interaction.'
                : "Si elles sont bloquées, autorisez les notifications dans les paramètres du site de votre navigateur puis rechargez la page. L'alarme sonore Web Audio reste active dès la première interaction."}
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
          >
            {isEn ? 'Got it' : 'Compris'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const EnclosRenameModal: React.FC<{
  enclosIdx: number | null;
  onClose: () => void;
}> = ({ enclosIdx, onClose }) => {
  const { state, renameEnclos } = useEnclosTimers();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [val, setVal] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (enclosIdx !== null) {
      setVal(state.enclos[enclosIdx]?.name ?? '');
    }
  }, [enclosIdx, state.enclos]);

  useDialogFocus(enclosIdx !== null, formRef, onClose);

  if (enclosIdx === null) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    renameEnclos(enclosIdx, val);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        ref={formRef}
        tabIndex={-1}
        onSubmit={submit}
        className="w-full max-w-sm rounded-lg border border-white/15 bg-[#13151a] p-4 shadow-2xl space-y-3 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="rename-modal-title" className="text-sm font-bold text-zinc-100">
            {isEn ? `Rename paddock ${enclosIdx + 1}` : `Renommer l'enclos ${enclosIdx + 1}`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Fermer'}
            className="rounded border border-white/10 bg-[#1a1d24] p-1 text-zinc-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div>
          <label htmlFor="rename-enclos-input" className="sr-only">
            {isEn ? 'New paddock name' : "Nouveau nom de l'enclos"}
          </label>
          <input
            id="rename-enclos-input"
            type="text"
            maxLength={32}
            autoFocus
            value={val}
            onChange={(e) => setVal(e.target.value)}
            placeholder={isEn ? 'Paddock name...' : "Nom de l'enclos..."}
            className="w-full rounded-md border border-white/15 bg-[#0c0d10] px-3 py-2 text-sm font-semibold text-zinc-100 focus:border-amber-400 focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            {isEn ? 'Cancel' : 'Annuler'}
          </button>
          <button
            type="submit"
            className="rounded-md bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
          >
            {isEn ? 'Save' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
};
