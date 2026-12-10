import ExpoModulesCore
import StoreKit
import WidgetKit

private let visitedKey = "visited"
// Written for the widget. Times are seconds since 1970.
private let entitledUntilKey = "entitledUntil"
private let ownedKey = "unlockOwned"
private let trialEndsKey = "trialEndsAt"
private let debugUntilKey = "debugUntil"

/// Storage, iCloud sync and purchases for Scratch Off Map.
///
/// The widget is paid for once. There are two in-app purchases, both non-consumable:
///   <bundle id>.trial   free, named "3-Day Trial". Buying it starts the trial.
///   <bundle id>.unlock  paid. Unlocks the widget for good.
/// This is the trial model that App Store Review Guideline 3.1.1 describes.
///
/// The visited list is a dictionary of country code -> timestamp (seconds).
/// A positive timestamp means "visited", a negative one means "switched off".
/// Keeping the time of each change lets two devices merge their lists
/// without one overwriting the other.
public final class ScratchMapNativeModule: Module {
  private var updatesTask: Task<Void, Never>?
  private var cloudObserver: NSObjectProtocol?

  /// Shared with the widget. "group." + bundle identifier, see app.config.js.
  private var defaults: UserDefaults {
    let group = "group." + (Bundle.main.bundleIdentifier ?? "")
    return UserDefaults(suiteName: group) ?? .standard
  }

  private var cloud: NSUbiquitousKeyValueStore {
    NSUbiquitousKeyValueStore.default
  }

  public func definition() -> ModuleDefinition {
    Name("ScratchMapNative")

    Events("onVisitedChange", "onEntitlementChange")

    OnCreate {
      self.mergeWithCloud(notify: false)
      self.cloudObserver = NotificationCenter.default.addObserver(
        forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification,
        object: NSUbiquitousKeyValueStore.default,
        queue: .main
      ) { [weak self] _ in
        self?.mergeWithCloud(notify: true)
      }
      NSUbiquitousKeyValueStore.default.synchronize()

      // Renewals, refunds and purchases made outside the app arrive here.
      self.updatesTask = Task { [weak self] in
        for await update in StoreKit.Transaction.updates {
          if case .verified(let transaction) = update {
            await transaction.finish()
          }
          await self?.refreshEntitlement()
        }
      }
    }

    OnDestroy {
      self.updatesTask?.cancel()
      if let observer = self.cloudObserver {
        NotificationCenter.default.removeObserver(observer)
      }
    }

    Function("getVisited") { () -> [String] in
      return self.visitedCodes(self.localRecords())
    }

    Function("setVisited") { (code: String, visited: Bool) in
      var records = self.localRecords()
      let now = Date().timeIntervalSince1970
      records[code] = visited ? now : -now
      self.defaults.set(records, forKey: visitedKey)
      self.cloud.set(records, forKey: visitedKey)
      WidgetCenter.shared.reloadAllTimelines()
    }

    /// JSON: { "entitledUntil": ms, "owned": bool, "trialEndsAt": ms, "trialDays": n, "unlockId": "", "trialId": "" }
    Function("getStatus") { () -> String in
      return self.statusJSON()
    }

    AsyncFunction("refreshStatus") { () async -> String in
      await self.refreshEntitlement()
      return self.statusJSON()
    }

    /// Returns a JSON array describing the products.
    AsyncFunction("getProducts") { (ids: [String]) async throws -> String in
      let products = try await StoreKit.Product.products(for: ids)
      let list: [[String: Any]] = products.map { product in
        [
          "id": product.id,
          "displayName": product.displayName,
          "displayPrice": product.displayPrice
        ]
      }
      let data = try JSONSerialization.data(withJSONObject: list)
      return String(data: data, encoding: .utf8) ?? "[]"
    }

    /// Returns "purchased", "cancelled" or "pending".
    AsyncFunction("purchase") { (id: String) async throws -> String in
      guard let product = try await StoreKit.Product.products(for: [id]).first else {
        throw Exception(name: "ERR_PRODUCT_NOT_FOUND", description: "The product \(id) is not available.")
      }
      let result = try await product.purchase()
      switch result {
      case .success(let verification):
        guard case .verified(let transaction) = verification else {
          throw Exception(name: "ERR_UNVERIFIED", description: "The purchase could not be verified.")
        }
        await transaction.finish()
        await self.refreshEntitlement()
        return "purchased"
      case .userCancelled:
        return "cancelled"
      case .pending:
        return "pending"
      @unknown default:
        return "pending"
      }
    }

    AsyncFunction("restore") { () async throws -> String in
      try await AppStore.sync()
      await self.refreshEntitlement()
      return self.statusJSON()
    }

    /// Test builds only: unlock the widget without a purchase. Does nothing in App Store builds.
    Function("debugUnlock") { (hours: Double) in
      guard self.testUnlockAllowed else {
        return
      }
      let until = hours > 0 ? Date().timeIntervalSince1970 + hours * 3600 : 0
      self.defaults.set(until, forKey: debugUntilKey)
      WidgetCenter.shared.reloadAllTimelines()
      self.sendEvent("onEntitlementChange", ["status": self.statusJSON()])
    }
  }

