# Requirements Document

## Introduction

**Feature: Cross-platform app packaging for Desktop, Android and iOS.**

FableCraft is a zero-dependency browser voxel sandbox written in plain JavaScript ES modules. It uses WebGL2, web workers and IndexedDB saves. This feature packages FableCraft as an installable app on three platforms: Desktop (Windows, macOS and Linux), Android (an Android 14 phone) and iOS (an iPad 9th generation, A13 chip, iPadOS 26). The user develops on Windows and has no Mac.

The feature delivers four installable forms of the game, all built from the same Web_Build:

- An installable PWA, opened in Safari on the iPad and added to the Home Screen. This route needs no signing and has no 7-day expiry.
- Desktop apps built with an Electron shell and electron-builder: a Windows NSIS installer and a Windows portable .exe (built locally on the user's Windows machine), an unsigned macOS .dmg or .zip (built on a GitHub Actions macOS runner) and a Linux AppImage (built on a GitHub Actions Ubuntu runner).
- An unsigned IPA built by GitHub Actions on a macOS runner (Capacitor WebView shell). The user re-signs and installs it with Sideloadly, SideStore or AltStore.
- A debug-signed APK built locally on Windows with the Android SDK and Gradle (Capacitor WebView shell).

Electron is the Desktop wrapper because it bundles Chromium, so WebGL2, web workers, pointer lock, IndexedDB and Web Audio behave the same on every operating system. Tauri was considered and rejected because it uses a different web engine on each operating system, and WebKitGTK on Linux has unreliable WebGL2.

The macOS desktop app is unsigned and not notarized. The Packaging_Guide therefore explains the Gatekeeper warning and how to open the app anyway.

All three platforms are built from the same Web_Build. The game code has no platform forks. Platform differences are limited to the shells and to a small Platform_Detection_Module.

TrollStore is not supported on iOS 17.0.1 or later, and no public jailbreak for iOS 26 was found. The packaging therefore does not depend on TrollStore or on a working jailbreak. The same unsigned IPA also installs directly on a device where a jailbreak with an install tweak (for example AppSync Unified) does work. This is an optional note only.

The feature also adds the game changes needed to play on touch devices and desktop: touch controls, quality tiers, a responsive GUI with safe-area handling, save safety, native save and open dialogs on Desktop, audio unlock, pause on background and orientation lock. Shader packs and any shader system are out of scope.

The feature also adds a Loading_Animation that plays as a startup Splash_Screen on every Target_Platform and as a small loop on the world-loading screen. The Loading_Animation reuses the artwork and sound from the loading_animation folder at the repository root (only the assets under assets/animatedlogo), and these Animation_Assets add roughly 3 MB to the Web_Build before conversion.

## Glossary

- **FableCraft**: The existing browser voxel sandbox in this repository (index.html, style.css, src/*.js).
- **Target_Platforms**: Desktop (Windows, macOS and Linux), Android and iOS.
- **Web_Build**: The static output of the build tooling, consisting of the game page, scripts, worker source, styles and PWA files, used as the web content for the PWA, for the Desktop_Shell and for both Capacitor shells.
- **Build_Tool**: The Node.js build scripts in the tools directory that produce the Web_Build.
- **PWA**: The installable Progressive Web App form of FableCraft, comprising the Web_Manifest, the Service_Worker, the App_Icons and the Apple meta tags.
- **Web_Manifest**: The web app manifest file that declares the PWA name, icons, display mode, orientation and theme colors.
- **Service_Worker**: The script that caches the Web_Build so that the PWA starts and runs without a network connection after the first load.
- **App_Icons**: The set of icon images and icon files for the PWA, the iOS app (including the apple-touch-icon), the Android app and the Desktop apps (including the .ico and .icns formats).
- **Capacitor_Shell**: The Capacitor-based native project that hosts the Web_Build inside a WebView on iOS or Android.
- **Android_Shell**: The Capacitor_Shell for Android, built into an APK.
- **iOS_Shell**: The Capacitor_Shell for iOS, built into an unsigned IPA.
- **Electron**: The Electron framework, which bundles Chromium and Node.js and hosts the Web_Build in a desktop window.
- **Electron_Builder**: The electron-builder tool that packages the Desktop_Shell into installers and archives.
- **Desktop_Shell**: The Electron-based desktop application that hosts the Web_Build on Windows, macOS and Linux.
- **Main_Process**: The Electron main process of the Desktop_Shell, which creates windows, serves the Web_Build and handles native operating system features.
- **Preload_Script**: The script that runs in the renderer window of the Desktop_Shell before the page loads and exposes a narrow set of Main_Process functions to the page through contextBridge.
- **App_Origin**: The fixed origin (scheme, host and port) from which the Main_Process serves the Web_Build, implemented as a custom protocol or another stable origin.
- **Windows_Installer**: The NSIS installer .exe produced for Windows.
- **Portable_Exe**: The single-file Windows .exe that runs without installation.
- **macOS_App_Package**: The unsigned and not notarized .dmg or .zip produced for macOS.
- **Linux_AppImage**: The AppImage file produced for Linux.
- **Gatekeeper**: The macOS security feature that warns about or blocks apps that are not signed and notarized.
- **Native_File_Dialog**: The save or open file dialog provided by the operating system.
- **Platform_Detection_Module**: The single small source module that reports the current platform (desktop, android, ios or web), the shell type, whether a touch screen is present, and the shell features available to the page.
- **APK**: The Android application package produced from the Android_Shell.
- **Unsigned_IPA**: The iOS application archive produced without a code-signing identity or provisioning profile.
- **CI_Workflow**: The GitHub Actions workflow, organized as a job matrix or separate jobs, that builds the Unsigned_IPA, the macOS_App_Package, the Linux_AppImage and the Windows_Installer.
- **Sideload_Tool**: Sideloadly, SideStore or AltStore, which re-sign an Unsigned_IPA with the user's Apple ID and install it.
- **Touch_Controls**: The on-screen input layer for touch devices: Virtual_Joystick, Look_Area, Action_Buttons and tap or hold block interaction.
- **Virtual_Joystick**: The on-screen joystick in the left part of the screen that sets the movement direction of the player.
- **Look_Area**: The right part of the screen, where a drag changes the camera direction.
- **Action_Buttons**: The on-screen jump, sneak and inventory buttons.
- **Input_Controller**: The FableCraft module that reads keyboard, mouse and touch input and applies it to the player.
- **Quality_Tier**: A named preset of rendering settings (render distance, resolution scale and optional effects) selected for the device.
- **Quality_Selector**: The settings control that lets the player choose a Quality_Tier.
- **Safe_Area**: The region of the screen not covered by device notches, rounded corners or system indicators, as reported by the env(safe-area-inset-*) CSS values.
- **Save_Store**: The IndexedDB database managed by src/save.js that holds world data.
- **World_Archive**: A single file that contains the full contents of one saved world and can be exported from and imported into FableCraft.
- **Audio_Engine**: The FableCraft module in src/audio.js that produces sound through the Web Audio API.
- **Game_Loop**: The FableCraft update and render loop in src/main.js.
- **Packaging_Guide**: The documentation that describes how to build, host, install and update each form of FableCraft.
- **Baseline_Devices**: The iPad 9th generation and a mid-range Android phone running Android 14.
- **Loading_Animation**: The animated logo intro of FableCraft, drawn on a canvas or with CSS sprites from the Animation_Atlas files, the Studios_Image and the Logo_Sound.
- **Animation_Atlas**: A 1024x1024 pixel sprite sheet (frame_0.png to frame_11.png) with 6 columns by 4 rows of cells, white artwork on a transparent background, where each row shows the same 6 logo pieces in one assembly pose.
- **Animation_Step**: One row of one Animation_Atlas, drawn as one frame of the Loading_Animation. The Loading_Animation has 48 Animation_Steps (12 Animation_Atlas files x 4 rows), played left to right and top to bottom across the files in order.
- **Splash_Screen**: The full-screen view that plays the Loading_Animation once at application launch, before the title screen.
- **Animation_Assets_Folder**: The directory loading_animation/assets/animatedlogo at the repository root, which holds the Animation_Atlas files, the Studios_Image and the Logo_Sound. The path is set by one constant in the Build_Tool.
- **Animation_Assets**: The files copied from the Animation_Assets_Folder into the Web_Build: the 12 Animation_Atlas files, the Studios_Image and the Logo_Sound.
- **Studios_Image**: The file studios.png (512x512 pixels), which shows the word STUDIOS in white letter-spaced text on a transparent background.
- **Logo_Sound**: The file logo.wav (48 kHz stereo, about 4.3 seconds) that accompanies the Loading_Animation.
- **Master_Volume**: The existing FableCraft master volume setting that scales all sound produced by the Audio_Engine.
- **Build_Report**: The text summary printed by the Build_Tool at the end of a build, including the final size of the Animation_Assets.

## Requirements

### Requirement 1: Web build for packaging

**User Story:** As a developer on Windows, I want a single repeatable command that produces the web content for all packages, so that the PWA, the desktop apps, the APK and the IPA ship identical game code.

#### Acceptance Criteria

1. WHEN the developer runs the packaging build command, THE Build_Tool SHALL write the Web_Build to a single output directory.
2. THE Web_Build SHALL contain the bundled game scripts, the inlined or bundled worker source, the stylesheet, the Web_Manifest, the Service_Worker and the App_Icons.
3. THE Build_Tool SHALL run on Windows using only Node.js and the esbuild version already pinned in tools/build-single.mjs.
4. THE Build_Tool SHALL keep the existing single-file build output (dist/fablecraft.html) working.
5. WHEN the Web_Build is loaded from a file or custom-scheme origin inside a WebView or the Desktop_Shell, THE FableCraft world generation worker SHALL start from the inlined worker source.
6. IF the esbuild step fails, THEN THE Build_Tool SHALL exit with a non-zero exit code and print the failing step.
7. THE Build_Tool SHALL run on the macOS, Ubuntu and Windows runners of the CI_Workflow with the same command and the same output directory.
8. THE Web_Build SHALL contain the Animation_Atlas files, the Studios_Image and the Logo_Sound (see Requirement 21).

### Requirement 2: Installable PWA

**User Story:** As an iPad owner, I want to open the hosted game in Safari and add it to my Home Screen, so that I get an app that needs no signing and does not expire.

#### Acceptance Criteria

1. THE Web_Manifest SHALL declare the app name, short name, start URL, standalone display mode, landscape orientation, theme color, background color and App_Icons of at least 192x192 and 512x512 pixels.
2. THE Web_Build page SHALL include the apple-mobile-web-app-capable meta tag, the apple-mobile-web-app-status-bar-style meta tag, the apple-mobile-web-app-title meta tag and an apple-touch-icon link.
3. THE Web_Build page SHALL include a viewport meta tag with viewport-fit=cover.
4. WHEN the PWA is loaded over HTTPS for the first time, THE Service_Worker SHALL cache every file of the Web_Build.
5. WHILE the device has no network connection, THE Service_Worker SHALL serve the cached Web_Build so that the PWA starts and runs.
6. WHEN a new version of the Web_Build is deployed, THE Service_Worker SHALL replace the cached files and remove caches of older versions.
7. WHILE the PWA runs in standalone display mode on iPadOS, THE FableCraft page SHALL render without browser chrome and without a visible scroll or rubber-band bounce.
8. THE Packaging_Guide SHALL describe how to host the Web_Build on an HTTPS static host and how to use Add to Home Screen on the iPad.
9. THE Service_Worker pre-cache list SHALL include the Animation_Assets (see Requirement 21.12).

### Requirement 3: Android APK

**User Story:** As an Android 14 phone owner, I want an APK I can build on Windows and install directly, so that I can play FableCraft as a native-looking app.

#### Acceptance Criteria

1. THE Android_Shell SHALL be a Capacitor Android project whose web content is the Web_Build.
2. WHEN the developer runs the documented Android build commands on Windows with the Android SDK and Gradle installed, THE Android_Shell SHALL produce a debug-signed APK.
3. THE APK SHALL install and start on Android 14.
4. THE Android_Shell SHALL display FableCraft full screen, drawn behind the system bars and display cutouts, with the Safe_Area insets exposed to the page.
5. THE Android_Shell SHALL declare the app name "FableCraft", a unique application ID and the App_Icons.
6. THE Packaging_Guide SHALL describe the required Android SDK and Gradle setup, the build commands, the APK output path and how to enable installs from unknown sources on Android 14.
7. IF the Android SDK is not found, THEN THE Packaging_Guide build script SHALL print a message that names the missing SDK location setting.

### Requirement 4: Unsigned iOS IPA through GitHub Actions

**User Story:** As a developer without a Mac, I want GitHub Actions to build an unsigned IPA, so that I can re-sign and install it on my iPad with a sideloading tool.

#### Acceptance Criteria

1. THE iOS_Shell SHALL be a Capacitor iOS project whose web content is the Web_Build.
2. WHEN a commit is pushed to the main branch or the developer starts the CI_Workflow manually, THE CI_Workflow SHALL build the Web_Build, sync the iOS_Shell and build an Unsigned_IPA on a macOS runner.
3. THE CI_Workflow SHALL build the Unsigned_IPA with code signing disabled, so that no Apple developer account, certificate or provisioning profile is required.
4. WHEN the build succeeds, THE CI_Workflow SHALL upload the Unsigned_IPA as a downloadable workflow artifact.
5. THE Unsigned_IPA SHALL target iPadOS 26 on iPad 9th generation and declare landscape orientations.
6. IF a CI_Workflow step fails, THEN THE CI_Workflow SHALL fail the run and keep the step log available.
7. THE Packaging_Guide SHALL describe how to download the Unsigned_IPA and install it with Sideloadly, SideStore or AltStore.
8. THE Packaging_Guide SHALL state that a free Apple ID gives a 7-day signing expiry and describe how to refresh the installation.
9. THE Packaging_Guide SHALL state that TrollStore does not support iOS 17.0.1 and later, including iOS 26, and that the jailbreak is not required for installation.
10. WHERE the user's device has a working jailbreak with an install tweak such as AppSync Unified, THE Packaging_Guide SHALL note that the same Unsigned_IPA installs directly.

### Requirement 5: Touch controls

**User Story:** As a touch-screen player, I want classic mobile controls, so that I can move, look, mine and place blocks on an iPad or phone.

#### Acceptance Criteria

1. WHEN the Platform_Detection_Module detects a touch screen, THE Input_Controller SHALL display the Touch_Controls.
2. WHILE a finger is held on the Virtual_Joystick, THE Input_Controller SHALL set the player movement direction and speed from the offset of the finger relative to the joystick center.
3. WHEN the finger is lifted from the Virtual_Joystick, THE Input_Controller SHALL set the player movement input to zero.
4. WHEN a finger drags across the Look_Area, THE Input_Controller SHALL rotate the camera by the drag distance multiplied by a look sensitivity.
5. WHEN a finger taps the Look_Area without moving beyond a tap-movement threshold, THE Input_Controller SHALL place a block or use the targeted item at the crosshair target.
6. WHEN a finger is held on the Look_Area without moving beyond the tap-movement threshold for at least 350 milliseconds, THE Input_Controller SHALL break the targeted block continuously until the finger is lifted or moved beyond the threshold.
7. WHEN the jump button is pressed, THE Input_Controller SHALL make the player jump.
8. WHILE the sneak button is toggled on, THE Input_Controller SHALL keep the player sneaking.
9. WHEN the inventory button is pressed, THE Input_Controller SHALL open or close the inventory.
10. THE Touch_Controls SHALL track each finger independently, so that the Virtual_Joystick, the Look_Area and the Action_Buttons work at the same time with multi-touch.
11. THE Touch_Controls SHALL start the game without calling canvas.requestPointerLock on touch devices.
12. WHERE the device has a keyboard and mouse, THE Input_Controller SHALL accept keyboard, mouse and pointer-lock input in the same way as before this feature.
13. THE Touch_Controls SHALL position the Virtual_Joystick and the Action_Buttons inside the Safe_Area.
14. THE Touch_Controls SHALL render the Action_Buttons with a touch target of at least 48 CSS pixels on each side.
15. THE Touch_Controls SHALL prevent browser pinch-zoom, double-tap zoom, text selection, long-press context menus and page scrolling on the game surface.
16. THE Touch_Controls SHALL let the player select a hotbar slot by tapping the slot.

### Requirement 6: Responsive GUI and safe areas

**User Story:** As a player on an iPad, a phone or a desktop window, I want the interface to fit my screen, so that no control or text is hidden behind notches, rounded corners, system bars or window edges.

#### Acceptance Criteria

1. THE FableCraft GUI SHALL keep the hotbar, health display, chat or message text, menus and Touch_Controls inside the Safe_Area using the env(safe-area-inset-*) CSS values.
2. WHEN the window size or device orientation changes, THE FableCraft renderer SHALL resize the canvas to the new window size and update the projection aspect ratio within one frame.
3. THE FableCraft GUI SHALL scale the interface elements for screen widths from 640 CSS pixels (phone landscape) to 1366 CSS pixels (iPad landscape) so that every menu and inventory control is fully visible and operable by touch.
4. THE FableCraft GUI SHALL render menu buttons and inventory slots with a touch target of at least 44 CSS pixels on each side on touch devices.
5. THE FableCraft canvas SHALL render at a pixel ratio derived from the active Quality_Tier and the device pixel ratio.
6. WHILE the window width is between 1367 and 3840 CSS pixels, THE FableCraft GUI SHALL scale the interface elements so that every menu and inventory control is fully visible and operable by mouse.

### Requirement 7: Quality tiers

**User Story:** As a player on an iPad 9, a mid-range Android phone or a desktop computer, I want the game to pick settings that run smoothly, so that I get a stable frame rate without tuning.

#### Acceptance Criteria

1. THE FableCraft settings SHALL define at least three Quality_Tiers named Low, Medium and High, each specifying render distance, maximum canvas pixel ratio and the enabled optional effects.
2. WHEN FableCraft starts for the first time on a touch device, THE FableCraft settings SHALL select the Medium Quality_Tier for the Baseline_Devices and persist the selection.
3. WHEN FableCraft starts for the first time on a desktop device or in the Desktop_Shell on Windows, macOS or Linux, THE FableCraft settings SHALL select the High Quality_Tier and persist the selection.
4. WHEN the player selects a Quality_Tier in the Quality_Selector, THE FableCraft renderer SHALL apply the tier settings without a page reload and persist the selection.
5. WHILE the average frame time over the last 120 frames exceeds 33 milliseconds, THE FableCraft settings SHALL offer the player a switch to the next lower Quality_Tier.
6. WHILE running on a Baseline_Device with the Medium Quality_Tier, THE Game_Loop SHALL target 30 frames per second or higher in normal play.
7. IF the browser does not provide a WebGL2 context, THEN THE FableCraft page SHALL show a message that names WebGL2 as the missing requirement.

### Requirement 8: Save safety

**User Story:** As a player, I want my worlds to survive WebView storage eviction and device changes, so that I do not lose my progress.

#### Acceptance Criteria

1. WHEN FableCraft starts, THE Save_Store SHALL request persistent storage through navigator.storage.persist where the API exists.
2. IF the persistent storage request is denied or the API is missing, THEN THE FableCraft GUI SHALL show a one-time notice that recommends exporting worlds regularly.
3. WHEN the player chooses to export a world, THE FableCraft GUI SHALL write the full contents of the world to a World_Archive and hand the World_Archive to the platform file save or share mechanism, which is the Native_File_Dialog on the Desktop_Shell.
4. WHEN the player chooses to import a World_Archive, THE Save_Store SHALL validate the file format and version, then add the world to the Save_Store.
5. IF the imported file is not a valid World_Archive, THEN THE Save_Store SHALL reject the file, leave existing worlds unchanged and show an error message.
6. IF the imported World_Archive has the same name as an existing world, THEN THE Save_Store SHALL keep the existing world and store the imported world under a new unique name.
7. FOR ALL worlds saved in the Save_Store, exporting a world to a World_Archive and importing the World_Archive SHALL reproduce an equal world (round-trip property).
8. WHEN the page becomes hidden or the app moves to the background, THE Save_Store SHALL write all unsaved world changes before the page is suspended.
9. IF an IndexedDB write fails, THEN THE Save_Store SHALL show an error message that tells the player to export the world.

### Requirement 9: Audio unlock

**User Story:** As a player, I want sound to work after my first tap, so that I hear the game on iOS and Android despite autoplay restrictions.

#### Acceptance Criteria

1. WHEN the first touch, click or key press occurs, THE Audio_Engine SHALL create or resume its audio context from within that user gesture.
2. WHEN the audio context state is suspended or interrupted after the app returns to the foreground, THE Audio_Engine SHALL resume the audio context on the next user gesture.
3. WHILE the audio context is not running, THE Audio_Engine SHALL queue no sounds that would play in a burst when the context starts.
4. THE Audio_Engine SHALL play audio on iPadOS when the hardware silent switch is set, to the extent the platform allows web audio in a WebView or PWA.

### Requirement 10: Pause on background

**User Story:** As a player, I want the game to pause when I leave the app, so that the battery and world state are protected.

#### Acceptance Criteria

1. WHEN the page visibility changes to hidden, the Capacitor app pause event fires or the Desktop_Shell window is minimized, THE Game_Loop SHALL pause updating and rendering and mute the Audio_Engine.
2. WHEN the page visibility changes to visible, the Capacitor app resume event fires or the Desktop_Shell window is restored, THE Game_Loop SHALL resume updating and rendering with a time step capped to prevent a large catch-up jump.
3. WHEN the Game_Loop pauses because of backgrounding, THE FableCraft GUI SHALL open the pause menu.
4. WHEN the Game_Loop pauses because of backgrounding, THE Save_Store SHALL trigger the save described in Requirement 8.

### Requirement 11: Orientation lock

**User Story:** As a mobile player, I want the game to stay in landscape, so that the layout does not break when I rotate the device.

#### Acceptance Criteria

1. THE iOS_Shell SHALL declare landscape-left and landscape-right as the only supported interface orientations on iPad.
2. THE Android_Shell SHALL declare sensor landscape as the screen orientation of the main activity.
3. THE Web_Manifest SHALL declare landscape orientation.
4. WHERE the browser supports screen.orientation.lock, THE FableCraft page SHALL request a landscape lock after the first user gesture while in fullscreen or standalone mode on a touch device.
5. IF the device is a mobile device in portrait orientation and the orientation lock is unavailable, THEN THE FableCraft page SHALL show an overlay that asks the player to rotate the device to landscape.
6. WHILE the FableCraft page runs in the Desktop_Shell, THE FableCraft page SHALL skip the orientation lock request and the rotate-device overlay at every window size and aspect ratio.

### Requirement 12: App icons and branding

**User Story:** As a user, I want a recognizable icon and name on my home screen, desktop, taskbar or dock, so that I can find FableCraft easily.

#### Acceptance Criteria

1. THE Build_Tool SHALL generate the App_Icons for the PWA, Desktop, iOS and Android from one source image or one generated drawing.
2. THE App_Icons SHALL include a maskable icon for the PWA and an adaptive icon for Android.
3. THE Packaging_Guide SHALL list every icon size and icon file format produced and its target platform.
4. THE iOS_Shell, THE Android_Shell and THE Desktop_Shell SHALL show the name "FableCraft" under the app icon or in the window title and taskbar entry.
5. THE App_Icons SHALL include a Windows .ico file containing the sizes 16, 24, 32, 48, 64, 128 and 256 pixels.
6. THE App_Icons SHALL include a macOS .icns file generated from a source image of at least 1024x1024 pixels.
7. THE App_Icons SHALL include a Linux PNG icon of at least 512x512 pixels.

### Requirement 13: Documentation and project hygiene

**User Story:** As a developer, I want clear, platform-specific instructions and a clean repository, so that I can rebuild and update the apps later without guesswork.

#### Acceptance Criteria

1. THE Packaging_Guide SHALL be stored in the repository and describe the PWA route, the Desktop route, the Android route and the iOS route as separate sections, with the PWA route listed first as the lowest-friction option for the iPad.
2. THE Packaging_Guide SHALL list the prerequisites, build commands, output file paths and update steps for each route.
3. THE Packaging_Guide SHALL state that shader packs and shader systems are out of scope.
4. THE repository SHALL add Capacitor, Electron and Electron_Builder as development dependencies, each with a pinned exact version.
5. THE repository .gitignore SHALL exclude build outputs, node_modules, Android build directories, iOS derived data, the Electron_Builder output directory and the Desktop installer and archive files (.exe, .dmg, .zip and .AppImage) produced by the build.
6. WHERE a build step needs a secret or signing key, THE repository SHALL store the secret outside the source tree and exclude the secret from version control.
7. THE Packaging_Guide SHALL describe how to produce a release-signed APK as an optional step beyond the debug-signed APK.
8. THE repository SHALL list Electron, Electron_Builder and Capacitor only under development dependencies and keep the game runtime free of dependencies.
9. THE Packaging_Guide Desktop section SHALL list the prerequisites, the build commands for the Windows_Installer and the Portable_Exe on a local Windows machine, the CI_Workflow steps that produce the macOS_App_Package and the Linux_AppImage, the output paths of every Desktop artifact and the update steps.
10. THE Packaging_Guide Desktop section SHALL explain why Electron was chosen and Tauri was rejected, naming the different web engine on each operating system and the unreliable WebGL2 in WebKitGTK on Linux.
11. THE Packaging_Guide Desktop section SHALL explain the Gatekeeper warning for the unsigned and not notarized macOS_App_Package and describe the steps to open the app anyway.
12. THE Packaging_Guide Desktop section SHALL explain that the Windows_Installer and the Portable_Exe are unsigned and describe the Windows SmartScreen warning and the steps to run the app anyway.
13. THE Packaging_Guide Desktop section SHALL describe how to make the Linux_AppImage executable and run it.
14. THE Packaging_Guide Desktop section SHALL describe the update steps as: export worlds, install or replace the app with the new build, and confirm that the worlds are still listed.
15. THE Packaging_Guide SHALL list the Animation_Assets, the size of each asset group and the rights note defined in Requirement 21.14.
16. THE repository .gitignore SHALL leave the loading_animation folder tracked, and THE Build_Tool SHALL ignore every file and directory inside the loading_animation folder except the Animation_Assets_Folder.

### Requirement 14: Desktop shell with Electron

**User Story:** As a desktop player, I want FableCraft as a native application on Windows, macOS and Linux, so that I can play without a browser and with the same behavior on every operating system.

#### Acceptance Criteria

1. THE Desktop_Shell SHALL be an Electron application whose Main_Process loads the Web_Build.
2. THE Desktop_Shell SHALL use the Chromium engine bundled with Electron on Windows, macOS and Linux, so that WebGL2, web workers, pointer lock, IndexedDB and Web Audio behave the same on each operating system.
3. THE Main_Process SHALL create every window with nodeIntegration disabled, contextIsolation enabled and sandboxing enabled.
4. THE Main_Process SHALL load only the Web_Build from the App_Origin and SHALL load no remote content.
5. IF a window requests navigation to a URL outside the App_Origin or requests a new window, THEN THE Main_Process SHALL deny the request.
6. THE Main_Process SHALL apply a Content-Security-Policy that restricts script, worker, connect and frame sources to the App_Origin and to blob: worker sources.
7. IF a window requests a permission other than fullscreen or pointer lock, THEN THE Main_Process SHALL deny the permission request.
8. THE Preload_Script SHALL expose to the page only the functions for the Native_File_Dialog, the fullscreen state and the window close handshake, through contextBridge.
9. THE Desktop_Shell SHALL create a resizable main window with a minimum size of 640 by 360 CSS pixels and the title "FableCraft".

### Requirement 15: Persistent desktop storage

**User Story:** As a desktop player, I want my worlds to still be there every time I launch the app, so that I do not lose progress between sessions or after updates.

#### Acceptance Criteria

1. THE Main_Process SHALL serve the Web_Build from an App_Origin that has the same scheme, host and port on every launch and in every release.
2. THE Main_Process SHALL register the App_Origin as a secure context that supports IndexedDB, web workers, Web Audio and navigator.storage.persist.
3. WHEN the player closes the Desktop_Shell and launches it again, THE Save_Store SHALL list every world saved in earlier launches.
4. WHEN the player installs a newer release of the Desktop_Shell over an earlier release, THE Save_Store SHALL list every world saved by the earlier release.
5. THE Portable_Exe SHALL store its user data in the per-user application data directory of the operating system, so that worlds persist between launches.
6. IF the Save_Store cannot open IndexedDB at startup in the Desktop_Shell, THEN THE FableCraft GUI SHALL show an error message that names storage as unavailable and tells the player to export worlds if any are accessible.

### Requirement 16: Desktop build targets

**User Story:** As a developer on Windows, I want to build the Windows apps locally and the macOS and Linux apps in CI, so that I can ship all three desktop platforms without owning a Mac or a Linux machine.

#### Acceptance Criteria

1. THE Desktop build SHALL use Electron_Builder to package the Desktop_Shell.
2. WHEN the developer runs the documented Windows desktop build command on a local Windows machine, THE Desktop build SHALL produce a Windows_Installer and a Portable_Exe.
3. WHEN the macOS job of the CI_Workflow runs on a macOS runner, THE Desktop build SHALL produce an unsigned and not notarized macOS_App_Package as a .dmg or .zip file.
4. WHEN the Linux job of the CI_Workflow runs on an Ubuntu runner, THE Desktop build SHALL produce a Linux_AppImage.
5. THE Desktop build SHALL write all Desktop artifacts to one output directory that is separate from the Web_Build directory.
6. THE Desktop build SHALL require no Apple developer account, no Windows code-signing certificate and no Linux signing key.
7. IF the developer runs a desktop build command for a target that the current operating system cannot build, THEN THE Desktop build SHALL exit with a non-zero exit code and print the operating system or CI runner that the target requires.
8. THE Windows_Installer SHALL let the player choose the install directory and SHALL create a Start Menu shortcut named "FableCraft".

### Requirement 17: Desktop runtime behavior

**User Story:** As a desktop player, I want fullscreen, mouse look and keyboard play to work exactly as in the browser, so that the desktop app feels at least as good as the web version.

#### Acceptance Criteria

1. WHEN the player presses F11 in the Desktop_Shell, THE Desktop_Shell SHALL toggle the main window between fullscreen and windowed mode.
2. WHEN the player presses the FableCraft fullscreen key F in the Desktop_Shell, THE Desktop_Shell SHALL toggle the main window between fullscreen and windowed mode.
3. WHEN the fullscreen state changes through F11, the F key or the operating system, THE FableCraft page SHALL report the same fullscreen state as the main window.
4. THE Desktop_Shell SHALL support pointer lock, keyboard input and mouse input in the same way as the browser version.
5. WHILE the Platform_Detection_Module reports no touch screen in the Desktop_Shell, THE Input_Controller SHALL keep the Touch_Controls hidden.
6. WHERE the Platform_Detection_Module reports a touch screen in the Desktop_Shell, THE Input_Controller SHALL display the Touch_Controls and continue to accept keyboard and mouse input.
7. WHEN the player presses Escape while the pointer is locked, THE Desktop_Shell SHALL release the pointer lock and FableCraft SHALL open the pause menu.

### Requirement 18: CI matrix for all platforms

**User Story:** As a developer, I want GitHub Actions to build every platform artifact, so that I can download the Windows, macOS, Linux and iOS builds from one workflow run in addition to the local Windows build.

#### Acceptance Criteria

1. THE CI_Workflow SHALL define the builds as a job matrix or as separate jobs, with the Unsigned_IPA and the macOS_App_Package built on a macOS runner, the Linux_AppImage built on an Ubuntu runner and the Windows_Installer built on a Windows runner.
2. WHEN a commit is pushed to the main branch or the developer starts the CI_Workflow manually, THE CI_Workflow SHALL start every platform job.
3. THE CI_Workflow SHALL build the Web_Build once in a single job and SHALL pass that Web_Build to every platform job.
4. WHEN a platform job succeeds, THE CI_Workflow SHALL upload that job's artifacts as downloadable workflow artifacts named after the platform.
5. IF one platform job fails, THEN THE CI_Workflow SHALL let the remaining platform jobs finish, mark the run as failed and keep the step log of every job available.
6. THE CI_Workflow SHALL run without repository secrets for signing or notarization.
7. THE Windows_Installer built by the CI_Workflow SHALL be an option in addition to the local Windows build, and the local Windows build SHALL work without GitHub Actions.

### Requirement 19: Save and open dialogs on Desktop

**User Story:** As a desktop player, I want to export and import worlds with the normal save and open dialogs, so that I can back up and move my worlds easily.

#### Acceptance Criteria

1. WHEN the player chooses to export a world in the Desktop_Shell, THE Desktop_Shell SHALL show a Native_File_Dialog for saving with a default file name derived from the world name and the World_Archive file extension.
2. WHEN the player chooses to import a World_Archive in the Desktop_Shell, THE Desktop_Shell SHALL show a Native_File_Dialog for opening that filters files by the World_Archive file extension.
3. IF the player cancels a Native_File_Dialog, THEN THE FableCraft GUI SHALL leave all worlds unchanged and show no error message.
4. IF writing the exported file fails, THEN THE FableCraft GUI SHALL show an error message that names the failure reason and keep the world in the Save_Store.
5. THE Main_Process SHALL read and write only the file path that the player chose in the Native_File_Dialog.
6. WHERE a Native_File_Dialog is not available, THE FableCraft GUI SHALL use the browser or platform file save or share mechanism described in Requirement 8.
7. WHEN the player closes the Desktop_Shell window, THE Main_Process SHALL delay the close until the Save_Store confirms that all unsaved world changes are written, with a maximum delay of 5000 milliseconds.
8. IF the Save_Store does not confirm the write within 5000 milliseconds of a window close request, THEN THE Main_Process SHALL close the window.

### Requirement 20: Shared code across all platforms

**User Story:** As a developer, I want one game codebase for Desktop, Android and iOS, so that a fix or feature ships to every platform and I never maintain platform forks.

#### Acceptance Criteria

1. THE Web_Build SHALL be the only source of game code for the PWA, the Desktop_Shell, the Android_Shell and the iOS_Shell.
2. THE repository SHALL contain no copies, forks or per-platform branches of the game code in src.
3. THE repository SHALL limit platform differences to the shells (the Electron Main_Process and Preload_Script, the Android_Shell and the iOS_Shell) and to the Platform_Detection_Module.
4. THE Platform_Detection_Module SHALL report the platform (desktop, android, ios or web), the shell type, whether a touch screen is present and which shell features (Native_File_Dialog, fullscreen control and window close handshake) are available.
5. THE FableCraft game modules SHALL query the Platform_Detection_Module for platform and shell information instead of parsing the user agent themselves.
6. WHEN the CI_Workflow packages a shell, THE CI_Workflow SHALL compare the checksums of the Web_Build files inside the package with the checksums of the shared Web_Build and fail the job on any difference.

### Requirement 21: Loading animation

**User Story:** As a player, I want a polished animated intro while the game loads, so that starting FableCraft feels finished.

Criteria 1 to 14 cover the main behavior, one topic each. Criteria 15 to 21 add detail to those topics. The named constants below are defined in one place each and are tuned by the developer: LOADING_ANIMATION_ASSETS_DIR (the Animation_Assets_Folder path), LOADING_ANIMATION_STEPS_PER_SECOND (initial value 11, tuned so that 48 Animation_Steps line up with the 4.3 second Logo_Sound), SPLASH_MAX_HOLD_MS (10000), SPLASH_FADE_MS (500) and SPLASH_REDUCED_MOTION_HOLD_MS (1500).

#### Acceptance Criteria

1. WHEN the Build_Tool produces the Web_Build, THE Build_Tool SHALL copy the Animation_Assets from the Animation_Assets_Folder into the Web_Build and SHALL exclude the Java class files, the mixin JSON file, fabric.mod.json and the META-INF directory.
2. WHEN FableCraft starts on any Target_Platform (the Desktop_Shell, the Android_Shell, the iOS_Shell, the PWA or a plain browser), THE Splash_Screen SHALL play the Loading_Animation full screen on a dark background before the title screen, centered and scaled to fit the Safe_Area with the aspect ratio kept, at every viewport width from 640 to 3840 CSS pixels.
3. WHEN the Splash_Screen plays, THE Loading_Animation SHALL draw the 48 Animation_Steps from the 12 Animation_Atlas files in order together with the Studios_Image at the rate of LOADING_ANIMATION_STEPS_PER_SECOND and SHALL end with a fade of SPLASH_FADE_MS into the title screen, using canvas drawing or CSS sprite drawing and no new runtime library.
4. WHILE the Loading_Animation plays on a Baseline_Device, THE Loading_Animation SHALL keep at most 2 Animation_Atlas files decoded at the same time (the current one and the next one) and SHALL release each Animation_Atlas after the last Animation_Step of that atlas has been drawn, and THE Loading_Animation SHALL show the first Animation_Step as soon as Animation_Atlas 0 is decoded.
5. WHEN the Loading_Animation has finished and the FableCraft startup work (texture generation and font generation) is complete, THE Splash_Screen SHALL hide and show the title screen, and IF 10 seconds (SPLASH_MAX_HOLD_MS) have passed since the Splash_Screen appeared and either condition is still unmet, THEN THE Splash_Screen SHALL hide and show the title screen.
6. WHEN the player taps, clicks or presses a key after the first Animation_Step has been displayed, THE Splash_Screen SHALL skip the Loading_Animation to its end and start the fade into the title screen.
7. WHILE the audio context is running at the start of the Splash_Screen, THE Audio_Engine SHALL play the Logo_Sound in sync with the first Animation_Step at a volume scaled by the Master_Volume.
8. WHERE the browser reports the prefers-reduced-motion setting, THE Splash_Screen SHALL show only the final composed frame with the Studios_Image for SPLASH_REDUCED_MOTION_HOLD_MS and then fade into the title screen, with no sprite animation.
9. WHEN FableCraft has already shown the Splash_Screen since the app launched, THE FableCraft page SHALL skip the Splash_Screen when the player returns from a world to the title screen and when the app resumes from the background (Requirement 10).
10. WHEN the world-loading screen is shown by showLoading, THE FableCraft GUI SHALL keep the dirt background and the progress bar and SHALL also show a small looped version of the Loading_Animation (the last assembled pose or a short loop of the 6 logo pieces) that advances with the same loading progress value as the progress bar, so that the loop adds no delay to the world start.
11. WHEN the conversion tooling is available on the build machine, THE Build_Tool SHALL convert the Animation_Atlas files and the Studios_Image to lossless or near-lossless WebP with an alpha channel and the Logo_Sound to OGG or AAC/MP3, keep the original PNG and WAV files as fallbacks for platforms without support, print the final size of the Animation_Assets in the Build_Report, and keep dist/fablecraft.html building without the Animation_Assets.
12. WHEN the Service_Worker caches the Web_Build, THE Service_Worker SHALL cache the Animation_Assets so that the PWA plays the Splash_Screen without a network connection, and THE Build_Tool SHALL include the Animation_Assets in the Android_Shell, iOS_Shell and Desktop_Shell packages.
13. IF an Animation_Asset fails to load or decode, THEN THE Splash_Screen SHALL skip the Loading_Animation without showing an error dialog and show the title screen.
14. THE Build_Tool SHALL add the Zlib licence text and the author credit (Cheyao, Animated Loading Screen, https://github.com/cheyao/animated-logo) to a third-party notices file included in the Web_Build, and THE Packaging_Guide SHALL show the same notice and state that the artwork resembles the Mojang Studios intro, that the resemblance may involve Mojang or Microsoft intellectual property that the Zlib licence of the mod code does not cover, that the Animation_Assets are used for local and personal builds at the user's own responsibility, and that the Animation_Assets_Folder can be replaced by original artwork before any public distribution or app store release.
15. THE Build_Tool SHALL read the Animation_Assets_Folder path from the single constant LOADING_ANIMATION_ASSETS_DIR, so that the developer can swap the artwork by changing that constant or the folder content.
16. THE Splash_Screen SHALL carry an aria-label and SHALL leave keyboard focus free to move, so that the Splash_Screen does not trap focus.
17. WHILE the active Quality_Tier is Low, THE FableCraft GUI SHALL omit the looped Loading_Animation from the world-loading screen.
18. THE Loading_Animation SHALL read the frame rate, the maximum hold, the fade duration and the reduced-motion hold from the named constants LOADING_ANIMATION_STEPS_PER_SECOND, SPLASH_MAX_HOLD_MS, SPLASH_FADE_MS and SPLASH_REDUCED_MOTION_HOLD_MS.
19. WHEN the first tap, click or key press occurs during the Splash_Screen, THE Audio_Engine SHALL treat that gesture as the audio-unlock gesture of Requirement 9, including a gesture that occurs before the first Animation_Step is displayed.
20. IF a tap, click or key press occurs before the first Animation_Step has been displayed, THEN THE Splash_Screen SHALL continue the Loading_Animation without skipping.
21. IF the audio context is locked at the start of the Splash_Screen, THEN THE Loading_Animation SHALL play without sound and THE Audio_Engine SHALL leave the Logo_Sound unplayed for the rest of that Splash_Screen, including after the audio context starts running.
22. IF the next Animation_Atlas is not decoded when the Loading_Animation needs the next Animation_Step, THEN THE Loading_Animation SHALL show a progress state and keep the last complete Animation_Step on screen until that Animation_Atlas is decoded.
