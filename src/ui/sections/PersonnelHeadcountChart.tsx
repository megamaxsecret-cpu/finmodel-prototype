import { useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { PayrollRole, PersonnelCategory } from '../../types';

interface PersonnelPayroll {
  direct: PayrollRole[];
  indirect: PayrollRole[];
  sga: PayrollRole[];
}

interface Props {
  years: number[];
  payroll: PersonnelPayroll;
}

const CATEGORIES: Array<{
  key: PersonnelCategory;
  color: string;
}> = [
  { key: 'ОПР', color: '#d92332' },
  { key: 'РПП', color: '#f59e0b' },
  { key: 'РСС', color: '#334155' },
];

const GROUP_DEFAULT_CATEGORY: Record<'direct' | 'indirect' | 'sga', PersonnelCategory> = {
  direct: 'ОПР',
  indirect: 'РПП',
  sga: 'РСС',
};

const countFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});
const percentFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});

function formatCount(value: number): string {
  return countFormat.format(Number.isFinite(value) ? value : 0);
}

function formatSignedCount(value: number): string {
  if (value > 0) return `+${formatCount(value)}`;
  if (value < 0) return `−${formatCount(Math.abs(value))}`;
  return '0';
}

function formatPercent(value: number): string {
  return `${percentFormat.format(Number.isFinite(value) ? value : 0)}%`;
}

function niceStep(maxValue: number): number {
  if (maxValue <= 0) return 1;
  const rough = maxValue / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / power;
  let step = 10;
  if (normalized <= 1) step = 1;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 2.5) step = 2.5;
  else if (normalized <= 5) step = 5;
  return step * power;
}

interface HoverState {
  yearIndex: number;
  category: PersonnelCategory;
  left: number;
  top: number;
  placeBelow: boolean;
}

