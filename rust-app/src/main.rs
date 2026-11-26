#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::borrow::Cow;
use tao::{
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::{Fullscreen, WindowBuilder},
};
use wry::{http::Response, WebViewBuilder};

#[derive(Debug, Clone, Copy)]
enum UserEvent {
    ToggleFullscreen,
    Quit,
    ListMods,
}

fn mod_roots() -> Vec<std::path::PathBuf> {
    let mut roots = Vec::new();
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            roots.push(exe_dir.join("mods"));
            if let Some(p1) = exe_dir.parent().and_then(|p| p.parent()).and_then(|p| p.parent()) {
                roots.push(p1.join("mods"));
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd.join("mods"));
    }
    roots
}

fn safe_mod_path(base: &std::path::Path, rel: &str) -> Option<std::path::PathBuf> {
    if rel.is_empty() || rel.contains('\0') || rel.contains('\\') || rel.starts_with('/') {
        return None;
    }
    for seg in rel.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." || seg.contains(':') {
            return None;
        }
    }
    let canon_base = std::fs::canonicalize(base).ok()?;
    let target = base.join(rel);
    let canon_target = std::fs::canonicalize(&target).ok()?;
    if !canon_target.starts_with(&canon_base) {
        return None;
    }
    Some(canon_target)
}

