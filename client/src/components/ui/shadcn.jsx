import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function Button({
  className,
  variant = 'default',
  size = 'default',
  type = 'button',
  children,
  ...props
}) {
  const variants = {
    default: 'bg-[#0A2540] text-white shadow-xs hover:bg-[#163859]',
    secondary: 'bg-slate-100 text-[#0A2540] hover:bg-slate-200/80',
    outline: 'border border-slate-200 bg-white text-[#0A2540] shadow-2xs hover:bg-slate-50',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-[#0A2540]',
    destructive: 'bg-red-600 text-white shadow-xs hover:bg-red-700'
  };
  const sizes = {
    default: 'h-9 px-4 py-2 text-sm',
    sm: 'h-8 rounded-lg px-3 text-xs',
    lg: 'h-10 rounded-lg px-5 text-sm',
    icon: 'h-9 w-9'
  };
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'elevated-card rounded-2xl bg-white text-[#0A2540]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...props }) {
  return (
    <div className={cn('flex flex-col space-y-1.5 p-5 sm:p-6', className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...props }) {
  return (
    <h3 className={cn('font-display font-semibold leading-snug tracking-tight text-[#0A2540]', className)} {...props}>
      {children}
    </h3>
  );
}

export function CardDescription({ className, children, ...props }) {
  return (
    <p className={cn('text-sm text-slate-500 leading-relaxed', className)} {...props}>
      {children}
    </p>
  );
}

export function CardContent({ className, children, ...props }) {
  return (
    <div className={cn('p-5 sm:p-6 pt-0', className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...props }) {
  return (
    <div className={cn('flex items-center p-5 sm:p-6 pt-0', className)} {...props}>
      {children}
    </div>
  );
}

export function Badge({ className, variant = 'default', children, ...props }) {
  const variants = {
    default: 'border-transparent bg-[#0A2540] text-white',
    secondary: 'border-slate-200/80 bg-slate-100 text-slate-700',
    outline: 'border-slate-200 text-slate-600 bg-white',
    success: 'border-emerald-200/90 bg-emerald-50 text-emerald-700',
    warning: 'border-amber-200/90 bg-amber-50 text-amber-800',
    danger: 'border-red-200/90 bg-red-50 text-red-700',
    info: 'border-sky-200/90 bg-sky-50 text-sky-700',
    violet: 'border-violet-200/90 bg-violet-50 text-violet-700'
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function Input({ className, ...props }) {
  return (
    <input
      className={cn(
        'flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm text-[#0A2540] shadow-2xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/35 focus-visible:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        'flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm text-[#0A2540] shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/35 focus-visible:border-sky-400',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Separator({ className, orientation = 'horizontal' }) {
  return (
    <div
      className={cn(
        'shrink-0 bg-slate-200/80',
        orientation === 'horizontal' ? 'h-[1px] w-full' : 'h-full w-[1px]',
        className
      )}
    />
  );
}

export function Table({ className, children }) {
  return (
    <div className="relative w-full overflow-x-auto rounded-xl border border-slate-200/80">
      <table className={cn('w-full caption-bottom text-sm', className)}>{children}</table>
    </div>
  );
}

export function TableHeader({ className, children }) {
  return <thead className={cn('bg-slate-50/90 [&_tr]:border-b border-slate-200/80', className)}>{children}</thead>;
}

export function TableBody({ className, children }) {
  return <tbody className={cn('bg-white divide-y divide-slate-100', className)}>{children}</tbody>;
}

export function TableRow({ className, children, ...props }) {
  return (
    <tr
      className={cn('transition-colors hover:bg-slate-50/80', className)}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TableHead({ className, children }) {
  return (
    <th
      className={cn(
        'h-10 px-4 text-left align-middle text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap',
        className
      )}
    >
      {children}
    </th>
  );
}

export function TableCell({ className, children, ...props }) {
  return (
    <td className={cn('px-4 py-3.5 align-middle text-sm text-[#0A2540]', className)} {...props}>
      {children}
    </td>
  );
}
