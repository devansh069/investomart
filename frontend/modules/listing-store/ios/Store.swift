import Foundation
import StoreKit

enum ListingStore {
  enum StoreError: Error { case invalidProduct, unverified }

  static func monthly(_ product: Product) -> Bool {
    guard let period = product.subscription?.subscriptionPeriod else { return false }
    return product.type == .autoRenewable && period.unit == .month && period.value == 1
  }

  static func prices(_ ids: [String]) async throws -> [String: String] {
    let products = try await Product.products(for: ids)
    return Dictionary(uniqueKeysWithValues: products.filter(monthly).map { ($0.id, $0.displayPrice) })
  }

  @MainActor
  static func buy(_ id: String, _ account: String) async throws -> String {
    guard let token = UUID(uuidString: account),
          let product = try await Product.products(for: [id]).first,
          monthly(product) else { throw StoreError.invalidProduct }
    switch try await product.purchase(options: [.appAccountToken(token)]) {
    case .success(.verified(let transaction)):
      guard transaction.appAccountToken == token else { throw StoreError.unverified }
      return String(transaction.id)
    case .success(.unverified): throw StoreError.unverified
    case .userCancelled: return "cancelled"
    case .pending: return "pending"
    @unknown default: throw StoreError.unverified
    }
  }

  static func unfinished(_ account: String) async -> [String] {
    var ids: [String] = []
    for await case .verified(let item) in Transaction.unfinished {
      if item.appAccountToken == UUID(uuidString: account) && item.productID.hasPrefix("com.investormart.app.premium") {
        ids.append(String(item.id))
      }
    }
    return ids
  }

  static func finish(_ id: String) async {
    for await case .verified(let item) in Transaction.unfinished where String(item.id) == id {
      await item.finish()
    }
  }
}
