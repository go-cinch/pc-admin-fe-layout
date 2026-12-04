import type { ReactNode, KeyboardEventHandler } from "react";

interface ButtonProps {
  "aria-label"?: string;
  "aria-keyshortcuts"?: string;
  onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
  "data-testid"?: string;
  type?: "button" | "submit" | "reset";
  children: ReactNode; // Button text or content
  size?: "compact" | "sm" | "md";
  variant?: "primary" | "outline" | "danger"; // Button variant
  startIcon?: ReactNode; // Icon before the text
  endIcon?: ReactNode; // Icon after the text
  onClick?: () => void; // Click handler
  disabled?: boolean; // Disabled state
  className?: string; // Disabled state
}

const Button: React.FC<ButtonProps> = ({
  children,
  "data-testid": dataTestID,
  "aria-label": ariaLabel,
  "aria-keyshortcuts": ariaKeyShortcuts,
  onKeyDown,
  type,
  size = "md",
  variant = "primary",
  startIcon,
  endIcon,
  onClick,
  className = "",
  disabled = false,
}) => {
  // Size Classes
  const sizeClasses = {
    compact: "h-8 rounded-md px-3.5 text-sm",
    sm: "px-4 py-3 text-sm",
    md: "px-5 py-3.5 text-sm",
  };

  // Variant Classes
  const variantClasses = {
    danger:
      "bg-white text-error-500 ring-1 ring-inset ring-error-500 hover:bg-error-50 dark:bg-gray-800 dark:text-error-400 dark:ring-error-500",
    primary:
      "bg-brand-500 text-white shadow-theme-xs hover:bg-brand-600 disabled:bg-brand-300",
    outline:
      "bg-white text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/3 dark:hover:text-gray-300",
  };

  return (
    <button
      type={type}
      data-testid={dataTestID}
      aria-label={ariaLabel}
      aria-keyshortcuts={ariaKeyShortcuts}
      onKeyDown={onKeyDown}
      className={`inline-flex items-center justify-center gap-2 font-medium transition ${size === "compact" ? "" : "rounded-lg"} ${className} ${
        sizeClasses[size]
      } ${variantClasses[variant]} ${
        disabled ? "cursor-not-allowed opacity-50" : ""
      }`}
      onClick={onClick}
      disabled={disabled}
    >
      {startIcon && <span className="flex items-center">{startIcon}</span>}
      {children}
      {endIcon && <span className="flex items-center">{endIcon}</span>}
    </button>
  );
};

export default Button;
