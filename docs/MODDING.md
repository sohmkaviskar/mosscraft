# MossCraft Modding API (`apiVersion: 1`)

Mods live inside `<mods_dir>/<modid>/` (`mods/<modid>/` next to `fablecraft-rust.exe` or loaded from a folder in the web build) and run inside isolated sandboxed scopes with no access to DOM, `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `importScripts`, `eval`, or `Function`.

---

## Quickstart

1. Create a folder `mods/my_first_mod/`:
   ```text
   mods/my_first_mod/
     mod.json
     main.js
     textures/
       my_ore.png
   ```
2. Write `mod.json`:
   ```json
   {
     "id": "my_first_mod",
     "name": "My First Mod",
     "version": "1.0.0",
     "apiVersion": 1,
     "main": "main.js",
     "description": "Adds a greeting command and a custom block.",
     "author": "You",
     "permissions": ["commands", "player.read", "player.write"]
   }
   ```
3. Write `main.js`:
   ```js
   const oreId = fable.blocks.register({
     id: 'custom_ore',
     name: 'Custom Ore',
     texture: 'my_ore',
     hardness: 3.0,
     tool: 'pickaxe',
     tier: 1,
     opaque: true,
   });

   fable.commands.register({
     name: 'hi',
     usage: '/hi [name]',
     permission: 'commands',
     run(ctx, args) {
       const pos = fable.player.getPosition();
       fable.player.sendMessage(`Hi ${args[0] || 'player'} from (${pos.x | 0}, ${pos.y | 0}, ${pos.z | 0})!`);
     },
   });
   ```

---

## Manifest Schema (`mod.json`)

| Field | Required | Rules |
| --- | --- | --- |
| `id` | yes | 2–32 chars matching `^[a-z0-9_][a-z0-9_-]{1,31}$` |
| `name` | yes | Human-readable display name (up to 64 chars) |
| `version` | yes | Mod version string (up to 32 chars) |
| `apiVersion` | yes | Must equal `1` (mismatches are rejected on load) |
| `main` | no | Entrypoint JS path relative to mod root (defaults to `main.js`, `..` rejected) |
| `permissions` | no | Subset of `world.read`, `world.write`, `player.read`, `player.chat`, `commands`, `storage` |

---

## Security & Execution Budgets

- **Isolated scope:** `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `indexedDB`, `importScripts`, `navigator`, `caches`, `BroadcastChannel`, `SharedWorker`, `Worker`, `eval`, and `Function` are stripped/blocked.
- **CPU Budgets:** Load budget **50 ms**, per-event / tick handler budget **5 ms**. Repeated overruns (`>= 3`) or uncaught throws (`>= 5`) automatically disable the mod and display its error badge in the Mod Menu.
- **Path Safety:** All mod paths reject `..`, `:`, backslashes, null bytes, and symlinks pointing outside `mods/`.
- **Stable Numeric IDs:** Custom block namespaces (`<modid>:<blockid>`) map to `Uint16Array`-safe IDs in the free range below `BLOCK_CAP = 2048` and persist in `meta.modBlocks`. Unloaded mod blocks render with `B.MISSING_BLOCK` and are preserved on save.

---

## `fable` Runtime API

- `fable.id`: string mod ID.
- `fable.log(...args)`: logs prefixed message to host console.
- `fable.blocks.register({ id, name, texture | textures: { top, side, bottom }, hardness, tool, tier, opaque, cutout, light, shape, drops, sounds })` -> returns assigned numeric block ID (`< BLOCK_CAP`), and syncs a registry snapshot to world chunk/mesher workers.
- `fable.items.register({ id, name, texture, stack, food, durability, onUse })` -> returns numeric item ID (`>= BLOCK_CAP`).
- `fable.recipes.shaped(out, count, rows, key)` / `fable.recipes.shapeless(out, count, ingredients)` / `fable.recipes.smelting(input, out)`.
- `fable.commands.register({ name, usage, permission, run(ctx, args) })` -> integrates with `/command` chat dispatch. Needs `"commands"` permission.
- `fable.events.on(name, handler)` / `.off(name, handler)` -> events: `'block:break'`, `'block:place'`, `'player:join'`, `'player:chat'`, `'tick'`, `'mob:spawn'`, `'mob:death'`, `'world:load'`, `'weather:change'`, `'season:change'`. Cancellable events (`block:break`, `block:place`) expose `event.cancel()`.
- `fable.world.getBlock(x, y, z)` (`"world.read"`) / `fable.world.setBlock(x, y, z, id, meta)` (`"world.write"`, 32-block radius around player, rate-limited per tick).
- `fable.player.getPosition()` (`"player.read"`) / `fable.player.sendMessage(msg, color)` (`"player.write"`).
- `fable.storage.get(key)` / `set(key, val)` / `delete(key)` (`"storage"`, persisted per world in `meta.mods[modid]`, capped at **64 KiB**).

---

## Shipped Examples

- `mods/examples/hello`: `/hello` command using per-world persistent `fable.storage` greeting counter and `player:chat` listener.
- `mods/examples/ruby`: `ruby` item, `ruby_ore` block with custom item drop, `ruby_block` storage block, shaped, shapeless, and smelting recipes.
