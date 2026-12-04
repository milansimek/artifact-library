use fframes::{Duration, FFramesContext, Frame, Overlap, Scene, Svgr, Transform};

use crate::theme::{
    BRAND_BLUE_BRIGHT, CYAN_BRIGHT, EASE_IN_OUT_MED, EASE_OUT_FAST, EMERALD, FONT_MONO, FONT_SANS,
    aura_bg, beat_pulse, brand_icon, chapter_eyebrow, clamp01, cursor_svg, ease_val, fade_in,
    fade_out, scale_about, scene_fade, spring_val, subtle_grid, typed_text,
};

fn lerp(a: f32, b: f32, p: f32) -> f32 {
    a + (b - a) * clamp01(p)
}

fn lerp3(a: f32, b: f32, c: f32, p1: f32, p2: f32) -> f32 {
    lerp(lerp(a, b, p1), c, p2)
}

fn lerp_rgb(a: (u8, u8, u8), b: (u8, u8, u8), p: f32) -> (u8, u8, u8) {
    let t = clamp01(p);
    let r = (a.0 as f32 + (b.0 as f32 - a.0 as f32) * t).round().clamp(0.0, 255.0) as u8;
    let g = (a.1 as f32 + (b.1 as f32 - a.1 as f32) * t).round().clamp(0.0, 255.0) as u8;
    let bl = (a.2 as f32 + (b.2 as f32 - a.2 as f32) * t).round().clamp(0.0, 255.0) as u8;
    (r, g, bl)
}

fn mix3_hex(a: (u8, u8, u8), b: (u8, u8, u8), c: (u8, u8, u8), p1: f32, p2: f32) -> String {
    let rgb = lerp_rgb(lerp_rgb(a, b, p1), c, p2);
    format!("#{:02X}{:02X}{:02X}", rgb.0, rgb.1, rgb.2)
}

fn mix2_hex(a: (u8, u8, u8), b: (u8, u8, u8), p: f32) -> String {
    let rgb = lerp_rgb(a, b, p);
    format!("#{:02X}{:02X}{:02X}", rgb.0, rgb.1, rgb.2)
}

fn smoothstep01(x: f32) -> f32 {
    let t = clamp01(x);
    t * t * (3.0 - 2.0 * t)
}

// ============================================================================
// Scene 4: ChartsStylesScene — Interactive Apache ECharts, Collapsible Sidebar & 3 Styles
// ============================================================================

#[derive(Debug)]
pub struct ChartsStylesScene;

