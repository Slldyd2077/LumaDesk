import Foundation
import AppKit

// A per-user handoff called only after the local install dialog. No
// administrator privileges, custom destination, login item or auto-launch.
@main
struct ReleaseHandoff {
    static let fm = FileManager.default
    static let identifier = "io.github.slldyd2077.lumadesk"
    static func valid(_ target: URL, version: String, code: String? = nil) -> Bool {
        let plist = target.appendingPathComponent("Contents/Info.plist")
        guard BundleSwap.directory(target), let data = try? Data(contentsOf: plist),
              let info = try? PropertyListSerialization.propertyList(from: data, options: [], format: nil) as? [String: Any],
              info["CFBundleIdentifier"] as? String == identifier,
              info["CFBundleShortVersionString"] as? String == version else { return false }
        func inspect(_ args: [String]) -> String? {
            let task = Process()
            task.executableURL = URL(fileURLWithPath: "/usr/bin/codesign")
            task.arguments = args + [target.path]
            let pipe = Pipe()
            task.standardError = pipe
            task.standardOutput = FileHandle.nullDevice
            do { try task.run() } catch { return nil }
            let output = pipe.fileHandleForReading.readDataToEndOfFile()
            task.waitUntilExit()
            return task.terminationStatus == 0 ? String(data: output, encoding: .utf8) : nil
        }
        guard inspect(["--verify", "--deep", "--strict"]) != nil else { return false }
        if let code = code {
            return inspect(["-dv", "--verbose=4"])?.components(separatedBy: "\n").contains("CDHash=" + code) == true
        }
        return true
    }
    static func run() throws {
        let args = CommandLine.arguments
        func matches(_ value: String, _ regex: String) -> Bool {
            return value.range(of: regex, options: .regularExpression).map { value[$0] == value } == true
        }
        guard args.count == 7, ["install","rollback"].contains(args[1]), matches(args[2], "[0-9a-f]{32}"),
              args[3...4].allSatisfy({ matches($0, "[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}") }),
              matches(args[5], "[0-9a-f]{40,64}"), let parentPID = Int32(args[6]), parentPID == getppid(),
              parentPID > 1, getuid() != 0 else { throw HandoffError.invalid }
        let install = args[1] == "install"
        let home = fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications", isDirectory: true)
        let dir = home.appendingPathComponent(".lumadesk-update-" + args[2], isDirectory: true)
        let target = home.appendingPathComponent("LumaDesk.app", isDirectory: true)
        let backup = dir.appendingPathComponent("Previous.app", isDirectory: true)
        let candidate = install ? dir.appendingPathComponent("review/LumaDesk-darwin-arm64/LumaDesk.app") : backup
        let result = dir.appendingPathComponent(install ? "outcome" : "rollback-status")
        guard BundleSwap.directory(dir),
              URL(fileURLWithPath: args[0]).deletingLastPathComponent().standardizedFileURL.path == dir.path,
              let original = NSRunningApplication(processIdentifier: parentPID),
              original.bundleIdentifier == identifier, original.bundleURL?.standardizedFileURL.path == target.path,
              valid(target, version: args[3]), valid(candidate, version: args[4], code: args[5]) else {
            throw HandoffError.invalid
        }
        if install {
            guard !fm.fileExists(atPath: backup.path),
                  getxattr(candidate.path, "com.apple.quarantine", nil, 0, 0, XATTR_NOFOLLOW) > 0 else {
                throw HandoffError.invalid
            }
        }
        FileHandle.standardOutput.write(Data("ready\n".utf8))
        guard readLine() == "apply" else { throw HandoffError.invalid }
        FileHandle.standardOutput.write(Data("accepted\n".utf8))
        let until = ProcessInfo.processInfo.systemUptime + 60
        while kill(parentPID, 0) == 0 && ProcessInfo.processInfo.systemUptime < until {
            Thread.sleep(forTimeInterval: 0.12)
        }
        guard kill(parentPID, 0) != 0,
              NSRunningApplication.runningApplications(withBundleIdentifier: identifier).isEmpty,
              valid(target, version: args[3]), valid(candidate, version: args[4], code: args[5]) else {
            throw HandoffError.invalid
        }
        try "pending".write(to: result, atomically: true, encoding: .utf8)
        if install { try fm.moveItem(at: candidate, to: backup) }
        let ok = try BundleSwap.exchange(target, backup) {
            valid(target, version: args[4], code: args[5]) && valid(backup, version: args[3])
        }
        let state = ok ? (install ? "installed" : "restored") : "recovered"
        try state.write(to: result, atomically: true, encoding: .utf8)
        if !ok { throw HandoffError.failed }
    }
    static func main() {
        do { try run() } catch { exit(1) }
    }
}
