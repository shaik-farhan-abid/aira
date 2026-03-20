import React, { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { Check, X, ChevronDown, Loader2 } from "lucide-react";

// --- BUTTON ---
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "glass";
  size?: "sm" | "default" | "lg" | "icon";
  isLoading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", isLoading, children, disabled, ...props }, ref) => {
    const base = "inline-flex items-center justify-center rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]";

    const variants = {
      default:
        "bg-gradient-to-r from-primary to-indigo-500 text-white shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/30 hover:-translate-y-0.5 border border-primary/20",
      secondary:
        "bg-secondary text-secondary-foreground border border-border hover:bg-secondary/70 hover:border-border",
      outline:
        "border-2 border-border bg-transparent hover:bg-secondary hover:border-border/80 text-foreground",
      ghost:
        "bg-transparent hover:bg-secondary text-muted-foreground hover:text-foreground",
      destructive:
        "bg-destructive/10 text-destructive hover:bg-destructive/20 border border-destructive/25",
      glass:
        "bg-secondary/60 backdrop-blur-md border border-border hover:bg-secondary text-foreground",
    };

    const sizes = {
      sm: "h-9 px-4 text-xs",
      default: "h-10 px-5 py-2",
      lg: "h-12 px-7 text-base",
      icon: "h-10 w-10",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      >
        {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

// --- INPUT ---
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  error?: string;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, icon, error, ...props }, ref) => (
    <div className="relative w-full">
      {icon && (
        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
          {icon}
        </div>
      )}
      <input
        ref={ref}
        className={cn(
          "flex w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm text-foreground shadow-sm transition-all duration-150 placeholder:text-muted-foreground",
          "focus:border-primary/60 focus:outline-none focus:ring-3 focus:ring-primary/12",
          "hover:border-border/80",
          "disabled:cursor-not-allowed disabled:opacity-50",
          icon && "pl-10",
          error && "border-destructive/60 focus:border-destructive focus:ring-destructive/10",
          className
        )}
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-destructive font-medium">{error}</p>}
    </div>
  )
);
Input.displayName = "Input";

// --- TEXTAREA ---
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
}
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => (
    <div className="relative w-full">
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[120px] w-full rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground shadow-sm transition-all duration-150 placeholder:text-muted-foreground resize-y",
          "focus:border-primary/60 focus:outline-none focus:ring-3 focus:ring-primary/12",
          "hover:border-border/80",
          "disabled:cursor-not-allowed disabled:opacity-50",
          error && "border-destructive/60 focus:border-destructive focus:ring-destructive/10",
          className
        )}
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-destructive font-medium">{error}</p>}
    </div>
  )
);
Textarea.displayName = "Textarea";

// --- SELECT ---
export function Select({
  value,
  onChange,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string }[];
  className?: string;
}) {
  return (
    <div className="relative w-full">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "flex w-full appearance-none rounded-xl border border-border bg-card px-4 py-2.5 pr-10 text-sm text-foreground shadow-sm transition-all duration-150",
          "focus:border-primary/60 focus:outline-none focus:ring-3 focus:ring-primary/12",
          "hover:border-border/80",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-popover text-foreground">
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
    </div>
  );
}

// --- CARD ---
export function Card({
  className,
  children,
  hover = false,
}: {
  className?: string;
  children: React.ReactNode;
  hover?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card p-6",
        "shadow-[0_1px_2px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.06)]",
        hover &&
          "transition-all duration-200 cursor-pointer hover:shadow-[0_4px_16px_rgba(0,0,0,0.1)] hover:-translate-y-0.5 hover:border-primary/25",
        className
      )}
    >
      {children}
    </div>
  );
}

// --- BADGE ---
export function Badge({
  children,
  variant = "default",
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "destructive" | "outline";
  className?: string;
}) {
  const variants = {
    default:
      "bg-primary/15 text-primary border-primary/25",
    success:
      "bg-emerald-500/12 text-emerald-600 border-emerald-500/25 .light:text-emerald-700",
    warning:
      "bg-amber-500/12 text-amber-600 border-amber-500/25",
    destructive:
      "bg-destructive/12 text-destructive border-destructive/25",
    outline:
      "bg-transparent text-muted-foreground border-border",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
        variants[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

// --- MODAL ---
export function Modal({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-[0_8px_40px_rgba(0,0,0,0.18)] animate-fade-in-up">
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-secondary/30">
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

// --- SLIDE DRAWER ---
export function Drawer({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md h-full bg-card border-l border-border shadow-[−4px_0_32px_rgba(0,0,0,0.12)] flex flex-col animate-in slide-in-from-right duration-300">
        <div className="flex items-center justify-between border-b border-border px-6 py-5 bg-secondary/30">
          <h3 className="text-lg font-display font-semibold text-foreground">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

// --- TABS ---
export function Tabs({
  tabs,
  activeId,
  onChange,
}: {
  tabs: { id: string; label: string; icon?: React.ReactNode }[];
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex space-x-1 rounded-xl bg-secondary p-1 border border-border overflow-x-auto no-scrollbar">
      {tabs.map((tab) => {
        const isActive = activeId === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            className={cn(
              "flex items-center whitespace-nowrap px-4 py-2 text-sm font-medium rounded-lg transition-all duration-150",
              isActive
                ? "bg-card text-foreground shadow-sm border border-border"
                : "text-muted-foreground hover:text-foreground hover:bg-card/60"
            )}
          >
            {tab.icon && <span className="mr-2">{tab.icon}</span>}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

// --- DATA TABLE ---
export function DataTable({
  columns,
  data,
  isLoading,
}: {
  columns: { header: React.ReactNode; accessor: (row: any) => React.ReactNode }[];
  data: any[];
  isLoading?: boolean;
}) {
  return (
    <div className="w-full overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.05),0_2px_8px_rgba(0,0,0,0.05)]">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-secondary/50">
            <tr>
              {columns.map((col, i) => (
                <th
                  key={i}
                  className="px-6 py-3.5 font-semibold text-xs uppercase tracking-wide text-muted-foreground"
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              [...Array(5)].map((_, i) => (
                <tr key={i} className="animate-pulse">
                  {columns.map((_, j) => (
                    <td key={j} className="px-6 py-4">
                      <div className="h-4 w-24 bg-secondary rounded-md" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-6 py-14 text-center text-muted-foreground text-sm"
                >
                  No data available.
                </td>
              </tr>
            ) : (
              data.map((row, i) => (
                <tr
                  key={i}
                  className="group hover:bg-secondary/40 transition-colors duration-100"
                >
                  {columns.map((col, j) => (
                    <td key={j} className="px-6 py-4 text-foreground/90">
                      {col.accessor(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
