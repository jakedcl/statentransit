import type { ComponentChildren } from "preact";

export function StateBlock({
  message,
  detail,
  action,
  class: className,
}: {
  message: string;
  detail?: string | null;
  action?: ComponentChildren;
  class?: string;
}) {
  return (
    <div class={`state-block${className ? ` ${className}` : ""}`}>
      <p class="state-block__msg">{message}</p>
      {detail ? <p class="state-block__detail">{detail}</p> : null}
      {action}
    </div>
  );
}