import type { ApexOptions } from "apexcharts";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/context/ThemeContext";

const Chart = lazy(() => import("react-apexcharts"));
function readChartColors(): string[] {
  if (typeof document === "undefined") {
    return ["#465fff", "#9cb9ff", "#12b76a", "#f79009"];
  }
  const styles = getComputedStyle(document.documentElement);
  const primary =
    styles.getPropertyValue("--color-brand-chart").trim() ||
    styles.getPropertyValue("--color-brand-500").trim() ||
    "#465fff";
  const soft =
    styles.getPropertyValue("--color-brand-chart-soft").trim() ||
    styles.getPropertyValue("--color-brand-300").trim() ||
    "#9cb9ff";
  const secondary =
    styles.getPropertyValue("--color-brand-chart-secondary").trim() || "#10b981";
  const tertiary =
    styles.getPropertyValue("--color-brand-chart-tertiary").trim() || "#f59e0b";
  return [primary, soft, secondary, tertiary];
}
function sameColors(previous: string[], next: string[]): boolean {
  return (
    previous.length === next.length &&
    previous.every((color, index) => color === next[index])
  );
}
type TrafficChart = "trends" | "monthly" | "visitCount" | "visitSource" | "businessMix";

export default function TrafficCharts({ kind }: { kind: TrafficChart }) {
  const { t, i18n } = useTranslation(undefined, { keyPrefix: "dashboard.overviewPage" });
  const { theme, colorPrimary } = useTheme();
  const [chartColors, setChartColors] = useState<string[]>(readChartColors);
  useEffect(() => {
    const syncColors = () => {
      const next = readChartColors();
      setChartColors((previous) => (sameColors(previous, next) ? previous : next));
    };
    syncColors();
    const observer = new MutationObserver(syncColors);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-accent"],
    });
    return () => observer.disconnect();
  }, [theme, colorPrimary]);
  const { type, options, series } = useMemo(() => {
    const nextOptions: ApexOptions = {
      chart: {
        toolbar: { show: false },
        background: "transparent",
        fontFamily: "Outfit, sans-serif",
        animations: { enabled: false },
      },
      theme: { mode: theme === "dark" ? "dark" : "light" },
      colors: chartColors,
      dataLabels: { enabled: false },
      legend: { position: "bottom" },
    };
    const formatAxis = new Intl.NumberFormat(i18n.language).format;
    let nextType: "area" | "bar" | "radar" | "donut" | "polarArea";
    let nextSeries: NonNullable<ApexOptions["series"]>;
    if (kind === "trends") {
      nextType = "area";
      nextSeries = [
        { name: t("charts.visit"), data: [111, 2000, 6000, 16000, 33333, 55555, 64000, 33333, 18000, 36000, 70000, 42444, 23222, 13000, 8000, 4000, 1200, 333] },
        { name: t("charts.trend"), data: [33, 66, 88, 333, 3333, 6200, 20000, 3000, 1200, 13000, 22000, 11000, 2221, 1201, 390, 198, 60, 30] },
      ];
      nextOptions.stroke = { curve: "smooth", width: 2 };
      nextOptions.fill = { type: "gradient", gradient: { opacityFrom: 0.4, opacityTo: 0.12 } };
      nextOptions.xaxis = { categories: Array.from({ length: 18 }, (_, i) => `${i + 6}:00`) };
      nextOptions.yaxis = { max: 80000, tickAmount: 4, labels: { formatter: formatAxis } };
      nextOptions.grid = { xaxis: { lines: { show: true } } };
      nextOptions.legend = { show: false };
    } else if (kind === "monthly") {
      nextType = "bar";
      nextSeries = [{ name: t("charts.visit"), data: [3000, 2000, 3333, 5000, 3200, 4200, 3200, 2100, 3000, 5100, 6000, 3200] }];
      nextOptions.xaxis = { categories: Array.from({ length: 12 }, (_, i) => t("charts.month", { month: i + 1 })) };
      nextOptions.yaxis = { max: 8000, tickAmount: 4, labels: { formatter: formatAxis } };
      nextOptions.plotOptions = { bar: { columnWidth: "66%" } };
    } else if (kind === "visitCount") {
      nextType = "radar";
      nextSeries = [
        { name: t("charts.visit"), data: [90, 50, 86, 40, 50, 20] },
        { name: t("charts.trend"), data: [70, 75, 70, 76, 20, 85] },
      ];
      const radarLabelColor = theme === "dark" ? "#d0d5dd" : "#475467";
      nextOptions.xaxis = {
        categories: ["web", "mobile", "tablet", "client", "thirdParty", "other"].map((key) => t(`charts.${key}`)),
        labels: {
          style: {
            colors: Array.from({ length: 6 }, () => radarLabelColor),
            fontSize: "12px",
            fontWeight: 500,
          },
        },
      };
      nextOptions.yaxis = { show: false, min: 0, max: 100 };
      nextOptions.plotOptions = {
        radar: {
          size: 104,
          polygons: {
            strokeColors: theme === "dark" ? "#344054" : "#e4e7ec",
            connectorColors: theme === "dark" ? "#344054" : "#e4e7ec",
          },
        },
      };
      nextOptions.fill = { opacity: 0.35 };
      nextOptions.stroke = { width: 2 };
    } else if (kind === "visitSource") {
      nextType = "donut";
      nextSeries = [1048, 735, 580, 484];
      nextOptions.labels = ["searchEngine", "direct", "emailMarketing", "affiliateAds"].map((key) => t(`charts.${key}`));
      nextOptions.stroke = { width: 1 };
    } else {
      nextType = "polarArea";
      nextSeries = [274, 310, 400, 500];
      nextOptions.labels = ["technicalSupport", "customization", "remote", "outsourcing"].map((key) => t(`charts.${key}`));
      nextOptions.yaxis = { show: false };
      nextOptions.fill = { opacity: 0.85 };
      nextOptions.stroke = { width: 1 };
    }
    return { type: nextType, options: nextOptions, series: nextSeries };
  }, [kind, theme, chartColors, i18n.language, t]);
  return (
    <Suspense fallback={<div aria-hidden="true" className="h-75 animate-pulse rounded-md bg-gray-100 dark:bg-gray-800" />}>
      <Chart key={type} options={options} series={series} type={type} height={300} />
    </Suspense>
  );
}
