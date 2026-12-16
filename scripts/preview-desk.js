// Read-only static preview of the real worker page. All displayed records are demo data.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),width=430;let page;
const pageName=process.argv[2]==='hall'?'hall':'desk';
vm.runInNewContext(fs.readFileSync(path.join(root,'miniprogram/pages/'+pageName+'/index.js'),'utf8'),{Page:p=>page=p,require:()=>({})});
const state={...page.data,loading:false,role:'worker',category:'wen',updatedText:'20:16:38',metrics:{pool:9,poolWen:7,poolWu:2,assigned:0,serving:2,completion_review:1,review:0,completed:15},items:[{id:'demo',pricing:'hour',status:pageName==='hall'?'pending':'serving',statusLabel:pageName==='hall'?'待抢单':'服务中',createdText:'2026-11-09 09:18:36',serviceName:'文官 · 娱乐陪玩',nickname:'示例老板',platform:'PC 端',date:'2026-11-10',slot:'20:00–22:00',hours:2,note:'轻松组队，熟悉地图路线。',coinText:'78'}]};
const source=fs.readFileSync(path.join(root,'miniprogram/pages/'+pageName+'/index.wxml'),'utf8');
const tree={children:[]},stack=[tree];let last=0;
for(const match of source.matchAll(/<\/?[\w:-]+(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\/?>/g)){
 const parent=stack.at(-1);if(match.index>last)parent.children.push(source.slice(last,match.index));const tag=match[0];last=match.index+tag.length;
 if(tag.startsWith('</')){stack.pop();continue;}const name=tag.match(/^<([\w:-]+)/)[1],attrs={};
 for(const a of tag.matchAll(/([\w:-]+)="([^"]*)"/g))attrs[a[1]]=a[2];if(/\bwx:else(?:\s|>)/.test(tag))attrs['wx:else']='';
 const node={name,attrs,children:[]};parent.children.push(node);if(!tag.endsWith('/>'))stack.push(node);
}
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const evaluate=(s,data)=>vm.runInNewContext(s,data);
const expr=(s,data)=>evaluate(s.slice(2,-2),data);
const interpolate=(s,data)=>s.replace(/{{([\s\S]*?)}}/g,(_,code)=>String(evaluate(code,data)??''));
function children(nodes,data){let output='',branch=false;for(const node of nodes){
 if(typeof node==='string'){output+=escape(interpolate(node,data));continue;}
 const a=node.attrs;
 if('wx:if' in a){branch=!!expr(a['wx:if'],data);if(!branch)continue;}
 else if('wx:elif' in a){if(branch)continue;branch=!!expr(a['wx:elif'],data);if(!branch)continue;}
 else if('wx:else' in a){if(branch)continue;branch=true;}
 else branch=false;
 output+=render(node,data);
}return output;}
function render(node,data,inLoop=false){const a=node.attrs;
 if(a['wx:for']&&!inLoop)return expr(a['wx:for'],data).map((item,index)=>render(node,{...data,item,index},true)).join('');
 const tag={view:'div',text:'span',image:'img',block:'section'}[node.name]||node.name;
 if(node.name==='block')return children(node.children,data);
 const attrs=[];for(const key of ['class','style','value','placeholder'])if(a[key])attrs.push(key+'="'+escape(interpolate(a[key],data))+'"');
 if(node.name==='image'){const src=interpolate(a.src,data);const asset=fs.readFileSync(path.join(root,'miniprogram',src));return '<img '+attrs.join(' ')+' src="data:image/png;base64,'+asset.toString('base64')+'">';}
 return '<'+tag+' '+attrs.join(' ')+'>'+children(node.children,data)+'</'+tag+'>';
}
let css=['app.wxss','pages/'+pageName+'/index.wxss'].map(file=>fs.readFileSync(path.join(root,'miniprogram',file),'utf8')).join('\n').replace(/(-?[\d.]+)rpx/g,(_,n)=>Number(n)*width/750+'px').replace(/^page(?=\s*\{)/gm,'body').replace(/\bview\b/g,'div').replace(/\bimage\b/g,'img').replace(/\btext\b(?=\s*[,\{])/g,'span');
const base='body{margin:0;width:430px}button{display:block;width:184px;box-sizing:border-box;cursor:default;border:0;text-align:center}button::after{border:0} .preview-nav{height:52px;display:flex;align-items:center;justify-content:center;background:#fff;font-size:18px;font-weight:600}.preview-label{padding:10px 18px;background:#fff5d9;color:#8a6d29;text-align:center;font-size:12px}';
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+base+css+'</style><body><div class="preview-nav">‹　'+(pageName==='hall'?'接单大厅':'打手工作台')+'</div><div class="preview-label">当前代码样式预览 · 全部为示例数据 · 非真机截图</div>'+children(tree.children,state)+'</body></html>';
fs.writeFileSync(path.join(root,'previews/'+pageName+'.html'),html);console.log('Generated previews/'+pageName+'.html');
