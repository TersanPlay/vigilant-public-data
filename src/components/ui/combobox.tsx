import * as React from "react"
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

type Choice = { value: string; label: string; disabled?: boolean }
type ComboboxProps = { options: Choice[]; value?: string; onValueChange: (value: string) => void; placeholder?: string; searchPlaceholder?: string; emptyText?: string; disabled?: boolean; className?: string }

function Combobox({ options, value, onValueChange, placeholder = "Selecione uma opção", searchPlaceholder = "Buscar…", emptyText = "Nenhum resultado.", disabled, className }: ComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const selected = options.find((option) => option.value === value)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className={cn("ui-combobox-trigger", className)}>
          <span className="ui-combobox-value">{selected?.label ?? placeholder}</span>
          <ChevronsUpDownIcon data-icon="inline-end" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="ui-combobox-popover">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem key={option.value} value={option.label} disabled={option.disabled} onSelect={() => { onValueChange(option.value); setOpen(false) }}>
                  <CheckIcon aria-hidden="true" className={cn("ui-combobox-check", value === option.value ? "is-selected" : "")} />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export { Combobox, type Choice as ComboboxOption }