impl Scene for ChartsStylesScene {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(6.0)
    }

    fn overlap(&self) -> Overlap {
        Overlap::Previous(0.4)
    }

    fn render_frame<'a>(&'a self, frame: Frame, _ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let t = frame.seconds();
        let env_op = scene_fade(&frame, 6.4, 0.4, 0.4);

        // Live Style Switcher transitions: Clean (<2.6s) -> Porcelain (2.6..4.0s) -> Bold (>=4.0s)
        let p_porcelain = clamp01(ease_val(&frame, 2.6, 0.0, 1.0, &EASE_OUT_FAST));
        let p_bold = clamp01(ease_val(&frame, 4.0, 0.0, 1.0, &EASE_OUT_FAST));

        // Smooth theme interpolation across Clean / Porcelain / Bold
        let shell_bg = mix3_hex((20, 26, 36), (250, 248, 245), (13, 17, 23), p_porcelain, p_bold);
        let topbar_bg = mix3_hex((15, 20, 29), (242, 237, 230), (8, 11, 16), p_porcelain, p_bold);
        let side_bg = mix3_hex((17, 23, 33), (245, 241, 235), (10, 14, 20), p_porcelain, p_bold);
        let card_bg = mix3_hex((26, 34, 48), (255, 255, 255), (17, 24, 36), p_porcelain, p_bold);
        let shell_border =
            mix3_hex((41, 52, 69), (226, 218, 207), (34, 211, 238), p_porcelain, p_bold);
        let inner_line =
            mix3_hex((37, 48, 66), (231, 224, 214), (30, 45, 68), p_porcelain, p_bold);
        let ink = mix3_hex((241, 245, 249), (28, 25, 23), (248, 250, 252), p_porcelain, p_bold);
        let muted = mix3_hex((148, 163, 184), (120, 113, 108), (148, 163, 184), p_porcelain, p_bold);
        let accent = mix3_hex((40, 106, 250), (194, 65, 12), (34, 211, 238), p_porcelain, p_bold);
        let accent_soft =
            mix3_hex((21, 37, 68), (255, 237, 213), (12, 43, 53), p_porcelain, p_bold);
        let trend_col =
            mix3_hex((34, 211, 238), (234, 88, 12), (245, 158, 11), p_porcelain, p_bold);
        let bar_top = mix3_hex((59, 130, 246), (194, 65, 12), (34, 211, 238), p_porcelain, p_bold);
        let bar_bot = mix3_hex((29, 78, 216), (249, 115, 22), (2, 132, 199), p_porcelain, p_bold);
        let bar_hi_top =
            mix3_hex((96, 165, 250), (234, 88, 12), (245, 158, 11), p_porcelain, p_bold);
        let tip_bg = mix3_hex((15, 23, 42), (28, 25, 23), (10, 15, 26), p_porcelain, p_bold);
        let dot_col = mix3_hex((51, 65, 85), (214, 206, 194), (51, 65, 85), p_porcelain, p_bold);

        let shell_rx = lerp3(16.0, 10.0, 20.0, p_porcelain, p_bold);
        let shell_sw = lerp3(1.5, 1.5, 2.2, p_porcelain, p_bold);
        let card_rx = lerp3(14.0, 9.0, 16.0, p_porcelain, p_bold);

        // Header entrance
        let title_op = fade_in(&frame, 0.22);
        let title_dy = spring_val(&frame, 0.22, 22.0, 0.0, true);
        let shell_op = fade_in(&frame, 0.28);
        let shell_dy = spring_val(&frame, 0.28, 30.0, 0.0, false);

        // Style switcher sliding pill geometry (x=1360, y=132, w=440, h=54)
        let pill_x = lerp3(1366.0, 1498.0, 1666.0, p_porcelain, p_bold);
        let pill_w = lerp3(128.0, 164.0, 128.0, p_porcelain, p_bold);
        let pill_fill = mix3_hex((40, 106, 250), (194, 65, 12), (34, 211, 238), p_porcelain, p_bold);
        let clean_txt = if t < 2.6 { "#FFFFFF" } else { "#94A3B8" };
        let porc_txt = if (2.6..4.0).contains(&t) {
            "#FFFFFF"
        } else {
            "#94A3B8"
        };
        let bold_txt = if t >= 4.0 { "#0B0F17" } else { "#94A3B8" };
        let active_style_name = if t < 2.6 {
            "Clean"
        } else if t < 4.0 {
            "Porcelain"
        } else {
            "Bold"
        };

        // Collapsible .side navigation width:
        // 270px (0..1.6s) -> collapses to 0.5px (1.6..2.25s) -> stays collapsed (2.25..4.4s) -> expands to 250px (4.4..5.05s)
        let collapse_p = clamp01(ease_val(&frame, 1.6, 0.0, 1.0, &EASE_IN_OUT_MED));
        let expand_p = clamp01(ease_val(&frame, 4.4, 0.0, 1.0, &EASE_IN_OUT_MED));
        let side_w = (270.0 - 269.5 * collapse_p + 249.5 * expand_p).max(0.5);
        let side_op = clamp01((side_w - 24.0) / 140.0);

        // Hamburger toggle highlights while sidebar is collapsed/collapsing
        let toggle_active = if (1.55..4.65).contains(&t) { 1.0 } else { 0.0 };
        let toggle_bg = if toggle_active > 0.5 {
            accent.clone()
        } else {
            card_bg.clone()
        };
        let toggle_icon_col = if toggle_active > 0.5 {
            if t >= 4.0 {
                "#0B0F17".to_string()
            } else {
                "#FFFFFF".to_string()
            }
        } else {
            ink.clone()
        };

        // Dynamic Apache ECharts panel filling right area
        let chart_x = 120.0 + side_w + 28.0;
        let chart_w = (1680.0 - side_w - 56.0).max(200.0);
        let chart_y = 330.0;
        let chart_h = 626.0;

        let plot_x = chart_x + 76.0;
        let plot_w = (chart_w - 114.0).max(120.0);
        let plot_top = 456.0;
        let plot_bottom = 868.0;
        let plot_h = plot_bottom - plot_top;

        // 7-day dataset
        let days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        let throughputs: [f32; 7] = [9.4, 11.8, 12.6, 14.2, 16.5, 13.1, 15.4];
        let p95_ms: [u32; 7] = [24, 21, 19, 18, 15, 20, 17];
        let max_val = 20.0_f32;

        // Hover tooltip glides smoothly across bars (2.4s..5.2s)
        let tip_op = fade_in(&frame, 2.35) * fade_out(&frame, 5.35);
        let hover_t = smoothstep01((t - 2.4) / 2.8);
        let hover_pos = 1.0 + hover_t * 4.0; // glides from Tue (1) -> Sat (5), cruising right across Thu (3)
        let hover_idx = (hover_pos.round() as usize).clamp(0, 6);

        let slot_w = plot_w / 7.0;
        let bar_w = (slot_w * 0.46).clamp(24.0, 96.0);

        // Y-axis gridlines
        let grid_labels = ["0k", "5k", "10k", "15k", "20k"];
        let grid_lines: Vec<Svgr<'a>> = (0..5)
            .map(|i| {
                let frac = i as f32 / 4.0;
                let gy = plot_bottom - frac * plot_h;
                let gx2 = plot_x + plot_w;
                let lbl = grid_labels[i];
                let line_col = inner_line.clone();
                let txt_col = muted.clone();
                fframes::svgr!(
                    <g>
                        <line x1={plot_x} y1={gy} x2={gx2} y2={gy} stroke={line_col} stroke-width="1.2" stroke-dasharray={if i == 0 { "none" } else { "5 5" }} />
                        <text x={plot_x - 14.0} y={gy + 5.0} text-anchor="end" font-family={FONT_MONO} font-size="15" font-weight="500" fill={txt_col}>{lbl}</text>
                    </g>
                )
            })
            .collect();

        // Animated bars + trend node points
        let mut trend_pts: Vec<(f32, f32)> = Vec::with_capacity(7);
        let bars: Vec<Svgr<'a>> = (0..7)
            .map(|i| {
                let cx = plot_x + slot_w * (i as f32 + 0.5);
                let val = throughputs[i];
                let rise = spring_val(&frame, 0.70 + (i as f32) * 0.075, 0.0, 1.0, false)
                    .clamp(0.0, 1.06);
                let target_h = (val / max_val) * plot_h;
                let bh = (target_h * rise).max(0.5);
                let by = plot_bottom - bh;
                let bx = cx - bar_w * 0.5;
                let is_hovered = tip_op > 0.15 && i == hover_idx;
                let fill_url = if is_hovered {
                    "url(#s4-bar-hi)"
                } else {
                    "url(#s4-bar-grad)"
                };

                // Trend point sits cleanly 22px above bar final top
                let ty = (plot_bottom - target_h - 26.0).max(plot_top + 14.0);
                trend_pts.push((cx, ty));

                let day_lbl = days[i];
                let lbl_col = if is_hovered {
                    ink.clone()
                } else {
                    muted.clone()
                };
                let bar_rx = (lerp3(8.0, 5.0, 10.0, p_porcelain, p_bold)).min(bar_w * 0.4);
                fframes::svgr!(
                    <g>
                        <rect x={bx} y={by} width={bar_w} height={bh} rx={bar_rx} fill={fill_url} opacity={if is_hovered { 1.0 } else { 0.88 }} />
                        <text x={cx} y={plot_bottom + 34.0} text-anchor="middle" font-family={FONT_SANS} font-size="17" font-weight={if is_hovered { 700 } else { 500 }} fill={lbl_col}>{day_lbl}</text>
                    </g>
                )
            })
            .collect();

        // Smooth cubic trend path across all 7 points
        let mut trend_d = String::new();
        let mut trend_len = 0.0_f32;
        for i in 0..trend_pts.len() {
            let (x, y) = trend_pts[i];
            if i == 0 {
                trend_d.push_str(&format!("M {x:.1} {y:.1}"));
            } else {
                let (px, py) = trend_pts[i - 1];
                let mid_x = (px + x) * 0.5;
                trend_d.push_str(&format!(" C {mid_x:.1} {py:.1}, {mid_x:.1} {y:.1}, {x:.1} {y:.1}"));
                let dx = x - px;
                let dy = y - py;
                trend_len += (dx * dx + dy * dy).sqrt() * 1.08;
            }
        }
        let trend_len = trend_len.max(10.0);
        // Draw trend line smoothly from 1.3s..2.2s
        let trend_draw_p = smoothstep01((t - 1.3) / 0.9);
        let trend_dashoffset = trend_len * (1.0 - trend_draw_p);

        let trend_nodes: Vec<Svgr<'a>> = trend_pts
            .iter()
            .enumerate()
            .map(|(i, &(nx, ny))| {
                let appear_t = 1.32 + (i as f32) * 0.13;
                let np = fade_in(&frame, appear_t);
                let is_hov = tip_op > 0.15 && i == hover_idx;
                let outer_r = (if is_hov { 14.0_f32 } else { 0.5_f32 }).max(0.5);
                let node_r = (if is_hov { 7.5_f32 } else { 5.8_f32 }).max(0.5);
                let tc = trend_col.clone();
                let bg = card_bg.clone();
                fframes::svgr!(
                    <g opacity={np}>
                        <circle cx={nx} cy={ny} r={outer_r} fill={tc.clone()} opacity={if is_hov { 0.24 } else { 0.0 }} />
                        <circle cx={nx} cy={ny} r={node_r} fill={bg} stroke={tc} stroke-width="3.2" />
                    </g>
                )
            })
            .collect();

        // Smooth interpolated hover coordinate along bars
        let h_lo = (hover_pos.floor() as usize).clamp(0, 6);
        let h_hi = (h_lo + 1).min(6);
        let h_frac = hover_pos - (h_lo as f32);
        let hover_x = lerp(trend_pts[h_lo].0, trend_pts[h_hi].0, h_frac);
        let hover_y = lerp(trend_pts[h_lo].1, trend_pts[h_hi].1, h_frac);

        let tip_w = 342.0;
        let tip_h = 84.0;
        let tip_x = (hover_x - tip_w * 0.5).clamp(plot_x + 8.0, plot_x + plot_w - tip_w - 8.0);
        let tip_y = (hover_y - tip_h - 32.0).clamp(plot_top - 12.0, plot_top + 28.0);
        let tip_readout = format!(
            "{} · {:.1}k req/s · {} ms p95",
            days[hover_idx], throughputs[hover_idx], p95_ms[hover_idx]
        );

        // Sidebar chapter items
        let chapters = [
            ("01", "Overview", false),
            ("02", "Latency", true),
            ("03", "Decisions", false),
            ("04", "Risks", false),
        ];
        let side_items: Vec<Svgr<'a>> = chapters
            .iter()
            .enumerate()
            .map(|(i, &(num, name, active))| {
                let iy = 368.0 + (i as f32) * 58.0;
                let bg = if active {
                    accent_soft.clone()
                } else {
                    "none".to_string()
                };
                let stroke = if active {
                    accent.clone()
                } else {
                    "none".to_string()
                };
                let n_col = if active {
                    accent.clone()
                } else {
                    muted.clone()
                };
                let t_col = if active { ink.clone() } else { muted.clone() };
                fframes::svgr!(
                    <g>
                        <rect x="140" y={iy} width="228" height="46" rx="10" fill={bg} stroke={stroke} stroke-width="1.2" />
                        <text x="158" y={iy + 29.0} font-family={FONT_MONO} font-size="16" font-weight="600" fill={n_col}>{num}</text>
                        <text x="196" y={iy + 29.0} font-family={FONT_SANS} font-size="18" font-weight={if active { 700 } else { 500 }} fill={t_col}>{name}</text>
                    </g>
                )
            })
            .collect();

        let stat_pill_x = chart_x + chart_w - 294.0;
        let side_div_x = 120.0 + side_w;

        fframes::svgr!(
            <g opacity={env_op}>
                <defs>
                    <clipPath id="s4-shell-clip">
                        <rect x="120" y="240" width="1680" height="745" rx={shell_rx} />
                    </clipPath>
                    <clipPath id="s4-side-clip">
                        <rect x="120" y="304" width={side_w} height="681" />
                    </clipPath>
                    <linearGradient id="s4-bar-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color={bar_top.clone()} />
                        <stop offset="100%" stop-color={bar_bot.clone()} stop-opacity="0.72" />
                    </linearGradient>
                    <linearGradient id="s4-bar-hi" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color={bar_hi_top} />
                        <stop offset="100%" stop-color={bar_bot} />
                    </linearGradient>
                </defs>

                {aura_bg(&frame, 1.0)}
                {subtle_grid(true, "s4-grid")}

                // Top header
                {chapter_eyebrow("03", "APACHE ECHARTS · SIDEBAR · 3 STYLES", true, BRAND_BLUE_BRIGHT, fade_in(&frame, 0.25))}
                <g opacity={title_op} transform={Transform::translate(0.0, title_dy)}>
                    <text x="120" y="188" font-family={FONT_SANS} font-size="60" font-weight="800" letter-spacing="-1.5" fill="#F1F5F9">
                        "Interactive charts & live style themes."
                    </text>
                </g>

                // Live Style Switcher pills (top-right x=1360, y=132)
                <g opacity={fade_in(&frame, 0.35)}>
                    <rect x="1360" y="132" width="440" height="54" rx="27" fill="#141A24" stroke="#293445" stroke-width="1.5" />
                    <rect x={pill_x} y="138" width={pill_w} height="42" rx="21" fill={pill_fill} />
                    <text x="1430" y="166" text-anchor="middle" font-family={FONT_SANS} font-size="19" font-weight="700" fill={clean_txt}>"Clean"</text>
                    <text x="1580" y="166" text-anchor="middle" font-family={FONT_SANS} font-size="19" font-weight="700" fill={porc_txt}>"Porcelain"</text>
                    <text x="1730" y="166" text-anchor="middle" font-family={FONT_SANS} font-size="19" font-weight="700" fill={bold_txt}>"Bold"</text>
                </g>

                // Main Browser Shell (x=120, y=240, w=1680, h=745)
                <g opacity={shell_op} transform={Transform::translate(0.0, shell_dy)}>
                    <rect x="120" y="240" width="1680" height="745" rx={shell_rx} fill={shell_bg.clone()} />

                    <g clip-path="url(#s4-shell-clip)">
                        // Top bar
                        <rect x="120" y="240" width="1680" height="64" fill={topbar_bg} />
                        <line x1="120" y1="304" x2="1800" y2="304" stroke={inner_line.clone()} stroke-width="1.5" />

                        // Window controls
                        <circle cx="152" cy="272" r="6" fill={dot_col.clone()} />
                        <circle cx="174" cy="272" r="6" fill={dot_col.clone()} />
                        <circle cx="196" cy="272" r="6" fill={dot_col} />

                        // Sidebar collapse toggle button
                        <rect x="224" y="252" width="42" height="40" rx="10" fill={toggle_bg} stroke={inner_line.clone()} stroke-width="1.2" />
                        <line x1="236" y1="264" x2="254" y2="264" stroke={toggle_icon_col.clone()} stroke-width="2.2" stroke-linecap="round" />
                        <line x1="236" y1="272" x2="254" y2="272" stroke={toggle_icon_col.clone()} stroke-width="2.2" stroke-linecap="round" />
                        <line x1="236" y1="280" x2="254" y2="280" stroke={toggle_icon_col} stroke-width="2.2" stroke-linecap="round" />

                        // Page title
                        <text x="284" y="279" font-family={FONT_SANS} font-size="21" font-weight="700" fill={ink.clone()}>
                            "Q4 Latency & Throughput"
                        </text>

                        // Active theme badge in top bar
                        <rect x="1484" y="254" width="142" height="36" rx="18" fill={accent_soft.clone()} stroke={accent.clone()} stroke-width="1.2" />
                        <circle cx="1506" cy="272" r="5" fill={accent.clone()} />
                        <text x="1522" y="278" font-family={FONT_MONO} font-size="15" font-weight="600" fill={accent.clone()}>
                            {active_style_name}
                        </text>

                        // Table view toggle button
                        <rect x="1644" y="252" width="128" height="40" rx="10" fill={card_bg.clone()} stroke={inner_line.clone()} stroke-width="1.3" />
                        // Miniature crisp table icon
                        <rect x="1662" y="263" width="18" height="18" rx="3" fill="none" stroke={muted.clone()} stroke-width="1.6" />
                        <line x1="1662" y1="269" x2="1680" y2="269" stroke={muted.clone()} stroke-width="1.4" />
                        <line x1="1670" y1="269" x2="1670" y2="281" stroke={muted.clone()} stroke-width="1.4" />
                        <text x="1692" y="278" font-family={FONT_SANS} font-size="17" font-weight="600" fill={ink.clone()}>
                            "Table"
                        </text>

                        // Collapsible .side navigation panel
                        <g clip-path="url(#s4-side-clip)">
                            <rect x="120" y="304" width={side_w} height="681" fill={side_bg} />
                            <g opacity={side_op}>
                                <text x="148" y="346" font-family={FONT_SANS} font-size="13" font-weight="700" letter-spacing="1.4" fill={muted.clone()}>
                                    "CHAPTERS"
                                </text>
                                {side_items}

                                // Bottom theme indicator card inside sidebar
                                <rect x="140" y="868" width="228" height="84" rx="12" fill={card_bg.clone()} stroke={inner_line.clone()} stroke-width="1.2" />
                                <text x="158" y="898" font-family={FONT_SANS} font-size="14" font-weight="600" fill={muted.clone()}>
                                    "Live CSS Theme"
                                </text>
                                <circle cx="166" cy="926" r="7" fill="#286AFA" />
                                <circle cx="188" cy="926" r="7" fill="#C2410C" />
                                <circle cx="210" cy="926" r="7" fill="#22D3EE" />
                                <text x="232" y="932" font-family={FONT_MONO} font-size="15" font-weight="600" fill={ink.clone()}>
                                    {active_style_name}
                                </text>
                            </g>
                        </g>
                        <line x1={side_div_x} y1="304" x2={side_div_x} y2="985" stroke={inner_line.clone()} stroke-width="1.5" opacity={side_op} />

                        // Main Apache ECharts Panel (reflows smoothly as sidebar collapses!)
                        <rect x={chart_x} y={chart_y} width={chart_w} height={chart_h} rx={card_rx} fill={card_bg.clone()} stroke={inner_line.clone()} stroke-width="1.5" />

                        // Chart header & live stat pill
                        <text x={chart_x + 32.0} y={chart_y + 46.0} font-family={FONT_SANS} font-size="26" font-weight="700" fill={ink.clone()}>
                            "API Throughput & p95 Latency"
                        </text>
                        <text x={chart_x + 32.0} y={chart_y + 74.0} font-family={FONT_SANS} font-size="16" font-weight="500" fill={muted.clone()}>
                            "Apache ECharts · Responsive reflow · 7-day production window"
                        </text>

                        <rect x={stat_pill_x} y={chart_y + 24.0} width="262" height="42" rx="21" fill={accent_soft} stroke={accent.clone()} stroke-width="1.4" />
                        <text x={stat_pill_x + 131.0} y={chart_y + 51.0} text-anchor="middle" font-family={FONT_MONO} font-size="16" font-weight="600" fill={accent}>
                            "99.6% SLA · 18 ms p95"
                        </text>

                        // Plot gridlines, animated bars, trend line & nodes
                        {grid_lines}
                        {bars}

                        // Trend line draw-on
                        <path
                            d={trend_d}
                            fill="none"
                            stroke={trend_col.clone()}
                            stroke-width="3.6"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            stroke-dasharray={format!("{trend_len:.1}")}
                            stroke-dashoffset={format!("{trend_dashoffset:.1}")}
                        />
                        {trend_nodes}

                        // Floating interactive hover tooltip
                        <g opacity={tip_op}>
                            <line
                                x1={hover_x}
                                y1={plot_top}
                                x2={hover_x}
                                y2={plot_bottom}
                                stroke={trend_col.clone()}
                                stroke-width="1.6"
                                stroke-dasharray="5 5"
                                opacity="0.65"
                            />
                            <rect x={tip_x} y={tip_y} width={tip_w} height={tip_h} rx="12" fill={tip_bg} stroke={trend_col.clone()} stroke-width="1.6" />
                            <circle cx={tip_x + 22.0} cy={tip_y + 28.0} r="5.5" fill={trend_col} />
                            <text x={tip_x + 38.0} y={tip_y + 33.0} font-family={FONT_SANS} font-size="15" font-weight="600" fill="#94A3B8">
                                "Live Telemetry Tooltip"
                            </text>
                            <text x={tip_x + 20.0} y={tip_y + 64.0} font-family={FONT_MONO} font-size="16" font-weight="600" fill="#F8FAFC">
                                {tip_readout}
                            </text>
                        </g>
                    </g>

                    // Outer crisp browser frame stroke
                    <rect x="120" y="240" width="1680" height="745" rx={shell_rx} fill="none" stroke={shell_border} stroke-width={shell_sw} />
                </g>
            </g>
        )
    }
}

