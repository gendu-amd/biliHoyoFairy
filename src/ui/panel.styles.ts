// 面板和页面内控件共用一份样式。
GM_addStyle(`
.bfb-gutter-fix > *{margin-right:0 !important}
.bfb-review{outline:2px solid #fb7299 !important;outline-offset:-2px;border-radius:8px;position:relative !important}
.bfb-tag{position:absolute;top:6px;left:6px;z-index:9;display:flex;align-items:center;gap:6px;background:rgba(251,114,153,.95);color:#fff;border-radius:8px;padding:3px 6px;font-size:11px;font-family:system-ui,Arial;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.bfb-tag .rs{white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}
.bfb-tag button{border:none;border-radius:6px;background:#fff;color:#1b7a3d;font-size:11px;padding:2px 6px;cursor:pointer;white-space:nowrap}
/* 变量限定在脚本自己的界面内，避免改变站点主题。 */
#bfb-panel,#bfb-badge,#bfb-ctxmenu,.bfb-toast,.bfb-modal {
  --bg:#f5f6fa; --card:#fff; --line:#e6e7ee; --fg:#202330; --muted:#626879;
  --accent:#c52b5e; --tint:#ffedf3; --brand:#c72d60; --track:#bdc3cf;
  --good:#08775f; --mint:#e4f7f0; --danger:#b62431;
  font:14px/1.55 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;
  color:var(--fg); color-scheme:light; box-sizing:border-box; overflow-wrap:anywhere;
}
@media (prefers-color-scheme:dark) {
  #bfb-panel,#bfb-badge,#bfb-ctxmenu,.bfb-toast,.bfb-modal {
    --bg:#16171c; --card:#22242c; --line:#353844; --fg:#f0f1f6; --muted:#adb3c4;
    --accent:#ff8aaf; --tint:#452734; --track:#555b6b;
    --good:#6ee2bf; --mint:#163c36; --danger:#ff9c98; color-scheme:dark;
  }
}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) *{box-sizing:border-box}
:where(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :is(button,input,select,textarea) {
  font:inherit; color:inherit; border:0; margin:0; padding:0; background:transparent; accent-color:var(--accent);
}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :is(button,summary),#bfb-badge {cursor:pointer}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :focus-visible,#bfb-badge:focus-visible {
  outline:2px solid var(--accent); outline-offset:2px;
}
#bfb-badge {
  position:fixed; right:18px; bottom:18px; z-index:99999; display:flex; align-items:center;
  gap:7px; padding:9px 14px; border-radius:24px; border:0; background:var(--brand);
  box-shadow:0 4px 18px #24243921; color:white; font-size:13px; font-weight:600;
}
#bfb-badge.off{background:#596076}
#bfb-badge.warn{background:#a3520a}
#bfb-badge.compact{padding:7px 10px; gap:4px}
#bfb-ctxmenu,.bfb-toast,.bfb-modal{border-radius:14px; background:var(--card); box-shadow:0 10px 44px #14172730; border:1px solid var(--line)}
#bfb-ctxmenu{position:fixed; z-index:100002; padding:6px; max-width:94vw; max-height:94vh; overflow:auto}
#bfb-ctxmenu .bfb-ctx-item{display:block; width:100%; text-align:left; padding:8px 12px; border-radius:8px}
#bfb-ctxmenu .bfb-ctx-item:hover{background:var(--bg); color:var(--accent)}
#bfb-toasts{position:fixed; bottom:72px; right:18px; z-index:100001; display:grid; gap:8px; max-width:min(380px,92vw); pointer-events:none}
@media(min-width:880px){body:has(#bfb-panel.open) #bfb-toasts{right:448px}}
.bfb-toast{display:flex; align-items:center; gap:10px; padding:12px 16px; font-size:13px; border-left:4px solid var(--accent)}
.bfb-toast .bfb-toast-act{pointer-events:auto; flex:none; color:var(--accent); font-weight:600}
.bfb-toast.success{border-left-color:var(--good)}
.bfb-toast.warn{border-left-color:#df8f38}
.bfb-toast.error{border-left-color:var(--danger)}
.bfb-modal-back{position:fixed; inset:0; z-index:100003; background:#11142170; display:grid; place-items:center}
.bfb-modal{width:min(412px,94vw); max-height:90vh; padding:22px; overflow:auto; overscroll-behavior:contain}
.bfb-modal-title{font-weight:700; font-size:17px}
.bfb-modal.danger .bfb-modal-title{color:var(--danger)}
.bfb-modal-msg{white-space:pre-wrap; margin:12px 0; line-height:1.7}
.bfb-modal-btns{display:flex; justify-content:flex-end; gap:10px; margin-top:20px}
.bfb-modal .bfb-modal-btn,#bfb-panel :is(button.act,.addrow button,button.ghost){
  background:var(--brand); color:white; border-radius:8px; font-size:13px; padding:7px 13px; font-weight:550;
}
.bfb-modal .bfb-modal-btn.ghost,#bfb-panel button.ghost{background:var(--bg); color:var(--fg); box-shadow:inset 0 0 0 1px var(--line)}
.bfb-modal .bfb-modal-btn.danger{background:#b52934}
#bfb-panel {
  position:fixed; inset:0 0 0 auto; z-index:100000; width:min(428px,100vw); background:var(--bg);
  overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; padding:0 16px 22px;
  visibility:hidden; transform:translateX(100%); scroll-padding-top:148px; outline:none;
}
#bfb-panel.open{visibility:visible; transform:none; box-shadow:-8px 0 36px #11162a1a}
@media(prefers-reduced-motion:no-preference){
  #bfb-panel.open{transition:transform .18s ease-out}
  #bfb-panel .switch input::after{transition:transform .14s}
}
#bfb-panel .bfb-head{position:sticky; top:0; z-index:4; background:var(--card); margin:0 -16px 16px; padding:16px 18px 0; border-bottom:1px solid var(--line)}
#bfb-panel h2{display:flex; align-items:center; gap:8px; font:700 18px/1.3 system-ui; margin:0 0 14px; color:var(--fg)}
#bfb-panel .bfb-logo,#bfb-panel .status-icon{display:grid; place-items:center; width:32px; height:32px; border-radius:10px; color:white; background:linear-gradient(145deg,#fa759f,#cf275f)}
#bfb-panel .bfb-logo svg,#bfb-panel .status-icon svg{width:21px; height:21px}
#bfb-panel h2 small,#bfb-panel .bfb-finder small{font-size:11px; color:var(--muted); background:var(--bg); padding:3px 6px; border-radius:6px; font-weight:500}
#bfb-panel h2 a,#bfb-panel .x{display:flex; align-items:center; gap:3px; font-size:12px; color:var(--muted); text-decoration:none; font-weight:500}
#bfb-panel .bfb-brand{display:grid;gap:2px;margin-right:auto}
#bfb-panel .bfb-meta{display:flex;gap:8px;align-items:center}
#bfb-panel .bfb-meta small{padding:1px 5px}
#bfb-panel .bfb-meta a:hover{text-decoration:underline}
#bfb-panel h2 a svg{width:14px}
#bfb-panel .x{padding:6px; border-radius:8px; background:var(--bg)}
#bfb-panel .bfb-finder{display:flex; gap:8px; align-items:center; padding:0 12px; height:38px; background:var(--bg); border-radius:10px; color:var(--muted); font-size:13px}
#bfb-panel .bfb-finder small{border-left:1px solid var(--line); border-radius:0; padding:0 0 0 10px; font-size:12px}
#bfb-panel .bfb-finder input{flex:1; min-width:0; color:var(--fg); outline:none}
#bfb-panel .bfb-finder:focus-within{outline:2px solid var(--accent)}
#bfb-panel.finding .bfb-head{padding-bottom:15px}
#bfb-panel .tool-links{display:flex; flex-wrap:wrap; gap:6px}
#bfb-panel .tool-links button{flex:1 0 22%}
#bfb-panel .tool-links button:nth-child(-n+3){flex-basis:30%}
#bfb-panel .tool-links button{background:var(--card); border:1px solid var(--line); padding:7px 0; font-size:13px; border-radius:8px}
#bfb-panel .tool-links button:hover{color:var(--accent); border-color:currentColor}
#bfb-panel.finding :is(h3,.tool-links){display:none}
#bfb-panel #bfb-list-block,#bfb-panel #bfb-reset{color:var(--danger)}
#bfb-panel #bfb-log-toggle{margin-left:auto}
#bfb-panel .numgrid .u{margin-left:5px; color:var(--muted)}
.bfb-modal .bfb-targets{max-height:35vh; overflow:auto; overscroll-behavior:contain; background:var(--bg); border-radius:10px; padding:6px 12px}
.bfb-modal .bfb-targets label{display:flex; align-items:center; gap:10px; padding:9px 0; cursor:pointer}
.bfb-modal .bfb-targets input{flex:none; width:16px; height:16px}
.bfb-modal .bfb-modal-btn:disabled{cursor:default; opacity:.5}
.bfb-modal .bfb-modal-btn{min-width:76px}
#bfb-panel .switch input[type=checkbox]:focus-visible{outline:2px solid var(--accent)}
#bfb-panel .tabs{display:flex; margin-top:6px; justify-content:space-between}
#bfb-panel .tab{padding:11px 3px; font-size:14px; color:var(--muted); border-bottom:3px solid transparent}
#bfb-panel .tab.active{border-color:var(--accent); color:var(--accent); font-weight:650}
#bfb-panel .bfb-group{display:none}
#bfb-panel .bfb-group.active{display:block}
#bfb-panel h3{font-size:13px; font-weight:500; margin:20px 4px 8px; color:var(--muted)}
#bfb-panel .sec{background:var(--card); margin:12px 0; border-radius:14px; border:1px solid var(--line); padding:15px 17px}
#bfb-panel .sec>label:not(.switch){display:flex; align-items:center; gap:8px; font-size:15px; font-weight:650}
#bfb-panel .sec>label svg{color:var(--accent)}
#bfb-panel .switch{display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 0; cursor:pointer; font-size:14px; font-weight:400}
#bfb-panel .switch small{font-size:12px; color:var(--muted)}
#bfb-panel .switch input[type=checkbox] {
  appearance:none; cursor:pointer; flex:none; border-radius:16px; width:36px; height:21px; background:var(--track); padding:3px;
}
#bfb-panel .switch input[type=checkbox]::after{content:''; display:block; width:15px; height:15px; border-radius:50%; background:white; box-shadow:0 1px 3px #0002}
#bfb-panel .switch input[type=checkbox]:checked{background:var(--brand)}
#bfb-panel .switch input[type=checkbox]:checked::after{transform:translateX(15px)}
#bfb-panel :is(.overview,.preferences,.type-grid) .switch{flex-wrap:nowrap; padding:11px 0}
#bfb-panel :is(.overview,.preferences,.type-grid) .switch :is(input,select){margin-left:auto}
#bfb-panel .preferences>label.switch{border-bottom:1px solid var(--line)}
#bfb-panel :is(.preferences,.content-types)>label:first-child{margin-bottom:6px}
#bfb-panel .type-grid{display:grid; grid-template-columns:1fr 1fr; gap:0 24px}
#bfb-panel .overview{background:var(--mint); color:var(--good); border-color:transparent}
#bfb-panel .overview .switch{gap:12px; padding:0}
#bfb-panel .status-icon{background:var(--card); color:inherit; width:40px; height:40px; border-radius:13px}
#bfb-panel .overview .switch input[type=checkbox]:checked{background:#118066}
#bfb-panel .overview:has(input:not(:checked)){background:var(--card); color:var(--muted)}
#bfb-panel .overview strong{display:block; font-size:16px}
#bfb-panel .overview small{color:inherit; font-variant-numeric:tabular-nums}
#bfb-panel .bfb-scope{margin:7px 0 4px}
#bfb-panel .bfb-scope[open]{background:var(--bg); border-radius:8px; padding:10px}
#bfb-panel :is(.hint,.stat,.grp-tip,.empty,.bfb-sub-status){font-size:12px; line-height:1.7; color:var(--muted); margin-top:7px}
#bfb-panel summary{color:var(--muted); font-size:12px}
#bfb-panel .bfb-dyn-types summary{font-size:14px; color:var(--fg); font-weight:600}
#bfb-panel .bfb-dyn-list{margin-top:8px}
#bfb-panel .bfb-sub-row{border-top:1px solid var(--line); margin-top:12px; padding-top:12px}
#bfb-panel .bfb-sub-url{font-size:13px}
#bfb-panel .bfb-listta{width:100%; resize:vertical; font-size:13px}
#bfb-panel a.manage{color:var(--accent)}
#bfb-panel :is(.toolbar,.chip-bar,.chips,.addrow,.log-row){display:flex; align-items:center; gap:7px; margin-top:10px; flex-wrap:wrap}
#bfb-panel :is(input:not([type=checkbox]):not(.bfb-finder input,.chip-search input),select,textarea),.bfb-modal .bfb-modal-input{
  min-width:0; max-width:100%; background:var(--bg); border:1px solid var(--line); padding:7px 9px; border-radius:8px; font-size:13px;
}
.bfb-modal .bfb-modal-input{width:100%}
#bfb-panel .addrow :is(input,textarea){flex:1}
#bfb-panel input[type=number]{width:84px}
#bfb-panel .numgrid{width:100%; font-size:12px}
#bfb-panel .numgrid :is(td,th){padding:3px 0; text-align:left}
#bfb-panel .numgrid input[type=number]{width:clamp(48px,16vw,70px)}
#bfb-panel .field-head{display:flex;align-items:center;gap:7px;width:100%;text-align:left;font-size:15px;font-weight:650}
#bfb-panel .field-head .lt{flex:1;min-width:0}
#bfb-panel .field-head .caret{display:flex;color:var(--muted)}
#bfb-panel .field-head .caret svg{width:15px;height:15px}
#bfb-panel .field-head[aria-expanded=true] .caret{transform:rotate(90deg)}
#bfb-panel .field-head .cnt{font-size:12px;border-radius:10px;padding:1px 8px;background:var(--tint);color:var(--accent)}
#bfb-panel .field-head .cnt:empty,#bfb-panel .chips:empty{display:none}
#bfb-panel .allow{--accent:var(--good);--tint:var(--mint);--brand:#08775f}
#bfb-panel .sub-field{margin-top:12px}
#bfb-panel .sub-field .field-head{font-size:13px}
#bfb-panel .field .addrow{align-items:flex-start;margin-top:12px}
#bfb-panel .addrow .rule-input{resize:none;line-height:20px;min-height:36px}
#bfb-panel .field .addrow button{min-height:36px}
#bfb-panel .field-body :is(input,textarea)::placeholder{color:var(--muted);opacity:.88}
#bfb-panel .chip-tools{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:12px}
#bfb-panel .field-body.compact-tools:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;align-items:center}
#bfb-panel .compact-tools>:is(.addrow,.chips,.chip-bar){grid-column:1/-1}
#bfb-panel .compact-tools .chip-tools{margin-top:7px}
#bfb-panel .chip-search{display:flex;align-items:center;flex:1;min-width:0;gap:6px;height:33px;padding:0 8px;background:var(--bg);color:var(--muted);border:1px solid var(--line);border-radius:8px}
#bfb-panel .chip-search:focus-within{outline:2px solid var(--accent);outline-offset:1px}
#bfb-panel .chip-search input{min-width:0;flex:1;outline:none;font-size:12px;color:var(--fg)}
#bfb-panel .chip-search input::-webkit-search-cancel-button{display:none}
#bfb-panel .chip-search-x{display:flex;padding:3px}
#bfb-panel .chip-manage{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:550;padding:5px 2px}
#bfb-panel .chip-tools svg{width:16px;height:16px;flex:none}
#bfb-panel .chip-tools button:hover,#bfb-panel .chip-manage[aria-pressed=true]{color:var(--accent)}
#bfb-panel .field .chip-bar{gap:5px}
#bfb-panel .chip-bar .chip-act.danger{color:var(--danger)}
#bfb-panel .chip-bar :not(.danger)+.danger{margin-left:auto}
#bfb-panel .chips{max-height:274px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;gap:6px 8px}
#bfb-panel .chips.people{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#bfb-panel .chips .empty{grid-column:1/-1;flex-basis:100%;margin-top:0;overflow-wrap:anywhere}
#bfb-panel .chip{display:flex;min-width:0;max-width:100%;align-items:center;gap:6px;background:var(--bg);border-radius:8px;padding:5px 8px 5px 10px;font-size:13px;text-align:left}
#bfb-panel .people .chip{height:34px;gap:7px;padding-inline:11px 9px}
#bfb-panel .chip-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bfb-panel .chip.group .chip-text{font-family:monospace}
#bfb-panel .chip.off,#bfb-panel .chip-more{color:var(--muted)}
#bfb-panel .chip-state{margin-left:auto;white-space:nowrap;font-size:11px;flex:none}
#bfb-panel .chip-more{display:flex;opacity:.78}
#bfb-panel .chip-text+.chip-more{margin-left:auto}
#bfb-panel .chip-more svg{width:16px;height:16px;stroke-width:3}
#bfb-panel .chip-check{display:grid;place-items:center;flex:none;width:15px;height:15px;border-radius:4px;box-shadow:inset 0 0 0 1.3px var(--track)}
#bfb-panel .chip-check svg{width:13px;height:13px;stroke-width:2.6;visibility:hidden}
#bfb-panel .chip:focus-visible{outline-offset:-2px}
#bfb-panel .chip:enabled:hover{filter:none;background:var(--line)}
#bfb-panel .chip:hover .chip-more{opacity:1;color:var(--accent)}
#bfb-panel .chip.sel,#bfb-panel .chip.sel:hover{background:var(--tint);color:var(--accent);box-shadow:inset 0 0 0 1px currentColor}
#bfb-panel .chip.sel .chip-check{background:var(--brand);color:white;box-shadow:none}
#bfb-panel .chip.sel .chip-check svg{visibility:visible}
.bfb-modal-back.bfb-anchored{background:transparent}
.bfb-anchored .bfb-modal{position:absolute;width:min(224px,94vw);padding:6px;border-radius:11px;box-shadow:0 8px 32px #0003}
.bfb-anchored .bfb-modal-title{font-size:13px;padding:6px 30px 5px 9px;overflow-wrap:anywhere;max-height:32vh;overflow:auto;white-space:pre-wrap}
.bfb-anchored .chip-detail{color:var(--muted);font-size:12px;padding:0 9px 6px;overflow-wrap:anywhere}
.bfb-anchored button{display:flex;align-items:center;gap:8px;width:100%;padding:8px 9px;border-radius:7px;font-size:13px}
.bfb-anchored .chip-close{position:absolute;right:7px;top:7px;width:auto;padding:6px;color:var(--muted)}
.bfb-anchored .chip-remove{color:var(--danger)}
.bfb-anchored button:hover{background:var(--bg)}
.bfb-anchored .chip-toggle{margin-top:3px}
@media(max-width:370px){
  #bfb-panel .people .chip{padding-inline:7px;gap:4px}
  #bfb-panel .field .chip-bar .chip-act{padding-inline:5px}
  #bfb-panel .chips.people{column-gap:5px}
}
@media(max-width:319px){#bfb-panel .chips.people{grid-template-columns:1fr}}
#bfb-panel :is(.chip-act,.log-blk,.log-undo,.log-pass){padding:5px 8px; border-radius:7px; background:var(--bg); color:var(--muted); font-size:12px}
#bfb-panel :is(.chip-act.primary,.log-rs){color:var(--accent)}
#bfb-panel :is(.log-blk,.danger){color:var(--danger)}
#bfb-panel :is(.log-pass,.log-undo){color:var(--good)}
#bfb-panel .log-row{font-size:12px; padding-bottom:8px; border-bottom:1px solid var(--line)}
#bfb-panel .log-tx{flex:1; min-width:80px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
#bfb-panel .log-link{color:inherit}
#bfb-panel .log-src{padding:2px 4px; margin-right:4px; border-radius:4px; font-size:10px; background:var(--mint); color:var(--good)}
#bfb-panel .log-src.dom{background:var(--bg); color:var(--muted)}
#bfb-panel :is(.tab,.field-head,a,summary):hover{color:var(--accent)}
#bfb-panel button:enabled:hover,.bfb-modal button:hover,#bfb-badge:hover{filter:brightness(.92)}
#bfb-panel :disabled{opacity:.55; cursor:default}
@media(max-width:410px){
  #bfb-panel .sec{padding:13px}
  #bfb-panel .type-grid{column-gap:12px}
  #bfb-panel .tab{font-size:13px; padding-inline:1px}
  #bfb-panel .switch{font-size:13px}
}
@media(max-width:350px){
  #bfb-panel .type-grid{grid-template-columns:1fr}
}
@media(max-height:380px){#bfb-panel .bfb-head{position:static} #bfb-panel{scroll-padding-top:6px}}

#bfb-panel .bfb-help-link{font-size:13px;color:var(--accent);margin-left:8px;text-decoration:underline}
#bfb-panel .bfb-help summary{font-size:14px;font-weight:600}
#bfb-panel .bfb-help p{margin:10px 0 0;line-height:1.65;font-size:13px;color:var(--muted)}
#bfb-panel .bfb-help[open]{border-color:var(--accent)}
#bfb-panel .bfb-help[open] summary{color:var(--accent)}
#bfb-panel .bfb-health-state{margin-top:10px;font-weight:600}
#bfb-panel .bfb-health-state.limited{color:var(--danger)}
/* 概览与导航 */
#bfb-panel [hidden]{display:none!important}
#bfb-panel .bfb-head{padding-top:14px}
#bfb-panel h2{margin-bottom:5px;gap:7px}
#bfb-panel h2 button{display:grid;place-items:center;width:30px;height:32px;border-radius:9px;color:var(--muted);flex:none}
#bfb-panel h2 button:hover,#bfb-panel h2 button[aria-expanded=true]{color:var(--accent);background:var(--tint)}
#bfb-panel .bfb-finder{margin-top:10px}
#bfb-panel.finding :is(.tabs,.bfb-group){display:none}
#bfb-panel .bfb-return{padding:7px;color:var(--accent);font-size:13px}
#bfb-panel #bfb-results{background:var(--card);border-radius:14px;overflow:hidden;padding:10px}
#bfb-results button{display:flex;align-items:center;gap:10px;text-align:left;width:100%;padding:11px 7px;border-radius:8px}
#bfb-results button:hover{background:var(--bg)}
#bfb-results button small{flex:none;color:var(--muted)}
#bfb-results button span{flex:1;min-width:0}
#bfb-panel .overview{padding-block:13px;background:var(--card);color:var(--fg);border-color:var(--line)}
#bfb-panel .overview .status-icon{background:var(--mint);color:var(--good)}
#bfb-panel .overview:has(input:not(:checked)) .status-icon{background:var(--bg);color:var(--muted)}
#bfb-panel .overview small{color:var(--muted);font-size:12px}
#bfb-panel .bfb-shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#bfb-panel .bfb-shortcuts button,#bfb-panel .bfb-context{display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:550;background:var(--card);border:1px solid var(--line);border-radius:11px;padding:11px 2px}
#bfb-panel .bfb-shortcuts svg{color:var(--accent);width:16px}
#bfb-panel .bfb-context{width:100%;color:var(--accent);padding:9px;margin:10px 0}
#bfb-panel .bfb-shortcuts button:hover,#bfb-panel .tool-links button:hover{color:var(--accent);border-color:currentColor}
#bfb-panel .recent-head{font-size:16px;font-weight:650;margin:22px 2px 10px;display:flex;align-items:center;justify-content:space-between}
#bfb-panel .recent-head button{display:flex;align-items:center;color:var(--muted);font-size:13px;font-weight:450}
#bfb-panel #bfb-recent-list .empty{display:grid;justify-items:center;gap:6px;padding:18px;border-radius:14px;background:var(--card);border:1px solid var(--line);text-align:center}
#bfb-panel .empty strong{font-size:16px;color:var(--fg)}
#bfb-panel .empty svg{color:var(--accent);width:26px;height:26px}
#bfb-panel article.log-row{display:block;background:var(--card);padding:13px;border:1px solid var(--line);border-radius:14px;font-size:14px}
#bfb-panel .log-main{display:flex;align-items:center;gap:11px}
#bfb-panel .log-kind{display:grid;place-items:center;background:var(--bg);color:var(--muted);width:49px;height:43px;border-radius:10px;flex:none}
#bfb-panel .log-kind svg{width:21px;height:21px}
#bfb-panel .log-tx{white-space:normal;overflow-wrap:anywhere;min-width:0}
#bfb-panel .log-tx strong{font-size:14px;line-height:1.5;font-weight:600}
#bfb-panel .log-tx strong:not(:focus-within){display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
#bfb-panel .log-meta,#bfb-panel .log-reason{font-size:12px;color:var(--muted);margin-top:3px}
#bfb-panel .log-reason{margin:10px 0 0;max-height:6em;overflow:auto;white-space:pre-wrap}
#bfb-panel .log-current{display:block;color:var(--good);font-weight:550}
#bfb-panel .log-actions,#bfb-panel .log-extra{display:flex;align-items:center;gap:7px;margin-top:10px;flex-wrap:wrap}
#bfb-panel .log-actions button,#bfb-panel .log-extra button{background:var(--bg);border-radius:8px;padding:8px 9px;font-size:13px;font-weight:550;flex:auto;color:var(--fg)}
#bfb-panel .log-actions .primary{background:var(--tint);color:var(--accent)}
#bfb-panel .log-actions .log-more{flex:0 0 auto;color:var(--muted)}
#bfb-panel .log-extra button.log-blk,#bfb-panel #bfb-batch-block{color:var(--danger);background:var(--bg)}
#bfb-panel #bfb-log-list{margin:10px 0;max-height:55vh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#bfb-panel #bfb-log-list article{padding:12px 0;border:0;border-bottom:1px solid var(--line);border-radius:0}
#bfb-panel .log-next{margin:8px 0;width:100%}
#bfb-panel .bfb-guide{background:var(--card);padding:13px;border:1px solid var(--line);border-radius:13px;margin:0 0 12px;display:flex;flex-wrap:wrap;gap:7px}
#bfb-panel .bfb-guide.invalid div{color:var(--danger)}
#bfb-panel .bfb-guide div{white-space:pre-line;width:100%;font-size:13px;margin-bottom:2px;font-weight:550}
#bfb-panel .bfb-guide button,.bfb-quick .bfb-samples button{background:var(--bg);font-size:12px;border-radius:8px;padding:7px 10px;color:var(--fg);max-width:100%;overflow-wrap:anywhere}
#bfb-panel .bfb-guide button:hover,#bfb-panel .log-actions button:hover,.bfb-quick .bfb-samples button:hover{background:var(--tint);color:var(--accent)}
#bfb-panel .bfb-dyn-list .switch input{margin-left:auto}
#bfb-panel .numgrid{table-layout:fixed}
#bfb-panel .numgrid td:first-child,#bfb-panel .numgrid th:first-child{width:21%}
#bfb-panel .stat.danger{color:var(--danger)}
#bfb-panel .switch select{max-width:100%}
#bfb-panel .bfb-group[data-tab=comment] .switch,#bfb-panel .api .switch{gap:8px}
#bfb-panel div.switch{cursor:default}
#bfb-panel label.switch:has(input:disabled){cursor:default;opacity:.7}
#bfb-panel .log-reason,#bfb-results button span,.bfb-quick .bfb-samples button{overflow-wrap:anywhere}
#bfb-panel .bfb-return{padding-block:4px}
#bfb-panel .log-link:hover{text-decoration:underline;color:var(--accent)}
#bfb-ctxmenu button.bfb-ctx-item{display:flex;gap:9px;align-items:center;padding:10px 12px}
#bfb-ctxmenu .bfb-ctx-item svg{flex:none}
#bfb-ctxmenu .bfb-ctx-item.danger{color:var(--danger);border-top:1px solid var(--line);border-radius:0}
.bfb-quick select{width:100%;padding:9px;margin:14px 0 10px;background:var(--bg);border:1px solid var(--line);border-radius:9px}
.bfb-quick .bfb-samples{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.bfb-quick .bfb-modal-msg{color:var(--muted);font-size:13px}
.bfb-modal .bfb-modal-msg{max-height:45vh;overflow:auto}
.bfb-modal .bfb-modal-btns{flex-wrap:wrap}
#bfb-toasts{max-height:44vh;overflow:auto}
.bfb-toast .bfb-toast-msg{max-height:28vh;overflow:auto}
.bfb-tag{max-width:100%;flex-wrap:wrap}
@media(max-width:405px){#bfb-panel h2{gap:5px}#bfb-panel .log-actions button{padding:8px;font-size:12px}}
@media(max-width:355px){#bfb-panel .bfb-shortcuts button svg{display:none}#bfb-panel h2{font-size:16px}#bfb-panel .numgrid input[type=number]{width:48px}}
`);
