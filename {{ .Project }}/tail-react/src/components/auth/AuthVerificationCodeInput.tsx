import type { ClipboardEvent, ComponentProps } from "react";
import Input from "@/components/form/input/InputField";

type Props = Omit<ComponentProps<typeof Input>, "onChange" | "value"> & {
  compact?: boolean;
  hiddenHint?: boolean;
  value: string;
  onChange: (value: string) => void;
};

export default function AuthVerificationCodeInput({
  value,
  onChange,
  name = "verification_code",
  className = "",
  compact = false,
  hiddenHint = false,
  hint,
  ...props
}: Props) {
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? start;
    const digits = event.clipboardData.getData("text/plain").replace(/\D/g, "");
    const inserted = digits.slice(0, 6 - value.length + end - start);
    if (!inserted) return;
    onChange(value.slice(0, start) + inserted + value.slice(end));
    requestAnimationFrame(() => {
      if (document.activeElement === input) {
        const caret = start + inserted.length;
        input.setSelectionRange(caret, caret);
      }
    });
  }

  const hintID = hiddenHint && hint ? `${props.id}-error` : undefined;
  return (
    <>
      <Input
        {...props}
        aria-describedby={hintID || props["aria-describedby"]}
        aria-invalid={props.error || undefined}
        autoComplete="one-time-code"
        className={`verification-code-control font-mono rounded-sm! ps-5! pe-2! text-center text-[1.4375rem]! leading-[1.8125rem]! tracking-[0.75rem] tabular-nums ${props.error ? "bg-error-50 shadow-[0_0_0_1px_var(--color-error-500)] dark:bg-error-500/10" : ""} ${compact ? "h-10! max-w-50" : "h-12!"} ${className}`}
        hint={hiddenHint ? undefined : hint}
        inputMode="numeric"
        name={name}
        onChange={(event) =>
          onChange(event.target.value.replace(/\D/g, "").slice(0, 6))
        }
        onPaste={paste}
        placeholder="000000"
        value={value}
      />
      {hintID && (
        <span className="sr-only" id={hintID} role="alert">
          {hint}
        </span>
      )}
    </>
  );
}
