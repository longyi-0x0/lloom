use base64::{engine::general_purpose::STANDARD, Engine};
use rustybuzz::{ttf_parser, Face, UnicodeBuffer};
use serde::Deserialize;
use serde_json::Value;
use std::{collections::HashMap, env, fs, io::Read};
use tiny_skia::{
    FillRule, LineCap, LineJoin, Mask, Paint, Path, PathBuilder, Pixmap, PixmapPaint, Rect, Stroke,
    StrokeDash, Transform,
};

type Result<T> = std::result::Result<T, String>;
type Color = [f64; 4];
type BoxRect = [f64; 4];

#[derive(Deserialize)]
struct Drawing {
    format: String,
    version: u32,
    viewport: BoxRect,
    font: Option<String>,
    #[serde(default)]
    images: HashMap<String, String>,
    commands: Vec<Command>,
}

#[derive(Deserialize)]
struct Style {
    fill: Option<Color>,
    stroke: Option<Color>,
    width: f64,
    cap: Cap,
    join: Join,
    dash: Vec<f64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Cap {
    Butt,
    Round,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Join {
    Miter,
    Round,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Align {
    Start,
    Center,
    End,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Command {
    Save,
    Restore,
    BeginLayer {
        opacity: f64,
    },
    EndLayer,
    Transform {
        matrix: [f64; 6],
    },
    ClipRect {
        rect: BoxRect,
    },
    ClipPath {
        segments: Vec<Vec<Value>>,
    },
    DrawImage {
        image: String,
        rect: BoxRect,
    },
    DrawRect {
        rect: BoxRect,
        radius: f64,
        paint: Style,
    },
    DrawCircle {
        center: [f64; 2],
        radius: f64,
        paint: Style,
    },
    DrawPath {
        segments: Vec<Vec<Value>>,
        paint: Style,
    },
    DrawText {
        text: String,
        at: [f64; 2],
        align: Align,
        size: f64,
        weight: f64,
        paint: Style,
    },
}

fn bounded(x: f64) -> bool {
    x.abs() <= 1e12
}
fn unit(x: f64) -> bool {
    (0.0..=1.0).contains(&x)
}
fn nonnegative(x: f64) -> bool {
    bounded(x) && x >= 0.0
}
fn bounded_rect(r: &BoxRect) -> bool {
    r.iter().copied().all(bounded) && r[2] > 0.0 && r[3] > 0.0
}
fn rect([x, y, w, h]: BoxRect) -> Result<Rect> {
    Rect::from_xywh(x as f32, y as f32, w as f32, h as f32).ok_or("Invalid rectangle".into())
}

impl Style {
    fn valid(&self) -> bool {
        [self.fill, self.stroke].into_iter().flatten().all(|c| {
            unit(c[3])
                && c[..3]
                    .iter()
                    .all(|&x| (0.0..=255.0).contains(&x) && x.fract() == 0.0)
        }) && nonnegative(self.width)
            && self.dash.len() <= 256
            && self.dash.iter().copied().all(nonnegative)
    }
}

fn build_path(segments: &[Vec<Value>]) -> Result<Option<Path>> {
    if segments.len() > 100000 {
        return Err("Drawing path exceeds segment limit".into());
    }
    let mut builder = PathBuilder::new();
    for (i, segment) in segments.iter().enumerate() {
        let op = segment.first().and_then(Value::as_str);
        if i == 0 && op != Some("M") {
            return Err("Path must start with M".into());
        }
        let args = segment
            .iter()
            .skip(1)
            .map(|v| {
                v.as_f64()
                    .filter(|&n| bounded(n))
                    .map(|n| n as f32)
                    .ok_or("Invalid path coordinate")
            })
            .collect::<std::result::Result<Vec<_>, _>>()?;
        match (op, args.as_slice()) {
            (Some("M"), &[x, y]) => builder.move_to(x, y),
            (Some("L"), &[x, y]) => builder.line_to(x, y),
            (Some("Q"), &[x, y, a, b]) => builder.quad_to(x, y, a, b),
            (Some("C"), &[x, y, a, b, c, d]) => builder.cubic_to(x, y, a, b, c, d),
            (Some("Z"), &[]) => builder.close(),
            _ => return Err("Invalid path segment".into()),
        }
    }
    Ok(builder.finish())
}

fn validate(drawing: &Drawing) -> Result<()> {
    if drawing.format != "lloom-drawing"
        || drawing.version != 1
        || !bounded_rect(&drawing.viewport)
        || drawing.commands.len() > 500000
    {
        return Err("Invalid lloom drawing header".into());
    }
    let mut stack = Vec::new();
    let mut layers = 0;
    for (i, command) in drawing.commands.iter().enumerate() {
        let ok = match command {
            Command::Save => {
                stack.push(false);
                true
            }
            Command::Restore => stack.pop() == Some(false),
            Command::BeginLayer { opacity } => {
                layers += 1;
                stack.push(true);
                unit(*opacity) && layers <= 8
            }
            Command::EndLayer => {
                layers -= 1;
                stack.pop() == Some(true)
            }
            Command::Transform { matrix } => matrix.iter().copied().all(bounded),
            Command::ClipRect { rect } => bounded_rect(rect),
            Command::ClipPath { segments } => build_path(segments).is_ok(),
            Command::DrawImage { image, rect } => {
                bounded_rect(rect) && drawing.images.contains_key(image)
            }
            Command::DrawRect {
                rect,
                radius,
                paint,
            } => bounded_rect(rect) && nonnegative(*radius) && paint.valid(),
            Command::DrawCircle {
                center,
                radius,
                paint,
            } => {
                center.iter().copied().all(bounded)
                    && *radius > 0.0
                    && bounded(*radius)
                    && paint.valid()
            }
            Command::DrawPath { segments, paint } => build_path(segments).is_ok() && paint.valid(),
            Command::DrawText {
                text,
                at,
                size,
                weight,
                paint,
                ..
            } => {
                text.encode_utf16().count() <= 1000000
                    && at.iter().copied().all(bounded)
                    && *size > 0.0
                    && bounded(*size)
                    && bounded(*weight)
                    && paint.valid()
            }
        };
        if !ok || stack.len() > 256 {
            return Err(format!("Invalid drawing command {i}"));
        }
    }
    if !stack.is_empty() {
        return Err("Unbalanced drawing scopes".into());
    }
    Ok(())
}

fn rounded_rect(r: BoxRect, radius: f64) -> Result<Path> {
    let [x, y, w, h] = r.map(|v| v as f32);
    let radius = (radius as f32).min(w / 2.0).min(h / 2.0);
    if radius == 0.0 {
        return Ok(PathBuilder::from_rect(rect(r)?));
    }
    let right = x + w;
    let bottom = y + h;
    let k = radius * 0.552_284_8;
    let mut b = PathBuilder::new();
    b.move_to(x + radius, y);
    b.line_to(right - radius, y);
    b.cubic_to(
        right - radius + k,
        y,
        right,
        y + radius - k,
        right,
        y + radius,
    );
    b.line_to(right, bottom - radius);
    b.cubic_to(
        right,
        bottom - radius + k,
        right - radius + k,
        bottom,
        right - radius,
        bottom,
    );
    b.line_to(x + radius, bottom);
    b.cubic_to(
        x + radius - k,
        bottom,
        x,
        bottom - radius + k,
        x,
        bottom - radius,
    );
    b.line_to(x, y + radius);
    b.cubic_to(x, y + radius - k, x + radius - k, y, x + radius, y);
    b.close();
    b.finish().ok_or("Invalid rounded rectangle".into())
}

struct Glyphs<'a> {
    path: &'a mut PathBuilder,
    x: f32,
    y: f32,
    scale: f32,
}
impl ttf_parser::OutlineBuilder for Glyphs<'_> {
    fn move_to(&mut self, x: f32, y: f32) {
        self.path
            .move_to(self.x + x * self.scale, self.y - y * self.scale);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.path
            .line_to(self.x + x * self.scale, self.y - y * self.scale);
    }
    fn quad_to(&mut self, a: f32, b: f32, x: f32, y: f32) {
        self.path.quad_to(
            self.x + a * self.scale,
            self.y - b * self.scale,
            self.x + x * self.scale,
            self.y - y * self.scale,
        );
    }
    fn curve_to(&mut self, a: f32, b: f32, c: f32, d: f32, x: f32, y: f32) {
        self.path.cubic_to(
            self.x + a * self.scale,
            self.y - b * self.scale,
            self.x + c * self.scale,
            self.y - d * self.scale,
            self.x + x * self.scale,
            self.y - y * self.scale,
        );
    }
    fn close(&mut self) {
        self.path.close();
    }
}

fn text_path(
    font: &Face,
    text: &str,
    [x, y]: [f64; 2],
    size: f64,
    weight: f64,
    align: &Align,
) -> Result<Option<Path>> {
    let mut face = font.clone();
    face.set_variations(&[rustybuzz::Variation {
        tag: ttf_parser::Tag::from_bytes(b"wght"),
        value: weight as f32,
    }]);
    let scale = size as f32 / face.units_per_em() as f32;
    let mut buffer = UnicodeBuffer::new();
    buffer.push_str(text);
    buffer.guess_segment_properties();
    let shaped = rustybuzz::shape(&face, &[], buffer);
    let advance = shaped
        .glyph_positions()
        .iter()
        .map(|p| p.x_advance as f32)
        .sum::<f32>()
        * scale;
    let mut x = x as f32
        - match align {
            Align::Start => 0.0,
            Align::Center => advance / 2.0,
            Align::End => advance,
        };
    let mut y = y as f32;
    let mut path = PathBuilder::new();
    for (glyph, p) in shaped.glyph_infos().iter().zip(shaped.glyph_positions()) {
        if glyph.glyph_id == 0 {
            return Err(format!("Font has no glyph at byte {}", glyph.cluster));
        }
        face.outline_glyph(
            ttf_parser::GlyphId(glyph.glyph_id as u16),
            &mut Glyphs {
                path: &mut path,
                x: x + p.x_offset as f32 * scale,
                y: y - p.y_offset as f32 * scale,
                scale,
            },
        );
        x += p.x_advance as f32 * scale;
        y -= p.y_advance as f32 * scale;
    }
    Ok(path.finish())
}

#[derive(Clone)]
struct State {
    transform: Transform,
    mask: Option<std::rc::Rc<Mask>>,
}

fn paint_path(image: &mut Pixmap, path: &Path, style: &Style, state: &State) {
    let as_paint = |[r, g, b, a]: Color| {
        let mut paint = Paint::default();
        paint.set_color_rgba8(r as u8, g as u8, b as u8, (a * 255.0).round() as u8);
        paint
    };
    if let Some(fill) = style.fill {
        image.fill_path(
            path,
            &as_paint(fill),
            FillRule::Winding,
            state.transform,
            state.mask.as_deref(),
        );
    }
    if let Some(color) = style.stroke.filter(|_| style.width > 0.0) {
        let mut dash: Vec<f32> = style.dash.iter().map(|&n| n as f32).collect();
        if dash.len() % 2 == 1 {
            dash.extend_from_within(..);
        }
        let stroke = Stroke {
            width: style.width as f32,
            miter_limit: 4.0,
            line_cap: match style.cap {
                Cap::Butt => LineCap::Butt,
                Cap::Round => LineCap::Round,
            },
            line_join: match style.join {
                Join::Miter => LineJoin::Miter,
                Join::Round => LineJoin::Round,
            },
            dash: StrokeDash::new(dash, 0.0),
        };
        image.stroke_path(
            path,
            &as_paint(color),
            &stroke,
            state.transform,
            state.mask.as_deref(),
        );
    }
}

enum Scope {
    Saved(State),
    Layer {
        state: State,
        image: Pixmap,
        opacity: f32,
    },
}

fn images(drawing: &Drawing) -> Result<HashMap<String, Pixmap>> {
    let mut encoded = 0;
    let mut pixels = 0_u64;
    drawing
        .images
        .iter()
        .map(|(id, content)| {
            encoded += content.len();
            if encoded > 16_000_000
                || id.is_empty()
                || id.len() > 96
                || !id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
            {
                return Err(format!("Invalid PNG resource {id}"));
            }
            let bytes = STANDARD.decode(content).map_err(|e| e.to_string())?;
            if bytes.len() < 24 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" || &bytes[12..16] != b"IHDR"
            {
                return Err(format!("Invalid PNG header {id}"));
            }
            let w = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
            let h = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
            if w == 0 || h == 0 || w > 16384 || h > 16384 {
                return Err(format!("Invalid PNG dimensions {id}"));
            }
            pixels += u64::from(w) * u64::from(h);
            if pixels > 16_777_216 {
                return Err(format!("PNG pixel budget exceeded for {id}"));
            }
            let image = Pixmap::decode_png(&bytes).map_err(|e| format!("Invalid PNG {id}: {e}"))?;
            Ok((id.clone(), image))
        })
        .collect()
}

fn apply_clip(state: &mut State, path: Option<Path>, w: u32, h: u32) -> Result<()> {
    let mut mask = match state.mask.take() {
        Some(shared) => std::rc::Rc::unwrap_or_clone(shared),
        None => {
            let mut mask = Mask::new(w, h).ok_or("Cannot allocate clip mask")?;
            mask.data_mut().fill(255);
            mask
        }
    };
    if let Some(path) = path {
        mask.intersect_path(&path, FillRule::Winding, true, state.transform);
    } else {
        mask.data_mut().fill(0);
    }
    state.mask = Some(std::rc::Rc::new(mask));
    Ok(())
}

fn render(
    drawing: &Drawing,
    font: Option<&Face>,
    images: &HashMap<String, Pixmap>,
    scale: f64,
) -> Result<Pixmap> {
    let [x, y, width, height] = drawing.viewport;
    let w = (width * scale).round().max(1.0);
    let h = (height * scale).round().max(1.0);
    if w > 16384.0 || h > 16384.0 || w * h > 16_777_216.0 {
        return Err("Pixel budget exceeded".into());
    }
    let (w, h) = (w as u32, h as u32);
    let allocate = || Pixmap::new(w, h).ok_or_else(|| "Cannot allocate pixmap".to_string());
    let mut image = allocate()?;
    let sx = (f64::from(w) / width) as f32;
    let sy = (f64::from(h) / height) as f32;
    let mut state = State {
        transform: Transform::from_row(sx, 0.0, 0.0, sy, -x as f32 * sx, -y as f32 * sy),
        mask: None,
    };
    let mut stack = Vec::new();
    for cmd in &drawing.commands {
        let (path, style) = match cmd {
            Command::Save => {
                stack.push(Scope::Saved(state.clone()));
                continue;
            }
            Command::Restore => {
                if let Some(Scope::Saved(saved)) = stack.pop() {
                    state = saved;
                }
                continue;
            }
            Command::BeginLayer { opacity } => {
                let parent = std::mem::replace(&mut image, allocate()?);
                stack.push(Scope::Layer {
                    state: state.clone(),
                    image: parent,
                    opacity: *opacity as f32,
                });
                state.mask = None;
                continue;
            }
            Command::EndLayer => {
                if let Some(Scope::Layer {
                    state: parent,
                    image: mut target,
                    opacity,
                }) = stack.pop()
                {
                    target.draw_pixmap(
                        0,
                        0,
                        image.as_ref(),
                        &PixmapPaint {
                            opacity,
                            ..PixmapPaint::default()
                        },
                        Transform::identity(),
                        parent.mask.as_deref(),
                    );
                    image = target;
                    state = parent;
                }
                continue;
            }
            Command::Transform { matrix } => {
                let [a, b, c, d, e, f] = matrix.map(|v| v as f32);
                state.transform = state
                    .transform
                    .pre_concat(Transform::from_row(a, b, c, d, e, f));
                continue;
            }
            Command::ClipRect { rect: bounds } => {
                apply_clip(
                    &mut state,
                    Some(PathBuilder::from_rect(rect(*bounds)?)),
                    w,
                    h,
                )?;
                continue;
            }
            Command::ClipPath { segments } => {
                apply_clip(&mut state, build_path(segments)?, w, h)?;
                continue;
            }
            Command::DrawImage {
                image: id,
                rect: bounds,
            } => {
                let asset = &images[id];
                let [x, y, width, height] = bounds.map(|v| v as f32);
                let matrix = Transform::from_row(
                    width / asset.width() as f32,
                    0.0,
                    0.0,
                    height / asset.height() as f32,
                    x,
                    y,
                );
                let paint = PixmapPaint {
                    quality: tiny_skia::FilterQuality::Bilinear,
                    ..PixmapPaint::default()
                };
                image.draw_pixmap(
                    0,
                    0,
                    asset.as_ref(),
                    &paint,
                    state.transform.pre_concat(matrix),
                    state.mask.as_deref(),
                );
                continue;
            }
            Command::DrawRect {
                rect,
                radius,
                paint,
            } => (Some(rounded_rect(*rect, *radius)?), paint),
            Command::DrawCircle {
                center,
                radius,
                paint,
            } => (
                PathBuilder::from_circle(center[0] as f32, center[1] as f32, *radius as f32),
                paint,
            ),
            Command::DrawPath { segments, paint } => (build_path(segments)?, paint),
            Command::DrawText {
                text,
                at,
                align,
                size,
                weight,
                paint,
            } => {
                if text.is_empty() {
                    continue;
                }
                (
                    text_path(
                        font.ok_or("Text requires an embedded font")?,
                        text,
                        *at,
                        *size,
                        *weight,
                        align,
                    )?,
                    paint,
                )
            }
        };
        if let Some(path) = path {
            paint_path(&mut image, &path, style, &state);
        }
    }
    Ok(image)
}

fn run() -> Result<()> {
    let mut args = env::args().skip(1);
    let usage = "Usage: lloom-render-rs <drawing.json> [--output result.png] [--scale n] [--check]";
    let input = args.next().ok_or(usage)?;
    let mut output = "result.png".to_string();
    let mut scale = 1.0_f64;
    let mut check = false;
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--output" => output = args.next().ok_or(usage)?,
            "--scale" => scale = args.next().ok_or(usage)?.parse().map_err(|_| usage)?,
            "--check" => check = true,
            _ => return Err(usage.into()),
        }
    }
    if !scale.is_finite() || scale <= 0.0 {
        return Err("Scale must be positive and finite".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(input)
        .map_err(|e| e.to_string())?
        .take(32_000_001)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > 32_000_000 {
        return Err("Drawing JSON exceeds size limit".into());
    }
    let drawing: Drawing = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    validate(&drawing)?;
    let font_bytes = drawing
        .font
        .as_ref()
        .map(|encoded| {
            if encoded.is_empty() || encoded.len() > 16_000_000 {
                return Err("Invalid embedded font".to_string());
            }
            STANDARD.decode(encoded).map_err(|e| e.to_string())
        })
        .transpose()?;
    let font = font_bytes
        .as_deref()
        .map(|data| Face::from_slice(data, 0).ok_or("Invalid OpenType font"))
        .transpose()?;
    let images = images(&drawing)?;
    if check {
        return Ok(());
    }
    render(&drawing, font.as_ref(), &images, scale)?
        .save_png(output)
        .map_err(|e| e.to_string())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("{err}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_crossed_scopes_and_missing_images() {
        for commands in [
            r#"[{"op":"save"},{"op":"beginLayer","opacity":0.5},{"op":"restore"},{"op":"endLayer"}]"#,
            r#"[{"op":"drawImage","image":"missing","rect":[0,0,4,4]}]"#,
            r#"[{"op":"clipPath","segments":[["L",1,1]]}]"#,
        ] {
            let json = format!(
                r#"{{"format":"lloom-drawing","version":1,"viewport":[0,0,8,8],"commands":{commands}}}"#
            );
            assert!(validate(&serde_json::from_str(&json).unwrap()).is_err());
        }
    }

    #[test]
    fn transforms_then_clips_and_applies_object_opacity_once() {
        let drawing: Drawing = serde_json::from_str(r#"{
            "format":"lloom-drawing","version":1,"viewport":[0,0,8,8],"commands":[
                {"op":"transform","matrix":[1,0,0,1,2,2]},
                {"op":"clipRect","rect":[0,0,4,4]},
                {"op":"beginLayer","opacity":0.5},
                {"op":"drawRect","rect":[-1,-1,6,6],"radius":0,"paint":{"fill":[255,0,0,1],"stroke":null,"width":1,"dash":[],"cap":"butt","join":"miter"}},
                {"op":"drawRect","rect":[-1,-1,6,6],"radius":0,"paint":{"fill":[255,0,0,1],"stroke":null,"width":1,"dash":[],"cap":"butt","join":"miter"}},
                {"op":"endLayer"}]
        }"#).unwrap();
        validate(&drawing).unwrap();
        let canvas = render(&drawing, None, &HashMap::new(), 1.0).unwrap();
        assert_eq!(canvas.pixel(0, 0).unwrap().alpha(), 0);
        assert_eq!(canvas.pixel(3, 3).unwrap().alpha(), 128);
        assert_eq!(canvas.pixel(6, 6).unwrap().alpha(), 0);
    }
}
