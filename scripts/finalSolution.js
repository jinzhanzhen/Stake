const { ethers } = require("hardhat");

/**
 * 最终解决方案脚本
 * 这个脚本提供了解决权限问题的完整方案
 */
async function main() {
  try {
    console.log("=== MetaNodeStake 合约权限问题解决方案 ===\n");
    
    // 获取当前账户
    const [currentAccount] = await ethers.getSigners();
    console.log("当前配置的账户地址:", currentAccount.address);
    
    // 获取合约实例
    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");
    
    // 定义角色
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("admin_role"));
    
    // 检查权限
    const hasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, currentAccount.address);
    const hasAdminRole = await MetaNodeStake.hasRole(ADMIN_ROLE, currentAccount.address);
    
    console.log("\n=== 当前权限状态 ===");
    console.log("DEFAULT_ADMIN_ROLE:", hasDefaultAdmin);
    console.log("ADMIN_ROLE:", hasAdminRole);
    
    if (!hasDefaultAdmin) {
      console.log("\n❌ 问题: 当前账户没有 DEFAULT_ADMIN_ROLE 权限");
      console.log("📋 解决方案步骤:");
      console.log("1. 找到合约的原始部署者地址");
      console.log("2. 获取该地址的私钥");
      console.log("3. 更新 hardhat.config.js 中的 PRIVATE_KEY");
      console.log("4. 或者使用正确的私钥配置到 .env 文件中");
      
      console.log("\n🔍 如何找到部署者地址:");
      console.log("• 检查区块浏览器: https://sepolia.etherscan.io/address/0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");
      console.log("• 查看合约创建交易，找到 'From' 地址");
      console.log("• 这个地址就是具有 DEFAULT_ADMIN_ROLE 的账户");
      
      console.log("\n🛠️ 操作指南:");
      console.log("1. 访问 Etherscan Sepolia 浏览器");
      console.log("2. 搜索合约地址: 0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");
      console.log("3. 点击 'Contract' 标签页");
      console.log("4. 查看 'Contract Creator' 信息");
      console.log("5. 找到部署者地址和交易哈希");
      
      console.log("\n📝 配置更新:");
      console.log("找到部署者地址后，更新 .env 文件中的 PRIVATE_KEY:");
      console.log("PRIVATE_KEY=你的部署者私钥");
      
      console.log("\n✅ 完成后的操作:");
      console.log("1. 重新运行: npx hardhat run scripts/grantAdminRole.js --network sepolia");
      console.log("2. 然后运行: npx hardhat run scripts/addPool.js --network sepolia");
      
    } else {
      console.log("\n✅ 当前账户有权限，可以直接操作");
      console.log("运行: npx hardhat run scripts/grantAdminRole.js --network sepolia");
    }
    
    console.log("\n=== 备用方案 ===");
    console.log("如果无法找到原始部署者，可以考虑:");
    console.log("1. 重新部署合约（使用正确的账户）");
    console.log("2. 或者联系合约管理员授予权限");

  } catch (error) {
    console.error("执行错误:", error);
    process.exit(1);
  }
}

main();