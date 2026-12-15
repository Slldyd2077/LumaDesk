import Foundation
import Security

// Dedicated LumaDesk grant items, scoped to this user's login keychain.
// A batch avoids launching a helper per saved device. The protocol accepts
// only grant digests under this fixed service. It never enumerates credentials.
private let service = "io.github.slldyd2077.lumadesk.grant.v2"
private func handle(_ line: String) -> String {
    let f = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
    guard f.count == 3, f[1].range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else { return "error" }
    let item: [String:Any] = [
        kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:service,
        kSecAttrAccount as String:f[1], kSecAttrSynchronizable as String:false
    ]
    switch f[0] {
    case "get":
        var query = item
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return "absent" }
        guard status == errSecSuccess, let bytes = result as? Data, bytes.count <= 1200 else { return "error" }
        return "item:" + bytes.base64EncodedString()
    case "put":
        guard let value = Data(base64Encoded:f[2]), value.count > 0, value.count <= 1200 else { return "error" }
        var insert = item
        insert[kSecValueData as String] = value
        insert[kSecAttrLabel as String] = "LumaDesk · Device access"
        let status = SecItemAdd(insert as CFDictionary, nil)
        if status == errSecDuplicateItem {
            let fields = [kSecValueData as String:value]
            return SecItemUpdate(item as CFDictionary, fields as CFDictionary) == errSecSuccess ? "ok" : "error"
        }
        return status == errSecSuccess ? "ok" : "error"
    case "erase":
        let status = SecItemDelete(item as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound ? "ok" : "error"
    default: return "error"
    }
}
while let line = readLine() {
    guard line.utf8.count < 2048 else { exit(2) }
    print(handle(line))
}
