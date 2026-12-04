export function restoreTreeActionFocus(button: HTMLButtonElement) {
  const { activeElement, body } = button.ownerDocument;
  if (activeElement !== body && activeElement !== button) return;
  const target = button.disabled
    ? button.parentElement?.querySelector<HTMLButtonElement>("button[aria-pressed]")
    : button;
  target?.focus({ preventScroll: true });
}