fn build_mods_index_json() -> String {
    let mut items = Vec::new();
    for root in mod_roots() {
        let Ok(entries) = std::fs::read_dir(&root) else { continue };
        for entry in entries.flatten() {
            let folder = entry.file_name().to_string_lossy().to_string();
            if folder.is_empty() || folder == "examples" {
                if folder == "examples" {
                    if let Ok(ex) = std::fs::read_dir(entry.path()) {
                        for sub in ex.flatten() {
                            let sub_name = sub.file_name().to_string_lossy().to_string();
                            let rel = format!("examples/{}/mod.json", sub_name);
                            if let Some(mj) = safe_mod_path(&root, &rel) {
                                if let Ok(txt) = std::fs::read_to_string(&mj) {
                                    items.push(format!(r#"{{"folder":"examples/{}","manifest":{}}}"#, sub_name.replace('"', ""), txt.trim()));
                                }
                            }
                        }
                    }
                }
                continue;
            }
            let rel = format!("{}/mod.json", folder);
            if let Some(mj) = safe_mod_path(&root, &rel) {
                if let Ok(txt) = std::fs::read_to_string(&mj) {
                    items.push(format!(r#"{{"folder":"{}","manifest":{}}}"#, folder.replace('"', ""), txt.trim()));
                }
            }
        }
    }
    format!("[{}]", items.join(","))
}

const INDEX_HTML: &[u8] = include_bytes!("../../dist/web/index.html");
const STYLE_CSS: &[u8] = include_bytes!("../../dist/web/style.css");
const GAME_JS: &[u8] = include_bytes!("../../dist/web/game.js");
const WORKER_JS: &[u8] = include_bytes!("../../dist/web/worker-source.js");

fn asset_response(path: &str) -> Response<Cow<'static, [u8]>> {
    let clean = path.trim_start_matches('/');

    // Serve safe mods-index.json and mods/<modid>/<file> with traversal & symlink checks
    if clean == "mods-index.json" {
        let json = build_mods_index_json();
        return Response::builder()
            .status(200)
            .header("Content-Type", "application/json")
            .header(
                "Content-Security-Policy",
                "default-src 'self' app: blob: data:; script-src 'self' app: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' app:; img-src 'self' data: blob: app:; connect-src 'self' app:;",
            )
            .body(Cow::Owned(json.into_bytes()))
            .unwrap();
    }
    if let Some(rel) = clean.strip_prefix("mods/") {
        for root in mod_roots() {
            if let Some(candidate) = safe_mod_path(&root, rel) {
                if candidate.is_file() {
                    if let Ok(data) = std::fs::read(&candidate) {
                        let mime = if clean.ends_with(".png") {
                            "image/png"
                        } else if clean.ends_with(".json") {
                            "application/json"
                        } else if clean.ends_with(".js") {
                            "application/javascript; charset=utf-8"
                        } else {
                            "application/octet-stream"
                        };
                        return Response::builder()
                            .status(200)
                            .header("Content-Type", mime)
                            .header(
                                "Content-Security-Policy",
                                "default-src 'self' app: blob: data:; script-src 'self' app: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' app:; img-src 'self' data: blob: app:; connect-src 'self' app:;",
                            )
                            .body(Cow::Owned(data))
                            .unwrap();
                    }
                }
            }
        }
        return Response::builder()
            .status(404)
            .header("Content-Type", "text/plain; charset=utf-8")
            .body(Cow::Borrowed(b"Not Found" as &[u8]))
            .unwrap();
    }

    // Check if a file override exists in resourcepacks/ next to the executable
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let candidate = exe_dir.join("resourcepacks").join(clean);
            if candidate.is_file() {
                    if let Ok(data) = std::fs::read(&candidate) {
                        let mime = if clean.ends_with(".png") {
                            "image/png"
                        } else if clean.ends_with(".json") {
                            "application/json"
                        } else if clean.ends_with(".js") {
                            "application/javascript; charset=utf-8"
                        } else if clean.ends_with(".css") {
                            "text/css; charset=utf-8"
                        } else if clean.ends_with(".ogg") || clean.ends_with(".mp3") {
                            "audio/ogg"
                        } else {
                            "application/octet-stream"
                        };
                        return Response::builder()
                            .status(200)
                            .header("Content-Type", mime)
                            .header(
                                "Content-Security-Policy",
                                "default-src 'self' app: blob: data:; script-src 'self' app: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' app:; img-src 'self' data: blob: app:; connect-src 'self' app:;",
                            )
                            .body(Cow::Owned(data))
                            .unwrap();
                    }
                }
        }
    }

    let (status, mime, body): (u16, &str, &'static [u8]) = match clean {
        "" | "index.html" => (200, "text/html; charset=utf-8", INDEX_HTML),
        "style.css" => (200, "text/css; charset=utf-8", STYLE_CSS),
        "game.js" => (200, "application/javascript; charset=utf-8", GAME_JS),
        "worker-source.js" => (200, "application/javascript; charset=utf-8", WORKER_JS),
        _ => (404, "text/plain; charset=utf-8", b"Not Found"),
    };
    Response::builder()
        .status(status)
        .header("Content-Type", mime)
        .header(
            "Content-Security-Policy",
            "default-src 'self' app: blob: data:; script-src 'self' app: blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' app:; img-src 'self' data: blob: app:; connect-src 'self' app:;",
        )
        .body(Cow::Borrowed(body))
        .unwrap()
}

fn main() -> wry::Result<()> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let rp_dir = exe_dir.join("resourcepacks");
            let _ = std::fs::create_dir_all(&rp_dir);
            let readme = rp_dir.join("README.txt");
            if !readme.exists() {
                let _ = std::fs::write(readme, "Place custom resource pack files here (e.g. style.css, textures, audio) to override game assets.");
            }
            let mods_dir = exe_dir.join("mods");
            let _ = std::fs::create_dir_all(&mods_dir);
        }
    }
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new()
        .with_title("MossCraft")
        .with_inner_size(tao::dpi::LogicalSize::new(1280.0, 720.0))
        .build(&event_loop)
        .expect("failed to create window");

    let webview = WebViewBuilder::new()
        .with_custom_protocol("app".into(), |_id, request| {
            let path = request.uri().path();
            asset_response(path)
        })
        .with_url("app://fablecraft/index.html")
        .with_ipc_handler(move |req| {
            if req.body() == "fullscreen" {
                let _ = proxy.send_event(UserEvent::ToggleFullscreen);
            } else if req.body() == "quit" {
                let _ = proxy.send_event(UserEvent::Quit);
            } else if req.body() == "list_mods" {
                let _ = proxy.send_event(UserEvent::ListMods);
            }
        })
        .build(&window)?;

    let mut is_fullscreen = false;
    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(UserEvent::Quit) => *control_flow = ControlFlow::Exit,
            Event::UserEvent(UserEvent::ListMods) => {
                let json = build_mods_index_json();
                let _ = webview.evaluate_script(&format!("window.__fcModsList && window.__fcModsList({});", json));
            }
            Event::UserEvent(UserEvent::ToggleFullscreen) => {
                is_fullscreen = !is_fullscreen;
                window.set_fullscreen(if is_fullscreen {
                    Some(Fullscreen::Borderless(None))
                } else {
                    None
                });
            }
            Event::WindowEvent { event, .. } => match event {
                WindowEvent::CloseRequested => *control_flow = ControlFlow::Exit,
                WindowEvent::KeyboardInput { event, .. } => {
                    if event.state == tao::event::ElementState::Pressed
                        && event.logical_key == tao::keyboard::Key::F11
                    {
                        is_fullscreen = !is_fullscreen;
                        window.set_fullscreen(if is_fullscreen {
                            Some(Fullscreen::Borderless(None))
                        } else {
                            None
                        });
                    }
                }
                _ => {}
            },
            _ => {}
        }
    });
}
