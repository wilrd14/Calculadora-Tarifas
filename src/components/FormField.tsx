import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

export const inputClassName =
  "w-full min-w-0 rounded-lg border border-control bg-bg px-3 py-2 text-sm text-text placeholder:text-text-faint focus:border-accent focus:ring-1 focus:ring-accent";

interface FormFieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
  className?: string;
}

export function FormField({ label, htmlFor, error, children, className }: FormFieldProps) {
  const errorId = `${htmlFor}-error`;
  let control = children;
  if (error && isValidElement(children)) {
    const element = children as ReactElement<{ "aria-invalid"?: boolean; "aria-describedby"?: string }>;
    control = cloneElement(element, {
      "aria-invalid": true,
      "aria-describedby": [element.props["aria-describedby"], errorId].filter(Boolean).join(" "),
    });
  }

  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-[13px] font-bold text-text">
        {label}
      </label>
      {control}
      {error && <p id={errorId} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="text-lg font-bold text-text">{children}</h2>;
}
