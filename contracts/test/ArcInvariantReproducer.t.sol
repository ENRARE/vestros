// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";

/// @notice Deliberately protocol-free target used to isolate Arc invariant setup.
contract ArcInvariantProbeHandler {
    uint256 public calls;

    function ping(uint256) external {
        calls += 1;
    }
}

/// @notice Minimal reproduction for Arc Foundry's invariant raw-call path.
/// @dev This file must remain independent of Circle contracts and token fixtures.
contract ArcInvariantReproducerTest is Test {
    ArcInvariantProbeHandler internal handler;

    function setUp() public {
        handler = new ArcInvariantProbeHandler();

        console2.log("probe.msg.sender", msg.sender);
        console2.log("probe.tx.origin", tx.origin);
        console2.log("probe.block.coinbase", block.coinbase);
        console2.log("probe.handler", address(handler));

        targetContract(address(handler));
        bytes4[] memory selectors = new bytes4[](1);
        selectors[0] = handler.ping.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    function test_ordinary_handler_call_executes() public {
        handler.ping(1);
        assertEq(handler.calls(), 1);
    }

    function invariant_trivial_handler_state_is_observable() public view {
        assertTrue(address(handler).code.length > 0);
    }
}
