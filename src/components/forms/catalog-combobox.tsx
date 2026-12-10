"use client";

import { ChevronDown } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

import { inputClass } from "@/components/form-fields";

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export interface CatalogComboboxProps {
  id: string;
  name: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: readonly string[];
  otherLabel: string;
  placeholder: string;
  maxLength?: number;
  /** Patrón HTML y su explicación (se muestra como motivo si no se cumple). */
  pattern?: string;
  title?: string;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

/**
 * Combobox accesible con búsqueda filtrada, navegación con flechas y Enter,
 * y opción libre ("Otra marca" / "Otro modelo") para capturar valores fuera de catálogo.
 */
export function CatalogCombobox({
  id,
  name,
  value,
  onChange,
  options,
  otherLabel,
  placeholder,
  maxLength = 40,
  pattern,
  title,
  required = false,
  invalid = false,
  describedBy,
}: CatalogComboboxProps) {
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [freeTextMode, setFreeTextMode] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const hasCatalog = options.length > 0;

  const filtered = useMemo(() => {
    if (!hasCatalog) return [];
    const q = normalizeSearch(value);
    if (!q) return [...options];
    return options.filter((opt) => normalizeSearch(opt).includes(q));
  }, [hasCatalog, options, value]);

  // Lista visible = opciones filtradas + opción "Otra..." al final
  const totalItems = hasCatalog ? filtered.length + 1 : 0;
  const isDropdownVisible = open && hasCatalog && !freeTextMode;

  function selectOption(option: string) {
    onChange(option);
    setOpen(false);
    setActiveIndex(-1);
  }

  function selectOther() {
    setFreeTextMode(true);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!hasCatalog || freeTextMode) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(totalItems - 1);
      } else {
        setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
      }
    } else if (
      event.key === "Enter" &&
      open &&
      activeIndex < 0 &&
      value.trim() &&
      filtered.length > 0
    ) {
      // Sin opción resaltada, Enter toma la primera coincidencia ("toyo" → "Toyota").
      event.preventDefault();
      selectOption(filtered[0]);
    } else if (event.key === "Enter" && open && activeIndex >= 0) {
      event.preventDefault();
      if (activeIndex < filtered.length) {
        selectOption(filtered[activeIndex]);
      } else {
        selectOther();
      }
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const activeDescendant =
    isDropdownVisible && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        role={hasCatalog ? "combobox" : undefined}
        aria-expanded={hasCatalog ? isDropdownVisible : undefined}
        aria-controls={hasCatalog ? listboxId : undefined}
        aria-autocomplete={hasCatalog ? "list" : undefined}
        aria-activedescendant={activeDescendant}
        autoComplete="off"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          if (freeTextMode && event.target.value === "") {
            setFreeTextMode(false);
          }
          if (hasCatalog && !freeTextMode) {
            setOpen(true);
            setActiveIndex(-1);
          }
        }}
        onFocus={() => {
          if (hasCatalog && !freeTextMode) {
            setOpen(true);
          }
        }}
        onBlur={() => {
          // Espera un tick para que el clic/mousedown en la opción se ejecute antes de cerrar.
          window.setTimeout(() => {
            setOpen(false);
            setActiveIndex(-1);
          }, 120);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        maxLength={maxLength}
        pattern={pattern}
        title={title}
        required={required}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={`${inputClass} ${hasCatalog ? "pr-10" : ""}`}
      />

      {hasCatalog && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={isDropdownVisible ? "Ocultar opciones" : "Mostrar opciones"}
          onMouseDown={(event) => {
            event.preventDefault();
            setFreeTextMode(false);
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="text-ink-muted hover:text-ink absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg"
        >
          <ChevronDown
            className={`size-4 transition-transform duration-150 ${isDropdownVisible ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      )}

      {isDropdownVisible && (
        <ul
          id={listboxId}
          role="listbox"
          className="border-line absolute right-0 left-0 z-30 mt-1 max-h-52 overflow-y-auto rounded-xl border bg-white py-1 shadow-[0_8px_24px_rgb(15_36_51/0.14)]"
        >
          {filtered.map((option, index) => {
            const isActive = index === activeIndex;
            const isSelected = normalizeSearch(option) === normalizeSearch(value);
            return (
              <li
                key={option}
                id={`${listboxId}-opt-${index}`}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(event) => {
                  event.preventDefault();
                  selectOption(option);
                }}
                className={`flex min-h-11 cursor-pointer items-center px-3.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-brand/10 text-brand font-bold"
                    : isSelected
                      ? "bg-surface text-brand font-bold"
                      : "text-ink hover:bg-surface"
                }`}
              >
                {option}
              </li>
            );
          })}
          <li
            id={`${listboxId}-opt-${filtered.length}`}
            role="option"
            aria-selected={false}
            onMouseDown={(event) => {
              event.preventDefault();
              selectOther();
            }}
            className={`border-line text-brand-accent flex min-h-11 cursor-pointer items-center border-t px-3.5 text-sm font-bold transition-colors ${
              activeIndex === filtered.length ? "bg-brand/10" : "hover:bg-surface"
            }`}
          >
            {otherLabel}
          </li>
        </ul>
      )}
    </div>
  );
}
