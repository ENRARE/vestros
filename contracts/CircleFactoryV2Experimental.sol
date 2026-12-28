// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ICircleVault} from "./ICircleVault.sol";
import {ICircleApprovalPolicy} from "./ICircleApprovalPolicy.sol";
import {CircleVault} from "./CircleVault.sol";

/// @notice Experimental size-remediated factory for local Phase 2D evaluation.
/// @dev The frozen CircleFactory remains unchanged. This factory receives the
///      frozen CircleVault initcode from the caller, but accepts it only when
///      its creation-code prefix and typed constructor suffix match the exact
///      frozen artifact. CREATE still runs from this factory, preserving the
///      CircleVault.factory() provenance invariant.
///
///      This is not production approved. The initcode transport ABI and its
///      deployment/release process require independent audit before use.
contract CircleFactoryV2Experimental {
    error InvalidUsdc();
    error CreatorMismatch();
    error InvalidConfiguration();
    error InvalidInitCode();
    error DeploymentFailed();
    error InvalidDeployment();

    address public constant CANONICAL_ARC_USDC = 0x3600000000000000000000000000000000000000;
    uint256 public constant MAX_MEMBERS = 32;
    uint256 public constant MAX_SIGNERS = 16;
    uint256 public constant MAX_ROUNDS = 32;
    uint48 public constant MAX_CIRCLE_DURATION = 365 days;
    uint48 public constant MAX_PROPOSAL_LIFETIME = 7 days;

    address public immutable usdc;
    bytes32 public immutable vaultCreationCodeHash;
    uint256 public immutable vaultCreationCodeLength;
    uint256 public circleCount;
    mapping(uint256 => address) public circleAt;
    mapping(address => mapping(uint256 => address)) public circleOf;
    mapping(address => bool) public isCircle;
    mapping(address => uint256) private _creatorNonce;

    event CircleCreated(uint256 indexed circleId, address indexed creator, address indexed circle);

    constructor(address usdc_) {
        if (usdc_ != CANONICAL_ARC_USDC) revert InvalidUsdc();
        usdc = usdc_;
        bytes memory creationCode = type(CircleVault).creationCode;
        vaultCreationCodeHash = keccak256(creationCode);
        vaultCreationCodeLength = creationCode.length;
    }

    function createCircle(ICircleVault.CircleConfig calldata config, bytes calldata vaultInitCode)
        external
        returns (address circle)
    {
        if (config.creator != msg.sender) revert CreatorMismatch();
        _validateFactoryBounds(config);
        _validateInitCode(config, vaultInitCode);

        uint256 nonce = _creatorNonce[msg.sender]++;
        assembly ("memory-safe") {
            let size := vaultInitCode.length
            let ptr := mload(0x40)
            calldatacopy(ptr, vaultInitCode.offset, size)
            circle := create(0, ptr, size)
            mstore(0x40, add(ptr, and(add(size, 0x1f), not(0x1f))))
        }
        if (circle == address(0)) revert DeploymentFailed();
        if (
            circle.code.length == 0 || ICircleVault(circle).factory() != address(this)
                || ICircleVault(circle).usdc() != usdc || ICircleVault(circle).creator() != msg.sender
                || ICircleVault(circle).circleId() != circleCount || ICircleVault(circle).policy() == address(0)
                || ICircleApprovalPolicy(ICircleVault(circle).policy()).circleVault() != circle
        ) revert InvalidDeployment();

        circleAt[circleCount] = circle;
        circleOf[msg.sender][nonce] = circle;
        isCircle[circle] = true;
        ++circleCount;
        emit CircleCreated(ICircleVault(circle).circleId(), msg.sender, circle);
    }

    function _validateInitCode(ICircleVault.CircleConfig calldata config, bytes calldata initCode) private view {
        bytes memory expectedArgs = abi.encode(usdc, circleCount, config);
        uint256 prefixLength = vaultCreationCodeLength;
        if (
            initCode.length != prefixLength + expectedArgs.length || initCode.length < prefixLength
                || keccak256(initCode[:prefixLength]) != vaultCreationCodeHash
                || keccak256(initCode[prefixLength:]) != keccak256(expectedArgs)
        ) revert InvalidInitCode();
    }

    function _validateFactoryBounds(ICircleVault.CircleConfig calldata config) private view {
        if (config.members.length == 0 || config.members.length > MAX_MEMBERS) revert InvalidConfiguration();
        if (config.signers.length == 0 || config.signers.length > MAX_SIGNERS) revert InvalidConfiguration();
        if (config.threshold <= config.signers.length / 2 || config.threshold > config.signers.length) {
            revert InvalidConfiguration();
        }
        if (config.roundCount == 0 || config.roundCount > MAX_ROUNDS) revert InvalidConfiguration();
        if (config.proposalLifetime == 0 || config.proposalLifetime > MAX_PROPOSAL_LIFETIME) {
            revert InvalidConfiguration();
        }
        if (
            config.roundContributionDeadlines.length != config.roundCount
                || config.roundPayoutDeadlines.length != config.roundCount
                || config.roundRecipients.length != config.roundCount || config.roundPayouts.length != config.roundCount
        ) revert InvalidConfiguration();
        for (uint256 i; i < config.members.length; ++i) {
            if (config.members[i] == address(0)) revert InvalidConfiguration();
            for (uint256 j; j < i; ++j) {
                if (config.members[i] == config.members[j]) revert InvalidConfiguration();
            }
        }
        for (uint256 i; i < config.signers.length; ++i) {
            if (config.signers[i] == address(0)) revert InvalidConfiguration();
            for (uint256 j; j < i; ++j) {
                if (config.signers[i] == config.signers[j]) revert InvalidConfiguration();
            }
        }
        uint256 maxDeadline = block.timestamp + MAX_CIRCLE_DURATION;
        for (uint256 i; i < config.roundCount; ++i) {
            if (config.roundRecipients[i] == address(0) || config.roundPayouts[i] == 0) revert InvalidConfiguration();
            if (config.roundContributionDeadlines[i] >= config.roundPayoutDeadlines[i]) revert InvalidConfiguration();
            if (config.roundPayoutDeadlines[i] > maxDeadline) revert InvalidConfiguration();
            if (uint256(config.roundPayoutDeadlines[i]) + 72 hours > type(uint48).max) revert InvalidConfiguration();
            if (uint256(config.roundPayouts[i]) != uint256(config.contributionAmount) * config.members.length) {
                revert InvalidConfiguration();
            }
        }
    }
}
