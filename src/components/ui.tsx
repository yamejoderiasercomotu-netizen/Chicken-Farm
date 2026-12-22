import clsx from 'clsx'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { forwardRef } from 'react'

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('rounded-2xl border border-cream-200 bg-cream-50 p-4 sm:p-5 shadow-sm', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-forest-700">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: ReactNode; hint?: string; tone?: 'default' | 'warn' | 'alert' }) {
  return (
    <div className={clsx('rounded-2xl border p-4 shadow-sm',
      tone === 'alert' ? 'border-alert-500/40 bg-orange-50' : tone === 'warn' ? 'border-warn-500/40 bg-amber-50' : 'border-cream-200 bg-cream-50')}>
      <div className="text-xs font-medium uppercase tracking-wide text-earth-700">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-forest-900">{value}</div>
      {hint && <div className="mt-1 text-xs text-earth-700">{hint}</div>}
    </div>
  )
}

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'alert'; children: ReactNode }) {
  return (
    <div role={tone === 'alert' ? 'alert' : 'status'} className={clsx('rounded-xl border px-3 py-2 text-sm',
      tone === 'alert' ? 'border-alert-500/40 bg-orange-50 text-alert-500'
        : tone === 'warn' ? 'border-warn-500/40 bg-amber-50 text-warn-500'
          : 'border-olive-300 bg-olive-50 text-olive-700')}>
      {children}
    </div>
  )
}

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  return (
    <button
      {...p}
      className={clsx(
        'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition disabled:opacity-50',
        variant === 'primary' && 'bg-olive-700 text-cream-50 hover:bg-forest-700',
        variant === 'secondary' && 'border border-cream-200 bg-cream-100 text-forest-900 hover:bg-cream-200',
        variant === 'danger' && 'border border-alert-500/40 text-alert-500 hover:bg-orange-50',
        className,
      )}
    />
  )
}

const inputCls = 'w-full min-h-10 rounded-xl border border-cream-200 bg-white px-3 text-sm text-forest-900 focus:outline-none focus:ring-2 focus:ring-olive-500'

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-forest-700">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-earth-700">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-alert-500">{error}</span>}
    </label>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) => (
  <input ref={ref} {...p} className={clsx(inputCls, p.className)} />
))
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>((p, ref) => (
  <select ref={ref} {...p} className={clsx(inputCls, p.className)} />
))
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>((p, ref) => (
  <textarea ref={ref} {...p} className={clsx(inputCls, 'py-2', p.className)} rows={2} />
))
