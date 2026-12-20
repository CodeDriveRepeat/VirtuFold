# Legacy preview retired

The in-memory HTML simulator has been removed. `index.html` is a retirement notice
with a link to the real service; it cannot create machines or change VM state.

Use [the real manager](../apps/desktop/README.md):

```sh
cd apps/desktop
npm ci
npm run build
npm start
```

The management UI loads inventory and performs operations through the live local
service. A missing or failed backend produces an error, never a sample machine.
The disconnected Tauri shell and Slint blank-machine experiment are retired too.
Mocked regression tests and fictional-data documentation screenshots remain test
and documentation fixtures only.
