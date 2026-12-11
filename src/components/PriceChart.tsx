import { useEffect, useRef } from 'react';
import {
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { ChartPoint } from '../lib/charts';

interface Props {
  points: ChartPoint[];
  loading: boolean;
  error: string | null;
  height?: number;
  formatValue?: (v: number) => string;
}

export default function PriceChart({ points, loading, error, height = 260, formatValue }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#8b93a7',
        fontSize: 11,
        fontFamily: 'Inter, system-ui, sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(139,147,167,0.08)' },
        horzLines: { color: 'rgba(139,147,167,0.08)' },
      },
      rightPriceScale: { borderColor: 'rgba(139,147,167,0.2)' },
      timeScale: { borderColor: 'rgba(139,147,167,0.2)', timeVisible: true },
      crosshair: { mode: 0 },
    });
    const series = chart.addLineSeries({
      color: '#9945FF',
      lineWidth: 2,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      priceLineVisible: false,
      lastValueVisible: true,
    });
    chartRef.current = chart;
    seriesRef.current = series;
    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [height]);

  useEffect(() => {
    if (!seriesRef.current || !chartRef.current) return;
    if (points.length === 0) {
      seriesRef.current.setData([]);
      return;
    }
    // Dedupe + sort by time (CoinGecko can return duplicate timestamps).
    const seen = new Map<number, number>();
    for (const p of points) seen.set(Math.floor(p.t / 1000), p.v);
    const data = [...seen.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));
    seriesRef.current.setData(data);
    if (formatValue) {
      seriesRef.current.applyOptions({
        priceFormat: {
          type: 'custom',
          formatter: (price: number) => formatValue(price),
          minMove: 0.01,
        },
      });
    }
    chartRef.current.timeScale().fitContent();
  }, [points, formatValue]);

  return (
    <div className="chart-wrap">
      {loading && <div className="chart-state">Loading chart…</div>}
      {!loading && error && <div className="chart-state error">{error}</div>}
      {!loading && !error && points.length === 0 && (
        <div className="chart-state">No price history available for this asset.</div>
      )}
      <div ref={containerRef} className="chart-canvas" style={{ height }} />
    </div>
  );
}
