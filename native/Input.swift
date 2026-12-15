import ApplicationServices
import CoreGraphics
import Foundation

struct Packet: Decodable {
    let type: String
    let x, y: Int?
    let dx, dy: Double?
    let button, clicks, code: Int?
    let down: Bool?
    let text: String?
    let receipt: Int?
    let job,op,target,combo: String?
    let apps: [String]?
    let slot,until: Int?
    let codes,rects: [Int]?
    let verify: Bool?
}

enum InputFailure: Error { case invalidPacket, eventCreation, permission, focus }

let args = Array(CommandLine.arguments.dropFirst())
let dryRun = args.first == "--dry-run"
guard (dryRun && args.count == 1) || (args.count == 5 && (dryRun || args.first == "--session")) else { exit(64) }
let coordinates = args.dropFirst().compactMap(Int.init)
guard args.count == 1 || (coordinates.count == 4 && coordinates[2] > 0 && coordinates[3] > 0) else { exit(64) }
let selected = coordinates.isEmpty ? CGRect.zero :
    CGRect(x: coordinates[0], y: coordinates[1], width: coordinates[2], height: coordinates[3])
guard dryRun || CGPreflightPostEventAccess() else {
    fputs("Accessibility permission is required for remote input.\n", stderr)
    exit(77)
}

// The side-specific bits accompany the aggregate flags. Retain each side
// independently so releasing one Shift does not cancel the other.
let modifiers: [Int: (CGEventFlags, UInt64)] = [
    59: (.maskControl, 0x01), 62: (.maskControl, 0x2000),
    56: (.maskShift, 0x02), 60: (.maskShift, 0x04),
    55: (.maskCommand, 0x08), 54: (.maskCommand, 0x10),
    58: (.maskAlternate, 0x20), 61: (.maskAlternate, 0x40)
]
let mouseButtons: [CGMouseButton] = [.left, .center, .right]
let pressed: [CGEventType] = [.leftMouseDown, .otherMouseDown, .rightMouseDown]
let released: [CGEventType] = [.leftMouseUp, .otherMouseUp, .rightMouseUp]
let dragged: [CGEventType] = [.leftMouseDragged, .otherMouseDragged, .rightMouseDragged]

// Quartz keyboard input follows the system focus. On multi-display
// machines require a local click in the selected screen's active window,
// rechecking the window before posting any keyboard or text input.
func attribute(_ item: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(item, name as CFString, &value) == .success else { return nil }
    return value
}

func focusedWindow() -> (AXUIElement, CGRect)? {
    let system = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(system, 0.12)
    guard let app = attribute(system, kAXFocusedApplicationAttribute), CFGetTypeID(app) == AXUIElementGetTypeID(),
          let window = attribute(app as! AXUIElement, kAXFocusedWindowAttribute),
          CFGetTypeID(window) == AXUIElementGetTypeID() else { return nil }
    let item = window as! AXUIElement
    guard let pos = attribute(item, kAXPositionAttribute), let dim = attribute(item, kAXSizeAttribute),
          CFGetTypeID(pos) == AXValueGetTypeID(), CFGetTypeID(dim) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero
    var size = CGSize.zero
    guard AXValueGetValue(pos as! AXValue, .cgPoint, &point),
          AXValueGetValue(dim as! AXValue, .cgSize, &size), size.width > 0, size.height > 0 else { return nil }
    return (item, CGRect(origin: point, size: size))
}

func report(_ type: String, _ id: Int?, since: UInt64? = nil) {
    var status: [String:Any] = ["type": type]
    if let id { status["receipt"] = id }
    if let since { status["nativeMs"] = Double(DispatchTime.now().uptimeNanoseconds - since) / 1_000_000 }
    if let data = try? JSONSerialization.data(withJSONObject: status) {
        print(String(decoding: data, as: UTF8.self))
        fflush(stdout)
    }
}

final class Input {
    private let observer=FocusObserver()
    var lastClick: CGPoint?
    var anchor: AXUIElement?

    func requireFocus() throws {
        if dryRun {
            if !selected.isEmpty { throw InputFailure.focus } // Simulated unknown focus.
            return
        }
        var count: UInt32 = 0
        guard CGGetActiveDisplayList(0, nil, &count) == .success && count > 0 else { throw InputFailure.focus }
        if count == 1 { return }
        guard let click = lastClick, let (window, rect) = focusedWindow(),
              selected.contains(CGPoint(x: rect.midX, y: rect.midY)) else { throw InputFailure.focus }
        if let existing = anchor {
            guard CFEqual(existing, window) else { throw InputFailure.focus }
        } else {
            guard rect.contains(click) else { throw InputFailure.focus }
            anchor = window
        }
    }

    var keys: [Int] = []
    var buttons: [Int] = []
    var clicks = [1, 1, 1]
    var cursor = CGPoint.zero
    var fractionX = 0.0
    var fractionY = 0.0

    var flags: CGEventFlags {
        var flags = CGEventFlags()
        for key in keys {
            if let (group, side) = modifiers[key] {
                flags.formUnion(group)
                flags.formUnion(CGEventFlags(rawValue: side))
            }
        }
        return flags
    }

    func output(_ event: CGEvent, _ trace: @autoclosure () -> [String: Any]) throws {
        if dryRun {
            let data = try JSONSerialization.data(withJSONObject: trace())
            print(String(decoding: data, as: UTF8.self))
            fflush(stdout)
        } else {
            event.post(tap: .cghidEventTap)
        }
    }

