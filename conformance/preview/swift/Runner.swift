import AppKit

private let buttonDesign = "controls.lloom#Button"
private let buttonImplementation = "ConfirmButton"

private struct RenderInput: Decodable {
    let implementation, design, inputId: String
    let state: String?
    let size: Viewport
    let box: CaptureBox
    let props: Props?
    let constraints: [Constraint]
    let output: String

    struct Props: Decodable { let label: String? }
    struct Constraint: Decodable { let id: String }

    func validate() throws {
        guard implementation == buttonImplementation, design == buttonDesign || design == "./" + buttonDesign,
            state == "Default" || state == "Disabled", !inputId.isEmpty,
            size.width.isFinite, size.width > 0, size.height.isFinite, size.height > 0,
            (1...4096).contains(box.width), (1...4096).contains(box.height), box.width * box.height <= 8_000_000,
            output.hasPrefix("/")
        else { throw PreviewFailure.invalid("Invalid AppKit Preview input.") }
    }
}

private struct RPCFailure: LocalizedError {
    let code: Int
    let detail: String
    var errorDescription: String? { detail }
}

private struct LiveCase: Decodable {
    let implementation, design, state: String
    let props: RenderInput.Props
    let size: Viewport
}

private func liveWindow(_ params: [String: Any]) throws -> () -> Void {
    let items = try JSONDecoder().decode([LiveCase].self,
        from: JSONSerialization.data(withJSONObject: params["cases"] ?? []))
    guard !items.isEmpty else { throw PreviewFailure.invalid("No AppKit implementation for this selection.") }
    let stack = NSStackView()
    stack.orientation = .vertical
    stack.spacing = 20
    stack.edgeInsets = NSEdgeInsets(top: 24, left: 24, bottom: 24, right: 24)
    var listeners: [Listener] = []
    for item in items {
        guard item.design == buttonDesign, item.implementation == buttonImplementation else {
            throw PreviewFailure.invalid("Unknown AppKit component.")
        }
        let (button, listener) = mountButton(label: item.props.label ?? "", state: item.state, size: item.size)
        let row = NSStackView(views: [NSTextField(labelWithString: item.state), button, listener.count])
        row.spacing = 20
        button.widthAnchor.constraint(equalToConstant: item.size.width).isActive = true
        button.heightAnchor.constraint(equalToConstant: item.size.height).isActive = true
        listener.count.widthAnchor.constraint(equalToConstant: 100).isActive = true
        stack.addArrangedSubview(row)
        listeners.append(listener)
    }
    let window = NSWindow(contentRect: NSRect(origin: .zero, size: stack.fittingSize),
        styleMask: [.titled, .closable], backing: .buffered, defer: false)
    window.contentView = stack
    window.title = "Button · AppKit"
    window.center()
    window.makeKeyAndOrderFront(nil)
    NSApp.setActivationPolicy(.regular)
    NSApp.activate()
    return {
        _ = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification,
            object: window, queue: .main) { _ in NSApp.terminate(nil) }
        // While the window is open the only remaining host request is close.
        DispatchQueue.global().async {
            if let line = readLine(), let request = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
                let id = request["id"] as? Int, request["method"] as? String == "close" {
                FileHandle.standardOutput.write(Data("{\"jsonrpc\":\"2.0\",\"id\":\(id),\"result\":{}}\n".utf8))
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
        withExtendedLifetime(listeners) { NSApp.run() }
    }
}

private func dispatch(_ method: String, _ params: [String: Any], revision: String) throws -> [String: Any] {
    switch method {
    case "describe":
        guard params["protocolVersion"] as? Int == 1,
            (params["designRoot"] as? String)?.hasPrefix("/") == true
        else { throw PreviewFailure.invalid("Expected Preview Runner protocol version 1 and an absolute designRoot.") }
        return [
            "protocolVersion": 1, "id": "swift", "version": "0.1.0",
            "capabilities": ["list": true, "render": true, "verify": true, "live": true],
        ]
    case "list":
        return ["implementations": [[
            "id": buttonImplementation, "design": buttonDesign, "name": "ConfirmButton", "states": ["Disabled"],
            "source": ["file": "Button.swift", "line": 4],
        ]], "diagnostics": []]
    case "render", "verify":
        let input = try JSONDecoder().decode(RenderInput.self, from: JSONSerialization.data(withJSONObject: params))
        try input.validate()
        let (button, listener) = mountButton(label: input.props?.label ?? "", state: input.state, size: input.size)
        if method == "render" {
            let image = UUID().uuidString + ".png"
            let path = URL(fileURLWithPath: input.output, isDirectory: true).appendingPathComponent(image)
            try captureButton(button, box: input.box).write(to: path, options: .withoutOverwriting)
            return [
                "inputId": input.inputId, "revision": revision, "image": image,
                "environment": ["platform": ProcessInfo.processInfo.operatingSystemVersionString],
                "overflow": false,
            ]
        }
        button.performClick(nil)
        var check: [String: Any] = [
            "assertion": "提交次数", "event": "submit", "expected": input.state == "Disabled" ? 0 : 1,
            "observed": listener.events.count,
        ]
        let constraint = "state/\(input.state ?? ""):0"
        if input.constraints.contains(where: { $0.id == constraint }) { check["constraint"] = constraint }
        return ["inputId": input.inputId, "revision": revision, "events": listener.events, "checks": [check]]
    case "close":
        return [:]
    default:
        throw RPCFailure(code: -32601, detail: "Unknown Runner method: \(method)")
    }
}

@main
struct PreviewRunner {
    static func main() throws {
        _ = NSApplication.shared
        let revision = CommandLine.arguments.dropFirst().first ?? "local"
        while let line = readLine() {
            let closed = try autoreleasepool {
                let payload = try? JSONSerialization.jsonObject(with: Data(line.utf8), options: .fragmentsAllowed)
                let request = payload as? [String: Any]
                let id = request?["id"] as? Int
                let method = request?["method"] as? String
                var startLive: (() -> Void)?
                var response: [String: Any] = ["jsonrpc": "2.0", "id": id as Any? ?? NSNull()]
                if request?["jsonrpc"] as? String == "2.0", id != nil, let method {
                    do {
                        let params = request?["params"] as? [String: Any] ?? [:]
                        if method == "live" {
                            startLive = try liveWindow(params)
                            response["result"] = ["type": "native"]
                        } else {
                            response["result"] = try dispatch(method, params, revision: revision)
                        }
                    } catch {
                        response["error"] = ["code": (error as? RPCFailure)?.code ?? -32000, "message": error.localizedDescription]
                    }
                } else {
                    response["error"] = payload == nil
                        ? ["code": -32700, "message": "Invalid JSON."]
                        : ["code": -32600, "message": "Invalid JSON-RPC request."]
                }
                FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: response))
                FileHandle.standardOutput.write(Data([10]))
                startLive?()
                return method == "close" && response["result"] != nil
            }
            if closed { return }
        }
    }
}
