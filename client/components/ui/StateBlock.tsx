import type { ComponentChildren } from "preact";

export function StateBlock({
  message,
  action,
}: {
  message: string;
  action: ComponentChildren;
}) {
  return (
    <div class="state-block">
      <p class="state-block__msg">{message}</p>
      {action}
    </div>
  );
}