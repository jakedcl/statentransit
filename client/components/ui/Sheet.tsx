import type { ComponentChildren } from "preact";
import { IconChevronUp } from "./Icons";

export function Sheet({
  title,
  summary,
  expanded,
  onToggle,
  children,
  class: className,
}: {
  title: string;
  summary?: string;
  expanded: boolean;
  onToggle: () => void;
  children?: ComponentChildren;
  class?: string;
}) {
  return (
    <section
      class={`ui-sheet${expanded ? " ui-sheet--expanded" : ""}${className ? ` ${className}` : ""}`}
    >
      <div class="ui-sheet__handle" aria-hidden="true" />
      <div class="ui-sheet__head">
        <div class="ui-sheet__titles">
          <h2 class="ui-sheet__title">{title}</h2>
          {summary ? <p class="ui-sheet__summary">{summary}</p> : null}
        </div>
        <button
          type="button"
          class="icon-btn ui-sheet__toggle"
          aria-label={expanded ? "Collapse panel" : "Expand panel"}
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <span class={`ui-sheet__chev${expanded ? " ui-sheet__chev--up" : ""}`}>
            <IconChevronUp />
          </span>
        </button>
      </div>
      {expanded ? <div class="ui-sheet__body">{children}</div> : null}
    </section>
  );
}