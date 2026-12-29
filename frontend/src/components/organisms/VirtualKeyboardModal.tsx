import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './VirtualKeyboardModal.css';

export interface VirtualKeyboardOptions {
  mode: 'numpad' | 'qwerty';
  label: string;
  value: string;
  placeholder?: string;
  allowDecimal?: boolean;
  maxLength?: number;
  onChange: (next: string) => void;
  onEnter?: (finalValue: string) => void;
}

interface VirtualKeyboardContextValue {
  openKeyboard: (opts: VirtualKeyboardOptions) => void;
  closeKeyboard: () => void;
}

const VirtualKeyboardContext = createContext<VirtualKeyboardContextValue>({
  openKeyboard: () => {},
  closeKeyboard: () => {},
});

export const useVirtualKeyboard = () => useContext(VirtualKeyboardContext);

const QWERTY_NUMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const QWERTY_ROW1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const QWERTY_ROW2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ñ'];
const QWERTY_ROW3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

const NUMPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

export const VirtualKeyboardProvider = ({ children }: { children: ReactNode }) => {
  const [opts, setOpts] = useState<VirtualKeyboardOptions | null>(null);
  const [draft, setDraft] = useState<string>('');
  const [caps, setCaps] = useState<boolean>(true);
  const [replacedInitial, setReplacedInitial] = useState<boolean>(false);

  const optsRef = useRef<VirtualKeyboardOptions | null>(null);
  const draftRef = useRef<string>('');
  optsRef.current = opts;
  draftRef.current = draft;

  const openKeyboard = useCallback((nextOpts: VirtualKeyboardOptions) => {
    setOpts(nextOpts);
    setDraft(nextOpts.value ?? '');
    setCaps((nextOpts.value ?? '').length === 0);
    setReplacedInitial(false);
  }, []);

  const closeKeyboard = useCallback(() => {
    // Cerrar con la tacha (o fondo) conserva lo escrito sin borrarlo
    setOpts(null);
  }, []);

  const applyNext = useCallback((nextVal: string) => {
    const currentOpts = optsRef.current;
    if (!currentOpts) return;
    const bounded =
      currentOpts.maxLength && nextVal.length > currentOpts.maxLength
        ? nextVal.slice(0, currentOpts.maxLength)
        : nextVal;
    setDraft(bounded);
    currentOpts.onChange(bounded);
  }, []);

  const handleKey = useCallback(
    (char: string) => {
      const currentOpts = optsRef.current;
      if (!currentOpts) return;

      if (currentOpts.mode === 'numpad') {
        let base = draftRef.current;
        if (!replacedInitial && (base === '0' || base === '')) {
          base = '';
        }
        if (char === '.') {
          if (!currentOpts.allowDecimal) return;
          if (base.includes('.')) return;
          applyNext((base === '' ? '0' : base) + '.');
        } else {
          applyNext(base + char);
        }
        setReplacedInitial(true);
        return;
      }

      const out = caps ? char.toUpperCase() : char;
      const next = draftRef.current + out;
      applyNext(next);
      // Después de escribir la primera letra de una palabra, baja a minúsculas automáticamente
      if (caps && /[a-zñ]/i.test(char)) {
        setCaps(false);
      }
      if (char === ' ') {
        setCaps(true);
      }
    },
    [applyNext, caps, replacedInitial]
  );

  const handleBackspace = useCallback(() => {
    const cur = draftRef.current;
    if (!cur) return;
    const next = cur.slice(0, -1);
    applyNext(next);
    if (next.length === 0) setCaps(true);
    setReplacedInitial(true);
  }, [applyNext]);

  const handleClear = useCallback(() => {
    applyNext('');
    setCaps(true);
    setReplacedInitial(true);
  }, [applyNext]);

  const handleEnter = useCallback(() => {
    const currentOpts = optsRef.current;
    const val = draftRef.current;
    setOpts(null);
    currentOpts?.onEnter?.(val);
  }, []);

  // Soporte de teclado físico si se usa en computadora
  useEffect(() => {
    if (!opts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeKeyboard();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleEnter();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) {
        if (opts.mode === 'numpad') {
          if (/^[0-9]$/.test(e.key) || (e.key === '.' && opts.allowDecimal)) {
            e.preventDefault();
            handleKey(e.key);
          }
        } else {
          e.preventDefault();
          applyNext(draftRef.current + e.key);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [opts, closeKeyboard, handleEnter, handleBackspace, handleKey, applyNext]);

  return (
    <VirtualKeyboardContext.Provider value={{ openKeyboard, closeKeyboard }}>
      {children}
      {opts &&
        createPortal(
          <div className="vk-backdrop" onClick={closeKeyboard}>
            <div
              className={`vk-modal ${opts.mode === 'qwerty' ? 'vk-qwerty' : 'vk-numpad'}`}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="vk-head">
                <span className="vk-label">{opts.label}</span>
                <button
                  type="button"
                  className="vk-close-btn"
                  onClick={closeKeyboard}
                  aria-label="Cerrar teclado"
                  title="Cerrar (conserva lo escrito)"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </header>

              <div className="vk-display-row">
                <div className={`vk-display ${!draft ? 'is-empty' : ''}`}>
                  {draft || opts.placeholder || '—'}
                </div>
                {draft && (
                  <button
                    type="button"
                    className="vk-clear-btn"
                    onClick={handleClear}
                    title="Borrar todo"
                  >
                    Limpiar
                  </button>
                )}
              </div>

              {opts.mode === 'numpad' ? (
                <div className="vk-numpad-grid">
                  {NUMPAD_ROWS.flat().map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="vk-key"
                      onClick={() => handleKey(n)}
                    >
                      {n}
                    </button>
                  ))}
                  {opts.allowDecimal ? (
                    <button type="button" className="vk-key" onClick={() => handleKey('.')}>
                      .
                    </button>
                  ) : (
                    <button type="button" className="vk-key vk-key-muted" onClick={handleClear}>
                      C
                    </button>
                  )}
                  <button type="button" className="vk-key" onClick={() => handleKey('0')}>
                    0
                  </button>
                  <button
                    type="button"
                    className="vk-key vk-key-muted"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      backspace
                    </span>
                  </button>
                  <button
                    type="button"
                    className="vk-key vk-key-enter vk-span-3"
                    onClick={handleEnter}
                  >
                    <span>Enter</span>
                    <span className="material-symbols-outlined" aria-hidden="true">
                      keyboard_return
                    </span>
                  </button>
                </div>
              ) : (
                <div className="vk-qwerty-rows">
                  <div className="vk-row">
                    {QWERTY_NUMS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="vk-key vk-key-num"
                        onClick={() => handleKey(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="vk-row">
                    {QWERTY_ROW1.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        className="vk-key"
                        onClick={() => handleKey(ch)}
                      >
                        {caps ? ch.toUpperCase() : ch}
                      </button>
                    ))}
                  </div>
                  <div className="vk-row">
                    {QWERTY_ROW2.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        className="vk-key"
                        onClick={() => handleKey(ch)}
                      >
                        {caps ? ch.toUpperCase() : ch}
                      </button>
                    ))}
                  </div>
                  <div className="vk-row">
                    <button
                      type="button"
                      className={`vk-key vk-key-wide ${caps ? 'vk-key-active' : 'vk-key-muted'}`}
                      onClick={() => setCaps((prev) => !prev)}
                      aria-label="Mayúsculas"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        shift
                      </span>
                    </button>
                    {QWERTY_ROW3.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        className="vk-key"
                        onClick={() => handleKey(ch)}
                      >
                        {caps ? ch.toUpperCase() : ch}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="vk-key vk-key-wide vk-key-muted"
                      onClick={handleBackspace}
                      aria-label="Borrar"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        backspace
                      </span>
                    </button>
                  </div>
                  <div className="vk-row vk-row-bottom">
                    <button
                      type="button"
                      className="vk-key vk-key-muted"
                      style={{ flex: '0 0 46px' }}
                      onClick={() => handleKey(',')}
                    >
                      ,
                    </button>
                    <button
                      type="button"
                      className="vk-key vk-key-space"
                      onClick={() => handleKey(' ')}
                    >
                      Espacio
                    </button>
                    <button
                      type="button"
                      className="vk-key vk-key-muted"
                      style={{ flex: '0 0 46px' }}
                      onClick={() => handleKey('.')}
                    >
                      .
                    </button>
                    <button
                      type="button"
                      className="vk-key vk-key-enter vk-key-enter-qwerty"
                      onClick={handleEnter}
                    >
                      <span>Enter</span>
                      <span className="material-symbols-outlined" aria-hidden="true">
                        keyboard_return
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </VirtualKeyboardContext.Provider>
  );
};
