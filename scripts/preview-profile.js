// Static preview rendered from the real WXML, page data and WXSS. Not a WeChat runtime.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),width=process.argv[2]==='375'?375:430;
let page;
vm.runInNewContext(fs.readFileSync(path.join(root,'miniprogram/pages/me/index.js'),'utf8'),{Page:p=>page=p,require:()=>({})});
const admin=process.argv[3]==='admin';
const state={...page.data,loading:false,role:admin?'admin':'customer',roleLabel:admin?'管理员':'老板',displayName:admin?'俱乐部管理员':'老板，欢迎回来',accountLabel:'微信身份已连接'};
const source=fs.readFileSync(path.join(root,'miniprogram/pages/me/index.wxml'),'utf8');
const tree={children:[]},stack=[tree];let last=0;
for(const match of source.matchAll(/<\/?[\w:-]+(?:\s+[^>]*?)?\/?>/g)){
 const parent=stack.at(-1);if(match.index>last)parent.children.push(source.slice(last,match.index));
 const tag=match[0];last=match.index+tag.length;
 if(tag.startsWith('</')){stack.pop();continue;}
 const name=tag.match(/^<([\w:-]+)/)[1],attrs={};
 for(const a of tag.matchAll(/([\w:-]+)="([^"]*)"/g))attrs[a[1]]=a[2];
 const node={name,attrs,children:[]};parent.children.push(node);
 if(!tag.endsWith('/>'))stack.push(node);
}
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const evaluate=(s,data)=>vm.runInNewContext(s,data);
const interpolate=(s,data)=>s.replace(/{{([\s\S]*?)}}/g,(_,expr)=>String(evaluate(expr,data)??''));
function render(node,data,inLoop=false){
 if(typeof node==='string')return escape(interpolate(node,data));
 if(!node.name)return node.children.map(n=>render(n,data)).join('');
 const a=node.attrs;
 if(a['wx:for']&&!inLoop){
  const list=evaluate(a['wx:for'].slice(2,-2),data);
  return list.map((item,index)=>render(node,{...data,item,index},true)).join('');
 }
 if(a['wx:if']&&!evaluate(a['wx:if'].slice(2,-2),data))return '';
 let tag={view:'div',text:'span',image:'img'}[node.name]||node.name;
 const attrs=[];
 for(const key of ['class','style','src','aria-label']){
  if(!a[key])continue;
  let value=interpolate(a[key],data);
  if(key==='src')value='data:image/png;base64,'+fs.readFileSync(path.join(root,'miniprogram',value)).toString('base64');
  attrs.push(key+'="'+escape(value)+'"');
 }
 return '<'+tag+' '+attrs.join(' ')+'>'+ (tag==='img'?'':node.children.map(n=>render(n,data)).join('')+'</'+tag+'>');
}
let css=fs.readFileSync(path.join(root,'miniprogram/app.wxss'),'utf8')+'\n'+fs.readFileSync(path.join(root,'miniprogram/pages/me/index.wxss'),'utf8');
css=css.replace(/(-?[\d.]+)rpx/g,(_,v)=>Number(v)*width/750+'px').replace(/^page(?=\s*\{)/gm,'body').replace(/\bimage\b/g,'img').replace(/^view, text, input, textarea, button/gm,'div, span, input, textarea, button');
// Simulate style v2 button defaults after app styles to catch specificity regressions.
const base='body{margin:0;width:'+width+'px}div,span,button{box-sizing:border-box}button{border:0;font-family:inherit;cursor:pointer}button:not([size=mini]){width:184px;margin-left:auto;margin-right:auto;padding-left:24px;padding-right:24px}img{object-fit:cover} .nav{height:52px;text-align:center;background:#fbf3da;font-size:19px;font-weight:600;line-height:52px}.tabbar{display:flex;background:#fff;height:62px;justify-content:space-around;align-items:center;color:#888;font-size:12px}.tabbar div{text-align:center}.tabbar img{display:block;width:24px;height:24px;margin:0 auto 4px}.caption{padding:7px;text-align:center;color:#999;font-size:10px;background:#f5f5f8}';
const appConfig=JSON.parse(fs.readFileSync(path.join(root,'miniprogram/app.json'),'utf8'));
const icons=appConfig.tabBar.list.map(tab=>{const active=tab.pagePath==='pages/me/index';return '<div style="color:'+ (active?appConfig.tabBar.selectedColor:appConfig.tabBar.color)+'"><img src="data:image/png;base64,'+fs.readFileSync(path.join(root,'miniprogram',active?tab.selectedIconPath:tab.iconPath)).toString('base64')+'">'+escape(tab.text)+'</div>';}).join('');
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+base+'</style><body><div class="nav">我的</div>'+render(tree,state)+'<div class="tabbar">'+icons+'</div><div class="caption">样式预览 · 非微信真机截图</div></body></html>';
const out=path.join(root,'previews');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'profile.html'),html);console.log('Generated previews/profile.html from project sources.');

