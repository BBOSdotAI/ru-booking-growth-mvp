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
    default: 'border border-[#14161a] bg-[#14161a] text-[#faf9f6] hover:opacity-90',
    secondary: 'border border-[#e5e3dc] bg-[#f2f1ec] text-[#14161a] hover:bg-[#e8e6de]',
    outline: 'border border-[#e5e3dc] bg-white text-[#14161a] hover:bg-[#faf9f6] hover:border-[#d4d1c7]',
    ghost: 'border border-transparent text-[#5c616b] hover:bg-[#f2f1ec] hover:text-[#14161a]',
    destructive: 'border border-[#e5e3dc] bg-[#fee2e2] text-[#b91c1c] hover:opacity-90'
  };
  const sizes = {
    default: 'h-9 px-3.5 py-2 text-xs',
    sm: 'h-8 px-2.5 text-xs',
    lg: 'h-10 px-5 text-sm',
    icon: 'h-8 w-8'
  };
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2563eb] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
        variants[variant] || variants.default,
        sizes[size] || sizes.default,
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
        'sc-surface rounded-xl bg-white text-[#14161a]',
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
    <div className={cn('flex flex-col space-y-1 p-4 sm:p-5', className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...props }) {
  return (
    <h3 className={cn('font-display font-semibold leading-snug tracking-tight text-[#14161a]', className)} {...props}>
      {children}
    </h3>
  );
}

export function CardDescription({ className, children, ...props }) {
  return (
    <p className={cn('text-xs sm:text-[13px] text-[#5c616b] leading-relaxed', className)} {...props}>
      {children}
    </p>
  );
}

export function CardContent({ className, children, ...props }) {
  return (
    <div className={cn('p-4 sm:p-5 pt-0', className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...props }) {
  return (
    <div className={cn('flex items-center p-4 sm:p-5 pt-0', className)} {...props}>
      {children}
    </div>
  );
}

export function Badge({ className, variant = 'default', dot = false, children, ...props }) {
  const variants = {
    default: 'border-[#14161a] bg-[#14161a] text-[#faf9f6]',
    secondary: 'border-[#e5e3dc] bg-[#f2f1ec] text-[#5c616b]',
    outline: 'border-[#e5e3dc] bg-white text-[#5c616b]',
    success: 'border-[#e5e3dc] bg-white text-[#087868]',
    warning: 'border-[#e5e3dc] bg-[#fef3c7] text-[#92400e]',
    danger: 'border-[#e5e3dc] bg-[#fee2e2] text-[#b91c1c]',
    info: 'border-[#e5e3dc] bg-[#f2f1ec] text-[#2563eb]',
    violet: 'border-[#e5e3dc] bg-[#f2f1ec] text-[#2563eb]'
  };
  const showDot = dot || variant === 'success' || variant === 'warning';
  const dotColor = variant === 'success' ? 'bg-[#087868]' : variant === 'warning' ? 'bg-[#92400e]' : 'bg-[#2563eb]';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap',
        variants[variant] || variants.outline,
        className
      )}
      {...props}
    >
      {showDot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotColor)} />}
      {children}
    </span>
  );
}

export function Input({ className, ...props }) {
  return (
    <input
      className={cn(
        'flex h-9 w-full rounded-lg border border-[#e5e3dc] bg-white px-3 py-1 text-xs sm:text-sm text-[#14161a] transition-colors placeholder:text-[#858078] focus-visible:outline-none focus-visible:border-[#2563eb] focus-visible:ring-1 focus-visible:ring-[#2563eb] disabled:cursor-not-allowed disabled:opacity-50',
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
        'flex h-9 w-full rounded-lg border border-[#e5e3dc] bg-white px-3 py-1 text-xs sm:text-sm text-[#14161a] transition-colors focus-visible:outline-none focus-visible:border-[#2563eb] focus-visible:ring-1 focus-visible:ring-[#2563eb]',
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
        'shrink-0 bg-[#e5e3dc]',
        orientation === 'horizontal' ? 'h-[1px] w-full' : 'h-full w-[1px]',
        className
      )}
    />
  );
}

export function Table({ className, flush = false, children }) {
  return (
    <div
      className={cn(
        'relative w-full overflow-x-auto bg-white',
        flush ? '' : 'rounded-xl border border-[#e5e3dc]'
      )}
    >
      <table className={cn('w-full caption-bottom text-[13px]', className)}>{children}</table>
    </div>
  );
}

export function TableHeader({ className, children }) {
  return <thead className={cn('bg-[#faf9f6] [&_tr]:border-b border-[#e5e3dc]', className)}>{children}</thead>;
}

export function TableBody({ className, children }) {
  return <tbody className={cn('bg-white divide-y divide-[#e5e3dc]', className)}>{children}</tbody>;
}

export function TableRow({ className, children, ...props }) {
  return (
    <tr
      className={cn('transition-colors hover:bg-[#faf9f6]', className)}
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
        'h-9 px-3.5 text-left align-middle text-[11px] font-medium uppercase tracking-[0.06em] text-[#5c616b] whitespace-nowrap',
        className
      )}
    >
      {children}
    </th>
  );
}

export function TableCell({ className, children, ...props }) {
  return (
    <td className={cn('px-3.5 py-2.5 align-middle text-[13px] text-[#14161a]', className)} {...props}>
      {children}
    </td>
  );
}
