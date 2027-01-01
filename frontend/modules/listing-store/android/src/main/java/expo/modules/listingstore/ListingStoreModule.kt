package expo.modules.listingstore

import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

class ListingStoreModule : Module(), PurchasesUpdatedListener {
  private val lock = Any()
  private var client: BillingClient? = null
  private var connecting = false
  private val waiting = mutableListOf<(BillingClient?) -> Unit>()
  private var activeBuy: ActiveBuy? = null

  private data class ActiveBuy(
    val productId: String,
    val account: String,
    val promise: Promise
  )

  override fun definition() = ModuleDefinition {
    Name("ListingStore")
    Events("purchaseUpdated")

    OnDestroy {
      synchronized(lock) {
        activeBuy?.promise?.reject("DESTROYED", "Store closed before purchase completed.", null)
        activeBuy = null
        waiting.clear()
        connecting = false
        client?.endConnection()
        client = null
      }
    }

    AsyncFunction("prices") { ids: List<String>, promise: Promise ->
      if (ids.isEmpty()) {
        promise.resolve(emptyMap<String, String>())
        return@AsyncFunction
      }
      withClient(promise) { billing ->
        queryProducts(billing, ids) { result, details ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            promise.reject("BILLING_ERROR", result.debugMessage.ifEmpty { "Unable to load plans from Google Play." }, null)
            return@queryProducts
          }
          val out = mutableMapOf<String, String>()
          for (product in details) {
            val phase = monthlyOffer(product)?.second ?: continue
            out[product.productId] = phase.formattedPrice
          }
          promise.resolve(out)
        }
      }
    }

    AsyncFunction("buy") { id: String, account: String, promise: Promise ->
      val normalized = normalizeAccount(account)
      if (normalized == null) {
        promise.reject("INVALID_ACCOUNT", "Invalid listing account token.", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("NO_ACTIVITY", "App is not active.", null)
        return@AsyncFunction
      }
      synchronized(lock) {
        if (activeBuy != null) {
          promise.reject("PURCHASE_IN_PROGRESS", "Another purchase is already in progress.", null)
          return@AsyncFunction
        }
      }
      withClient(promise) { billing ->
        queryProducts(billing, listOf(id)) { result, details ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            promise.reject("BILLING_ERROR", result.debugMessage.ifEmpty { "Unable to reach Google Play." }, null)
            return@queryProducts
          }
          val product = details.firstOrNull { it.productId == id }
          val offer = product?.let { monthlyOffer(it) }
          if (product == null || offer == null) {
            promise.reject("INVALID_PRODUCT", "Subscription plan is not configured on Google Play.", null)
            return@queryProducts
          }

          val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(
              listOf(
                BillingFlowParams.ProductDetailsParams.newBuilder()
                  .setProductDetails(product)
                  .setOfferToken(offer.first)
                  .build()
              )
            )
            .setObfuscatedAccountId(normalized)
            .build()

          synchronized(lock) {
            if (activeBuy != null) {
              promise.reject("PURCHASE_IN_PROGRESS", "Another purchase is already in progress.", null)
              return@queryProducts
            }
            activeBuy = ActiveBuy(id, normalized, promise)
          }

          activity.runOnUiThread {
            val launch = billing.launchBillingFlow(activity, params)
            if (launch.responseCode != BillingClient.BillingResponseCode.OK) {
              val pending = synchronized(lock) {
                val cur = activeBuy
                activeBuy = null
                cur
              }
              if (launch.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) {
                pending?.promise?.resolve("cancelled")
              } else {
                pending?.promise?.reject("LAUNCH_FAILED", launch.debugMessage.ifEmpty { "Could not open Google Play checkout." }, null)
              }
            }
          }
        }
      }
    }

    AsyncFunction("unfinished") { account: String, promise: Promise ->
      queryOwnedTokens(account, onlyUnacknowledged = true, promise = promise)
    }

    AsyncFunction("restore") { account: String, promise: Promise ->
      queryOwnedTokens(account, onlyUnacknowledged = false, promise = promise)
    }

