import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setApiHandlers } from '../api/client.js';

const FlashContext = createContext(null);

/** App-wide one-line messages (e.g. 「權限不足」, 「指派成功」). */
export function FlashProvider({ children }) {
  const [flash, setFlash] = useState(null);

  const show = useCallback((message, type = 'error') => {
    setFlash({ message, type, key: Date.now() });
  }, []);

  useEffect(() => {
    setApiHandlers({ onForbidden: (message) => show(message || '權限不足') });
  }, [show]);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(timer);
  }, [flash]);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <FlashContext.Provider value={value}>
      {flash && (
        <div key={flash.key} className={`flash flash-${flash.type}`} role={flash.type === 'error' ? 'alert' : 'status'}>
          {flash.message}
          <button type="button" className="flash-close" aria-label="關閉訊息" onClick={() => setFlash(null)}>
            ×
          </button>
        </div>
      )}
      {children}
    </FlashContext.Provider>
  );
}

export function useFlash() {
  return useContext(FlashContext);
}
