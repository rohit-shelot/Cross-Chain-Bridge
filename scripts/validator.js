// ============================================================
// validator.js
// Off-chain bridge validator / relayer service.
//
// Listens for events on both chains and relays cross-chain calls:
//   Source  TokensLocked  →  DestinationBridge.mintWrapped()
//   Dest    TokensBurned  →  SourceBridge.unlock()
//
// Usage: node scripts/validator.js
// ============================================================

require("dotenv").config();
const { ethers } = require("ethers");

const SourceBridgeABI      = require("../abis/SourceBridge.json").abi;
const DestinationBridgeABI = require("../abis/DestinationBridge.json").abi;

// ── Config ────────────────────────────────────────────────────────────────────
const SOURCE_RPC_URL      = process.env.SOURCE_RPC_URL;
const DESTINATION_RPC_URL = process.env.DESTINATION_RPC_URL;
const VALIDATOR_KEY       = process.env.VALIDATOR_PRIVATE_KEY || process.env.PRIVATE_KEY;
const SOURCE_BRIDGE_ADDR  = process.env.SOURCE_BRIDGE_ADDRESS;
const DEST_BRIDGE_ADDR    = process.env.DESTINATION_BRIDGE_ADDRESS;
const CONFIRMATIONS       = parseInt(process.env.CONFIRMATIONS || "2", 10);
const POLL_INTERVAL_MS    = parseInt(process.env.POLL_INTERVAL_MS || "5000", 10);

// ── Retry helper ─────────────────────────────────────────────────────────────
async function withRetry(fn, retries = 3, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === retries) throw err;
      console.warn(`   ⚠️  Attempt ${attempt} failed. Retrying in ${delayMs}ms…`);
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
}

