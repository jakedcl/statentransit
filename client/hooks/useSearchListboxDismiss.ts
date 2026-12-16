import { useCallback, useEffect, useRef } from "preact/hooks";
import {
  isInsideSearchListboxSurface,
  shouldDismissSearchListboxOnBlur,
  type SearchListboxSurface,
} from "../lib/search-listbox-dismiss";

type Options = {
  inputIds: string[];
  listboxId: string;
};

function resolveSurface(root: HTMLElement | null, options: Options): SearchListboxSurface | null {
  if (!root) return null;
  const inputs = options.inputIds
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLInputElement => el instanceof HTMLInputElement);
  const listbox = document.getElementById(options.listboxId);
  return { inputs, listbox };
}

/** Close suggestion lists on intentional dismiss only — not on mobile keyboard blur. */
export function useSearchListboxDismiss(onDismiss: () => void, options: Options) {
  const surfaceRootRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const getSurface = useCallback(
    () => resolveSurface(surfaceRootRef.current, optionsRef.current),
    [],
  );

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const surface = getSurface();
      if (!surface || isInsideSearchListboxSurface(target, surface)) return;
      onDismiss();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [onDismiss, getSurface]);

  const onInputBlur = useCallback(
    (inputId: string) => (event: FocusEvent) => {
      const input = document.getElementById(inputId);
      const surface = getSurface();
      if (!(input instanceof HTMLInputElement) || !surface) return;
      if (shouldDismissSearchListboxOnBlur(event, { surface, input })) onDismiss();
    },
    [onDismiss, getSurface],
  );

  return { surfaceRootRef, onInputBlur };
}