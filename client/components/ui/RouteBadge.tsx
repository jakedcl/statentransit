export function RouteBadge({
  route,
  class: className,
}: {
  route: string;
  class?: string;
}) {
  return (
    <span class={`route-badge${className ? ` ${className}` : ""}`}>{route}</span>
  );
}