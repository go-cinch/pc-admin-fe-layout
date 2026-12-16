"use client";
import { useEffect, useRef, useState } from "react";
import { AButton, useAdminText } from "./admin-ui";
export default function RuleListEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const text = useAdminText();
  const [rows, setRows] = useState(() => value.split(/\r?\n/));
  const last = useRef(value);
  useEffect(() => {
    if (last.current !== value) {
      last.current = value;
      setRows(value.split(/\r?\n/));
    }
  }, [value]);
  function publish(next: string[]) {
    setRows(next);
    last.current = next.join("\n");
    onChange(last.current);
  }
  return (
    <div className="space-y-2" data-testid="rule-list-editor">
      {rows.map((row, index) => (
        <div key={index} className="flex items-start gap-2 rounded-lg border border-gray-200 p-2 dark:border-gray-700">
          <textarea
            aria-label={`${label} ${index + 1}`}
            rows={1}
            className="font-mono min-h-10 min-w-0 flex-1 resize-y rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            value={row}
            onChange={(event) =>
              publish(
                rows.map((value, i) =>
                  i === index ? event.target.value : value,
                ),
              )
            }
            onBlur={() =>
              publish(rows.flatMap((value) => value.split(/\r?\n/)))
            }
          />
          <AButton onClick={() => publish(rows.filter((_, i) => i !== index))}>
            {text("system-editor.removeItem", {
              name: `${label} ${index + 1}`,
            })}
          </AButton>
        </div>
      ))}
      <AButton onClick={() => publish([...rows, ""])}>
        {text("system-editor.addItem", { entity: label })}
      </AButton>
    </div>
  );
}
