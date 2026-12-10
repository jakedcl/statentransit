import type { ComponentChildren } from "preact";
import { createContext } from "preact";
import { useContext, useEffect, useMemo, useState } from "preact/hooks";

type ToolsCtx = {
  tools: ComponentChildren | null;
  setTools: (node: ComponentChildren | null) => void;
};

const SheetHeaderToolsContext = createContext<ToolsCtx | null>(null);

export function SheetHeaderToolsProvider({ children }: { children: ComponentChildren }) {
  const [tools, setTools] = useState<ComponentChildren | null>(null);
  const api = useMemo(() => ({ tools, setTools }), [tools]);
  return (
    <SheetHeaderToolsContext.Provider value={api}>{children}</SheetHeaderToolsContext.Provider>
  );
}

/** Renders inside the sheet header row (next to back / home). Cleared on unmount. */
export function useSheetHeaderTools(tools: ComponentChildren | null): void {
  const ctx = useContext(SheetHeaderToolsContext);
  if (!ctx) throw new Error("useSheetHeaderTools requires SheetHeaderToolsProvider");
  useEffect(() => {
    ctx.setTools(tools);
    return () => ctx.setTools(null);
  }, [tools, ctx]);
}

export function SheetHeaderToolsSlot() {
  const ctx = useContext(SheetHeaderToolsContext);
  if (!ctx?.tools) return null;
  return <div class="sheet__header-tools">{ctx.tools}</div>;
}