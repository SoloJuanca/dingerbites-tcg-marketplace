'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cutToRange, getTicks } from '../../lib/chartScale';
import styles from './PriceHistoryChart.module.css';

const RANGES = [
  { days: 91, label: '3 meses' },
  { days: 182, label: '6 meses' },
  { days: 365, label: '1 año' },
  { days: null, label: 'Todo' }
];
const HEIGHT = 240;
const TOP = 16;
const BOTTOM = 32;
const RIGHT = 16;
const DAY_MS = 86400000;

const formatDay = (day, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(day).toLocaleDateString('es-MX', { ...options, timeZone: 'UTC' });

/** A price stays until the next one, so the line moves in steps. */
function stepPath(points, x, y) {
  return points.map((point, i) => (i === 0 ? `M${x(point.day)},${y(point.price)}` : `H${x(point.day)}V${y(point.price)}`)).join('');
}

function Chart({ points, formatPrice, formatTick, label }) {
  const frame = useRef(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => setActive(null), [points]);

  const prices = points.map((point) => point.price);
  const ticks = getTicks(Math.min(...prices), Math.max(...prices));
  const left = Math.max(...ticks.map((tick) => formatTick(tick).length)) * 7 + 12;
  const start = Date.parse(points[0].day);
  const span = Date.parse(points.at(-1).day) - start;
  const x = (day) => left + ((Date.parse(day) - start) / span) * (width - left - RIGHT);
  const y = (price) => TOP + (1 - (price - ticks[0]) / (ticks.at(-1) - ticks[0])) * (HEIGHT - TOP - BOTTOM);
  const line = stepPath(points, x, y);
  const last = points.at(-1);
  const shown = points[active ?? -1];

  const dateCount = width < 480 ? 3 : 5;
  const dates = Array.from({ length: dateCount }, (_, i) =>
    new Date(start + (span * i) / (dateCount - 1)).toISOString().slice(0, 10));
  const dateOptions = span > 300 * DAY_MS ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' };

  function follow(event) {
    const position = event.clientX - frame.current.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach((point, i) => {
      if (Math.abs(x(point.day) - position) < Math.abs(x(points[nearest].day) - position)) nearest = i;
    });
    setActive(nearest);
  }

  function moveWithKeys(event) {
    const current = active ?? points.length - 1;
    const next = {
      ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: points.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(points.length - 1, Math.max(0, next)));
  }

  return (
    <div
      ref={frame}
      className={styles.frame}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={points.length - 1}
      aria-valuenow={active ?? points.length - 1}
      aria-valuetext={`${formatDay((shown || last).day)}: ${formatPrice((shown || last).price)}`}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={moveWithKeys}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} className={styles.grid} />
            <text x={left - 8} y={y(tick) + 4} textAnchor="end">{formatTick(tick)}</text>
          </g>
        ))}
        {dates.map((day, i) => (
          <text key={day} x={x(day)} y={HEIGHT - 8} textAnchor={i === 0 ? 'start' : i === dateCount - 1 ? 'end' : 'middle'}>
            {formatDay(day, dateOptions)}
          </text>
        ))}
        <path d={`${line}V${y(ticks[0])}H${left}Z`} className={styles.area} />
        <path d={line} className={styles.line} />
        {shown && <line x1={x(shown.day)} x2={x(shown.day)} y1={TOP} y2={HEIGHT - BOTTOM} className={styles.crosshair} />}
        <circle cx={x((shown || last).day)} cy={y((shown || last).price)} r="5" className={styles.dot} />
      </svg>
      {shown && (
        <div
          className={styles.tooltip}
          style={{ left: Math.min(width - 72, Math.max(72, x(shown.day))) }}
        >
          <strong>{formatPrice(shown.price)}</strong>
          <span>{formatDay(shown.day)}</span>
        </div>
      )}
    </div>
  );
}

/** history: what getPriceHistory returns. */
export default function PriceHistoryChart({ history }) {
  const series = history.series.filter((item) => item.points.length > 1);
  const [printing, setPrinting] = useState(series[0]?.printing);
  const [days, setDays] = useState(182);

  const selected = series.find((item) => item.printing === printing) || series[0];
  const length = selected
    ? (Date.parse(selected.points.at(-1).day) - Date.parse(selected.points[0].day)) / DAY_MS
    : 0;
  // A range longer than the history would show the same as "Todo".
  const ranges = RANGES.filter((range) => !range.days || range.days < length);
  const range = ranges.find((item) => item.days === days) || ranges.at(-1);
  const points = useMemo(() => cutToRange(selected?.points || [], range.days), [selected, range.days]);

  const format = (value, digits) =>
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: history.currency, ...digits }).format(value);
  const formatPrice = (value) => format(value);

  if (!selected) {
    return (
      <section className={styles.history}>
        <h2>Histórico de precios</h2>
        <p className={styles.note}>Todavía no hay suficientes precios de esta carta para mostrar la gráfica.</p>
      </section>
    );
  }

  const prices = points.map((point) => point.price);
  const needsCents = Math.max(...prices) < 20;
  const change = prices.at(-1) - prices[0];
  const percent = prices[0] > 0 ? Math.abs((change / prices[0]) * 100).toFixed(1) : null;
  const changeText = Math.abs(change) < 0.005 ? 'Sin cambio' : `${change > 0 ? '▲' : '▼'} ${percent}%`;

  return (
    <section className={styles.history}>
      <h2>Histórico de precios</h2>
      <div className={styles.controls}>
        <div className={styles.ranges} role="group" aria-label="Periodo">
          {ranges.map((item) => (
            <button key={item.label} type="button" aria-pressed={item === range} onClick={() => setDays(item.days)}>
              {item.label}
            </button>
          ))}
        </div>
        {series.length > 1 && (
          <select aria-label="Versión" value={selected.printing} onChange={(event) => setPrinting(event.target.value)}>
            {series.map((item) => <option key={item.printing}>{item.printing}</option>)}
          </select>
        )}
      </div>

      <dl className={styles.summary}>
        <div><dt>Cambio</dt><dd>{changeText}</dd></div>
        <div><dt>Mínimo</dt><dd>{formatPrice(Math.min(...prices))}</dd></div>
        <div><dt>Máximo</dt><dd>{formatPrice(Math.max(...prices))}</dd></div>
      </dl>

      <Chart
        points={points}
        formatPrice={formatPrice}
        formatTick={(value) => format(value, { minimumFractionDigits: needsCents ? 2 : 0, maximumFractionDigits: needsCents ? 2 : 0 })}
        label={`Precio de mercado, ${selected.printing}. Usa las flechas para recorrer las fechas.`}
      />

      <p className={styles.note}>
        Precio de mercado en TCGplayer
        {history.currency === 'MXN' ? ', convertido con el dólar de hoy en todas las fechas' : ', en dólares'}.
        No distingue la condición ni el idioma.
      </p>
      <details className={styles.table}>
        <summary>Ver como tabla</summary>
        <div>
          <table>
            <thead><tr><th>Fecha</th><th>Precio</th></tr></thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.day}><td>{formatDay(point.day)}</td><td>{formatPrice(point.price)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
