import { describe, expect, it } from "vitest";
import {
  isInsideSearchListboxSurface,
  isKeyboardDismissBlur,
  shouldDismissSearchListboxOnBlur,
  type SearchListboxSurface,
} from "../client/lib/search-listbox-dismiss";

function nodeWithContains(children: Node[] = []): Node {
  return {
    contains(node: Node) {
      return children.includes(node);
    },
  } as Node;
}

describe("search-listbox-dismiss", () => {
  it("treats null relatedTarget as keyboard dismiss", () => {
    expect(isKeyboardDismissBlur(null)).toBe(true);
  });

  it("detects nodes inside inputs or listbox", () => {
    const inner = {} as Node;
    const start = nodeWithContains([inner]);
    const surface: SearchListboxSurface = {
      inputs: [start as HTMLInputElement],
      listbox: null,
    };
    expect(isInsideSearchListboxSurface(inner, surface)).toBe(true);
    expect(isInsideSearchListboxSurface({} as Node, surface)).toBe(false);
  });

  it("keeps the list open on keyboard-dismiss blur", () => {
    const start = { id: "trip-start", contains: () => false } as HTMLInputElement;
    const surface: SearchListboxSurface = { inputs: [start], listbox: null };
    const event = { relatedTarget: null } as FocusEvent;
    expect(shouldDismissSearchListboxOnBlur(event, { surface, input: start })).toBe(false);
  });

  it("dismisses when tabbing to the other field", () => {
    const containsNone = () => false;
    const start = { id: "trip-start", contains: containsNone } as HTMLInputElement;
    const end = { id: "trip-end", contains: containsNone } as HTMLInputElement;
    const surface: SearchListboxSurface = { inputs: [start, end], listbox: null };
    const event = { relatedTarget: end } as FocusEvent;
    expect(shouldDismissSearchListboxOnBlur(event, { surface, input: start })).toBe(true);
  });

  it("dismisses when focus leaves the input and listbox", () => {
    const start = { id: "trip-start", contains: () => false } as HTMLInputElement;
    const outside = {} as Node;
    const surface: SearchListboxSurface = { inputs: [start], listbox: null };
    const event = { relatedTarget: outside } as FocusEvent;
    expect(shouldDismissSearchListboxOnBlur(event, { surface, input: start })).toBe(true);
  });

  it("stays open when focus is inside the listbox", () => {
    const start = { id: "trip-start", contains: () => false } as HTMLInputElement;
    const option = {} as Node;
    const listbox = nodeWithContains([option]) as HTMLElement;
    const surface: SearchListboxSurface = { inputs: [start], listbox };
    const event = { relatedTarget: option } as FocusEvent;
    expect(shouldDismissSearchListboxOnBlur(event, { surface, input: start })).toBe(false);
  });
});