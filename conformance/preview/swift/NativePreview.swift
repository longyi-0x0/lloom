import AppKit

final class Listener: NSObject {
    var events: [String] = []
    let count = NSTextField(labelWithString: "")

    @objc func activate() {
        events.append("submit")
        count.stringValue = "submit × \(events.count)"
    }
}

struct Viewport: Decodable {
    let width, height: Double
}

struct CaptureBox: Decodable {
    let x, y, width, height: Int
}

enum PreviewFailure: LocalizedError {
    case invalid(String)
    var errorDescription: String? {
        switch self {
        case let .invalid(message): return message
        }
    }
}

func mountButton(label: String, state: String?, size: Viewport) -> (ConfirmButton, Listener) {
    let listener = Listener()
    let button = ConfirmButton(frame: NSRect(origin: .zero, size: NSSize(width: size.width, height: size.height)))
    button.title = label
    button.target = listener
    button.action = #selector(Listener.activate)
    button.isEnabled = state != "Disabled"
    return (button, listener)
}

func captureButton(_ button: ConfirmButton, box: CaptureBox) throws -> Data {
    guard let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: box.width, pixelsHigh: box.height,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
        let context = NSGraphicsContext(bitmapImageRep: image)
    else { throw PreviewFailure.invalid("Unable to create the Preview bitmap.") }

    let viewport = NSView(frame: NSRect(x: 0, y: 0, width: box.width, height: box.height))
    button.setFrameOrigin(NSPoint(x: -Double(box.x), y: Double(box.height) + Double(box.y) - button.frame.height))
    viewport.addSubview(button)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    NSColor.white.setFill()
    viewport.bounds.fill()
    viewport.displayIgnoringOpacity(viewport.bounds, in: context)
    NSGraphicsContext.restoreGraphicsState()

    guard let png = image.representation(using: .png, properties: [:])
    else { throw PreviewFailure.invalid("Unable to encode the Preview PNG.") }
    return png
}
