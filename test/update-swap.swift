import Foundation

@main
struct UpdateSwapCheck {
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent("luma-swap-" + UUID().uuidString)
        let target = root.appendingPathComponent("Example.app")
        let backup = root.appendingPathComponent("Previous.app")
        let alias = root.appendingPathComponent("alias")
        defer { try? fm.removeItem(at: root) }
        for (dir, name) in [(target,"before"),(backup,"after")] {
            try fm.createDirectory(at: dir, withIntermediateDirectories: true)
            try name.write(to: dir.appendingPathComponent("marker"), atomically: true, encoding: .utf8)
        }
        func value(_ dir: URL) -> String { (try? String(contentsOf: dir.appendingPathComponent("marker"), encoding: .utf8)) ?? "" }
        let ok = try BundleSwap.exchange(target,backup) { value(target) == "after" }
        guard ok, value(backup) == "before" else { throw HandoffError.failed }
        let bad = try BundleSwap.exchange(target,backup) { false }
        guard !bad, value(target) == "after", value(backup) == "before" else { throw HandoffError.failed }
        let restored = try BundleSwap.exchange(target,backup) { value(target) == "before" }
        guard restored, value(backup) == "after" else { throw HandoffError.failed }
        try fm.createSymbolicLink(at: alias, withDestinationURL: backup)
        do { _ = try BundleSwap.exchange(target,alias) { true }; throw HandoffError.failed }
        catch HandoffError.invalid {}
        print("Atomic install, failed verification recovery, rollback and link rejection on disposable directories passed")
    }
}
