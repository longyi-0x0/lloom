import AppKit

struct Input: Decodable {
    let schemaVersion: Int
    let cases: [Case]
    let components: [Component]
    struct Component: Decodable {
        let design, name: String
        let states: [State]
        struct State: Decodable { let id: String?; let name: String }
    }
    struct Case: Decodable {
        let design, inputId, png: String
        let state: String?
        let props: Props?
        struct Props: Decodable { let label: String? }
        let box: CaptureBox
    }
}

let input = try JSONDecoder().decode(Input.self, from: FileHandle.standardInput.readDataToEndOfFile())
guard input.schemaVersion == 1 else { fatalError("Unsupported design format") }
let app = NSApplication.shared
let gallery = CommandLine.arguments.dropFirst().first == "--gallery"
let stack = NSStackView()
stack.orientation = .vertical
stack.spacing = 24
var listeners: [Listener] = []
var cases: [[String: Any]] = []
for item in input.cases where item.design == "./controls.lloom#Button" {
    guard let state = item.state, ["Default", "Disabled"].contains(state) else { continue }
    let box = item.box
    let (button, listener) = mountButton(label: item.props!.label!, state: state,
        size: Viewport(width: Double(box.width), height: Double(box.height)))

    if gallery {
        let design = input.components.first { $0.design == item.design }!
        let label = design.states.first { $0.id == state }!.name
        let reference = NSImageView(image: NSImage(data: Data(base64Encoded: item.png)!)!)
        let row = NSStackView(views: [NSTextField(labelWithString: label), reference, button, listener.count])
        row.spacing = 24
        button.widthAnchor.constraint(equalToConstant: button.frame.width).isActive = true
        button.heightAnchor.constraint(equalToConstant: button.frame.height).isActive = true
        listener.count.widthAnchor.constraint(equalToConstant: 100).isActive = true
        stack.addArrangedSubview(row)
        listeners.append(listener)
        continue
    }

    // Render the NSButton at one pixel per point, before attempting activation.
    let png = try captureButton(button, box: box)
    button.performClick(nil)
    let check: [String: Any] = [
        "constraint": "state/\(state):0", "assertion": "提交次数", "event": "submit",
        "expected": state == "Disabled" ? 0 : 1
    ]
    cases.append(["design": item.design, "state": state, "inputId": item.inputId,
                  "png": png.base64EncodedString(), "checks": [check], "events": listener.events])
}
if gallery {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 560, height: 220),
                          styleMask: [.titled, .closable], backing: .buffered, defer: false)
    window.title = "设计稿与 AppKit 组件"
    window.contentView = stack
    window.center()
    window.makeKeyAndOrderFront(nil)
    _ = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification,
        object: window, queue: .main) { _ in NSApplication.shared.terminate(nil) }
    app.setActivationPolicy(.regular)
    app.activate()
    app.run()
}
let result: [String: Any] = ["schemaVersion": 1, "target": "macOS", "revision": CommandLine.arguments.dropFirst().first ?? "local",
    "environment": ["platform": ProcessInfo.processInfo.operatingSystemVersionString], "cases": cases]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
