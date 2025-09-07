const { ethers } = require("hardhat");

/**
 * 查找合约部署者地址的脚本
 * 这个脚本用于确定谁部署了合约并具有 DEFAULT_ADMIN_ROLE 权限
 */
async function main() {
  try {
    // 获取当前账户
    const [currentAccount] = await ethers.getSigners();
    console.log("当前调用者地址:", currentAccount.address);

    // 获取 MetaNodeStake 合约实例
    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");

    // 定义角色哈希
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    
    console.log("\n=== 合约信息 ===");
    console.log("合约地址: 0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");
    
    // 检查当前账户权限
    const hasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, currentAccount.address);
    console.log("当前账户是否有 DEFAULT_ADMIN_ROLE:", hasDefaultAdmin);

    if (!hasDefaultAdmin) {
      console.log("\n=== 解决方案 ===");
      console.log("1. 需要找到合约的原始部署者地址");
      console.log("2. 合约部署时，部署者会自动获得 DEFAULT_ADMIN_ROLE");
      console.log("3. 使用原始部署者的私钥配置到 hardhat 配置中");
      
      console.log("\n=== 操作步骤 ===");
      console.log("a. 检查 hardhat.config.js 中的账户配置");
      console.log("b. 确认使用了正确的私钥（部署合约时使用的私钥）");
      console.log("c. 或者在 .env 文件中配置正确的私钥");
      console.log("d. 重新运行脚本使用正确的账户");
      
      console.log("\n=== 检查当前配置 ===");
      
      // 尝试读取环境变量（如果存在）
      if (process.env.PRIVATE_KEY) {
        console.log("PRIVATE_KEY 环境变量已设置");
        const wallet = new ethers.Wallet(process.env.PRIVATE_KEY);
        console.log("环境变量对应的地址:", wallet.address);
        
        // 检查这个地址是否有权限
        const envHasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, wallet.address);
        console.log("环境变量账户是否有 DEFAULT_ADMIN_ROLE:", envHasDefaultAdmin);
      } else {
        console.log("PRIVATE_KEY 环境变量未设置");
      }
    } else {
      console.log("当前账户有权限，可以继续操作");
    }

  } catch (error) {
    console.error("执行错误:", error);
    process.exit(1);
  }
}

main();