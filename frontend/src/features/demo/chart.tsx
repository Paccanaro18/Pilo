import { useEffect, useRef, useState } from "react";
import { init, use as register } from "echarts/core";
import { LineChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { type Card, metrics, units, number, reading, clock } from "./data";
register([
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  SVGRenderer,
]);
export default function Chart({
  card,
  env,
  metric,
  service,
}: {
  card: Card;
  env: number;
  metric: number;
  service: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hours, period] = useState(card.scenario >= 0 ? 1 : 6),
    [compare, toggle] = useState(true);
  const before = reading(card, env, service, metric, false),
    after = reading(card, env, service, metric);
  useEffect(() => {
    const el = ref.current!;
    const chart = init(el, null, { renderer: "svg" });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(el);
    const event = card.started - 300000;
    function draw() {
      const now = Date.now();
      const times = Array.from(
        { length: 121 },
        (_, i) => now - (120 - i) * hours * 30000,
      );
      const values = (baseline: boolean) =>
        times.map((t, i) => {
          const trend = baseline || t < event ? before : after;
          const value =
            i === 120 || metric === 6
              ? trend
              : trend *
                (1 +
                  0.038 * Math.sin(i * 2.45) +
                  0.027 * Math.cos(i * 0.78) +
                  0.02 * Math.sin(i * 4));
          return +value.toFixed(2);
        });
      const marker = times.findIndex((t) => t >= event);
      chart.setOption({
        animation: false,
        grid: { left: 47, right: 20, top: 30, bottom: 45 },
        dataZoom: [
          { type: "inside", zoomOnMouseWheel: "ctrl" },
          {
            type: "slider",
            height: 13,
            bottom: 2,
            borderColor: "#444",
            backgroundColor: "#191919",
            fillerColor: "#ffffff15",
            showDataShadow: false,
            handleStyle: { color: "#aaa", borderColor: "#ddd" },
          },
        ],
        tooltip: {
          trigger: "axis",
          renderMode: "richText",
          backgroundColor: "#151515",
          textStyle: { color: "#fff" },
          borderColor: "#555",
        },
        xAxis: {
          type: "category",
          boundaryGap: false,
          data: times.map(clock),
          axisLabel: { color: "#ababab", hideOverlap: true },
          axisLine: { lineStyle: { color: "#444" } },
        },
        yAxis: {
          type: "value",
          scale: true,
          axisLabel: { color: "#aaa" },
          splitLine: { lineStyle: { color: "#ffffff10" } },
        },
        series: [
          {
            name: metrics[metric],
            type: "line",
            data: values(false),
            smooth: 0.3,
            showSymbol: false,
            color: "#fafafa",
            areaStyle: { color: "#ffffff0e" },
            markLine:
              marker > 0 && before !== after
                ? {
                    symbol: "none",
                    label: {
                      position: "end",
                      align: "right",
                      color: "#eee",
                      formatter: card.scenario < 0 ? "Deploy" : "Incidente",
                    },
                    lineStyle: { color: "#999" },
                    data: [{ xAxis: marker }],
                  }
                : undefined,
          },
          {
            name: "Referência",
            type: "line",
            color: "#999",
            lineStyle: { type: "dashed", width: 1 },
            showSymbol: false,
            data: compare ? values(true) : [],
          },
        ],
      });
    }
    draw();
    const id = setInterval(draw, 5000);
    return () => {
      observer.disconnect();
      clearInterval(id);
      chart.dispose();
    };
  }, [before, after, metric, hours, compare, card.started, card.scenario]);
  return (
    <>
      <div className="strip">
        <strong className="value">
          {number(after)} <em>{units[metric]}</em>
        </strong>
        <button aria-pressed={compare} onClick={() => toggle(!compare)}>
          ┄ Referência
        </button>
        <select
          aria-label="Período"
          value={hours}
          onChange={(e) => period(+e.target.value)}
        >
          {[1, 6, 12, 24].map((h) => (
            <option key={h} value={h}>
              {h} h
            </option>
          ))}
        </select>
      </div>
      <div
        className="plot"
        ref={ref}
        role="img"
        aria-label={
          metrics[metric] +
          " de " +
          number(before) +
          " para " +
          number(after) +
          " " +
          units[metric]
        }
      />
    </>
  );
}
