import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import Input from "@/components/form/input/InputField";
import { EyeCloseIcon, EyeIcon } from "@/icons";

type Props = Omit<ComponentProps<typeof Input>, "type"> & {
  visible: boolean;
  toggleVisibility: () => void;
};

export default function AuthPasswordInput({
  visible,
  toggleVisibility,
  ...input
}: Props) {
  const { t } = useTranslation();
  const Icon = visible ? EyeIcon : EyeCloseIcon;
  const label = t(
    visible ? "auth.hideLoginPassword" : "auth.showLoginPassword",
  );

  return (
    <div className="relative">
      <Input
        {...input}
        aria-invalid={input.error || undefined}
        className={`rounded-sm! ps-2.75! pe-10! [&::-ms-reveal]:hidden ${input.className || ""}`}
        type={visible ? "text" : "password"}
      />
      <button
        type="button"
        disabled={input.disabled}
        aria-label={label}
        aria-controls={input.id}
        aria-pressed={visible}
        className="absolute end-0.25 top-1 grid size-9 place-items-center rounded-md text-gray-500 hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-400"
        onClick={toggleVisibility}
      >
        <Icon aria-hidden="true" className="size-4 fill-current" />
      </button>
    </div>
  );
}
