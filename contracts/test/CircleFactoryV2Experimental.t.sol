// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";
import {ICircleApprovalPolicy} from "../ICircleApprovalPolicy.sol";
import {ICircleVault} from "../ICircleVault.sol";
import {CircleFactoryV2Experimental} from "../CircleFactoryV2Experimental.sol";
import {CircleVault} from "../CircleVault.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";

contract CircleFactoryV2ExperimentalTest is Test {
    address internal constant USDC = 0x3600000000000000000000000000000000000000;
    address internal admin = makeAddr("experimental-admin");
    address internal alice = makeAddr("experimental-alice");
    address internal bob = makeAddr("experimental-bob");
    address internal carol = makeAddr("experimental-carol");
    address internal outsider = makeAddr("experimental-outsider");
    CircleFactoryV2Experimental internal factory;
    ICircleVault.CircleConfig internal config;

    function setUp() public {
        vm.chainId(5042002);
        vm.warp(1_000_000);
        MockERC20 template = new MockERC20("Mock USDC", "USDC", 6);
        vm.etch(USDC, address(template).code);
        factory = new CircleFactoryV2Experimental(USDC);

        config.creator = admin;
        config.members = new address[](3);
        config.members[0] = alice;
        config.members[1] = bob;
        config.members[2] = carol;
        config.signers = config.members;
        config.threshold = 2;
        config.settlementMode = ICircleVault.SettlementMode.Protected;
        config.contributionAmount = 1e6;
        config.roundCount = 1;
        config.roundContributionDeadlines = new uint48[](1);
        config.roundPayoutDeadlines = new uint48[](1);
        config.roundContributionDeadlines[0] = uint48(block.timestamp + 1 days);
        config.roundPayoutDeadlines[0] = uint48(block.timestamp + 10 days);
        config.roundRecipients = new address[](1);
        config.roundRecipients[0] = alice;
        config.roundPayouts = new uint128[](1);
        config.roundPayouts[0] = 3e6;
        config.proposalLifetime = 7 days;
        config.termsHash = keccak256(abi.encode(_zeroTerms(config)));
    }

    function _zeroTerms(ICircleVault.CircleConfig memory c) internal pure returns (ICircleVault.CircleConfig memory) {
        c.termsHash = bytes32(0);
        return c;
    }

    function _initCode(ICircleVault.CircleConfig memory c, uint256 circleId) internal pure returns (bytes memory) {
        return abi.encodePacked(type(CircleVault).creationCode, abi.encode(USDC, circleId, c));
    }

    function test_CreateUsesExactFrozenInitCodeAndPreservesBindings() public {
        bytes memory initCode = _initCode(config, 0);
        vm.prank(admin);
        address circle = factory.createCircle(config, initCode);
        ICircleVault vault = ICircleVault(circle);
        ICircleApprovalPolicy policy = ICircleApprovalPolicy(vault.policy());

        assertTrue(factory.isCircle(circle));
        assertEq(factory.circleAt(0), circle);
        assertEq(factory.circleOf(admin, 0), circle);
        assertEq(vault.factory(), address(factory));
        assertEq(vault.creator(), admin);
        assertEq(vault.usdc(), USDC);
        assertEq(vault.circleId(), 0);
        assertEq(policy.circleVault(), circle);
    }

    function test_RejectsChangedTemplateAndChangedConstructorArgs() public {
        bytes memory initCode = _initCode(config, 0);
        initCode[initCode.length - 1] = bytes1(uint8(initCode[initCode.length - 1]) ^ 1);
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, initCode);

        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, _initCode(config, 1));
    }

    function test_RejectsTruncationAppendAndMetadataOrCompilerMutation() public {
        bytes memory initCode = _initCode(config, 0);

        bytes memory truncated = new bytes(initCode.length - 1);
        for (uint256 i; i < truncated.length; ++i) truncated[i] = initCode[i];
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, truncated);

        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, bytes.concat(initCode, hex"00"));

        bytes memory mutated = bytes.concat(initCode);
        mutated[0] = bytes1(uint8(mutated[0]) ^ 1);
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, mutated);
    }

    function test_RejectsArgumentSubstitutionAndWrongCanonicalUsdc() public {
        ICircleVault.CircleConfig memory changed = config;
        changed.roundRecipients[0] = bob;
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, _initCode(changed, 0));

        bytes memory wrongUsdcInitCode = abi.encodePacked(
            type(CircleVault).creationCode,
            abi.encode(address(0xBEEF), 0, config)
        );
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, wrongUsdcInitCode);
    }

    function test_FailedConstructorIsAtomicAndDoesNotRegisterOrLeak() public {
        ICircleVault.CircleConfig memory invalidTerms = config;
        invalidTerms.termsHash = bytes32(uint256(1));
        vm.recordLogs();
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.DeploymentFailed.selector);
        factory.createCircle(invalidTerms, _initCode(invalidTerms, 0));

        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 0);
        assertEq(factory.circleCount(), 0);
        assertEq(factory.circleAt(0), address(0));
        assertEq(factory.circleOf(admin, 0), address(0));
    }

    function test_ReplayedInitCodeFailsAfterIdAdvancesButNewIdIsIndependent() public {
        bytes memory firstInitCode = _initCode(config, 0);
        vm.prank(admin);
        address first = factory.createCircle(config, firstInitCode);

        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, firstInitCode);

        vm.prank(admin);
        address second = factory.createCircle(config, _initCode(config, 1));
        assertTrue(first != second);
        assertEq(factory.circleCount(), 2);
        assertEq(factory.circleAt(0), first);
        assertEq(factory.circleAt(1), second);
    }

    function testFuzz_RejectsAnySingleByteCreationPrefixMutation(uint8 index, uint8 delta) public {
        vm.assume(index < 64);
        vm.assume(delta != 0);
        bytes memory mutated = _initCode(config, 0);
        mutated[index] = bytes1(uint8(mutated[index]) ^ delta);
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, mutated);
    }

    function testFuzz_RejectsAnyNoncurrentCircleId(uint256 requestedId) public {
        vm.assume(requestedId != 0);
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidInitCode.selector);
        factory.createCircle(config, _initCode(config, requestedId));
    }

    function test_PreservesCreatorAndConfigurationGates() public {
        vm.prank(outsider);
        vm.expectRevert(CircleFactoryV2Experimental.CreatorMismatch.selector);
        factory.createCircle(config, _initCode(config, 0));

        ICircleVault.CircleConfig memory invalid = config;
        invalid.members[1] = invalid.members[0];
        vm.prank(admin);
        vm.expectRevert(CircleFactoryV2Experimental.InvalidConfiguration.selector);
        factory.createCircle(invalid, _initCode(invalid, 0));
    }
}
