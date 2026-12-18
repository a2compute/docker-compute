# logs/

Runtime log files for the API and UI services. Created automatically when the services start.

## Files

| File | Contents |
|------|---------|
| `api.log` | vncAPI stdout/stderr — timestamped, colour-coded log lines from `api/index.js` and all routes |
| `ui.log` | Vite dev server output — build info, HMR events, errors |

## Tailing logs

```bash
# via CLI (recommended — shows last 50 lines then streams live)
a2compute logs api
a2compute logs ui

# or directly
tail -f logs/api.log
tail -f logs/ui.log
```

## Notes

- Both files are opened in **append** mode — they grow indefinitely and are never auto-rotated. Clear them manually if they get large.
- The API writes synchronously via `fs.writeSync` so log lines appear immediately even when stdout is not a TTY.
- This folder is gitignored.
