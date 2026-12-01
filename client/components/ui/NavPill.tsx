type NavPillProps = {
  href: string;
  label: string;
  active?: boolean;
};

export function NavPill({ href, label, active }: NavPillProps) {
  return (
    <a
      href={href}
      class={`nav-pill${active ? " nav-pill--active" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      {label}
    </a>
  );
}