// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title SourceBridge
 * @notice Deployed on the source network (Hostly).
 *         Users call `lock()` to initiate a cross-chain transfer.
 *         The off-chain validator listens for `TokensLocked` and triggers
 *         `DestinationBridge.mint()` on the destination chain.
 *         The validator also listens on the destination for `TokensBurned`
 *         and calls `unlock()` here to release the original tokens.
 */
contract SourceBridge is Ownable, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    // ── Events ───────────────────────────────────────────────────────────────
    event TokensLocked(
        address indexed sender,
        uint256 amount,
        uint256 destinationChainId,
        uint256 indexed nonce,
        uint256 timestamp
    );

    event TokensUnlocked(
        address indexed recipient,
        uint256 amount,
        uint256 indexed nonce,
        uint256 timestamp
    );

    event ValidatorUpdated(address indexed oldValidator, address indexed newValidator);
    event DestinationBridgeSet(uint256 chainId, address bridgeAddress);
    event FeeUpdated(uint256 newFeeBps);

    // ── State ─────────────────────────────────────────────────────────────────
    IERC20 public immutable token;
    address public validator;

    uint256 public nonce;
    uint256 public feeBps; // basis points (e.g., 30 = 0.3%)
    uint256 public constant MAX_FEE_BPS = 100; // 1% max

    mapping(uint256 => bool) public processedNonces;                 // destination nonce → processed
    mapping(uint256 => address) public destinationBridges;           // chainId → bridge address
    mapping(address => uint256) public totalLockedByUser;

    // ── Constructor ──────────────────────────────────────────────────────────
    constructor(
        address token_,
        address validator_,
        address initialOwner_,
        uint256 feeBps_
    ) Ownable(initialOwner_) {
        require(token_ != address(0), "SourceBridge: zero token");
        require(validator_ != address(0), "SourceBridge: zero validator");
        require(feeBps_ <= MAX_FEE_BPS, "SourceBridge: fee too high");

        token = IERC20(token_);
        validator = validator_;
        feeBps = feeBps_;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    function setValidator(address newValidator) external onlyOwner {
        require(newValidator != address(0), "SourceBridge: zero address");
        address old = validator;
        validator = newValidator;
        emit ValidatorUpdated(old, newValidator);
    }

    function setDestinationBridge(uint256 chainId, address bridgeAddr) external onlyOwner {
        require(bridgeAddr != address(0), "SourceBridge: zero address");
        destinationBridges[chainId] = bridgeAddr;
        emit DestinationBridgeSet(chainId, bridgeAddr);
    }

    function setFee(uint256 newFeeBps) external onlyOwner {
        require(newFeeBps <= MAX_FEE_BPS, "SourceBridge: fee too high");
        feeBps = newFeeBps;
        emit FeeUpdated(newFeeBps);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    function withdrawFees(address to) external onlyOwner {
        uint256 bal = token.balanceOf(address(this));
        require(bal > 0, "SourceBridge: nothing to withdraw");
        token.safeTransfer(to, bal);
    }

    // ── Core: Lock ────────────────────────────────────────────────────────────

    /**
     * @notice Lock `amount` tokens on the source chain.
     *         The user must have called `token.approve(address(this), amount)` first.
     * @param amount            Amount of tokens to lock (wei).
     * @param destinationChainId  Chain ID of the destination network.
     */
    function lock(uint256 amount, uint256 destinationChainId)
        external
        nonReentrant
        whenNotPaused
    {
        require(amount > 0, "SourceBridge: amount is zero");
        require(
            destinationBridges[destinationChainId] != address(0),
            "SourceBridge: unsupported destination"
        );

        uint256 fee = (amount * feeBps) / 10_000;
        uint256 netAmount = amount - fee;

        // Pull tokens from user
        token.safeTransferFrom(msg.sender, address(this), amount);

        uint256 currentNonce = ++nonce;
        totalLockedByUser[msg.sender] += netAmount;

        emit TokensLocked(
            msg.sender,
            netAmount,
            destinationChainId,
            currentNonce,
            block.timestamp
        );
    }

    // ── Core: Unlock (validator only) ─────────────────────────────────────────

    /**
     * @notice Release locked tokens back to `recipient`.
     *         Called by the off-chain validator after detecting a `TokensBurned`
     *         event on the destination chain.
     * @param recipient  Address to receive unlocked tokens.
     * @param amount     Amount to release.
     * @param srcNonce   Nonce from the destination `TokensBurned` event.
     */
    function unlock(
        address recipient,
        uint256 amount,
        uint256 srcNonce
    ) external nonReentrant whenNotPaused {
        require(msg.sender == validator, "SourceBridge: not validator");
        require(recipient != address(0), "SourceBridge: zero recipient");
        require(amount > 0, "SourceBridge: amount is zero");
        require(!processedNonces[srcNonce], "SourceBridge: nonce already processed");

        processedNonces[srcNonce] = true;

        token.safeTransfer(recipient, amount);

        emit TokensUnlocked(recipient, amount, srcNonce, block.timestamp);
    }

    // ── View ──────────────────────────────────────────────────────────────────

    function getLockedBalance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }

    function isNonceProcessed(uint256 n) external view returns (bool) {
        return processedNonces[n];
    }
}