    AsyncFunction("finish") { token: String, promise: Promise ->
      withClient(promise) { billing ->
        val params = QueryPurchasesParams.newBuilder()
          .setProductType(BillingClient.ProductType.SUBS)
          .build()
        billing.queryPurchasesAsync(params) { result, purchases ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            promise.resolve(null)
            return@queryPurchasesAsync
          }
          val match = purchases.firstOrNull { it.purchaseToken == token }
          if (match == null || match.isAcknowledged || match.purchaseState != Purchase.PurchaseState.PURCHASED) {
            promise.resolve(null)
            return@queryPurchasesAsync
          }
          val ack = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build()
          billing.acknowledgePurchase(ack) { ackResult ->
            if (ackResult.responseCode == BillingClient.BillingResponseCode.OK) {
              promise.resolve(null)
            } else {
              promise.reject("ACK_FAILED", ackResult.debugMessage.ifEmpty { "Could not acknowledge purchase." }, null)
            }
          }
        }
      }
    }
  }

  override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
    val current = synchronized(lock) {
      val buy = activeBuy
      activeBuy = null
      buy
    }

    if (result.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) {
      current?.promise?.resolve("cancelled")
      return
    }

    if (result.responseCode != BillingClient.BillingResponseCode.OK) {
      current?.promise?.reject("BILLING_ERROR", result.debugMessage.ifEmpty { "Purchase failed." }, null)
      return
    }

    val list = purchases.orEmpty()
    if (current != null) {
      val match = list.firstOrNull { it.products.contains(current.productId) }
      if (match == null) {
        current.promise.reject("UNVERIFIED", "Purchase record was not returned by Google Play.", null)
        return
      }
      if (match.purchaseState == Purchase.PurchaseState.PENDING) {
        current.promise.resolve("pending")
        return
      }
      if (match.purchaseState != Purchase.PurchaseState.PURCHASED) {
        current.promise.reject("UNVERIFIED", "Purchase was not completed.", null)
        return
      }
      val acct = match.accountIdentifiers?.obfuscatedAccountId?.lowercase()
      if (!acct.isNullOrEmpty() && acct != current.account) {
        current.promise.reject("UNVERIFIED", "Purchase account mismatch.", null)
        return
      }
      current.promise.resolve(match.purchaseToken)
      return
    }

    for (purchase in list) {
      if (purchase.purchaseState == Purchase.PurchaseState.PURCHASED &&
        purchase.products.any { it.startsWith("com.investormart.premium") }
      ) {
        val acct = purchase.accountIdentifiers?.obfuscatedAccountId?.lowercase() ?: ""
        sendEvent("purchaseUpdated", mapOf("account" to acct))
      }
    }
  }

  private fun queryOwnedTokens(account: String, onlyUnacknowledged: Boolean, promise: Promise) {
    val normalized = normalizeAccount(account)
    if (normalized == null) {
      promise.resolve(emptyList<String>())
      return
    }
    val billing = synchronized(lock) { client }
    if (billing != null && billing.isReady) {
      fetchOwnedTokens(billing, normalized, onlyUnacknowledged, promise)
      return
    }
    connect { connected ->
      if (connected == null) {
        promise.resolve(emptyList<String>())
      } else {
        fetchOwnedTokens(connected, normalized, onlyUnacknowledged, promise)
      }
    }
  }

  private fun fetchOwnedTokens(
    billing: BillingClient,
    normalizedAccount: String,
    onlyUnacknowledged: Boolean,
    promise: Promise
  ) {
    val params = QueryPurchasesParams.newBuilder()
      .setProductType(BillingClient.ProductType.SUBS)
      .build()
    billing.queryPurchasesAsync(params) { result, purchases ->
      if (result.responseCode != BillingClient.BillingResponseCode.OK) {
        promise.resolve(emptyList<String>())
        return@queryPurchasesAsync
      }
      val tokens = purchases.filter { purchase ->
        purchase.purchaseState == Purchase.PurchaseState.PURCHASED &&
          (!onlyUnacknowledged || !purchase.isAcknowledged) &&
          purchase.products.any { it.startsWith("com.investormart.premium") } &&
          (purchase.accountIdentifiers?.obfuscatedAccountId?.lowercase() ?: "") == normalizedAccount
      }.map { it.purchaseToken }
      promise.resolve(tokens)
    }
  }

  private fun queryProducts(
    billing: BillingClient,
    ids: List<String>,
    callback: (BillingResult, List<ProductDetails>) -> Unit
  ) {
    val products = ids.map { id ->
      QueryProductDetailsParams.Product.newBuilder()
        .setProductId(id)
        .setProductType(BillingClient.ProductType.SUBS)
        .build()
    }
    val params = QueryProductDetailsParams.newBuilder()
      .setProductList(products)
      .build()
    billing.queryProductDetailsAsync(params) { result, list ->
      callback(result, list)
    }
  }

  private fun monthlyOffer(product: ProductDetails): Pair<String, ProductDetails.PricingPhase>? {
    val offers = product.subscriptionOfferDetails ?: return null
    val candidates = offers.sortedBy { if (it.offerId == null) 0 else 1 }
    for (offer in candidates) {
      val phase = offer.pricingPhases.pricingPhaseList.firstOrNull {
        it.billingPeriod == "P1M" && it.recurrenceMode == ProductDetails.RecurrenceMode.INFINITE_RECURRING
      } ?: continue
      return offer.offerToken to phase
    }
    return null
  }

  private fun normalizeAccount(account: String): String? =
    try {
      UUID.fromString(account.trim()).toString().lowercase()
    } catch (_: IllegalArgumentException) {
      null
    }

  private fun withClient(promise: Promise, action: (BillingClient) -> Unit) {
    connect { billing ->
      if (billing == null) {
        promise.reject("BILLING_UNAVAILABLE", "Google Play Billing is unavailable on this device.", null)
      } else {
        action(billing)
      }
    }
  }

  private fun connect(onDone: (BillingClient?) -> Unit) {
    val context = appContext.reactContext
    if (context == null) {
      onDone(null)
      return
    }
    val toStart: BillingClient?
    synchronized(lock) {
      val existing = client
      if (existing != null && existing.isReady) {
        onDone(existing)
        return
      }
      waiting.add(onDone)
      if (connecting) {
        return
      }
      connecting = true
      toStart = existing ?: BillingClient.newBuilder(context)
        .setListener(this)
        .enablePendingPurchases(
          PendingPurchasesParams.newBuilder()
            .enableOneTimeProducts()
            .enablePrepaidPlans()
            .build()
        )
        .build().also { client = it }
    }

    toStart?.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        val ready = result.responseCode == BillingClient.BillingResponseCode.OK
        val callbacks = synchronized(lock) {
          connecting = false
          waiting.toList().also { waiting.clear() }
        }
        val arg = if (ready) toStart else null
        callbacks.forEach { it(arg) }
      }

      override fun onBillingServiceDisconnected() {
        synchronized(lock) {
          connecting = false
        }
      }
    })
  }
}
