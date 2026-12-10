# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Paso de Lanchas
**Generated:** 2026-12-02 14:03:32
**Category:** General

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#0F172A` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#334155` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#0369A1` | `--color-accent` |
| On Accent/CTA | `#FFFFFF` | `--color-on-accent` |
| Background | `#F8FAFC` | `--color-background` |
| Foreground | `#020617` | `--color-foreground` |
| Card | `#FFFFFF` | `--color-card` |
| Card Foreground | `#020617` | `--color-card-foreground` |
| Muted | `#E8ECF1` | `--color-muted` |
| Muted Foreground | `#475569` | `--color-muted-foreground` |
| Border | `#E2E8F0` | `--color-border` |
| Destructive | `#DC2626` | `--color-destructive` |
| On Destructive | `#FFFFFF` | `--color-on-destructive` |
| Ring | `#0F172A` | `--color-ring` |

**Color Notes:** High contrast navy + blue

### Typography

- **Heading Font:** Outfit
- **Body Font:** Work Sans
- **Mood:** geometric, modern, clean, balanced, contemporary, versatile
- **Google Fonts:** [Outfit + Work Sans](https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Work+Sans:wght@300;400;500;600;700&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Work+Sans:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #0369A1;
  color: #FFFFFF;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #0F172A;
  border: 2px solid #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #F8FAFC;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #0F172A;
  outline: none;
  box-shadow: 0 0 0 3px #0F172A20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

### Paso de Lanchas Custom Components (Ronda B · 2026-12-04)

#### BoatButton / BoatLink (`src/components/ui/boat-button.tsx`)
- **Uso exclusivo:** acciones principales de formularios (`SubmitButton`) y CTA `"Mostrar mi QR"` en `/pasajero`. Nunca en botones secundarios, de peligro ni en administración.
- **Forma:** popa recta con esquinas redondeadas a la izquierda, proa en punta hacia la derecha (`.boat-hull` con `clip-path: polygon(...)`) y línea de flotación sutil (`bg-sky/35` o `#7be0f0/40`) en una capa `aria-hidden="true"` interna para que el área táctil (≥ 56 px) y el anillo `focus-visible` no se recorten.
- **Padding de texto:** `pl-5 pr-9` (o `pr-10` en `BoatLink`) para centrar el texto sin que la proa lo corte.
- **Interacción:** `.boat-btn:active` aplica `rotate(-1deg) translateY(1px)` en `120ms var(--ease-snappy)`; desactivado en `prefers-reduced-motion: reduce`.
- **Estado deshabilitado:** relleno gris (`bg-line-strong/35`), texto `text-ink-muted`, sin sombra (`filter-none`), `cursor-not-allowed`, `aria-disabled="true"` y texto de ayuda vinculado con `aria-describedby`.

#### Ola de progreso del QR (`.qr-wave` en `src/app/globals.css`)
- Barra `role="progressbar"` (`h-3.5 rounded-full bg-[#e4ebf0]`) con SVG de doble cresta repetible (`width: 200%`) animada únicamente con `transform: translateX(0 → -50%)` en `2.4s linear infinite`.
- El llenado se desplaza con `translateX(-X%)` (`transition-transform duration-1000 ease-linear`) para reflejar el tiempo restante sin deformar la onda.
- Cuando faltan ≤ 5 s cambia suavemente (`duration-300`, sin parpadeo) a tonos ámbar (`#f5ad0a` / `#d97706`).
- En `prefers-reduced-motion: reduce`, `.qr-wave` queda quieta (`animation: none`).

#### Botón destacado de la barra inferior (`BottomNav` · `featured: true`)
- Barra de 5 ítems (`Inicio · Vehículos · QR · Saldo · Cuenta`) respetando `env(safe-area-inset-bottom)`.
- El ítem central con `featured: true` renderiza un círculo elevado de `56px` (`size-14`, `-mt-5`, `ring-4 ring-white`, `bg-brand` o `bg-brand-accent` cuando está activo) con ícono blanco, sombra suave y etiqueta `"QR"` debajo.

#### Modal de mapa ampliado (`.map-modal-dialog` en `src/components/live-map/live-map.tsx`)
- Disparado desde el botón `"Ampliar mapa"` (`Maximize2`, `size-11` en la esquina superior derecha del mapa incrustado).
- `<dialog>` nativo centrado de `min(92vw, 960px) × 80dvh`, bordes `rounded-2xl`, `::backdrop` con `rgb(15 36 51 / 0.55)` y `backdrop-filter: blur(4px)`.
- Entrada: `opacity 0 → 1` y `scale(0.96 → 1)` en `200ms var(--ease-snappy)` vía `@starting-style` (sin transición en `prefers-reduced-motion: reduce`).
- Botón `"Cerrar"` (`X`, 44 px), cierre con `Esc` y clic en el fondo, `map.resize()` al montar y retorno automático del foco al botón `"Ampliar mapa"`.

### Superadministración: tema morado y barra lateral (2026-12-05)

#### Alcance de tema `.theme-super` (`src/app/globals.css`)
- Clase de alcance aplicada en el contenedor raíz de `src/app/superadmin/layout.tsx` para re-tematizar pantallas compartidas o trasladadas sin duplicar estilos ni afectar al administrador.
- Redefine los tokens de marca de `:root` enlazados en `@theme inline`:
  - `--brand: var(--super)` (`#3b2a5c`, contraste 12.56:1 sobre blanco)
  - `--brand-hover: var(--super-hover)` (`#2d1f48`)
  - `--brand-accent: #5b4590` (contraste 7.78:1 sobre blanco y 7.16:1 sobre `--surface`, cumple WCAG AA/AAA tanto para texto/enlaces como para fondo con texto blanco)
  - `--primary: var(--super)`
- Las pantallas reutilizadas (como gráficas SVG en Reportes) deben consumir `var(--brand)`, `var(--brand-accent)`, `var(--sea)` y `var(--sun)` en lugar de hexadecimales fijos de la paleta azul.

#### Barra lateral agrupada `SideNav` (`src/components/navigation/side-nav.tsx`)
- Componente de navegación compartido por `AdminNav` (`tone="brand"`) y `SuperadminNav` (`tone="super"`).
- **Props:** `groups: SideNavGroup[]` (`label`, `items` con `href`, `label`, `icon`, `exact?`, `ariaLabel?`, `badge?: number | string | null`), `tone?: "brand" | "super"`, `ariaLabel?: string` (por defecto `"Navegación principal"`).
- **Comportamiento responsivo:** en escritorio (`lg:`) renderiza un `aside` blanco sticky (`lg:top-[61px] lg:h-[calc(100vh-61px)] lg:w-60`) con grupos verticales y encabezados en mayúsculas (`11px`, `tracking-wider`); en tablet/móvil (`< lg`) renderiza una barra horizontal desplazable (`overflow-x-auto`) con enlaces compactos (`min-h-10`).
- **Estados:** enlace activo en `bg-brand` (`tone="brand"`) o `bg-super` (`tone="super"`) con texto blanco, `aria-current="page"` y transición de color de `150ms`; insignia numérica opcional (p. ej. solicitudes de computadora pendientes) alineada a la derecha en escritorio (`bg-warning-bg text-warning-ink` cuando está activo, `bg-sun text-ink` inactivo).

---

## Style Guidelines

**Style:** Minimalism & Swiss Style

**Keywords:** Clean, simple, spacious, functional, white space, high contrast, geometric, sans-serif, grid-based, essential

**Best For:** Enterprise apps, dashboards, documentation sites, SaaS platforms, professional tools

**Key Effects:** Subtle hover (200-250ms), smooth transitions, sharp shadows if any, clear type hierarchy, fast loading

### Page Pattern

**Pattern Name:** Hero + Features + CTA

- **Conversion Strategy:** Deep CTA placement. For CTA label text, verify at least 4.5:1 against the button fill; use 7:1 only when the product explicitly targets AAA normal-text contrast. Keep focus and component boundaries independently visible. Disable hero parallax under reduced motion and render its static final state.
- **CTA Placement:** Hero (sticky) + Bottom
- **Section Order:** Hero with headline/image > Value prop > Key features (3-5) > CTA section > Footer

---

## Anti-Patterns (Do NOT Use)


### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
