# Design System: CampusPulse

Architectural civic precision for an enterprise school attendance platform. Two distinct environments (Daylight Limestone & Twilight Courtyard) unified by warm architectural materials, disciplined typography, and a restrained 3D campus quadrangle.

## Brand Personality
| Keyword | Visual Translation |
| :--- | :--- |
| **Monumental** | Honed travertine surfaces, warm bronze accents, architectural colonnade proportions in 3D, generous vertical cadence |
| **Trustworthy** | High-contrast slate-ink typography, calm daylight/twilight lighting, zero neon gradients or floating AI-template clutter |
| **Live** | Real-time server verification state physically mirrored in the 3D campanile beacon lantern and subtle pulse indicators |
| **Precise** | Tabular monospace numerals for timestamps, admission numbers, CIDRs, and audit hashes; crisp 1px limestone hairlines |
| **Serene** | Damped architectural easing, smooth scroll-linked camera chapters, zero blocking animations on check-in controls |

## Typography (Self-Hosted via `@fontsource`, 100% CSP-Safe)
- **Display / Editorial**: `Fraunces` (400, 500, 600, 700; tight optical tracking `-0.025em`) — lends institutional gravitas to hero statements, portal headings, and personalized student greetings.
- **Body / UI**: `IBM Plex Sans` (400, 500, 600, 700) — engineered clarity for operational dashboards, tables, forms, and mobile check-in flows.
- **Technical / Data**: `IBM Plex Mono` (400, 500, 600) — strict tabular alignment for server timestamps, attendance percentages, IP/CIDRs, admission IDs, and SHA-256 verification status.
- **Accessibility**: Minimum normal text contrast >= 4.5:1 (AA) across both light and dark modes; `tabular-nums` on dynamic metrics; no zoom suppression; `rem` sizing throughout.

## Color Tokens
### Light Mode — Daylight Limestone (`:root`)
- `--bg-canvas: 246 244 238` (`#F6F4EE`)
- `--bg-surface: 253 252 249` (`#FDFCF9`)
- `--bg-elevated: 255 255 253` (`#FFFFFD`)
- `--bg-subtle: 235 231 222` (`#EBE7DE`)
- `--fg-primary: 21 28 32` (`#151C20`)
- `--fg-secondary: 64 74 80` (`#404A50`)
- `--fg-muted: 90 100 106` (`#5A646A`)
- `--border-subtle: 218 212 200` (`#DAD4C8`)
- `--border-strong: 184 176 160` (`#B8B0A0`)
- `--brand-primary: 19 52 51` (`#133433` — Oxford Evergreen)
- `--brand-hover: 26 70 68` (`#1A4644`)
- `--brand-soft: 223 234 231` (`#DFEAE7`)
- `--accent-bronze: 158 112 58` (`#9E703A` — Brushed Bronze)
- `--accent-bronze-soft: 243 233 218` (`#F3E9DA`)
- `--status-success: 15 118 85` (`#0F7655`)
- `--status-warning: 148 80 8` (`#945008`)
- `--status-danger: 174 44 52` (`#AE2C34`)
- `--status-info: 32 86 132` (`#205684`)

### Dark Mode — Twilight Courtyard (`.dark`)
- `--bg-canvas: 11 16 18` (`#0B1012`)
- `--bg-surface: 18 25 28` (`#12191C`)
- `--bg-elevated: 24 34 38` (`#182226`)
- `--bg-subtle: 30 42 47` (`#1E2A2F`)
- `--fg-primary: 244 240 232` (`#F4F0E8`)
- `--fg-secondary: 191 198 199` (`#BFC6C7`)
- `--fg-muted: 146 158 162` (`#929EA2`)
- `--border-subtle: 38 50 55` (`#263237`)
- `--border-strong: 58 75 82` (`#3A4B52`)
- `--brand-primary: 214 176 122` (`#D6B07A` — Champagne Bronze)
- `--brand-hover: 228 196 148` (`#E4C494`)
- `--brand-soft: 34 49 47` (`#22312F`)
- `--accent-bronze: 214 176 122` (`#D6B07A`)
- `--accent-bronze-soft: 46 39 28` (`#2E271C`)
- `--status-success: 58 196 146`
- `--status-warning: 235 170 68`
- `--status-danger: 238 106 112`
- `--status-info: 102 172 228`

## Texture
- **Paper/Limestone Grain**: Subtle fixed SVG fractalNoise overlay (`opacity: 0.025`, `pointer-events: none`) on page canvas.
- **3D Surface Materials**: Procedural `CanvasTexture` PBR maps (travertine stone blocks, architectural timber louvers, courtyard basalt pavers, rippling reflecting pool normal/bump map).

## Motion Vocabulary
| Name | Spec | Used In |
| :--- | :--- | :--- |
| **SETTLE** | `y: 22 -> 0, opacity: 0 -> 1`, `power3.out`, `0.65s` | Landing sections, student dashboard cards, admin overview panels |
| **DRAFT** | `clipPath: inset(0 0 100% 0) -> inset(0 0 0% 0)`, `power2.inOut`, `0.75s` | Editorial Fraunces display headlines |
| **TRANSIT** | Damped `lerp` camera interpolation across 4 scroll chapters + subtle pointer parallax | Three.js Campus Quadrangle on `/` |
| **BEACON** | Calm radial ring pulse + gentle emissive lantern breathing (`0.25 Hz`) | Verified campus Wi-Fi state & 3D campanile tower |

## 3D World Architecture & Fallbacks
- **Landing (`/`)**: Full-bleed sticky architectural quadrangle scene (`CampusWorld`) behind crisp, high-contrast editorial chapters (Arrival -> Student Check-In -> Network Security Perimeter -> Operations Overview). Scroll transitions camera smoothly across 4 authored viewpoints.
- **Login (`/student` & `/admin` auth gate)**: Split architectural composition — interactive twilight/daylight 3D pavilion vista on desktop paired with clean high-contrast sign-in panel.
- **Student Dashboard (`/student`)**: Compact, lazy-loaded live 3D courtyard vignette card whose campanile beacon physically reflects authoritative server verification (`authorized` -> emerald, `unverified` -> crimson/amber, `recorded` -> steady emerald glow). Never delays or blocks check-in API.
- **Admin Portal (`/admin`)**: High-clarity enterprise operations workspace with zero distracting 3D canvas behind tables/forms. Distinct Evergreen/Bronze rail hierarchy + crisp isometric architectural marks.
- **Fallbacks**: Instant `CampusIsometricSvg` illustration rendered when WebGL is unsupported, context is lost, or on slow initial paint. `prefers-reduced-motion: reduce` locks the 3D scene to a single crisp still frame and disables scroll/beacon animations.
