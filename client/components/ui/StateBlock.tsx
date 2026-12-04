import type { ComponentChildren } from "preact";

export function StateBlock({
  message,
  detail,
  action,
}: {
  message: string;
  detail?: string | null;
  action?: ComponentChildren;
}) {
  return (
    <div class="state-block">
      <p class="state-block__msg">{message}</p>
      {detail ? <p class="state-block__detail">{detail}</p> : null}
      {action}
    </div>
  );
}