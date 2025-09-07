const { ethers } = require("hardhat");

/**
 * 检查合约管理员权限的脚本
 * 这个脚本用于检查谁有 DEFAULT_ADMIN_ROLE 和 ADMIN_ROLE 权限
 */
async function main() {
  try {
    // 获取当前账户
    const [deployer] = await ethers.getSigners();
    console.log("当前调用者地址:", deployer.address);

    // 获取 MetaNodeStake 合约实例
    const MetaNodeStake = await ethers.getContractAt("MetaNodeStake", "0xF136927bB54709e548fC77F7ee9947b5Ef3136ff");

    // 定义角色哈希
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("admin_role"));
    
    console.log("DEFAULT_ADMIN_ROLE 哈希:", DEFAULT_ADMIN_ROLE);
    console.log("ADMIN_ROLE 哈希:", ADMIN_ROLE);

    // 检查当前账户的权限
    const hasDefaultAdmin = await MetaNodeStake.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const hasAdminRole = await MetaNodeStake.hasRole(ADMIN_ROLE, deployer.address);
    
    console.log("\n=== 当前账户权限状态 ===");
    console.log("DEFAULT_ADMIN_ROLE:", hasDefaultAdmin);
    console.log("ADMIN_ROLE:", hasAdminRole);

    // 检查合约的拥有者（通过事件日志等方式）
    console.log("\n=== 建议解决方案 ===");
    if (!hasDefaultAdmin) {
      console.log("1. 当前账户没有 DEFAULT_ADMIN_ROLE 权限");
      console.log("2. 需要找到具有 DEFAULT_ADMIN_ROLE 的账户");
      console.log("3. 检查合约部署时的交易记录，找到部署者地址");
      console.log("4. 使用具有 DEFAULT_ADMIN_ROLE 的账户来授予权限");
    }

    // 尝试通过事件查询来找到管理员
    console.log("\n=== 下一步操作 ===");
    console.log("1. 检查合约部署交易: 在区块浏览器中查看合约创建交易");
    console.log("2. 查找具有 DEFAULT_ADMIN_ROLE 的地址");
    console.log("3. 使用正确的管理员账户重新运行 grantAdminRole.js");

  } catch (error) {
    console.error("执行错误:", error);
    process.exit(1);
  }
}

main();