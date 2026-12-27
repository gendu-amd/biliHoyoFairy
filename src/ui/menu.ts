// 右键菜单 + 悬停浮层的对外门面。各模块职责：
//   locate  —— 从鼠标事件定位视频卡 / 评论宿主 / 播放页 UP（composedPath，穿 shadow）
//   shared  —— 共用的确认与操作入口
//   context —— 右键菜单
//   hover   —— 悬停快捷操作浮层
export { onContextMenu, closeCtxMenu } from './menu/context';
export { onCardHover, hideHoverBtn } from './menu/hover';
