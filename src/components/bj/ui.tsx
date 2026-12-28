"use client";

import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

export const cx = (...parts: (string | false | null | undefined)[]) => twMerge(...parts);
export const signed = (n: number, digits?: number) => {
  const s = digits === undefined ? String(Math.abs(Math.round(n * 100) / 100)) : Math.abs(n).toFixed(digits);
  return n > 0 ? `+${s}` : n < 0 ? `−${s}` : s;
};
export const units = (n: number) => `${Math.round(n * 100) / 100}`;
export const percent = (n: number | null, digits = 1) => (n === null ? "–" : `${n.toFixed(digits)}%`);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "cut" | "chalk" | "line" | "quiet" };

export function Button({ tone = "line", className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition duration-150 ease-out select-none active:scale-[0.96] disabled:pointer-events-none disabled:opacity-35",
        tone === "cut" && "bg-cut text-ink hover:brightness-105",
        tone === "chalk" && "bg-chalk text-ink hover:bg-white",
        tone === "line" && "bg-white/10 text-chalk hover:bg-white/16",
        tone === "quiet" && "text-chalk/85 hover:bg-white/10 hover:text-chalk",
        className,
      )}
    />
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet scroll-slim"
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id={id} className="font-display text-2xl font-semibold">
            {title}
          </h2>
          <Button tone="quiet" className="-mr-2 px-3" onClick={onClose}>
            Close
          </Button>
        </div>
        {open && children}
      </div>
    </dialog>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-4 rounded-lg py-1.5 text-left transition disabled:opacity-50"
    >
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-chalk/70">{hint}</span>}
      </span>
      <span
        aria-hidden
        className={cx("relative h-7 w-12 flex-none rounded-full transition-colors duration-200", checked ? "bg-cut" : "bg-white/20")}
      >
        <span
          className={cx(
            "absolute top-1 left-1 size-5 rounded-full transition-transform duration-200 ease-settle",
            checked ? "translate-x-5 bg-ink" : "bg-white",
          )}
        />
      </span>
    </button>
  );
}

export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="py-2 disabled:opacity-50">
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex gap-1 rounded-xl bg-black/25 p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={cx(
              "min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold transition duration-150 active:scale-[0.97]",
              o.value === value ? "bg-chalk text-ink" : "text-chalk/80 hover:bg-white/10",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group/tip relative inline-block" tabIndex={0}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-52 translate-y-1 rounded-lg bg-ink px-3 py-2 text-sm leading-snug font-normal text-chalk opacity-0 shadow-lg transition duration-150 group-hover/tip:translate-y-0 group-hover/tip:opacity-100 group-focus/tip:translate-y-0 group-focus/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="anim-rise flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/25 px-4 py-3">
      <p className="max-w-prose">{children}</p>
      {action}
    </div>
  );
}

export function Meter({ have, target, label }: { have: number; target: number; label: string }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-4 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-chalk/80">
          {have} of {target}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-black/30">
        <div
          className="h-full origin-left rounded-full bg-cut transition-transform duration-700 ease-out"
          style={{ transform: `scaleX(${Math.min(1, have / target)})` }}
        />
      </div>
    </div>
  );
}

export function NameForm({ initial, busy, label, onSave }: { initial: string; busy?: boolean; label: string; onSave: (name: string) => void }) {
  const id = useId();
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(String(new FormData(e.currentTarget).get("name") ?? ""));
      }}
    >
      <label htmlFor={id} className="flex-1">
        <span className="mb-1.5 block text-sm font-medium">Display name</span>
        <input
          id={id}
          name="name"
          key={initial}
          defaultValue={initial}
          maxLength={24}
          required
          autoComplete="nickname"
          className="h-12 w-full rounded-xl bg-black/30 px-4 text-base"
        />
      </label>
      <Button type="submit" tone="chalk" disabled={busy}>
        {busy ? "Saving…" : label}
      </Button>
    </form>
  );
}
