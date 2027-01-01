import ExpoModulesCore
import StoreKit

public final class ListingStoreModule: Module {
  private var listener: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("ListingStore")
    Events("purchaseUpdated")
    OnCreate {
      self.listener = Task { [weak self] in
        for await case .verified(let item) in Transaction.updates {
          self?.sendEvent("purchaseUpdated", ["account": item.appAccountToken?.uuidString.lowercased() ?? ""])
        }
      }
    }
    OnDestroy { self.listener?.cancel() }
    AsyncFunction("prices") { (ids: [String]) async throws -> [String: String] in
      try await ListingStore.prices(ids)
    }
    AsyncFunction("buy") { (id: String, account: String) async throws -> String in
      try await ListingStore.buy(id, account)
    }
    AsyncFunction("unfinished") { (account: String) async -> [String] in
      await ListingStore.unfinished(account)
    }
    AsyncFunction("finish") { (id: String) async in
      await ListingStore.finish(id)
    }
  }
}
