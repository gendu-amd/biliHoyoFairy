// UserScript 元数据（构建产物的头部）。版本号单一来源在此处维护。
// scripts/build.mjs 会把 banner 原样 prepend 到打包产物 biliHoyoFairy.user.js。
export const version = '0.1.0';

export const banner = () => `// ==UserScript==
// @name         B站(bilibili)推荐流净化·屏蔽拉黑去广告 — biliHoyoFairy 抗击黑潮
// @name:zh-CN   biliHoyoFairy — B 站内容过滤
// @name:en      biliHoyoFairy — Bilibili Content Filter
// @namespace    https://github.com/gendu-amd/biliHoyoFairy
// @version      ${version}
// @description  按关键词或 UP 主过滤 B 站视频，隐藏不想看的评论和推广卡片。支持白名单和规则订阅，本地屏蔽不影响 B 站账号。
// @description:en  Filter Bilibili videos by keyword or creator, hide comments and promotions, and subscribe to rules. Local filters leave your account unchanged.
// @author       gendu-amd
// @homepageURL  https://github.com/gendu-amd/biliHoyoFairy
// @supportURL   https://github.com/gendu-amd/biliHoyoFairy/issues
// @match        https://www.bilibili.com/*
// @match        https://search.bilibili.com/*
// @match        https://t.bilibili.com/*
// @updateURL    https://raw.githubusercontent.com/gendu-amd/biliHoyoFairy/main/biliHoyoFairy.user.js
// @downloadURL  https://raw.githubusercontent.com/gendu-amd/biliHoyoFairy/main/biliHoyoFairy.user.js
// @connect      api.bilibili.com
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// @connect      gitee.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_deleteValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-start
// @noframes
// @license      MIT
// ==/UserScript==
`;