// ============================================================================
// Scene 5: FeedbackLoopScene — Real Human <-> Agent Decision Feedback Loop
// ============================================================================

#[derive(Debug)]
pub struct FeedbackLoopScene;

impl Scene for FeedbackLoopScene {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(8.0)
    }

    fn overlap(&self) -> Overlap {
        Overlap::Previous(0.4)
    }

    fn render_frame<'a>(&'a self, frame: Frame, _ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let t = frame.seconds();
        let env_op = scene_fade(&frame, 8.4, 0.4, 0.4);

        let title_op = fade_in(&frame, 0.22);
        let title_dy = spring_val(&frame, 0.22, 22.0, 0.0, true);

        let card_op = fade_in(&frame, 0.32);
        let card_dy = spring_val(&frame, 0.35, 40.0, 0.0, false);

        let term_op = fade_in(&frame, 0.42);
        let term_dy = spring_val(&frame, 0.45, 40.0, 0.0, false);

        // Option A selection at exact t = 2.60s (matches click.wav)
        let sel_p = clamp01(spring_val(&frame, 2.60, 0.0, 1.0, true));
        let is_selected = t >= 2.60;

        let opt_a_fill = mix2_hex((255, 255, 255), (239, 246, 255), sel_p);
        let opt_a_border = mix2_hex((220, 227, 238), (40, 106, 250), sel_p);
        let opt_a_sw = lerp(1.5, 2.5, sel_p);
        let radio_a_dot_r = (6.0 * sel_p).max(0.5);
        let opt_b_op = lerp(1.0, 0.78, sel_p);

        // Status pill top-right ("Not answered" -> "Default" in emerald at t >= 2.60s)
        let pill_pop = if is_selected {
            1.0 + 0.08 * (-((t - 2.60) * 14.0).max(0.0)).exp() * ((t - 2.60) * 24.0).sin().max(0.0)
        } else {
            1.0
        };
        let status_bg = if is_selected { "#ECFDF5" } else { "#F1F5F9" };
        let status_bd = if is_selected { "#34D399" } else { "#CBD5E1" };
        let status_dot = if is_selected { "#059669" } else { "#94A3B8" };
        let status_txt_col = if is_selected { "#059669" } else { "#475569" };
        let status_txt = if is_selected { "Answered" } else { "Not answered" };

        // Bottom "I'm done" button click at t = 4.20s -> emerald "✓ Sent to agent" at t = 4.35s
        let is_sent = t >= 4.35;
        let btn_press_p = if (4.15..4.42).contains(&t) {
            let u = ((t - 4.15) / 0.27) * std::f32::consts::PI;
            1.0 - 0.06 * u.sin()
        } else {
            1.0
        };
        let btn_fill = if is_sent { "#059669" } else { "#286AFA" };
        let btn_label = if is_sent { "✓ Sent to agent" } else { "I'm done" };
        let footer_hint = if is_sent {
            "Saved to rev 1 · Milan"
        } else if is_selected {
            "1 of 1 answered · ready to send"
        } else {
            "Select an option to answer"
        };
        let footer_hint_col = if is_selected { "#059669" } else { "#64748B" };

        // Animated Vector Cursor choreography:
        // (760, 880) -> (340, 620) [1.7..2.45s], press 2.60s
        // -> (930, 875) [3.3..4.05s], press 4.20s -> fade out after 4.8s
        let move1 = clamp01(ease_val(&frame, 1.70, 0.0, 1.0, &EASE_IN_OUT_MED));
        let move2 = clamp01(ease_val(&frame, 3.30, 0.0, 1.0, &EASE_IN_OUT_MED));
        let cur_x = lerp(lerp(760.0, 340.0, move1), 930.0, move2);
        let cur_y = lerp(lerp(880.0, 620.0, move1), 875.0, move2);
        let press1 = if (2.52..2.76).contains(&t) {
            let u = ((t - 2.52) / 0.24) * std::f32::consts::PI;
            0.14 * u.sin()
        } else {
            0.0
        };
        let press2 = if (4.12..4.36).contains(&t) {
            let u = ((t - 4.12) / 0.24) * std::f32::consts::PI;
            0.14 * u.sin()
        } else {
            0.0
        };
        let cur_scale = (1.0 - press1 - press2).clamp(0.84, 1.0);
        let cur_op = fade_in(&frame, 1.55) * fade_out(&frame, 4.80);

        // Crisp click ripple rings
        let rip1_p = clamp01((t - 2.60) / 0.45);
        let rip1_r = (0.5 + rip1_p * 34.0).max(0.5);
        let rip1_op = if t >= 2.60 && t < 3.05 {
            (1.0 - rip1_p) * 0.65
        } else {
            0.0
        };
        let rip2_p = clamp01((t - 4.20) / 0.45);
        let rip2_r = (0.5 + rip2_p * 34.0).max(0.5);
        let rip2_op = if t >= 4.20 && t < 4.65 {
            (1.0 - rip2_p) * 0.65
        } else {
            0.0
        };

        // Center Bridge curved arrow (x=1065..1165, y=580) + glowing spark (4.25s..4.85s)
        let spark_raw = clamp01((t - 4.25) / 0.60);
        let sp = smoothstep01(spark_raw);
        // Cubic Bezier P0=(1064, 595), P1=(1096, 550), P2=(1134, 550), P3=(1166, 595)
        let inv = 1.0 - sp;
        let spark_x = inv * inv * inv * 1064.0
            + 3.0 * inv * inv * sp * 1096.0
            + 3.0 * inv * sp * sp * 1134.0
            + sp * sp * sp * 1166.0;
        let spark_y = inv * inv * inv * 595.0
            + 3.0 * inv * inv * sp * 550.0
            + 3.0 * inv * sp * sp * 550.0
            + sp * sp * sp * 595.0;
        let spark_op = if (4.24..4.92).contains(&t) {
            let fi = clamp01((t - 4.24) / 0.08);
            let fo = clamp01((4.92 - t) / 0.12);
            fi * fo
        } else {
            0.0
        };
        let bridge_active_len = 128.0_f32;
        let bridge_dash = bridge_active_len * (1.0 - sp);
        let bridge_done = t >= 4.70;

        // Right Panel: Waiting Agent Terminal
        let cmd_str = typed_text("artifact wait api-redesign --timeout 12h", t, 0.60, 0.55);
        let line1_op = fade_in(&frame, 0.58);
        let line2_op = fade_in(&frame, 1.10);
        let waiting_done = t >= 4.50;
        let breath = 0.5 + 0.5 * (t * 4.5).sin();
        let wait_halo_r = if waiting_done {
            9.0
        } else {
            (7.0 + 4.5 * breath).max(0.5)
        };
        let wait_dot_col = if waiting_done { "#34D399" } else { "#F59E0B" };
        let wait_txt_col = if waiting_done { "#34D399" } else { "#FBBF24" };
        let wait_txt = if waiting_done {
            "Feedback event received (rev 1)"
        } else {
            "Waiting for reader feedback…"
        };

        let term_border = mix2_hex((30, 41, 59), (16, 185, 129), fade_in(&frame, 4.65));

        // JSON feedback lines staggered 90ms starting at 4.65s
        let j0_op = fade_in(&frame, 4.65);
        let j1_op = fade_in(&frame, 4.74);
        let j2_op = fade_in(&frame, 4.83);
        let j3_op = fade_in(&frame, 4.92);
        let j4_op = fade_in(&frame, 5.01);
        let j5_op = fade_in(&frame, 5.10);

        let trace1_op = fade_in(&frame, 5.45);
        let trace2_op = fade_in(&frame, 5.65);

        // Glowing emerald completion pill at 5.90s
        let done_pill_op = fade_in(&frame, 5.88);
        let done_pill_dy = spring_val(&frame, 5.90, 24.0, 0.0, true);

        fframes::svgr!(
            <g opacity={env_op}>
                <defs>
                    <clipPath id="s5-term-clip">
                        <rect x="1170" y="245" width="630" height="740" rx="20" />
                    </clipPath>
                    <linearGradient id="s5-bridge-grad" x1="1064" y1="580" x2="1166" y2="580" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#286AFA" />
                        <stop offset="100%" stop-color="#10B981" />
                    </linearGradient>
                    <radialGradient id="s5-spark-glow" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stop-color="#34D399" stop-opacity="0.95" />
                        <stop offset="55%" stop-color="#286AFA" stop-opacity="0.45" />
                        <stop offset="100%" stop-color="#286AFA" stop-opacity="0.0" />
                    </radialGradient>
                </defs>

                {aura_bg(&frame, 0.0)}
                {subtle_grid(false, "s5-grid")}

                // Top header
                {chapter_eyebrow("04", "REAL HUMAN ↔ AGENT FEEDBACK LOOP", false, EMERALD, fade_in(&frame, 0.25))}
                <g opacity={title_op} transform={Transform::translate(0.0, title_dy)}>
                    <text x="120" y="188" font-family={FONT_SANS} font-size="60" font-weight="800" letter-spacing="-1.5" fill="#0F172A">
                        "You click a decision. The waiting agent acts."
                    </text>
                </g>

                // Left Panel: Self-Contained Decision Card 01 (x=120, y=245, w=940, h=740)
                <g opacity={card_op} transform={Transform::translate(0.0, card_dy)}>
                    // Soft elevation base
                    <rect x="124" y="253" width="932" height="738" rx="22" fill="#CBD5E1" opacity="0.42" />
                    <rect x="120" y="245" width="940" height="740" rx="20" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.6" />

                    // Numeral 01 + Question title + live status pill
                    <text x="152" y="330" font-family={FONT_SANS} font-size="56" font-weight="800" letter-spacing="-2" fill="#D97706">
                        "01"
                    </text>
                    <text x="234" y="322" font-family={FONT_SANS} font-size="30" font-weight="700" letter-spacing="-0.5" fill="#0F172A">
                        "Where should the shared cache live?"
                    </text>

                    <g transform={scale_about(947.0, 312.0, pill_pop)}>
                        <rect x="866" y="292" width="162" height="40" rx="20" fill={status_bg} stroke={status_bd} stroke-width="1.5" />
                        <circle cx="888" cy="312" r="5.5" fill={status_dot} />
                        <text x="904" y="318" font-family={FONT_SANS} font-size="16" font-weight="700" fill={status_txt_col}>
                            {status_txt}
                        </text>
                    </g>

                    // Stacked v0.18.1 details box
                    <rect x="152" y="360" width="876" height="146" rx="12" fill="#F1F5F9" stroke="#E2E8F0" stroke-width="1.2" />
                    <text x="176" y="392" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#0F172A">
                        "Current state:"
                    </text>
                    <text x="176" y="418" font-family={FONT_SANS} font-size="18" font-weight="400" fill="#475569">
                        "Cold starts compute duplicate catalog snapshots per worker."
                    </text>
                    <text x="176" y="458" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#0F172A">
                        "What you're deciding:"
                    </text>
                    <text x="176" y="484" font-family={FONT_SANS} font-size="18" font-weight="400" fill="#475569">
                        "Shared Redis container vs. local disk JSON snapshots."
                    </text>

                    // Option A (x=152, y=525, w=425, h=260)
                    <rect x="146" y="519" width="437" height="272" rx="18" fill="#BFDBFE" opacity={sel_p * 0.45} />
                    <rect x="152" y="525" width="425" height="260" rx="14" fill={opt_a_fill} stroke={opt_a_border.clone()} stroke-width={opt_a_sw} />

                    // Radio dot + Option A Title
                    <circle cx="182" cy="562" r="11" fill="#FFFFFF" stroke={opt_a_border} stroke-width="2.2" />
                    <circle cx="182" cy="562" r={radio_a_dot_r} fill="#286AFA" opacity={sel_p} />
                    <text x="206" y="570" font-family={FONT_SANS} font-size="24" font-weight="700" fill="#0F172A">
                        "Shared Redis"
                    </text>

                    // Badges: Recommended + Effort S + inline code chip redis:7
                    <rect x="172" y="592" width="144" height="30" rx="15" fill="#286AFA" />
                    <text x="244" y="612" text-anchor="middle" font-family={FONT_SANS} font-size="14" font-weight="600" fill="#FFFFFF">
                        "Recommended"
                    </text>
                    <rect x="326" y="592" width="84" height="30" rx="15" fill="#EEF2F8" stroke="#CBD5E1" stroke-width="1.2" />
                    <text x="368" y="612" text-anchor="middle" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#334155">
                        "Effort S"
                    </text>
                    <rect x="420" y="592" width="90" height="30" rx="8" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1.2" />
                    <text x="465" y="612" text-anchor="middle" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#0F172A">
                        "redis:7"
                    </text>

                    // Option A bullets
                    <text x="174" y="664" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#059669">"+"</text>
                    <text x="196" y="664" font-family={FONT_SANS} font-size="18" font-weight="500" fill="#1E293B">
                        "Instant sharing across workers"
                    </text>
                    <text x="174" y="702" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#059669">"+"</text>
                    <text x="196" y="702" font-family={FONT_SANS} font-size="18" font-weight="500" fill="#1E293B">
                        "Sub-millisecond hot reads"
                    </text>
                    <text x="174" y="752" font-family={FONT_SANS} font-size="15" font-weight="600" fill="#286AFA">
                        "Recommended default"
                    </text>

                    // Option B (x=597, y=525, w=425, h=260)
                    <g opacity={opt_b_op}>
                        <rect x="597" y="525" width="425" height="260" rx="14" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.5" />
                        <circle cx="627" cy="562" r="11" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2" />
                        <text x="651" y="570" font-family={FONT_SANS} font-size="24" font-weight="700" fill="#0F172A">
                            "Disk snapshot"
                        </text>

                        <rect x="617" y="592" width="88" height="30" rx="15" fill="#EEF2F8" stroke="#CBD5E1" stroke-width="1.2" />
                        <text x="661" y="612" text-anchor="middle" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#334155">
                            "Effort M"
                        </text>
                        <rect x="715" y="592" width="114" height="30" rx="8" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1.2" />
                        <text x="772" y="612" text-anchor="middle" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#334155">
                            "cache.json"
                        </text>

                        <text x="619" y="664" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#059669">"+"</text>
                        <text x="641" y="664" font-family={FONT_SANS} font-size="18" font-weight="500" fill="#1E293B">
                            "Zero extra container"
                        </text>
                        <text x="619" y="702" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#D97706">"−"</text>
                        <text x="641" y="702" font-family={FONT_SANS} font-size="18" font-weight="500" fill="#475569">
                            "Stale across hosts"
                        </text>
                    </g>

                    // Bottom action bar (y=835)
                    <line x1="152" y1="814" x2="1028" y2="814" stroke="#E2E8F0" stroke-width="1.4" />
                    <text x="156" y="878" font-family={FONT_SANS} font-size="18" font-weight="600" fill={footer_hint_col}>
                        {footer_hint}
                    </text>

                    <g transform={scale_about(922.0, 868.0, btn_press_p)}>
                        <rect x="816" y="838" width="212" height="60" rx="14" fill={btn_fill} />
                        <text x="922" y="876" text-anchor="middle" font-family={FONT_SANS} font-size="20" font-weight="700" fill="#FFFFFF">
                            {btn_label}
                        </text>
                    </g>
                </g>

                // Center Bridge curved connector + glowing data spark (x=1065..1165, y=580)
                <g opacity={fade_in(&frame, 0.55)}>
                    <path
                        d="M 1064 595 C 1096 550, 1134 550, 1166 595"
                        fill="none"
                        stroke="#CBD5E1"
                        stroke-width="2.6"
                        stroke-dasharray="6 6"
                    />
                    <path
                        d="M 1064 595 C 1096 550, 1134 550, 1166 595"
                        fill="none"
                        stroke="url(#s5-bridge-grad)"
                        stroke-width="3.4"
                        stroke-linecap="round"
                        stroke-dasharray={format!("{bridge_active_len:.1}")}
                        stroke-dashoffset={format!("{bridge_dash:.1}")}
                    />
                    // Arrowhead
                    <path
                        d="M 1154 587 L 1167 596 L 1152 602"
                        fill="none"
                        stroke={if bridge_done { "#10B981" } else { "#94A3B8" }}
                        stroke-width="2.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    />
                    // Traveling data spark
                    <g opacity={spark_op}>
                        <circle cx={spark_x} cy={spark_y} r="22" fill="url(#s5-spark-glow)" />
                        <circle cx={spark_x} cy={spark_y} r="7" fill="#FFFFFF" stroke="#34D399" stroke-width="2.5" />
                    </g>
                </g>

                // Right Panel: Waiting Agent Terminal (x=1170, y=245, w=630, h=740)
                <g opacity={term_op} transform={Transform::translate(0.0, term_dy)}>
                    <rect x="1174" y="253" width="622" height="738" rx="22" fill="#0F172A" opacity="0.22" />
                    <rect x="1170" y="245" width="630" height="740" rx="20" fill="#0F172A" />

                    <g clip-path="url(#s5-term-clip)">
                        // Terminal header
                        <rect x="1170" y="245" width="630" height="58" fill="#161E2E" />
                        <line x1="1170" y1="303" x2="1800" y2="303" stroke="#1E293B" stroke-width="1.4" />
                        <circle cx="1198" cy="274" r="6" fill="#EF4444" />
                        <circle cx="1220" cy="274" r="6" fill="#F59E0B" />
                        <circle cx="1242" cy="274" r="6" fill="#10B981" />
                        <text x="1272" y="280" font-family={FONT_MONO} font-size="17" font-weight="600" fill="#CBD5E1">
                            "claude-code — artifact wait"
                        </text>

                        // Line 1: command
                        <g opacity={line1_op}>
                            <text x="1200" y="352" font-family={FONT_MONO} font-size="19" font-weight="700" fill="#60A5FA">"$"</text>
                            <text x="1222" y="352" font-family={FONT_MONO} font-size="19" font-weight="500" fill="#F1F5F9">
                                {cmd_str}
                            </text>
                        </g>

                        // Line 2: waiting status with breathing amber pulse -> emerald
                        <g opacity={line2_op}>
                            <circle cx="1208" cy="396" r={wait_halo_r} fill={wait_dot_col} opacity="0.25" />
                            <circle cx="1208" cy="396" r="5.5" fill={wait_dot_col} />
                            <text x="1226" y="402" font-family={FONT_MONO} font-size="18" font-weight="500" fill={wait_txt_col}>
                                {wait_txt}
                            </text>
                        </g>

                        // Structured JSON feedback payload card
                        <line x1="1200" y1="432" x2="1770" y2="432" stroke="#1E293B" stroke-width="1.4" opacity={j0_op} />

                        <text x="1200" y="472" opacity={j0_op} font-family={FONT_MONO} font-size="18" font-weight="600" fill="#60A5FA">
                            "## answer.q-cache (rev 1, Milan)"
                        </text>

                        <rect x="1198" y="492" width="574" height="202" rx="12" fill="#131C2E" stroke="#1E293B" stroke-width="1.2" opacity={j1_op} />

                        <text x="1220" y="528" opacity={j1_op} font-family={FONT_MONO} font-size="19" font-weight="500" fill="#94A3B8">
                            "{"
                        </text>
                        <text x="1244" y="566" opacity={j2_op} font-family={FONT_MONO} font-size="19" font-weight="500" fill="#94A3B8">
                            <tspan fill="#A5F3FC">"\"choice\""</tspan>
                            <tspan fill="#94A3B8">": "</tspan>
                            <tspan fill="#34D399">"\"redis\""</tspan>
                            <tspan fill="#94A3B8">","</tspan>
                        </text>
                        <text x="1244" y="604" opacity={j3_op} font-family={FONT_MONO} font-size="19" font-weight="500" fill="#94A3B8">
                            <tspan fill="#A5F3FC">"\"followsRecommendation\""</tspan>
                            <tspan fill="#94A3B8">": "</tspan>
                            <tspan fill="#F59E0B">"true"</tspan>
                            <tspan fill="#94A3B8">","</tspan>
                        </text>
                        <text x="1244" y="642" opacity={j4_op} font-family={FONT_MONO} font-size="19" font-weight="500" fill="#94A3B8">
                            <tspan fill="#A5F3FC">"\"submitted\""</tspan>
                            <tspan fill="#94A3B8">": "</tspan>
                            <tspan fill="#F59E0B">"true"</tspan>
                        </text>
                        <text x="1220" y="678" opacity={j5_op} font-family={FONT_MONO} font-size="19" font-weight="500" fill="#94A3B8">
                            "}"
                        </text>

                        // Agent continuation trace
                        <text x="1202" y="746" opacity={trace1_op} font-family={FONT_MONO} font-size="17" font-weight="500" fill="#94A3B8">
                            "→ Resuming task with decision redis:7"
                        </text>
                        <text x="1202" y="782" opacity={trace2_op} font-family={FONT_MONO} font-size="17" font-weight="500" fill="#CBD5E1">
                            "→ Updating docker-compose.yml & cache adapter"
                        </text>

                        // Glowing emerald completion pill (5.9s)
                        <g opacity={done_pill_op} transform={Transform::translate(0.0, done_pill_dy)}>
                            <rect x="1198" y="866" width="574" height="74" rx="16" fill="#0F2D22" stroke="#34D399" stroke-width="1.8" />
                            <text x="1485" y="910" text-anchor="middle" font-family={FONT_MONO} font-size="18" font-weight="600" fill="#6EE7B7">
                                "✓ Feedback received — provisioning redis:7"
                            </text>
                        </g>
                    </g>

                    <rect x="1170" y="245" width="630" height="740" rx="20" fill="none" stroke={term_border} stroke-width="1.8" />
                </g>

                // Click ripples + animated vector cursor on top
                <circle cx="340" cy="620" r={rip1_r} fill="none" stroke="#286AFA" stroke-width="2.6" opacity={rip1_op} />
                <circle cx="930" cy="875" r={rip2_r} fill="none" stroke="#10B981" stroke-width="2.6" opacity={rip2_op} />
                {cursor_svg(cur_x, cur_y, cur_scale, cur_op)}
            </g>
        )
    }
}

