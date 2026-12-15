<div align="center">

# Noctavia: Seven Chapters of Rain
### 十一月的萧邦 · 夜曲（诺克维亚 3D 雨夜开放世界）

[![Play Live on GitHub Pages](https://img.shields.io/badge/%F0%9F%8E%AE_Play_Live_in_Browser-GitHub_Pages-f3c98b?style=for-the-badge&labelColor=050811)](https://892069773-stack.github.io/noctavia-open-world/)
[![WebGL 2.0](https://img.shields.io/badge/Engine-Pure_WebGL_2.0-38bdf8?style=for-the-badge&labelColor=0b1220)](./src/render_engine.js)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero_(Vanilla_JS)-34d399?style=for-the-badge&labelColor=0b1220)](./src/)
[![Enterable Buildings](https://img.shields.io/badge/Open_World-92_Enterable_Buildings-c084fc?style=for-the-badge&labelColor=0b1220)](./src/interiors.js)
[![License: MIT](https://img.shields.io/badge/License-MIT-94a3b8?style=for-the-badge&labelColor=0b1220)](./LICENSE)

**Pure WebGL2 3D Gothic Rainy Open World · Zero-Dependency Custom PBR Engine · Planar Canal Reflections · 7-Chapter Stealth Mystery & Nocturne Score**  
**纯原生 WebGL2 零外部依赖 3D 哥特雨夜开放世界 · 自研双层湿石板 PBR 与运河平面反射引擎 · 92 栋可进入室内建筑 · 7 章潜行悬疑追逃与《夜曲》原声实录**

### 🎮 [**Play Live in Browser (GitHub Pages) → `https://892069773-stack.github.io/noctavia-open-world/`**](https://892069773-stack.github.io/noctavia-open-world/)

*No build step · No Three.js / Babylon.js · No external CDN requests · Runs directly in any modern WebGL2 desktop browser (`简体中文` / `繁體中文` / `English`).*

</div>

---

## 🌑 Midnight Visual Showcase · 雨夜实机画面

| **01 · Midnight Title Over Moonshadow Piazza · 午夜主界面与圣诺克双塔** | **02 · Brass Storm Lantern & Wet Cobblestone PBR · 手提黄铜风灯与雨夜广场** |
| :---: | :---: |
| ![Midnight Title Over Moonshadow Piazza](./docs/screenshots/01_midnight_title_cathedral.png) | ![Moonshadow Piazza First-Person Brass Lantern](./docs/screenshots/02_moonshadow_piazza_lantern.png) |
| *Live 3D midnight rain panorama over Moonshadow Piazza & Cathedral of St. Noctis stained-glass lancets.* | *First-person weathered brass lantern, carved stone fountain candles, wet cobble puddles & live《夜曲》FFT spectrum.* |

| **03 · Dusktide Canal Planar Reflections & Ripples · 黯潮运河平面反射与雨滴涟漪** | **04 · Storm Curfew Pursuit & White-Beak Pursuer · 暴雨宵禁追猎与白喙凶影** |
| :---: | :---: |
| ![Dusktide Canal Midnight Reflections](./docs/screenshots/03_dusktide_canal_reflections.png) | ![Storm Curfew Pursuit Under Vaulted Stone Arch](./docs/screenshots/04_storm_curfew_pursuit.png) |
| *Cinematic `[H]` view along Dusktide Canal: concentric raindrop ripples & anisotropic 2700K streetlamp reflection ribbons.* | *Chapter 3 storm curfew beneath vaulted stone arches facing the White-Beak Pursuer's crimson lantern aura.* |

---

## ✨ What Makes Noctavia Special · 核心工程与玩法亮点

### 1. Pure Zero-Dependency Custom WebGL2 PBR Engine · 纯手写零依赖 WebGL2 渲染管线
Built entirely from scratch on raw **WebGL 2.0 / GLSL ES 3.00** (`RGBA16F` HDR MRT framebuffers, 35 compiled shader programs, zero third-party 3D libraries):
- **Narkowicz ACES Filmic Tone Mapping & Midnight Chiaroscuro Grading**: Deep obsidian-blue night shadows with protected local lantern & streetlamp micro-contrast, cold-moonlight (`8500K`) vs warm-incandescent (`2300K–2700K`) split-toning, dual-tap silver-halide micro film grain, triangular IGN anti-banding dither, and optical $\cos^4$ lens vignette.
- **Dual-Lobe Wet Cobblestone & Puddle Micro-Realism**: Porosity-darkened masonry with a dual-layer capillary seepage & standing-puddle mask (`roughness 0.044–0.076`, grazing Fresnel `F0 = 0.022–0.038`), 3-octave concentric raindrop ripple rings, and view-aligned anisotropic GGX stretched streetlamp reflection ribbons across wet quays and **Dusktide Canal (黯潮运河)**.
- **Soft Lunar PCF Shadows & Volumetric Mie Light Halos**: 8/12-tap IGN-rotated Vogel-Poisson soft shadow filtering, street-plinth & crevice ambient occlusion, and analytical + instanced Henyey-Greenstein / Mie volumetric glow halos around forged-iron streetlamps, the handheld brass storm lantern, Cathedral rose/lancet stained glass, and multi-stroke storm lightning flashes.
- **31-Layer Hybrid Procedural + Photogrammetry PBR Array**: Runtime `TEXTURE_2D_ARRAY` material synthesis combining multi-octave 3×3 Scharr micro-relief normal sharpening, chipped stone bevels, deep mortar-joint AO cavities (`0.03–0.09`), rainwater runoff streaks, and metallic brass / verdigris copper / forged iron ORM curves.

### 2. Fictional 1888 Gothic Canal City of Noctavia · 虚构 1888 哥特雾城「诺克维亚」
Explore a dense, atmospheric nocturnal water-city crafted specifically for seamless outdoor-to-indoor roaming:
- **92 Seamless Enterable Buildings**: Step directly through doors (`[E]`) into St. Noctis Cathedral (`圣诺克大教堂`), Moonshadow Belfry clockwork workshop (`月影钟楼`), mask-carver studios, apothecaries, antique bookshops, black-glass conservatories, abandoned abbey halls, and canal-side taverns without loading screens.
- **Multi-Modal Nocturnal Traversal**: Roam in **3rd-Person Black Overcoat** (`[1]`), **1st-Person Brass Storm Lantern** (`[F]`), **Nocturnal Raven Flight** (`[V]`) soaring above rooftops and spires, **Midnight Vintage Tram** (`[T]`), **Dark-Wood Canal Skiff / 黑木窄舟** (`[B]`) gliding down 4 narrow water alleys (`议事厅后水巷`, `夜巡者水巷`, `灰鸦水巷`, `琥珀水巷`), or **MV Director Camera Tour** (`[C]`).
- **Interactive Noctavia Cartography (`[M]`)**: Full vector parchment map (`诺克维亚水城详图 · NOCTAVIA CARTOGRAPHY`) with district landmarks, indoor floor tracking, quest pin guidance (`[Q]`), and one-click landmark / alley fast travel.

### 3. Seven-Chapter Gothic Detective & Stealth Campaign · 「夜的七章」悬疑解谜与潜行追逃
Play either **Free-Roam Nocturne Mode (自由模式 · 夜曲漫游)** for pure sightseeing & music appreciation, or launch **Story Mode: Seven Chapters of Night (剧情模式 · 夜的七章)** set on *November 7, 1888*:

| Chapter · 章节 | Title · 篇章标题 | Key Investigation, Stealth & Puzzle Beat · 核心调查与机制 |
| :--- | :--- | :--- |
| **Chapter I** | `夜的第一章` · 黄昏城门与黑绒马车 | North Gatehouse Watch ledger inspection & witness questioning |
| **Chapter II** | `夜的第二章` · 停摆钟楼与镀金怀表 | Cathedral altar manuscript & **`11:07:21` Pocket-Watch Dial Cipher** |
| **Chapter III** | `夜的第三章` · 暴雨宵禁与白喙假面 | Storm curfew stealth evasion against the **White-Beak Pursuer** (`[X]` lantern off / alley hiding) |
| **Chapter IV** | `夜的第四章` · 黑玻璃花房与四季星盘 | Black-glass conservatory key hunt & **Four-Seasons White Rose Astrolabe** |
| **Chapter V** | `夜的第五章` · 荒废修道院与烛火密卷 | Melted wax seal & **Candle-Flame Silver-Ink Parchment Revelation** |
| **Chapter VI** | `夜的第六章` · 迷雾渡船与残酷乐章 | Waterside pavilion **E♭-Minor Six-Note Nocturne Piano Motif** (`D♯4–F♯4–A♯4–C♯5–C5–A♯4`) |
| **Chapter VII** | `夜的第七章` · 幽冥山顶与终场夜曲 | Summit marble angel monument finale ritual & silver moonlit epilogue |

- **Lantern Light vs. Shadow Stealth Loop**: Your brass storm lantern illuminates clues in pitch-dark alleys, but attracts the crimson-lantern **White-Beak Pursuer (白喙凶影)**. Extinguish your flame and crouch (`[X]`), slip into street-corner hiding spots, throw distraction items (`[Z]`), or trigger an emergency high-beam lantern flare (`[R]`) to stun at close range.
- **4 Custom Interactive HTML5 Canvas Puzzles**: Gilded Pocket-Watch Cipher (`time_cipher`), Four-Seasons Rose Astrolabe (`rose_mechanism`), Candle-Flame Thermal Ink Reader (`parchment_reader`), and playable Polyphonic Nocturne Piano (`piano_motif`).

### 4. Original《夜曲》Soundtrack & Spatial Web Audio · 《夜曲》原声实录与实时频谱声景
- **Full《夜曲》Score + Real-Time FFT Visualizer**: Synchronized lyrics banner, live frequency spectrum bar, petal rain density slider, and resilient procedural Web Audio fallback synthesizer.
- **3D Foley & Environmental Audio**: Layered rain-on-slate/umbrella ambience, cobblestone & puddle footsteps, cathedral bell tolls, canal water lapping, heart-rate pursuit proximity pulsing (`BPM`), and voiced NPC barks.

---

## 🕹️ Controls · 操作键位速查

| Key / Input | Action (EN) | 操作说明 (中文) |
| :--- | :--- | :--- |
| `W` `A` `S` `D` / Arrows | Move / Steer Skiff / Fly Raven | 角色移动 / 驾驶黑木窄舟 / 夜鸦飞行 |
| `Mouse Drag` / Pointer Lock | Orbit / Look Around (`Scroll` to Zoom) | 视角环视（滚轮缩放视距） |
| `Shift` | Sprint (uses Stamina) | 疾跑（消耗体力条） |
| `E` | Enter/Exit Building · Talk · Inspect Clue · Hide | 推门进出室内 / 对话 / 调查线索 / 藏匿 |
| `F` / `1` | Toggle 1st-Person Lantern / 3rd-Person Coat | 切换第一人称提灯漫步 / 第三人称黑大衣 |
| `X` | Extinguish/Light Lantern & Stealth Crouch | 熄灭/点亮手提风灯并进入潜行 |
| `R` / `Z` / `C` | Lantern Stun Flare / Use Basket Item / Medkit | 强光爆发眩晕凶影 / 投掷行囊道具 / 急救药包（剧情模式） |
| `V` / `T` / `B` | Raven Flight / Midnight Tram / Canal Skiff | 化身夜鸦翱翔 / 搭乘午夜电车 / 搭乘黑木窄舟（自由模式） |
| `M` / `Q` / `J` | Noctavia Full Map / Ping Objective / Clue Journal | 诺克维亚水城详图 / 目标寻路指引 / 线索与谜题手稿 |
| `G` / `P` / `H` | Graphics & Weather Drawer / Photo Capture / Pure HUD-Free View | 画质与天气抽屉 / 实景摄影快门 / 纯净无 UI 视野 |
| `Esc` | Pause / Return to Main Title Screen | 暂停或返回主菜单（自动本地存档） |

---

## 🚀 1-Command Local Quick Start · 本地一键运行

No `npm install`, bundler, or server backend is needed. Start any static HTTP server from the repository root:

```bash
git clone https://github.com/892069773-stack/noctavia-open-world.git
cd noctavia-open-world
python3 -m http.server 8080
```

Then open **`http://localhost:8080/`** in Chrome, Edge, Safari, or Firefox (with hardware-accelerated WebGL 2.0 enabled).

---

## 🏗️ Modular Architecture · 零依赖模块化工程架构

All Base64 bloat has been cleanly decoupled into real binary files under `assets/` hydrated in parallel by `src/bootstrap.js`, followed by **15 standalone vanilla JS engine & gameplay modules** loaded in deterministic dependency order:

```text
noctavia-open-world/
├── index.html                  # Clean relative-path entry shell (GitHub Pages subpath-ready)
├── styles/
│   └── main.css                # Glassmorphic midnight HUD, cartography modal & title UI styles
├── src/
│   ├── bootstrap.js            # Parallel binary asset fetcher, memory hydrator & sequential loader
│   ├── pbr_textures.js         # [01] 31-layer procedural + scanned Scharr micro-relief PBR array
│   ├── prop_assets.js          # [02] 33 high-craft Gothic street props (streetlamps, skiffs, wells)
│   ├── world_geometry.js       # [03] Noctavia districts, canals, arched bridges & 92 building shells
│   ├── interiors.js            # [04] 92 seamless enterable interiors (Cathedral, Belfry, workshops)
│   ├── human_assets.js         # [05] Smooth-normal rigged human meshes, wet-wool coats & atlas loader
│   ├── character.js            # [06] 1P weathered brass storm lantern, gloved hand & 3P locomotion
│   ├── render_engine.js        # [07] Raw WebGL2 deferred/forward HDR pipeline, ACES, puddles & planar water
│   ├── weather_director.js     # [08] Dynamic midnight rain, Noctavia mist, lightning & atmospheric presets
│   ├── npcs.js                 # [09] 10 story cast characters + ambient umbrella pedestrians & barks
│   ├── killer_assets.js        # [10] White-Beak Pursuer porcelain mask, wet leather & crimson lantern mesh
│   ├── killer_ai.js            # [11] Sight/lantern-light perception, patrol graph, pursuit & stun AI
│   ├── world_interactions.js   # [12] Doors, hiding spots, throwable distractions & spatial triggers
│   ├── quest_story.js          # [13] 7-chapter mystery state machine, dialogues & 4 Canvas puzzles
│   ├── map_nav.js              # [14] Noctavia Cartography [M] renderer, minimap & A* path guidance
│   └── game_app.js             # [15] Main loop, Web Audio《夜曲》FFT engine, trilingual UI & save system
├── assets/
│   ├── manifest.json           # Deterministic asset manifest (152 binary files, 0 external URLs)
│   ├── audio/nocturne_soul.m4a # Embedded《夜曲》full soundtrack payload
│   ├── textures/*.jpg          # 76 compact hybrid PBR albedo/detail textures
│   ├── sfx/*                   # 53 spatial foley & environmental audio clips
│   └── voice/*.m4a             # 22 character dialogue voice lines
├── docs/screenshots/           # 4 verified 1920x1080 deep-night WebGL2 captures
└── LICENSE                     # MIT License
```

---

## 📜 Attribution & License · 版权声明与开源协议

- **Code & 3D WebGL2 Engine**: Released under the [MIT License](./LICENSE) (`Copyright (c) 2026 Johnny Shelby / 892069773-stack`).
- **World & Narrative**: *Noctavia (诺克维亚)* is an entirely fictional 1888 Gothic water-city setting created for non-commercial interactive graphics & game engineering showcase purposes.
- **Musical Homage**: Inspired by the nocturnal aesthetics of *November's Chopin (十一月的萧邦 — 夜曲 / 夜的第七章)*. Included audio is provided strictly for non-commercial portfolio demonstration; the engine also includes a built-in real-time procedural Web Audio nocturnal synthesizer fallback.
