import type { ApexOptions } from "apexcharts";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/context/ThemeContext";

const Chart = lazy(() => import("react-apexcharts"));
const chartColors = ["#465fff", "#9cb9ff", "#12b76a", "#32d583"];
type TrafficChart = "trends" | "monthly" | "visitCount" | "visitSource" | "businessMix";

export default function TrafficCharts({ kind }: { kind: TrafficChart }) {
  const { t, i18n } = useTranslation(undefined, { keyPrefix: "dashboard.overviewPage" });
  const { theme } = useTheme();
  const options: ApexOptions = {
    chart: { toolbar: { show: false }, background: "transparent", fontFamily: "Outfit, sans-serif" },
    theme: { mode: theme === "dark" ? "dark" : "light" },
    colors: chartColors,
    dataLabels: { enabled: false },
    legend: { position: "bottom" },
  };
  const formatAxis = new Intl.NumberFormat(i18n.language).format;
  let type: "area" | "bar" | "radar" | "donut" | "polarArea";
  let series: NonNullable<ApexOptions["series"]>;
  if (kind === "trends") {
    type = "area";
    series = [
      { name: t("charts.visit"), data: [111, 2000, 6000, 16000, 33333, 55555, 64000, 33333, 18000, 36000, 70000, 42444, 23222, 13000, 8000, 4000, 1200, 333] },
      { name: t("charts.trend"), data: [33, 66, 88, 333, 3333, 6200, 20000, 3000, 1200, 13000, 22000, 11000, 2221, 1201, 390, 198, 60, 30] },
    ];
    options.stroke = { curve: "smooth", width: 2 };
    options.fill = { type: "gradient", gradient: { opacityFrom: 0.4, opacityTo: 0.12 } };
    options.xaxis = { categories: Array.from({ length: 18 }, (_, i) => `${i + 6}:00`) };
    options.yaxis = { max: 80000, tickAmount: 4, labels: { formatter: formatAxis } };
    options.grid = { xaxis: { lines: { show: true } } };
    options.legend = { show: false };
  } else if (kind === "monthly") {
    type = "bar";
    series = [{ name: t("charts.visit"), data: [3000, 2000, 3333, 5000, 3200, 4200, 3200, 2100, 3000, 5100, 6000, 3200] }];
    options.xaxis = { categories: Array.from({ length: 12 }, (_, i) => t("charts.month", { month: i + 1 })) };
    options.yaxis = { max: 8000, tickAmount: 4, labels: { formatter: formatAxis } };
    options.plotOptions = { bar: { columnWidth: "66%" } };
  } else if (kind === "visitCount") {
    type = "radar";
    series = [
      { name: t("charts.visit"), data: [90, 50, 86, 40, 50, 20] },
      { name: t("charts.trend"), data: [70, 75, 70, 76, 20, 85] },
    ];
    options.xaxis = { categories: ["web", "mobile", "tablet", "client", "thirdParty", "other"].map((key) => t(`charts.${key}`)) };
    options.yaxis = { min: 0, max: 100, labels: { show: false } };
    options.fill = { opacity: 0.4 };
    options.stroke = { width: 2 };
  } else if (kind === "visitSource") {
    type = "donut";
    series = [1048, 735, 580, 484];
    options.labels = ["searchEngine", "direct", "emailMarketing", "affiliateAds"].map((key) => t(`charts.${key}`));
    options.stroke = { width: 1 };
  } else {
    type = "polarArea";
    series = [274, 310, 400, 500];
    options.labels = ["technicalSupport", "customization", "remote", "outsourcing"].map((key) => t(`charts.${key}`));
    options.fill = { opacity: 0.85 };
    options.stroke = { width: 1 };
  }
  return (
    <Suspense fallback={<div aria-hidden="true" className="h-75 animate-pulse rounded-md bg-gray-100 dark:bg-gray-800" />}>
      <Chart key={type} options={options} series={series} type={type} height={300} />
    </Suspense>
  );
}