export function PersonnelHeadcountChart({ years, payroll }: Props) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);

  const categorySeries = useMemo(() => {
    const map: Record<PersonnelCategory, number[]> = {
      'ОПР': years.map(() => 0),
      'РПП': years.map(() => 0),
      'РСС': years.map(() => 0),
    };
    for (const group of ['direct', 'indirect', 'sga'] as const) {
      for (const role of payroll[group] ?? []) {
        const category = role.personnel_category ?? GROUP_DEFAULT_CATEGORY[group];
        const series = map[category] ?? map[GROUP_DEFAULT_CATEGORY[group]];
        years.forEach((_, index) => {
          series[index] += role.headcount[index] ?? 0;
        });
      }
    }
    return map;
  }, [payroll, years]);

  const totals = years.map((_, index) =>
    CATEGORIES.reduce(
      (sum, category) => sum + (categorySeries[category.key][index] ?? 0),
      0,
    ),
  );
  const maxTotal = Math.max(0, ...totals);

  if (maxTotal <= 0) {
    return (
      <div className="personnel-headcount-empty">
        Численность по годам пока не заполнена — укажите сотрудников в таблице
        «Численность и оплата труда».
      </div>
    );
  }

  const step = niceStep(maxTotal);
  const axisMax = Math.max(step, Math.ceil(maxTotal / step) * step);
  const tickCount = Math.round(axisMax / step);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * step);

  const width = Math.max(760, years.length * 62 + 72);
  const height = 310;
  const pad = { l: 46, r: 18, t: 32, b: 36 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const slot = innerW / Math.max(years.length, 1);
  const barWidth = Math.min(42, Math.max(16, slot * 0.52));
  const y = (value: number) => pad.t + innerH - (value / axisMax) * innerH;

  const handleSegmentMove = (
    event: ReactMouseEvent<SVGRectElement>,
    yearIndex: number,
    category: PersonnelCategory,
  ) => {
    const bounds = chartRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const left = Math.min(
      Math.max(event.clientX - bounds.left, 112),
      Math.max(112, bounds.width - 112),
    );
    const top = event.clientY - bounds.top;
    setHover({
      yearIndex,
      category,
      left,
      top,
      placeBelow: top < 150,
    });
  };

  const hoveredCategory = hover
    ? CATEGORIES.find((item) => item.key === hover.category)
    : null;
  const hoveredValue = hover
    ? (categorySeries[hover.category][hover.yearIndex] ?? 0)
    : 0;
  const hoveredTotal = hover ? (totals[hover.yearIndex] ?? 0) : 0;
  const hoveredShare =
    hoveredTotal > 0 ? (hoveredValue / hoveredTotal) * 100 : 0;
  const hoveredPrev =
    hover && hover.yearIndex > 0
      ? (categorySeries[hover.category][hover.yearIndex - 1] ?? 0)
      : null;
  const hoveredDiff =
    hoveredPrev === null ? null : hoveredValue - hoveredPrev;
  const hoveredDiffPct =
    hoveredPrev !== null && hoveredPrev > 0
      ? (hoveredDiff! / hoveredPrev) * 100
      : null;
  const hoveredTotalPrev =
    hover && hover.yearIndex > 0 ? (totals[hover.yearIndex - 1] ?? 0) : null;
  const hoveredTotalDiff =
    hoveredTotalPrev === null ? null : hoveredTotal - hoveredTotalPrev;

  return (
    <div className="personnel-headcount-chart">
      <div className="personnel-headcount-legend" aria-hidden="true">
        {CATEGORIES.map((category) => (
          <span key={category.key} className="personnel-headcount-legend-item">
            <i style={{ background: category.color }} />
            {category.key}
          </span>
        ))}
      </div>
      <div className="personnel-headcount-chart-wrap" ref={chartRef}>
        <svg
          className="personnel-headcount-svg"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Столбчатая диаграмма численности персонала по годам и категориям"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={pad.l}
                x2={width - pad.r}
                y1={y(tick)}
                y2={y(tick)}
                className="personnel-headcount-grid"
              />
              <text
                x={pad.l - 8}
                y={y(tick) + 3}
                textAnchor="end"
                className="personnel-headcount-axis-label"
              >
                {formatCount(tick)}
              </text>
            </g>
          ))}
          {years.map((year, yearIndex) => {
            const slotX = pad.l + slot * yearIndex;
            const barX = slotX + (slot - barWidth) / 2;
            let cumulative = 0;
            return (
              <g key={year}>
                {CATEGORIES.map((category) => {
                  const value = categorySeries[category.key][yearIndex] ?? 0;
                  if (value <= 0) return null;
                  const bottom = y(cumulative);
                  cumulative += value;
                  const top = y(cumulative);
                  const segmentHeight = Math.max(0, bottom - top);
                  const active =
                    hover?.yearIndex === yearIndex &&
                    hover.category === category.key;
                  return (
                    <rect
                      key={category.key}
                      x={barX}
                      y={top}
                      width={barWidth}
                      height={segmentHeight}
                      rx={2}
                      fill={category.color}
                      className={`personnel-headcount-segment${
                        active ? ' is-active' : ''
                      }${hover && !active ? ' is-dimmed' : ''}`}
                      onMouseMove={(event) =>
                        handleSegmentMove(event, yearIndex, category.key)
                      }
                      onMouseLeave={() => setHover(null)}
                    />
                  );
                })}
                <text
                  x={slotX + slot / 2}
                  y={y(totals[yearIndex] ?? 0) - 7}
                  textAnchor="middle"
                  className="personnel-headcount-total-label"
                >
                  {formatCount(totals[yearIndex] ?? 0)}
                </text>
                <text
                  x={slotX + slot / 2}
                  y={height - 11}
                  textAnchor="middle"
                  className="personnel-headcount-axis-label"
                >
                  {year}
                </text>
              </g>
            );
          })}
        </svg>

        {hover && hoveredCategory && (
          <div
            className="personnel-headcount-tooltip"
            role="status"
            style={{
              left: hover.left,
              top: hover.placeBelow ? hover.top + 14 : hover.top - 12,
              transform: hover.placeBelow
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
            }}
          >
            <div className="personnel-headcount-tooltip-head">
              <span
                className="personnel-headcount-tooltip-dot"
                style={{ background: hoveredCategory.color }}
              />
              <strong>{hoveredCategory.key}</strong>
              <span>{years[hover.yearIndex]}</span>
            </div>
            <div className="personnel-headcount-tooltip-row">
              <span>Численность</span>
              <strong>{formatCount(hoveredValue)} чел.</strong>
            </div>
            <div className="personnel-headcount-tooltip-row">
              <span>Доля в году</span>
              <strong>{formatPercent(hoveredShare)}</strong>
            </div>
            <div className="personnel-headcount-tooltip-row">
              <span>К предыдущему году</span>
              <strong
                className={
                  hoveredDiff === null || hoveredDiff === 0
                    ? ''
                    : hoveredDiff > 0
                      ? 'is-up'
                      : 'is-down'
                }
              >
                {hoveredDiff === null
                  ? '—'
                  : `${formatSignedCount(hoveredDiff)} чел.${
                      hoveredDiffPct !== null
                        ? ` (${hoveredDiffPct > 0 ? '+' : ''}${formatPercent(
                            hoveredDiffPct,
                          )})`
                        : ''
                    }`}
              </strong>
            </div>
            <div className="personnel-headcount-tooltip-divider" />
            <div className="personnel-headcount-tooltip-row">
              <span>Всего за {years[hover.yearIndex]}</span>
              <strong>{formatCount(hoveredTotal)} чел.</strong>
            </div>
            {hoveredTotalDiff !== null && (
              <div className="personnel-headcount-tooltip-row">
                <span>Динамика всего</span>
                <strong
                  className={
                    hoveredTotalDiff === 0
                      ? ''
                      : hoveredTotalDiff > 0
                        ? 'is-up'
                        : 'is-down'
                  }
                >
                  {formatSignedCount(hoveredTotalDiff)} чел.
                </strong>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
