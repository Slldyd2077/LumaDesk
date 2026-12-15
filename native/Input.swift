import CoreGraphics
import Foundation

struct Packet: Decodable {
    let type: String
    let x, y: Int?
    let dx, dy: Double?
    let button, clicks, code: Int?
    let down: Bool?
    let text: String?
}

enum InputFailure: Error { case invalidPacket, eventCreation, permission }

let dryRun = CommandLine.arguments.dropFirst() == ["--dry-run"]
guard dryRun || CommandLine.arguments.dropFirst() == ["--session"] else { exit(64) }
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

final class Input {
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

    func text(_ string: String) throws {
        // Keep each Unicode scalar intact across the Quartz event size limit.
        var chunk: [UInt16] = []
        func flush() throws {
            if chunk.isEmpty { return }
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
        case "release": try release()
        case "key":
            guard let code = p.code, (0...126).contains(code), let down = p.down else { throw InputFailure.invalidPacket }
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
                if down { clicks[button] = count }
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
            try input.accept(decoder.decode(Packet.self, from: Data(line.utf8)))
        }
    }
    try input.release()
}

do { try run() }
catch {
    fputs("Input unavailable. Check Accessibility permission and reconnect.\n", stderr)
    exit(1)
}