// ============================================================================
// Scene 6: QualityShareScene — Automated Per-Section Lint, Versions & Share Links
// ============================================================================

#[derive(Debug)]
pub struct QualityShareScene;

impl Scene for QualityShareScene {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(5.5)
    }

    fn overlap(&self) -> Overlap {
        Overlap::Previous(0.4)
    }

    fn render_frame<'a>(&'a self, frame: Frame, _ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let t = frame.seconds();
        let env_op = scene_fade(&frame, 5.9, 0.4, 0.4);

        let title_op = fade_in(&frame, 0.20);
        let title_dy = spring_val(&frame, 0.20, 22.0, 0.0, true);

        let left_op = fade_in(&frame, 0.28);
        let left_dy = spring_val(&frame, 0.30, 32.0, 0.0, false);

        let right_op = fade_in(&frame, 0.38);
        let right_dy = spring_val(&frame, 0.40, 32.0, 0.0, false);

        // Left Pillar: lint command + laser sweep (0.8s..2.3s)
        let lint_cmd = typed_text("artifact lint api-redesign --screenshots ./shots", t, 0.42, 0.65);
        let scan_p = clamp01((t - 0.80) / 1.50);
        let laser_y = 358.0 + scan_p * 458.0;
        let laser_op = if (0.78..2.42).contains(&t) {
            fade_in(&frame, 0.78) * clamp01((2.42 - t) / 0.14)
        } else {
            0.0
        };
        let trail_h = (58.0 * scan_p).max(0.5);
        let trail_y = (laser_y - trail_h).max(352.0);

        // 3 per-section crop cards fan out (staggered at 1.2s, 1.7s, 2.2s)
        let c1_op = fade_in(&frame, 1.20);
        let c1_dx = spring_val(&frame, 1.20, 36.0, 0.0, true);
        let c2_op = fade_in(&frame, 1.70);
        let c2_dx = spring_val(&frame, 1.70, 36.0, 0.0, true);
        let c3_op = fade_in(&frame, 2.20);
        let c3_dx = spring_val(&frame, 2.20, 36.0, 0.0, true);

        // Bottom emerald lint badge (2.6s)
        let lint_badge_op = fade_in(&frame, 2.58);
        let lint_badge_dy = spring_val(&frame, 2.60, 20.0, 0.0, true);

        // Right Pillar: Version timeline (1.0s, 1.4s, 1.8s)
        let v1_op = fade_in(&frame, 1.00);
        let v1_dy = spring_val(&frame, 1.00, 22.0, 0.0, true);
        let v2_op = fade_in(&frame, 1.40);
        let v2_dy = spring_val(&frame, 1.40, 22.0, 0.0, true);
        let v3_op = fade_in(&frame, 1.80);
        let v3_dy = spring_val(&frame, 1.80, 22.0, 0.0, true);

        let rail_len = 510.0_f32;
        let rail_p = smoothstep01((t - 1.05) / 0.85);
        let rail_dash = rail_len * (1.0 - rail_p);

        // Share Link card (2.3s) + Copy link -> Copied flip (3.1s)
        let share_op = fade_in(&frame, 2.28);
        let share_dy = spring_val(&frame, 2.30, 26.0, 0.0, false);
        let is_copied = t >= 3.10;
        let copy_pop = if is_copied {
            1.0 + 0.09 * (-((t - 3.10) * 14.0).max(0.0)).exp() * ((t - 3.10) * 26.0).sin().max(0.0)
        } else {
            1.0
        };
        let copy_bg = if is_copied { "#059669" } else { "#286AFA" };
        let copy_lbl = if is_copied { "✓ Copied" } else { "Copy link" };

        fframes::svgr!(
            <g opacity={env_op}>
                <defs>
                    <clipPath id="s6-left-clip">
                        <rect x="120" y="255" width="815" height="710" rx="20" />
                    </clipPath>
                    <clipPath id="s6-wire-clip">
                        <rect x="152" y="350" width="268" height="476" rx="12" />
                    </clipPath>
                    <linearGradient id="s6-laser-glow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#22D3EE" stop-opacity="0.0" />
                        <stop offset="100%" stop-color="#22D3EE" stop-opacity="0.38" />
                    </linearGradient>
                    <linearGradient id="s6-rail-grad" x1="1140" y1="436" x2="1650" y2="436" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#22D3EE" />
                        <stop offset="100%" stop-color="#286AFA" />
                    </linearGradient>
                </defs>

                {aura_bg(&frame, 1.0)}
                {subtle_grid(true, "s6-grid")}

                // Top header
                {chapter_eyebrow("05", "AUTO-LINT · VERSIONED · SHAREABLE", true, CYAN_BRIGHT, fade_in(&frame, 0.2))}
                <g opacity={title_op} transform={Transform::translate(0.0, title_dy)}>
                    <text x="120" y="188" font-family={FONT_SANS} font-size="60" font-weight="800" letter-spacing="-1.5" fill="#F1F5F9">
                        "Checked before you see it. Shared in one link."
                    </text>
                </g>

                // ========================================================
                // LEFT PILLAR: Automated Per-Section Lint (x=120, w=815)
                // ========================================================
                <g opacity={left_op} transform={Transform::translate(0.0, left_dy)}>
                    <rect x="120" y="255" width="815" height="710" rx="20" fill="#141A24" />

                    <g clip-path="url(#s6-left-clip)">
                        // Top terminal bar
                        <rect x="120" y="255" width="815" height="62" fill="#101620" />
                        <line x1="120" y1="317" x2="935" y2="317" stroke="#243042" stroke-width="1.4" />
                        <circle cx="148" cy="286" r="5.5" fill="#475569" />
                        <circle cx="168" cy="286" r="5.5" fill="#475569" />
                        <circle cx="188" cy="286" r="5.5" fill="#475569" />
                        <text x="212" y="292" font-family={FONT_MONO} font-size="17" font-weight="700" fill="#22D3EE">"$"</text>
                        <text x="232" y="292" font-family={FONT_MONO} font-size="17" font-weight="500" fill="#E2E8F0">
                            {lint_cmd}
                        </text>

                        // Tall Page Wireframe (x=152, y=350, w=268, h=476)
                        <rect x="152" y="350" width="268" height="476" rx="12" fill="#0E141F" stroke="#2B394F" stroke-width="1.5" />

                        <g clip-path="url(#s6-wire-clip)">
                            // Wireframe Sec 1: Overview + Stat tiles
                            <rect x="168" y="368" width="236" height="126" rx="8" fill="#151E2E" stroke={if t >= 1.18 { "#22D3EE" } else { "#243147" }} stroke-width="1.2" />
                            <rect x="182" y="382" width="118" height="12" rx="4" fill="#3B82F6" opacity="0.85" />
                            <rect x="182" y="402" width="184" height="7" rx="3" fill="#475569" />
                            <rect x="182" y="424" width="64" height="54" rx="6" fill="#1E293B" />
                            <rect x="254" y="424" width="64" height="54" rx="6" fill="#1E293B" />
                            <rect x="326" y="424" width="64" height="54" rx="6" fill="#1E293B" />
                            <rect x="192" y="458" width="38" height="8" rx="3" fill="#22D3EE" />
                            <rect x="264" y="458" width="38" height="8" rx="3" fill="#60A5FA" />
                            <rect x="336" y="458" width="38" height="8" rx="3" fill="#34D399" />

                            // Wireframe Sec 2: Diagrams
                            <rect x="168" y="510" width="236" height="142" rx="8" fill="#151E2E" stroke={if t >= 1.68 { "#60A5FA" } else { "#243147" }} stroke-width="1.2" />
                            <rect x="182" y="524" width="96" height="10" rx="4" fill="#60A5FA" opacity="0.85" />
                            <rect x="184" y="556" width="58" height="36" rx="7" fill="#0C2B35" stroke="#22D3EE" stroke-width="1.2" />
                            <rect x="258" y="556" width="58" height="36" rx="7" fill="#251A40" stroke="#A78BFA" stroke-width="1.2" />
                            <rect x="332" y="556" width="58" height="36" rx="7" fill="#2E210B" stroke="#F59E0B" stroke-width="1.2" />
                            <line x1="242" y1="574" x2="258" y2="574" stroke="#64748B" stroke-width="1.6" />
                            <line x1="316" y1="574" x2="332" y2="574" stroke="#64748B" stroke-width="1.6" />
                            <rect x="184" y="612" width="206" height="24" rx="6" fill="#1C2638" />

                            // Wireframe Sec 3: Decisions
                            <rect x="168" y="668" width="236" height="142" rx="8" fill="#151E2E" stroke={if t >= 2.18 { "#34D399" } else { "#243147" }} stroke-width="1.2" />
                            <rect x="182" y="682" width="108" height="10" rx="4" fill="#34D399" opacity="0.85" />
                            <rect x="182" y="708" width="98" height="84" rx="7" fill="#152544" stroke="#286AFA" stroke-width="1.4" />
                            <rect x="290" y="708" width="98" height="84" rx="7" fill="#1B2434" stroke="#334155" stroke-width="1.2" />

                            // Ocean Cyan sweeping laser + glow trail
                            <g opacity={laser_op}>
                                <rect x="152" y={trail_y} width="268" height={trail_h} fill="url(#s6-laser-glow)" />
                                <line x1="152" y1={laser_y} x2="420" y2={laser_y} stroke="#22D3EE" stroke-width="3.2" />
                                <line x1="152" y1={laser_y} x2="420" y2={laser_y} stroke="#FFFFFF" stroke-width="1.1" />
                            </g>
                        </g>

                        // Leader connectors wireframe -> crop cards
                        <line x1="420" y1="422" x2="454" y2="422" stroke="#22D3EE" stroke-width="1.5" stroke-dasharray="4 4" opacity={c1_op * 0.7} />
                        <line x1="420" y1="588" x2="454" y2="588" stroke="#60A5FA" stroke-width="1.5" stroke-dasharray="4 4" opacity={c2_op * 0.7} />
                        <line x1="420" y1="754" x2="454" y2="754" stroke="#34D399" stroke-width="1.5" stroke-dasharray="4 4" opacity={c3_op * 0.7} />

                        // Crop Card 1: 01-overview.jpg (1.2s)
                        <g opacity={c1_op} transform={Transform::translate(c1_dx, 0.0)}>
                            <rect x="456" y="350" width="446" height="144" rx="14" fill="#1A2333" stroke="#2E405B" stroke-width="1.4" />
                            <rect x="456" y="350" width="446" height="4" rx="2" fill="#22D3EE" />
                            <text x="476" y="382" font-family={FONT_MONO} font-size="16" font-weight="600" fill="#22D3EE">
                                "01-overview.jpg"
                            </text>
                            <text x="882" y="382" text-anchor="end" font-family={FONT_MONO} font-size="14" font-weight="500" fill="#94A3B8">
                                "1440×680"
                            </text>
                            // Miniature preview inside crop 1
                            <rect x="476" y="398" width="124" height="78" rx="8" fill="#111827" stroke="#253348" stroke-width="1" />
                            <text x="490" y="426" font-family={FONT_MONO} font-size="18" font-weight="700" fill="#F1F5F9">"99.6%"</text>
                            <text x="490" y="452" font-family={FONT_SANS} font-size="13" font-weight="500" fill="#22D3EE">"SLA Healthy"</text>

                            <rect x="614" y="398" width="124" height="78" rx="8" fill="#111827" stroke="#253348" stroke-width="1" />
                            <text x="628" y="426" font-family={FONT_MONO} font-size="18" font-weight="700" fill="#F1F5F9">"18 ms"</text>
                            <text x="628" y="452" font-family={FONT_SANS} font-size="13" font-weight="500" fill="#60A5FA">"p95 Latency"</text>

                            <rect x="752" y="398" width="130" height="78" rx="8" fill="#111827" stroke="#253348" stroke-width="1" />
                            <text x="766" y="426" font-family={FONT_MONO} font-size="18" font-weight="700" fill="#34D399">"0 err"</text>
                            <text x="766" y="452" font-family={FONT_SANS} font-size="13" font-weight="500" fill="#94A3B8">"No overflow"</text>
                        </g>

                        // Crop Card 2: 02-diagrams.jpg (1.7s)
                        <g opacity={c2_op} transform={Transform::translate(c2_dx, 0.0)}>
                            <rect x="456" y="516" width="446" height="144" rx="14" fill="#1A2333" stroke="#2E405B" stroke-width="1.4" />
                            <rect x="456" y="516" width="446" height="4" rx="2" fill="#60A5FA" />
                            <text x="476" y="548" font-family={FONT_MONO} font-size="16" font-weight="600" fill="#60A5FA">
                                "02-diagrams.jpg"
                            </text>
                            <text x="882" y="548" text-anchor="end" font-family={FONT_MONO} font-size="14" font-weight="500" fill="#94A3B8">
                                "1440×720"
                            </text>
                            // Miniature Mermaid flow preview
                            <rect x="476" y="566" width="112" height="72" rx="10" fill="#0C2B35" stroke="#22D3EE" stroke-width="1.4" />
                            <text x="532" y="608" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="600" fill="#A5F3FC">"Gateway"</text>

                            <line x1="588" y1="602" x2="622" y2="602" stroke="#64748B" stroke-width="2" />
                            <rect x="622" y="566" width="112" height="72" rx="10" fill="#251A40" stroke="#A78BFA" stroke-width="1.4" />
                            <text x="678" y="608" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="600" fill="#DDD6FE">"Redis"</text>

                            <line x1="734" y1="602" x2="768" y2="602" stroke="#64748B" stroke-width="2" />
                            <rect x="768" y="566" width="114" height="72" rx="10" fill="#2E210B" stroke="#F59E0B" stroke-width="1.4" />
                            <text x="825" y="608" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="600" fill="#FDE68A">"Postgres"</text>
                        </g>

                        // Crop Card 3: 03-decisions.jpg (2.2s)
                        <g opacity={c3_op} transform={Transform::translate(c3_dx, 0.0)}>
                            <rect x="456" y="682" width="446" height="144" rx="14" fill="#1A2333" stroke="#2E405B" stroke-width="1.4" />
                            <rect x="456" y="682" width="446" height="4" rx="2" fill="#34D399" />
                            <text x="476" y="714" font-family={FONT_MONO} font-size="16" font-weight="600" fill="#34D399">
                                "03-decisions.jpg"
                            </text>
                            <text x="882" y="714" text-anchor="end" font-family={FONT_MONO} font-size="14" font-weight="500" fill="#94A3B8">
                                "390×844"
                            </text>
                            // Miniature decision card preview
                            <rect x="476" y="732" width="196" height="74" rx="10" fill="#152544" stroke="#286AFA" stroke-width="1.6" />
                            <circle cx="498" cy="758" r="6" fill="#286AFA" />
                            <text x="514" y="763" font-family={FONT_SANS} font-size="15" font-weight="700" fill="#F8FAFC">"Shared Redis"</text>
                            <text x="494" y="790" font-family={FONT_MONO} font-size="13" font-weight="600" fill="#60A5FA">"Recommended · S"</text>

                            <rect x="686" y="732" width="196" height="74" rx="10" fill="#111827" stroke="#334155" stroke-width="1.3" />
                            <circle cx="708" cy="758" r="6" fill="none" stroke="#64748B" stroke-width="1.6" />
                            <text x="724" y="763" font-family={FONT_SANS} font-size="15" font-weight="600" fill="#CBD5E1">"Disk snapshot"</text>
                            <text x="704" y="790" font-family={FONT_MONO} font-size="13" font-weight="500" fill="#94A3B8">"Effort M"</text>
                        </g>

                        // Bottom emerald badge (2.6s)
                        <g opacity={lint_badge_op} transform={Transform::translate(0.0, lint_badge_dy)}>
                            <rect x="152" y="862" width="750" height="68" rx="14" fill="#0F2D22" stroke="#34D399" stroke-width="1.6" />
                            <text x="527" y="903" text-anchor="middle" font-family={FONT_MONO} font-size="19" font-weight="600" fill="#6EE7B7">
                                "✓ 0 errors · 1440px & 390px · 3 section crops"
                            </text>
                        </g>
                    </g>

                    <rect x="120" y="255" width="815" height="710" rx="20" fill="none" stroke="#293445" stroke-width="1.5" />
                </g>

                // ========================================================
                // RIGHT PILLAR: Immutable Versions & External Share Links (x=985, w=815)
                // ========================================================
                <g opacity={right_op} transform={Transform::translate(0.0, right_dy)}>
                    <rect x="985" y="255" width="815" height="710" rx="20" fill="#141A24" stroke="#293445" stroke-width="1.5" />

                    // Top Half: Version Timeline
                    <text x="1025" y="314" font-family={FONT_SANS} font-size="25" font-weight="700" fill="#F1F5F9">
                        "Immutable Version History"
                    </text>
                    <rect x="1604" y="286" width="156" height="36" rx="18" fill="#152544" stroke="#286AFA" stroke-width="1.2" />
                    <text x="1682" y="310" text-anchor="middle" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#60A5FA">
                        "Instant diff"
                    </text>

                    // Connecting timeline rail behind cards
                    <line x1="1140" y1="436" x2="1650" y2="436" stroke="#263245" stroke-width="3" />
                    <line
                        x1="1140"
                        y1="436"
                        x2="1650"
                        y2="436"
                        stroke="url(#s6-rail-grad)"
                        stroke-width="3.5"
                        stroke-linecap="round"
                        stroke-dasharray={format!("{rail_len:.1}")}
                        stroke-dashoffset={format!("{rail_dash:.1}")}
                    />

                    // v1 Draft (1.0s)
                    <g opacity={v1_op} transform={Transform::translate(0.0, v1_dy)}>
                        <rect x="1025" y="354" width="214" height="170" rx="16" fill="#1A2333" stroke="#2F3F57" stroke-width="1.4" />
                        <rect x="1047" y="376" width="52" height="30" rx="8" fill="#243147" />
                        <text x="1073" y="396" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="700" fill="#94A3B8">"v1"</text>
                        <text x="1047" y="440" font-family={FONT_SANS} font-size="23" font-weight="700" fill="#E2E8F0">"Draft"</text>
                        <text x="1047" y="468" font-family={FONT_SANS} font-size="15" font-weight="500" fill="#94A3B8">"Initial spec"</text>
                        <text x="1047" y="502" font-family={FONT_MONO} font-size="14" font-weight="500" fill="#64748B">"+142 lines"</text>
                    </g>

                    // v2 Review (1.4s)
                    <g opacity={v2_op} transform={Transform::translate(0.0, v2_dy)}>
                        <rect x="1285" y="354" width="214" height="170" rx="16" fill="#1A2333" stroke="#2E4B63" stroke-width="1.4" />
                        <rect x="1307" y="376" width="52" height="30" rx="8" fill="#0C2B35" />
                        <text x="1333" y="396" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="700" fill="#22D3EE">"v2"</text>
                        <text x="1307" y="440" font-family={FONT_SANS} font-size="23" font-weight="700" fill="#F1F5F9">"Review"</text>
                        <text x="1307" y="468" font-family={FONT_SANS} font-size="15" font-weight="500" fill="#94A3B8">"2 comments"</text>
                        <text x="1307" y="502" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#34D399">"+38 −12"</text>
                    </g>

                    // v3 Approved (1.8s, highlighted blue)
                    <g opacity={v3_op} transform={Transform::translate(0.0, v3_dy)}>
                        <rect x="1545" y="354" width="214" height="170" rx="16" fill="#152544" stroke="#286AFA" stroke-width="2" />
                        <rect x="1567" y="376" width="52" height="30" rx="8" fill="#286AFA" />
                        <text x="1593" y="396" text-anchor="middle" font-family={FONT_MONO} font-size="15" font-weight="700" fill="#FFFFFF">"v3"</text>
                        <text x="1567" y="440" font-family={FONT_SANS} font-size="23" font-weight="700" fill="#FFFFFF">"Approved"</text>
                        <text x="1567" y="468" font-family={FONT_SANS} font-size="15" font-weight="500" fill="#BFDBFE">"Decision locked"</text>
                        <text x="1567" y="502" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#60A5FA">"✓ Latest live"</text>
                    </g>

                    <text x="1025" y="568" font-family={FONT_SANS} font-size="18" font-weight="500" fill="#94A3B8">
                        "Immutable snapshots · Instant diff"
                    </text>

                    <line x1="1025" y1="600" x2="1760" y2="600" stroke="#243042" stroke-width="1.4" />

                    // Bottom Half: One-Click Share Link card (2.3s)
                    <g opacity={share_op} transform={Transform::translate(0.0, share_dy)}>
                        <rect x="1025" y="630" width="735" height="298" rx="16" fill="#101620" stroke="#2B394F" stroke-width="1.5" />

                        // Crisp link icon + title
                        <rect x="1056" y="660" width="38" height="38" rx="10" fill="#152544" stroke="#286AFA" stroke-width="1.3" />
                        <path
                            d="M 1069 682 L 1075 676 M 1072 673 L 1077 668 C 1080 665, 1085 668, 1082 672 L 1078 676 M 1078 685 L 1073 690 C 1070 693, 1065 690, 1068 686 L 1072 682"
                            fill="none"
                            stroke="#60A5FA"
                            stroke-width="2"
                            stroke-linecap="round"
                        />
                        <text x="1108" y="686" font-family={FONT_SANS} font-size="23" font-weight="700" fill="#F1F5F9">
                            "One-Click External Share Link"
                        </text>
                        <circle cx="1582" cy="679" r="5" fill="#34D399" />
                        <text x="1596" y="685" font-family={FONT_MONO} font-size="14" font-weight="600" fill="#34D399">
                            "Live · Read-only"
                        </text>

                        // Crisp URL bar + Copy link -> Copied pill
                        <rect x="1056" y="720" width="673" height="74" rx="14" fill="#172030" stroke="#334155" stroke-width="1.4" />
                        <text x="1080" y="764" font-family={FONT_MONO} font-size="19" font-weight="500" fill="#E2E8F0">
                            "https://artifacts.team/share/x9k2m7/"
                        </text>

                        <g transform={scale_about(1641.0, 757.0, copy_pop)}>
                            <rect x="1566" y="732" width="150" height="50" rx="11" fill={copy_bg} />
                            <text x="1641" y="763" text-anchor="middle" font-family={FONT_SANS} font-size="18" font-weight="700" fill="#FFFFFF">
                                {copy_lbl}
                            </text>
                        </g>

                        // Subtitle badges row
                        <rect x="1056" y="836" width="224" height="48" rx="24" fill="#172030" stroke="#2B394F" stroke-width="1.3" />
                        <circle cx="1082" cy="860" r="5" fill="#22D3EE" />
                        <text x="1098" y="866" font-family={FONT_SANS} font-size="16" font-weight="600" fill="#CBD5E1">
                            "No login required"
                        </text>

                        <rect x="1296" y="836" width="206" height="48" rx="24" fill="#172030" stroke="#2B394F" stroke-width="1.3" />
                        <circle cx="1322" cy="860" r="5" fill="#60A5FA" />
                        <text x="1338" y="866" font-family={FONT_SANS} font-size="16" font-weight="600" fill="#CBD5E1">
                            "Always latest"
                        </text>

                        <rect x="1518" y="836" width="211" height="48" rx="24" fill="#172030" stroke="#2B394F" stroke-width="1.3" />
                        <circle cx="1544" cy="860" r="5" fill="#34D399" />
                        <text x="1560" y="866" font-family={FONT_SANS} font-size="16" font-weight="600" fill="#CBD5E1">
                            "Revoke anytime"
                        </text>
                    </g>
                </g>
            </g>
        )
    }
}

