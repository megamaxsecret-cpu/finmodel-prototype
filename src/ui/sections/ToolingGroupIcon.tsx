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

export const TOOLING_GROUP_ICON_KEYS = {
  stamps: 'Штампы',
  molds: 'Пресс-формы',
  fixtures: 'Приспособления',
  jigs: 'Кондукторы',
  gauges: 'Калибры',
  measuring: 'Измерительная оснастка',
  containers: 'Тара',
  lifting: 'ГЗП',
  other: 'Другое',
  skids: 'Скиды',
} as const;

export function ToolingGroupIcon({ group }: { group: string }) {
  const key = group.trim().toLowerCase();
  let icon;

  if (key === 'штампы') {
    icon = (
      <svg {...common}>
        <path d="M5 21h14" />
        <path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z" />
        <path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13" />
      </svg>
    );
  } else if (key === 'пресс-формы') {
    icon = (
      <svg {...common}>
        <rect x="4" y="3" width="16" height="4" rx="1" />
        <rect x="4" y="17" width="16" height="4" rx="1" />
        <rect x="9" y="9" width="6" height="6" rx="1" />
        <path d="M12 7v2M12 15v2" />
      </svg>
    );
  } else if (key === 'приспособления') {
    icon = (
      <svg {...common}>
        <path d="M7 4h10v4h-2.5V6.5h-5v11h5V16H17v4H7z" />
        <path d="M12 17.5V21" />
        <path d="M9.5 21h5" />
      </svg>
    );
  } else if (key === 'кондукторы') {
    icon = (
      <svg {...common}>
        <rect x="3.5" y="4" width="17" height="16" rx="2" />
        <circle cx="8.5" cy="9" r="1.4" />
        <circle cx="15.5" cy="9" r="1.4" />
        <circle cx="8.5" cy="15" r="1.4" />
        <circle cx="15.5" cy="15" r="1.4" />
      </svg>
    );
  } else if (key === 'калибры') {
    icon = (
      <svg {...common}>
        <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
        <path d="m14.5 12.5 2-2" />
        <path d="m11.5 9.5 2-2" />
        <path d="m8.5 6.5 2-2" />
        <path d="m17.5 15.5 2-2" />
      </svg>
    );
  } else if (key === 'измерительная оснастка') {
    icon = (
      <svg {...common}>
        <path d="m12 14 4-4" />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
        <circle cx="12" cy="14" r="1" />
      </svg>
    );
  } else if (key === 'тара') {
    icon = (
      <svg {...common}>
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    );
  } else if (key === 'гзп') {
    icon = (
      <svg {...common}>
        <path d="M12 3v8" />
        <path d="M8.5 3h7" />
        <path d="M12 11v2" />
        <path d="M12 13a4.5 4.5 0 1 0 4.5 4.5" />
      </svg>
    );
  } else if (key === 'другое') {
    icon = (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12h.01M12 12h.01M16 12h.01" />
      </svg>
    );
  } else if (key === 'скиды') {
    icon = (
      <svg {...common}>
        <rect x="8" y="2" width="8" height="4" rx="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <path d="m9 14 2 2 4-4" />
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
      className={`capex-group-icon tooling-group-icon tooling-group-icon-${key.replace(
        /\s+/g,
        '-',
      )}`}
      title={group}
      aria-label={group}
      role="img"
    >
      {icon}
    </span>
  );
}
