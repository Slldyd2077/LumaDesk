import Foundation
import Darwin

enum HandoffError: Error { case invalid, failed }
enum BundleSwap {
    static func directory(_ url: URL) -> Bool {
        let kind = try? FileManager.default.attributesOfItem(atPath: url.path)[.type] as? FileAttributeType
        return kind == .typeDirectory && url.resolvingSymlinksInPath().standardizedFileURL.path == url.standardizedFileURL.path
    }

    // On supported volumes both directories change names in one operation.
    // The old application remains recoverable even after a power loss.
    static func exchange(_ target: URL, _ alternate: URL, verify: () -> Bool) throws -> Bool {
        guard directory(target), directory(alternate), target.path != alternate.path else { throw HandoffError.invalid }
        func swap() throws {
            guard renamex_np(target.path, alternate.path, UInt32(RENAME_SWAP)) == 0 else { throw HandoffError.failed }
        }
        try swap()
        if verify() { return true }
        try swap()
        return false
    }
}
