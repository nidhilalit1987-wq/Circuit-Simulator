<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- CircuitLand is 100% client-side: no backend, accounts or server functions; circuits and settings persist in localStorage. Why: offline, free, Play Store (TWA/Capacitor) target.
- Simulation lives in src/lib/circuit (model.ts parts/defaults, solver.ts MNA with backward-Euler C/L and piecewise-linear diodes, values.ts parsing/validation). UI in src/components/circuit; sensor hardware, scope transforms, expression evaluation and .cirl sharing stay in separate client-only library modules. Why: keep the solver pure and testable while isolating browser APIs.
- Wires join pins by reference; coincident pins also merge into one node (magnetic snap). Why: dragging parts keeps wires attached.
- Service worker is registered only via src/lib/pwa.ts (vite-plugin-pwa generateSW, guarded off in dev/preview). Why: preview safety.