  /// True in debug builds and in builds made with EXPO_PUBLIC_TEST_UNLOCK=1 (see app.config.js).
  private var testUnlockAllowed: Bool {
    #if DEBUG
    return true
    #else
    return (Bundle.main.object(forInfoDictionaryKey: "ScratchMapTestUnlock") as? Bool) ?? false
    #endif
  }

  // MARK: - Visited list

  private func localRecords() -> [String: Double] {
    return defaults.dictionary(forKey: visitedKey) as? [String: Double] ?? [:]
  }

  private func visitedCodes(_ records: [String: Double]) -> [String] {
    return records.filter { $0.value > 0 }.map { $0.key }.sorted()
  }

  /// Merges the list on this device with the one in iCloud. For each country the most recent change wins.
  private func mergeWithCloud(notify: Bool) {
    let local = localRecords()
    let remote = cloud.dictionary(forKey: visitedKey) as? [String: Double] ?? [:]
    var merged = local
    for (code, stamp) in remote where abs(stamp) > abs(merged[code] ?? 0) {
      merged[code] = stamp
    }
    if merged != local {
      defaults.set(merged, forKey: visitedKey)
      WidgetCenter.shared.reloadAllTimelines()
      if notify {
        sendEvent("onVisitedChange", ["visited": visitedCodes(merged)])
      }
    }
    if merged != remote {
      cloud.set(merged, forKey: visitedKey)
    }
  }

  // MARK: - Purchases

  private var bundleID: String {
    Bundle.main.bundleIdentifier ?? ""
  }

  private var unlockID: String { bundleID + ".unlock" }
  private var trialID: String { bundleID + ".trial" }

  /// Set in config.json. Must match the name of the free trial purchase ("3-Day Trial").
  private var trialDays: Double {
    (Bundle.main.object(forInfoDictionaryKey: "ScratchMapTrialDays") as? NSNumber)?.doubleValue ?? 3
  }

  private func statusJSON() -> String {
    let until = max(defaults.double(forKey: entitledUntilKey), defaults.double(forKey: debugUntilKey))
    let status: [String: Any] = [
      "entitledUntil": until * 1000,
      "owned": defaults.bool(forKey: ownedKey),
      "trialEndsAt": defaults.double(forKey: trialEndsKey) * 1000,
      "trialDays": trialDays,
      "unlockId": unlockID,
      "trialId": trialID
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: status) else {
      return "{}"
    }
    return String(data: data, encoding: .utf8) ?? "{}"
  }

  /// Reads the purchases from StoreKit and saves the result for the widget.
  private func refreshEntitlement() async {
    var owned = false
    var trialEnds: Double = 0
    for await result in StoreKit.Transaction.currentEntitlements {
      guard case .verified(let transaction) = result, transaction.revocationDate == nil else {
        continue
      }
      if transaction.productID == unlockID {
        owned = true
      } else if transaction.productID == trialID {
        // The trial runs from the first time it was "bought", also after a reinstall.
        let start = transaction.originalPurchaseDate.timeIntervalSince1970
        trialEnds = max(trialEnds, start + trialDays * 86_400)
      }
    }
    let until = owned ? Date.distantFuture.timeIntervalSince1970 : trialEnds

    let changed = defaults.double(forKey: entitledUntilKey) != until
      || defaults.bool(forKey: ownedKey) != owned
      || defaults.double(forKey: trialEndsKey) != trialEnds
    if changed {
      defaults.set(until, forKey: entitledUntilKey)
      defaults.set(owned, forKey: ownedKey)
      defaults.set(trialEnds, forKey: trialEndsKey)
      WidgetCenter.shared.reloadAllTimelines()
      sendEvent("onEntitlementChange", ["status": statusJSON()])
    }
  }
}
