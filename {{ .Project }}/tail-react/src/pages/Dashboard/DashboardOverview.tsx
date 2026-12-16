import { useState } from "react";
import { useTranslation } from "react-i18next";
import PageMeta from "@/components/common/PageMeta";
import TrafficCharts from "./TrafficCharts";

const metrics = [
  { name: "users", total: "totalUsers", value: 2000, sum: 120000, icon: "card" },
  { name: "visits", total: "totalVisits", value: 20000, sum: 500000, icon: "cake" },
  { name: "downloads", total: "totalDownloads", value: 8000, sum: 120000, icon: "download" },
  { name: "usage", total: "totalUsage", value: 5000, sum: 50000, icon: "bell" },
] as const;
const chartCards = ["visitCount", "visitSource", "businessMix"] as const;
const chartTabs = ["trafficTrends", "monthlyVisits"] as const;
const card = "rounded-md border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900";

export default function DashboardOverview() {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState<(typeof chartTabs)[number]>("trafficTrends");
  const format = new Intl.NumberFormat(i18n.language);
  return (
    <>
      <PageMeta
        title={`${t("dashboard.overview")} | ${t("app.shortName")}`}
        description={t("dashboard.description")}
      />
      <div className="grid gap-5 p-1">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {metrics.map(({ name, total, value, sum, icon }) => (
            <section className={`${card} grid min-h-46.5 content-between gap-5 p-6`} key={name}>
              <h2 className="text-xl font-semibold">{t(`dashboard.overviewPage.metrics.${name}`)}</h2>
              <div className="flex items-center justify-between">
                <span className="text-xl tabular-nums">{format.format(value)}</span>
                <img alt="" src={`/images/dashboard/${icon}.svg`} className="size-8 shrink-0" />
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>{t(`dashboard.overviewPage.metrics.${total}`)}</span>
                <span className="tabular-nums">{format.format(sum)}</span>
              </div>
            </section>
          ))}
        </div>
        <section className={`${card} min-w-0 px-4 pt-3 pb-5`}>
          <div
            role="tablist"
            aria-label={t("dashboard.overview")}
            className="inline-flex rounded-sm bg-gray-100 p-1 dark:bg-gray-800"
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === "Home" ? chartTabs[0] : event.key === "End" ? chartTabs[1] : chartTabs.find((tab) => tab !== active)!;
              setActive(next);
              document.getElementById(`dashboard-${next}`)?.focus();
            }}
          >
            {chartTabs.map((tab) => (
              <button
                id={`dashboard-${tab}`}
                className="rounded-sm px-2 py-1 text-sm font-medium aria-selected:bg-white dark:aria-selected:bg-gray-700"
                role="tab"
                type="button"
                key={tab}
                tabIndex={active === tab ? 0 : -1}
                aria-selected={active === tab}
                aria-controls="dashboard-traffic-chart"
                onClick={() => setActive(tab)}
              >
                {t(`dashboard.overviewPage.tabs.${tab}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="dashboard-traffic-chart" aria-labelledby={`dashboard-${active}`} className="pt-4">
            <TrafficCharts kind={active === "trafficTrends" ? "trends" : "monthly"} />
          </div>
        </section>
        <div className="grid gap-4 md:grid-cols-3">
          {chartCards.map((kind) => (
            <section className={`${card} min-w-0 p-6`} key={kind}>
              <h2 className="mb-3 text-xl font-semibold">{t(`dashboard.overviewPage.cards.${kind}`)}</h2>
              <TrafficCharts kind={kind} />
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
