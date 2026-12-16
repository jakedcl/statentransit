export type SearchListboxSurface = {
  inputs: HTMLInputElement[];
  listbox: HTMLElement | null;
};

export function isInsideSearchListboxSurface(
  node: Node,
  surface: SearchListboxSurface,
): boolean {
  for (const input of surface.inputs) {
    if (input === node || input.contains(node)) return true;
  }
  const { listbox } = surface;
  if (listbox && (listbox === node || listbox.contains(node))) return true;
  return false;
}

/** iOS/Android often blur with no focus target when the keyboard is dismissed. */
export function isKeyboardDismissBlur(related: EventTarget | null): boolean {
  if (related === null) return true;
  return typeof document !== "undefined" && related === document.body;
}

export function shouldDismissSearchListboxOnBlur(
  event: FocusEvent,
  { surface, input }: { surface: SearchListboxSurface; input: HTMLInputElement },
): boolean {
  const related = event.relatedTarget;
  if (isKeyboardDismissBlur(related)) return false;
  if (related === null) return false;

  if (related !== input && surface.inputs.includes(related as HTMLInputElement)) {
    return true;
  }

  if (isInsideSearchListboxSurface(related as Node, surface)) return false;

  return true;
}