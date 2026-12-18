import * as React from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import type { DateRange } from "react-day-picker"
import { CalendarIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "cn"

type DatePickerProps = { value?: Date; onValueChange: (value?: Date) => void; placeholder?: string; disabled?: boolean; className?: string }
type DateRangePickerProps = { value?: DateRange; onValueChange: (value?: DateRange) => void; placeholder?: string; disabled?: boolean; className?: string; ariaLabel?: string }

function DatePicker({ value, onValueChange, placeholder = "Escolha uma data", disabled, className }: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button type="button" variant="outline" disabled={disabled} className={cn("ui-date-picker-trigger", className)}><CalendarIcon data-icon="inline-start" aria-hidden="true"/><span>{value ? format(value, "dd 'de' MMMM 'de' yyyy", { locale: ptBR }) : placeholder}</span></Button></PopoverTrigger><PopoverContent align="start" className="ui-date-picker-popover"><Calendar mode="single" selected={value} onSelect={(date) => { onValueChange(date); if (date) setOpen(false) }} locale={ptBR} autoFocus/></PopoverContent></Popover>
}

function DateRangePicker({ value, onValueChange, placeholder = "Escolha um período", disabled, className, ariaLabel }: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false)
  const label = value?.from ? value.to ? `${format(value.from, "dd/MM/yyyy")} – ${format(value.to, "dd/MM/yyyy")}` : format(value.from, "dd/MM/yyyy") : placeholder
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Button type="button" variant="outline" disabled={disabled} aria-label={ariaLabel} className={cn("ui-date-picker-trigger", className)}><CalendarIcon data-icon="inline-start" aria-hidden="true"/><span>{label}</span></Button></PopoverTrigger><PopoverContent align="start" side="bottom" sideOffset={6} collisionPadding={12} avoidCollisions className="ui-date-picker-popover ui-date-range-popover"><Calendar mode="range" selected={value} onSelect={(range) => { onValueChange(range); if (range?.from && range.to) setOpen(false) }} locale={ptBR} numberOfMonths={1} autoFocus/></PopoverContent></Popover>
}

export { DatePicker, DateRangePicker }
