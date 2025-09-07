const {expect} = require("chai");

const {ethers, network} = require("hardhat");

describe("MetaNodeStake-test", function () {

    let MetaNode;
    let MetaNodeStake;
    let metaNode;
    let metaNodeStake;
    let owner;
    let user1;
    let user2;
    

    //测试环境，部署合约和设置参数
    async function setup() {
        [owner, user1, user2] = await ethers.getSigners();
        MetaNode = await ethers.getContractFactory("MetaNodeToken");
        MetaNodeStake = await ethers.getContractFactory("MetaNodeStake");

        metaNode = await MetaNode.deploy();
        await metaNode.waitForDeployment();//等待部署完成

        metaNodeStake = await MetaNodeStake.deploy();
        await metaNodeStake.waitForDeployment();//等待部署完成

        const tx = await metaNodeStake.initialize(
            await metaNode.getAddress(),
            100,
            10000000,
            ethers.parseEther("3")
        );
        await tx.wait();//等待交易确认
    }

    //测试合约是否部署成功
    it("Should deploy MetaNode and MetaNodeStake", async function () {
        await setup();

        const ADMIN_ROLE = await metaNodeStake.ADMIN_ROLE();
        expect(await metaNodeStake.hasRole(ADMIN_ROLE,owner.address)).to.be.true;

        expect(await metaNodeStake.MetaNode()).to.equal(await metaNode.getAddress());
        expect(await metaNodeStake.startBlock()).to.equal(100);
        expect(await metaNodeStake.endBlock()).to.equal(10000000);
        expect(await metaNodeStake.MetaNodePerBlock()).to.equal(ethers.parseEther("3"));
    })

    //添加质押功能
    it("Should addpool stake", async function () {
        await setup();

        let _stTokenAddress = ethers.ZeroAddress;
        let _poolWeight = 100;
        let _minDepositAmount = 100;
        let _withdrawLockedBlocks = 100;
        let _withUpdate = true;
        
        await metaNodeStake.addPool(
            _stTokenAddress,
            _poolWeight,
            _minDepositAmount,
            _withdrawLockedBlocks,
            _withUpdate
        );
        const [
            stTokenAddress,
            poolWeight, 
            lastRewardBlock,
            accMetaNodePerShare,
            stTokenAmount,
            minDepositAmount, 
            withdrawLockedBlocks
        ] = await metaNodeStake.pool(0);
        expect(stTokenAddress).to.equal(_stTokenAddress);
        expect(poolWeight).to.equal(_poolWeight);
        expect(minDepositAmount).to.equal(_minDepositAmount);
        expect(withdrawLockedBlocks).to.equal(_withdrawLockedBlocks);
        expect(stTokenAmount).to.equal(0);
        expect(lastRewardBlock).to.equal(100);
        expect(accMetaNodePerShare).to.equal(0);
    })

    //批量更新资金池
    it("Should update pool", async function () {
        await setup();
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        await metaNodeStake.massUpdatePools();
        const [
            stTokenAddress,
            poolWeight, 
            lastRewardBlock,
            accMetaNodePerShare,
            stTokenAmount,
            minDepositAmount, 
            withdrawLockedBlocks
        ] = await metaNodeStake.pool(0);
        expect(lastRewardBlock).to.equal(100);
        expect(accMetaNodePerShare).to.equal(0);        
        expect(stTokenAmount).to.equal(0);
        expect(minDepositAmount).to.equal(100);
        expect(withdrawLockedBlocks).to.equal(100);
        expect(poolWeight).to.equal(100);
        expect(stTokenAddress).to.equal(ethers.ZeroAddress);

        //推进1000个区块
        await ethers.provider.send("hardhat_mine", ["0x3e8"]);
        await metaNodeStake.massUpdatePools();
        const [
            stTokenAddress2,
            poolWeight2, 
            lastRewardBlock2,
            accMetaNodePerShare2,
            stTokenAmount2,
            minDepositAmount2, 
            withdrawLockedBlocks2
        ] = await metaNodeStake.pool(0);
       
        expect(lastRewardBlock2).to.be.greaterThan(100);
        console.log(`  Update lastRewardBlock : ${lastRewardBlock2}`);
    })

    //测试设置资金池权重
    it("Should set pool weight", async function () {
        await setup();
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        await metaNodeStake.setPoolWeight(0, 200, false);
        const [
            stTokenAddress,
            poolWeight, 
            lastRewardBlock,
            accMetaNodePerShare,
            stTokenAmount,
            minDepositAmount, 
            withdrawLockedBlocks
        ] = await metaNodeStake.pool(0);
        expect(poolWeight).to.equal(200);
    })

    //ETH质押测试  
    // 1、测试ETH质押功能 
    it("Should stake ETH", async function () {
        await setup();
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        //获取质押前的用户信息
        const [
            stAmount,
            finishedMetaNode,
            pendingMetaNode
        ] = await metaNodeStake.user(0,owner.address);

        //质押前的用户信息
        let preStAmount = stAmount;
        let preFinishedMetaNode = finishedMetaNode;
        let prePendingMetaNode = pendingMetaNode;
        
        //质押金额
        let depositAmount = ethers.parseEther("100");
        //质押ETH - 使用depositETH函数
        await metaNodeStake.depositETH({value: depositAmount});

        const [
            stAmount2,
            finishedMetaNode2,
            pendingMetaNode2
        ] = await metaNodeStake.user(0,owner.address);
        expect(stAmount2).to.equal(preStAmount + depositAmount);
        expect(finishedMetaNode2).to.equal(preFinishedMetaNode);
        expect(pendingMetaNode2).to.equal(prePendingMetaNode);
    })
    
    // 2、测试最小质押金额限制
    it("Should not stake ETH below minDepositAmount", async function () {
        await setup();
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        //质押金额
        let depositAmount = ethers.parseEther("10");
        //质押ETH - 使用depositETH函数
        tx = await metaNodeStake.depositETH({value: depositAmount});
        expect(tx).to.be.revertedWith("MetaNodeStake: deposit amount below minDepositAmount");
    })


    //ERC20 代币质押测试 
    //  1、测试ERC20代币质押功能 
    it("Should stake ERC20 token", async function () {
        await setup();
        
        // 首先添加ETH池（PID=0，必须先存在）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        // 然后添加ERC20代币池（PID=1）
        await metaNodeStake.addPool(
            await metaNode.getAddress(), // 使用 metaNode 作为 ERC20 代币
            100,
            100,
            100,
            true
        );
        //质押金额
        let depositAmount = ethers.parseEther("100");
        
        // MetaNodeToken在部署时已经给owner铸造了代币，直接授权即可
        // 授权 MetaNodeStake 合约转移代币
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        
        // 质押ERC20 - 使用deposit函数（PID=1，因为PID=0是ETH池）
        await metaNodeStake.deposit(1, depositAmount);
        //检查用户质押信息（查询资金池1，因为ERC20代币质押在PID=1）
        const [
            stAmount,
            finishedMetaNode,
            pendingMetaNode
        ] = await metaNodeStake.user(1,owner.address);
        expect(stAmount).to.equal(depositAmount);
        expect(finishedMetaNode).to.equal(0);
        expect(pendingMetaNode).to.equal(0);
    })

    
    // 2、测试不能向ETH质押池质押ERC20代币
    it("Should not stake ERC20 token to ETH pool", async function () {
        await setup();
        
        // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        //质押金额
        let depositAmount = ethers.parseEther("100");
        // MetaNodeToken在部署时已经给owner铸造了代币，直接授权即可
        // 授权 MetaNodeStake 合约转移代币
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        
        // 尝试向ETH池（PID=0）质押ERC20代币，应该失败
        await expect(metaNodeStake.deposit(0, depositAmount))
            .to.be.revertedWith("deposit not support ETH staking");
    })


    //测试解质押功能
    // 1、测试解质押数量超过已质押数量情况
    it("Should not withdraw more than staked amount", async function () {
        await setup();
        
        // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        // 然后添加ERC20代币池（PID=1）
        await metaNodeStake.addPool(
            await metaNode.getAddress(), // 使用 metaNode 作为 ERC20 代币
            100,
            100,
            100,
            true
        );
        
        //质押金额
        let depositAmount = ethers.parseEther("100");
        // MetaNodeToken在部署时已经给owner铸造了代币，直接授权即可
        // 授权 MetaNodeStake 合约转移代币
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        
        // 质押ERC20代币到PID=1的资金池
        await metaNodeStake.deposit(1, depositAmount);
        
        //检查用户质押信息（查询资金池1）
        const [
            stAmount,
            finishedMetaNode,
            pendingMetaNode
        ] = await metaNodeStake.user(1, owner.address);
        
        //检查用户质押信息
        expect(stAmount).to.equal(depositAmount);
        expect(finishedMetaNode).to.equal(0);
        expect(pendingMetaNode).to.equal(0);
        
        // 尝试解质押超过质押数量的金额，应该失败
        const excessAmount = depositAmount + ethers.parseEther("1");
        await expect(metaNodeStake.unstake(1, excessAmount))
            .to.be.revertedWith("Not enough staking token balance");
    })


    // 2、测试解质押请求的锁定期设置
    it("Should set unstake lock period correctly", async function () {
        await setup();

        
        // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        // 然后添加ERC20代币池（PID=1）
        await metaNodeStake.addPool(
            await metaNode.getAddress(), // 使用 metaNode 作为 ERC20 代币
            100,
            100,
            100,
            true
        );

        //质押金额
        let depositAmount = ethers.parseEther("100");
        
        // 质押ETH到PID=0的ETH池
        await metaNodeStake.depositETH({value: depositAmount});
        
        // MetaNodeToken在部署时已经给owner铸造了代币，直接授权即可
        // 授权 MetaNodeStake 合约转移代币
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        
        // 质押ERC20代币到PID=1的ERC20池
        await metaNodeStake.deposit(1, depositAmount);
        
        //检查ETH池用户质押信息（PID=0）
        const [
            stAmountETH,
            finishedMetaNodeETH,
            pendingMetaNodeETH
        ] = await metaNodeStake.user(0, owner.address);
        
        //检查ERC20池用户质押信息（PID=1）
        const [
            stAmountERC20,
            finishedMetaNodeERC20,
            pendingMetaNodeERC20
        ] = await metaNodeStake.user(1, owner.address);
        
        //检查ETH池用户质押信息
        expect(stAmountETH).to.equal(depositAmount);
        expect(finishedMetaNodeETH).to.equal(0);
        expect(pendingMetaNodeETH).to.equal(0);
        
        //检查ERC20池用户质押信息
        expect(stAmountERC20).to.equal(depositAmount);
        expect(finishedMetaNodeERC20).to.equal(0);
        expect(pendingMetaNodeERC20).to.equal(0);

        // 测试解质押功能 - 应该成功，因为用户已经质押了代币
        // 解质押ETH池中的代币
        await metaNodeStake.unstake(0, depositAmount);
        
        // 解质押ERC20池中的代币
        await metaNodeStake.unstake(1, depositAmount);
        
        // 验证解质押后用户质押数量为0
        const [stAmountETHAfter] = await metaNodeStake.user(0, owner.address);
        const [stAmountERC20After] = await metaNodeStake.user(1, owner.address);
        
        expect(stAmountETHAfter).to.equal(0);
        expect(stAmountERC20After).to.equal(0);
        
        // 验证提取请求数量（应该等于解质押数量，但仍在锁定期内）
        const [requestAmountETH, pendingWithdrawETH] = await metaNodeStake.withdrawAmount(0, owner.address);
        const [requestAmountERC20, pendingWithdrawERC20] = await metaNodeStake.withdrawAmount(1, owner.address);
        
        expect(requestAmountETH).to.equal(depositAmount);
        expect(requestAmountERC20).to.equal(depositAmount);
        expect(pendingWithdrawETH).to.equal(0); // 仍在锁定期内，不能提取
        expect(pendingWithdrawERC20).to.equal(0); // 仍在锁定期内，不能提取

    })

    //测试提取功能
    //1、测试提取已解锁代币
    it("Should withdraw unlocked tokens", async function () {
        await setup();

        // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        // 然后添加ERC20代币池（PID=1）
        await metaNodeStake.addPool(
            await metaNode.getAddress(), // 使用 metaNode 作为 ERC20 代币
            100,
            100,
            100,
            true
        );

        //质押金额
        let depositAmount = ethers.parseEther("100");
        
        // 先质押ETH到PID=0的池子
        await metaNodeStake.depositETH({value: depositAmount});
        
        // 授权并质押ERC20代币到PID=1的池子
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        await metaNodeStake.deposit(1, depositAmount);

        //首先解除质押
        await metaNodeStake.unstake(0, depositAmount);
        await metaNodeStake.unstake(1, depositAmount);

        // 等待锁定期结束（推进100个区块）
        for (let i = 0; i < 100; i++) {
            await ethers.provider.send("evm_mine");
        }

        // 提取已解锁的ETH
        await metaNodeStake.withdraw(0);

        // 提取已解锁的ERC20
        await metaNodeStake.withdraw(1);

        //验证合约和用户余额是否正确
        const contractBalanceETH = await ethers.provider.getBalance(await metaNodeStake.getAddress());
        const contractBalanceERC20 = await metaNode.balanceOf(await metaNodeStake.getAddress());
        const userBalanceERC20 = await metaNode.balanceOf(owner.address);

        // 验证合约中没有剩余的代币
        expect(contractBalanceETH).to.equal(0);
        expect(contractBalanceERC20).to.equal(0);
        
        // 验证用户已收回质押的ERC20代币（初始10,000,000个代币）
        expect(userBalanceERC20).to.equal(ethers.parseEther("10000000"));

    });

    //2、测试不能提取仍在锁定期的代币
    it("Should not withdraw tokens during lock period", async function () {
        await setup();

          // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );
        
        // 然后添加ERC20代币池（PID=1）
        await metaNodeStake.addPool(
            await metaNode.getAddress(), // 使用 metaNode 作为 ERC20 代币
            100,
            100,
            100,
            true
        );

        //质押金额
        let depositAmount = ethers.parseEther("100");
        
        // 质押ETH到PID=0的池子
        await metaNodeStake.depositETH({value: depositAmount});
        
        // 授权并质押ERC20代币到PID=1的池子
        await metaNode.approve(await metaNodeStake.getAddress(), depositAmount);
        await metaNodeStake.deposit(1, depositAmount);

        // 首先解除质押
        await metaNodeStake.unstake(0, depositAmount);
        await metaNodeStake.unstake(1, depositAmount);

        // 记录提取前的余额
        const userETHBalanceBefore = await ethers.provider.getBalance(owner.address);
        const userERC20BalanceBefore = await metaNode.balanceOf(owner.address);

        // 尝试提取ETH（应该没有可提取的，因为仍在锁定期）
        const tx1 = await metaNodeStake.withdraw(0);
        const receipt1 = await tx1.wait();
        const gasUsed1 = receipt1.gasUsed * receipt1.gasPrice;

        // 尝试提取ERC20（应该没有可提取的，因为仍在锁定期）
        await metaNodeStake.withdraw(1);

        // 记录提取后的余额
        const userETHBalanceAfter = await ethers.provider.getBalance(owner.address);
        const userERC20BalanceAfter = await metaNode.balanceOf(owner.address);

        // 验证没有提取到任何代币（除了gas费用）
        expect(userETHBalanceAfter).to.be.closeTo(userETHBalanceBefore - gasUsed1, ethers.parseEther("0.01"));
        expect(userERC20BalanceAfter).to.equal(userERC20BalanceBefore);

        // 验证用户质押数量为0
        const [stAmountETHAfter] = await metaNodeStake.user(0, owner.address);
        const [stAmountERC20After] = await metaNodeStake.user(1, owner.address);
        
        expect(stAmountETHAfter).to.equal(0);
        expect(stAmountERC20After).to.equal(0);

    });

    //测试领取MetaNode 奖励
    it("Should claim MetaNode rewards", async function () {
        await setup();

        // 首先添加ETH池（PID=0）
        await metaNodeStake.addPool(
            ethers.ZeroAddress, // ETH池使用零地址
            100,
            100,
            100,
            true
        );

        //质押金额
        let depositAmount = ethers.parseEther("100");

        // 质押ETH到PID=0的池子
        await metaNodeStake.depositETH({value: depositAmount});

        // 等待锁定期结束（推进100个区块）
        for (let i = 0; i < 100; i++) {
            await ethers.provider.send("evm_mine");
        }

        // 领取MetaNode奖励
        await metaNodeStake.claim(0);

        // 验证用户MetaNode余额增加
        const userMetaNodeBalance = await metaNode.balanceOf(owner.address);
        expect(userMetaNodeBalance).to.be.greaterThan(0);
    });
    

    //测试 stakingBalance 查询
    it("Should query staking balance", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );

        //验证stakingBalance查询
        let depositAmount = ethers.parseEther("100");
        await metaNodeStake.depositETH({value: depositAmount});
        const stakingBalance = await metaNodeStake.stakingBalance(0, owner.address);
        expect(stakingBalance).to.equal(depositAmount);

    });

    //测试withdrawAmount 查询
    it("Should query withdraw amount", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );

        //验证withdrawAmount查询
        let depositAmount = ethers.parseEther("100");
        await metaNodeStake.depositETH({value: depositAmount});
        
        // 先检查存款后的状态（应该没有提取请求）
        let [requestAmount, pendingWithdrawAmount] = await metaNodeStake.withdrawAmount(0, owner.address);
        expect(requestAmount).to.equal(0);
        expect(pendingWithdrawAmount).to.equal(0);
        
        // 解质押一部分
        let unstakeAmount = ethers.parseEther("50");
        await metaNodeStake.unstake(0, unstakeAmount);
        
        // 检查解质押后的状态（应该有提取请求，但仍在锁定期）
        [requestAmount, pendingWithdrawAmount] = await metaNodeStake.withdrawAmount(0, owner.address);
        expect(requestAmount).to.equal(unstakeAmount);
        expect(pendingWithdrawAmount).to.equal(0);
    });
    

    //测试 pendingMetaNode 查询
    it("Should query pending MetaNode", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );

        //验证pendingMetaNode查询
        let depositAmount = ethers.parseEther("100");
        await metaNodeStake.depositETH({value: depositAmount});
        const pendingMetaNode = await metaNodeStake.pendingMetaNode(0, owner.address);
        expect(pendingMetaNode).to.equal(0);
    });


    //测试暂停/恢复提取功能
    it("Should pause and resume withdraw", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );

        //验证暂停/恢复提取功能
        let depositAmount = ethers.parseEther("100");
        await metaNodeStake.depositETH({value: depositAmount});
        await metaNodeStake.pauseWithdraw();
        await expect(metaNodeStake.withdraw(0)).to.be.revertedWith("withdraw is paused");
        await metaNodeStake.unpauseWithdraw();
        await metaNodeStake.withdraw(0);
    });


    //测试暂停/恢复领取功能

    it("Should pause and resume claim", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );

        //验证暂停/恢复领取功能
        let depositAmount = ethers.parseEther("100");
        await metaNodeStake.depositETH({value: depositAmount});
        await metaNodeStake.pauseClaim();
        await expect(metaNodeStake.claim(0)).to.be.revertedWith("claim is paused");
        await metaNodeStake.unpauseClaim();
        await metaNodeStake.claim(0);
    });

    //测试非管理员调用管理员函数被拒绝
    it("Should reject non-admin calls to admin functions", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 非管理员调用pauseWithdraw
        await expect(metaNodeStake.connect(user1).pauseWithdraw()).to.be.reverted;
    });


    //测试暂停状态下操作被拒绝
    it("Should reject operations when paused", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 暂停提取
        await metaNodeStake.pauseWithdraw();
        
        // 尝试提取
        await expect(metaNodeStake.withdraw(0)).to.be.revertedWith("withdraw is paused");
    });

    //测试零金额操作

    it("Should reject zero amount operations", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 尝试质押零金额
        await expect(metaNodeStake.depositETH({value: 0})).to.be.revertedWith("deposit amount is too small");
    });

    //测试起始/结束区块的操作
    it("Should reject invalid block range", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 尝试设置无效的起始/结束区块（结束区块小于起始区块）
        await expect(metaNodeStake.getMultiplier(100, 50)).to.be.revertedWith("invalid block");
    });

    //测试多次质押和解质押请求
    it("Should reject multiple deposit and withdraw requests", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 尝试多次质押
        await metaNodeStake.depositETH({value: 100});
        await metaNodeStake.depositETH({value: 200});
        // 尝试解质押超过已质押的数量
        await expect(metaNodeStake.unstake(0, 400)).to.be.revertedWith("Not enough staking token balance");

        // 解质押已提取的数量
        await metaNodeStake.unstake(0, 300)
    });
    //测试完整的质押-解质押-提取流程
    it("Should complete deposit, unstake, and withdraw flow", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 质押
        await metaNodeStake.depositETH({value: 100});
        
        // 验证质押后的余额
        const stakingBalance = await metaNodeStake.stakingBalance(0, owner.address);
        expect(stakingBalance).to.equal(100);
        
        // 解质押
        await metaNodeStake.unstake(0, 100);
        
        // 验证解质押后的余额
        const stakingBalanceAfterUnstake = await metaNodeStake.stakingBalance(0, owner.address);
        expect(stakingBalanceAfterUnstake).to.equal(0);
        
        // 提取（需要等待锁定期）
        // 由于有锁定期，这里可能需要推进区块
        await metaNodeStake.withdraw(0);
    });
    //测试多用户场景
    it("Should handle multiple users", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 用户1质押
        await metaNodeStake.connect(user1).depositETH({value: 100});
        
        // 用户2质押
        await metaNodeStake.connect(user2).depositETH({value: 200});
        
        // 用户1解质押
        await metaNodeStake.connect(user1).unstake(0, 100);
        
        // 用户2解质押
        await metaNodeStake.connect(user2).unstake(0, 200);

        // 验证用户1可提取金额（解质押后，在锁定期内）
        const [requestAmountUser1, pendingWithdrawAmountUser1] = await metaNodeStake.withdrawAmount(0, user1.address);
        expect(requestAmountUser1).to.equal(100);
        expect(pendingWithdrawAmountUser1).to.equal(0); // 仍在锁定期内

        // 验证用户2可提取金额（解质押后，在锁定期内）
        const [requestAmountUser2, pendingWithdrawAmountUser2] = await metaNodeStake.withdrawAmount(0, user2.address);
        expect(requestAmountUser2).to.equal(200);
        expect(pendingWithdrawAmountUser2).to.equal(0); // 仍在锁定期内
        
        // 推进区块，超过锁定期（锁定期为100个区块）
        await network.provider.send("hardhat_mine", ["0x65"]); // 挖掘101个区块
        
        // 用户1提取
        await metaNodeStake.connect(user1).withdraw(0);
        
        // 用户2提取
        await metaNodeStake.connect(user2).withdraw(0);
        
        // 验证提取后余额为0
        const [finalRequestAmountUser1, finalPendingWithdrawAmountUser1] = await metaNodeStake.withdrawAmount(0, user1.address);
        expect(finalRequestAmountUser1).to.equal(0);
        expect(finalPendingWithdrawAmountUser1).to.equal(0);
        
        const [finalRequestAmountUser2, finalPendingWithdrawAmountUser2] = await metaNodeStake.withdrawAmount(0, user2.address);
        expect(finalRequestAmountUser2).to.equal(0);
        expect(finalPendingWithdrawAmountUser2).to.equal(0);
    });
    //测试时间推移中的奖励计算
    it("Should calculate rewards over time", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 用户1质押
        await metaNodeStake.connect(user1).depositETH({value: 100});
        
        // 推进区块，计算奖励
        await network.provider.send("hardhat_mine", ["0x65"]); // 挖掘101个区块
        
        // 验证用户1奖励
        const rewardUser1 = await metaNodeStake.pendingMetaNode(0, user1.address);
        
        await network.provider.send("hardhat_mine", ["0x65"]); 
         const rewardUser2 = await metaNodeStake.pendingMetaNode(0, user1.address);
       
         expect(rewardUser2).to.be.gt(rewardUser1); // user2奖励应该大于user1
    });
    //测试资金池权重变化对奖励的影响
    it("Should calculate rewards with pool weights", async function () {
        await setup();

        // 先添加ETH资金池
        await metaNodeStake.addPool(
            ethers.ZeroAddress,
            100,
            100,
            100,
            true
        );
        
        // 用户1质押
        await metaNodeStake.connect(user1).depositETH({value: 100});

        // 用户2质押
        await metaNodeStake.connect(user2).depositETH({value: 100});

        //用户1质押后，资金池权重变化
        await metaNodeStake.setPoolWeight(0, 100,true);

        //用户2质押后，资金池权重变化
        await metaNodeStake.setPoolWeight(0, 200,true);
        
        // 推进区块，计算奖励
        await network.provider.send("hardhat_mine", ["0x65"]); // 挖掘101个区块
        
        // 验证用户1奖励
        const rewardUser1 = await metaNodeStake.pendingMetaNode(0, user1.address);
        const rewardUser2 = await metaNodeStake.pendingMetaNode(0, user2.address);

        expect(rewardUser1).to.be.gt(rewardUser2); // user1奖励应该大于user2
    });

});