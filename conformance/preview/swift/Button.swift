import AppKit

// A native control. Its production API has no knowledge of lloom or browser events.
final class ConfirmButton: NSButton {
    override func draw(_ dirtyRect: NSRect) {
        let fill = isEnabled
            ? NSColor(srgbRed: 96/255, green: 75/255, blue: 239/255, alpha: 1)
            : NSColor(srgbRed: 176/255, green: 166/255, blue: 247/255, alpha: 1)
        fill.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: 8, yRadius: 8).fill()
        let text = NSAttributedString(string: title, attributes: [
            .font: NSFont.systemFont(ofSize: 14), .foregroundColor: NSColor.white
        ])
        let size = text.size()
        text.draw(at: NSPoint(x: bounds.midX - size.width / 2, y: bounds.midY - size.height / 2))
    }
}
