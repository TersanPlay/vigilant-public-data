import type { CSSProperties } from 'react'
import { cn } from 'cn'

export type MonthlyBarChartItem = {
  id: string
  label: string
  value: number | null
  description: string
  disabled?: boolean
}

type MonthlyBarChartProps = {
  items: MonthlyBarChartItem[]
  ariaLabel: string
  formatValue: (value: number) => string
  selectedId?: string | null
  onSelect?: (item: MonthlyBarChartItem) => void
  className?: string
  itemClassName?: string
}

function MonthlyBarChart({ items, ariaLabel, formatValue, selectedId = null, onSelect, className, itemClassName }: MonthlyBarChartProps) {
  const maxValue = Math.max(1, ...items.map((item) => item.value ?? 0))

  return <div className={cn('monthly-bar-chart', className)} role="group" aria-label={ariaLabel}>
    {items.map((item) => {
      const selected = selectedId === item.id
      const disabled = item.disabled || item.value === null
      const valueLabel = item.value === null ? '—' : formatValue(item.value)
      const height = item.value === null ? 0 : Math.max(4, item.value / maxValue * 100)
      return <button
        key={item.id}
        type="button"
        className={cn('monthly-bar-chart-button', itemClassName)}
        style={{ '--bar-height': `${height}%` } as CSSProperties}
        disabled={disabled}
        aria-pressed={onSelect ? selected : undefined}
        aria-label={`${item.label}: ${item.description}`}
        title={item.description}
        onClick={() => onSelect?.(item)}
      >
        <span className="monthly-bar-chart-value">{valueLabel}</span>
        <span className="monthly-bar-chart-track"><i/></span>
        <span className="monthly-bar-chart-label">{item.label}</span>
      </button>
    })}
  </div>
}

export { MonthlyBarChart }
