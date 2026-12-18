const common = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function PersonnelGroupIcon({
  group,
  label,
}: {
  group: string;
  label: string;
}) {
  let icon;

  if (group === 'direct') {
    icon = (
      <svg {...common}>
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  } else if (group === 'indirect') {
    icon = (
      <svg {...common}>
        <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
        <path d="M7 18h1M12 18h1M17 18h1" />
      </svg>
    );
  } else {
    icon = (
      <svg {...common}>
        <rect x="2" y="7" width="20" height="14" rx="2" />
        <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      </svg>
    );
  }

  return (
    <span
      className="capex-group-icon personnel-group-icon"
      title={label}
      aria-label={label}
      role="img"
    >
      {icon}
    </span>
  );
}
