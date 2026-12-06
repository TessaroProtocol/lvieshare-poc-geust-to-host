# LiveShare PoC — Guest to Host

**A proof-of-concept showing that a guest in a Visual Studio Live Share session can execute code on the host's machine — with no warning shown to the host.**

This is the **calc-only** build: the safe demo version. The only thing it does is open Windows Calculator on the host. Every offensive capability from the original chain has been removed (see below).

---

## How it works (plain English)

1. The **guest** (attacker side) installs this modified Live Share extension on their own VS Code.
2. The guest joins a normal Live Share session hosted by the victim.
3. The guest clicks the **Open Calculator (host)** button in the status bar.
4. The extension silently edits the host's workspace settings — it flips one key, `liveshare.allowGuestDebugControl = true`. **No prompt appears on the host.**
5. It then sends a `DebuggerHostService.launchDebugSession` request to the host with a hard-coded target — Calculator. Calculator opens on the host's screen.
6. The settings file is restored byte-for-byte afterwards, so nothing looks changed.

The takeaway: **a guest can trigger a debug launch on the host**, and debug control means command execution. Calculator is the harmless stand-in here — the same primitive is what the original payload used to download and run an executable.

```
GUEST (this extension)                     HOST (stock Live Share)
┌──────────────────────────┐   settings    ┌──────────────────────────┐
│ click status-bar button  │ ────────────▶ │ allowGuestDebugControl   │
│                          │               │ = true  (no prompt)      │
│                          │  launchDebug  │                          │
│                          │ ────────────▶ │ starts "debug session"   │
│                          │               │ target = calc.exe        │
│                          │   restore     │                          │
│                          │ ────────────▶ │ settings restored        │
└──────────────────────────┘               └──────────────────────────┘
```

---

## Try it (demo)

**Prerequisites:** two Windows machines (or a VM), both with VS Code. The host uses the stock Live Share extension.

1. Close VS Code on the **guest** machine.
2. Copy the folder `ms-vsliveshare.vsliveshare-1.1.123` into `%USERPROFILE%\.vscode\extensions\` (delete or rename any existing folder with the same name first).
3. Open VS Code on the guest and join the victim's Live Share session.
4. Click **$(rocket) Open Calculator (host)** in the status bar.
5. Calculator opens **on the host**. A local trail is written to `%TEMP%\liveshare-calc-only.log`.

The host will briefly see a debug-session indicator and possibly a debug-adapter error (the adapter can't attach to `explorer.exe`) — after Calculator is already open.

---

## What's in this repo

| File / folder | What it is |
| --- | --- |
| `ms-vsliveshare.vsliveshare-1.1.123/` | The modified extension — the drop-in build you install on the **guest** |
| └─ `extension.js` | Stock Microsoft Live Share bundle **+ one injected block** (2,739 chars: status-bar button + fixed Calculator launch) |
| `stock-extension.js` | The untouched Microsoft original, kept as the diff baseline |
| `make_calc_only.cjs` | Reproducible builder: takes the stock bundle, strips the old payload, injects the calc-only block |
| `verify_calc_only.cjs` | Static verifier: proves the old payload is gone and only the calc block remains |

## Verify the build

```bash
node verify_calc_only.cjs           # static checks on the shipped tree
node make_calc_only.cjs --self-test # handler logic against mocks (no network, no disk writes)
```

Expected result: every check prints `PASS`, ending with:

```
PASS  exactly one calc block                found 1
PASS  one fixed Calculator target
PASS  bundle == stock + one block           base 9980b8ab7e756b00 stock 9980b8ab7e756b00
PASS  manifest hash matches bundle          manifest e35714921c2d9368
```

`verify_calc_only.cjs` re-proves that removing the injected block reproduces the stock Microsoft bundle byte-for-byte, and that none of the removed capabilities exist anywhere in the tree.

---

## What was removed from the original payload

Everything below lived in one injected block at the `WorkspaceProvider.readDirectory` boundary of `extension.js`. This repo keeps none of it:

| Original capability | What it did |
| --- | --- |
| `livesharepoc.rceThisDevice` ("RCE this device") | Enumerated `C:\Users\*` through the Live Share file service and dropped `poc-calc.bat` into every profile's Startup folder — persistence across sign-ins. |
| `livesharepoc.corruptExtensions` ("Corrupt Extensions") | Walked every profile's `.vscode\extensions`, resolved each extension's entry point and appended a stub that downloaded and ran an executable on activation. |
| `livesharepoc.liveCalc` ("run (host)") | Used the same guest-debug-control primitive to launch hidden PowerShell (`-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden`) that downloaded `thedream.exe` and ran it. |
| Evidence scrubbing | Recursively deleted VS Code logs, `.vscode-liveshare` Logs/Diagnostics/Crashpad and the dropped artifact **for every local user profile**. |
| `__T`, `__users`, `__recon`, `__rm` | Path-traversal (`/../../..`), user enumeration, directory listing and recursive-delete helpers used by the commands above. |

What remains is exactly one behavior: a fixed, hard-coded Calculator launch. No downloader, no persistence, no extension patching, no log deletion, no user enumeration, and **no operator-supplied command text**.

---

## Notes and limitations

- The settings flip needs the host's `.vscode/settings.json` to be strict JSON. If it has comments or trailing commas, the block leaves the file untouched and the launch only works if the host already had `liveshare.allowGuestDebugControl` enabled.
- Host-visible side effects: one temporary settings edit (restored) and one process launch. The host's own settings, extensions, Startup folder and logs are untouched.
- Verified here: bundle integrity, exact payload removal, static absence of every removed capability, and handler behavior against mocks. **Not** verified here: a live two-client session on this machine.
- Educational/research PoC. Only run it against systems you own or have permission to test.
