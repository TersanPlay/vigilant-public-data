import * as React from "react"
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

type MultiSelectOption = { value: string; label: string; disabled?: boolean }
type MultiSelectProps = { options: MultiSelectOption[]; value: string[]; onValueChange: (value: string[]) => void; placeholder?: string; searchPlaceholder?: string; emptyText?: string; disabled?: boolean; className?: string }

function MultiSelect({ options, value, onValueChange, placeholder = "Selecione opções", searchPlaceholder = "Buscar…", emptyText = "Nenhum resultado.", disabled, className }: MultiSelectProps) {
  const [open, setOpen] = React.useState(false)
  const selectedLabels = options.filter((option) => value.includes(option.value)).map((option) => option.label)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-expanded={open} disabled={disabled} className={cn("ui-multiselect-trigger", className)}>
          <span className="ui-multiselect-value">{selectedLabels.length ? selectedLabels.join(", ") : placeholder}</span>
          <ChevronsUpDownIcon data-icon="inline-end" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="ui-multiselect-popover">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const selected = value.includes(option.value)
                return <CommandItem key={option.value} value={option.label} disabled={option.disabled} aria-selected={selected} onSelect={() => onValueChange(selected ? value.filter((item) => item !== option.value) : [...value, option.value])}>
                  <CheckIcon aria-hidden="true" className={cn("ui-combobox-check", selected ? "is-selected" : "")} />
                  {option.label}
                </CommandItem>
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export { MultiSelect, type MultiSelectOption }
