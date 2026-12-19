import {useRef} from 'react';
import {Keyboard, X} from 'lucide-react';
import {useDialogFocus} from '../../hooks/useDialogFocus';

const shortcuts = [
  ['Fill next word hint', 'Tab + Tab'],
  ['Replay current sentence', 'Alt+R'],
  ['Check dictation', 'Enter / Ctrl+Enter'],
  ['New line in dictation', 'Shift+Enter'],
  ['Reveal next letter', 'Alt+H'],
  ['Previous / Next sentence', 'Alt+Left / Right'],
];

export function DictationShortcuts({onClose}: {onClose: () => void}) {
  const helpDialog = useRef<HTMLDivElement>(null);
  useDialogFocus(helpDialog, true, onClose);
  return (
    <div
      role="dialog"
      aria-modal="true"
      ref={helpDialog}
      aria-labelledby="shortcut-help-title"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div className="bg-surface border border-border rounded-panel p-6 max-w-sm w-full shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-border/80 pb-3 text-white">
          <div className="flex items-center space-x-2">
            <Keyboard className="w-5 h-5" />
            <h3 id="shortcut-help-title" className="text-sm font-bold text-white">
              Keyboard Shortcuts
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-secondary hover:text-white transition p-1"
            aria-label="Close shortcuts modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          {shortcuts.map(([action, keys]) => (
            <div key={keys} className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
              <span className="text-text-secondary">{action}</span>
              <kbd className="px-2 py-0.5 rounded bg-surface-raised border border-border font-mono text-accent">{keys}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
