// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "./WrappedToken.sol";

/**
 * @title DestinationBridge
 * @notice Deployed on the destination network (Sofali).
 *         The off-chain validator calls `mintWrapped()` after confirming
 *         a `TokensLocked` event on the source chain.
 *         Users call `burnAndRelease()` to bridge tokens back — the validator
 *         listens for the resulting `TokensBurned` event and calls
 *         `SourceBridge.unlock()` on the source chain.
 */
contract DestinationBridge is Ownable, ReentrancyGuard, Pausable {
    // ── Events ────────────────────────────────────────────────────────────────
    event TokensMinted(
        address indexed recipient,
        uint256 amount,
        uint256 indexed srcNonce,
        uint256 timestamp
    );

    event TokensBurned(
        address indexed sender,
        uint256 amount,
        uint256 sourceChainId,
        uint256 indexed nonce,
        uint256 timestamp
    );

    event ValidatorUpdated(address indexed oldValidator, address indexed newValidator);
    event SourceBridgeSet(uint256 chainId, address bridgeAddress);

    // ── State ─────────────────────────────────────────────────────────────────
    WrappedToken public immutable wrappedToken;
    address public validator;

    uint256 public nonce;

    mapping(uint256 => bool) public processedNonces;           // srcNonce → minted?
    mapping(uint256 => address) public sourceBridges;          // chainId → source bridge
    mapping(address => uint256) public totalMintedForUser;

    // ── Constructor ───────────────────────────────────────────────────────────
    constructor(
        address wrappedToken_,
        address validator_,
        address initialOwner_
    ) Ownable(initialOwner_) {
        require(wrappedToken_ != address(0), "DestinationBridge: zero token");
        require(validator_ != address(0), "DestinationBridge: zero validator");

        wrappedToken = WrappedToken(wrappedToken_);
        validator = validator_;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    function setValidator(address newValidator) external onlyOwner {
        require(newValidator != address(0), "DestinationBridge: zero address");
        address old = validator;
        validator = newValidator;
        emit ValidatorUpdated(old, newValidator);
    }

    function setSourceBridge(uint256 chainId, address bridgeAddr) external onlyOwner {
        require(bridgeAddr != address(0), "DestinationBridge: zero address");
        sourceBridges[chainId] = bridgeAddr;
        emit SourceBridgeSet(chainId, bridgeAddr);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // ── Core: Mint (validator only) ───────────────────────────────────────────

    /**
     * @notice Mint wrapped tokens to `recipient` after the validator confirms
     *         the lock event on the source chain.
     * @param recipient  Recipient on the destination chain.
     * @param amount     Exact amount confirmed on source chain.
     * @param srcNonce   Nonce from source chain `TokensLocked` event (replay guard).
     */
    function mintWrapped(
        address recipient,
        uint256 amount,
        uint256 srcNonce
    ) external nonReentrant whenNotPaused {
        require(msg.sender == validator, "DestinationBridge: not validator");
        require(recipient != address(0), "DestinationBridge: zero recipient");
        require(amount > 0, "DestinationBridge: zero amount");
        require(!processedNonces[srcNonce], "DestinationBridge: nonce already processed");

        processedNonces[srcNonce] = true;
        totalMintedForUser[recipient] += amount;

        wrappedToken.mint(recipient, amount, srcNonce);

        emit TokensMinted(recipient, amount, srcNonce, block.timestamp);
    }

    // ── Core: Burn ────────────────────────────────────────────────────────────

    /**
     * @notice Burn `amount` wrapped tokens to initiate a return bridge.
     *         The user must have approved this contract first.
     *         Off-chain validator listens for `TokensBurned` and calls
     *         `SourceBridge.unlock()` on the source chain.
     * @param amount          Amount to burn and bridge back.
     * @param sourceChainId   Chain ID of the source network.
     */
    function burnAndRelease(uint256 amount, uint256 sourceChainId)
        external
        nonReentrant
        whenNotPaused
    {
        require(amount > 0, "DestinationBridge: zero amount");
        require(
            sourceBridges[sourceChainId] != address(0),
            "DestinationBridge: unsupported source chain"
        );

        uint256 currentNonce = ++nonce;

        // Burn from msg.sender — requires prior approval
        wrappedToken.burn(msg.sender, amount);

        emit TokensBurned(
            msg.sender,
            amount,
            sourceChainId,
            currentNonce,
            block.timestamp
        );
    }

    // ── View ──────────────────────────────────────────────────────────────────

    function isNonceProcessed(uint256 n) external view returns (bool) {
        return processedNonces[n];
    }

    function wrappedBalance(address user) external view returns (uint256) {
        return wrappedToken.balanceOf(user);
    }
}