// ── Logger ────────────────────────────────────────────────────────────────────
function log(tag, msg) {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [${tag}] ${msg}`);
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  🛡️   Cross-Chain Bridge Validator  (v1.0.0)     ");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  for (const key of ["SOURCE_RPC_URL", "DESTINATION_RPC_URL", "SOURCE_BRIDGE_ADDRESS", "DESTINATION_BRIDGE_ADDRESS"]) {
    if (!process.env[key]) throw new Error(`Missing env var: ${key}`);
  }

  // Providers — use WebSocket if available, fallback to HTTP polling
  const sourceProvider      = new ethers.JsonRpcProvider(SOURCE_RPC_URL);
  const destinationProvider = new ethers.JsonRpcProvider(DESTINATION_RPC_URL);
  const sourceSigner        = new ethers.Wallet(VALIDATOR_KEY, sourceProvider);
  const destinationSigner   = new ethers.Wallet(VALIDATOR_KEY, destinationProvider);

  const sourceBridge      = new ethers.Contract(SOURCE_BRIDGE_ADDR,  SourceBridgeABI,      destinationSigner);
  const destBridge        = new ethers.Contract(DEST_BRIDGE_ADDR,    DestinationBridgeABI, destinationSigner);

  // Read-only contracts for event subscription
  const sourceBridgeReader = new ethers.Contract(SOURCE_BRIDGE_ADDR, SourceBridgeABI,      sourceProvider);
  const destBridgeReader   = new ethers.Contract(DEST_BRIDGE_ADDR,   DestinationBridgeABI, destinationProvider);

  log("INIT", `Source bridge      : ${SOURCE_BRIDGE_ADDR}`);
  log("INIT", `Destination bridge : ${DEST_BRIDGE_ADDR}`);
  log("INIT", `Validator address  : ${sourceSigner.address}`);
  log("INIT", `Confirmations req  : ${CONFIRMATIONS}`);
  log("INIT", `Poll interval      : ${POLL_INTERVAL_MS}ms\n`);

  // ── Handler: TokensLocked → mintWrapped ──────────────────────────────────
  sourceBridgeReader.on("TokensLocked", async (sender, amount, destChainId, nonce, timestamp, event) => {
    log("LOCK", `Detected TokensLocked event`);
    log("LOCK", `  Sender  : ${sender}`);
    log("LOCK", `  Amount  : ${ethers.formatEther(amount)} HBT`);
    log("LOCK", `  DestChain: ${destChainId.toString()}`);
    log("LOCK", `  Nonce   : ${nonce.toString()}`);
    log("LOCK", `  TxHash  : ${event.log.transactionHash}`);

    // Wait for block confirmations
    log("LOCK", `  ⏳ Waiting for ${CONFIRMATIONS} block confirmations…`);
    const receipt = await event.log.getTransactionReceipt();
    let currentBlock = await sourceProvider.getBlockNumber();
    while (currentBlock - receipt.blockNumber < CONFIRMATIONS) {
      await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
      currentBlock = await sourceProvider.getBlockNumber();
    }
    log("LOCK", `  ✅ Confirmed (block ${receipt.blockNumber})`);

    // Check if already processed
    const alreadyDone = await destBridgeReader.isNonceProcessed(nonce);
    if (alreadyDone) {
      log("LOCK", `  ⚠️  Nonce ${nonce} already processed — skipping`);
      return;
    }

    // Relay: mintWrapped on destination
    log("LOCK", `  📡 Relaying to DestinationBridge.mintWrapped(${sender}, ${ethers.formatEther(amount)}, ${nonce})…`);
    try {
      await withRetry(async () => {
        const tx = await destBridge.connect(destinationSigner).mintWrapped(sender, amount, nonce);
        const r  = await tx.wait();
        log("LOCK", `  ✅ mintWrapped confirmed (tx: ${r.hash})\n`);
      });
    } catch (err) {
      log("LOCK", `  ❌ mintWrapped failed: ${err.message}\n`);
    }
  });

  // ── Handler: TokensBurned → unlock ───────────────────────────────────────
  destBridgeReader.on("TokensBurned", async (sender, amount, sourceChainId, nonce, timestamp, event) => {
    log("BURN", `Detected TokensBurned event`);
    log("BURN", `  Sender      : ${sender}`);
    log("BURN", `  Amount      : ${ethers.formatEther(amount)} wHBT`);
    log("BURN", `  SourceChain : ${sourceChainId.toString()}`);
    log("BURN", `  Nonce       : ${nonce.toString()}`);
    log("BURN", `  TxHash      : ${event.log.transactionHash}`);

    log("BURN", `  ⏳ Waiting for ${CONFIRMATIONS} block confirmations…`);
    const receipt = await event.log.getTransactionReceipt();
    let currentBlock = await destinationProvider.getBlockNumber();
    while (currentBlock - receipt.blockNumber < CONFIRMATIONS) {
      await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
      currentBlock = await destinationProvider.getBlockNumber();
    }
    log("BURN", `  ✅ Confirmed (block ${receipt.blockNumber})`);

    // Check if already processed
    const alreadyDone = await sourceBridgeReader.isNonceProcessed(nonce);
    if (alreadyDone) {
      log("BURN", `  ⚠️  Nonce ${nonce} already processed — skipping`);
      return;
    }

    // Relay: unlock on source
    log("BURN", `  📡 Relaying to SourceBridge.unlock(${sender}, ${ethers.formatEther(amount)}, ${nonce})…`);
    try {
      await withRetry(async () => {
        const tx = await sourceBridge.connect(sourceSigner).unlock(sender, amount, nonce);
        const r  = await tx.wait();
        log("BURN", `  ✅ unlock confirmed (tx: ${r.hash})\n`);
      });
    } catch (err) {
      log("BURN", `  ❌ unlock failed: ${err.message}\n`);
    }
  });

  log("INIT", "🟢 Validator is live — listening for cross-chain events…\n");

  // Keep process alive
  process.stdin.resume();

  process.on("SIGINT", () => {
    log("INIT", "🔴 Shutting down validator…");
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