// ============================================================================
// Scene 7: FinaleScene — Hero Brand Lockup & Self-Hosted One-Liner
// ============================================================================

#[derive(Debug)]
pub struct FinaleScene;

impl Scene for FinaleScene {
    fn duration(&self) -> Duration<'_> {
        Duration::Seconds(5.5)
    }

    fn overlap(&self) -> Overlap {
        Overlap::Previous(0.4)
    }

    fn render_frame<'a>(&'a self, frame: Frame, _ctx: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let t = frame.seconds();
        // Hold cleanly to the end (fade_out_sec = 0.0 -> no black flash)
        let env_op = scene_fade(&frame, 5.9, 0.45, 0.0);
        let pulse = beat_pulse(t);

        // Ambient breathing radial blue aura behind center logo
        let ring1_r = (260.0 + 10.0 * pulse).max(0.5);
        let ring2_r = (380.0 + 16.0 * pulse).max(0.5);
        let aura_r = (480.0 + 26.0 * pulse).max(0.5);

        // Hero brand lockup spring entrance (0.35s)
        let logo_op = fade_in(&frame, 0.32);
        let logo_scale = spring_val(&frame, 0.35, 0.88, 1.0, false).clamp(0.75, 1.08);
        let logo_dy = spring_val(&frame, 0.35, 24.0, 0.0, false);

        let word_op = fade_in(&frame, 0.44);
        let word_dy = spring_val(&frame, 0.44, 22.0, 0.0, false);

        // Tagline (0.85s)
        let tag_op = fade_in(&frame, 0.85);
        let tag_dy = spring_val(&frame, 0.85, 20.0, 0.0, false);

        // Self-hosted one-liner pill (1.35s)
        let pill_op = fade_in(&frame, 1.32);
        let pill_dy = spring_val(&frame, 1.35, 28.0, 0.0, false);
        let cursor_blink = if ((t * 2.2) as i32) % 2 == 0 { 0.85 } else { 0.20 };

        // Footer badges (staggered around 1.85s) & repo URL (2.15s)
        let b1_op = fade_in(&frame, 1.85);
        let b1_dy = spring_val(&frame, 1.85, 16.0, 0.0, true);
        let b2_op = fade_in(&frame, 1.95);
        let b2_dy = spring_val(&frame, 1.95, 16.0, 0.0, true);
        let b3_op = fade_in(&frame, 2.05);
        let b3_dy = spring_val(&frame, 2.05, 16.0, 0.0, true);

        let repo_op = fade_in(&frame, 2.15);
        let repo_dy = spring_val(&frame, 2.15, 14.0, 0.0, true);

        let ver_op = fade_in(&frame, 2.30);

        fframes::svgr!(
            <g opacity={env_op}>
                <defs>
                    <radialGradient id="s7-center-aura" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stop-color="#286AFA" stop-opacity="0.30" />
                        <stop offset="48%" stop-color="#22D3EE" stop-opacity="0.10" />
                        <stop offset="100%" stop-color="#0B0F17" stop-opacity="0.0" />
                    </radialGradient>
                    <linearGradient id="s7-pill-stroke" x1="340" y1="575" x2="1580" y2="667" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#286AFA" />
                        <stop offset="50%" stop-color="#60A5FA" />
                        <stop offset="100%" stop-color="#22D3EE" />
                    </linearGradient>
                </defs>

                {aura_bg(&frame, 1.0)}

                // Subtle architectural grid + ambient radial blue aura ring behind center logo
                <g opacity="0.55">
                    {subtle_grid(true, "s7-grid")}
                </g>
                <circle cx="960" cy="340" r={aura_r} fill="url(#s7-center-aura)" />
                <circle cx="960" cy="340" r={ring1_r} fill="none" stroke="#286AFA" stroke-width="1.4" opacity={0.14 + 0.08 * pulse} />
                <circle cx="960" cy="340" r={ring2_r} fill="none" stroke="#60A5FA" stroke-width="1.1" opacity={0.07 + 0.05 * pulse} />

                // Hero Brand Lockup (centered around x=960)
                <g opacity={logo_op} transform={Transform::translate(0.0, logo_dy)}>
                    <g transform={scale_about(625.0, 319.0, logo_scale)}>
                        {brand_icon(555.0, 250.0, 140.0, "s7-logo")}
                    </g>
                </g>
                <g opacity={word_op} transform={Transform::translate(0.0, word_dy)}>
                    <text x="730" y="348" font-family={FONT_SANS} font-size="92" font-weight="800" letter-spacing="-3" fill="#F8FAFC">
                        "Artifact Library"
                    </text>
                </g>

                // Tagline (y=475, staggered at 0.85s)
                <g opacity={tag_op} transform={Transform::translate(0.0, tag_dy)}>
                    <text x="960" y="475" text-anchor="middle" font-family={FONT_SANS} font-size="44" font-weight="500" letter-spacing="-0.4" fill="#CBD5E1">
                        "Built for agents. Designed for humans."
                    </text>
                </g>

                // Self-Hosted One-Liner Pill (x=340, y=575, w=1240, h=92, rx=18)
                <g opacity={pill_op} transform={Transform::translate(0.0, pill_dy)}>
                    // Soft ambient blue backing glow
                    <rect x="334" y="569" width="1252" height="104" rx="22" fill="#286AFA" opacity={0.10 + 0.06 * pulse} />
                    <rect x="340" y="575" width="1240" height="92" rx="18" fill="#141A24" stroke="url(#s7-pill-stroke)" stroke-width="1.6" />
                    <text x="444" y="631" font-family={FONT_MONO} font-size="26" font-weight="700" fill="#60A5FA">
                        "$"
                    </text>
                    <text x="478" y="631" font-family={FONT_MONO} font-size="26" font-weight="500" fill="#F1F5F9">
                        "docker run -p 3000:3000 ghcr.io/milansimek/artifact-library"
                    </text>
                    <rect x="1454" y="606" width="3.5" height="30" rx="1.5" fill="#60A5FA" opacity={cursor_blink} />
                </g>

                // Bottom Footer Strip (3 crisp badges at y=755)
                <g opacity={b1_op} transform={Transform::translate(0.0, b1_dy)}>
                    <rect x="520" y="730" width="276" height="50" rx="25" fill="#141A24" stroke="#293445" stroke-width="1.5" />
                    <circle cx="554" cy="755" r="5.5" fill="#22D3EE" />
                    <text x="572" y="762" font-family={FONT_SANS} font-size="20" font-weight="600" fill="#E2E8F0">
                        "Open Source · MIT"
                    </text>
                </g>
                <g opacity={b2_op} transform={Transform::translate(0.0, b2_dy)}>
                    <rect x="820" y="730" width="280" height="50" rx="25" fill="#141A24" stroke="#293445" stroke-width="1.5" />
                    <circle cx="854" cy="755" r="5.5" fill="#60A5FA" />
                    <text x="872" y="762" font-family={FONT_SANS} font-size="20" font-weight="600" fill="#E2E8F0">
                        "CLI + MCP Server"
                    </text>
                </g>
                <g opacity={b3_op} transform={Transform::translate(0.0, b3_dy)}>
                    <rect x="1124" y="730" width="276" height="50" rx="25" fill="#141A24" stroke="#293445" stroke-width="1.5" />
                    <circle cx="1158" cy="755" r="5.5" fill="#34D399" />
                    <text x="1176" y="762" font-family={FONT_SANS} font-size="20" font-weight="600" fill="#E2E8F0">
                        "Zero Lock-in"
                    </text>
                </g>

                // Clean repo URL (y=850)
                <g opacity={repo_op} transform={Transform::translate(0.0, repo_dy)}>
                    <text x="960" y="852" text-anchor="middle" font-family={FONT_MONO} font-size="28" font-weight="500" fill="#60A5FA">
                        "github.com/milansimek/artifact-library"
                    </text>
                </g>

                // Subtle release footer
                <g opacity={ver_op}>
                    <text x="960" y="906" text-anchor="middle" font-family={FONT_MONO} font-size="18" font-weight="500" fill="#64748B">
                        "v0.18.1 · Self-hosted · Docker · Single binary"
                    </text>
                </g>
            </g>
        )
    }
}
