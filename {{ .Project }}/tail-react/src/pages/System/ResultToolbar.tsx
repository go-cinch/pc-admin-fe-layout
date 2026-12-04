import { useTranslation } from "react-i18next";
import Checkbox from "@/components/form/input/Checkbox";
import Switch from "@/components/form/switch/Switch";
import {
  ColumnsIcon,
  FullscreenIcon,
  MinimizeIcon,
  RefreshCwIcon,
  RowsIcon,
  Settings2Icon,
} from "@/icons";
import { useEffect, useId, useRef, type Dispatch, type SetStateAction } from "react";
export type Density = "compact" | "default" | "loose";
export type TableSettings = {
  bordered: boolean;
  striped: boolean;
  sticky: boolean;
};
const buttonClass =
  "inline-flex h-6 w-8 items-center justify-center rounded-md border border-gray-300 transition hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:hover:bg-white/5";
export default function ResultToolbar({
  refresh,
  canRefresh = true,
  loading = false,
  cardView = false,
  selectionColumn,
  density,
  setDensity,
  fullscreen,
  toggleFullscreen,
  columns,
  visible,
  setVisible,
  settings,
  setSettings,
}: {
  refresh: () => void;
  canRefresh?: boolean;
  loading?: boolean;
  cardView?: boolean;
  selectionColumn?: {visible:boolean;toggle:()=>void};
  density: Density;
  setDensity: (v: Density) => void;
  fullscreen: boolean;
  toggleFullscreen: () => void;
  columns: { key: string; label: string }[];
  visible: string[];
  setVisible: Dispatch<SetStateAction<string[]>>;
  settings: TableSettings;
  setSettings: Dispatch<SetStateAction<TableSettings>>;
}) {
  const { t } = useTranslation();
  const toolbar = useRef<HTMLDivElement>(null);
  const popoverGroup = useId();
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !toolbar.current?.contains(event.target)) {
        toolbar.current?.querySelector<HTMLDetailsElement>("details[open]")?.removeAttribute("open");
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);
  const FullscreenControlIcon = fullscreen ? MinimizeIcon : FullscreenIcon;
  const allColumnsVisible = columns.every((column) => visible.includes(column.key)) &&
    (selectionColumn?.visible ?? true);
  const someColumnsVisible = visible.length > 0 || Boolean(selectionColumn?.visible);
  return (
    <div data-testid="management-toolbar" className="ms-auto flex flex-wrap items-center justify-end gap-2" ref={toolbar}>
      {canRefresh && <button
        aria-busy={loading}
        aria-label={t("common.refresh")}
        className={buttonClass}
        disabled={loading}
        onClick={refresh}
        title={t("common.refresh")}
        type="button"
      >
        <RefreshCwIcon aria-hidden="true" className="size-3.5" />
      </button>}
      {!cardView && <details className="relative" name={popoverGroup}>
        <summary
          className={`${buttonClass} cursor-pointer list-none`}
          aria-label={t("table.density")}
          role="button"
        >
          <RowsIcon aria-hidden="true" className="size-3.5" />
        </summary>
        <div className="absolute end-0 z-40 mt-2 w-28 rounded-md border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
          {(["compact", "default", "loose"] as const).map((item) => (
            <button
              className={`block h-6 w-full rounded text-sm ${density === item ? "bg-brand-500 text-white" : "hover:bg-gray-100 dark:hover:bg-white/5"}`}
              key={item}
              onClick={() => setDensity(item)}
              type="button"
            >
              {t(`table.${item}`)}
            </button>
          ))}
        </div>
      </details>}
      <button
        aria-label={t(fullscreen ? "table.exitFullscreen" : "table.fullscreen")}
        className={buttonClass}
        onClick={toggleFullscreen}
        title={t(fullscreen ? "table.exitFullscreen" : "table.fullscreen")}
        type="button"
      >
        <FullscreenControlIcon aria-hidden="true" className="size-3.5" />
      </button>
      {!cardView && <>
        <details className="relative" name={popoverGroup}>
          <summary
            className={`${buttonClass} cursor-pointer list-none`}
            aria-label={t("table.columns")}
            role="button"
          >
            <ColumnsIcon aria-hidden="true" className="size-3.5" />
          </summary>
          <div className="absolute end-0 z-40 mt-2 w-54 rounded-md border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
            <p className="mb-2 text-sm font-semibold">
              {t("table.visibleColumns")}
            </p>
            <div className="mb-1 border-b border-gray-200 px-2 pb-2 dark:border-gray-700">
              <Checkbox
                label={t("pc.system.common.selectAll")}
                checked={allColumnsVisible}
                indeterminate={someColumnsVisible && !allColumnsVisible}
                onChange={(checked) => {
                  setVisible(checked ? columns.map((column) => column.key) : []);
                  if (selectionColumn && selectionColumn.visible !== checked) selectionColumn.toggle();
                }}
              />
            </div>
            {selectionColumn && (
              <div className="rounded px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-white/5">
                <Checkbox label={t("managementValidation.selection")} checked={selectionColumn.visible} onChange={selectionColumn.toggle} />
              </div>
            )}
            {columns.map((column) => (
              <div
                className="rounded px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-white/5"
                key={column.key}
              >
                <Checkbox
                  label={t(column.label)}
                  checked={visible.includes(column.key)}
                  onChange={() =>
                    setVisible((current) =>
                      current.includes(column.key)
                        ? current.filter((key) => key !== column.key)
                        : [...current, column.key],
                    )
                  }
                />
              </div>
            ))}
          </div>
        </details>
        <details className="relative" name={popoverGroup}>
          <summary
            className={`${buttonClass} cursor-pointer list-none`}
            aria-label={t("table.style")}
            role="button"
          >
            <Settings2Icon aria-hidden="true" className="size-3.5" />
          </summary>
          <div className="absolute end-0 z-40 mt-2 w-44 rounded-md border border-gray-200 bg-white p-2 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900">
            <p className="mb-2 text-sm font-semibold">{t("table.style")}</p>
            {(["bordered", "striped", "sticky"] as const).map((setting) => (
              <label
                className="flex items-center justify-between gap-3 py-1 text-sm"
                key={setting}
              >
                {t(`table.${setting}`)}
                <Switch
                  checked={settings[setting]}
                  onChange={(checked) =>
                    setSettings((current) => ({
                      ...current,
                      [setting]: checked,
                    }))
                  }
                />
              </label>
            ))}
          </div>
        </details>
      </>}
    </div>
  );
}
