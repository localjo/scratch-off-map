import Foundation
import StoreKit

/// Reads what the app saved in the shared app group.
enum SharedStore {
  /// The widget's bundle identifier is "<app>.widget" and the group is "group.<app>".
  static var groupID: String {
    let parts = (Bundle.main.bundleIdentifier ?? "").split(separator: ".")
    return "group." + parts.dropLast().joined(separator: ".")
  }

  static var defaults: UserDefaults? {
    UserDefaults(suiteName: groupID)
  }

  /// Country code -> timestamp. Positive means visited. See ScratchMapNativeModule.swift.
  static func visited() -> Set<String> {
    let records = defaults?.dictionary(forKey: "visited") as? [String: Double] ?? [:]
    return Set(records.filter { $0.value > 0 }.keys)
  }

  /// Seconds since 1970. The widget is unlocked until this time: the end of the
  /// free trial, or the far future once the one-time purchase is made.
  static func unlockedUntil() async -> Double {
    let saved = max(defaults?.double(forKey: "entitledUntil") ?? 0, defaults?.double(forKey: "debugUntil") ?? 0)
    if saved > Date().timeIntervalSince1970 {
      return saved
    }
    // The purchase may have been made on another device and the app not opened here yet.
    let unlockID = String(groupID.dropFirst("group.".count)) + ".unlock"
    for await result in StoreKit.Transaction.currentEntitlements {
      if case .verified(let transaction) = result,
         transaction.revocationDate == nil,
         transaction.productID == unlockID {
        return Date.distantFuture.timeIntervalSince1970
      }
    }
    return saved
  }
}
