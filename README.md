# Connect Four

An offline-ready 7×6 Connect Four strategy game for phones, tablets, and desktop browsers, aligned with the TaiOne two-player board game UI standard.

## Features

- **Superhuman Dual-32-bit Bitboard AI (L1–L6)**: 49-bit Bitboard engine with O(1) 4-direction win detection, O(1) gravity drops, 262,144-entry exact-key Transposition Table, O(1) winning-square & non-losing-move pruning, Principal Variation Search (PVS), and parity-aware threat evaluation. Level 6 reaches **depth 15–22+** within 850 ms (3–4M+ nodes/sec in pure JS) and solves mid/late endgames completely.
- **Consistent Live Move Evaluation**: Toggle **Evaluate** (with Fast / Deep / Max strength selector) to display clickable per-column win% and forced-win/loss-in-N (`W1`, `L2`, …) pills directly above the board.
- **Interactive Scrollable Move Log**: Click any past move chip (`1. D1`, `2. D2`, …) to inspect that board state, toggle Evaluate to reflect, drop a disc to branch from that ply, or click **▶ Let AI move** when paused on the computer’s turn.
- **3 Play Modes & Share Dialog**: Solo vs AI, Local 2 Players (same device), and Online P2P (WebRTC over PeerJS signaling with 4-digit room code, QR invite, `?room=` auto-join, heartbeat, guest reconnect, and up to 8 read-only live spectators). Dedicated Share dialog supports Board PNG + URL, QR popup, `?moves=` position links, and move notation copy.
- **18 Languages**: Automatic language detection with manual override saved locally.
- **Offline-First & Portable**: Installable PWA with isolated browser/installed caches and a single-file offline HTML export (`Ctrl+S` / `⌘S`).

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/connect-four/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, user input, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy. Use **? → Check for updates and install** in the installed app to upgrade it. If you have a game in progress, reopen the app after finishing.

With the page focused, use `Ctrl+S`, `⌘S`, or **? → Download offline HTML** to save a fixed offline single-file copy.

## Development & QA

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/offline.mjs
node --test tools/verify.mjs tests/connect-four.test.mjs
node tools/audit-connect-four.mjs
node tools/audit-mutation.mjs
node tools/preview.mjs
```

Pass `--lan <ip>` to `tools/preview.mjs` to bind a LAN address for mobile testing. See [AUDIT_REPORT.md](AUDIT_REPORT.md) for the full 6-layer QA and mutation audit results.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
