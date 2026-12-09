/* ============================================================
 * config/cloud.js · 云存档参数
 *
 * endpoint / oauthRelayBaseUrl / publishableKey 来自云服务开通时下发的
 * publicConfig（应用 wbapp_eUkW4EgLjBkyXy5mlFQdV7）。这三个值是**公开**的：
 * 前端必须带着它们才能连上去，真正的鉴权在服务端，靠 Origin + 登录态。
 * 换域名或重开环境时要同步更新 endpoint，否则请求会被 Origin 校验挡回来。
 *
 * 只有网页版（H5）走这条路；微信小游戏没有 DOM，云存档在那边是空实现。
 * ============================================================ */

module.exports = {
    /* 关掉后界面不显示云存档入口，也不需要 SDK */
    enabled: true,

    endpoint: 'https://aquarium-fish.app.workbuddy.host',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: 'wbpk_eUkW4EgLjBkyXy5mlFQdV7_LAuSTG9AFUwsIpIC94WkCqaBVoIIQQXT',

    /* 云端表名与存档槽位：一个账号一个槽，将来要多档再加 slot */
    table: 'saves',
    slot: 'main',

    /* 自动上传节流：本地每 6 秒存一次，云端没必要跟得那么紧 */
    autoPushSeconds: 60,

    /* 登录后判断「云端更新」的容差：差这么多秒以上才算另一台设备的进度 */
    newerSeconds: 90,

    /* 本机玩不到这么多秒就算「新设备」：登录后优先提示载入云端，
     * 免得开局档把老玩家的云端进度盖掉 */
    freshDeviceSeconds: 120,

    /* 云端存档体积上限（数据库那一列是 jsonb，不设限也放得下，
     * 这里只是拦住异常膨胀的存档，避免一次请求传几 MB） */
    maxBytes: 512 * 1024
};