    func key(_ code: Int, _ down: Bool) throws {
        let held = keys.contains(code)
        if !held && !down { return }
        guard let event = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(code), keyDown: down)
            else { throw InputFailure.eventCreation }
        if !down { keys.removeAll { $0 == code } }
        else if !held { keys.append(code) }
        else { event.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }
        event.flags = flags
        try output(event, ["type": "key", "code": code, "down": down, "flags": event.flags.rawValue])
    }

    func text(_ string: String, guarded:(() throws -> Void)?=nil) throws {
        // Keep each Unicode scalar intact across the Quartz event size limit.
        var chunk: [UInt16] = []
        func flush() throws {
            if chunk.isEmpty { return }
            if let guarded=guarded {try guarded()}else{try requireFocus()}
            for down in [true, false] {
                guard let event = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)
                    else { throw InputFailure.eventCreation }
                event.flags = []
                event.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
                try output(event, ["type": "text", "units": chunk.count, "down": down])
            }
            chunk.removeAll(keepingCapacity: true)
        }
        for scalar in string.unicodeScalars {
            if chunk.count + scalar.utf16.count > 20 { try flush() }
            chunk.append(contentsOf: scalar.utf16)
        }
        try flush()
    }

    func pointer(button: Int, down: Bool?) throws {
        let kind: CGEventType
        if let down {
            if buttons.contains(button) == down { return }
            kind = down ? pressed[button] : released[button]
        } else {
            kind = buttons.isEmpty ? .mouseMoved : dragged[button]
        }
        guard let event = CGEvent(mouseEventSource: nil, mouseType: kind, mouseCursorPosition: cursor,
                                  mouseButton: mouseButtons[button]) else { throw InputFailure.eventCreation }
        event.flags = flags
        if let down {
            if down { buttons.append(button) }
            else { buttons.removeAll { $0 == button } }
            event.setIntegerValueField(.mouseEventClickState, value: Int64(clicks[button]))
            try output(event, ["type": "button", "button": button, "down": down, "clicks": clicks[button],
                               "x": cursor.x, "y": cursor.y])
        } else {
            try output(event, ["type": "move", "x": cursor.x, "y": cursor.y, "drag": !buttons.isEmpty])
        }
    }

    func wheel(_ dx: Double, _ dy: Double) throws {
        // DOM deltas point right/down. Quartz deltas point left/up.
        fractionX -= dx
        fractionY -= dy
        let x = Int32(fractionX.rounded())
        let y = Int32(fractionY.rounded())
        fractionX -= Double(x)
        fractionY -= Double(y)
        if x == 0 && y == 0 { return }
        guard let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2,
                                  wheel1: y, wheel2: x, wheel3: 0) else { throw InputFailure.eventCreation }
        event.location = cursor
        event.flags = flags
        try output(event, ["type": "wheel", "dx": x, "dy": y])
    }

    func release() throws {
        var failed = false
        for button in buttons.reversed() {
            do { try pointer(button: button, down: false) } catch { failed = true }
        }
        for code in keys.reversed() {
            do { try key(code, false) } catch { failed = true }
        }
        fractionX = 0
        fractionY = 0
        if failed { throw InputFailure.eventCreation }
    }

    func accept(_ p: Packet) throws {
        if !dryRun && !CGPreflightPostEventAccess() { throw InputFailure.permission }
        switch p.type {
        case "assist":
            guard let job=p.job,UUID(uuidString:job) != nil else {throw InputFailure.invalidPacket}
            var reply=observer.perform(p,self)
            reply["type"]="assist";reply["job"]=job
            let bytes=try JSONSerialization.data(withJSONObject:reply)
            print(String(decoding:bytes,as:UTF8.self))
            fflush(stdout)
        case "release": observer.clear();try release()
        case "key":
            guard let code = p.code, (0...126).contains(code), let down = p.down else { throw InputFailure.invalidPacket }
            if down { try requireFocus() }
            try key(code, down)
        case "text":
            guard let text = p.text, (1...4096).contains(text.utf16.count) else { throw InputFailure.invalidPacket }
            try self.text(text)
        case "move", "button", "wheel":
            guard let x = p.x, let y = p.y else { throw InputFailure.invalidPacket }
            cursor = CGPoint(x: x, y: y)
            if p.type == "button" {
                guard let button = p.button, (0...2).contains(button), let down = p.down,
                      let count = p.clicks, (1...3).contains(count) else { throw InputFailure.invalidPacket }
                if down {
                    clicks[button] = count
                    if button == 0 { lastClick = cursor; anchor = nil }
                }
                try pointer(button: button, down: down)
            } else if p.type == "wheel" {
                guard let dx = p.dx, let dy = p.dy, abs(dx) <= 8192, abs(dy) <= 8192 else { throw InputFailure.invalidPacket }
                try wheel(dx, dy)
            } else { try pointer(button: buttons.last ?? 0, down: nil) }
        default: throw InputFailure.invalidPacket
        }
    }
}

func run() throws {
    let input = Input()
    defer { try? input.release() }
    let decoder = JSONDecoder()
    while let line = readLine() {
        try autoreleasepool {
            guard line.utf8.count <= 32768 else { throw InputFailure.invalidPacket }
            let packet = try decoder.decode(Packet.self, from: Data(line.utf8))
            let start = packet.receipt == nil ? nil : DispatchTime.now().uptimeNanoseconds
            do {
                try input.accept(packet)
                if let id = packet.receipt { report("posted", id, since: start) }
            }
            catch InputFailure.focus {
                input.anchor = nil
                input.lastClick = nil
                try input.release()
                report("focus-blocked", packet.receipt)
            }
        }
    }
    try input.release()
}

do { try run() }
catch {
    fputs("Input unavailable. Check Accessibility permission and reconnect.\n", stderr)
    exit(1)
}
