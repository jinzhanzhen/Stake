// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Test, console2} from "forge-std/Test.sol";

import {MetaNodeStake} from "../contracts/MetaNodeStake.sol";
// MetaNode is ERC20 contract
import {MetaNode} from "../contracts/shared/MockMetaNode.sol";

contract MetaNodeStakeTest is Test {
    MetaNodeStake MetaNodeStake;
    MetaNode MetaNode;

    fallback() external payable {
    }

    receive() external payable {
    }
    //- 初始化测试环境，部署合约和设置参数- 部署 MetaNode 代币和 MetaNodeStake 合约
    function setUp() public {
        MetaNode = new MetaNode();
        MetaNodeStake = new MetaNodeStake();
        MetaNodeStake.initialize
        (
            MetaNode,
            100,
            100000000,
            3000000000000000000
        );
    }
    //测试添加质押池功能
    function test_AddPool() public {
        // Add nativeCurrency pool
        address _stTokenAddress = address(0x0);
        uint256 _poolWeight = 100;
        uint256 _minDepositAmount = 100;
        uint256 _withdrawLockedBlocks = 100;
        bool _withUpdate = true;

        MetaNodeStake.addPool(_stTokenAddress, _poolWeight, _minDepositAmount, _withdrawLockedBlocks, _withUpdate);

        (
          address stTokenAddress, 
          uint256 poolWeight, 
          uint256 lastRewardBlock,
          uint256 accMetaNodePerShare,
          uint256 stTokenAmount,
          uint256 minDepositAmount, 
          uint256 withdrawLockedBlocks
        )  = MetaNodeStake.pool(0);
        assertEq(stTokenAddress, _stTokenAddress);
        assertEq(poolWeight, _poolWeight);
        assertEq(minDepositAmount, _minDepositAmount);
        assertEq(withdrawLockedBlocks, _withdrawLockedBlocks);
        assertEq(stTokenAmount, 0);
        assertEq(lastRewardBlock, 100);
        assertEq(accMetaNodePerShare, 0);
    }
    //测试批量更新资金池
    function test_massUpdatePools() public {
        test_AddPool();
        MetaNodeStake.massUpdatePools();
        (
          address stTokenAddress, 
          uint256 poolWeight, 
          uint256 lastRewardBlock,
          uint256 accMetaNodePerShare,
          uint256 stTokenAmount,
          uint256 minDepositAmount, 
          uint256 withdrawLockedBlocks
        )  = MetaNodeStake.pool(0);
        assertEq(minDepositAmount, 100);
        assertEq(withdrawLockedBlocks, 100);
        assertEq(lastRewardBlock, 100);

        vm.roll(1000);
        MetaNodeStake.massUpdatePools();
        (
          stTokenAddress, 
          poolWeight, 
          lastRewardBlock,
          accMetaNodePerShare,
          stTokenAmount,
          minDepositAmount, 
          withdrawLockedBlocks
        )  = MetaNodeStake.pool(0);
        assertEq(minDepositAmount, 100);
        assertEq(withdrawLockedBlocks, 100);
        assertEq(lastRewardBlock, 1000);
    }
    //测试设置资金池权重
    function test_SetPoolWeight() public {
        test_AddPool();
        uint256 preTotalPoolWeight = MetaNodeStake.totalPoolWeight();
        
        
        MetaNodeStake.setPoolWeight(0, 200, false);
        (
          address stTokenAddress, 
          uint256 poolWeight, 
          uint256 lastRewardBlock,
          uint256 accMetaNodePerShare,
          uint256 stTokenAmount,
          uint256 minDepositAmount, 
          uint256 withdrawLockedBlocks
        )  = MetaNodeStake.pool(0);
        uint256 totalPoolWeight = MetaNodeStake.totalPoolWeight();
        uint256 expectedTotalPoolWeight = preTotalPoolWeight - 100 + 200;
        assertEq(poolWeight, 200);
        assertEq(totalPoolWeight, expectedTotalPoolWeight);
    }
    //- 测试原生货币（ETH）质押- 包含多次质押和提取的复杂场景测试
    /**
     * @notice 测试原生货币（ETH）质押功能
     * @dev 测试完整的质押-解质押-提取流程，包括多次操作和奖励计算
     */
    function test_DepositnativeCurrency() public {
        // 先添加资金池（ETH池，pid=0）
        test_AddPool();
        
        // 获取资金池初始状态信息
        (
          address stTokenAddress,      // 质押代币地址（ETH池为0x0）
          uint256 poolWeight,          // 资金池权重
          uint256 lastRewardBlock,     // 最后奖励区块
          uint256 accMetaNodePerShare, // 累计每股MetaNode奖励
          uint256 stTokenAmount,       // 资金池中质押代币总量
          uint256 minDepositAmount,    // 最小质押金额
          uint256 withdrawLockedBlocks // 提取锁定区块数
        ) = MetaNodeStake.pool(0);
        uint256 prePoolStTokenAmount = stTokenAmount; // 记录质押前的资金池总量

        // 获取用户初始状态信息
        (
          uint256 stAmount,        // 用户质押数量
          uint256 finishedMetaNode, // 已完成的MetaNode奖励
          uint256 pendingMetaNode   // 待领取的MetaNode奖励
        ) = MetaNodeStake.user(0, address(this));
        uint256 preStAmount = stAmount;                   // 记录质押前的用户质押量
        uint256 preFinishedMetaNode = finishedMetaNode;   // 记录质押前的已完成奖励
        uint256 prePendingMetaNode = pendingMetaNode;     // 记录质押前的待领取奖励

        // 第一次质押：质押100 wei的ETH
        address(MetaNodeStake).call{value: 100}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );
        
        // 获取质押后的资金池状态
        (
          stTokenAddress, 
          poolWeight, 
          lastRewardBlock,
          accMetaNodePerShare,
          stTokenAmount,
          minDepositAmount, 
          withdrawLockedBlocks
        )  = MetaNodeStake.pool(0);

        // 获取质押后的用户状态
        (
          stAmount,
          finishedMetaNode,
          pendingMetaNode
        ) = MetaNodeStake.user(0, address(this));

        // 验证第一次质押的结果
        uint256 expectedStAmount = preStAmount + 100;                    // 用户质押量应增加100
        uint256 expectedFinishedMetaNode = preFinishedMetaNode;          // 已完成奖励应保持不变
        uint256 expectedTotoalStTokenAmount = prePoolStTokenAmount + 100; // 资金池总量应增加100

        assertEq(stAmount, expectedStAmount);                    // 验证用户质押量
        assertEq(finishedMetaNode, expectedFinishedMetaNode);    // 验证已完成奖励
        assertEq(stTokenAmount, expectedTotoalStTokenAmount);    // 验证资金池总量

        // 开始多轮质押-解质押测试，模拟真实使用场景
        
        // 第二次质押：质押200 ETH
        address(MetaNodeStake).call{value: 200 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 推进到区块2000000，然后解质押100 wei
        vm.roll(2000000);
        MetaNodeStake.unstake(0, 100);
        
        // 第三次质押：质押300 ETH
        address(MetaNodeStake).call{value: 300 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 推进到区块3000000，然后解质押100 wei
        vm.roll(3000000);
        MetaNodeStake.unstake(0, 100);
        
        // 第四次质押：质押400 ETH
        address(MetaNodeStake).call{value: 400 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 推进到区块4000000，然后解质押100 wei
        vm.roll(4000000);
        MetaNodeStake.unstake(0, 100);
        
        // 第五次质押：质押500 ETH
        address(MetaNodeStake).call{value: 500 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 推进到区块5000000，然后解质押100 wei
        vm.roll(5000000);
        MetaNodeStake.unstake(0, 100);
        
        // 第六次质押：质押600 ETH
        address(MetaNodeStake).call{value: 600 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 推进到区块6000000，然后解质押100 wei
        vm.roll(6000000);
        MetaNodeStake.unstake(0, 100);
        
        // 第七次质押：质押700 ETH
        address(MetaNodeStake).call{value: 700 ether}(
          abi.encodeWithSignature("depositnativeCurrency()")
        );

        // 最后提取所有已解锁的代币
        // 注意：由于有锁定期，只有满足解锁条件的解质押请求才能被提取
        MetaNodeStake.withdraw(0);
    }
    //测试解除质押功能
    function test_Unstake() public {
        test_DepositnativeCurrency();
        
        vm.roll(1000);
        MetaNodeStake.unstake(0, 100);

        (
          uint256 stAmount,
          uint256 finishedMetaNode,
          uint256 pendingMetaNode
        ) = MetaNodeStake.user(0, address(this));
        assertEq(stAmount, 0);
        assertEq(finishedMetaNode, 0);
        assertGt(pendingMetaNode, 0);

        (
          address stTokenAddress, 
          uint256 poolWeight, 
          uint256 lastRewardBlock,
          uint256 accMetaNodePerShare,
          uint256 stTokenAmount,
          uint256 minDepositAmount, 
          uint256 withdrawLockedBlocks
        ) = MetaNodeStake.pool(0);

        uint256 expectStTokenAmount = 0;
        assertEq(stTokenAmount, expectStTokenAmount);
    }

    //- 测试提取资金功能- 验证合约和用户余额变化
    function test_Withdraw() public {
        test_Unstake();
        uint256 preContractBalance = address(MetaNodeStake).balance;
        uint256 preUserBalance = address(this).balance;
      
        vm.roll(10000);
        MetaNodeStake.withdraw(0);

        uint256 postContractBalance = address(MetaNodeStake).balance;
        uint256 postUserBalance = address(this).balance;
        assertLt(postContractBalance, preContractBalance);
        assertGt(postUserBalance, preUserBalance);
    }

    //测试质押后领取奖励
    function test_ClaimAfterDeposit() public {
        test_DepositnativeCurrency();
        MetaNode.transfer(address(MetaNodeStake), 100000000000);
        uint256 preUserMetaNodeBalance = MetaNode.balanceOf(address(this));

        vm.roll(10000);
        MetaNodeStake.claim(0);

        uint256 postUserMetaNodeBalance = MetaNode.balanceOf(address(this));
        assertGt(postUserMetaNodeBalance, preUserMetaNodeBalance);
    }
    //测试解除质押后领取奖励
    function test_ClaimAfterUnstake() public {
        test_Unstake();
        MetaNode.transfer(address(MetaNodeStake), 100000000000);
        uint256 preUserMetaNodeBalance = MetaNode.balanceOf(address(this));

        vm.roll(10000);
        MetaNodeStake.claim(0);

        uint256 postUserMetaNodeBalance = MetaNode.balanceOf(address(this));
        assertGt(postUserMetaNodeBalance, preUserMetaNodeBalance);
    }

    //测试提取后领取奖励
    function test_ClaimAfterWithdraw() public {
        test_Withdraw();
        MetaNode.transfer(address(MetaNodeStake), 100000000000);
        uint256 preUserMetaNodeBalance = MetaNode.balanceOf(address(this));

        vm.roll(10000);
        MetaNodeStake.claim(0);

        uint256 postUserMetaNodeBalance = MetaNode.balanceOf(address(this));
        assertGt(postUserMetaNodeBalance, preUserMetaNodeBalance);
    }

    //测试添加资金池
    function addPool(uint256 index, address stTokenAddress) public {
        address _stTokenAddress = stTokenAddress;
        uint256 _poolWeight = 100;
        uint256 _minDepositAmount = 100;
        uint256 _withdrawLockedBlocks = 100;
        bool _withUpdate = true;

        MetaNodeStake.addPool(_stTokenAddress, _poolWeight, _minDepositAmount, _withdrawLockedBlocks, _withUpdate);
    }
}