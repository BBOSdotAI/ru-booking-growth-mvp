# DESIGN.md — Busynezz Booking

> Locked by Stagecraft v6.0 Team UI Vault. Every coding agent (Claude Code, Cursor, Antigravity, Codex) working in this repository MUST follow these exact tokens and constraints.

## 1. Paired System (Marketing × Internal SaaS App)
- **Marketing / Landing Style:** `editorial-monochrome-light` (Editorial Monochrome Light, mode: `light`)
- **Internal App / Dashboard Style:** `attio` (Attio, mode: `light`)
- **Allowed Corner Radii:** `[8, 12, 9999]` px (`rounded-lg`, `rounded-xl`, `rounded-3xl`, `rounded-full`)

## 2. Internal App Tokens (`attio`)
| Token | Value | Role |
| --- | --- | --- |
| `--background` | `#faf9f6` | App canvas |
| `--foreground` | `#14161a` | Primary ink |
| `--card` | `#ffffff` | Raised surface |
| `--muted` | `#f2f1ec` | Quiet well / rail |
| `--muted-foreground` | `#5c616b` | Metadata & labels |
| `--border` | `#e5e3dc` | 1px hairline divider |
| `--primary` | `#14161a` | Primary action fill |
| `--accent` | `#2563eb` | Single focus/selection accent |

## 3. Marketing / Landing Tokens (`editorial-monochrome-light`)
| Token | Value | Role |
| --- | --- | --- |
| `--background` | `#f5f4ef` | Launch canvas (edge-matched to hero media) |
| `--foreground` | `#141413` | Headline & primary ink |
| `--card` | `#ffffff` | Section surface |
| `--border` | `#dad7cc` | Section hairline |
| `--accent` | `#2563eb` | Single focal accent |

## 4. Typography
- **App Headings:** `Inter, Figtree, system-ui, sans-serif`
- **App Body:** `Inter, system-ui, sans-serif`
- **Marketing Display:** `Inter Tight, Newsreader, system-ui, sans-serif`
- **Monospace:** `JetBrains Mono, ui-monospace, monospace`

## 5. Non-Negotiable Consistency & Finish Rules
- [App] Use 1px hairline dividers instead of drop-shadow cards on data tables.
- [App] Keep one cobalt selection accent; never mix emerald and sky buttons on the same toolbar.
- [App] Put the primary actionable queue above any summary numbers.
- [Marketing] Match studio media edge color directly to #f5f4ef/#ffffff so zero overlay box is needed.
- [Marketing] Never inject purple/blue gradients onto light editorial pages.
- [Marketing] Pair with `attio`, `stripe`, or `notion` inside /app.
- Every data-driven screen inside `/app` must implement `default`, `loading`, `empty`, `error` (with retry), and `success` states.
- Verify before PR: `stagecraft check src/ --project . --fail-on warning`
