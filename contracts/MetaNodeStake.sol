// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// 导入 OpenZeppelin 合约库
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/Address.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

// 导入 OpenZeppelin 可升级合约库
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";

/**
 * @title MetaNodeStake
 * @dev MetaNode 质押合约，支持多资金池质押和奖励分配
 * 这是一个可升级合约，支持管理员权限控制和紧急暂停功能
 */
contract MetaNodeStake is
    Initializable,
    UUPSUpgradeable,
    PausableUpgradeable,
    AccessControlUpgradeable
{
    using SafeERC20 for IERC20;  // 安全 ERC20 操作
    using Address for address;    // 地址工具
    using Math for uint256;       // 数学工具

    // ************************************** 常量定义 **************************************

    bytes32 public constant ADMIN_ROLE = keccak256("admin_role");      // 管理员角色
    bytes32 public constant UPGRADE_ROLE = keccak256("upgrade_role"); // 升级角色

    uint256 public constant ETH_PID = 0;  // ETH 资金池 ID
    
    // ************************************** 数据结构 **************************************
    /*
    基本逻辑：在任何时间点，用户有权获得但待分配的 MetaNode 数量为：
    
    待分配 MetaNode = (user.stAmount * pool.accMetaNodePerST) - user.finishedMetaNode
    
    当用户向资金池存入或提取质押代币时，会发生以下情况：
    1. 资金池的 `accMetaNodePerST`（和 `lastRewardBlock`）会更新
    2. 用户收到待分配的 MetaNode 发送到其地址
    3. 用户的 `stAmount` 会更新
    4. 用户的 `finishedMetaNode` 会更新
    */
    struct Pool {
        // 质押代币地址
        address stTokenAddress;
        // 资金池权重
        uint256 poolWeight;
        // 最后一次 MetaNode 分配发生的区块号
        uint256 lastRewardBlock;
        // 资金池累计的每质押代币 MetaNode 数量
        uint256 accMetaNodePerST;
        // 质押代币总量
        uint256 stTokenAmount;
        // 最小质押数量
        uint256 minDepositAmount;
        // 提取锁定区块数
        uint256 unstakeLockedBlocks;
    }

    // 提取请求结构
    struct UnstakeRequest {
        uint256 amount;        // 请求提取数量
        uint256 unlockBlocks;  // 可释放提取数量的区块数
    }

    // 用户信息结构
    struct User {
        uint256 stAmount;           // 用户提供的质押代币数量
        uint256 finishedMetaNode;   // 已分配给用户的 MetaNode 数量
        uint256 pendingMetaNode;    // 待领取的 MetaNode 数量
        UnstakeRequest[] requests;  // 提取请求列表
    }

    // ************************************** 状态变量 **************************************
    uint256 public startBlock;          // MetaNodeStake 开始的起始区块
    uint256 public endBlock;            // MetaNodeStake 结束的终止区块
    uint256 public MetaNodePerBlock;    // 每个区块的 MetaNode 代币奖励

    bool public withdrawPaused;         // 提取功能是否暂停
    bool public claimPaused;            // 领取功能是否暂停

    IERC20 public MetaNode;             // MetaNode 代币合约

    uint256 public totalPoolWeight;      // 总资金池权重 / 所有资金池权重之和
    Pool[] public pool;                 // 资金池数组

    // 资金池 ID => 用户地址 => 用户信息
    mapping (uint256 => mapping (address => User)) public user;

    // ************************************** 事件 **************************************

    event SetMetaNode(IERC20 indexed MetaNode);              // 设置 MetaNode 代币
    event PauseWithdraw();                                   // 暂停提取
    event UnpauseWithdraw();                                 // 取消暂停提取
    event PauseClaim();                                      // 暂停领取
    event UnpauseClaim();                                    // 取消暂停领取
    event SetStartBlock(uint256 indexed startBlock);         // 设置起始区块
    event SetEndBlock(uint256 indexed endBlock);             // 设置终止区块
    event SetMetaNodePerBlock(uint256 indexed MetaNodePerBlock); // 设置每区块奖励
    event AddPool(address indexed stTokenAddress, uint256 indexed poolWeight, uint256 indexed lastRewardBlock, uint256 minDepositAmount, uint256 unstakeLockedBlocks); // 添加资金池
    event UpdatePoolInfo(uint256 indexed poolId, uint256 indexed minDepositAmount, uint256 indexed unstakeLockedBlocks); // 更新资金池信息
    event SetPoolWeight(uint256 indexed poolId, uint256 indexed poolWeight, uint256 totalPoolWeight); // 设置资金池权重
    event UpdatePool(uint256 indexed poolId, uint256 indexed lastRewardBlock, uint256 totalMetaNode); // 更新资金池
    event Deposit(address indexed user, uint256 indexed poolId, uint256 amount); // 存款事件
    event RequestUnstake(address indexed user, uint256 indexed poolId, uint256 amount); // 请求提取事件
    event Withdraw(address indexed user, uint256 indexed poolId, uint256 amount, uint256 indexed blockNumber); // 提取事件
    event Claim(address indexed user, uint256 indexed poolId, uint256 MetaNodeReward); // 领取奖励事件

    // ************************************** 修饰符 **************************************

    // 检查资金池 ID 是否有效
    modifier checkPid(uint256 _pid) {
        require(_pid < pool.length, "invalid pid");
        _;
    }

    // 检查领取功能是否未暂停
    modifier whenNotClaimPaused() {
        require(!claimPaused, "claim is paused");
        _;
    }

    // 检查提取功能是否未暂停
    modifier whenNotWithdrawPaused() {
        require(!withdrawPaused, "withdraw is paused");
        _;
    }

    /**
     * @notice 初始化合约，设置 MetaNode 代币地址和基本信息
     * @dev 只能在部署时调用一次
     * @param _MetaNode MetaNode 代币合约地址
     * @param _startBlock 起始区块
     * @param _endBlock 终止区块
     * @param _MetaNodePerBlock 每区块奖励数量
     */
    function initialize(
        IERC20 _MetaNode,
        uint256 _startBlock,
        uint256 _endBlock,
        uint256 _MetaNodePerBlock
    ) public initializer {
        require(_startBlock <= _endBlock && _MetaNodePerBlock > 0, "invalid parameters");

        // 初始化 AccessControl 和 UUPS 可升级合约
        __AccessControl_init();
        __UUPSUpgradeable_init();
        
        // 授予部署者默认管理员角色、升级角色和管理员角色
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(UPGRADE_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);

        setMetaNode(_MetaNode);

        startBlock = _startBlock;
        endBlock = _endBlock;
        MetaNodePerBlock = _MetaNodePerBlock;
    }

    /**
     * @notice 授权合约升级
     * @dev 只有具有 UPGRADE_ROLE 的角色可以调用
     * @param newImplementation 新的实现合约地址
     */
    function _authorizeUpgrade(address newImplementation)
        internal
        onlyRole(UPGRADE_ROLE)
        override
    {
        // 升级授权逻辑
    }

    // ************************************** 管理员功能 **************************************

    /**
     * @notice 设置 MetaNode 代币地址
     * @dev 只能由管理员调用
     * @param _MetaNode MetaNode 代币合约地址
     */
    function setMetaNode(IERC20 _MetaNode) public onlyRole(ADMIN_ROLE) {
        MetaNode = _MetaNode;
        emit SetMetaNode(MetaNode);
    }

    /**
     * @notice 暂停提取功能
     * @dev 只能由管理员调用
     */
    function pauseWithdraw() public onlyRole(ADMIN_ROLE) {
        require(!withdrawPaused, "withdraw has been already paused");
        withdrawPaused = true;
        emit PauseWithdraw();
    }

    /**
     * @notice 取消暂停提取功能
     * @dev 只能由管理员调用
     */
    function unpauseWithdraw() public onlyRole(ADMIN_ROLE) {
        require(withdrawPaused, "withdraw has been already unpaused");
        withdrawPaused = false;
        emit UnpauseWithdraw();
    }

    /**
     * @notice 暂停领取功能
     * @dev 只能由管理员调用
     */
    function pauseClaim() public onlyRole(ADMIN_ROLE) {
        require(!claimPaused, "claim has been already paused");
        claimPaused = true;
        emit PauseClaim();
    }

    /**
     * @notice 取消暂停领取功能
     * @dev 只能由管理员调用
     */
    function unpauseClaim() public onlyRole(ADMIN_ROLE) {
        require(claimPaused, "claim has been already unpaused");
        claimPaused = false;
        emit UnpauseClaim();
    }

    /**
     * @notice 更新质押起始区块
     * @dev 只能由管理员调用
     * @param _startBlock 新的起始区块
     */
    function setStartBlock(uint256 _startBlock) public onlyRole(ADMIN_ROLE) {
        require(_startBlock <= endBlock, "start block must be smaller than end block");
        startBlock = _startBlock;
        emit SetStartBlock(_startBlock);
    }

    /**
     * @notice 更新质押终止区块
     * @dev 只能由管理员调用
     * @param _endBlock 新的终止区块
     */
    function setEndBlock(uint256 _endBlock) public onlyRole(ADMIN_ROLE) {
        require(startBlock <= _endBlock, "start block must be smaller than end block");
        endBlock = _endBlock;
        emit SetEndBlock(_endBlock);
    }

    /**
     * @notice 更新每个区块的 MetaNode 奖励数量
     * @dev 只能由管理员调用
     * @param _MetaNodePerBlock 新的每区块奖励数量
     */
    function setMetaNodePerBlock(uint256 _MetaNodePerBlock) public onlyRole(ADMIN_ROLE) {
        require(_MetaNodePerBlock > 0, "invalid parameter");
        MetaNodePerBlock = _MetaNodePerBlock;
        emit SetMetaNodePerBlock(_MetaNodePerBlock);
    }

    /**
     * @notice 添加新的质押资金池
     * @dev 只能由管理员调用，不要多次添加相同的质押代币
     * @param _stTokenAddress 质押代币地址
     * @param _poolWeight 资金池权重
     * @param _minDepositAmount 最小质押数量
     * @param _unstakeLockedBlocks 提取锁定区块数
     * @param _withUpdate 是否更新所有资金池
     */
    function addPool(address _stTokenAddress, uint256 _poolWeight, uint256 _minDepositAmount, uint256 _unstakeLockedBlocks,  bool _withUpdate) public onlyRole(ADMIN_ROLE) {
        // 第一个资金池默认为 ETH 资金池，所以第一个资金池的 stTokenAddress 必须为 address(0x0)
        if (pool.length > 0) {
            require(_stTokenAddress != address(0x0), "invalid staking token address");
        } else {
            require(_stTokenAddress == address(0x0), "invalid staking token address");
        }
        
        require(_unstakeLockedBlocks > 0, "invalid withdraw locked blocks");
        require(block.number < endBlock, "Already ended");

        if (_withUpdate) {
            massUpdatePools();
        }

        uint256 lastRewardBlock = block.number > startBlock ? block.number : startBlock;
        totalPoolWeight = totalPoolWeight + _poolWeight;

        pool.push(Pool({
            stTokenAddress: _stTokenAddress,
            poolWeight: _poolWeight,
            lastRewardBlock: lastRewardBlock,
            accMetaNodePerST: 0,
            stTokenAmount: 0,
            minDepositAmount: _minDepositAmount,
            unstakeLockedBlocks: _unstakeLockedBlocks
        }));

        emit AddPool(_stTokenAddress, _poolWeight, lastRewardBlock, _minDepositAmount, _unstakeLockedBlocks);
    }

    /**
     * @notice 更新指定资金池的信息（最小质押数量和提取锁定区块数）
     * @dev 只能由管理员调用
     * @param _pid 资金池 ID
     * @param _minDepositAmount 新的最小质押数量
     * @param _unstakeLockedBlocks 新的提取锁定区块数
     */
    function updatePool(uint256 _pid, uint256 _minDepositAmount, uint256 _unstakeLockedBlocks) public onlyRole(ADMIN_ROLE) checkPid(_pid) {
        pool[_pid].minDepositAmount = _minDepositAmount;
        pool[_pid].unstakeLockedBlocks = _unstakeLockedBlocks;
        emit UpdatePoolInfo(_pid, _minDepositAmount, _unstakeLockedBlocks);
    }

    /**
     * @notice 更新指定资金池的权重
     * @dev 只能由管理员调用
     * @param _pid 资金池 ID
     * @param _poolWeight 新的资金池权重
     * @param _withUpdate 是否更新所有资金池
     */
    function setPoolWeight(uint256 _pid, uint256 _poolWeight, bool _withUpdate) public onlyRole(ADMIN_ROLE) checkPid(_pid) {
        require(_poolWeight > 0, "invalid pool weight");
        
        if (_withUpdate) {
            massUpdatePools();
        }

        totalPoolWeight = totalPoolWeight - pool[_pid].poolWeight + _poolWeight;
        pool[_pid].poolWeight = _poolWeight;
        emit SetPoolWeight(_pid, _poolWeight, totalPoolWeight);
    }

    // ************************************** 查询功能 **************************************

    /**
     * @notice 获取资金池数量
     * @return 资金池数量
     */
    function poolLength() external view returns(uint256) {
        return pool.length;
    }

    /**
     * @notice 返回从 _from 到 _to 区块的奖励乘数 [_from, _to)
     * @param _from 起始区块号（包含）
     * @param _to 终止区块号（不包含）
     * @return multiplier 奖励乘数
     */
    function getMultiplier(uint256 _from, uint256 _to) public view returns(uint256 multiplier) {
        require(_from <= _to, "invalid block");
        if (_from < startBlock) {_from = startBlock;}
        if (_to > endBlock) {_to = endBlock;}
        require(_from <= _to, "end block must be greater than start block");
        bool success;
        (success, multiplier) = (_to - _from).tryMul(MetaNodePerBlock);
        require(success, "multiplier overflow");
    }

    /**
     * @notice 获取用户在资金池中的待分配 MetaNode 数量
     * @param _pid 资金池 ID
     * @param _user 用户地址
     * @return 待分配 MetaNode 数量
     */
    function pendingMetaNode(uint256 _pid, address _user) external checkPid(_pid) view returns(uint256) {
        return pendingMetaNodeByBlockNumber(_pid, _user, block.number);
    }

    /**
     * @notice 按区块号获取用户在资金池中的待分配 MetaNode 数量
     * @param _pid 资金池 ID
     * @param _user 用户地址
     * @param _blockNumber 区块号
     * @return 待分配 MetaNode 数量
     */
    function pendingMetaNodeByBlockNumber(uint256 _pid, address _user, uint256 _blockNumber) public checkPid(_pid) view returns(uint256) {
        Pool storage pool_ = pool[_pid];
        User storage user_ = user[_pid][_user];
        uint256 accMetaNodePerST = pool_.accMetaNodePerST;
        uint256 stSupply = pool_.stTokenAmount;

        if (_blockNumber > pool_.lastRewardBlock && stSupply != 0) {
            uint256 multiplier = getMultiplier(pool_.lastRewardBlock, _blockNumber);
            uint256 MetaNodeForPool = multiplier * pool_.poolWeight / totalPoolWeight;
            accMetaNodePerST = accMetaNodePerST + MetaNodeForPool * (1 ether) / stSupply;
        }

        return user_.stAmount * accMetaNodePerST / (1 ether) - user_.finishedMetaNode + user_.pendingMetaNode;
    }

    /**
     * @notice 获取用户的质押数量
     * @param _pid 资金池 ID
     * @param _user 用户地址
     * @return 用户的质押数量
     */
    function stakingBalance(uint256 _pid, address _user) external checkPid(_pid) view returns(uint256) {
        return user[_pid][_user].stAmount;
    }

    /**
     * @notice 获取提取数量信息，包括锁定中的提取数量和已解锁的提取数量
     * @param _pid 资金池 ID
     * @param _user 用户地址
     * @return requestAmount 总请求提取数量
     * @return pendingWithdrawAmount 已解锁可提取数量
     */
    function withdrawAmount(uint256 _pid, address _user) public checkPid(_pid) view returns(uint256 requestAmount, uint256 pendingWithdrawAmount) {
        User storage user_ = user[_pid][_user];

        for (uint256 i = 0; i < user_.requests.length; i++) {
            if (user_.requests[i].unlockBlocks <= block.number) {
                pendingWithdrawAmount = pendingWithdrawAmount + user_.requests[i].amount;
            }
            requestAmount = requestAmount + user_.requests[i].amount;
        }
    }

    // ************************************** 公共功能 **************************************

    /**
     * @notice 更新指定资金池的奖励变量，使其保持最新状态
     * @param _pid 资金池 ID
     */
    function updatePool(uint256 _pid) public checkPid(_pid) {
        Pool storage pool_ = pool[_pid];

        if (block.number <= pool_.lastRewardBlock) {
            return;
        }

        (bool success1, uint256 totalMetaNode) = getMultiplier(pool_.lastRewardBlock, block.number).tryMul(pool_.poolWeight);
        require(success1, "overflow");

        (success1, totalMetaNode) = totalMetaNode.tryDiv(totalPoolWeight);
        require(success1, "overflow");

        uint256 stSupply = pool_.stTokenAmount;
        if (stSupply > 0) {
            (bool success2, uint256 totalMetaNode_) = totalMetaNode.tryMul(1 ether);
            require(success2, "overflow");

            (success2, totalMetaNode_) = totalMetaNode_.tryDiv(stSupply);
            require(success2, "overflow");

            (bool success3, uint256 accMetaNodePerST) = pool_.accMetaNodePerST.tryAdd(totalMetaNode_);
            require(success3, "overflow");
            pool_.accMetaNodePerST = accMetaNodePerST;
        }

        pool_.lastRewardBlock = block.number;
        emit UpdatePool(_pid, pool_.lastRewardBlock, totalMetaNode);
    }

    /**
     * @notice 更新所有资金池的奖励变量
     * @dev 注意 gas 消耗！
     */
    function massUpdatePools() public {
        uint256 length = pool.length;
        for (uint256 pid = 0; pid < length; pid++) {
            updatePool(pid);
        }
    }

    /**
     * @notice 质押 ETH 获取 MetaNode 奖励
     * @dev 只能用于 ETH 资金池（PID = 0）
     */
    function depositETH() public whenNotPaused() payable {
        Pool storage pool_ = pool[ETH_PID];
        require(pool_.stTokenAddress == address(0x0), "invalid staking token address");

        uint256 _amount = msg.value;
        require(_amount >= pool_.minDepositAmount, "deposit amount is too small");

        _deposit(ETH_PID, _amount);
    }

    /**
     * @notice 质押代币获取 MetaNode 奖励
     * @dev 在质押前，用户需要授权本合约能够花费或转移其质押代币
     * @param _pid 资金池 ID
     * @param _amount 质押代币数量
     */
    function deposit(uint256 _pid, uint256 _amount) public whenNotPaused() checkPid(_pid) {
        require(_pid != 0, "deposit not support ETH staking");
        Pool storage pool_ = pool[_pid];
        require(_amount > pool_.minDepositAmount, "deposit amount is too small");

        if(_amount > 0) {
            IERC20(pool_.stTokenAddress).safeTransferFrom(msg.sender, address(this), _amount);
        }

        _deposit(_pid, _amount);
    }

    /**
     * @notice 解除质押代币
     * @param _pid 资金池 ID
     * @param _amount 解除质押的代币数量
     */
    function unstake(uint256 _pid, uint256 _amount) public whenNotPaused() checkPid(_pid) whenNotWithdrawPaused() {
        Pool storage pool_ = pool[_pid];
        User storage user_ = user[_pid][msg.sender];

        require(user_.stAmount >= _amount, "Not enough staking token balance");

        updatePool(_pid);

        uint256 pendingMetaNode_ = user_.stAmount * pool_.accMetaNodePerST / (1 ether) - user_.finishedMetaNode;

        if(pendingMetaNode_ > 0) {
            user_.pendingMetaNode = user_.pendingMetaNode + pendingMetaNode_;
        }

        if(_amount > 0) {
            user_.stAmount = user_.stAmount - _amount;
            user_.requests.push(UnstakeRequest({
                amount: _amount,
                unlockBlocks: block.number + pool_.unstakeLockedBlocks
            }));
        }

        pool_.stTokenAmount = pool_.stTokenAmount - _amount;
        user_.finishedMetaNode = user_.stAmount * pool_.accMetaNodePerST / (1 ether);

        emit RequestUnstake(msg.sender, _pid, _amount);
    }

    /**
     * @notice 提取已解锁的解除质押数量
     * @param _pid 资金池 ID
     */
    function withdraw(uint256 _pid) public whenNotPaused() checkPid(_pid) whenNotWithdrawPaused() {
        Pool storage pool_ = pool[_pid];
        User storage user_ = user[_pid][msg.sender];

        uint256 pendingWithdraw_;
        uint256 popNum_;
        for (uint256 i = 0; i < user_.requests.length; i++) {
            if (user_.requests[i].unlockBlocks > block.number) {
                break;
            }
            pendingWithdraw_ = pendingWithdraw_ + user_.requests[i].amount;
            popNum_++;
        }

        for (uint256 i = 0; i < user_.requests.length - popNum_; i++) {
            user_.requests[i] = user_.requests[i + popNum_];
        }

        for (uint256 i = 0; i < popNum_; i++) {
            user_.requests.pop();
        }

        if (pendingWithdraw_ > 0) {
            if (pool_.stTokenAddress == address(0x0)) {
                _safeETHTransfer(msg.sender, pendingWithdraw_);
            } else {
                IERC20(pool_.stTokenAddress).safeTransfer(msg.sender, pendingWithdraw_);
            }
        }

        emit Withdraw(msg.sender, _pid, pendingWithdraw_, block.number);
    }

    /**
     * @notice 领取 MetaNode 代币奖励
     * @param _pid 资金池 ID
     */
    function claim(uint256 _pid) public whenNotPaused() checkPid(_pid) whenNotClaimPaused() {
        Pool storage pool_ = pool[_pid];
        User storage user_ = user[_pid][msg.sender];

        updatePool(_pid);

        uint256 pendingMetaNode_ = user_.stAmount * pool_.accMetaNodePerST / (1 ether) - user_.finishedMetaNode + user_.pendingMetaNode;

        if(pendingMetaNode_ > 0) {
            user_.pendingMetaNode = 0;
            _safeMetaNodeTransfer(msg.sender, pendingMetaNode_);
        }

        user_.finishedMetaNode = user_.stAmount * pool_.accMetaNodePerST / (1 ether);

        emit Claim(msg.sender, _pid, pendingMetaNode_);
    }

    // ************************************** 内部功能 **************************************

    /**
     * @notice 质押代币获取 MetaNode 奖励（内部函数）
     * @param _pid 资金池 ID
     * @param _amount 质押代币数量
     */
    function _deposit(uint256 _pid, uint256 _amount) internal {
        Pool storage pool_ = pool[_pid];
        User storage user_ = user[_pid][msg.sender];

        updatePool(_pid);

        if (user_.stAmount > 0) {
            // 计算累计质押奖励
            (bool success1, uint256 accST) = user_.stAmount.tryMul(pool_.accMetaNodePerST);
            require(success1, "user stAmount mul accMetaNodePerST overflow");
            (success1, accST) = accST.tryDiv(1 ether);
            require(success1, "accST div 1 ether overflow");
            
            // 计算待分配奖励
            (bool success2, uint256 pendingMetaNode_) = accST.trySub(user_.finishedMetaNode);
            require(success2, "accST sub finishedMetaNode overflow");

            if(pendingMetaNode_ > 0) {
                (bool success3, uint256 _pendingMetaNode) = user_.pendingMetaNode.tryAdd(pendingMetaNode_);
                require(success3, "user pendingMetaNode overflow");
                user_.pendingMetaNode = _pendingMetaNode;
            }
        }

        if(_amount > 0) {
            (bool success4, uint256 stAmount) = user_.stAmount.tryAdd(_amount);
            require(success4, "user stAmount overflow");
            user_.stAmount = stAmount;
        }

        (bool success5, uint256 stTokenAmount) = pool_.stTokenAmount.tryAdd(_amount);
        require(success5, "pool stTokenAmount overflow");
        pool_.stTokenAmount = stTokenAmount;

        // 更新用户已完成的 MetaNode 数量
        (bool success6, uint256 finishedMetaNode) = user_.stAmount.tryMul(pool_.accMetaNodePerST);
        require(success6, "user stAmount mul accMetaNodePerST overflow");

        (success6, finishedMetaNode) = finishedMetaNode.tryDiv(1 ether);
        require(success6, "finishedMetaNode div 1 ether overflow");

        user_.finishedMetaNode = finishedMetaNode;

        emit Deposit(msg.sender, _pid, _amount);
    }

    /**
     * @notice 安全的 MetaNode 转移函数，防止四舍五入错误导致资金池没有足够的 MetaNode
     * @param _to 接收转移的 MetaNode 的地址
     * @param _amount 要转移的 MetaNode 数量
     */
    function _safeMetaNodeTransfer(address _to, uint256 _amount) internal {
        uint256 MetaNodeBal = MetaNode.balanceOf(address(this));

        if (_amount > MetaNodeBal) {
            MetaNode.transfer(_to, MetaNodeBal);
        } else {
            MetaNode.transfer(_to, _amount);
        }
    }

    /**
     * @notice 安全的 ETH 转移函数
     * @param _to 接收转移的 ETH 的地址
     * @param _amount 要转移的 ETH 数量
     */
    function _safeETHTransfer(address _to, uint256 _amount) internal {
        (bool success, bytes memory data) = address(_to).call{
            value: _amount
        }("");

        require(success, "ETH transfer call failed");
        if (data.length > 0) {
            require(
                abi.decode(data, (bool)),
                "ETH transfer operation did not succeed"
            );
        }
    }
}