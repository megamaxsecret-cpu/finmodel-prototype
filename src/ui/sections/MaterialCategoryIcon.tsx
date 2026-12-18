export function MaterialCategoryIcon({ category }: { category: string }) {
  const label = category || 'Категория не указана';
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
  if (category === 'Закупной компонент') {
    icon = (
      <svg {...common}>
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
      </svg>
    );
  } else if (category === 'Вспомогательный материал') {
    icon = (
      <svg {...common}>
        <path d="M12 2.7s6 6.2 6 10.3a6 6 0 0 1-12 0c0-4.1 6-10.3 6-10.3Z" />
        <path d="M9.5 14.2a2.6 2.6 0 0 0 2.5 2.3" />
      </svg>
    );
  } else {
    icon = (
      <svg {...common}>
        <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
        <path d="m3 12 9 4.5 9-4.5" />
        <path d="m3 16.5 9 4.5 9-4.5" />
      </svg>
    );
  }

  return (
    <span
      className="material-category-icon"
      title={label}
      aria-label={label}
      role="img"
    >
      {icon}
    </span>
  );
}
