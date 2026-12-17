import { capexGroupLabel } from '../../capexDistribution';

export function CapexGroupIcon({ group }: { group: string }) {
  const label = capexGroupLabel(group);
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

  let icon;
  if (group === 'building') {
    icon = (
      <svg {...common}>
        <path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16" />
        <path d="M15 9h3a2 2 0 0 1 2 2v10" />
        <path d="M8 7h3M8 11h3M8 15h3M8 19h3M18 13h.01M18 17h.01" />
        <path d="M2 21h20" />
      </svg>
    );
  } else if (group === 'intangibles') {
    icon = (
      <svg {...common}>
        <path d="M9 18h6M10 22h4" />
        <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
      </svg>
    );
  } else if (group === 'tooling') {
    icon = (
      <svg {...common}>
        <path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L3 18l3 3 6.5-6.5a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6z" />
      </svg>
    );
  } else if (group === 'equipment') {
    icon = (
      <svg {...common}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
        <circle cx="12" cy="12" r="7" />
      </svg>
    );
  } else {
    icon = (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
        <path d="M3.3 8.3L12 13l8.7-4.7M12 13v8" />
      </svg>
    );
  }

  return (
    <span
      className={`capex-group-icon capex-group-icon-${group}`}
      title={label}
      aria-label={label}
      role="img"
    >
      {icon}
    </span>
  );
}
