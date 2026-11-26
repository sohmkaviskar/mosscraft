# Minecraft Controls

*Source: Minecraft Wiki — Controls (`https://minecraft.wiki/w/Controls`)*

Minecraft offers controls tailored for different input methods. While **Java Edition** is playable only with a keyboard and mouse, **Bedrock Edition** supports Keyboard & Mouse, Controller, and Touch controls across platforms. Most controls can be customized in the in-game Options/Settings menu.

---

## Table of Contents
1. [Java Edition](#java-edition)
   - [Non-configurable Controls](#java-non-configurable-controls)
   - [Menu Controls](#java-menu-controls)
   - [Semi-configurable Controls](#java-semi-configurable-controls)
   - [Configurable Controls](#java-configurable-controls)
2. [Bedrock Edition](#bedrock-edition)
   - [Keyboard & Mouse](#bedrock-keyboard--mouse)
   - [Full Keyboard Gameplay](#bedrock-full-keyboard-gameplay)
   - [Controller](#bedrock-controller)
   - [Touch](#bedrock-touch)
3. [Legacy Versions](#legacy-versions)

---

## Java Edition

Java Edition uses a mouse-and-keyboard scheme ("mouselook/keymove").

> **Function Keys Note:** On macOS and some Windows laptops, function keys (`F1`–`F11`) trigger system actions by default. Hold `Fn` (or toggle Fn lock / standard function keys in system settings) to send them to Minecraft.

### <a id="java-non-configurable-controls"></a>Non-configurable Controls

| Action | Function |
| :--- | :--- |
| **Left Mouse Button** | Pick up an item from a slot; split a stack evenly (hold and drag); sort loose items into one stack (double-click). |
| **Right Mouse Button** | Pick up half a stack from a slot; place one item from a stack in each slot (hold and drag). |
| **Mouse Movement** | Turning, aiming, camera movement. |
| **Scroll Up / Scroll Left** | Move selected hotbar slot one to the left. Scroll Up also increases movement speed in Spectator mode. |
| **Scroll Down / Scroll Right** | Move selected hotbar slot one to the right. Scroll Down also decreases movement speed in Spectator mode. |
| **Scroll Wheel** | Scrolls through open menu screens (Video Settings, Select World, chat, server list, etc.). |
| **Escape (`Esc`)** | Closes open GUIs. If no GUI is open, opens pause menu (pauses singleplayer). Holding debug modifier + `Esc` pauses without showing the pause menu. |
| **Control + `B`** | Toggles the Narrator. |
| **`F5`** (Multiplayer screen) | Refreshes the server list. |
| **`Shift`** (in GUIs) | Quick-moves items between inventory/hotbar, armor slots, shield/off-hand, containers, crafting grid, and furnaces. `Shift` + double-click moves all items of the same kind. `Shift` + click crafting output crafts max possible stack. `Shift` + click `X` in Creative Survival tab clears inventory. `Shift` + `Up`/`Down` or click swaps servers in multiplayer list. |
| **`Return` / `Numpad Enter`** | Sends chat message and closes chat; sends friend request in friends list search box. |
| **`Page Up` / `Page Down`** | Scrolls chat by an entire page; turns pages in a book and quill or written book. |
| **`Space` / `Return` / `Numpad Enter`** | Refills crafting grid from recipe book or villager trade items using inventory materials (hold `Shift` for full stacks) *[until JE 26.4]*. |
| **`Space` / `Ctrl` / `Up`** (Credits) | `Space` speeds up scroll; `Ctrl` speeds up further; `Up` inverts scroll direction. |

### <a id="java-menu-controls"></a>Menu Controls

| Action | Function |
| :--- | :--- |
| **Arrow Keys (`Up`, `Down`, `Left`, `Right`)** | Move focus to the element in that direction; `Up`/`Down` scrolls focused lists. |
| **`Tab` / `Shift + Tab`** | Move focus to next / previous element (skips list items). |
| **`Ctrl + Tab` / `Ctrl + Shift + Tab`** | Switch to next / previous tab in tabbed screens (e.g., Create New World). |
| **`Return` / `Numpad Enter` / `Space`** | Activates focused element (like left-click). On sliders, activates/deactivates adjustment with `Left`/`Right`. |
| **`Escape`** | Exits current screen. |

### <a id="java-semi-configurable-controls"></a>Semi-configurable Controls

| Default | Option Name | Function |
| :--- | :--- | :--- |
| **`W` (Double-Tap)** | Sprint (secondary) | Always bound to the forward key. Double-tapping starts sprinting (or swimming when underwater). |

### <a id="java-configurable-controls"></a>Configurable Controls

#### Movement
| Default | Option Name | Keybind ID | Function |
| :--- | :--- | :--- | :--- |
| **`Space`** | Jump | `key.jump` | Jump; stay afloat when swimming; double-tap to toggle Fly Mode in Creative; ascend while flying. |
| **`Left Shift`** | Sneak | `key.sneak` | Sneak; descend while flying; override block USE to place blocks on interactable blocks; dismount entities. |
| **`Left Control`** | Sprint | `key.sprint` | Start sprinting; increase flight speed in Fly Mode. |
| **`A`** | Strafe Left | `key.left` | Strafe left. |
| **`D`** | Strafe Right | `key.right` | Strafe right. |
| **`S`** | Walk Backward | `key.back` | Move backward. |
| **`W`** | Walk Forward | `key.forward` | Move forward. |

#### Gameplay & Inventory
| Default | Option Name | Keybind ID | Function |
| :--- | :--- | :--- | :--- |
| **Left Mouse Button** | Attack/Destroy | `key.attack` | Destroy blocks (hold); attack entity (click). |
| **Middle Mouse Button** | Pick Block | `key.pickItem` | Put the targeted block/entity item (or spawn egg in Creative) in hand. Hold `Ctrl`/`Cmd` on tile entities to copy NBT data. |
| **Right Mouse Button** | Use Item/Place Block | `key.use` | Place blocks, interact with blocks/mobs, eat, drink, charge bow, block with shield, use off-hand item. |
| **`Q`** | Drop Selected Item | `key.drop` | Drop one item (hold to drop rapidly). `Ctrl + Q` drops the entire stack. |
| **`1`–`9`** | Hotbar Slot 1–9 | `key.hotbar.1`–`9` | Select hotbar slot; swap hovered inventory slot with hotbar slot in GUIs. |
| **`E`** | Open/Close Inventory | `key.inventory` | Open inventory; close any open GUI. |
| **`R`** | Repeat Recipe/Trade *[upcoming: JE 26.4]* | `key.repeatRecipeOrTrade` | Refill crafting grid or villager trade items (hold `Shift` for full stacks). |
| **`F`** | Swap Item With Off Hand | `key.swapOffhand` | Swap main-hand and off-hand items (or hovered inventory slot with off-hand in GUIs). |

#### Miscellaneous, Multiplayer, Creative & Spectator
| Default | Option Name | Keybind ID | Function |
| :--- | :--- | :--- | :--- |
| **`L`** | Advancements | `key.advancements` | Open Advancements screen. |
| **`G`** | Quick Actions | `key.quickActions` | Open configured Quick Actions dialog(s). |
| **`F2`** | Take Screenshot | `key.screenshot` | Save screenshot to `.minecraft/screenshots`. |
| *Not bound* | Toggle Cinematic Camera | `key.smoothCamera` | Toggle smooth, slow mouse movement. |
| **`F11`** | Toggle Fullscreen | `key.fullscreen` | Toggle full-screen mode. |
| **`F1`** | Toggle GUI | `key.toggleGui` | Toggle Heads-Up Display (HUD). |
| **`F5`** | Toggle Perspective | `key.togglePerspective` | Cycle between first-person, third-person back, and third-person front. |
| **`F4`** | Toggle Spectator Shader Effects | `key.toggleSpectatorShaderEffects` | Toggle post-processing shader filters when spectating mobs. |
| **`O`** | Friends | `key.friends` | Open Friends list. |
| **`Tab`** | List Players | `key.playerlist` | Hold to view multiplayer player list; autocomplete commands/names in chat. |
| **`T`** | Open Chat | `key.chat` | Open chat; switches to Search tab in Creative inventory. |
| **`/`** | Open Command | `key.command` | Open chat with `/` pre-typed. |
| **`P`** | Social Interactions / Other Players | `key.socialInteractions` / `key.otherPlayers` | Hide/disable chat messages from specific players. |
| **`X` + `1`–`9`** | Load Hotbar Activator | `key.loadToolbarActivator` | Load saved Creative hotbar 1–9. |
| **`C` + `1`–`9`** | Save Hotbar Activator | `key.saveToolbarActivator` | Save current Creative hotbar to slot 1–9. |
| *Not bound* | Highlight Players | `key.spectatorOutlines` | Highlight players in Spectator mode. |
| **Middle Mouse Button** | Select On Hotbar | `key.spectatorHotbar` | Show Spectator commands hotbar. |

#### Debug Hotkeys (`F3` Modifier)
| Default | Option Name | Function |
| :--- | :--- | :--- |
| **`F3`** | Toggle Overlay / Debug Modifier | Toggle debug screen; acts as modifier key for the shortcuts below. |
| **`F3 + D`** | Clear Chat | Clear chat history. |
| **`F3 + I`** | Copy Data | Copy `/setblock` command for looked-at block/entity to clipboard. |
| **`F3 + C`** | Copy Location / Debug Crash | Tap to copy `/execute ... tp @s` location; hold for 10 seconds to trigger manual crash. |
| **`F3 + N`** | Cycle Spectator | Toggle between Spectator mode and previous game mode. |
| **`F3 + F6`** | Debug Options | Open Debug Options menu. |
| **`F3 + S`** | Dump Dynamic Textures | Export loaded dynamic textures to `.minecraft/screenshots/debug`. |
| **`F3 + V`** | Dump Version Info | Display client version information. |
| **`F3 + F4`** | Game Mode Switcher | Open Game Mode Switcher. |
| **`F3 + A`** | Reload Chunks | Reload all chunks. |
| **`F3 + T`** | Reload Resource Packs | Reload textures, sounds, and resource packs. |
| **`F3 + H`** | Show Advanced Tooltips | Toggle durability, item IDs, and armor color tooltips. |
| **`F3 + G`** | Show Chunk Boundaries | Toggle chunk border visualization. |
| **`F3 + B`** | Show Hitboxes | Toggle entity hitboxes. |
| **`F3 + L`** | Start/Stop Profiling | Record performance metrics to `.minecraft/debug/profiling/`. |
| **`F3 + X`** | Toggle Improved Transparency | Toggle improved transparency rendering. |
| **`F3 + P`** | Toggle Lost Focus Pause | Toggle auto-pause when window loses focus. |
| **`F3 + 1` / `2` / `3` / `4`** | Debug Charts | Toggle Profiler pie chart (`1`), FPS charts (`2`), Network/TPS/Ping charts (`3`), Lightmap texture (`4`). |
| **`F3 + 5`** | Environment Attribute Options *[upcoming: JE 26.4]* | Open environment attribute options (requires `ENABLED` debug property). |

---

## Bedrock Edition

Bedrock Edition supports **Keyboard & Mouse**, **Controller**, and **Touch** modes, switching automatically when input is detected. *(Note: Nintendo Switch does not support Keyboard & Mouse or full Touch gameplay.)*

### <a id="bedrock-keyboard--mouse"></a>Keyboard & Mouse

#### Non-configurable Controls
| Action | Function |
| :--- | :--- |
| **Left / Right Click & Scroll Wheel** | Same inventory, stack-splitting, camera, and hotbar scrolling behavior as Java Edition (horizontal scroll does nothing). |
| **`Escape`** | Open pause menu, close GUIs, return to previous menu, or prompt to exit on main menu. |
| **`Ctrl + B`** | Toggle text-to-speech. |
| **`Ctrl + H`** | Open content log history. |
| **`F1` / `F8` / `F10` / `F11`** | Toggle HUD (`F1`), paper doll (`F8`), controller hints (`F10`), fullscreen (`F11`). |
| **`Shift`** (in GUIs) | Quick-transfer items between inventory, hotbar, armor, containers, furnaces, and mass-craft. |
| **`Return` / `Enter` / Arrows / `Tab`** | Navigate and activate menu elements; send chat messages. |
| **`Backspace`** | Return to previous screen (Ore UI menus only). |

#### Configurable Controls
| Default | Option Name | Function |
| :--- | :--- | :--- |
| **Left / Middle / Right Click** | Attack/Destroy, Pick Block, Use/Place | Core gameplay actions (`Ctrl` + Pick Block copies tile entity NBT data with `(+DATA)`). |
| **`Q`** | Drop Item | Drop one item (`Ctrl + Q` drops whole stack). |
| **`F`** | Swap Item with Off-hand *[upcoming: BE 26.70]* | Swap main-hand item with off-hand (valid off-hand items only). |
| **`1`–`9` / `E` / `F5`** | Hotbar, Inventory, Perspective | Select hotbar slot, open/close inventory, toggle camera perspective. |
| **`Space` / `Shift` / `Ctrl` / `WASD`** | Movement | Jump/Fly Up, Sneak/Fly Down, Sprint, Strafe/Walk. |
| **`Z`** | Mob Effects | Open/close active status effects window. |
| **`T` / `Return` / `/`** | Chat / Command | Open chat or command prompt. |
| **`B`** | Emote | Open/close emote menu (`1`–`4` or arrows for presets). |
| *Unassigned* | Identify | Show/voice name of targeted interactable object. |
| **`F2` / `F4`** | Screenshot / Social Drawer | Take screenshot (when signed in); open social drawer. |
| **`[` / `]` / Mouse Button 4** | Menu Tabs / Cancel | Cycle menu tabs left/right; close/go back in menus. |
| **`N`** | Open Notification | Open/close toast notification. |
| **`Ctrl + Alt + C` / `X`** | Copy Coordinates / Facing Coordinates | Copy player or targeted block coordinates (requires Creator setting). |
| *Unassigned* | Command Macro 1–10 | Execute command macros with `Alt` (requires Creator setting). |

### <a id="bedrock-full-keyboard-gameplay"></a>Full Keyboard Gameplay
When enabled in settings, allows playing entirely without a mouse:
- **Camera:** Numpad `1`–`9` (45° turns / `5` or `End` to center), `-`/`+` (15° up/down), Arrow keys (smooth look).
- **Actions:** `Q` (Attack/Destroy), `X` (Pick Block), `E` (Use/Place), `Z` (Drop), `C` (Inventory), `Tab` (Mob Effects), `Page Up`/`Page Down` (Cycle Hotbar), `P` (Menu Cancel).

### <a id="bedrock-controller"></a>Controller

| Function | Xbox / Windows / Mobile | Nintendo Switch | PlayStation 4 / 5 |
| :--- | :--- | :--- | :--- |
| **Menu** *(non-configurable)* | Menu | `+` | Options |
| **Look** *(non-configurable)* | Right Stick | Right Stick | Right Stick |
| **Move** | Left Stick | Left Stick | Left Stick |
| **Jump / Fly Up** | `A` | `A` | Cross (`×`) |
| **Sneak / Fly Down** | `B` | `B` | Circle (`○`) |
| **Attack / Destroy** | `RT` | `ZR` | `R2` |
| **Use Item / Place Block** | `LT` | `ZL` | `L2` |
| **Crafting** *(Swap Off-hand in BE 26.70)* | `X` | `Y` | Square (`□`) |
| **Inventory** | `Y` | `X` | Triangle (`△`) |
| **Cycle Item Left / Right** | `LB` / `RB` | `L` / `R` | `L1` / `R1` |
| **Sprint** | Left Stick Click | Left Stick Press | `L3` |
| **Fly Down Slow** | Right Stick Click | Right Stick Press | `R3` |
| **Drop Item** | D-Pad Down | Down | D-Pad Down |
| **Toggle Perspective** | D-Pad Up | Up | D-Pad Up |
| **Emote** | D-Pad Left | Left | D-Pad Left |
| **Chat** | D-Pad Right | Right | D-Pad Right |
| **Notifications / Social / Mob Effects** | View | `-` | Touchpad |
| **Pick Block / Identify / Fly Up Slow** | *Unassigned* | *Unassigned* | *Unassigned* |

### <a id="bedrock-touch"></a>Touch

#### Control Modes
1. **Joystick & tap to interact:** Drag joystick to move, drag elsewhere to look, tap/hold blocks to interact.
2. **Joystick & aim crosshair:** Drag joystick to move, aim crosshair, and use dedicated Attack/Interact buttons.
3. **D-pad & tap to interact:** Tap directional arrows to move, tap/hold blocks to interact.
4. **Split controls:** Aim crosshair and tap/hold anywhere on screen to place/break blocks.

#### Key Touch Gestures & Actions
- **Move Camera:** Slide finger across screen.
- **Break / Place Block:** Hold to break; tap to place/use.
- **Drop Item:** Long-press a hotbar slot (~2 seconds) to drop the stack, or drag outside the inventory GUI.
- **Split Stack:** Long-press a stack in GUI and slide along the progress bar; tap an empty slot.
- **Split Evenly / Consolidate:** Tap stack and slide across empty slots to split evenly; double-tap a stack to consolidate.
- **Mass Crafting:** Long-press the recipe result.
- **Context Interact Button:** Appears above the hotbar for special actions (e.g., *Feed*, *Shear*, *Milk*, *Trade*, *Board*, *Ride*, *Sit*, *Dye*, *Barter*, *Ignite*, *Brush*, *Leash*).

---

## Legacy Versions

Discontinued editions such as **Legacy Console Edition** (Xbox 360, Xbox One, PS3, PS4, PS Vita, Wii U, Nintendo Switch) and **New Nintendo 3DS Edition** have separate historical control schemes documented on the Minecraft Wiki's `Controls/Old keys` page.
